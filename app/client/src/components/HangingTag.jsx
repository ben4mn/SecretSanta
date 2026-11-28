import { useEffect, useRef } from 'preact/hooks';
import { spring, buzz } from '../lib/motion.js';

/** A tag hanging on twine from the top of the screen. It settles with a swing and swings when tapped. */
export function HangingTag({ children, twine = 70, label, class: cls = '' }) {
  const inner = useRef();
  const angle = useRef(0);
  const stop = useRef();
  const set = (a) => { angle.current = a; if (inner.current) inner.current.style.transform = `rotate(${a}deg)`; };
  const swing = (velocity) => {
    stop.current?.();
    stop.current = spring({ from: angle.current, to: 0, velocity, stiffness: 40, damping: 2.6, onUpdate: set });
  };
  useEffect(() => { set(-9); swing(10); return () => stop.current?.(); }, []);
  const poke = (e) => {
    const r = inner.current.getBoundingClientRect();
    const side = (e.clientX ?? r.left + r.width / 2) < r.left + r.width / 2 ? 1 : -1;
    buzz(8);
    swing(side * 55);
  };
  return (
    <div class={`hang ${cls}`} style={{ '--twine-len': `${twine}px` }}>
      <div class="hang-inner" ref={inner} onClick={poke} aria-label={label}>
        <div class="tag-wrap" style={{ marginTop: `${twine - 30}px` }}><div class={`tag ${cls}`}>{children}</div></div>
        <svg class="twine" viewBox={`0 0 40 ${twine}`} aria-hidden="true">
          <path d={`M20 ${-200} L20 0 C 17 ${twine * 0.4}, 23 ${twine * 0.7}, 20 ${twine - 5}`} stroke="#d9bd92" stroke-width="3" fill="none" stroke-linecap="round" />
          <path d={`M20 ${-200} L20 0 C 17 ${twine * 0.4}, 23 ${twine * 0.7}, 20 ${twine - 5}`} stroke="#9c7a4f" stroke-width="3" fill="none" stroke-dasharray="1.5 4.5" stroke-linecap="round" opacity=".55" />
          <path d={`M20 ${twine - 5} c -7 2 -9 9 -3 11 M20 ${twine - 5} c 7 2 9 9 3 11`} stroke="#d9bd92" stroke-width="2.6" fill="none" stroke-linecap="round" />
        </svg>
      </div>
    </div>
  );
}
