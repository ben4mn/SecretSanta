// Physical motion helpers: a damped spring and a haptic tap. All respect reduced motion.
export const reducedMotion = () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

/** Animate from -> to with a spring. onUpdate(value). Returns a stop() function. */
export function spring({ from, to, velocity = 0, stiffness = 180, damping = 14, mass = 1, onUpdate, onDone }) {
  if (reducedMotion()) { onUpdate(to); onDone?.(); return () => {}; }
  let x = from; let v = velocity; let last = performance.now(); let raf;
  const step = (t) => {
    // Fixed small sub-steps keep the spring stable and on time even when frames are dropped.
    let dt = Math.min(0.25, (t - last) / 1000); last = t;
    while (dt > 0) {
      const h = Math.min(dt, 1 / 240);
      const force = -stiffness * (x - to) - damping * v;
      v += (force / mass) * h; x += v * h; dt -= h;
    }
    onUpdate(x);
    if (Math.abs(v) < 0.01 && Math.abs(x - to) < 0.005) { onUpdate(to); onDone?.(); return; }
    raf = requestAnimationFrame(step);
  };
  raf = requestAnimationFrame(step);
  return () => cancelAnimationFrame(raf);
}

export function buzz(pattern = 12) {
  try { navigator.vibrate?.(pattern); } catch { /* not supported */ }
}
