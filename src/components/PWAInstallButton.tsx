import React, { useState } from 'react';
import { createPortal } from 'react-dom';
import { MonitorDown, Share, X } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';

export const PWAInstallButton: React.FC = () => {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showGuide, setShowGuide] = useState(false);

  if (isInstalled) {
    return null;
  }

  const isEmbedded = (() => {
    try {
      return typeof window !== 'undefined' && window.self !== window.top;
    } catch {
      return true;
    }
  })();

  const handleClick = async () => {
    if (isInstallable) {
      const accepted = await install();
      if (!accepted) {
        return;
      }
      return;
    }
    setShowGuide(true);
  };

  return (
    <>
      <button
        type="button"
        onClick={() => void handleClick()}
        title="Install Draftline for offline desktop use"
        className="inline-flex items-center gap-1 sm:gap-1.5 rounded-lg border border-emerald-200 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/50 px-2.5 sm:px-3 min-h-[36px] py-1.5 text-xs font-medium text-emerald-700 dark:text-emerald-300 hover:bg-emerald-100 dark:hover:bg-emerald-900/50 transition-colors whitespace-nowrap shrink-0"
      >
        <MonitorDown className="h-3.5 w-3.5 shrink-0" />
        <span className="sm:hidden">Install</span>
        <span className="hidden sm:inline">Install App</span>
      </button>

      {showGuide &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 backdrop-blur-xs p-4"
            onClick={() => setShowGuide(false)}
          >
            <div
              className="w-full max-w-sm rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 shadow-2xl"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-center justify-between gap-2">
                <h3 className="font-display text-base font-semibold text-slate-900 dark:text-white">
                  Install Draftline Offline
                </h3>
                <button
                  type="button"
                  onClick={() => setShowGuide(false)}
                  aria-label="Close install instructions"
                  className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              {isIOS ? (
                <>
                  <p className="mt-2.5 text-xs leading-relaxed text-slate-600 dark:text-slate-300">
                    To save Draftline to your home screen for offline use:
                  </p>
                  <ol className="mt-3 space-y-2 text-xs text-slate-700 dark:text-slate-200">
                    <li className="flex items-center gap-2">
                      <span className="inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-blue-100 text-[11px] font-semibold text-blue-700 dark:bg-blue-950 dark:text-blue-300">
                        1
                      </span>
                      <span>
                        Tap the <Share className="inline h-3.5 w-3.5 align-text-bottom text-blue-600" />{' '}
                        <strong>Share</strong> button in Safari.
                      </span>
                    </li>
                    <li className="flex items-center gap-2">
                      <span className="inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-blue-100 text-[11px] font-semibold text-blue-700 dark:bg-blue-950 dark:text-blue-300">
                        2
                      </span>
                      <span>
                        Scroll down and tap <strong>Add to Home Screen</strong>.
                      </span>
                    </li>
                  </ol>
                </>
              ) : (
                <>
                  <p className="mt-2.5 text-xs leading-relaxed text-slate-600 dark:text-slate-300">
                    {isEmbedded
                      ? 'Open Draftline in its own browser tab (such as your GitHub Pages URL) in Chrome or Edge to install it to your desktop.'
                      : 'Install Draftline as a desktop app to launch it anytime—even without internet:'}
                  </p>
                  <ol className="mt-3 space-y-2 text-xs text-slate-700 dark:text-slate-200">
                    <li className="flex items-start gap-2">
                      <span className="inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-blue-100 text-[11px] font-semibold text-blue-700 dark:bg-blue-950 dark:text-blue-300">
                        1
                      </span>
                      <span>
                        In <strong>Chrome</strong> or <strong>Edge</strong>, click the{' '}
                        <strong>Install</strong> icon on the right side of the address bar (or open the browser menu → <strong>Cast, save, and share → Install page as app</strong>).
                      </span>
                    </li>
                    <li className="flex items-start gap-2">
                      <span className="inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-blue-100 text-[11px] font-semibold text-blue-700 dark:bg-blue-950 dark:text-blue-300">
                        2
                      </span>
                      <span>
                        In <strong>Safari on Mac</strong>, choose <strong>File → Add to Dock</strong>.
                      </span>
                    </li>
                  </ol>
                </>
              )}

              <button
                type="button"
                onClick={() => setShowGuide(false)}
                className="mt-4 w-full rounded-lg bg-slate-900 dark:bg-blue-600 py-2 text-xs font-medium text-white hover:bg-slate-800 dark:hover:bg-blue-700 transition-colors"
              >
                Got it
              </button>
            </div>
          </div>,
          document.body
        )}
    </>
  );
};
