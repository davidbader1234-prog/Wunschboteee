import React, { useEffect, useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import {
  ChevronLeft,
  ChevronRight,
  ExternalLink,
  Loader2,
  Lock,
  MoreHorizontal,
  Package,
  Plus,
  Share2,
  X,
} from 'lucide-react';
import type { WishlistItem } from '../types';

interface InAppShopBrowserProps {
  initialUrl: string;
  onSaveProduct: (
    item: Omit<WishlistItem, 'id' | 'wishlistId' | 'ownerId' | 'createdAt' | 'updatedAt'>
  ) => Promise<void>;
  onClose: () => void;
  onSavedDone: () => void;
  itemCount: number;
}

interface QuickPreview {
  productUrl: string;
  storeDomain: string;
  storeName: string;
  title: string;
  price: number | null;
  currency: string;
  imageUrl: string;
  variantId?: string;
}

const POPULAR_SHOPS = [
  { name: 'Amazon', url: 'https://www.amazon.de' },
  { name: 'Zalando', url: 'https://www.zalando.de' },
  { name: 'ROKR', url: 'https://www.robotimeonline.com' },
  { name: 'IKEA', url: 'https://www.ikea.com/de/de/' },
];

export const InAppShopBrowser: React.FC<InAppShopBrowserProps> = ({
  initialUrl,
  onSaveProduct,
  onClose,
  onSavedDone,
  itemCount,
}) => {
  const [history, setHistory] = useState<string[]>([
    initialUrl.trim() || 'https://www.amazon.de',
  ]);
  const [historyIdx, setHistoryIdx] = useState(0);
  const currentUrl = history[historyIdx] || 'https://www.amazon.de';

  const [addressDraft, setAddressDraft] = useState(currentUrl);
  const [editingAddress, setEditingAddress] = useState(false);
  const [embeddable, setEmbeddable] = useState<boolean | null>(null);
  const [loadingPage, setLoadingPage] = useState(true);
  const [saving, setSaving] = useState(false);
  const [preview, setPreview] = useState<QuickPreview | null>(null);
  const [showMoreMenu, setShowMoreMenu] = useState(false);
  const [statusNotice, setStatusNotice] = useState<string | null>(null);

  const parsedDomain = (() => {
    try {
      return new URL(currentUrl).hostname;
    } catch {
      return currentUrl;
    }
  })();

  useEffect(() => {
    setAddressDraft(currentUrl);
    let cancelled = false;
    setLoadingPage(true);
    setEmbeddable(null);
    setStatusNotice(null);

    const checkAndScan = async () => {
      try {
        const [embedRes, scrapeRes] = await Promise.all([
          fetch(`/api/check-embeddable?url=${encodeURIComponent(currentUrl)}`)
            .then((r) => (r.ok ? r.json() : { embeddable: false }))
            .catch(() => ({ embeddable: false })),
          fetch('/api/scrape-product', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ url: currentUrl }),
          })
            .then((r) => (r.ok ? r.json() : null))
            .catch(() => null),
        ]);

        if (cancelled) return;
        setEmbeddable(Boolean(embedRes?.embeddable));

        if (scrapeRes) {
          setPreview({
            productUrl: scrapeRes.productUrl || currentUrl,
            storeDomain: scrapeRes.storeDomain || parsedDomain.replace(/^www\./i, ''),
            storeName: scrapeRes.storeName || parsedDomain,
            title: scrapeRes.title || '',
            price: typeof scrapeRes.price === 'number' ? scrapeRes.price : null,
            currency: scrapeRes.currency || 'EUR',
            imageUrl: scrapeRes.imageUrl || '',
            variantId: scrapeRes.variantId,
          });
        }
      } finally {
        if (!cancelled) setLoadingPage(false);
      }
    };

    void checkAndScan();
    return () => {
      cancelled = true;
    };
  }, [currentUrl, parsedDomain]);

  const navigateTo = (raw: string) => {
    const trimmed = raw.trim();
    if (!trimmed) return;
    const normalized =
      trimmed.startsWith('http://') || trimmed.startsWith('https://')
        ? trimmed
        : `https://${trimmed}`;
    const nextHistory = [...history.slice(0, historyIdx + 1), normalized];
    setHistory(nextHistory);
    setHistoryIdx(nextHistory.length - 1);
    setEditingAddress(false);
  };

  const handleSave = async () => {
    setSaving(true);
    setStatusNotice(null);
    try {
      const targetTitle = preview?.title?.trim() || `Produkt von ${parsedDomain.replace(/^www\./i, '')}`;
      await onSaveProduct({
        title: targetTitle,
        price: preview?.price ?? 0,
        currency: preview?.currency || 'EUR',
        imageUrl: preview?.imageUrl || '',
        productUrl: preview?.productUrl || currentUrl,
        storeName: preview?.storeName || parsedDomain.replace(/^www\./i, ''),
        storeDomain: preview?.storeDomain || parsedDomain.replace(/^www\./i, ''),
        isTopWish: itemCount === 0,
        quantity: 1,
        variantId: preview?.variantId,
      });
      onSavedDone();
      onClose();
    } catch {
      setStatusNotice('Konnte nicht gespeichert werden.');
    } finally {
      setSaving(false);
    }
  };

  const handleShareCurrent = async () => {
    if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
      try {
        await navigator.share({
          title: preview?.title || parsedDomain,
          url: currentUrl,
        });
        return;
      } catch {
        // ignore cancel
      }
    }
    try {
      await navigator.clipboard.writeText(currentUrl);
      setStatusNotice('Produktlink kopiert.');
    } catch {
      // ignore
    }
  };

  return (
    <AnimatePresence>
      <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 backdrop-blur-md sm:p-4">
        <motion.div
          initial={{ opacity: 0, y: 24, scale: 0.98 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={{ opacity: 0, y: 20, scale: 0.98 }}
          transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
          className="w-full h-full sm:h-[90vh] sm:max-w-4xl bg-white dark:bg-[#0D111A] sm:rounded-3xl overflow-hidden flex flex-col border border-slate-200 dark:border-slate-800 shadow-2xl"
        >
          {/* Pinterest-style Top Browser Bar: X | Lock + domain | ... */}
          <div className="h-14 px-4 border-b border-slate-200 dark:border-slate-800 bg-white/95 dark:bg-slate-900/95 backdrop-blur-xl flex items-center justify-between gap-3 shrink-0">
            <button
              type="button"
              onClick={onClose}
              aria-label="In-App Browser schließen"
              className="w-9 h-9 rounded-full flex items-center justify-center text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
            >
              <X className="w-5 h-5" />
            </button>

            {editingAddress ? (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  navigateTo(addressDraft);
                }}
                className="flex-1 max-w-md"
              >
                <input
                  type="url"
                  autoFocus
                  value={addressDraft}
                  onChange={(e) => setAddressDraft(e.target.value)}
                  onBlur={() => setEditingAddress(false)}
                  placeholder="https://www.shop.de/produkt..."
                  className="w-full px-3.5 py-1.5 rounded-full bg-slate-100 dark:bg-slate-800 text-xs text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-rose-600/50"
                />
              </form>
            ) : (
              <button
                type="button"
                onClick={() => setEditingAddress(true)}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-full hover:bg-slate-100 dark:hover:bg-slate-800 text-xs font-medium text-slate-700 dark:text-slate-200 max-w-[65%] truncate transition-colors"
                title="URL bearbeiten"
              >
                <Lock className="w-3.5 h-3.5 text-slate-500 shrink-0" />
                <span className="truncate">{parsedDomain}</span>
              </button>
            )}

            <div className="relative">
              <button
                type="button"
                onClick={() => setShowMoreMenu((o) => !o)}
                aria-label="Browser-Optionen"
                className="w-9 h-9 rounded-full flex items-center justify-center text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
              >
                <MoreHorizontal className="w-5 h-5" />
              </button>
              {showMoreMenu && (
                <div className="absolute right-0 mt-1 w-56 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 shadow-xl py-1.5 z-30 text-xs">
                  <a
                    href={currentUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    onClick={() => setShowMoreMenu(false)}
                    className="flex items-center justify-between px-4 py-2.5 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
                  >
                    <span>Im System-Browser öffnen</span>
                    <ExternalLink className="w-3.5 h-3.5" />
                  </a>
                  <button
                    type="button"
                    onClick={() => {
                      setShowMoreMenu(false);
                      setEditingAddress(true);
                    }}
                    className="w-full text-left px-4 py-2.5 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
                  >
                    Andere Shop-URL eingeben
                  </button>
                </div>
              )}
            </div>
          </div>

          {/* Quick Shop Switcher Bar */}
          <div className="px-4 py-2 bg-slate-50/90 dark:bg-slate-950/80 border-b border-slate-200/70 dark:border-slate-800/80 flex items-center gap-2 overflow-x-auto shrink-0">
            <span className="text-[11px] text-slate-500 dark:text-slate-400 whitespace-nowrap">
              Schnellwahl:
            </span>
            {POPULAR_SHOPS.map((sh) => (
              <button
                key={sh.name}
                type="button"
                onClick={() => navigateTo(sh.url)}
                className="px-2.5 py-1 rounded-full bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-[11px] font-medium text-slate-700 dark:text-slate-200 hover:border-rose-500 whitespace-nowrap shrink-0"
              >
                {sh.name}
              </button>
            ))}
          </div>

          {/* Main In-App Browser Viewport */}
          <div className="relative flex-1 overflow-y-auto bg-slate-50 dark:bg-[#090D15]">
            {loadingPage ? (
              <div className="h-full flex flex-col items-center justify-center gap-3 text-slate-500 dark:text-slate-400 p-8">
                <Loader2 className="w-7 h-7 animate-spin text-rose-700" />
                <p className="text-sm font-medium">Lade Shop &amp; Produktdaten…</p>
              </div>
            ) : embeddable ? (
              <iframe
                src={currentUrl}
                title={parsedDomain}
                className="w-full h-full border-0 bg-white"
                sandbox="allow-same-origin allow-scripts allow-forms allow-popups"
              />
            ) : (
              <div className="max-w-2xl mx-auto p-6 sm:p-8 space-y-6">
                {/* Interactive Live Product Preview extracted inside In-App Browser */}
                <div className="liquid-glass-card rounded-3xl overflow-hidden shadow-lg">
                  <div className="grid grid-cols-1 sm:grid-cols-12">
                    <div className="sm:col-span-5 aspect-square bg-white dark:bg-slate-900 flex items-center justify-center p-4">
                      {preview?.imageUrl ? (
                        <img
                          src={preview.imageUrl}
                          alt={preview.title}
                          referrerPolicy="no-referrer"
                          className="w-full h-full object-contain rounded-xl"
                        />
                      ) : (
                        <Package className="w-14 h-14 text-slate-300" />
                      )}
                    </div>
                    <div className="sm:col-span-7 p-6 flex flex-col justify-between space-y-4">
                      <div className="space-y-2">
                        <p className="text-xs font-medium text-rose-700 dark:text-rose-400">
                          {preview?.storeName || parsedDomain}
                        </p>
                        <input
                          type="text"
                          value={preview?.title || ''}
                          onChange={(e) =>
                            setPreview((prev) =>
                              prev
                                ? { ...prev, title: e.target.value }
                                : {
                                    productUrl: currentUrl,
                                    storeDomain: parsedDomain,
                                    storeName: parsedDomain,
                                    title: e.target.value,
                                    price: null,
                                    currency: 'EUR',
                                    imageUrl: '',
                                  }
                            )
                          }
                          placeholder="Produktname eingeben oder anpassen…"
                          className="liquid-glass-input w-full px-3.5 py-2 rounded-xl text-base font-semibold text-slate-900 dark:text-white"
                        />
                        <div className="flex items-center gap-2 pt-1">
                          <span className="text-xs text-slate-500">Preis ({preview?.currency || 'EUR'}):</span>
                          <input
                            type="number"
                            step="0.01"
                            min="0"
                            value={preview?.price ?? ''}
                            onChange={(e) =>
                              setPreview((prev) =>
                                prev
                                  ? {
                                      ...prev,
                                      price:
                                        e.target.value === ''
                                          ? null
                                          : Number.parseFloat(e.target.value),
                                    }
                                  : null
                              )
                            }
                            placeholder="0.00"
                            className="liquid-glass-input w-28 px-3 py-1.5 rounded-xl text-sm font-mono-num text-slate-900 dark:text-white"
                          />
                        </div>
                      </div>

                      <div className="space-y-2 pt-2">
                        <a
                          href={currentUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="w-full min-h-[42px] px-4 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white/80 dark:bg-slate-800/80 text-xs font-medium text-slate-800 dark:text-slate-100 inline-flex items-center justify-center gap-2 hover:bg-white transition-colors"
                        >
                          Live-Seite auf {parsedDomain} ansehen
                          <ExternalLink className="w-3.5 h-3.5" />
                        </a>
                        <p className="text-[11px] text-slate-500 dark:text-slate-400 text-center">
                          Klicke unten auf „Speichern“, um dieses Produkt direkt in deine Wunschliste aufzunehmen.
                        </p>
                      </div>
                    </div>
                  </div>
                </div>

                {statusNotice && (
                  <p className="text-xs text-center text-rose-700 dark:text-rose-400 font-medium">
                    {statusNotice}
                  </p>
                )}
              </div>
            )}
          </div>

          {/* Pinterest-style Bottom Bar: < | > | Red "Speichern" CTA | Share */}
          <div className="h-16 px-5 border-t border-slate-200 dark:border-slate-800 bg-white/95 dark:bg-slate-900/95 backdrop-blur-xl flex items-center justify-between gap-4 shrink-0">
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={historyIdx <= 0}
                onClick={() => setHistoryIdx((i) => Math.max(0, i - 1))}
                aria-label="Zurück"
                className="w-10 h-10 rounded-full flex items-center justify-center text-slate-700 dark:text-slate-200 disabled:opacity-30 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <ChevronLeft className="w-5 h-5" />
              </button>
              <button
                type="button"
                disabled={historyIdx >= history.length - 1}
                onClick={() => setHistoryIdx((i) => Math.min(history.length - 1, i + 1))}
                aria-label="Vorwärts"
                className="w-10 h-10 rounded-full flex items-center justify-center text-slate-700 dark:text-slate-200 disabled:opacity-30 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <ChevronRight className="w-5 h-5" />
              </button>
            </div>

            <button
              type="button"
              disabled={saving}
              onClick={() => void handleSave()}
              className="min-h-[42px] px-7 py-2 rounded-full bg-[#E60023] hover:bg-[#AD081B] text-white text-sm font-semibold shadow-md transition-colors inline-flex items-center gap-2 whitespace-nowrap shrink-0"
            >
              {saving ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Plus className="w-4 h-4" />
              )}
              {saving ? 'Speichere…' : 'Speichern'}
            </button>

            <button
              type="button"
              onClick={() => void handleShareCurrent()}
              aria-label="Link teilen"
              className="w-10 h-10 rounded-full flex items-center justify-center text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
            >
              <Share2 className="w-5 h-5" />
            </button>
          </div>
        </motion.div>
      </div>
    </AnimatePresence>
  );
};
