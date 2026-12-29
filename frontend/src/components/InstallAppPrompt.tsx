import { useEffect, useState } from 'react';
import {
  Download,
  ExternalLink,
  MoreVertical,
  PlusSquare,
  Share,
  Smartphone,
  X,
} from 'lucide-react';
import {
  getPwaInstallSnapshot,
  isInstallBannerDismissed,
  setInstallBannerDismissed,
  subscribePwaInstall,
  triggerNativeInstall,
  type PwaInstallSnapshot,
} from '../utils/pwaInstall';

export function InstallAppPrompt() {
  const [snapshot, setSnapshot] = useState<PwaInstallSnapshot>(() => getPwaInstallSnapshot());
  const [dismissed, setDismissed] = useState<boolean>(() => isInstallBannerDismissed());
  const [readyToShow, setReadyToShow] = useState(false);
  const [forceOpen, setForceOpen] = useState(false);
  const [installing, setInstalling] = useState(false);
  const [showManualSteps, setShowManualSteps] = useState(false);

  useEffect(() => {
    const sync = () => setSnapshot(getPwaInstallSnapshot());
    sync();
    const unsubscribe = subscribePwaInstall(sync);

    const handleForceOpen = () => {
      setInstallBannerDismissed(false);
      setDismissed(false);
      setForceOpen(true);
      setReadyToShow(true);
      setShowManualSteps(false);
    };
    window.addEventListener('km100:open-install-prompt', handleForceOpen);

    const timer = window.setTimeout(() => setReadyToShow(true), 350);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener('km100:open-install-prompt', handleForceOpen);
      unsubscribe();
    };
  }, []);

  // Show automatically on link open (mobile or desktop) until installed or dismissed with X
  const shouldDisplay =
    readyToShow && !snapshot.isInstalled && (forceOpen || !dismissed);

  if (!shouldDisplay) return null;

  const handleDismiss = () => {
    setForceOpen(false);
    setDismissed(true);
    setInstallBannerDismissed(true);
  };

  const handleInstallClick = async () => {
    if (!snapshot.canPromptNative) {
      setShowManualSteps(true);
      return;
    }
    setInstalling(true);
    try {
      const outcome = await triggerNativeInstall();
      if (outcome === 'accepted') {
        setDismissed(true);
      } else if (outcome === 'unavailable') {
        setShowManualSteps(true);
      }
    } finally {
      setInstalling(false);
    }
  };

  return (
    <aside
      role="dialog"
      aria-label="Install KM100 Attendance App"
      className="fixed inset-x-0 bottom-0 sm:bottom-5 sm:right-5 sm:left-auto z-50 p-2.5 sm:p-0 sm:w-[360px] pb-[max(0.625rem,env(safe-area-inset-bottom))] sm:pb-0 animate-workspace-enter"
    >
      <div className="rounded-2xl border border-(--km-border-strong) bg-(--km-surface) shadow-2xl overflow-hidden">
        <div className="p-4 space-y-3">
          {/* Header */}
          <div className="flex items-start gap-3">
            <img
              src="/km100-logo.jpg"
              alt="KM100"
              width={44}
              height={44}
              className="h-11 w-11 rounded-xl object-cover border border-(--km-border) shrink-0"
            />
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-1.5">
                <Smartphone className="h-3.5 w-3.5 text-(--km-primary) shrink-0" />
                <h2 className="text-sm font-bold text-(--km-text) truncate">
                  Install KM100 App
                </h2>
              </div>
              <p className="mt-0.5 text-xs text-(--km-text-muted) leading-snug">
                Add to your home screen for full-screen QR scanning and 1-tap access.
              </p>
            </div>
            <button
              type="button"
              onClick={handleDismiss}
              aria-label="Dismiss install prompt"
              className="inline-flex h-9 w-9 -mt-1 -mr-1 shrink-0 items-center justify-center rounded-lg text-(--km-text-muted) hover:bg-(--km-surface-muted) hover:text-(--km-text) cursor-pointer"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          {/* Platform-specific action or instructions */}
          {snapshot.canPromptNative ? (
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={installing}
                onClick={() => void handleInstallClick()}
                className="flex-1 inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-(--km-primary) hover:bg-(--km-primary-hover) disabled:opacity-60 px-4 text-xs font-bold text-white transition-colors cursor-pointer"
              >
                <Download className="h-4 w-4 shrink-0" />
                <span>{installing ? 'Opening Installer…' : 'Download & Install App'}</span>
              </button>
              <button
                type="button"
                onClick={handleDismiss}
                className="min-h-11 rounded-xl border border-(--km-border-strong) bg-(--km-surface-muted) hover:bg-(--km-surface) px-3.5 text-xs font-semibold text-(--km-text-muted) hover:text-(--km-text) transition-colors cursor-pointer"
              >
                Later
              </button>
            </div>
          ) : snapshot.isInAppBrowser ? (
            <div className="space-y-2.5">
              <div className="rounded-xl border border-amber-200 dark:border-amber-900/60 bg-amber-50 dark:bg-amber-950/35 px-3 py-2.5 text-xs text-amber-900 dark:text-amber-200 leading-relaxed">
                <div className="flex items-start gap-2">
                  <ExternalLink className="h-4 w-4 mt-0.5 shrink-0" />
                  <span>
                    Opened inside an in-app browser. Tap the menu (<strong>⋯</strong>) and choose{' '}
                    <strong>Open in Chrome</strong> or <strong>Open in Safari</strong> to install the app.
                  </span>
                </div>
              </div>
              <button
                type="button"
                onClick={handleDismiss}
                className="w-full min-h-11 rounded-xl border border-(--km-border-strong) bg-(--km-surface-muted) px-3.5 text-xs font-semibold text-(--km-text) cursor-pointer"
              >
                Got it
              </button>
            </div>
          ) : snapshot.isIos ? (
            <div className="space-y-2.5">
              <ol className="rounded-xl border border-(--km-border) bg-(--km-surface-muted)/60 px-3 py-2.5 space-y-2 text-xs text-(--km-text)">
                <li className="flex items-center gap-2">
                  <span className="inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-(--km-primary) text-[10px] font-bold text-white">
                    1
                  </span>
                  <span className="flex items-center gap-1 flex-wrap">
                    Tap the <Share className="inline h-3.5 w-3.5 text-(--km-primary)" />{' '}
                    <strong>Share</strong> button in Safari
                  </span>
                </li>
                <li className="flex items-center gap-2">
                  <span className="inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-(--km-primary) text-[10px] font-bold text-white">
                    2
                  </span>
                  <span className="flex items-center gap-1 flex-wrap">
                    Tap <PlusSquare className="inline h-3.5 w-3.5 text-(--km-primary)" />{' '}
                    <strong>Add to Home Screen</strong> → <strong>Add</strong>
                  </span>
                </li>
              </ol>
              <button
                type="button"
                onClick={handleDismiss}
                className="w-full min-h-11 rounded-xl bg-(--km-primary) hover:bg-(--km-primary-hover) px-4 text-xs font-bold text-white cursor-pointer"
              >
                Got it
              </button>
            </div>
          ) : (
            <div className="space-y-2.5">
              {showManualSteps ? (
                <div className="rounded-xl border border-(--km-border) bg-(--km-surface-muted)/60 px-3 py-2.5 text-xs text-(--km-text) leading-relaxed">
                  {snapshot.isMobile ? (
                    <>
                      Tap your browser menu (
                      <MoreVertical className="inline h-3.5 w-3.5 text-(--km-primary)" />) at the top
                      right, then tap <strong>Install app</strong> or <strong>Add to Home screen</strong>.
                    </>
                  ) : (
                    <>
                      Click the <strong>Install icon</strong> in your browser address bar, or open
                      the browser menu (
                      <MoreVertical className="inline h-3.5 w-3.5 text-(--km-primary)" />) →{' '}
                      <strong>Install KM100 Student QR Attendance</strong>.
                    </>
                  )}
                </div>
              ) : null}
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => void handleInstallClick()}
                  className="flex-1 inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-(--km-primary) hover:bg-(--km-primary-hover) px-4 text-xs font-bold text-white transition-colors cursor-pointer"
                >
                  <Download className="h-4 w-4 shrink-0" />
                  <span>{showManualSteps ? 'Follow Steps Above' : 'Install App'}</span>
                </button>
                <button
                  type="button"
                  onClick={handleDismiss}
                  className="min-h-11 rounded-xl border border-(--km-border-strong) bg-(--km-surface-muted) px-3.5 text-xs font-semibold text-(--km-text-muted) hover:text-(--km-text) cursor-pointer"
                >
                  Later
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </aside>
  );
}
