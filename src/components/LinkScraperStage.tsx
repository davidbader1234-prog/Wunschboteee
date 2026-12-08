import React, { useState } from 'react';
import { motion } from 'motion/react';
import { ArrowRight, ClipboardPaste, ExternalLink, Globe, Link2, Loader2, Package, Plus, Sparkles } from 'lucide-react';
import type { WishlistItem } from '../types';
import { InAppShopBrowser } from './InAppShopBrowser';

interface ScrapedPreview {
  productUrl: string;
  storeDomain: string;
  storeName: string;
  title: string;
  price: number | null;
  currency: string;
  imageUrl: string;
  variantId?: string;
  partial?: boolean;
  message?: string;
}

interface LinkScraperStageProps {
  onAddItem: (item: Omit<WishlistItem, 'id' | 'wishlistId' | 'ownerId' | 'createdAt' | 'updatedAt'>) => Promise<void>;
  onGoToWishlist: () => void;
  itemCount: number;
  compactModal?: boolean;
}

export const LinkScraperStage: React.FC<LinkScraperStageProps> = ({
  onAddItem,
  onGoToWishlist,
  itemCount,
  compactModal = false,
}) => {
  const [urlInput, setUrlInput] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [isAdding, setIsAdding] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [preview, setPreview] = useState<ScrapedPreview | null>(null);
  const [imgFailed, setImgFailed] = useState(false);
  const [showInAppBrowser, setShowInAppBrowser] = useState(false);

  const extractFirstUrl = (raw: string): string => {
    const trimmed = raw.trim();
    const match = trimmed.match(/https?:\/\/[^\s<>"']+/i);
    if (match) return match[0];
    return trimmed.startsWith('http://') || trimmed.startsWith('https://')
      ? trimmed
      : `https://${trimmed}`;
  };

  const buildLocalFallbackPreview = (normalizedUrl: string, notice: string): ScrapedPreview => {
    try {
      const parsed = new URL(normalizedUrl);
      const domain = parsed.hostname.replace(/^www\./i, '');
      const base = domain.split('.')[0] || domain;
      const storeName = base.charAt(0).toUpperCase() + base.slice(1);
      const slug = parsed.pathname
        .split('/')
        .map((s) => decodeURIComponent(s).trim())
        .filter((s) => s && !['product', 'products', 'dp', 'gp', 'item', 'shop', 'de', 'en', 'p'].includes(s.toLowerCase()))
        .pop() || '';
      const guessedTitle = slug
        .replace(/\.[a-z0-9]{2,5}$/i, '')
        .replace(/[-_]+/g, ' ')
        .replace(/\b[A-Z0-9]{8,}\b/g, '')
        .trim();

      return {
        productUrl: parsed.toString(),
        storeDomain: domain,
        storeName,
        title: guessedTitle
          ? guessedTitle
              .split(/\s+/)
              .slice(0, 8)
              .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
              .join(' ')
          : '',
        price: null,
        currency: 'EUR',
        imageUrl: '',
        partial: true,
        message: notice,
      };
    } catch {
      return {
        productUrl: normalizedUrl,
        storeDomain: 'shop.de',
        storeName: 'Online-Shop',
        title: '',
        price: null,
        currency: 'EUR',
        imageUrl: '',
        partial: true,
        message: notice,
      };
    }
  };

  const handleScrape = async (targetUrl?: string) => {
    const raw = (targetUrl ?? urlInput).trim();
    if (!raw) {
      setErrorMsg('Bitte füge zuerst einen Produktlink von einer Website ein.');
      return;
    }

    const normalized = extractFirstUrl(raw);
    try {
      new URL(normalized);
    } catch {
      setErrorMsg('Bitte gib einen gültigen Website-Link ein (z. B. https://...).');
      return;
    }

    setIsLoading(true);
    setErrorMsg(null);
    setImgFailed(false);

    try {
      const res = await fetch('/api/scrape-product', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ url: normalized }),
      });

      const rawText = await res.text();
      let data: Record<string, unknown> | null = null;
      try {
        data = JSON.parse(rawText) as Record<string, unknown>;
      } catch {
        data = null;
      }

      if (!res.ok || !data) {
        setPreview(
          buildLocalFallbackPreview(
            normalized,
            typeof data?.error === 'string'
              ? data.error
              : 'Automatisches Auslesen nicht möglich — bitte Produktname & Preis kurz prüfen.'
          )
        );
        return;
      }

      setPreview({
        productUrl: typeof data.productUrl === 'string' ? data.productUrl : normalized,
        storeDomain: typeof data.storeDomain === 'string' ? data.storeDomain : '',
        storeName: typeof data.storeName === 'string' ? data.storeName : 'Online-Shop',
        title: typeof data.title === 'string' ? data.title : '',
        price: typeof data.price === 'number' ? data.price : null,
        currency: typeof data.currency === 'string' ? data.currency : 'EUR',
        imageUrl: typeof data.imageUrl === 'string' ? data.imageUrl : '',
        variantId: typeof data.variantId === 'string' ? data.variantId : undefined,
        partial: Boolean(data.partial),
        message: typeof data.message === 'string' ? data.message : undefined,
      });
    } catch {
      setPreview(
        buildLocalFallbackPreview(
          normalized,
          'Scanner derzeit offline oder Shop blockiert Direktzugriff. Du kannst die Produktdaten direkt hier ergänzen.'
        )
      );
    } finally {
      setIsLoading(false);
    }
  };

  const handleConfirmAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!preview) return;
    if (!preview.title.trim()) {
      setErrorMsg('Bitte gib einen Produktnamen ein.');
      return;
    }
    const numericPrice = preview.price !== null && Number.isFinite(preview.price) ? preview.price : 0;

    setIsAdding(true);
    setErrorMsg(null);
    try {
      await onAddItem({
        title: preview.title.trim(),
        price: numericPrice,
        currency: preview.currency || 'EUR',
        imageUrl: preview.imageUrl.trim(),
        productUrl: preview.productUrl,
        storeName: preview.storeName.trim() || preview.storeDomain || 'Shop',
        storeDomain: preview.storeDomain || 'shop.de',
        isTopWish: itemCount === 0,
        quantity: 1,
        variantId: preview.variantId,
      });
      setUrlInput('');
      setPreview(null);
      onGoToWishlist();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Produkt konnte nicht gespeichert werden.');
    } finally {
      setIsAdding(false);
    }
  };

  return (
    <div className={compactModal ? 'space-y-6' : 'grid grid-cols-1 lg:grid-cols-12 gap-8 items-stretch'}>
      <div className={compactModal ? 'space-y-5' : 'lg:col-span-7 flex flex-col justify-between space-y-6'}>
        <div className="space-y-4">
          {!compactModal && (
            <>
              <p className="text-xs font-medium text-rose-800 dark:text-rose-400 tracking-wide">
                Schritt 1 · Produktlink einfügen &amp; automatisch erkennen
              </p>
              <h1 className="text-3xl sm:text-5xl font-semibold tracking-tight text-slate-900 dark:text-white leading-[1.1] [text-wrap:balance]">
                Jeder Online-Wunsch auf einer gemeinsamen Liste.
              </h1>
              <p className="text-base text-slate-600 dark:text-slate-300 max-w-xl leading-relaxed">
                Kopiere einfach den Link deines Wunschprodukts aus einem beliebigen Shop. Bild, Preis und Name werden automatisch geladen — bereit zum Teilen mit deiner Mutter.
              </p>
            </>
          )}

          <div className="liquid-glass rounded-3xl p-4 sm:p-5 space-y-4">
            <label htmlFor="product-url-input" className="block text-xs font-medium text-slate-600 dark:text-slate-300">
              Produktlink aus einem Webshop (z. B. ROKR, Zalando, Amazon, IKEA)
            </label>
            <div className="flex flex-col sm:flex-row gap-3">
              <div className="relative flex-1">
                <Link2 className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  id="product-url-input"
                  type="url"
                  value={urlInput}
                  onChange={(e) => setUrlInput(e.target.value)}
                  onPaste={(e) => {
                    const pasted = e.clipboardData.getData('text');
                    if (pasted && pasted.includes('.')) {
                      setUrlInput(pasted);
                      void handleScrape(pasted);
                    }
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      void handleScrape();
                    }
                  }}
                  placeholder="https://www.beispiel-shop.de/produkt..."
                  className="liquid-glass-input w-full min-h-[46px] pl-10 pr-4 py-2.5 rounded-xl text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-rose-700/40"
                />
              </div>
              <button
                type="button"
                disabled={isLoading}
                onClick={() => void handleScrape()}
                className="min-h-[46px] px-5 py-2.5 rounded-xl bg-slate-900 dark:bg-white text-white dark:text-slate-900 text-sm font-medium hover:opacity-90 disabled:opacity-60 transition-opacity inline-flex items-center justify-center gap-2 whitespace-nowrap shrink-0"
              >
                {isLoading ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    Wird geladen…
                  </>
                ) : (
                  <>
                    Daten laden
                    <ArrowRight className="w-4 h-4" />
                  </>
                )}
              </button>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={async () => {
                    try {
                      const clip = await navigator.clipboard.readText();
                      if (clip) {
                        setUrlInput(clip);
                        void handleScrape(clip);
                      }
                    } catch {
                      setErrorMsg('Bitte füge den Link direkt oben ins Eingabefeld ein.');
                    }
                  }}
                  className="liquid-glass-card px-3 py-1.5 rounded-xl text-xs font-medium text-slate-700 dark:text-slate-200 inline-flex items-center gap-1.5 hover:opacity-90"
                >
                  <ClipboardPaste className="w-3.5 h-3.5" />
                  Aus Zwischenablage
                </button>

                <button
                  type="button"
                  onClick={() => setShowInAppBrowser(true)}
                  className="liquid-glass-card px-3 py-1.5 rounded-xl text-xs font-medium text-rose-800 dark:text-rose-300 inline-flex items-center gap-1.5 hover:opacity-90"
                >
                  <Globe className="w-3.5 h-3.5" />
                  In-App Browser öffnen
                </button>
              </div>
              <span className="text-[11px] text-slate-500 dark:text-slate-400">
                Tipp: Als Homescreen-App kannst du Artikel direkt per „Teilen“ senden.
              </span>
            </div>

            {errorMsg && (
              <p className="text-xs text-rose-700 dark:text-rose-400 font-medium" role="alert">
                {errorMsg}
              </p>
            )}
          </div>
        </div>

        {preview && (
          <motion.form
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
            onSubmit={(e) => void handleConfirmAdd(e)}
            className="liquid-glass-card rounded-3xl p-5 space-y-4"
          >
            {preview.message && (
              <p className="text-xs text-amber-800 dark:text-amber-200 bg-amber-100/70 dark:bg-amber-950/50 border border-amber-300/60 dark:border-amber-800/50 rounded-xl px-3.5 py-2.5">
                {preview.message}
              </p>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-12 gap-4 items-start">
              <div className="sm:col-span-4 aspect-[4/3] rounded-xl overflow-hidden bg-slate-100/80 dark:bg-slate-800/80 border border-white/50 dark:border-slate-700 flex items-center justify-center">
                {preview.imageUrl && !imgFailed ? (
                  <img
                    src={preview.imageUrl}
                    alt={preview.title || 'Produktvorschau'}
                    referrerPolicy="no-referrer"
                    onError={() => setImgFailed(true)}
                    className="w-full h-full object-cover"
                  />
                ) : (
                  <div className="flex flex-col items-center justify-center p-4 text-center text-slate-400">
                    <Package className="w-8 h-8 mb-1.5" />
                    <span className="text-xs">{preview.storeName}</span>
                  </div>
                )}
              </div>

              <div className="sm:col-span-8 space-y-3">
                <div className="flex items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400">
                  <span>{preview.storeDomain}</span>
                  <a
                    href={preview.productUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 hover:text-slate-900 dark:hover:text-white transition-colors"
                  >
                    Original öffnen <ExternalLink className="w-3 h-3" />
                  </a>
                </div>

                <div>
                  <label className="block text-xs text-slate-500 dark:text-slate-400 mb-1">
                    Produktname
                  </label>
                  <input
                    type="text"
                    required
                    value={preview.title}
                    onChange={(e) => setPreview({ ...preview, title: e.target.value })}
                    placeholder="z. B. ROKR Mechanisches Holzpuzzle"
                    className="liquid-glass-input w-full px-3.5 py-2 rounded-xl text-sm font-medium text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-rose-700/40"
                  />
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs text-slate-500 dark:text-slate-400 mb-1">
                      Preis ({preview.currency})
                    </label>
                    <input
                      type="number"
                      step="0.01"
                      min="0"
                      value={preview.price ?? ''}
                      onChange={(e) =>
                        setPreview({
                          ...preview,
                          price: e.target.value === '' ? null : Number.parseFloat(e.target.value),
                        })
                      }
                      placeholder="49.99"
                      className="liquid-glass-input w-full px-3.5 py-2 rounded-xl text-sm font-mono-num text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-rose-700/40"
                    />
                  </div>
                  <div>
                    <label className="block text-xs text-slate-500 dark:text-slate-400 mb-1">
                      Shop / Marke
                    </label>
                    <input
                      type="text"
                      value={preview.storeName}
                      onChange={(e) => setPreview({ ...preview, storeName: e.target.value })}
                      className="liquid-glass-input w-full px-3.5 py-2 rounded-xl text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-rose-700/40"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs text-slate-500 dark:text-slate-400 mb-1">
                    Bild-URL (optional)
                  </label>
                  <input
                    type="url"
                    value={preview.imageUrl}
                    onChange={(e) => {
                      setImgFailed(false);
                      setPreview({ ...preview, imageUrl: e.target.value });
                    }}
                    placeholder="https://..."
                    className="liquid-glass-input w-full px-3.5 py-1.5 rounded-xl text-xs text-slate-700 dark:text-slate-300 focus:outline-none focus:ring-2 focus:ring-rose-700/40"
                  />
                </div>
              </div>
            </div>

            <div className="flex items-center justify-end gap-3 pt-2">
              <button
                type="submit"
                disabled={isAdding}
                className="min-h-[44px] px-6 py-2.5 rounded-xl bg-rose-800 hover:bg-rose-900 text-white text-sm font-medium transition-colors inline-flex items-center gap-2 whitespace-nowrap shrink-0"
              >
                <Plus className="w-4 h-4" />
                {isAdding ? 'Wird hinzugefügt…' : 'Zur Liste hinzufügen'}
              </button>
            </div>
          </motion.form>
        )}

        {!compactModal && itemCount > 0 && !preview && (
          <div className="flex items-center justify-between pt-2">
            <span className="text-sm text-slate-600 dark:text-slate-400">
              {itemCount} {itemCount === 1 ? 'Produkt' : 'Produkte'} bereits auf deiner Liste
            </span>
            <button
              type="button"
              onClick={onGoToWishlist}
              className="inline-flex items-center gap-2 text-sm font-medium text-rose-800 dark:text-rose-400 hover:underline"
            >
              Zur Wunschliste <ArrowRight className="w-4 h-4" />
            </button>
          </div>
        )}
      </div>

      {!compactModal && (
        <div className="lg:col-span-5 flex flex-col">
          <div className="relative flex-1 min-h-[300px] rounded-3xl overflow-hidden border border-white/25 dark:border-slate-700/80 shadow-xl bg-gradient-to-br from-[#2a0a18] via-[#13172b] to-[#080d1a] p-6 flex flex-col justify-between text-white">
            {/* Animated Ambient Liquid Light Blobs */}
            <motion.div
              animate={{ scale: [1, 1.18, 1], x: [0, 18, 0], y: [0, -12, 0] }}
              transition={{ duration: 7, repeat: Infinity, ease: 'easeInOut' }}
              className="pointer-events-none absolute -top-12 -right-12 w-56 h-56 rounded-full bg-rose-600/35 blur-3xl"
            />
            <motion.div
              animate={{ scale: [1, 1.15, 1], x: [0, -14, 0], y: [0, 14, 0] }}
              transition={{ duration: 8.5, repeat: Infinity, ease: 'easeInOut' }}
              className="pointer-events-none absolute -bottom-12 -left-12 w-56 h-56 rounded-full bg-amber-400/25 blur-3xl"
            />

            {/* Animated Floating Gift Cube Centerpiece */}
            <div className="relative flex-1 flex items-center justify-center py-6">
              <motion.div
                animate={{ y: [0, -10, 0], rotate: [-2.5, 2.5, -2.5] }}
                transition={{ duration: 4.2, repeat: Infinity, ease: 'easeInOut' }}
                className="relative w-32 h-32 rounded-3xl bg-gradient-to-br from-rose-600 to-rose-900 border-2 border-amber-300/80 shadow-[0_20px_50px_rgba(225,29,72,0.45)] flex items-center justify-center"
              >
                <div className="absolute inset-y-0 w-4 bg-gradient-to-b from-amber-200 to-amber-500" />
                <div className="absolute inset-x-0 h-4 bg-gradient-to-r from-amber-200 to-amber-500" />
                <Sparkles className="relative z-10 w-8 h-8 text-amber-100 drop-shadow" />
              </motion.div>
            </div>

            <div className="relative z-10 space-y-1.5">
              <div className="flex items-center gap-2 text-xs text-amber-200">
                <Sparkles className="w-3.5 h-3.5" />
                <span>Geheimnis-Schutz inklusive</span>
              </div>
              <p className="text-lg font-display font-medium leading-snug">
                Markiere deinen Favoriten mit Zuckerstangen-Leuchtrahmen — deine Mutter übernimmt den Rest.
              </p>
            </div>
          </div>
        </div>
      )}

      {showInAppBrowser && (
        <InAppShopBrowser
          initialUrl={urlInput.trim() ? extractFirstUrl(urlInput) : 'https://www.amazon.de'}
          onSaveProduct={onAddItem}
          onClose={() => setShowInAppBrowser(false)}
          onSavedDone={onGoToWishlist}
          itemCount={itemCount}
        />
      )}
    </div>
  );
};
