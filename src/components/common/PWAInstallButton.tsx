import React, { useState } from 'react';
import { createPortal } from 'react-dom';
import { Download, Share, MoreVertical, PlusSquare, Smartphone, X, CheckCircle2 } from 'lucide-react';
import { usePWAInstall } from '../../hooks/usePWAInstall';
import { LibraryProLogo } from './LibraryProLogo';

interface PWAInstallButtonProps {
  variant?: 'header-compact' | 'menu-item' | 'login-pill';
  className?: string;
  label?: string;
  sublabel?: string;
  onAfterClick?: () => void;
}

/**
 * Mobile/tablet PWA installation button.
 * - Uses native `beforeinstallprompt` on Android Chrome / Chromium when available.
 * - Hides automatically when already installed in standalone mode.
 * - Opens simple browser-specific instructions when native prompt isn't supported.
 */
export const PWAInstallButton: React.FC<PWAInstallButtonProps> = ({
  variant = 'menu-item',
  className = '',
  label = 'Install App',
  sublabel = 'Add LibraryPro to home screen',
  onAfterClick,
}) => {
  const { isInstallable, isInstalled, isIOS, isAndroid, install } = usePWAInstall();
  const [showInstructions, setShowInstructions] = useState(false);

  // Never display when the app is already installed / running in standalone mode
  if (isInstalled) {
    return null;
  }

  const handleClick = async () => {
    if (isInstallable) {
      const outcome = await install();
      if (outcome === 'accepted') {
        onAfterClick?.();
      }
      return;
    }
    setShowInstructions(true);
  };

  const instructionsModal =
    showInstructions && typeof document !== 'undefined'
      ? createPortal(
          <div
            className="fixed inset-0 z-[100] flex items-end sm:items-center justify-center bg-slate-950/70 backdrop-blur-xs p-0 sm:p-4"
            onClick={() => setShowInstructions(false)}
            role="dialog"
            aria-modal="true"
            aria-labelledby="pwa-install-title"
          >
            <div
              className="w-full sm:max-w-sm bg-white text-slate-900 rounded-t-3xl sm:rounded-3xl p-5 pb-7 sm:p-6 shadow-2xl border border-slate-200 animate-in fade-in-50 slide-in-from-bottom-4 duration-200"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-start justify-between gap-3 mb-4">
                <div className="flex items-center gap-3">
                  <LibraryProLogo size="lg" />
                  <div>
                    <h3 id="pwa-install-title" className="text-base font-black text-slate-900 leading-tight">
                      Install LibraryPro App
                    </h3>
                    <p className="text-xs text-slate-500 mt-0.5">
                      Fast full-screen access from your home screen
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setShowInstructions(false)}
                  aria-label="Close install instructions"
                  className="p-1.5 rounded-xl text-slate-400 hover:text-slate-700 hover:bg-slate-100 cursor-pointer shrink-0"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              {isIOS ? (
                <div className="space-y-3 text-xs text-slate-700">
                  <p className="font-semibold text-slate-800">On iPhone or iPad (Safari):</p>
                  <ol className="space-y-2.5">
                    <li className="flex items-start gap-2.5 p-2.5 rounded-xl bg-slate-50 border border-slate-200/80">
                      <span className="w-5 h-5 rounded-full bg-[#071b48] text-amber-300 font-bold text-[11px] flex items-center justify-center shrink-0">
                        1
                      </span>
                      <span className="leading-relaxed">
                        Tap the <Share className="w-3.5 h-3.5 inline mx-0.5 text-indigo-600" />{' '}
                        <strong>Share</strong> button in the browser toolbar.
                      </span>
                    </li>
                    <li className="flex items-start gap-2.5 p-2.5 rounded-xl bg-slate-50 border border-slate-200/80">
                      <span className="w-5 h-5 rounded-full bg-[#071b48] text-amber-300 font-bold text-[11px] flex items-center justify-center shrink-0">
                        2
                      </span>
                      <span className="leading-relaxed">
                        Scroll down and tap <PlusSquare className="w-3.5 h-3.5 inline mx-0.5 text-indigo-600" />{' '}
                        <strong>Add to Home Screen</strong>.
                      </span>
                    </li>
                    <li className="flex items-start gap-2.5 p-2.5 rounded-xl bg-slate-50 border border-slate-200/80">
                      <span className="w-5 h-5 rounded-full bg-[#071b48] text-amber-300 font-bold text-[11px] flex items-center justify-center shrink-0">
                        3
                      </span>
                      <span className="leading-relaxed">
                        Tap <strong>Add</strong> in the top-right corner to install LibraryPro.
                      </span>
                    </li>
                  </ol>
                </div>
              ) : (
                <div className="space-y-3 text-xs text-slate-700">
                  <p className="font-semibold text-slate-800">
                    {isAndroid
                      ? 'On Android Chrome / Mobile Browser:'
                      : 'Install from your Browser Menu:'}
                  </p>
                  <ol className="space-y-2.5">
                    <li className="flex items-start gap-2.5 p-2.5 rounded-xl bg-slate-50 border border-slate-200/80">
                      <span className="w-5 h-5 rounded-full bg-[#071b48] text-amber-300 font-bold text-[11px] flex items-center justify-center shrink-0">
                        1
                      </span>
                      <span className="leading-relaxed">
                        Tap the <MoreVertical className="w-3.5 h-3.5 inline mx-0.5 text-slate-700" />{' '}
                        <strong>menu</strong> icon in the top-right corner of your browser.
                      </span>
                    </li>
                    <li className="flex items-start gap-2.5 p-2.5 rounded-xl bg-slate-50 border border-slate-200/80">
                      <span className="w-5 h-5 rounded-full bg-[#071b48] text-amber-300 font-bold text-[11px] flex items-center justify-center shrink-0">
                        2
                      </span>
                      <span className="leading-relaxed">
                        Choose <strong>Install app</strong> or <strong>Add to Home screen</strong>.
                      </span>
                    </li>
                    <li className="flex items-start gap-2.5 p-2.5 rounded-xl bg-slate-50 border border-slate-200/80">
                      <span className="w-5 h-5 rounded-full bg-[#071b48] text-amber-300 font-bold text-[11px] flex items-center justify-center shrink-0">
                        3
                      </span>
                      <span className="leading-relaxed">
                        Tap <strong>Install</strong> to open LibraryPro in standalone app mode.
                      </span>
                    </li>
                  </ol>
                </div>
              )}

              <div className="mt-4 flex items-center gap-2 text-[11px] text-emerald-700 bg-emerald-50 border border-emerald-200 rounded-xl px-3 py-2">
                <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-600" />
                <span>Opens without browser bars just like a native mobile app.</span>
              </div>

              <button
                type="button"
                onClick={() => setShowInstructions(false)}
                className="mt-4 w-full py-2.5 rounded-xl bg-[#071b48] hover:bg-[#0d2763] text-white text-xs font-bold transition cursor-pointer"
              >
                Got It
              </button>
            </div>
          </div>,
          document.body
        )
      : null;

  if (variant === 'header-compact') {
    return (
      <>
        <button
          type="button"
          onClick={handleClick}
          aria-label="Install LibraryPro App"
          title="Install LibraryPro App"
          className={`inline-flex items-center justify-center gap-1.5 h-9 px-2.5 rounded-xl bg-[#071b48] hover:bg-[#0e2a6b] text-amber-300 border border-amber-400/50 text-xs font-bold shadow-xs active:scale-95 transition cursor-pointer shrink-0 ${className}`}
        >
          <Download className="w-3.5 h-3.5 shrink-0" />
          <span className="hidden sm:inline">{label}</span>
        </button>
        {instructionsModal}
      </>
    );
  }

  if (variant === 'login-pill') {
    return (
      <>
        <button
          type="button"
          onClick={handleClick}
          aria-label="Install LibraryPro App"
          className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-amber-400 hover:bg-amber-300 text-[#071b48] text-xs font-black shadow-md shadow-amber-500/20 active:scale-95 transition cursor-pointer shrink-0 ${className}`}
        >
          <Download className="w-3.5 h-3.5 shrink-0" />
          <span>{label}</span>
        </button>
        {instructionsModal}
      </>
    );
  }

  return (
    <>
      <button
        type="button"
        onClick={handleClick}
        className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-xl bg-gradient-to-r from-[#071b48] to-[#0f2f73] hover:from-[#0d2660] hover:to-[#163c8c] text-white border border-amber-400/50 shadow-sm active:scale-[0.99] transition cursor-pointer text-left ${className}`}
      >
        <div className="w-8 h-8 rounded-lg bg-amber-400/20 text-amber-300 flex items-center justify-center shrink-0">
          {isInstallable ? <Download className="w-4 h-4" /> : <Smartphone className="w-4 h-4" />}
        </div>
        <div className="min-w-0 flex-1 leading-tight">
          <span className="block text-xs font-black text-amber-300 truncate">{label}</span>
          <span className="block text-[10px] text-slate-200/85 truncate mt-0.5">{sublabel}</span>
        </div>
      </button>
      {instructionsModal}
    </>
  );
};
