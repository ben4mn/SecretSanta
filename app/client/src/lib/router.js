import { useEffect, useState } from 'preact/hooks';

// A small history router. Links are plain <a href>; clicks on same-origin links are intercepted.
const listeners = new Set();
export function navigate(to, { replace = false } = {}) {
  if (to === location.pathname + location.search) return;
  history[replace ? 'replaceState' : 'pushState']({}, '', to);
  listeners.forEach((l) => l());
  window.scrollTo({ top: 0 });
}

export function usePath() {
  // Re-render on query changes too (e.g. /workshop?tab=groups), but hand back only the
  // pathname so route matching and keys stay stable.
  const [, setUrl] = useState(location.pathname + location.search);
  useEffect(() => {
    const update = () => setUrl(location.pathname + location.search);
    listeners.add(update);
    window.addEventListener('popstate', update);
    return () => { listeners.delete(update); window.removeEventListener('popstate', update); };
  }, []);
  return location.pathname;
}

export function installLinkInterceptor() {
  document.addEventListener('click', (e) => {
    if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    const a = e.target.closest('a[href]');
    if (!a || a.target || a.hasAttribute('download') || a.origin !== location.origin) return;
    if (a.pathname.startsWith('/api/') || a.pathname.startsWith('/uploads/')) return;
    e.preventDefault();
    navigate(a.pathname + a.search);
  });
}

/** Match "/gift/:id" style patterns. */
export function match(pattern, path) {
  const p = pattern.split('/'); const s = path.split('/');
  if (p.length !== s.length) return null;
  const params = {};
  for (let i = 0; i < p.length; i++) {
    if (p[i].startsWith(':')) params[p[i].slice(1)] = decodeURIComponent(s[i]);
    else if (p[i] !== s[i]) return null;
  }
  return params;
}
