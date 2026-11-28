import { useEffect, useRef, useState } from 'preact/hooks';
import { paperFor } from '../lib/pattern.js';
import { IconBack, IconBauble, IconHome, IconTag, IconWorkshop } from './icons.jsx';
import { reducedMotion } from '../lib/motion.js';

export function Avatar({ person, size = 52, class: cls = '' }) {
  const paper = paperFor(person?.id || 'nobody', 24);
  const initial = (person?.name || '?').trim().charAt(0).toUpperCase();
  return (
    <span class={`avatar ${cls}`} style={{ '--size': `${size}px`, backgroundImage: paper.css, backgroundColor: paper.paper }}>
      <span class="face">
        {person?.photo ? <img src={person.photo} alt="" loading="lazy" /> : <span class="initial" aria-hidden="true">{initial}</span>}
      </span>
    </span>
  );
}

export function TopBar({ back, title, children }) {
  return (
    <header class="topbar on-table">
      {back && (
        <a class="back" href={back} aria-label="Back">
          <IconBack /> <span>Back</span>
        </a>
      )}
      {title && <span class="title">{title}</span>}
      <span class="spacer" />
      {children}
    </header>
  );
}

export function TabBar({ path, isAdmin }) {
  const cur = (p) => (p === '/' ? path === '/' || path.startsWith('/gift') || path.startsWith('/circle') || path.startsWith('/group') : path.startsWith(p)) ? 'page' : undefined;
  return (
    <div class="tabs">
      <nav aria-label="Main">
        <a href="/" aria-current={cur('/')}><IconHome /><span>Home</span></a>
        <a href="/me" aria-current={cur('/me')}><IconTag /><span>My tag</span></a>
        {isAdmin && <a href="/workshop" aria-current={cur('/workshop')}><IconWorkshop /><span>Workshop</span></a>}
      </nav>
    </div>
  );
}

export function Loading({ label = 'Loading' }) {
  return (
    <div class="loading" role="status" aria-label={label}>
      <IconBauble class="bauble" />
    </div>
  );
}

let toastSetter = null;
export function toast(message) { toastSetter?.(message); }
export function ToastHost() {
  const [msg, setMsg] = useState(null);
  const timer = useRef();
  useEffect(() => {
    toastSetter = (m) => { setMsg(m); clearTimeout(timer.current); timer.current = setTimeout(() => setMsg(null), 2600); };
    return () => { toastSetter = null; };
  }, []);
  return msg ? <div class="toast" role="status" key={msg}>{msg}</div> : null;
}

export function BottomSheet({ onClose, children, label }) {
  useEffect(() => {
    const onKey = (e) => e.key === 'Escape' && onClose();
    document.addEventListener('keydown', onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => { document.removeEventListener('keydown', onKey); document.body.style.overflow = prev; };
  }, []);
  return (
    <>
      <div class="scrim" onClick={onClose} />
      <div class="bottom-sheet" role="dialog" aria-modal="true" aria-label={label}>
        <div class="grabber" />
        {children}
      </div>
    </>
  );
}

/** Gentle snowfall on a canvas. Off for reduced motion. */
export function Snow({ count = 36 }) {
  const ref = useRef();
  useEffect(() => {
    if (reducedMotion()) return;
    const canvas = ref.current;
    const ctx = canvas.getContext('2d');
    let w; let h; let raf;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const resize = () => {
      w = canvas.clientWidth; h = canvas.clientHeight;
      canvas.width = w * dpr; canvas.height = h * dpr;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    resize();
    window.addEventListener('resize', resize);
    const flakes = Array.from({ length: count }, () => ({
      x: Math.random() * w, y: Math.random() * h, r: 0.8 + Math.random() * 2.2,
      s: 0.25 + Math.random() * 0.55, phase: Math.random() * Math.PI * 2, o: 0.35 + Math.random() * 0.5,
    }));
    let last = performance.now();
    const tick = (t) => {
      const dt = Math.min(50, t - last) / 16.67; last = t;
      ctx.clearRect(0, 0, w, h);
      for (const f of flakes) {
        f.y += f.s * dt; f.phase += 0.012 * dt;
        const x = f.x + Math.sin(f.phase) * 12 * f.s;
        if (f.y > h + 4) { f.y = -4; f.x = Math.random() * w; }
        ctx.beginPath(); ctx.arc(x, f.y, f.r, 0, Math.PI * 2);
        ctx.fillStyle = `rgba(255, 250, 240, ${f.o})`; ctx.fill();
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    const onVis = () => { if (document.hidden) cancelAnimationFrame(raf); else { last = performance.now(); raf = requestAnimationFrame(tick); } };
    document.addEventListener('visibilitychange', onVis);
    return () => { cancelAnimationFrame(raf); window.removeEventListener('resize', resize); document.removeEventListener('visibilitychange', onVis); };
  }, []);
  return <canvas class="snow" ref={ref} aria-hidden="true" />;
}

export function Field({ label, hint, error, children }) {
  return (
    <label class="field">
      <span>{label}</span>
      {children}
      {error ? <div class="err">{error}</div> : hint ? <div class="hint">{hint}</div> : null}
    </label>
  );
}

/** Textarea that grows with its text. */
export function AutoTextarea(props) {
  const ref = useRef();
  const fit = () => { const el = ref.current; if (!el) return; el.style.height = 'auto'; el.style.height = `${Math.max(96, el.scrollHeight)}px`; };
  useEffect(fit, [props.value]);
  return <textarea ref={ref} class="textarea" rows={3} {...props} onInput={(e) => { fit(); props.onInput?.(e); }} />;
}

export const firstName = (name = '') => name.trim().split(/\s+/)[0];
