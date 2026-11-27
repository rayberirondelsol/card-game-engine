import React from 'react';

/**
 * A die that rests in a zone which takes dice (`accepts: ['die']`, see `shared/zoneGeometry.js`
 * `snapDie` / `dieDockSize`).
 *
 * Unlike the floating widgets (title bar + Roll button, constant size on screen) a docked die is
 * **just its face, `size` table pixels wide, scaled with the table**, so it fits the printed box it
 * sits in and never covers the neighbouring places. How to roll it, in the order the code base
 * already uses for small controls:
 *   - double-click / double-tap the die,
 *   - the "Roll" entry of its context menu (GameTable.jsx),
 *   - a small button above the die that is shown while the pointer hovers it or after it was
 *     touched/selected (`selected`) - it keeps a constant size on screen (`controlScale`), so it
 *     stays tappable at any zoom without growing over the slots next to it.
 *
 * Pure presentation: dragging, the context menu and the rolling stay in GameTable.jsx.
 */
const HIT_COLORS = {
  yellow: { bg: 'rgba(202,138,4,0.95)', border: '#fbbf24' },
  green: { bg: 'rgba(22,101,52,0.95)', border: '#4ade80' },
  blue: { bg: 'rgba(29,78,216,0.95)', border: '#60a5fa' },
  purple: { bg: 'rgba(88,28,135,0.95)', border: '#c084fc' },
  red: { bg: 'rgba(153,27,27,0.95)', border: '#f87171' },
};

function Face({ kind, die, size }) {
  if (kind === 'customDie') {
    const src = die.faceImages?.[die.currentFace];
    return src ? (
      <img src={src} alt={`Face ${die.currentFace + 1}`} draggable={false} className="w-full h-full object-contain" />
    ) : (
      <div className="w-full h-full flex items-center justify-center text-white font-mono font-bold bg-slate-700 rounded-lg" style={{ fontSize: size * 0.5 }}>
        {die.currentFace + 1}
      </div>
    );
  }
  if (kind === 'hitDie') {
    const c = HIT_COLORS[die.hitType] || HIT_COLORS.yellow;
    const symbol = die.value === 'hit' ? '⊕' : die.value === 'crit' ? '✦' : '○';
    return (
      <div className="w-full h-full flex items-center justify-center text-white font-bold rounded-lg border-2" style={{ background: c.bg, borderColor: c.border, fontSize: size * 0.55 }}>
        {symbol}
      </div>
    );
  }
  return (
    <div className="w-full h-full flex items-center justify-center font-mono font-bold rounded-lg border-2 border-slate-400 bg-slate-100 text-slate-900" style={{ fontSize: size * 0.6 }}>
      {die.value}
    </div>
  );
}

export default function DockedDie({
  kind, die, size, zIndex, dragging, selected, controlScale = 1,
  onPointerDown, onContextMenu, onRoll, testIdPrefix,
}) {
  const rolling = !!die.rolling;
  return (
    <div
      data-testid={`${testIdPrefix}-${die.id}`}
      data-die-type={kind}
      data-docked="true"
      data-ui-element="true"
      data-locked={die.locked ? 'true' : undefined}
      title={`${kind === 'customDie' ? die.name || 'Die' : kind === 'hitDie' ? 'Die' : die.type} (double-click to roll, rolled ${die.rolls || 0}x)`}
      className="absolute select-none pointer-events-auto group"
      style={{ left: die.x - size / 2, top: die.y - size / 2, width: size, height: size, zIndex, cursor: dragging ? 'grabbing' : 'grab' }}
      onMouseDown={onPointerDown}
      onTouchStart={onPointerDown}
      onContextMenu={onContextMenu}
      onDoubleClick={(e) => { e.stopPropagation(); if (!rolling) onRoll(); }}
    >
      <div className={`w-full h-full shadow-md ${rolling ? 'animate-pulse' : ''}`}>
        <Face kind={kind} die={die} size={size} />
      </div>
      <button
        type="button"
        aria-label="Roll"
        data-testid={`${testIdPrefix}-roll-${die.id}`}
        disabled={rolling}
        onClick={(e) => { e.stopPropagation(); onRoll(); }}
        onMouseDown={(e) => e.stopPropagation()}
        onTouchStart={(e) => e.stopPropagation()}
        className={`absolute rounded-full bg-blue-600 hover:bg-blue-500 text-white text-sm font-medium shadow-lg transition-opacity disabled:opacity-50 group-hover:opacity-100 group-hover:pointer-events-auto ${selected ? 'opacity-100 pointer-events-auto' : 'opacity-0 pointer-events-none'}`}
        style={{ left: '50%', bottom: '100%', width: 40, height: 40, transformOrigin: '50% 100%', transform: `translateX(-50%) scale(${controlScale})` }}
      >
        {rolling ? '...' : '↻'}
      </button>
    </div>
  );
}
