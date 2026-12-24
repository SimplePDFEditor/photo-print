import test from 'node:test';
import assert from 'node:assert/strict';
import { arrange, edges, findOverlaps, fits } from '../js/layout.js';
import { PAPER, SIZES } from '../js/sizes.js';

const size = (id) => SIZES.find((s) => s.id === id);
const photos = (...ids) => ids.map((s, id) => ({ id, w: size(s).w, h: size(s).h }));

function check(items, options = {}, pinned = []) {
  const placed = arrange(items, pinned, options);
  const { edgeX, edgeY } = edges(options.edge ?? 3.4, options.correction);
  const rects = placed.map((p) => {
    const item = items.find((i) => i.id === p.id);
    return { ...p, w: p.turned ? item.h : item.w, h: p.turned ? item.w : item.h };
  });
  assert.equal(rects.length, items.length);
  assert.equal(findOverlaps([...rects, ...pinned.map((p, i) => ({ ...p, id: `pin${i}` }))]).size, 0);
  for (const r of rects) {
    assert.ok(r.x >= edgeX - 0.01 && r.x + r.w <= PAPER.w - edgeX + 0.01, 'inside left and right edges');
    assert.ok(r.y >= edgeY - 0.01 && r.y + r.h <= PAPER.h - edgeY + 0.01, 'inside top and bottom edges');
  }
  return Math.max(...rects.map((r) => r.page)) + 1;
}

test('two 5x7 photos share a sheet', () => assert.equal(check(photos('5x7', '5x7')), 1));
test('three 4x6 photos share a sheet', () => assert.equal(check(photos('4x6', '4x6', '4x6')), 1));
test('four 4x6 photos need two sheets', () => assert.equal(check(photos('4x6', '4x6', '4x6', '4x6')), 2));
test('mixed sizes share a sheet', () =>
  assert.equal(check(photos('5x7', '4x6', 'wallet', 'passport')), 1));
test('many passport photos fit on one sheet', () => assert.equal(check(photos(...Array(30).fill('passport'))), 1));
test('a wider printer edge is respected', () => check(photos('4x6', '4x6', '4x6'), { edge: 5 }));
test('a size correction keeps photos on the paper', () =>
  check(photos('5x7', '5x7', 'wallet'), { correction: 1.06 }));
test('photos are placed around pinned ones', () =>
  check(photos('4x6', 'wallet', 'wallet'), {}, [{ page: 0, x: 60, y: 100, w: 101.6, h: 152.4 }]));
test('a photo bigger than the sheet is refused', () => {
  assert.equal(arrange([{ id: 1, w: 220, h: 220 }]), null);
  assert.equal(fits(220, 220, edges(3.4)), false);
});
