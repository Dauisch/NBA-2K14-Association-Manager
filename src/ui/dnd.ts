// Drag and Drop zum Tauschen (Maus und Touch über Pointer Events).
// Maus: ziehen ab 5 px Bewegung. Touch: kurz gedrückt halten (160 ms), dann ziehen; normales Wischen scrollt weiter.
// Ziel = Element mit data-dnd unter dem Finger/Mauszeiger. Ein Tipp ohne Ziehen bleibt ein normaler Klick.

type Drop = (from: string, to: string) => void;

let active: { id: string; ghost: HTMLElement; src: HTMLElement; dx: number; dy: number; over: HTMLElement | null; drop: Drop } | null = null;
let suppressClick = 0;

if (typeof document !== 'undefined') {
  // iOS: während des Ziehens nicht scrollen
  document.addEventListener('touchmove', e => { if (active) e.preventDefault(); }, { passive: false });
  // Klick nach einem Ziehen schlucken (sonst würde der Tipp-Tausch zusätzlich auslösen)
  document.addEventListener('click', e => { if (Date.now() < suppressClick) { e.stopPropagation(); e.preventDefault(); } }, true);
}

function targetAt(x: number, y: number): HTMLElement | null {
  const el = document.elementFromPoint(x, y) as HTMLElement | null;
  return (el?.closest('[data-dnd]') as HTMLElement | null) ?? null;
}

function start(id: string, src: HTMLElement, x: number, y: number, drop: Drop) {
  const r = src.getBoundingClientRect();
  const ghost = src.cloneNode(true) as HTMLElement;
  ghost.classList.add('dnd-ghost');
  Object.assign(ghost.style, { position: 'fixed', left: `${r.left}px`, top: `${r.top}px`, width: `${r.width}px`, height: `${r.height}px`, margin: '0', transform: 'none', pointerEvents: 'none', zIndex: '1000' });
  document.body.appendChild(ghost);
  src.classList.add('dnd-src');
  document.body.classList.add('dnd-on');
  active = { id, ghost, src, dx: x - r.left, dy: y - r.top, over: null, drop };
  navigator.vibrate?.(12);
}

function move(x: number, y: number) {
  if (!active) return;
  active.ghost.style.left = `${x - active.dx}px`; active.ghost.style.top = `${y - active.dy}px`;
  const t = targetAt(x, y); const over = t && t.dataset.dnd !== active.id ? t : null;
  if (over !== active.over) { active.over?.classList.remove('dnd-over'); over?.classList.add('dnd-over'); active.over = over; }
}

function end(commit: boolean) {
  if (!active) return;
  const a = active; active = null;
  a.ghost.remove(); a.src.classList.remove('dnd-src'); a.over?.classList.remove('dnd-over'); document.body.classList.remove('dnd-on');
  suppressClick = Date.now() + 350;
  if (commit && a.over?.dataset.dnd) a.drop(a.id, a.over.dataset.dnd);
}

/** Props für ein ziehbares Element, das gleichzeitig Ablageziel ist. */
export function draggable(id: string, drop: Drop) {
  return {
    'data-dnd': id,
    onPointerDown(e: PointerEvent) {
      if (e.button !== 0 && e.pointerType === 'mouse') return;
      if ((e.target as HTMLElement).closest('select, input, a.plink-x')) return;
      const src = e.currentTarget as HTMLElement; const x0 = e.clientX, y0 = e.clientY; const touch = e.pointerType !== 'mouse';
      let lx = x0, ly = y0; let timer = 0;
      const mv = (ev: PointerEvent) => {
        lx = ev.clientX; ly = ev.clientY;
        if (active) { move(lx, ly); return; }
        const d = Math.hypot(lx - x0, ly - y0);
        if (touch) { if (d > 10) cleanup(); } // Finger bewegt sich vor dem Halten: scrollen, kein Ziehen
        else if (d > 5) { start(id, src, x0, y0, drop); move(lx, ly); }
      };
      const up = () => { const was = !!active; cleanup(); if (was) end(true); };
      const cancel = () => { cleanup(); end(false); };
      const cleanup = () => { clearTimeout(timer); removeEventListener('pointermove', mv); removeEventListener('pointerup', up); removeEventListener('pointercancel', cancel); };
      if (touch) timer = window.setTimeout(() => { start(id, src, x0, y0, drop); move(lx, ly); }, 160);
      addEventListener('pointermove', mv); addEventListener('pointerup', up); addEventListener('pointercancel', cancel);
    },
  };
}
