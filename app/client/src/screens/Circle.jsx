import { useEffect, useState } from 'preact/hooks';
import { get } from '../lib/api.js';
import { Avatar, Loading, TopBar, Snow, firstName } from '../components/ui.jsx';
import { Confetti } from '../components/Confetti.jsx';

function Ring({ loop }) {
  const n = loop.length;
  const size = 340; const c = size / 2; const R = n <= 3 ? 105 : 128;
  const pos = loop.map((_, i) => {
    const a = -Math.PI / 2 + (i / n) * Math.PI * 2;
    return { x: c + R * Math.cos(a), y: c + R * Math.sin(a), a };
  });
  // Twine arcs between neighbours, bowed outward, with a little arrowhead near the recipient.
  const arcs = pos.map((p, i) => {
    const q = pos[(i + 1) % n];
    const mid = (p.a + (i + 1 === n ? p.a + (Math.PI * 2) / n : pos[i + 1].a)) / 2;
    const bow = R + 34;
    const cx = c + bow * Math.cos(mid); const cy = c + bow * Math.sin(mid);
    const t = 0.82; // arrowhead position along the curve
    const bx = (1 - t) ** 2 * p.x + 2 * (1 - t) * t * cx + t * t * q.x;
    const by = (1 - t) ** 2 * p.y + 2 * (1 - t) * t * cy + t * t * q.y;
    const dx = 2 * (1 - t) * (cx - p.x) + 2 * t * (q.x - cx);
    const dy = 2 * (1 - t) * (cy - p.y) + 2 * t * (q.y - cy);
    const ang = (Math.atan2(dy, dx) * 180) / Math.PI;
    return { d: `M${p.x} ${p.y} Q${cx} ${cy} ${q.x} ${q.y}`, bx, by, ang, key: i };
  });
  const av = n > 6 ? 54 : 64;
  return (
    <div class="ring" style={{ '--ring': `${size}px` }}>
      <svg viewBox={`0 0 ${size} ${size}`} aria-hidden="true">
        {arcs.map((a) => (
          <g key={a.key} class="arc" style={{ '--i': a.key }}>
            <path d={a.d} pathLength="1" class="twine-path" />
            <path d="M-9 -7 L 3 0 L -9 7" transform={`translate(${a.bx} ${a.by}) rotate(${a.ang})`} class="arrowhead" />
          </g>
        ))}
      </svg>
      {loop.map((p, i) => (
        <div class="ring-person" key={p.id} style={{ left: `${(pos[i].x / size) * 100}%`, top: `${(pos[i].y / size) * 100}%`, '--i': i }}>
          <Avatar person={p} size={av} />
          <span>{firstName(p.name)}</span>
        </div>
      ))}
    </div>
  );
}

export function Circle({ groupId }) {
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);
  useEffect(() => { get(`/groups/${groupId}/circle`).then(setData).catch((e) => setError(e.message)); }, [groupId]);
  if (error) return <><TopBar back="/" /><div class="sheet"><p>{error}</p></div></>;
  if (!data) return <Loading />;
  const people = Object.fromEntries(data.loops.flat().map((p) => [p.id, p]));
  return (
    <>
      <Snow />
      <Confetti originY={0.3} pieces={90} />
      <TopBar back="/" title={data.group.name} />
      <div class="circle-screen on-table">
        <p class="hand center circle-kicker">The secret’s out</p>
        <h1 class="center">Who had whom</h1>
        {data.loops.map((loop, i) => <Ring loop={loop} key={i} />)}
        <ol class="sheet circle-list">
          {data.loops.flat().map((p) => (
            <li key={p.id}>
              <Avatar person={p} size={40} />
              <span><b>{firstName(p.name)}</b> <span class="muted">was Santa for</span> <b>{firstName(people[p.givesTo]?.name || 'someone')}</b></span>
            </li>
          ))}
        </ol>
        <p class="center table-muted" style={{ marginTop: '18px' }}>Merry Christmas, everyone. Same time next year?</p>
      </div>
    </>
  );
}
