export interface BeforeInstallPromptEvent extends Event {
  readonly platforms: string[];
  readonly userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
  prompt(): Promise<void>;
}

export interface PwaInstallSnapshot {
  canPromptNative: boolean;
  isInstalled: boolean;
  isIos: boolean;
  isInAppBrowser: boolean;
  isMobile: boolean;
}

const DISMISS_STORAGE_KEY = 'km100-pwa-install-dismissed';

let deferredPrompt: BeforeInstallPromptEvent | null = null;
let installedFlag = false;
let initialized = false;
const listeners = new Set<() => void>();

export function detectIsIos(userAgent: string, maxTouchPoints = 0): boolean {
  if (/iphone|ipad|ipod/i.test(userAgent)) return true;
  if (/macintosh/i.test(userAgent) && maxTouchPoints > 1) return true;
  return false;
}

export function detectIsInAppBrowser(userAgent: string): boolean {
  return /FBAN|FBAV|Instagram|Line\/|MicroMessenger|Viber|Twitter|Snapchat/i.test(userAgent);
}

export function detectIsMobile(userAgent: string, maxTouchPoints = 0): boolean {
  if (/android|iphone|ipad|ipod|mobile|tablet/i.test(userAgent)) return true;
  return detectIsIos(userAgent, maxTouchPoints);
}

export function detectIsStandalone(): boolean {
  if (typeof window === 'undefined') return false;
  const mqStandalone =
    typeof window.matchMedia === 'function' &&
    (window.matchMedia('(display-mode: standalone)').matches ||
      window.matchMedia('(display-mode: fullscreen)').matches);
  const navStandalone = Boolean(
    (window.navigator as Navigator & { standalone?: boolean }).standalone
  );
  return mqStandalone || navStandalone;
}

function notify() {
  for (const fn of listeners) {
    fn();
  }
}

export function initPwaInstallCapture(): void {
  if (initialized || typeof window === 'undefined') return;
  initialized = true;
  installedFlag = detectIsStandalone();

  window.addEventListener('beforeinstallprompt', (event) => {
    event.preventDefault();
    deferredPrompt = event as BeforeInstallPromptEvent;
    notify();
  });

  window.addEventListener('appinstalled', () => {
    deferredPrompt = null;
    installedFlag = true;
    notify();
  });

  if (typeof window.matchMedia === 'function') {
    const mq = window.matchMedia('(display-mode: standalone)');
    const onChange = (e: MediaQueryListEvent) => {
      if (e.matches) {
        installedFlag = true;
        deferredPrompt = null;
        notify();
      }
    };
    if (typeof mq.addEventListener === 'function') {
      mq.addEventListener('change', onChange);
    }
  }
}

export function getPwaInstallSnapshot(): PwaInstallSnapshot {
  const ua = typeof navigator !== 'undefined' ? navigator.userAgent : '';
  const touchPoints = typeof navigator !== 'undefined' ? navigator.maxTouchPoints ?? 0 : 0;
  const isInstalled = installedFlag || detectIsStandalone();

  return {
    canPromptNative: Boolean(deferredPrompt) && !isInstalled,
    isInstalled,
    isIos: detectIsIos(ua, touchPoints),
    isInAppBrowser: detectIsInAppBrowser(ua),
    isMobile: detectIsMobile(ua, touchPoints),
  };
}

export function subscribePwaInstall(listener: () => void): () => void {
  initPwaInstallCapture();
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export async function triggerNativeInstall(): Promise<'accepted' | 'dismissed' | 'unavailable'> {
  if (!deferredPrompt) return 'unavailable';
  const promptEvent = deferredPrompt;
  try {
    await promptEvent.prompt();
    const { outcome } = await promptEvent.userChoice;
    if (outcome === 'accepted') {
      deferredPrompt = null;
      installedFlag = true;
      notify();
      return 'accepted';
    }
    return 'dismissed';
  } catch {
    return 'unavailable';
  }
}

export function isInstallBannerDismissed(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    return window.sessionStorage.getItem(DISMISS_STORAGE_KEY) === '1';
  } catch {
    return false;
  }
}

export function setInstallBannerDismissed(dismissed: boolean): void {
  if (typeof window === 'undefined') return;
  try {
    if (dismissed) {
      window.sessionStorage.setItem(DISMISS_STORAGE_KEY, '1');
    } else {
      window.sessionStorage.removeItem(DISMISS_STORAGE_KEY);
    }
  } catch {
    // Ignore storage errors
  }
}

// Test helper for unit tests
export function __resetPwaInstallForTests(mockPrompt: BeforeInstallPromptEvent | null = null): void {
  deferredPrompt = mockPrompt;
  installedFlag = false;
  notify();
}
