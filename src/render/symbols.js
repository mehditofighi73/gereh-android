// Shapes drawn on the dots so colours can be told apart without relying on hue.
export const SYMBOL_IDS = [
  'disc',
  'triangle',
  'square',
  'diamond',
  'plus',
  'cross',
  'star',
  'hexagon',
  'down',
  'ring',
  'bar',
  'pentagon',
];

export function symbolForColor(index) {
  return SYMBOL_IDS[((index % SYMBOL_IDS.length) + SYMBOL_IDS.length) % SYMBOL_IDS.length];
}

function polygon(ctx, cx, cy, r, sides, rotation = -Math.PI / 2) {
  ctx.beginPath();
  for (let i = 0; i < sides; i++) {
    const a = rotation + (i / sides) * Math.PI * 2;
    const x = cx + Math.cos(a) * r;
    const y = cy + Math.sin(a) * r;
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.closePath();
}

/** One outline (no inner edges) for a plus sign, optionally rotated. */
function crossPath(ctx, cx, cy, r, rotation) {
  const t = r * 0.4;
  const pts = [
    [-t, -r], [t, -r], [t, -t], [r, -t], [r, t], [t, t],
    [t, r], [-t, r], [-t, t], [-r, t], [-r, -t], [-t, -t],
  ];
  const cos = Math.cos(rotation);
  const sin = Math.sin(rotation);
  ctx.beginPath();
  pts.forEach(([x, y], i) => {
    const px = cx + x * cos - y * sin;
    const py = cy + x * sin + y * cos;
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  });
  ctx.closePath();
}

function pathFor(ctx, id, cx, cy, r) {
  switch (id) {
    case 'triangle':
      return polygon(ctx, cx, cy + r * 0.1, r * 1.1, 3);
    case 'down':
      return polygon(ctx, cx, cy - r * 0.1, r * 1.1, 3, Math.PI / 2);
    case 'square':
      return polygon(ctx, cx, cy, r * 1.1, 4, Math.PI / 4);
    case 'diamond':
      return polygon(ctx, cx, cy, r * 1.2, 4);
    case 'hexagon':
      return polygon(ctx, cx, cy, r * 1.05, 6, 0);
    case 'pentagon':
      return polygon(ctx, cx, cy + r * 0.05, r * 1.1, 5);
    case 'star': {
      ctx.beginPath();
      for (let i = 0; i < 10; i++) {
        const rad = i % 2 === 0 ? r * 1.2 : r * 0.5;
        const a = (i / 10) * Math.PI * 2 - Math.PI / 2;
        const x = cx + Math.cos(a) * rad;
        const y = cy + Math.sin(a) * rad;
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.closePath();
      return undefined;
    }
    case 'plus':
      return crossPath(ctx, cx, cy, r * 1.05, 0);
    case 'cross':
      return crossPath(ctx, cx, cy, r * 1.15, Math.PI / 4);
    case 'bar':
      ctx.beginPath();
      ctx.rect(cx - r * 1.15, cy - r * 0.32, r * 2.3, r * 0.64);
      return undefined;
    case 'ring':
      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
      ctx.moveTo(cx + r * 0.5, cy);
      ctx.arc(cx, cy, r * 0.5, 0, Math.PI * 2, true);
      return undefined;
    case 'disc':
    default:
      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
      return undefined;
  }
}

/** Draw the symbol for a colour index, centred on (cx, cy) and roughly `r` in radius. */
export function drawSymbol(ctx, index, cx, cy, r) {
  const id = symbolForColor(index);
  ctx.save();
  pathFor(ctx, id, cx, cy, r);
  ctx.fillStyle = 'rgba(255,255,255,0.95)';
  ctx.fill(id === 'ring' ? 'evenodd' : 'nonzero');
  ctx.lineWidth = Math.max(1, r * 0.18);
  ctx.lineJoin = 'round';
  ctx.strokeStyle = 'rgba(20,20,30,0.55)';
  ctx.stroke();
  ctx.restore();
}
