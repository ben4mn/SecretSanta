import { useRef, useState } from 'preact/hooks';
import { paperFor } from '../lib/pattern.js';
import { spring, buzz, reducedMotion } from '../lib/motion.js';

/**
 * The wrapped gift. Two ways in, both obvious once you see them:
 *  - pull the ribbon tail down until the bow comes undone
 *  - or tap the box three times (the paper tears a bit more each time)
 * Calls onOpen() once the lid is off.
 */
export function GiftBox({ seed, onOpen, children }) {
  const paper = paperFor(seed, 34);
  const [phase, setPhase] = useState('wrapped'); // wrapped | opening | open
  const [taps, setTaps] = useState(0);
  const el = { box: useRef(), lid: useRef(), bow: useRef(), tail: useRef(), ribbonV: useRef(), inside: useRef() };
  const drag = useRef(null);
  const pull = useRef(0);

  const setT = (ref, t) => { if (ref.current) ref.current.style.transform = t; };

  const open = () => {
    if (phase !== 'wrapped') return;
    setPhase('opening');
    buzz([18, 50, 30, 50, 70]);
    const quick = reducedMotion();
    // Bow flies off, ribbon drops, lid lifts and tumbles away, then the tag rises.
    spring({ from: 0, to: 1, stiffness: 90, damping: 11, onUpdate: (v) => setT(el.bow, `translate(${v * 120}px, ${-v * 170}px) rotate(${v * 50}deg) scale(${1 - v * 0.3})`) });
    if (el.bow.current) el.bow.current.style.opacity = '1';
    spring({ from: 0, to: 1, stiffness: 120, damping: 16, onUpdate: (v) => { setT(el.tail, `translateY(${pull.current + v * 260}px)`); if (el.tail.current) el.tail.current.style.opacity = String(1 - v); } });
    spring({ from: 0, to: 1, stiffness: 120, damping: 18, onUpdate: (v) => { if (el.ribbonV.current) el.ribbonV.current.style.opacity = String(1 - v); } });
    setTimeout(() => {
      spring({
        from: 0, to: 1, stiffness: 70, damping: 9,
        onUpdate: (v) => setT(el.lid, `translate(${-v * 90}px, ${-v * 150}px) rotate(${-v * 28}deg)`),
      });
      if (el.lid.current) setTimeout(() => { el.lid.current.style.opacity = '0'; }, quick ? 0 : 420);
      setTimeout(() => {
        spring({ from: 0, to: 1, stiffness: 110, damping: 12, onUpdate: (v) => setT(el.inside, `translateY(${(1 - v) * 100}%)`) });
        setPhase('open');
        onOpen?.();
      }, quick ? 0 : 160);
    }, quick ? 0 : 260);
  };

  // Ribbon tail: drag down to untie.
  const down = (e) => {
    if (phase !== 'wrapped') return;
    e.currentTarget.setPointerCapture(e.pointerId);
    drag.current = { y: e.clientY };
    buzz(6);
  };
  const move = (e) => {
    if (!drag.current) return;
    const dy = Math.max(0, Math.min(150, e.clientY - drag.current.y));
    pull.current = dy;
    setT(el.tail, `translateY(${dy}px)`);
    setT(el.bow, `scale(${1 - dy / 600}, ${1 - dy / 260})`);
    if (dy > 95) { drag.current = null; open(); }
  };
  const up = () => {
    if (!drag.current) return;
    drag.current = null;
    const from = pull.current;
    spring({ from, to: 0, stiffness: 260, damping: 12, onUpdate: (v) => { pull.current = v; setT(el.tail, `translateY(${v}px)`); setT(el.bow, `scale(${1 - v / 600}, ${1 - v / 260})`); } });
  };

  // Tap-tap-tap.
  const tap = () => {
    if (phase !== 'wrapped') return;
    const n = taps + 1;
    setTaps(n);
    buzz(n < 3 ? 14 : 22);
    spring({ from: 1, to: 0, velocity: 0, stiffness: 400, damping: 9, onUpdate: (v) => setT(el.box, `scale(${1 + v * 0.06}, ${1 - v * 0.08}) rotate(${(n % 2 ? 1 : -1) * v * 3}deg)`) });
    if (n >= 3) setTimeout(open, 120);
  };

  const paperStyle = { backgroundImage: paper.css, backgroundColor: paper.paper };
  return (
    <div class={`gift-stage phase-${phase}`}>
      <div class="gift" ref={el.box}>
        <div class="gift-inside" aria-live="polite">
          <div class="gift-inside-slide" ref={el.inside}>{children}</div>
        </div>
        <button class="gift-body" style={paperStyle} onClick={tap} aria-label="Tap the gift to tear it open" disabled={phase !== 'wrapped'}>
          <span class="ribbon-h" />
          <span class="ribbon-v" ref={el.ribbonV} />
          <svg class="tears" viewBox="0 0 240 170" aria-hidden="true">
            {taps >= 1 && <path class="tear" d="M36 40 l14 10 -6 9 16 7 -4 12" />}
            {taps >= 2 && <path class="tear" d="M190 120 l-12 -8 7 -10 -15 -6 5 -13 -12 -4" />}
            {taps >= 2 && <path class="tear" d="M60 128 l10 -6 4 9 12 -7" />}
          </svg>
        </button>
        <div class="gift-lid" ref={el.lid} style={paperStyle}>
          <span class="ribbon-v lid-ribbon" />
        </div>
        <svg class="gift-bow" ref={el.bow} viewBox="0 0 120 64" aria-hidden="true">
          <path d="M60 46 C 34 4, 4 6, 10 30 C 15 48, 44 46, 60 46 Z" fill="#f2d79c" stroke="#a8823e" stroke-width="2" />
          <path d="M60 46 C 86 4, 116 6, 110 30 C 105 48, 76 46, 60 46 Z" fill="#f2d79c" stroke="#a8823e" stroke-width="2" />
          <path d="M26 22 C 36 26, 46 34, 56 42 M94 22 C 84 26, 74 34, 64 42" stroke="#c9a258" stroke-width="2" fill="none" opacity=".8" />
          <ellipse cx="60" cy="44" rx="9" ry="8" fill="#e6c27c" stroke="#a8823e" stroke-width="2" />
        </svg>
        <div class="gift-tail" ref={el.tail} onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up} role="button" tabIndex={0} aria-label="Pull the ribbon to untie it" onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && open()}>
          <svg viewBox="0 0 40 170" aria-hidden="true">
            <path d="M14 0 C 20 40, 6 80, 18 120" stroke="#f2d79c" stroke-width="9" fill="none" stroke-linecap="round" />
            <path d="M14 0 C 20 40, 6 80, 18 120" stroke="#a8823e" stroke-width="9" fill="none" stroke-linecap="round" opacity=".25" stroke-dasharray="1 0" />
            <path d="M14 0 C 20 40, 6 80, 18 120" stroke="#f9e6bd" stroke-width="2.5" fill="none" stroke-linecap="round" transform="translate(-2 0)" />
          </svg>
          <span class="pull-tag hand">pull</span>
        </div>
      </div>
    </div>
  );
}
