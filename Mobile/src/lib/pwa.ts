export interface BeforeInstallPromptEvent extends Event {
  readonly platforms?: string[];
  readonly userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
  prompt(): Promise<void>;
}

export type PwaState = {
  isStandalone: boolean;
  isIosSafari: boolean;
  canPromptInstall: boolean;
  updateAvailable: boolean;
  online: boolean;
};

export function isStandaloneDisplay(): boolean {
  if (typeof window === 'undefined') return false;
  const matchStandalone =
    typeof window.matchMedia === 'function' &&
    (window.matchMedia('(display-mode: standalone)').matches ||
      window.matchMedia('(display-mode: window-controls-overlay)').matches);
  const iosStandalone = Boolean(
    (window.navigator as (Navigator & { standalone?: boolean }) | undefined)
      ?.standalone
  );
  return matchStandalone || iosStandalone;
}

export function detectIosSafari(): boolean {
  if (typeof navigator === 'undefined') return false;
  const ua = navigator.userAgent || '';
  const isIos = /iPad|iPhone|iPod/.test(ua);
  const isSafari = /Safari/.test(ua) && !/CriOS|FxiOS|EdgiOS|OPiOS/.test(ua);
  return isIos && isSafari;
}

let deferredPrompt: BeforeInstallPromptEvent | null = null;
let waitingWorker: ServiceWorker | null = null;
let refreshing = false;
const listeners = new Set<() => void>();

function computePwaSnapshot(): PwaState {
  return {
    isStandalone: isStandaloneDisplay(),
    isIosSafari: detectIosSafari(),
    canPromptInstall: Boolean(deferredPrompt),
    updateAvailable: Boolean(waitingWorker),
    online: typeof navigator !== 'undefined' ? navigator.onLine !== false : true,
  };
}

let cachedSnapshot: PwaState = computePwaSnapshot();

function updateSnapshotAndNotify() {
  const next = computePwaSnapshot();
  if (
    next.isStandalone === cachedSnapshot.isStandalone &&
    next.isIosSafari === cachedSnapshot.isIosSafari &&
    next.canPromptInstall === cachedSnapshot.canPromptInstall &&
    next.updateAvailable === cachedSnapshot.updateAvailable &&
    next.online === cachedSnapshot.online
  ) {
    return;
  }
  cachedSnapshot = next;
  for (const listener of listeners) {
    try {
      listener();
    } catch {}
  }
}

export function subscribePwaState(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function getPwaSnapshot(): PwaState {
  return cachedSnapshot;
}

export async function promptPwaInstall(): Promise<'accepted' | 'dismissed' | 'unavailable'> {
  if (!deferredPrompt) return 'unavailable';
  const promptEvent = deferredPrompt;
  deferredPrompt = null;
  updateSnapshotAndNotify();
  await promptEvent.prompt();
  const choice = await promptEvent.userChoice.catch(() => ({ outcome: 'dismissed' as const }));
  return choice.outcome;
}

export function applyPwaUpdate() {
  if (!waitingWorker) return;
  waitingWorker.postMessage({ type: 'SKIP_WAITING' });
}

export function initPwa() {
  if (typeof window === 'undefined') return () => {};

  const onBeforeInstallPrompt = (event: Event) => {
    event.preventDefault();
    deferredPrompt = event as BeforeInstallPromptEvent;
    updateSnapshotAndNotify();
  };
  const onAppInstalled = () => {
    deferredPrompt = null;
    updateSnapshotAndNotify();
  };
  const onEnvironmentChange = () => {
    updateSnapshotAndNotify();
  };

  window.addEventListener('beforeinstallprompt', onBeforeInstallPrompt);
  window.addEventListener('appinstalled', onAppInstalled);
  window.addEventListener('online', onEnvironmentChange);
  window.addEventListener('offline', onEnvironmentChange);

  const standaloneMedia =
    typeof window.matchMedia === 'function'
      ? window.matchMedia('(display-mode: standalone)')
      : null;
  standaloneMedia?.addEventListener?.('change', onEnvironmentChange);

  let onControllerChange: (() => void) | null = null;
  if ('serviceWorker' in navigator) {
    const hadController = Boolean(navigator.serviceWorker.controller);
    onControllerChange = () => {
      if (!hadController || refreshing) return;
      refreshing = true;
      window.location.reload();
    };
    navigator.serviceWorker.addEventListener('controllerchange', onControllerChange);

    navigator.serviceWorker
      .register('/sw.js', { scope: '/', updateViaCache: 'none' })
      .then((registration) => {
        void registration.update().catch(() => {});
        if (registration.waiting) {
          waitingWorker = registration.waiting;
          updateSnapshotAndNotify();
        }
        registration.addEventListener('updatefound', () => {
          const installing = registration.installing;
          if (!installing) return;
          installing.addEventListener('statechange', () => {
            if (installing.state === 'installed' && navigator.serviceWorker.controller) {
              waitingWorker = registration.waiting || installing;
              updateSnapshotAndNotify();
            }
          });
        });
      })
      .catch(() => {});
  }

  updateSnapshotAndNotify();

  return () => {
    window.removeEventListener('beforeinstallprompt', onBeforeInstallPrompt);
    window.removeEventListener('appinstalled', onAppInstalled);
    window.removeEventListener('online', onEnvironmentChange);
    window.removeEventListener('offline', onEnvironmentChange);
    standaloneMedia?.removeEventListener?.('change', onEnvironmentChange);
    if (onControllerChange && 'serviceWorker' in navigator) {
      navigator.serviceWorker.removeEventListener('controllerchange', onControllerChange);
    }
  };
}
