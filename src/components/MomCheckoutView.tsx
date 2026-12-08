import React, { useEffect, useMemo, useRef, useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { useMapsLibrary } from '@vis.gl/react-google-maps';
import {
  ArrowLeft,
  Check,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Copy,
  ExternalLink,
  Loader2,
  Lock,
  MapPin,
  MoreHorizontal,
  Package,
  RotateCcw,
  Share2,
  ShoppingBag,
  Star,
  Truck,
  X,
} from 'lucide-react';
import { useAutocompleteSuggestions } from '../hooks/useAutocompleteSuggestions';
import { SignaturePad } from './SignaturePad';
import { unlockAudioContext } from '../lib/notifications';
import type { DeliveryAddress, ShopGroup, Wishlist, WishlistItem } from '../types';

interface MomCheckoutViewProps {
  wishlist: Wishlist;
  items: WishlistItem[];
  onBackToWishlist: () => void;
  onCompleteOrder: (payload: {
    selectedItems: WishlistItem[];
    address: DeliveryAddress;
    signatureSvgPath: string;
    shopGroups: ShopGroup[];
  }) => Promise<void>;
}

const CARRIER_OPTIONS = [
  'DHL',
  'DPD',
  'Hermes',
  'GLS',
  'UPS',
  'FedEx',
  'Deutsche Post',
  'USPS',
  'Royal Mail',
  'PostNL',
  'La Poste',
  'Andere',
];

export const MomCheckoutView: React.FC<MomCheckoutViewProps> = ({
  wishlist,
  items,
  onBackToWishlist,
  onCompleteOrder,
}) => {
  const placesLib = useMapsLibrary('places');

  const [excludedIds, setExcludedIds] = useState<string[]>([]);
  const [step, setStep] = useState<'review' | 'form'>('review');

  // Checkout Form
  const [firstName, setFirstName] = useState('');
  const [lastName, setLastName] = useState('');
  const [streetInput, setStreetInput] = useState('');
  const [postalCode, setPostalCode] = useState('');
  const [city, setCity] = useState('');
  const [coords, setCoords] = useState<{ lat: number; lng: number }>({
    lat: 52.52,
    lng: 13.405,
  });
  const [signatureSvgPath, setSignatureSvgPath] = useState('');
  const [formError, setFormError] = useState<string | null>(null);
  const [showSuggestions, setShowSuggestions] = useState(false);

  // Multi-Shop Simultaneous In-App Browser Queue State
  const [shopQueue, setShopQueue] = useState<ShopGroup[]>([]);
  const [activeShopIndex, setActiveShopIndex] = useState<number | null>(null);
  const [embeddableMap, setEmbeddableMap] = useState<Record<string, boolean | null>>({});
  const [showBrowserMenu, setShowBrowserMenu] = useState(false);
  const [copiedAddress, setCopiedAddress] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [returnedFromStore, setReturnedFromStore] = useState(false);
  const [autoProgressNotice, setAutoProgressNotice] = useState<string | null>(null);
  const storePopupAnchorRef = useRef<HTMLAnchorElement | null>(null);
  const externalVisitRef = useRef<{ shopIndex: number; launchedAt: number } | null>(null);

  // Fallback suggestions when client Places API (New) returns error or zero matches
  const [fallbackSuggestions, setFallbackSuggestions] = useState<
    Array<{
      id: string;
      label: string;
      streetAddress: string;
      postalCode: string;
      city: string;
      lat: number;
      lng: number;
    }>
  >([]);
  const [fallbackLoading, setFallbackLoading] = useState(false);

  // Background geocoding whenever user types street + postalCode + city manually
  useEffect(() => {
    const cleanStreet = streetInput.trim();
    const cleanPlz = postalCode.trim();
    const cleanCity = city.trim();
    if (!cleanStreet || !cleanPlz || !cleanCity) return;

    const timer = window.setTimeout(() => {
      void fetch('/api/geocode', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ address: `${cleanStreet}, ${cleanPlz} ${cleanCity}` }),
      })
        .then(async (geoRes) => {
          if (geoRes.status === 429) {
            window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'));
            return;
          }
          if (!geoRes.ok) return;
          const geo = await geoRes.json();
          if (typeof geo.lat === 'number' && typeof geo.lng === 'number') {
            setCoords({ lat: geo.lat, lng: geo.lng });
          }
        })
        .catch(() => {
          // ignore offline geocoding
        });
    }, 450);

    return () => window.clearTimeout(timer);
  }, [streetInput, postalCode, city]);

  const selectedItems = useMemo(
    () => items.filter((item) => !excludedIds.includes(item.id)),
    [items, excludedIds]
  );

  const totalPrice = useMemo(
    () => selectedItems.reduce((sum, it) => sum + it.price * (it.quantity || 1), 0),
    [selectedItems]
  );

  const mainCurrency = selectedItems[0]?.currency || 'EUR';

  const getStoreLaunchUrl = (shop: ShopGroup): string => {
    const shopifyVariants = shop.items
      .map((it) => it.variantId)
      .filter((id): id is string => Boolean(id));

    if (shopifyVariants.length > 0 && shop.shopDomain) {
      const cartSpec = shopifyVariants.map((id) => `${id}:1`).join(',');
      return `https://${shop.shopDomain}/cart/${cartSpec}`;
    }

    const firstProduct = shop.items[0]?.productUrl;
    if (firstProduct) {
      return firstProduct.startsWith('http://') || firstProduct.startsWith('https://')
        ? firstProduct
        : `https://${firstProduct}`;
    }

    return `https://${shop.shopDomain}`;
  };

  const launchStorePopupSync = (url?: string, shopIndex?: number) => {
    if (!url || !storePopupAnchorRef.current) return;
    try {
      if (typeof shopIndex === 'number') {
        externalVisitRef.current = { shopIndex, launchedAt: Date.now() };
      }
      const normalized = url.startsWith('http://') || url.startsWith('https://') ? url : `https://${url}`;
      storePopupAnchorRef.current.href = normalized;
      storePopupAnchorRef.current.click();
    } catch {
      // fallback handled by visible <a> button inside the Überwacher modal
    }
  };

  // Automatic return detector: when Mom returns from ROKR / external store checkout sheet, automatically close it and open the next shop (or finish)
  useEffect(() => {
    if (activeShopIndex === null) return;
    const handleReturn = () => {
      if (document.visibilityState !== 'visible') return;
      setReturnedFromStore(true);

      const visit = externalVisitRef.current;
      if (!visit) return;
      if (Date.now() - visit.launchedAt < 1200) return;

      externalVisitRef.current = null;
      const finishedShop = shopQueue[visit.shopIndex];
      const updated = shopQueue.map((g, idx) =>
        idx === visit.shopIndex ? { ...g, completed: true } : g
      );
      setShopQueue(updated);

      const nextIdx = updated.findIndex((g) => !g.completed);
      if (nextIdx >= 0) {
        const nextShop = updated[nextIdx];
        setAutoProgressNotice(
          `Rückkehr von ${finishedShop?.shopName || 'Shop'} erkannt — öffne automatisch ${nextShop.shopName}…`
        );
        setReturnedFromStore(false);
        setActiveShopIndex(nextIdx);
        window.setTimeout(() => {
          launchStorePopupSync(getStoreLaunchUrl(nextShop), nextIdx);
        }, 450);
      } else {
        setAutoProgressNotice(
          `Zahlung bei ${finishedShop?.shopName || 'allen Shops'} abgeschlossen — starte Bescherung…`
        );
        setActiveShopIndex(null);
        setIsSubmitting(true);
        void onCompleteOrder({
          selectedItems,
          address: {
            firstName: firstName.trim(),
            lastName: lastName.trim(),
            streetAddress: streetInput.trim(),
            postalCode: postalCode.trim(),
            city: city.trim(),
            lat: coords.lat,
            lng: coords.lng,
          },
          signatureSvgPath,
          shopGroups: updated,
        }).finally(() => {
          setIsSubmitting(false);
        });
      }
    };

    window.addEventListener('focus', handleReturn);
    document.addEventListener('visibilitychange', handleReturn);
    return () => {
      window.removeEventListener('focus', handleReturn);
      document.removeEventListener('visibilitychange', handleReturn);
    };
  }, [
    activeShopIndex,
    shopQueue,
    selectedItems,
    firstName,
    lastName,
    streetInput,
    postalCode,
    city,
    coords.lat,
    coords.lng,
    signatureSvgPath,
    onCompleteOrder,
  ]);

  // Pre-check iframe embeddability for all shops in simultaneous queue
  useEffect(() => {
    if (activeShopIndex === null || shopQueue.length === 0) return;
    let cancelled = false;
    for (const sh of shopQueue) {
      if (embeddableMap[sh.shopDomain] !== undefined) continue;
      setEmbeddableMap((prev) => ({ ...prev, [sh.shopDomain]: null }));
      const targetUrl = getStoreLaunchUrl(sh);
      void fetch(`/api/check-embeddable?url=${encodeURIComponent(targetUrl)}`)
        .then((r) => (r.ok ? r.json() : { embeddable: false }))
        .then((data) => {
          if (cancelled) return;
          setEmbeddableMap((prev) => ({
            ...prev,
            [sh.shopDomain]: Boolean(data?.embeddable),
          }));
        })
        .catch(() => {
          if (cancelled) return;
          setEmbeddableMap((prev) => ({ ...prev, [sh.shopDomain]: false }));
        });
    }
    return () => {
      cancelled = true;
    };
  }, [activeShopIndex, shopQueue, embeddableMap]);

  // Google Places Autocomplete (New) — triggers strictly after >= 4 characters
  const { suggestions, isLoading: suggestionsLoading, error: autocompleteError, retry, resetSession } =
    useAutocompleteSuggestions(
      streetInput,
      {
        language: 'de',
        region: 'DE',
        includedPrimaryTypes: ['geocode'],
        includedRegionCodes: ['de', 'at', 'ch'],
      },
      4
    );

  // Automatic fallback address lookup when Places API (New) returns error or zero predictions
  useEffect(() => {
    const q = streetInput.trim();
    if (q.length < 4) {
      setFallbackSuggestions([]);
      setFallbackLoading(false);
      return;
    }
    if (!autocompleteError && (suggestionsLoading || suggestions.length > 0)) {
      setFallbackSuggestions([]);
      return;
    }

    let cancelled = false;
    setFallbackLoading(true);
    const timer = window.setTimeout(() => {
      void fetch('/api/address-suggest', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ query: q }),
      })
        .then((r) => (r.ok ? r.json() : { suggestions: [] }))
        .then((data) => {
          if (cancelled) return;
          setFallbackSuggestions(Array.isArray(data?.suggestions) ? data.suggestions : []);
        })
        .catch(() => {
          if (!cancelled) setFallbackSuggestions([]);
        })
        .finally(() => {
          if (!cancelled) setFallbackLoading(false);
        });
    }, 320);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [streetInput, autocompleteError, suggestionsLoading, suggestions.length]);

  const formatMoney = (amount: number, currency: string) =>
    new Intl.NumberFormat('de-DE', {
      style: 'currency',
      currency: currency || 'EUR',
    }).format(amount);

  const handleSelectAddress = async (
    suggestion: google.maps.places.AutocompleteSuggestion
  ) => {
    if (!placesLib || !suggestion.placePrediction) return;
    const place = suggestion.placePrediction.toPlace();
    try {
      await place.fetchFields({
        fields: ['addressComponents', 'formattedAddress', 'location'],
      });
      const components = place.addressComponents || [];
      let route = '';
      let streetNumber = '';
      let plz = '';
      let locality = '';

      for (const comp of components) {
        const types = comp.types || [];
        if (types.includes('route')) route = comp.longText || '';
        if (types.includes('street_number')) streetNumber = comp.longText || '';
        if (types.includes('postal_code')) plz = comp.longText || '';
        if (types.includes('locality') || types.includes('postal_town')) {
          locality = comp.longText || '';
        }
      }

      const fullStreet = [route, streetNumber].filter(Boolean).join(' ').trim();
      setStreetInput(fullStreet || place.formattedAddress || streetInput);
      if (plz) setPostalCode(plz);
      if (locality) setCity(locality);
      if (place.location) {
        setCoords({
          lat: place.location.lat(),
          lng: place.location.lng(),
        });
      }
      setShowSuggestions(false);
      setFallbackSuggestions([]);
      resetSession();
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      if (msg.includes('RESOURCE_EXHAUSTED') || msg.includes('429')) {
        window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'));
      }
    }
  };

  const handleSelectFallbackAddress = (item: {
    streetAddress: string;
    postalCode: string;
    city: string;
    lat: number;
    lng: number;
  }) => {
    setStreetInput(item.streetAddress || streetInput);
    if (item.postalCode) setPostalCode(item.postalCode);
    if (item.city) setCity(item.city);
    setCoords({ lat: item.lat, lng: item.lng });
    setShowSuggestions(false);
    setFallbackSuggestions([]);
  };

  const handleStartCheckoutQueue = (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);

    if (!firstName.trim() || !lastName.trim()) {
      setFormError('Bitte gib deinen Vor- und Nachnamen ein.');
      return;
    }
    if (!streetInput.trim() || !postalCode.trim() || !city.trim()) {
      setFormError('Bitte vervollständige Straße, Postleitzahl und Ort.');
      return;
    }
    if (!signatureSvgPath) {
      setFormError('Bitte unterschreibe kurz im E-Signatur-Feld.');
      return;
    }

    // Group selected items by Shop Domain (e.g., 4 items from rokr.de -> 1 shop popup; 1 item from zalando.de -> 2nd shop popup)
    const grouped: Record<string, ShopGroup> = {};
    for (const item of selectedItems) {
      const key = (item.storeDomain || item.storeName || 'shop').toLowerCase();
      if (!grouped[key]) {
        grouped[key] = {
          shopDomain: item.storeDomain || key,
          shopName: item.storeName || key,
          items: [],
          subtotal: 0,
          completed: false,
          trackingNumber: '',
          carrier: 'DHL',
        };
      }
      grouped[key].items.push(item);
      grouped[key].subtotal += item.price * (item.quantity || 1);
    }

    const groups = Object.values(grouped);
    unlockAudioContext();
    setShopQueue(groups);
    setEmbeddableMap({});
    setShowBrowserMenu(false);
    setReturnedFromStore(false);
    setAutoProgressNotice(null);
    setActiveShopIndex(0);

    // Synchronously launch Shop 1 real website so returning from Shop 1 automatically advances to Shop 2!
    if (groups[0]) {
      launchStorePopupSync(getStoreLaunchUrl(groups[0]), 0);
    }
  };

  const handleCopyDeliveryAddress = async () => {
    const text = `${firstName} ${lastName}\n${streetInput}\n${postalCode} ${city}`;
    try {
      await navigator.clipboard.writeText(text);
      setCopiedAddress(true);
      window.setTimeout(() => setCopiedAddress(false), 2000);
    } catch {
      // ignore
    }
  };

  const openShopIndices = useMemo(
    () => shopQueue.map((g, idx) => (!g.completed ? idx : -1)).filter((idx) => idx >= 0),
    [shopQueue]
  );

  const nextOpenShopIndex = useMemo(() => {
    if (activeShopIndex === null) return null;
    const after = shopQueue.findIndex((g, idx) => !g.completed && idx > activeShopIndex);
    if (after >= 0) return after;
    const before = shopQueue.findIndex((g, idx) => !g.completed && idx !== activeShopIndex);
    return before >= 0 ? before : null;
  }, [shopQueue, activeShopIndex]);

  const handleCloseCurrentShopAndAdvance = async () => {
    if (activeShopIndex === null) return;
    unlockAudioContext();
    externalVisitRef.current = null;
    const updated = shopQueue.map((g, idx) =>
      idx === activeShopIndex ? { ...g, completed: true } : g
    );
    setShopQueue(updated);
    setShowBrowserMenu(false);

    const remainingIdx = updated.findIndex((g) => !g.completed);
    if (remainingIdx >= 0) {
      setReturnedFromStore(false);
      setAutoProgressNotice(null);
      setActiveShopIndex(remainingIdx);
      const nextShop = updated[remainingIdx];
      if (embeddableMap[nextShop.shopDomain] === false) {
        launchStorePopupSync(getStoreLaunchUrl(nextShop), remainingIdx);
      }
    } else {
      // All shop windows closed! Complete order & launch self-animated Christmas Delivery Cinema + Lottie Ho-Ho-Ho
      setActiveShopIndex(null);
      setIsSubmitting(true);
      try {
        await onCompleteOrder({
          selectedItems,
          address: {
            firstName: firstName.trim(),
            lastName: lastName.trim(),
            streetAddress: streetInput.trim(),
            postalCode: postalCode.trim(),
            city: city.trim(),
            lat: coords.lat,
            lng: coords.lng,
          },
          signatureSvgPath,
          shopGroups: updated,
        });
      } finally {
        setIsSubmitting(false);
      }
    }
  };

  const handleShareShopLink = async (shop: ShopGroup) => {
    const url = getStoreLaunchUrl(shop);
    if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
      try {
        await navigator.share({ title: shop.shopName, url });
        return;
      } catch {
        // ignore cancel
      }
    }
    try {
      await navigator.clipboard.writeText(url);
    } catch {
      // ignore
    }
  };

  const activeShop = activeShopIndex !== null ? shopQueue[activeShopIndex] : null;
  const activeShopUrl = activeShop ? getStoreLaunchUrl(activeShop) : '';
  const activeShopEmbeddable = activeShop ? embeddableMap[activeShop.shopDomain] : null;

  return (
    <div className="space-y-8">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-slate-200 dark:border-slate-800">
        <div className="space-y-1">
          <button
            type="button"
            onClick={onBackToWishlist}
            className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white mb-1"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            Zurück zur Wunschliste
          </button>
          <h2 className="text-2xl sm:text-4xl font-display font-semibold text-slate-900 dark:text-white">
            Mutter-Ansicht · {wishlist.title}
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Geheimnis-Schutz aktiv · Das Kind erfährt nicht, welche Artikel du hier auswählst oder bestellst.
          </p>
        </div>

        <div className="liquid-glass rounded-2xl border border-slate-200 dark:border-slate-800 px-5 py-3 flex items-center gap-5 shrink-0">
          <div>
            <p className="text-xs text-slate-500 dark:text-slate-400">Gesamtpreis ({selectedItems.length} Artikel)</p>
            <p className="text-2xl font-semibold font-mono-num text-slate-900 dark:text-white">
              {formatMoney(totalPrice, mainCurrency)}
            </p>
          </div>
          {step === 'review' && selectedItems.length > 0 && (
            <button
              type="button"
              onClick={() => setStep('form')}
              className="min-h-[44px] px-5 py-2.5 rounded-xl bg-rose-800 hover:bg-rose-900 text-white text-sm font-medium transition-colors whitespace-nowrap shrink-0"
            >
              Bestellen
            </button>
          )}
        </div>
      </div>

      {step === 'review' ? (
        <div className="space-y-6">
          {excludedIds.length > 0 && (
            <div className="flex items-center justify-between rounded-2xl bg-slate-100 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 px-4 py-3 text-xs">
              <span className="text-slate-600 dark:text-slate-300">
                {excludedIds.length} {excludedIds.length === 1 ? 'Artikel' : 'Artikel'} aus deiner Auswahl entfernt.
              </span>
              <button
                type="button"
                onClick={() => setExcludedIds([])}
                className="inline-flex items-center gap-1 font-medium text-rose-800 dark:text-rose-400 hover:underline"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                Alle wiederherstellen
              </button>
            </div>
          )}

          {selectedItems.length === 0 ? (
            <div className="liquid-glass-card rounded-2xl p-8 text-center space-y-3">
              <p className="text-base font-medium text-slate-800 dark:text-slate-200">
                {items.length === 0
                  ? 'Auf dieser Wunschliste sind aktuell noch keine Produkte gespeichert.'
                  : 'Keine Artikel mehr ausgewählt.'}
              </p>
              {items.length > 0 ? (
                <button
                  type="button"
                  onClick={() => setExcludedIds([])}
                  className="px-4 py-2 rounded-xl bg-slate-900 dark:bg-white text-white dark:text-slate-900 text-sm font-medium"
                >
                  Wunschliste wieder einblenden
                </button>
              ) : (
                <button
                  type="button"
                  onClick={onBackToWishlist}
                  className="px-4 py-2 rounded-xl bg-slate-900 dark:bg-white text-white dark:text-slate-900 text-sm font-medium"
                >
                  Zurück zur Wunschliste
                </button>
              )}
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
              {selectedItems.map((item) => {
                const card = (
                  <div className="liquid-glass-card h-full flex flex-col justify-between rounded-[1.05rem] overflow-hidden">
                    <div>
                      <div className="relative aspect-[4/3] bg-slate-100/70 dark:bg-slate-800/70">
                        {item.imageUrl ? (
                          <img
                            src={item.imageUrl}
                            alt={item.title}
                            referrerPolicy="no-referrer"
                            className="w-full h-full object-cover"
                          />
                        ) : (
                          <div className="w-full h-full flex items-center justify-center text-slate-400">
                            <Package className="w-9 h-9" />
                          </div>
                        )}
                        {item.isTopWish && (
                          <div className="absolute top-3 left-3 px-2.5 py-1 rounded-lg bg-rose-800/90 text-white text-[11px] font-medium inline-flex items-center gap-1">
                            <Star className="w-3 h-3 fill-amber-300 text-amber-300" />
                            Größter Wunsch
                          </div>
                        )}
                      </div>
                      <div className="p-4 space-y-1.5">
                        <p className="text-xs text-slate-500 dark:text-slate-400">
                          {item.storeName} · {item.storeDomain}
                        </p>
                        <h3 className="text-base font-semibold text-slate-900 dark:text-white line-clamp-2">
                          {item.title}
                        </h3>
                        <p className="text-lg font-semibold font-mono-num text-slate-900 dark:text-slate-100">
                          {formatMoney(item.price, item.currency)}
                        </p>
                      </div>
                    </div>

                    <div className="px-4 pb-4 pt-2 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between gap-2">
                      <a
                        href={item.productUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-xs font-medium text-slate-600 dark:text-slate-300 hover:underline inline-flex items-center gap-1"
                      >
                        Im Shop ansehen <ExternalLink className="w-3 h-3" />
                      </a>
                      <button
                        type="button"
                        onClick={() => setExcludedIds((prev) => [...prev, item.id])}
                        className="min-h-[38px] px-3 py-1.5 rounded-xl text-xs font-medium text-rose-700 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 transition-colors"
                      >
                        Entfernen
                      </button>
                    </div>
                  </div>
                );

                return (
                  <div key={item.id} className={item.isTopWish ? 'candy-cane-frame' : ''}>
                    {card}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
          {/* Left: Mom Checkout Form */}
          <form
            onSubmit={handleStartCheckoutQueue}
            className="lg:col-span-7 liquid-glass rounded-3xl p-6 space-y-5"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-xl font-display font-semibold text-slate-900 dark:text-white">
                Lieferadresse &amp; E-Signatur
              </h3>
              <button
                type="button"
                onClick={() => setStep('review')}
                className="text-xs font-medium text-slate-500 hover:text-slate-900 dark:hover:text-white"
              >
                Artikel anpassen
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Vorname
                </label>
                <input
                  type="text"
                  required
                  value={firstName}
                  onChange={(e) => setFirstName(e.target.value)}
                  placeholder="Maria"
                  className="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl bg-white dark:bg-slate-950/70 border border-slate-200 dark:border-slate-700 text-sm text-slate-900 dark:text-white"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Nachname
                </label>
                <input
                  type="text"
                  required
                  value={lastName}
                  onChange={(e) => setLastName(e.target.value)}
                  placeholder="Bader"
                  className="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl bg-white dark:bg-slate-950/70 border border-slate-200 dark:border-slate-700 text-sm text-slate-900 dark:text-white"
                />
              </div>
            </div>

            {/* Address field with 4-char Google Places Autocomplete */}
            <div className="relative">
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Adresse (Vorschläge erscheinen automatisch ab 4 Buchstaben)
              </label>
              <div className="relative">
                <MapPin className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  required
                  value={streetInput}
                  onChange={(e) => {
                    setStreetInput(e.target.value);
                    setShowSuggestions(true);
                  }}
                  onFocus={() => setShowSuggestions(true)}
                  placeholder="Mind. 4 Zeichen eingeben, z. B. Friedrichstr..."
                  className="w-full min-h-[44px] pl-10 pr-4 py-2.5 rounded-xl bg-white dark:bg-slate-950/70 border border-slate-200 dark:border-slate-700 text-sm text-slate-900 dark:text-white"
                />
              </div>

              {streetInput.trim().length > 0 && streetInput.trim().length < 4 && (
                <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
                  Noch {4 - streetInput.trim().length} Zeichen bis zu den Adressvorschlägen…
                </p>
              )}

              {autocompleteError && fallbackSuggestions.length === 0 && !fallbackLoading && (
                <div className="mt-1.5 text-xs text-amber-700 dark:text-amber-300 flex items-center gap-2">
                  <span>Google Adressvorschläge kurz nicht erreichbar.</span>
                  <button type="button" onClick={retry} className="underline">
                    Erneut versuchen
                  </button>
                </div>
              )}

              {showSuggestions &&
                streetInput.trim().length >= 4 &&
                (suggestionsLoading ||
                  fallbackLoading ||
                  suggestions.length > 0 ||
                  fallbackSuggestions.length > 0) && (
                  <div className="absolute z-30 left-0 right-0 mt-1.5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 shadow-xl overflow-hidden">
                    {(suggestionsLoading || fallbackLoading) &&
                      suggestions.length === 0 &&
                      fallbackSuggestions.length === 0 && (
                        <div className="px-4 py-3 text-xs text-slate-500">Suche Adressen…</div>
                      )}
                    {suggestions.map((sug) => {
                      const pred = sug.placePrediction;
                      if (!pred) return null;
                      return (
                        <button
                          key={pred.placeId || pred.text.text}
                          type="button"
                          onClick={() => void handleSelectAddress(sug)}
                          className="w-full text-left px-4 py-3 text-sm text-slate-800 dark:text-slate-100 hover:bg-rose-50 dark:hover:bg-rose-950/40 border-b last:border-b-0 border-slate-100 dark:border-slate-800 flex items-center gap-2.5 transition-colors"
                        >
                          <MapPin className="w-4 h-4 text-rose-700 dark:text-rose-400 shrink-0" />
                          <span className="truncate">{pred.text.text}</span>
                        </button>
                      );
                    })}
                    {suggestions.length === 0 &&
                      fallbackSuggestions.map((item) => (
                        <button
                          key={item.id}
                          type="button"
                          onClick={() => handleSelectFallbackAddress(item)}
                          className="w-full text-left px-4 py-3 text-sm text-slate-800 dark:text-slate-100 hover:bg-rose-50 dark:hover:bg-rose-950/40 border-b last:border-b-0 border-slate-100 dark:border-slate-800 flex items-center gap-2.5 transition-colors"
                        >
                          <MapPin className="w-4 h-4 text-rose-700 dark:text-rose-400 shrink-0" />
                          <span className="truncate">{item.label}</span>
                        </button>
                      ))}
                  </div>
                )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Postleitzahl
                </label>
                <input
                  type="text"
                  required
                  value={postalCode}
                  onChange={(e) => setPostalCode(e.target.value)}
                  placeholder="10117"
                  className="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl bg-white dark:bg-slate-950/70 border border-slate-200 dark:border-slate-700 text-sm font-mono-num text-slate-900 dark:text-white"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Ort
                </label>
                <input
                  type="text"
                  required
                  value={city}
                  onChange={(e) => setCity(e.target.value)}
                  placeholder="Berlin"
                  className="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl bg-white dark:bg-slate-950/70 border border-slate-200 dark:border-slate-700 text-sm text-slate-900 dark:text-white"
                />
              </div>
            </div>

            <SignaturePad value={signatureSvgPath} onChange={setSignatureSvgPath} />

            {formError && (
              <p className="text-xs text-rose-700 dark:text-rose-400 font-medium" role="alert">
                {formError}
              </p>
            )}

            <button
              type="submit"
              disabled={isSubmitting}
              className="w-full min-h-[48px] px-6 py-3 rounded-xl bg-rose-800 hover:bg-rose-900 text-white text-sm font-medium transition-colors inline-flex items-center justify-center gap-2"
            >
              <ShoppingBag className="w-4 h-4" />
              {isSubmitting ? 'Bestellung wird verarbeitet…' : `Kaufen (${formatMoney(totalPrice, mainCurrency)})`}
            </button>
          </form>

          {/* Right: Summary grouped by Shop */}
          <div className="lg:col-span-5 liquid-glass rounded-3xl border border-slate-200 dark:border-slate-800 p-6 space-y-4">
            <h3 className="text-lg font-display font-semibold text-slate-900 dark:text-white">
              Bestellübersicht nach Shops
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
              Beim Klick auf „Kaufen“ öffnet sich nacheinander für jeden Online-Shop ein eigenes Bestell-Fenster mit allen dort enthaltenen Artikeln im Warenkorb. Sobald du ein Fenster abschließt, öffnet sich automatisch das nächste.
            </p>

            <div className="divide-y divide-slate-200/80 dark:divide-slate-800">
              {Object.values(
                selectedItems.reduce<Record<string, { name: string; items: WishlistItem[]; sum: number }>>(
                  (acc, it) => {
                    const k = (it.storeDomain || it.storeName).toLowerCase();
                    if (!acc[k]) acc[k] = { name: it.storeName, items: [], sum: 0 };
                    acc[k].items.push(it);
                    acc[k].sum += it.price * (it.quantity || 1);
                    return acc;
                  },
                  {}
                )
              ).map((group, index) => (
                <div key={group.name} className="py-3.5 space-y-1.5">
                  <div className="flex items-center justify-between text-sm font-semibold text-slate-900 dark:text-white">
                    <span>
                      Fenster {index + 1}: {group.name} ({group.items.length} Artikel)
                    </span>
                    <span className="font-mono-num">{formatMoney(group.sum, mainCurrency)}</span>
                  </div>
                  <ul className="space-y-1 text-xs text-slate-600 dark:text-slate-400">
                    {group.items.map((it) => (
                      <li key={it.id} className="truncate">
                        • {it.title}
                      </li>
                    ))}
                  </ul>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Pinterest-Style Simultaneous Multi-Shop In-App Browser (IMG_0425 layout) */}
      <AnimatePresence>
        {activeShop && activeShopIndex !== null && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 backdrop-blur-md sm:p-4">
            <motion.div
              key={activeShop.shopDomain}
              initial={{ opacity: 0, y: 20, scale: 0.98 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 16, scale: 0.98 }}
              transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
              className="w-full h-full sm:h-[92vh] sm:max-w-4xl bg-white dark:bg-[#0D111A] sm:rounded-3xl border border-slate-200 dark:border-slate-800 shadow-2xl overflow-hidden flex flex-col"
            >
              {/* Pinterest Top Bar: X | Lock + domain | ... */}
              <div className="h-14 px-4 bg-white/95 dark:bg-slate-900/95 backdrop-blur-xl border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3 shrink-0">
                <button
                  type="button"
                  onClick={() => setActiveShopIndex(null)}
                  className="w-9 h-9 rounded-full flex items-center justify-center text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
                  aria-label="In-App Browser schließen"
                >
                  <X className="w-5 h-5" />
                </button>

                <div className="flex items-center gap-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 min-w-0">
                  <Lock className="w-3.5 h-3.5 text-slate-500 shrink-0" />
                  <span className="truncate font-mono-num">www.{activeShop.shopDomain.replace(/^www\./i, '')}</span>
                </div>

                <div className="relative">
                  <button
                    type="button"
                    onClick={() => setShowBrowserMenu((o) => !o)}
                    aria-label="Shop-Optionen"
                    className="w-9 h-9 rounded-full flex items-center justify-center text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
                  >
                    <MoreHorizontal className="w-5 h-5" />
                  </button>
                  {showBrowserMenu && (
                    <div className="absolute right-0 mt-1 w-60 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 shadow-xl py-1.5 z-30 text-xs">
                      <a
                        href={activeShopUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        onClick={() => setShowBrowserMenu(false)}
                        className="flex items-center justify-between px-4 py-2.5 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
                      >
                        <span>{activeShop.shopName} im Browser öffnen</span>
                        <ExternalLink className="w-3.5 h-3.5" />
                      </a>
                      <button
                        type="button"
                        onClick={() => {
                          void handleCopyDeliveryAddress();
                          setShowBrowserMenu(false);
                        }}
                        className="w-full text-left px-4 py-2.5 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
                      >
                        Lieferadresse kopieren
                      </button>
                    </div>
                  )}
                </div>
              </div>

              {/* Simultaneous Multi-Shop Tab Strip (all shops open together, close one by one) */}
              <div className="px-4 py-2 bg-slate-50/95 dark:bg-slate-950/90 border-b border-slate-200 dark:border-slate-800 flex items-center gap-2 overflow-x-auto shrink-0">
                <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400 whitespace-nowrap shrink-0">
                  Offene Shops ({openShopIndices.length}/{shopQueue.length}):
                </span>
                {shopQueue.map((shopItem, idx) => {
                  const isActive = idx === activeShopIndex;
                  return (
                    <button
                      key={shopItem.shopDomain}
                      type="button"
                      disabled={shopItem.completed}
                      onClick={() => {
                        setReturnedFromStore(false);
                        setActiveShopIndex(idx);
                      }}
                      className={`px-3 py-1.5 rounded-full text-xs font-medium inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-all ${
                        shopItem.completed
                          ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border border-emerald-500/30 line-through opacity-75'
                          : isActive
                            ? 'bg-slate-900 dark:bg-white text-white dark:text-slate-900 shadow-sm'
                            : 'bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 hover:border-rose-500'
                      }`}
                    >
                      {shopItem.completed ? (
                        <Check className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                      ) : (
                        <img
                          src={`https://www.google.com/s2/favicons?domain=${encodeURIComponent(shopItem.shopDomain)}&sz=32`}
                          alt=""
                          className="w-3.5 h-3.5 rounded-sm shrink-0"
                        />
                      )}
                      <span>
                        {idx + 1}. {shopItem.shopName} ({shopItem.items.length})
                      </span>
                    </button>
                  );
                })}
              </div>

              {/* In-App Browser Main Viewport */}
              <div className="relative flex-1 overflow-y-auto bg-slate-50 dark:bg-[#090D15]">
                {activeShopEmbeddable === null ? (
                  <div className="h-full flex flex-col items-center justify-center gap-3 p-8 text-slate-500 dark:text-slate-400">
                    <Loader2 className="w-7 h-7 animate-spin text-rose-700" />
                    <p className="text-sm font-medium">Lade {activeShop.shopName} im In-App Browser…</p>
                  </div>
                ) : activeShopEmbeddable ? (
                  <div className="h-full flex flex-col">
                    <iframe
                      src={activeShopUrl}
                      title={activeShop.shopName}
                      className="w-full flex-1 border-0 bg-white"
                      sandbox="allow-same-origin allow-scripts allow-forms allow-popups"
                    />
                    <div className="px-4 py-2.5 bg-white/95 dark:bg-slate-900/95 border-t border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2 text-xs">
                      <span className="text-slate-600 dark:text-slate-300 truncate">
                        Lieferadresse: {firstName} {lastName}, {streetInput}, {postalCode} {city}
                      </span>
                      <button
                        type="button"
                        onClick={() => void handleCopyDeliveryAddress()}
                        className="px-3 py-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 font-medium inline-flex items-center gap-1"
                      >
                        <Copy className="w-3.5 h-3.5" />
                        {copiedAddress ? 'Kopiert!' : 'Adresse kopieren'}
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="max-w-2xl mx-auto p-5 sm:p-7 space-y-5">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                      <div>
                        <p className="text-xs text-rose-700 dark:text-rose-400 font-medium">
                          Shop-Tab {activeShopIndex + 1} von {shopQueue.length} · {activeShop.shopName}
                        </p>
                        <h4 className="text-xl font-display font-semibold text-slate-900 dark:text-white">
                          {activeShop.items.length} Artikel im {activeShop.shopName}-Warenkorb
                        </h4>
                      </div>
                      <div className="sm:text-right">
                        <span className="text-xs text-slate-500 dark:text-slate-400 block">Zwischensumme</span>
                        <span className="text-xl font-semibold font-mono-num text-slate-900 dark:text-white">
                          {formatMoney(activeShop.subtotal, mainCurrency)}
                        </span>
                      </div>
                    </div>

                    {/* Direct Store Pop-up Launcher */}
                    <a
                      href={activeShopUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      onClick={() => {
                        unlockAudioContext();
                        externalVisitRef.current = {
                          shopIndex: activeShopIndex,
                          launchedAt: Date.now(),
                        };
                      }}
                      className="w-full min-h-[48px] px-5 py-3 rounded-2xl bg-slate-900 dark:bg-white text-white dark:text-slate-900 text-sm font-semibold inline-flex items-center justify-center gap-2 shadow-lg hover:opacity-95 transition-opacity"
                    >
                      {activeShop.shopName}-Checkout jetzt öffnen &amp; bezahlen
                      <ExternalLink className="w-4 h-4" />
                    </a>

                    {autoProgressNotice && (
                      <div className="rounded-2xl bg-emerald-500/20 border border-emerald-500/40 px-4 py-3 text-xs text-emerald-900 dark:text-emerald-200 font-semibold">
                        {autoProgressNotice}
                      </div>
                    )}

                    {returnedFromStore ? (
                      <div className="rounded-2xl bg-emerald-500/15 border border-emerald-500/35 px-4 py-3 text-xs text-emerald-900 dark:text-emerald-200 font-medium">
                        Rückkehr von {activeShop.shopName} erkannt! {nextOpenShopIndex !== null ? `Du kannst jetzt direkt mit ${shopQueue[nextOpenShopIndex].shopName} fortfahren.` : 'Du kannst die Bestellung jetzt abschließen.'}
                      </div>
                    ) : (
                      <div className="rounded-2xl bg-amber-500/10 border border-amber-500/30 px-4 py-3 text-xs text-amber-900 dark:text-amber-200">
                        Sobald du auf „{activeShop.shopName}“ bezahlt hast und zur App zurückkehrst, wird dieser Shop automatisch geschlossen und der nächste Shop geöffnet.
                      </div>
                    )}

                    {/* Items inside this shop's cart */}
                    <div className="liquid-glass-card rounded-2xl divide-y divide-white/40 dark:divide-slate-800">
                      {activeShop.items.map((item) => (
                        <div key={item.id} className="p-3.5 flex items-center justify-between gap-3">
                          <div className="flex items-center gap-3 min-w-0">
                            <div className="w-12 h-12 rounded-xl bg-slate-100/80 dark:bg-slate-800/80 overflow-hidden shrink-0 flex items-center justify-center">
                              {item.imageUrl ? (
                                <img
                                  src={item.imageUrl}
                                  alt={item.title}
                                  referrerPolicy="no-referrer"
                                  className="w-full h-full object-cover"
                                />
                              ) : (
                                <Package className="w-5 h-5 text-slate-400" />
                              )}
                            </div>
                            <div className="min-w-0">
                              <p className="text-sm font-medium text-slate-900 dark:text-white truncate">
                                {item.title}
                              </p>
                              <p className="text-xs font-mono-num text-slate-500 dark:text-slate-400">
                                {formatMoney(item.price, item.currency)}
                              </p>
                            </div>
                          </div>
                          <a
                            href={item.productUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="liquid-glass-card px-3 py-2 rounded-xl text-xs font-medium text-slate-800 dark:text-slate-200 hover:opacity-90 inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
                          >
                            Artikel öffnen <ExternalLink className="w-3.5 h-3.5" />
                          </a>
                        </div>
                      ))}
                    </div>

                    {/* One-click Copy Delivery Address */}
                    <div className="rounded-2xl bg-white/80 dark:bg-slate-900/70 border border-slate-200/80 dark:border-slate-800 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                      <div className="text-xs text-slate-700 dark:text-slate-300">
                        <span className="font-semibold block">Lieferadresse für {activeShop.shopName}:</span>
                        <span>
                          {firstName} {lastName}, {streetInput}, {postalCode} {city}
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={() => void handleCopyDeliveryAddress()}
                        className="liquid-glass-card px-3 py-2 rounded-xl text-xs font-medium inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
                      >
                        <Copy className="w-3.5 h-3.5" />
                        {copiedAddress ? 'Kopiert!' : 'Adresse kopieren'}
                      </button>
                    </div>

                    {/* Optional Tracking Number Entry */}
                    <div className="rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-white/60 dark:bg-slate-900/50 p-4 space-y-3">
                      <div className="flex items-center gap-2 text-xs font-medium text-slate-700 dark:text-slate-300">
                        <Truck className="w-4 h-4 text-rose-700 dark:text-rose-400" />
                        <span>Sendungsnummer (optional — sonst später per Gmail importierbar)</span>
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                        <select
                          value={activeShop.carrier}
                          onChange={(e) => {
                            const val = e.target.value;
                            setShopQueue((prev) =>
                              prev.map((g, idx) => (idx === activeShopIndex ? { ...g, carrier: val } : g))
                            );
                          }}
                          className="liquid-glass-input min-h-[42px] px-3 py-2 rounded-xl text-xs text-slate-900 dark:text-white"
                        >
                          {CARRIER_OPTIONS.map((c) => (
                            <option key={c} value={c}>
                              {c}
                            </option>
                          ))}
                        </select>
                        <input
                          type="text"
                          value={activeShop.trackingNumber}
                          onChange={(e) => {
                            const val = e.target.value;
                            setShopQueue((prev) =>
                              prev.map((g, idx) => (idx === activeShopIndex ? { ...g, trackingNumber: val } : g))
                            );
                          }}
                          placeholder="Sendungsnummer (optional)"
                          className="liquid-glass-input sm:col-span-2 min-h-[42px] px-3.5 py-2 rounded-xl text-xs font-mono-num text-slate-900 dark:text-white"
                        />
                      </div>
                    </div>
                  </div>
                )}
              </div>

              {/* Pinterest-style Bottom Bar: < | > | Red Pill Action | Share */}
              <div className="h-16 px-4 sm:px-5 border-t border-slate-200 dark:border-slate-800 bg-white/95 dark:bg-slate-900/95 backdrop-blur-xl flex items-center justify-between gap-3 shrink-0">
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    disabled={activeShopIndex <= 0}
                    onClick={() => setActiveShopIndex((i) => (i !== null ? Math.max(0, i - 1) : 0))}
                    aria-label="Vorheriger Shop"
                    className="w-10 h-10 rounded-full flex items-center justify-center text-slate-700 dark:text-slate-200 disabled:opacity-30 hover:bg-slate-100 dark:hover:bg-slate-800"
                  >
                    <ChevronLeft className="w-5 h-5" />
                  </button>
                  <button
                    type="button"
                    disabled={activeShopIndex >= shopQueue.length - 1}
                    onClick={() =>
                      setActiveShopIndex((i) => (i !== null ? Math.min(shopQueue.length - 1, i + 1) : 0))
                    }
                    aria-label="Nächster Shop"
                    className="w-10 h-10 rounded-full flex items-center justify-center text-slate-700 dark:text-slate-200 disabled:opacity-30 hover:bg-slate-100 dark:hover:bg-slate-800"
                  >
                    <ChevronRight className="w-5 h-5" />
                  </button>
                </div>

                <button
                  type="button"
                  onClick={() => void handleCloseCurrentShopAndAdvance()}
                  className="min-h-[42px] px-5 sm:px-7 py-2 rounded-full bg-[#E60023] hover:bg-[#AD081B] text-white text-xs sm:text-sm font-semibold shadow-md transition-colors inline-flex items-center gap-2 whitespace-nowrap shrink-0"
                >
                  <CheckCircle2 className="w-4 h-4" />
                  {nextOpenShopIndex !== null
                    ? `${activeShop.shopName} bezahlt & schließen → ${shopQueue[nextOpenShopIndex].shopName}`
                    : 'Zahlung abgeschlossen & Geschenk senden'}
                </button>

                <button
                  type="button"
                  onClick={() => void handleShareShopLink(activeShop)}
                  aria-label="Shop-Link teilen"
                  className="w-10 h-10 rounded-full flex items-center justify-center text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
                >
                  <Share2 className="w-5 h-5" />
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Synchronous hidden anchor for Homescreen PWA (iOS/Android) & browser store pop-ups without window.open */}
      <a
        ref={storePopupAnchorRef}
        href="https://example.com"
        target="_blank"
        rel="noopener noreferrer"
        className="sr-only"
        tabIndex={-1}
        aria-hidden="true"
      >
        Store öffnen
      </a>
    </div>
  );
};
