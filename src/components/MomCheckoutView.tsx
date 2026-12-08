import React, { useEffect, useMemo, useRef, useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { useMapsLibrary } from '@vis.gl/react-google-maps';
import {
  ArrowLeft,
  CheckCircle2,
  Copy,
  ExternalLink,
  Gift,
  Lock,
  MapPin,
  Package,
  RotateCcw,
  ShoppingBag,
  Star,
  Truck,
  X,
} from 'lucide-react';
import { useAutocompleteSuggestions } from '../hooks/useAutocompleteSuggestions';
import { SignaturePad } from './SignaturePad';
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

  // Multi-Shop Popup Queue State
  const [shopQueue, setShopQueue] = useState<ShopGroup[]>([]);
  const [activeShopIndex, setActiveShopIndex] = useState<number | null>(null);
  const [copiedAddress, setCopiedAddress] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [returnedFromStore, setReturnedFromStore] = useState(false);
  const storePopupAnchorRef = useRef<HTMLAnchorElement | null>(null);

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

  // Detect when Mom closes or returns from an external Store Pop-up / Safari View Controller
  useEffect(() => {
    if (activeShopIndex === null) return;
    const handleReturn = () => {
      if (document.visibilityState === 'visible') {
        setReturnedFromStore(true);
      }
    };
    window.addEventListener('focus', handleReturn);
    document.addEventListener('visibilitychange', handleReturn);
    return () => {
      window.removeEventListener('focus', handleReturn);
      document.removeEventListener('visibilitychange', handleReturn);
    };
  }, [activeShopIndex]);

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

  const launchStorePopupSync = (url?: string) => {
    if (!url || !storePopupAnchorRef.current) return;
    try {
      const normalized = url.startsWith('http://') || url.startsWith('https://') ? url : `https://${url}`;
      storePopupAnchorRef.current.href = normalized;
      storePopupAnchorRef.current.click();
    } catch {
      // fallback handled by visible <a> button inside the Überwacher modal
    }
  };

  // Google Places Autocomplete (New) — triggers strictly after >= 4 characters
  const { suggestions, isLoading: suggestionsLoading, error: autocompleteError, retry, resetSession } =
    useAutocompleteSuggestions(
      streetInput,
      {
        language: 'de',
        includedPrimaryTypes: ['street_address', 'premise', 'route'],
      },
      4
    );

  const selectedItems = useMemo(
    () => items.filter((item) => !excludedIds.includes(item.id)),
    [items, excludedIds]
  );

  const totalPrice = useMemo(
    () => selectedItems.reduce((sum, it) => sum + it.price * (it.quantity || 1), 0),
    [selectedItems]
  );

  const mainCurrency = selectedItems[0]?.currency || 'EUR';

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
      resetSession();
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      if (msg.includes('RESOURCE_EXHAUSTED') || msg.includes('429')) {
        window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'));
      }
    }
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
    setShopQueue(groups);
    setReturnedFromStore(false);
    setActiveShopIndex(0);

    // Synchronously launch Shop 1 real website in external browser tab / Homescreen Safari Sheet
    if (groups[0]) {
      launchStorePopupSync(getStoreLaunchUrl(groups[0]));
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

  const handleAdvanceToNextShop = () => {
    if (activeShopIndex === null) return;
    const updated = shopQueue.map((g, idx) =>
      idx === activeShopIndex ? { ...g, completed: true } : g
    );
    setShopQueue(updated);
    const nextIdx = activeShopIndex + 1;
    if (nextIdx < updated.length) {
      setReturnedFromStore(false);
      setActiveShopIndex(null);
      window.setTimeout(() => {
        setActiveShopIndex(nextIdx);
      }, 200);
    }
  };

  const handleCompleteShopPopup = async () => {
    if (activeShopIndex === null) return;
    const updated = shopQueue.map((g, idx) =>
      idx === activeShopIndex ? { ...g, completed: true } : g
    );
    setShopQueue(updated);

    const nextIdx = activeShopIndex + 1;
    if (nextIdx < updated.length) {
      launchStorePopupSync(getStoreLaunchUrl(updated[nextIdx]));
      setReturnedFromStore(false);
      setActiveShopIndex(null);
      window.setTimeout(() => {
        setActiveShopIndex(nextIdx);
      }, 220);
    } else {
      // All shop windows finished! Complete order & launch realistic Christmas Delivery Cinema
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

  const activeShop = activeShopIndex !== null ? shopQueue[activeShopIndex] : null;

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

              {autocompleteError && (
                <div className="mt-1.5 text-xs text-amber-700 dark:text-amber-300 flex items-center gap-2">
                  <span>Adressvorschläge vorübergehend nicht verfügbar.</span>
                  <button type="button" onClick={retry} className="underline">
                    Erneut versuchen
                  </button>
                </div>
              )}

              {showSuggestions && streetInput.trim().length >= 4 && (suggestionsLoading || suggestions.length > 0) && (
                <div className="absolute z-30 left-0 right-0 mt-1.5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 shadow-xl overflow-hidden">
                  {suggestionsLoading && (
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

      {/* Sequential Multi-Shop Checkout Popup Window */}
      <AnimatePresence>
        {activeShop && activeShopIndex !== null && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm">
            <motion.div
              key={activeShop.shopDomain}
              initial={{ opacity: 0, y: 18, scale: 0.96 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: -14, scale: 0.96 }}
              transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
              className="w-full max-w-2xl max-h-[92vh] overflow-y-auto liquid-glass rounded-3xl border border-slate-200 dark:border-slate-700 shadow-2xl overflow-hidden"
            >
              {/* Simulated Browser Popup Chrome — WunschBote Checkout-Überwacher */}
              <div className="px-5 py-3.5 bg-slate-100/90 dark:bg-slate-800/90 border-b border-slate-200 dark:border-slate-700 flex items-center justify-between gap-3">
                <div className="flex items-center gap-2.5 text-xs text-slate-700 dark:text-slate-200 min-w-0">
                  <Lock className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                  <img
                    src={`https://www.google.com/s2/favicons?domain=${encodeURIComponent(activeShop.shopDomain)}&sz=32`}
                    alt=""
                    className="w-4 h-4 rounded-sm shrink-0"
                  />
                  <span className="font-mono-num truncate">
                    Überwacher ({activeShopIndex + 1}/{shopQueue.length}) · https://{activeShop.shopDomain}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => setActiveShopIndex(null)}
                  className="p-1.5 rounded-lg text-slate-500 hover:text-slate-900 dark:hover:text-white"
                  aria-label="Fenster abbrechen"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="p-6 space-y-5">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div>
                    <p className="text-xs text-rose-800 dark:text-rose-400 font-medium">
                      Live-Überwacher · {activeShop.shopName}
                    </p>
                    <h4 className="text-xl font-display font-semibold text-slate-900 dark:text-white">
                      {activeShop.items.length} {activeShop.items.length === 1 ? 'Artikel' : 'Artikel'} im {activeShop.shopName}-Checkout
                    </h4>
                  </div>
                  <div className="text-right">
                    <span className="text-xs text-slate-500 dark:text-slate-400 block">Zwischensumme</span>
                    <span className="text-xl font-semibold font-mono-num text-slate-900 dark:text-white">
                      {formatMoney(activeShop.subtotal, mainCurrency)}
                    </span>
                  </div>
                </div>

                {/* Primary Direct Real Website Launch Button (100% reliable in iframe, Safari, Chrome & Homescreen PWA) */}
                <a
                  href={getStoreLaunchUrl(activeShop)}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="w-full min-h-[48px] px-5 py-3 rounded-2xl bg-slate-900 dark:bg-white text-white dark:text-slate-900 text-sm font-semibold inline-flex items-center justify-center gap-2 shadow-lg hover:opacity-95 transition-opacity"
                >
                  Originale {activeShop.shopName}-Website jetzt im Browser-Pop-up öffnen
                  <ExternalLink className="w-4 h-4" />
                </a>

                {returnedFromStore ? (
                  <div className="rounded-2xl bg-emerald-500/15 border border-emerald-500/35 px-4 py-3 text-xs text-emerald-900 dark:text-emerald-200 font-medium">
                    Rückkehr von {activeShop.shopName} erkannt! Falls die Bezahlung abgeschlossen ist, bestätige unten, damit {activeShopIndex + 1 < shopQueue.length ? `${shopQueue[activeShopIndex + 1].shopName} als Nächstes öffnet` : 'die Animation startet'}.
                  </div>
                ) : (
                  <div className="rounded-2xl bg-amber-500/10 border border-amber-500/30 px-4 py-3 text-xs text-amber-900 dark:text-amber-200">
                    Überwacher aktiv: Schließe deinen Kauf auf der geöffneten {activeShop.shopName}-Seite ab und kehre danach hierher zurück.
                  </div>
                )}

                {/* Items inside this shop's popup cart */}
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
                        Im Store öffnen <ExternalLink className="w-3.5 h-3.5" />
                      </a>
                    </div>
                  ))}
                </div>

                {/* One-click Copy Delivery Address for pasting into Shop Checkout */}
                <div className="rounded-2xl bg-slate-50/80 dark:bg-slate-900/70 border border-slate-200/80 dark:border-slate-800 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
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

                {/* Optional Real Tracking Number Entry from Confirmation */}
                <div className="rounded-2xl border border-slate-200/80 dark:border-slate-800 p-4 space-y-3">
                  <div className="flex items-center gap-2 text-xs font-medium text-slate-700 dark:text-slate-300">
                    <Truck className="w-4 h-4 text-rose-700 dark:text-rose-400" />
                    <span>Sendungsnummer (falls bereits angezeigt — sonst später per E-Mail importierbar)</span>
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

                <div className="flex flex-col sm:flex-row items-center justify-between gap-3 pt-2">
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    Aus Sicherheitsgründen bezahlst du direkt im Original-Shop. Nach Abschluss geht es sofort weiter.
                  </p>
                  {activeShopIndex + 1 < shopQueue.length ? (
                    <a
                      href={getStoreLaunchUrl(shopQueue[activeShopIndex + 1])}
                      target="_blank"
                      rel="noopener noreferrer"
                      onClick={() => handleAdvanceToNextShop()}
                      className="w-full sm:w-auto min-h-[46px] px-6 py-2.5 rounded-xl bg-rose-800 hover:bg-rose-900 text-white text-sm font-medium inline-flex items-center justify-center gap-2 whitespace-nowrap shrink-0"
                    >
                      <CheckCircle2 className="w-4 h-4" />
                      Bezahlt → {shopQueue[activeShopIndex + 1].shopName} öffnen
                    </a>
                  ) : (
                    <button
                      type="button"
                      onClick={() => void handleCompleteShopPopup()}
                      className="w-full sm:w-auto min-h-[46px] px-6 py-2.5 rounded-xl bg-rose-800 hover:bg-rose-900 text-white text-sm font-medium inline-flex items-center justify-center gap-2 whitespace-nowrap shrink-0"
                    >
                      <CheckCircle2 className="w-4 h-4" />
                      Zahlung abgeschlossen &amp; Geschenk absenden
                    </button>
                  )}
                </div>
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
