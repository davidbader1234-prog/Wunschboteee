import React, { useState } from 'react';
import { Download, ExternalLink, Share, Smartphone, X } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';

export const PWAInstallButton: React.FC = () => {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showGuide, setShowGuide] = useState(false);

  if (isInstalled) {
    return null;
  }

  const isInIframe = typeof window !== 'undefined' && window.self !== window.top;
  const standaloneLaunchUrl =
    typeof window !== 'undefined'
      ? window.location.href.replace(/^https:\/\/ais-dev-/i, 'https://ais-pre-')
      : '/';

  const handleClick = async () => {
    if (isInstallable) {
      const accepted = await install();
      if (accepted) return;
    }
    setShowGuide(true);
  };

  return (
    <>
      <button
        type="button"
        onClick={() => void handleClick()}
        className="liquid-glass-card inline-flex items-center gap-2 rounded-xl px-3 py-2 text-xs font-medium text-slate-800 dark:text-slate-100 hover:opacity-90 transition-opacity whitespace-nowrap shrink-0 min-h-[40px]"
      >
        <Download className="w-3.5 h-3.5 text-rose-700 dark:text-rose-400" />
        Zum Home-Bildschirm
      </button>

      {showGuide && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 backdrop-blur-sm p-4">
          <div className="liquid-glass w-full max-w-sm rounded-3xl p-6 shadow-2xl border border-slate-200 dark:border-slate-700 space-y-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-rose-800 text-white flex items-center justify-center">
                  <Smartphone className="w-4 h-4" />
                </div>
                <h3 className="text-base font-display font-semibold text-slate-900 dark:text-white">
                  Zum Home-Bildschirm hinzufügen
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setShowGuide(false)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-900 dark:hover:text-white"
                aria-label="Schließen"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {isIOS ? (
              <div className="space-y-2.5 text-xs sm:text-sm text-slate-700 dark:text-slate-300 leading-relaxed">
                <p>
                  1. Tippe unten in Safari auf <strong className="inline-flex items-center gap-1"><Share className="w-3.5 h-3.5" /> Teilen</strong>.
                </p>
                <p>
                  2. Wähle <strong>Zum Home-Bildschirm</strong> und tippe oben rechts auf <strong>Hinzufügen</strong>.
                </p>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Danach kannst du WunschBote wie eine native App nutzen, Produkte aus jedem Shop direkt per Teilen senden und Bestellungen im iOS-Pop-up bezahlen.
                </p>
              </div>
            ) : (
              <div className="space-y-2.5 text-xs sm:text-sm text-slate-700 dark:text-slate-300 leading-relaxed">
                <p>
                  1. Öffne WunschBote im Browser-Vollbild (falls du gerade in der Vorschau bist).
                </p>
                <p>
                  2. Tippe im Browser-Menü auf <strong>App installieren</strong> bzw. <strong>Zum Startbildschirm hinzufügen</strong>.
                </p>
              </div>
            )}

            {isInIframe && (
              <a
                href={standaloneLaunchUrl}
                target="_blank"
                rel="noopener noreferrer"
                onClick={() => setShowGuide(false)}
                className="w-full min-h-[44px] rounded-xl bg-rose-800 hover:bg-rose-900 text-white text-xs sm:text-sm font-medium inline-flex items-center justify-center gap-2 transition-colors"
              >
                Im Vollbild öffnen zum Installieren
                <ExternalLink className="w-4 h-4" />
              </a>
            )}

            <button
              type="button"
              onClick={() => setShowGuide(false)}
              className="w-full min-h-[42px] rounded-xl bg-slate-900 dark:bg-white text-white dark:text-slate-900 text-xs sm:text-sm font-medium hover:opacity-90 transition-opacity"
            >
              Verstanden
            </button>
          </div>
        </div>
      )}
    </>
  );
};
