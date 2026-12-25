import { useEffect, useState } from 'react';
import { useRegisterSW } from 'virtual:pwa-register/react';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

const isStandalone = () =>
  window.matchMedia?.('(display-mode: standalone)').matches || (navigator as Navigator & { standalone?: boolean }).standalone === true;

/** "Install app" button, shown only when the browser offers installation. */
export function InstallButton() {
  const [evt, setEvt] = useState<BeforeInstallPromptEvent | null>(null);
  useEffect(() => {
    if (isStandalone()) return;
    const onPrompt = (e: Event) => {
      e.preventDefault();
      setEvt(e as BeforeInstallPromptEvent);
    };
    const onInstalled = () => setEvt(null);
    window.addEventListener('beforeinstallprompt', onPrompt);
    window.addEventListener('appinstalled', onInstalled);
    return () => {
      window.removeEventListener('beforeinstallprompt', onPrompt);
      window.removeEventListener('appinstalled', onInstalled);
    };
  }, []);
  if (!evt) return null;
  return (
    <button
      type="button"
      className="install-btn"
      title="Install The Java Loom as an app (works offline)"
      onClick={async () => {
        await evt.prompt();
        await evt.userChoice.catch(() => undefined);
        setEvt(null);
      }}
    >
      <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
        <path d="M12 3v12M7 10l5 5 5-5M5 21h14" />
      </svg>
      <span className="install-label">Install app</span>
    </button>
  );
}

/** Toasts for "ready to work offline" and "new version available". */
export function PwaToasts() {
  const {
    offlineReady: [offlineReady, setOfflineReady],
    needRefresh: [needRefresh, setNeedRefresh],
    updateServiceWorker,
  } = useRegisterSW({
    onRegisteredSW(_url, reg) {
      // check for a new deploy every hour while the app stays open
      if (reg) setInterval(() => reg.update().catch(() => undefined), 60 * 60 * 1000);
    },
  });

  // The new worker takes over by itself (skipWaiting), so "needRefresh" no longer fires. A tab that
  // was open across a deploy still runs the old code, though: offer a reload when control changes.
  useEffect(() => {
    const sw = navigator.serviceWorker;
    if (!sw?.controller) return; // first install, not an update
    const onChange = () => setNeedRefresh(true);
    sw.addEventListener('controllerchange', onChange);
    return () => sw.removeEventListener('controllerchange', onChange);
  }, [setNeedRefresh]);

  useEffect(() => {
    if (!offlineReady) return;
    const t = setTimeout(() => setOfflineReady(false), 5000);
    return () => clearTimeout(t);
  }, [offlineReady, setOfflineReady]);

  if (!offlineReady && !needRefresh) return null;
  return (
    <div className="pwa-toast" role="status">
      {needRefresh ? (
        <>
          <span>
            <b>New version available.</b> Reload to get the latest lessons and playgrounds.
          </span>
          <span className="pwa-toast-actions">
            <button type="button" className="btn small primary" onClick={() => void updateServiceWorker(true).finally(() => window.location.reload())}>
              Reload
            </button>
            <button type="button" className="btn small" onClick={() => setNeedRefresh(false)}>
              Later
            </button>
          </span>
        </>
      ) : (
        <span>
          <b>Ready to work offline.</b> Every lesson and playground is now cached on this device.
        </span>
      )}
    </div>
  );
}
