// Arranges photo rectangles on sheets with the MaxRects method: keep a list of
// the largest free rectangles, put each photo in the best one, split the rest.
import { PAPER } from './sizes.js';

const EPS = 0.001;
export const GAP = 3;
const COMFORT_EDGE = 5;

const overlaps = (a, b) =>
  a.x < b.x + b.w - EPS && b.x < a.x + a.w - EPS && a.y < b.y + b.h - EPS && b.y < a.y + a.h - EPS;

const contains = (a, b) =>
  a.x <= b.x + EPS && a.y <= b.y + EPS && a.x + a.w >= b.x + b.w - EPS && a.y + a.h >= b.y + b.h - EPS;

function occupy(free, used) {
  const next = [];
  for (const f of free) {
    if (!overlaps(f, used)) {
      next.push(f);
      continue;
    }
    const right = f.x + f.w;
    const bottom = f.y + f.h;
    if (used.x > f.x + EPS) next.push({ ...f, w: used.x - f.x });
    if (used.x + used.w < right - EPS) next.push({ ...f, x: used.x + used.w, w: right - used.x - used.w });
    if (used.y > f.y + EPS) next.push({ ...f, h: used.y - f.y });
    if (used.y + used.h < bottom - EPS) next.push({ ...f, y: used.y + used.h, h: bottom - used.y - used.h });
  }
  return next.filter(
    (a, i) => !next.some((b, j) => i !== j && contains(b, a) && (!contains(a, b) || j < i)),
  );
}

const SCORES = {
  shortSide: (f, w, h) => [Math.min(f.w - w, f.h - h), Math.max(f.w - w, f.h - h)],
  topLeft: (f, w, h) => [f.y + h, f.x],
  area: (f, w, h) => [f.w * f.h - w * h, Math.min(f.w - w, f.h - h)],
};

const SORTS = [
  (a, b) => b.w * b.h - a.w * a.h,
  (a, b) => Math.max(b.w, b.h) - Math.max(a.w, a.h),
  (a, b) => Math.min(b.w, b.h) - Math.min(a.w, a.h),
];

function pack(items, pinned, { edgeX, edgeY, gap }, score, turns) {
  // Photos may end flush with the printable area, so the gap after the last
  // one is allowed to hang over it.
  const area = { x: edgeX, y: edgeY, w: PAPER.w - 2 * edgeX + gap, h: PAPER.h - 2 * edgeY + gap };
  const pages = [];
  const openPage = () => {
    let free = [area];
    for (const p of pinned) {
      if (p.page === pages.length) free = occupy(free, { x: p.x, y: p.y, w: p.w + gap, h: p.h + gap });
    }
    pages.push(free);
  };
  const lastPinned = Math.max(-1, ...pinned.map((p) => p.page));
  while (pages.length <= lastPinned) openPage();

  const placed = [];
  for (const item of items) {
    let best = null;
    for (let page = 0; !best; page++) {
      const isNew = page === pages.length;
      if (isNew) openPage();
      for (const turned of turns) {
        const w = (turned ? item.h : item.w) + gap;
        const h = (turned ? item.w : item.h) + gap;
        for (const f of pages[page]) {
          if (w > f.w + EPS || h > f.h + EPS) continue;
          const s = score(f, w, h);
          if (!best || s[0] < best.s[0] - EPS || (s[0] < best.s[0] + EPS && s[1] < best.s[1] - EPS)) {
            best = { s, page, turned, x: f.x, y: f.y, w, h };
          }
        }
      }
      if (!best && isNew) return null;
    }
    pages[best.page] = occupy(pages[best.page], best);
    placed.push({ id: item.id, page: best.page, x: best.x, y: best.y, turned: best.turned, bottom: best.y + best.h });
  }
  const last = pages.length - 1;
  const depth = Math.max(0, ...placed.filter((p) => p.page === last).map((p) => p.bottom));
  return { placed, pages: pages.length, depth };
}

// The edge that must stay blank. A size correction above 1 enlarges the whole
// page around its centre, so content has to start closer to that centre.
export function edges(edge, correction = 1) {
  const grow = Math.max(1, correction);
  const forPaper = (length) => Math.max(edge, (length / 2) * (1 - 1 / grow));
  return { edgeX: forPaper(PAPER.w), edgeY: forPaper(PAPER.h) };
}

export function fits(w, h, { edgeX, edgeY }) {
  const W = PAPER.w - 2 * edgeX + EPS;
  const H = PAPER.h - 2 * edgeY + EPS;
  return (w <= W && h <= H) || (h <= W && w <= H);
}

/**
 * items:  [{ id, w, h }] to place. pinned: [{ page, x, y, w, h }] to work around.
 * Returns [{ id, page, x, y, turned }], or null when a photo is too big.
 * Spacing is tightened only when that saves a sheet.
 */
export function arrange(items, pinned = [], { edge = 3.4, correction = 1 } = {}) {
  const spacings = [
    { ...edges(Math.max(edge, COMFORT_EDGE), correction), gap: GAP },
    { ...edges(edge, correction), gap: GAP },
    { ...edges(edge, correction), gap: 0 },
  ];
  let best = null;
  for (const spacing of spacings) {
    let bestHere = null;
    for (const sort of SORTS) {
      const sorted = [...items].sort(sort);
      for (const score of Object.values(SCORES)) {
        for (const turns of [[false, true], [true, false]]) {
          const result = pack(sorted, pinned, spacing, score, turns);
          if (!result) continue;
          if (
            !bestHere ||
            result.pages < bestHere.pages ||
            (result.pages === bestHere.pages && result.depth < bestHere.depth - EPS)
          ) {
            bestHere = result;
          }
        }
      }
    }
    if (bestHere && (!best || bestHere.pages < best.pages)) best = bestHere;
  }
  return best && best.placed.map(({ bottom, ...p }) => p);
}

export function findOverlaps(rects) {
  const hit = new Set();
  rects.forEach((a, i) =>
    rects.slice(i + 1).forEach((b) => {
      if (a.page === b.page && overlaps(a, b)) hit.add(a.id).add(b.id);
    }),
  );
  return hit;
}
