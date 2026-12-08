import React, { useEffect, useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import QRCode from 'qrcode';
import {
  Check,
  Copy,
  ExternalLink,
  Gift,
  Heart,
  Package,
  Plus,
  Share2,
  Star,
  Trash2,
  X,
} from 'lucide-react';
import type { Wishlist, WishlistItem } from '../types';
import { LinkScraperStage } from './LinkScraperStage';

interface WishlistViewProps {
  wishlist: Wishlist;
  items: WishlistItem[];
  onAddItem: (item: Omit<WishlistItem, 'id' | 'wishlistId' | 'ownerId' | 'createdAt' | 'updatedAt'>) => Promise<void>;
  onToggleTopWish: (itemId: string) => Promise<void>;
  onRemoveItem: (itemId: string) => Promise<void>;
  onOpenMomView: () => void;
  onUpdateTitle: (title: string) => Promise<void>;
  onEnsureShared?: () => Promise<void>;
}

export const WishlistView: React.FC<WishlistViewProps> = ({
  wishlist,
  items,
  onAddItem,
  onToggleTopWish,
  onRemoveItem,
  onOpenMomView,
  onUpdateTitle,
  onEnsureShared,
}) => {
  const [showAddModal, setShowAddModal] = useState(false);
  const [showShareModal, setShowShareModal] = useState(false);
  const [copied, setCopied] = useState(false);
  const [qrDataUrl, setQrDataUrl] = useState('');
  const [editingTitle, setEditingTitle] = useState(false);
  const [titleDraft, setTitleDraft] = useState(wishlist.title);

  const [serverShareBase, setServerShareBase] = useState<string>('');

  useEffect(() => {
    fetch('/api/app-config')
      .then((r) => (r.ok ? r.json() : null))
      .then((cfg: { shareBaseUrl?: string } | null) => {
        if (cfg?.shareBaseUrl) setServerShareBase(cfg.shareBaseUrl);
      })
      .catch(() => {
        // ignore offline
      });
  }, []);

  const resolvedOrigin = (() => {
    if (serverShareBase) return serverShareBase.replace(/\/+$/, '');
    if (typeof window !== 'undefined') {
      return window.location.origin.replace(/^https:\/\/ais-dev-/i, 'https://ais-pre-');
    }
    return '';
  })();

  const shareUrl = resolvedOrigin
    ? `${resolvedOrigin}/mutter/${encodeURIComponent(wishlist.id)}`
    : '';

  useEffect(() => {
    setTitleDraft(wishlist.title);
  }, [wishlist.title]);

  useEffect(() => {
    if (!showShareModal || !shareUrl) return;
    if (onEnsureShared) {
      void onEnsureShared();
    }
    QRCode.toDataURL(shareUrl, { width: 220, margin: 2 })
      .then(setQrDataUrl)
      .catch(() => setQrDataUrl(''));
  }, [showShareModal, shareUrl, onEnsureShared]);

  const handleNativeShare = async () => {
    if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
      try {
        await navigator.share({
          title: wishlist.title,
          text: `Schau dir meine Wunschliste „${wishlist.title}“ an:`,
          url: shareUrl,
        });
      } catch {
        // user canceled share sheet
      }
    }
  };

  const handleCopyShare = async () => {
    try {
      await navigator.clipboard.writeText(shareUrl);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2200);
    } catch {
      // ignore clipboard errors
    }
  };

  const formatMoney = (amount: number, currency: string) =>
    new Intl.NumberFormat('de-DE', {
      style: 'currency',
      currency: currency || 'EUR',
    }).format(amount);

  return (
    <div className="space-y-8">
      {/* Secret Gift Activity Banner — NEVER reveals WHICH items Mom bought */}
      {wishlist.hasPurchaseActivity && (
        <motion.div
          initial={{ opacity: 0, y: -8 }}
          animate={{ opacity: 1, y: 0 }}
          className="liquid-glass rounded-2xl border border-amber-300/60 dark:border-amber-700/50 p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
        >
          <div className="flex items-start sm:items-center gap-3.5">
            <div className="w-10 h-10 rounded-xl bg-rose-100 dark:bg-rose-950/70 text-rose-800 dark:text-rose-300 flex items-center justify-center shrink-0">
              <Gift className="w-5 h-5" />
            </div>
            <div>
              <p className="text-sm font-semibold text-slate-900 dark:text-white">
                Überraschung unterwegs: Deine Mutter hat etwas von deiner Liste bestellt!
              </p>
              <p className="text-xs text-slate-600 dark:text-slate-400 mt-0.5">
                Aus Datenschutz- und Überraschungsgründen wird dir nicht angezeigt, welche Artikel gekauft wurden.
              </p>
            </div>
          </div>
          <span className="text-xs font-medium text-amber-800 dark:text-amber-300 whitespace-nowrap shrink-0">
            Geheimnis geschützt
          </span>
        </motion.div>
      )}

      {/* Header bar of Wishlist */}
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-5 pb-4 border-b border-slate-200/80 dark:border-slate-800">
        <div className="space-y-1.5">
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Wunschliste · {items.length} {items.length === 1 ? 'Wunsch' : 'Wünsche'}
          </p>
          {editingTitle ? (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (titleDraft.trim()) {
                  void onUpdateTitle(titleDraft.trim());
                }
                setEditingTitle(false);
              }}
              className="flex items-center gap-2"
            >
              <input
                type="text"
                value={titleDraft}
                onChange={(e) => setTitleDraft(e.target.value)}
                autoFocus
                className="text-2xl sm:text-3xl font-display font-semibold bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-xl px-3 py-1 text-slate-900 dark:text-white"
              />
              <button
                type="submit"
                className="px-3 py-2 rounded-xl bg-slate-900 dark:bg-white text-white dark:text-slate-900 text-xs font-medium"
              >
                Speichern
              </button>
            </form>
          ) : (
            <button
              type="button"
              onClick={() => setEditingTitle(true)}
              className="text-left group"
              title="Titel bearbeiten"
            >
              <h2 className="text-2xl sm:text-4xl font-display font-semibold tracking-tight text-slate-900 dark:text-white group-hover:text-rose-800 dark:group-hover:text-rose-400 transition-colors">
                {wishlist.title}
              </h2>
            </button>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <button
            type="button"
            onClick={() => setShowAddModal(true)}
            className="min-h-[44px] px-4 py-2.5 rounded-xl bg-slate-900 dark:bg-white text-white dark:text-slate-900 text-sm font-medium hover:opacity-90 transition-opacity inline-flex items-center gap-2 whitespace-nowrap shrink-0"
          >
            <Plus className="w-4 h-4" />
            Produkt hinzufügen
          </button>

          <button
            type="button"
            onClick={() => setShowShareModal(true)}
            className="liquid-glass-card min-h-[44px] px-4 py-2.5 rounded-xl text-slate-800 dark:text-slate-100 text-sm font-medium hover:opacity-95 transition-opacity inline-flex items-center gap-2 whitespace-nowrap shrink-0"
          >
            <Share2 className="w-4 h-4" />
            Mit Mutter teilen
          </button>

          <button
            type="button"
            onClick={onOpenMomView}
            className="min-h-[44px] px-4 py-2.5 rounded-xl bg-rose-800 hover:bg-rose-900 text-white text-sm font-medium transition-colors inline-flex items-center gap-2 whitespace-nowrap shrink-0 shadow-md shadow-rose-950/20"
          >
            <Heart className="w-4 h-4" />
            Mutter-Ansicht
          </button>
        </div>
      </div>

      {/* Empty State */}
      {items.length === 0 ? (
        <div className="liquid-glass rounded-3xl p-8 sm:p-12 grid grid-cols-1 md:grid-cols-12 gap-8 items-center">
          <div className="md:col-span-5 aspect-[4/3] rounded-2xl overflow-hidden bg-gradient-to-br from-rose-900 via-rose-950 to-slate-950 flex flex-col items-center justify-center p-6 text-white relative">
            <div className="absolute inset-0 bg-[radial-gradient(circle_at_30%_30%,rgba(251,191,36,0.28),transparent_65%)]" />
            <motion.div
              animate={{ y: [0, -8, 0], rotate: [-2, 2, -2] }}
              transition={{ duration: 4, repeat: Infinity, ease: 'easeInOut' }}
              className="relative w-24 h-24 rounded-3xl bg-gradient-to-br from-amber-300 to-amber-500 text-rose-950 flex items-center justify-center shadow-2xl"
            >
              <Gift className="w-11 h-11" />
            </motion.div>
          </div>
          <div className="md:col-span-7 space-y-4">
            <h3 className="text-2xl font-display font-semibold text-slate-900 dark:text-white">
              Deine Wunschliste ist noch leer
            </h3>
            <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed max-w-md">
              Tippe auf das Plus-Zeichen, um deinen ersten Produktlink einzufügen. Danach kannst du deinen absoluten Top-Wunsch mit dem leuchtenden Zuckerstangen-Rahmen hervorheben.
            </p>
            <button
              type="button"
              onClick={() => setShowAddModal(true)}
              className="min-h-[44px] px-5 py-2.5 rounded-xl bg-rose-800 hover:bg-rose-900 text-white text-sm font-medium inline-flex items-center gap-2"
            >
              <Plus className="w-4 h-4" />
              Erstes Produkt hinzufügen
            </button>
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          {items.map((item) => {
            const cardInner = (
              <div className="liquid-glass-card h-full flex flex-col justify-between rounded-[1.05rem] overflow-hidden transition-transform duration-200 hover:-translate-y-0.5">
                <div>
                  <div className="relative aspect-[4/3] bg-slate-100/70 dark:bg-slate-800/70 overflow-hidden">
                    {item.imageUrl ? (
                      <img
                        src={item.imageUrl}
                        alt={item.title}
                        referrerPolicy="no-referrer"
                        className="w-full h-full object-cover"
                      />
                    ) : (
                      <div className="w-full h-full flex flex-col items-center justify-center text-slate-400 p-4 text-center">
                        <Package className="w-9 h-9 mb-2" />
                        <span className="text-xs">{item.storeName}</span>
                      </div>
                    )}
                    {item.isTopWish && (
                      <div className="absolute top-3 left-3 px-2.5 py-1 rounded-lg bg-rose-800/90 backdrop-blur-md text-white text-[11px] font-medium inline-flex items-center gap-1 shadow-sm">
                        <Star className="w-3 h-3 fill-amber-300 text-amber-300" />
                        Herzenswunsch
                      </div>
                    )}
                  </div>

                  <div className="p-4 space-y-2">
                    <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                      <span className="truncate">{item.storeName}</span>
                      <span aria-hidden="true">·</span>
                      <span className="truncate">{item.storeDomain}</span>
                    </div>
                    <h3 className="text-base font-semibold text-slate-900 dark:text-white line-clamp-2 leading-snug">
                      {item.title}
                    </h3>
                    <p className="text-lg font-semibold font-mono-num text-slate-900 dark:text-slate-100">
                      {formatMoney(item.price, item.currency)}
                    </p>
                  </div>
                </div>

                <div className="px-4 pb-4 pt-2 border-t border-white/40 dark:border-slate-800/80 flex items-center justify-between gap-2">
                  <button
                    type="button"
                    onClick={() => void onToggleTopWish(item.id)}
                    className={`min-h-[40px] px-3 py-1.5 rounded-xl text-xs font-medium inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 ${
                      item.isTopWish
                        ? 'bg-amber-200/75 dark:bg-amber-950/70 text-amber-950 dark:text-amber-200'
                        : 'bg-white/60 dark:bg-slate-800/70 text-slate-700 dark:text-slate-300 hover:bg-white/90 dark:hover:bg-slate-700'
                    }`}
                  >
                    <Star className={`w-3.5 h-3.5 ${item.isTopWish ? 'fill-amber-500 text-amber-500' : ''}`} />
                    {item.isTopWish ? 'Top-Wunsch aktiv' : 'Am meisten gewünscht'}
                  </button>

                  <div className="flex items-center gap-1">
                    <a
                      href={item.productUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="min-h-[40px] min-w-[40px] rounded-xl flex items-center justify-center text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white hover:bg-white/60 dark:hover:bg-slate-800 transition-colors"
                      aria-label="Produktseite öffnen"
                    >
                      <ExternalLink className="w-4 h-4" />
                    </a>
                    <button
                      type="button"
                      onClick={() => void onRemoveItem(item.id)}
                      className="min-h-[40px] min-w-[40px] rounded-xl flex items-center justify-center text-slate-500 hover:text-rose-700 dark:text-slate-400 dark:hover:text-rose-400 hover:bg-rose-50/70 dark:hover:bg-rose-950/40 transition-colors"
                      aria-label="Von Liste entfernen"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              </div>
            );

            return (
              <div key={item.id} className={item.isTopWish ? 'candy-cane-frame' : ''}>
                {cardInner}
              </div>
            );
          })}

          {/* Plus Tile to add more products quickly */}
          <button
            type="button"
            onClick={() => setShowAddModal(true)}
            className="liquid-glass min-h-[300px] rounded-3xl border-2 border-dashed border-slate-300/80 dark:border-slate-700/80 hover:border-rose-700 dark:hover:border-rose-500 flex flex-col items-center justify-center gap-3 p-6 text-slate-600 dark:text-slate-300 hover:text-rose-800 dark:hover:text-rose-400 transition-colors group"
          >
            <div className="liquid-glass-card w-14 h-14 rounded-2xl flex items-center justify-center group-hover:scale-105 transition-transform">
              <Plus className="w-7 h-7" />
            </div>
            <span className="text-sm font-medium">Weiteres Produkt per Link hinzufügen</span>
          </button>
        </div>
      )}

      {/* Floating + Action Button on Mobile */}
      <button
        type="button"
        onClick={() => setShowAddModal(true)}
        aria-label="Produkt hinzufügen"
        className="md:hidden fixed bottom-20 right-4 z-30 w-14 h-14 rounded-2xl bg-rose-800 text-white shadow-xl flex items-center justify-center hover:bg-rose-900 transition-colors"
      >
        <Plus className="w-6 h-6" />
      </button>

      {/* Add Product Modal */}
      <AnimatePresence>
        {showAddModal && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm">
            <motion.div
              initial={{ opacity: 0, scale: 0.96 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.96 }}
              transition={{ duration: 0.18 }}
              className="w-full max-w-2xl max-h-[90vh] overflow-y-auto liquid-glass rounded-3xl border border-slate-200 dark:border-slate-700 p-6 shadow-2xl"
            >
              <div className="flex items-center justify-between mb-4">
                <h3 className="text-xl font-display font-semibold text-slate-900 dark:text-white">
                  Produkt per Link hinzufügen
                </h3>
                <button
                  type="button"
                  onClick={() => setShowAddModal(false)}
                  className="min-h-[40px] min-w-[40px] rounded-xl flex items-center justify-center text-slate-500 hover:text-slate-900 dark:hover:text-white"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
              <LinkScraperStage
                compactModal
                itemCount={items.length}
                onAddItem={onAddItem}
                onGoToWishlist={() => setShowAddModal(false)}
              />
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Share With Mom Modal */}
      <AnimatePresence>
        {showShareModal && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm">
            <motion.div
              initial={{ opacity: 0, scale: 0.96 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.96 }}
              transition={{ duration: 0.18 }}
              className="w-full max-w-md liquid-glass rounded-3xl border border-slate-200 dark:border-slate-700 p-6 shadow-2xl space-y-5"
            >
              <div className="flex items-center justify-between">
                <h3 className="text-xl font-display font-semibold text-slate-900 dark:text-white">
                  Wunschliste teilen
                </h3>
                <button
                  type="button"
                  onClick={() => setShowShareModal(false)}
                  className="min-h-[40px] min-w-[40px] rounded-xl flex items-center justify-center text-slate-500 hover:text-slate-900 dark:hover:text-white"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                Sende diesen Link an deine Mutter. Sie sieht alle Produkte, kann einzelne Artikel entfernen, sieht den Gesamtpreis und kann direkt bestellen — du erfährst nur, <em>dass</em> etwas bestellt wurde, aber nicht was.
              </p>

              {qrDataUrl && (
                <div className="flex justify-center">
                  <img
                    src={qrDataUrl}
                    alt="QR-Code für Wunschliste"
                    className="w-44 h-44 rounded-2xl border border-slate-200 dark:border-slate-700 bg-white p-2"
                  />
                </div>
              )}

              <div className="flex items-center gap-2">
                <input
                  type="text"
                  readOnly
                  value={shareUrl}
                  className="flex-1 px-3 py-2.5 rounded-xl bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 text-xs font-mono-num text-slate-700 dark:text-slate-300"
                />
                <button
                  type="button"
                  onClick={() => void handleCopyShare()}
                  className="min-h-[42px] px-4 py-2 rounded-xl bg-slate-900 dark:bg-white text-white dark:text-slate-900 text-xs font-medium inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
                >
                  {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                  {copied ? 'Kopiert' : 'Kopieren'}
                </button>
              </div>

              {typeof navigator !== 'undefined' && typeof navigator.share === 'function' && (
                <button
                  type="button"
                  onClick={() => void handleNativeShare()}
                  className="w-full min-h-[44px] rounded-xl bg-slate-900 dark:bg-white text-white dark:text-slate-900 text-sm font-medium inline-flex items-center justify-center gap-2"
                >
                  <Share2 className="w-4 h-4" />
                  Per WhatsApp / Nachrichten teilen
                </button>
              )}

              <button
                type="button"
                onClick={() => {
                  setShowShareModal(false);
                  onOpenMomView();
                }}
                className="w-full min-h-[44px] rounded-xl bg-rose-800 hover:bg-rose-900 text-white text-sm font-medium transition-colors"
              >
                Mutter-Ansicht hier öffnen
              </button>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </div>
  );
};
