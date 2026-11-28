import { useEffect, useRef } from 'preact/hooks';
import { reducedMotion } from '../lib/motion.js';

const COLORS = ['#9e2a2b', '#1f4a3a', '#e6c27c', '#f7eedd', '#c49a6c', '#b88a3a'];

/** A one-off burst of paper scraps that flutter down. Reduced motion: a few still scraps fade in. */
export function Confetti({ originY = 0.4, pieces = 140 }) {
  const ref = useRef();
  useEffect(() => {
    const canvas = ref.current;
    const ctx = canvas.getContext('2d');
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const w = canvas.clientWidth; const h = canvas.clientHeight;
    canvas.width = w * dpr; canvas.height = h * dpr; ctx.scale(dpr, dpr);
    const still = reducedMotion();
    const bits = Array.from({ length: still ? 30 : pieces }, () => {
      const a = -Math.PI / 2 + (Math.random() - 0.5) * 2.2;
      const speed = 7 + Math.random() * 9;
      return {
        x: w / 2 + (Math.random() - 0.5) * 60, y: h * originY,
        vx: Math.cos(a) * speed, vy: Math.sin(a) * speed,
        w: 6 + Math.random() * 7, h: 4 + Math.random() * 6,
        rot: Math.random() * Math.PI, vr: (Math.random() - 0.5) * 0.3,
        flip: Math.random() * Math.PI, vf: 0.08 + Math.random() * 0.12,
        color: COLORS[Math.floor(Math.random() * COLORS.length)],
        shape: Math.random() < 0.2 ? 'star' : 'scrap',
      };
    });
    if (still) bits.forEach((b) => { b.x = Math.random() * w; b.y = Math.random() * h * 0.6; });
    let raf; const start = performance.now();
    const draw = (t) => {
      const age = (t - start) / 1000;
      ctx.clearRect(0, 0, w, h);
      for (const b of bits) {
        if (!still) {
          b.vy += 0.32; b.vx *= 0.985; b.vy *= 0.985;
          b.vx += Math.sin(b.flip) * 0.08; b.x += b.vx; b.y += b.vy; b.rot += b.vr; b.flip += b.vf;
        }
        ctx.save();
        ctx.globalAlpha = Math.max(0, Math.min(1, 3.6 - age));
        ctx.translate(b.x, b.y); ctx.rotate(b.rot); ctx.scale(1, Math.cos(b.flip));
        ctx.fillStyle = b.color;
        if (b.shape === 'star') {
          ctx.beginPath();
          for (let k = 0; k < 10; k++) { const r = k % 2 ? 2.4 : 6; const an = (Math.PI / 5) * k; ctx.lineTo(Math.cos(an) * r, Math.sin(an) * r); }
          ctx.closePath(); ctx.fill();
        } else ctx.fillRect(-b.w / 2, -b.h / 2, b.w, b.h);
        ctx.restore();
      }
      if (age < 3.7) raf = requestAnimationFrame(draw);
      else ctx.clearRect(0, 0, w, h);
    };
    raf = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(raf);
  }, []);
  return <canvas ref={ref} class="confetti" aria-hidden="true" />;
}
