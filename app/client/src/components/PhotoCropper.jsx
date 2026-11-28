import { useEffect, useRef, useState } from 'preact/hooks';
import { BottomSheet } from './ui.jsx';

const OUT = 800;

/** Square crop: drag to move, pinch or slide to zoom. Exports an 800px JPEG (no EXIF: it's a fresh canvas). */
export function PhotoCropper({ file, onCancel, onDone }) {
  const [img, setImg] = useState(null);
  const [error, setError] = useState(null);
  const [view, setView] = useState({ x: 0, y: 0, zoom: 1 });
  const frame = useRef();
  const pointers = useRef(new Map());
  const gesture = useRef(null);

  useEffect(() => {
    const url = URL.createObjectURL(file);
    const i = new Image();
    i.onload = () => setImg(i);
    i.onerror = () => setError('That file isn’t a photo we can open. Try another one.');
    i.src = url;
    return () => URL.revokeObjectURL(url);
  }, [file]);

  // Image drawn to "cover" the square at zoom 1.
  const size = () => frame.current?.clientWidth || 300;
  const base = () => (img ? size() / Math.min(img.naturalWidth, img.naturalHeight) : 1);
  const clamp = (v) => {
    if (!img) return v;
    const s = size(); const k = base() * v.zoom;
    const w = img.naturalWidth * k; const h = img.naturalHeight * k;
    const maxX = Math.max(0, (w - s) / 2); const maxY = Math.max(0, (h - s) / 2);
    return { zoom: v.zoom, x: Math.max(-maxX, Math.min(maxX, v.x)), y: Math.max(-maxY, Math.min(maxY, v.y)) };
  };

  const down = (e) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    gesture.current = { view, pts: new Map(pointers.current) };
  };
  const moveP = (e) => {
    if (!pointers.current.has(e.pointerId)) return;
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    const g = gesture.current; if (!g) return;
    const now = [...pointers.current.values()]; const was = [...g.pts.values()];
    if (now.length === 1 && was.length >= 1) {
      setView(clamp({ ...g.view, x: g.view.x + now[0].x - was[0].x, y: g.view.y + now[0].y - was[0].y }));
    } else if (now.length >= 2 && was.length >= 2) {
      const d = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
      const zoom = Math.max(1, Math.min(4, g.view.zoom * (d(now[0], now[1]) / d(was[0], was[1]))));
      setView(clamp({ ...g.view, zoom }));
    }
  };
  const up = (e) => {
    pointers.current.delete(e.pointerId);
    gesture.current = { view, pts: new Map(pointers.current) };
  };

  const done = () => {
    const s = size(); const k = base() * view.zoom;
    const canvas = document.createElement('canvas');
    canvas.width = OUT; canvas.height = OUT;
    const ctx = canvas.getContext('2d');
    const scale = OUT / s;
    const w = img.naturalWidth * k * scale; const h = img.naturalHeight * k * scale;
    ctx.drawImage(img, (OUT - w) / 2 + view.x * scale, (OUT - h) / 2 + view.y * scale, w, h);
    canvas.toBlob((blob) => blob && onDone(blob), 'image/jpeg', 0.88);
  };

  const k = base() * view.zoom;
  return (
    <BottomSheet onClose={onCancel} label="Crop your photo">
      <div class="cropper">
        <h2>Frame your face</h2>
        <p class="small muted">Drag to move. Pinch to zoom.</p>
        {error ? <p class="error-line">{error}</p> : (
          <div class="crop-frame" ref={frame} onPointerDown={down} onPointerMove={moveP} onPointerUp={up} onPointerCancel={up}>
            {img && (
              <img src={img.src} alt="" draggable={false} style={{
                width: `${img.naturalWidth * k}px`, height: `${img.naturalHeight * k}px`,
                transform: `translate(calc(-50% + ${view.x}px), calc(-50% + ${view.y}px))`,
              }} />
            )}
            <span class="crop-ring" aria-hidden="true" />
          </div>
        )}
        <input type="range" min="1" max="4" step="0.01" value={view.zoom} aria-label="Zoom" class="zoom"
          onInput={(e) => setView(clamp({ ...view, zoom: Number(e.currentTarget.value) }))} />
        <button class="btn block" onClick={done} disabled={!img}>Use this photo</button>
        <button class="link" onClick={onCancel} style={{ display: 'block', margin: '6px auto 0' }}>Cancel</button>
      </div>
    </BottomSheet>
  );
}
