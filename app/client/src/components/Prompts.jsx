import { useEffect, useState } from 'preact/hooks';
import { post } from '../lib/api.js';
import { refreshMe } from '../store.js';
import { BottomSheet, toast } from './ui.jsx';
import { IconBell, IconShare, IconPlus } from './icons.jsx';

const store = {
  get: (k) => { try { return localStorage.getItem(k); } catch { return null; } },
  set: (k, v) => { try { localStorage.setItem(k, v); } catch { /* private mode */ } },
};

export const isStandalone = () => window.matchMedia?.('(display-mode: standalone)').matches || navigator.standalone === true;
const isIOS = () => /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const pushSupported = () => 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;

function keyToBytes(base64) {
  const pad = '='.repeat((4 - (base64.length % 4)) % 4);
  const raw = atob((base64 + pad).replace(/-/g, '+').replace(/_/g, '/'));
  return Uint8Array.from(raw, (c) => c.charCodeAt(0));
}

/** Asks for notifications once, after sign-in, with a reason. Hidden where push can't work. */
export function PushPrompt({ push }) {
  const [hidden, setHidden] = useState(() => !!store.get('santa:push-dismissed'));
  const [busy, setBusy] = useState(false);
  // iPhones only allow web push from the installed app.
  if (hidden || push.subscribed || !pushSupported() || (isIOS() && !isStandalone()) || Notification.permission === 'denied') return null;

  const enable = async () => {
    setBusy(true);
    try {
      const perm = await Notification.requestPermission();
      if (perm !== 'granted') { setHidden(true); store.set('santa:push-dismissed', '1'); return; }
      const reg = await navigator.serviceWorker.ready;
      const sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keyToBytes(push.publicKey) });
      await post('/push/subscribe', { subscription: sub.toJSON() });
      toast('Notifications on');
      await refreshMe();
    } catch {
      toast('Couldn’t turn on notifications here.');
    } finally { setBusy(false); }
  };

  return (
    <div class="notice push-prompt">
      <IconBell />
      <div class="stack" style={{ '--gap': '8px' }}>
        <p><b>Want a nudge when names are drawn?</b> We’ll also tell you when your Santa asks you something. Nothing else.</p>
        <div class="row">
          <button class="btn small pine" onClick={enable} disabled={busy}>Turn on notifications</button>
          <button class="link" onClick={() => { setHidden(true); store.set('santa:push-dismissed', '1'); }}>Not now</button>
        </div>
      </div>
    </div>
  );
}

/** iPhone Safari, not installed: show how to add to the Home Screen. Once, then on request. */
export function InstallSheet() {
  const [open, setOpen] = useState(false);
  useEffect(() => {
    if (isIOS() && !isStandalone() && !store.get('santa:install-dismissed')) {
      const t = setTimeout(() => setOpen(true), 1800);
      return () => clearTimeout(t);
    }
  }, []);
  if (!open) return null;
  const close = () => { setOpen(false); store.set('santa:install-dismissed', '1'); };
  return (
    <BottomSheet onClose={close} label="Add to Home Screen">
      <div class="install">
        <img src="/icons/apple-touch-icon.png" alt="" width="64" height="64" class="install-icon" />
        <h2>Keep it on your Home Screen</h2>
        <p class="muted">It opens like an app, and it can tell you when names are drawn.</p>
        <ol class="steps">
          <li><span class="step-n">1</span><span>Tap <span class="kbd"><IconShare /> Share</span> at the bottom of Safari.</span></li>
          <li><span class="step-n">2</span><span>Scroll down and tap <span class="kbd"><IconPlus /> Add to Home Screen</span></span></li>
          <li><span class="step-n">3</span><span>Tap <b>Add</b>. Look for the little red-sealed tag.</span></li>
        </ol>
        <button class="btn block pine" onClick={close}>Got it</button>
      </div>
    </BottomSheet>
  );
}
