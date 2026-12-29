import { describe, expect, it, vi } from 'vitest';
import {
  __resetPwaInstallForTests,
  detectIsInAppBrowser,
  detectIsIos,
  detectIsMobile,
  getPwaInstallSnapshot,
  triggerNativeInstall,
  type BeforeInstallPromptEvent,
} from '../pwaInstall';

describe('PWA Install Prompt & Platform Detection', () => {
  it('detects iOS devices including iPadOS desktop-class Safari', () => {
    expect(
      detectIsIos(
        'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15',
        5
      )
    ).toBe(true);
    expect(
      detectIsIos(
        'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15',
        5
      )
    ).toBe(true);
    expect(
      detectIsIos(
        'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15',
        0
      )
    ).toBe(false);
    expect(
      detectIsIos(
        'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 Chrome/128.0',
        5
      )
    ).toBe(false);
  });

  it('detects Messenger / Facebook / Viber in-app browsers vs normal browsers', () => {
    expect(detectIsInAppBrowser('Mozilla/5.0 ... FBAN/FBIOS;FBAV/450.0')).toBe(true);
    expect(detectIsInAppBrowser('Mozilla/5.0 ... Instagram 320.0')).toBe(true);
    expect(detectIsInAppBrowser('Mozilla/5.0 ... Viber/21.0')).toBe(true);
    expect(
      detectIsInAppBrowser(
        'Mozilla/5.0 (Linux; Android 14; SM-S918B) AppleWebKit/537.36 Chrome/128.0 Mobile Safari/537.36'
      )
    ).toBe(false);
    expect(
      detectIsMobile(
        'Mozilla/5.0 (Linux; Android 14; SM-S918B) AppleWebKit/537.36 Chrome/128.0 Mobile Safari/537.36',
        5
      )
    ).toBe(true);
  });

  it('triggers captured beforeinstallprompt and marks app installed on accept', async () => {
    const promptSpy = vi.fn().mockResolvedValue(undefined);
    const mockEvent = {
      platforms: ['web'],
      prompt: promptSpy,
      userChoice: Promise.resolve({ outcome: 'accepted' as const, platform: 'web' }),
    } as unknown as BeforeInstallPromptEvent;

    __resetPwaInstallForTests(mockEvent);
    expect(getPwaInstallSnapshot().canPromptNative).toBe(true);

    const outcome = await triggerNativeInstall();
    expect(promptSpy).toHaveBeenCalledTimes(1);
    expect(outcome).toBe('accepted');
    expect(getPwaInstallSnapshot().isInstalled).toBe(true);
    expect(getPwaInstallSnapshot().canPromptNative).toBe(false);

    __resetPwaInstallForTests(null);
  });
});
