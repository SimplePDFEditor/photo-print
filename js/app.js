import { PAPER, SIZES, UNITS } from './sizes.js';
import { arrange, edges, findOverlaps, fits, GAP } from './layout.js';
import { openPhoto, drawPlaced, drawFrame, cropOf, sharpness, printImage } from './photo.js';
import { buildPdf, outline, testPage, TEST_LINE } from './pdf.js';

const $ = (id) => document.getElementById(id);
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const mm = (v) => Math.round(v * 10) / 10;
const LOW_SHARPNESS = 150;
const SNAP = 2;

// ---------- State ----------

const settings = { cutLines: true, edge: 3.4, measured: null, size: '4x6', custom: { w: 4, h: 4, unit: 'in' } };
try {
  Object.assign(settings, JSON.parse(localStorage.getItem('photo-print')));
} catch { /* start with the defaults */ }
const saveSettings = () => {
  try {
    localStorage.setItem('photo-print', JSON.stringify(settings));
  } catch { /* private browsing: settings last until the page closes */ }
};

let items = [];
let selectedId = null;
let nextId = 1;
const selected = () => items.find((i) => i.id === selectedId);
const correction = () => (settings.measured ? TEST_LINE / settings.measured : 1);
const margins = () => edges(settings.edge, correction());
const placedSize = (i) => (i.turned ? { w: i.h, h: i.w } : { w: i.w, h: i.h });
const rectOf = (i) => ({ id: i.id, page: i.page, x: i.x, y: i.y, ...placedSize(i) });

function frameFor(sizeId, photo) {
  if (sizeId === 'custom') {
    const { w, h, unit } = settings.custom;
    return { w: w * UNITS[unit], h: h * UNITS[unit] };
  }
  const size = SIZES.find((s) => s.id === sizeId);
  return size.auto && photo.w > photo.h ? { w: size.h, h: size.w } : { w: size.w, h: size.h };
}

const resetCrop = (item) => Object.assign(item, { zoom: 1, cx: 0.5, cy: 0.5 });

function newItem(photo, sizeId) {
  return resetCrop({
    id: nextId++, photo, sizeId, ...frameFor(sizeId, photo),
    mode: 'crop', page: 0, x: 0, y: 0, turned: false, pinned: false,
  });
}

// ---------- Layout ----------

/** Keeps photos the user moved where they are and arranges the rest around them. */
function layout() {
  const m = margins();
  for (const item of items.filter((i) => i.pinned)) {
    let size = placedSize(item);
    if (size.w > PAPER.w - 2 * m.edgeX + 0.01 || size.h > PAPER.h - 2 * m.edgeY + 0.01) {
      item.pinned = false;
      continue;
    }
    item.x = clamp(item.x, m.edgeX, PAPER.w - m.edgeX - size.w);
    item.y = clamp(item.y, m.edgeY, PAPER.h - m.edgeY - size.h);
  }
  const loose = items.filter((i) => !i.pinned);
  const placed = arrange(loose, items.filter((i) => i.pinned).map(rectOf), {
    edge: settings.edge, correction: correction(),
  });
  for (const { id, ...place } of placed ?? []) Object.assign(items.find((i) => i.id === id), place);
  closeEmptySheets();
}

function closeEmptySheets() {
  const used = [...new Set(items.map((i) => i.page))].sort((a, b) => a - b);
  for (const item of items) item.page = used.indexOf(item.page);
}

// ---------- Drawing the sheets ----------

const canvases = new Map();

function canvasFor(item, pxPerMm) {
  const key = [item.w, item.h, item.turned, item.mode, item.zoom, item.cx, item.cy, pxPerMm].join();
  const old = canvases.get(item.id);
  if (old?.key === key) return old.canvas;
  const canvas = old?.canvas ?? document.createElement('canvas');
  drawPlaced(canvas, item.photo.preview, item.photo, item, pxPerMm);
  canvases.set(item.id, { key, canvas });
  return canvas;
}

function sheetWidth() {
  const mat = $('mat');
  const wide = mat.clientWidth - 32;
  // On a large screen a whole sheet should be visible at once.
  const byHeight = ((mat.clientHeight - 90) * PAPER.w) / PAPER.h;
  return Math.round(window.innerWidth < 900 ? Math.min(wide, 460) : Math.min(wide, Math.max(320, byHeight)));
}

function render() {
  const pageCount = items.length ? Math.max(...items.map((i) => i.page)) + 1 : 0;
  $('empty').hidden = items.length > 0;
  $('bar').hidden = !items.length;
  const width = sheetWidth();
  const pxPerMm = (width / PAPER.w) * Math.min(2, window.devicePixelRatio || 1);
  const focused = document.activeElement?.dataset?.id;
  const overlapping = findOverlaps(items.map(rectOf));

  const sheets = $('sheets');
  sheets.classList.toggle('cut-lines', settings.cutLines);

  while (sheets.children.length > pageCount) sheets.lastChild.remove();
  while (sheets.children.length < pageCount) {
    const box = document.createElement('div');
    box.innerHTML = '<p class="sheet-title"></p><div class="sheet"></div>';
    sheets.append(box);
  }
  [...sheets.children].forEach((box, page) => {
    box.firstChild.textContent = pageCount > 1 ? `A4 sheet ${page + 1} of ${pageCount}` : 'A4 sheet';
    box.lastChild.style.width = `${width}px`;
  });

  const buttons = new Map([...sheets.querySelectorAll('.photo')].map((b) => [Number(b.dataset.id), b]));
  for (const item of items) {
    const button = buttons.get(item.id) ?? document.createElement('button');
    buttons.delete(item.id);
    const r = rectOf(item);
    button.type = 'button';
    button.className = 'photo';
    button.dataset.id = item.id;
    button.classList.toggle('selected', item.id === selectedId);
    button.classList.toggle('overlap', overlapping.has(item.id));
    button.setAttribute('aria-pressed', item.id === selectedId);
    button.setAttribute('aria-label', `${item.photo.name}, ${sizeText(item)}`);
    button.style.left = `${(r.x / PAPER.w) * 100}%`;
    button.style.top = `${(r.y / PAPER.h) * 100}%`;
    button.style.width = `${(r.w / PAPER.w) * 100}%`;
    button.style.height = `${(r.h / PAPER.h) * 100}%`;
    const canvas = canvasFor(item, pxPerMm);
    if (canvas.parentNode !== button) button.replaceChildren(canvas);
    const sheet = sheets.children[item.page].lastChild;
    if (button.parentNode !== sheet) sheet.append(button);
  }
  for (const gone of buttons.values()) gone.remove();
  if (focused) sheets.querySelector(`[data-id="${focused}"]`)?.focus({ preventScroll: true });

  $('status').textContent = statusText(overlapping.size > 0);
  renderEditor();
}

let message = '';
function statusText(overlapping) {
  if (message) return message;
  if (overlapping) return 'Some photos overlap. Move one, or press Arrange.';
  if (items.length && !selectedId) return 'Select a photo to change its size, crop or position.';
  if (selectedId) return 'Drag the selected photo to move it.';
  return '';
}
function say(text) {
  message = text;
  render();
}

function sizeText(item) {
  const size = SIZES.find((s) => s.id === item.sizeId);
  return size.id === 'custom' ? `${mm(item.w)} × ${mm(item.h)} mm` : size.name;
}

// ---------- Editor ----------

for (const size of SIZES) {
  const button = document.createElement('button');
  button.type = 'button';
  button.dataset.size = size.id;
  button.textContent = size.name;
  if (size.note) button.insertAdjacentHTML('beforeend', `<small>${size.note}</small>`);
  $('sizes').append(button);
}

let editorFor = null;
let editorError = '';

function renderEditor() {
  const item = selected();
  $('editor').hidden = !item;
  $('actions').hidden = Boolean(item);
  if (!item) {
    editorFor = null;
    return;
  }
  $('editor-title').textContent = sizeText(item);
  for (const b of $('sizes').children) b.setAttribute('aria-pressed', b.dataset.size === item.sizeId);
  for (const b of document.querySelectorAll('[data-mode]')) b.setAttribute('aria-pressed', b.dataset.mode === item.mode);
  $('custom').hidden = item.sizeId !== 'custom';
  $('adjust').disabled = item.mode !== 'crop';
  $('same').disabled = items.length < 2;
  if (editorFor !== item.id) {
    editorFor = item.id;
    editorError = '';
    $('custom-w').value = settings.custom.w;
    $('custom-h').value = settings.custom.h;
    $('custom-unit').value = settings.custom.unit;
    $('sizes').querySelector('[aria-pressed="true"]')?.scrollIntoView({ block: 'nearest', inline: 'center' });
  }
  const dpi = sharpness(item.photo, item);
  $('editor-note').textContent =
    editorError || (dpi < LOW_SHARPNESS ? 'This photo may look blurry at this size. A smaller size will be sharper.' : '');
}

function change(edit) {
  const item = selected();
  if (!item) return;
  message = '';
  editorError = '';
  edit(item);
  layout();
  render();
}

function tooBig(w, h) {
  if (fits(w, h, margins())) return false;
  const m = margins();
  editorError = `That is too big for A4. The largest size is ${Math.floor(PAPER.w - 2 * m.edgeX)} × ${Math.floor(PAPER.h - 2 * m.edgeY)} mm.`;
  renderEditor();
  return true;
}

function setSize(item, sizeId) {
  Object.assign(item, frameFor(sizeId, item.photo), { sizeId });
  resetCrop(item);
}

$('sizes').addEventListener('click', (e) => {
  const sizeId = e.target.closest('button')?.dataset.size;
  if (!sizeId) return;
  const frame = frameFor(sizeId, selected().photo);
  if (tooBig(frame.w, frame.h)) return;
  settings.size = sizeId;
  saveSettings();
  change((item) => setSize(item, sizeId));
});

$('custom').addEventListener('submit', (e) => {
  e.preventDefault();
  const w = Number($('custom-w').value);
  const h = Number($('custom-h').value);
  const unit = $('custom-unit').value;
  if (!(w * UNITS[unit] >= 10 && h * UNITS[unit] >= 10)) {
    editorError = 'Enter a width and height of at least 10 mm.';
    renderEditor();
    return;
  }
  if (tooBig(w * UNITS[unit], h * UNITS[unit])) return;
  settings.custom = { w, h, unit };
  saveSettings();
  change((item) => setSize(item, 'custom'));
  document.activeElement?.blur();
});

document.querySelector('.segmented').addEventListener('click', (e) => {
  const mode = e.target.closest('button')?.dataset.mode;
  if (mode) change((item) => (item.mode = mode));
});

$('copy').addEventListener('click', () =>
  change((item) => items.splice(items.indexOf(item) + 1, 0, { ...item, id: nextId++, pinned: false })),
);
$('flip').addEventListener('click', () =>
  change((item) => {
    [item.w, item.h] = [item.h, item.w];
    resetCrop(item);
  }),
);
$('turn').addEventListener('click', () => {
  const item = selected();
  const m = margins();
  const { w, h } = placedSize(item);
  if (h > PAPER.w - 2 * m.edgeX || w > PAPER.h - 2 * m.edgeY) {
    editorError = 'This size only fits on the sheet one way.';
    renderEditor();
    return;
  }
  change(() => Object.assign(item, { turned: !item.turned, pinned: true }));
});
$('same').addEventListener('click', () =>
  change((item) => {
    for (const other of items) {
      if (other === item) continue;
      const custom = item.sizeId === 'custom' ? { w: item.w, h: item.h } : frameFor(item.sizeId, other.photo);
      Object.assign(other, custom, { sizeId: item.sizeId, pinned: false });
      resetCrop(other);
    }
  }),
);
$('remove').addEventListener('click', () => {
  const item = selected();
  selectedId = null;
  items = items.filter((i) => i !== item);
  canvases.delete(item.id);
  if (!items.some((i) => i.photo === item.photo)) URL.revokeObjectURL(item.photo.url);
  message = '';
  layout();
  render();
});
$('done').addEventListener('click', () => select(null));
$('arrange').addEventListener('click', () => {
  for (const item of items) item.pinned = false;
  message = '';
  layout();
  render();
});

function select(id) {
  selectedId = id;
  message = '';
  render();
  if (id) document.querySelector('.photo.selected')?.scrollIntoView({ block: 'nearest' });
}

// ---------- Adding photos ----------

$('picker').addEventListener('change', async (e) => {
  const files = [...e.target.files];
  e.target.value = '';
  const failed = [];
  const first = !items.length;
  let added = 0;
  for (const [i, file] of files.entries()) {
    say(files.length > 1 ? `Opening photo ${i + 1} of ${files.length}…` : 'Opening the photo…');
    try {
      const photo = await openPhoto(file);
      const frame = frameFor(settings.size, photo);
      items.push(newItem(photo, fits(frame.w, frame.h, margins()) ? settings.size : '4x6'));
      added++;
      layout();
    } catch {
      failed.push(file.name);
    }
  }
  message = failed.length
    ? `Could not open ${failed.join(', ')}. This browser may not support that file type. Try a JPEG or PNG.`
    : '';
  if (first && added === 1) selectedId = items[0].id;
  render();
});

// ---------- Moving photos ----------

let drag = null;

$('sheets').addEventListener('pointerdown', (e) => {
  const button = e.target.closest('.photo');
  if (!button || drag || e.button > 0) return;
  const item = items.find((i) => i.id === Number(button.dataset.id));
  // On touch, an unselected photo lets the page scroll. Select it, then drag it.
  if (e.pointerType === 'touch' && item.id !== selectedId) return;
  drag = { item, button, id: e.pointerId, x: e.clientX, y: e.clientY, moved: false, scroll: $('mat').scrollTop };
  drag.now = { x: e.clientX, y: e.clientY };
});

function followPointer() {
  const dy = drag.now.y - drag.y + $('mat').scrollTop - drag.scroll;
  drag.button.style.transform = `translate(${drag.now.x - drag.x}px, ${dy}px)`;
}

/** Scrolls while a photo is held near the top or bottom, to reach other sheets. */
function scrollWhileDragging() {
  if (!drag?.moved) return;
  const mat = $('mat');
  const box = mat.getBoundingClientRect();
  const zone = 48;
  const { y } = drag.now;
  const speed = y < box.top + zone ? y - box.top - zone : y > box.bottom - zone ? y - box.bottom + zone : 0;
  // The dragged photo must not make the page longer, so stop at the last sheet.
  const last = document.querySelector('#sheets > :last-child .sheet').getBoundingClientRect().bottom;
  if (speed < 0 || (speed > 0 && last > box.bottom - 16)) {
    mat.scrollTop += clamp(speed / 4, -12, 12);
    followPointer();
  }
  requestAnimationFrame(scrollWhileDragging);
}

window.addEventListener('pointermove', (e) => {
  if (!drag || e.pointerId !== drag.id) return;
  const dx = e.clientX - drag.x;
  const dy = e.clientY - drag.y;
  if (!drag.moved && Math.hypot(dx, dy) < 5) return;
  if (!drag.moved) {
    drag.moved = true;
    drag.button.setPointerCapture(e.pointerId);
    drag.button.classList.add('dragging');
    requestAnimationFrame(scrollWhileDragging);
  }
  drag.now = { x: e.clientX, y: e.clientY };
  followPointer();
});

function endDrag(e) {
  if (!drag || e.pointerId !== drag.id) return;
  const { item, button, moved } = drag;
  drag = null;
  if (!moved) return;
  const box = button.getBoundingClientRect();
  button.style.transform = '';
  button.classList.remove('dragging');
  suppressClick = true;
  setTimeout(() => (suppressClick = false), 50);
  if (e.type === 'pointercancel') return render();

  const sheets = [...document.querySelectorAll('.sheet')].map((s) => s.getBoundingClientRect());
  const cx = box.left + box.width / 2;
  const cy = box.top + box.height / 2;
  const away = (s) => Math.hypot(Math.max(s.left - cx, 0, cx - s.right), Math.max(s.top - cy, 0, cy - s.bottom));
  const page = sheets.reduce((best, s, i) => (away(s) < away(sheets[best]) ? i : best), 0);
  const k = PAPER.w / sheets[page].width;
  Object.assign(item, { page, pinned: true });
  moveTo(item, (box.left - sheets[page].left) * k, (box.top - sheets[page].top) * k, true);
  selectedId = item.id;
  message = '';
  // Photos already on the sheets stay put while one is moved by hand.
  for (const other of items) other.pinned = true;
  closeEmptySheets();
  render();
}
let suppressClick = false;
window.addEventListener('pointerup', endDrag);
window.addEventListener('pointercancel', endDrag);

/** Moves a photo, keeps it inside the printable area and lines it up with others. */
function moveTo(item, x, y, snap) {
  const m = margins();
  const { w, h } = placedSize(item);
  if (snap) {
    const xs = [m.edgeX, PAPER.w - m.edgeX - w, (PAPER.w - w) / 2];
    const ys = [m.edgeY, PAPER.h - m.edgeY - h, (PAPER.h - h) / 2];
    for (const o of items.filter((i) => i !== item && i.page === item.page).map(rectOf)) {
      xs.push(o.x, o.x + o.w - w, o.x + o.w + GAP, o.x - w - GAP);
      ys.push(o.y, o.y + o.h - h, o.y + o.h + GAP, o.y - h - GAP);
    }
    const nearest = (v, options) => {
      const best = options.reduce((a, b) => (Math.abs(b - v) < Math.abs(a - v) ? b : a));
      return Math.abs(best - v) <= SNAP ? best : v;
    };
    x = nearest(x, xs);
    y = nearest(y, ys);
  }
  item.x = clamp(x, m.edgeX, PAPER.w - m.edgeX - w);
  item.y = clamp(y, m.edgeY, PAPER.h - m.edgeY - h);
}

$('sheets').addEventListener('click', (e) => {
  if (suppressClick) return;
  const button = e.target.closest('.photo');
  select(button ? Number(button.dataset.id) : null);
});

const ARROWS = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };

$('sheets').addEventListener('keydown', (e) => {
  const step = ARROWS[e.key];
  const item = selected();
  if (!step || !item) return;
  e.preventDefault();
  for (const other of items) other.pinned = true;
  moveTo(item, item.x + step[0], item.y + step[1], false);
  render();
});

// ---------- Crop ----------

const crop = { item: null, pointers: new Map() };

function drawCrop() {
  const { item } = crop;
  const canvas = $('crop-canvas');
  const room = { w: Math.min(window.innerWidth - 64, 400), h: window.innerHeight * 0.5 };
  const k = Math.min(room.w / item.w, room.h / item.h);
  const ratio = Math.min(2, window.devicePixelRatio || 1);
  canvas.style.width = `${item.w * k}px`;
  canvas.width = Math.round(item.w * k * ratio);
  canvas.height = Math.round(item.h * k * ratio);
  drawFrame(canvas.getContext('2d'), item.photo.preview, item.photo, item, canvas.width, canvas.height);
  $('crop-zoom').value = item.zoom;
}

/** Moves the crop by a fraction of the visible frame. */
function panCrop(fx, fy) {
  const c = cropOf(crop.item.photo, crop.item);
  crop.item.cx = clamp(c.x + c.w / 2 - fx * c.w, c.w / 2, 1 - c.w / 2);
  crop.item.cy = clamp(c.y + c.h / 2 - fy * c.h, c.h / 2, 1 - c.h / 2);
}

$('adjust').addEventListener('click', () => {
  crop.item = selected();
  crop.pointers.clear();
  $('crop-dialog').showModal();
  drawCrop();
});
$('crop-zoom').addEventListener('input', (e) => {
  crop.item.zoom = Number(e.target.value);
  drawCrop();
});
$('crop-reset').addEventListener('click', () => {
  resetCrop(crop.item);
  drawCrop();
});
$('crop-done').addEventListener('click', () => $('crop-dialog').close());
$('crop-dialog').addEventListener('close', render);

const cropCanvas = $('crop-canvas');
cropCanvas.addEventListener('pointerdown', (e) => {
  cropCanvas.setPointerCapture(e.pointerId);
  crop.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
});
cropCanvas.addEventListener('pointermove', (e) => {
  const before = crop.pointers.get(e.pointerId);
  if (!before) return;
  const now = { x: e.clientX, y: e.clientY };
  const others = [...crop.pointers].filter(([id]) => id !== e.pointerId).map(([, p]) => p);
  if (others.length) {
    const gap = (p) => Math.hypot(p.x - others[0].x, p.y - others[0].y) || 1;
    crop.item.zoom = clamp((crop.item.zoom * gap(now)) / gap(before), 1, 5);
  }
  const box = cropCanvas.getBoundingClientRect();
  const share = others.length ? 2 : 1;
  panCrop((now.x - before.x) / box.width / share, (now.y - before.y) / box.height / share);
  crop.pointers.set(e.pointerId, now);
  drawCrop();
});
for (const type of ['pointerup', 'pointercancel']) {
  cropCanvas.addEventListener(type, (e) => crop.pointers.delete(e.pointerId));
}
cropCanvas.addEventListener('wheel', (e) => {
  e.preventDefault();
  crop.item.zoom = clamp(crop.item.zoom * Math.exp(-e.deltaY / 400), 1, 5);
  drawCrop();
}, { passive: false });
cropCanvas.addEventListener('keydown', (e) => {
  const step = ARROWS[e.key];
  if (!step) return;
  e.preventDefault();
  panCrop(-step[0] * 0.03, -step[1] * 0.03);
  drawCrop();
});

// ---------- Printing ----------

const isIOS = /iPhone|iPad|iPod/.test(navigator.userAgent) || (/Mac/.test(navigator.userAgent) && navigator.maxTouchPoints > 1);
const isPhone = isIOS || /Android/.test(navigator.userAgent);
let pdf = null;
let printRun = 0;

const tips = () => [
  ...(isIOS ? ['Tap Print below, then choose Print in the list that opens.'] : []),
  ...(isPhone && !isIOS ? ['Tap Print below and choose your printer app. If you do not see one, tap Open the PDF and print from there.'] : []),
  'Choose A4 paper.',
  settings.measured
    ? 'Use the same scaling choice as when you printed the test page.'
    : 'Set the scale to 100% or “Actual size” if your printer offers it.',
  ...(settings.measured ? [] : ['For exact sizes, print the test page in Settings once.']),
];

async function preparePdf(title, makePages, options) {
  const run = ++printRun;
  $('print-title').textContent = title;
  $('print-ready').hidden = true;
  $('print-status').textContent = 'Preparing…';
  $('print-dialog').showModal();
  try {
    const pages = await makePages((text) => run === printRun && ($('print-status').textContent = text));
    if (run !== printRun) return;
    if (pdf) URL.revokeObjectURL(pdf.url);
    const file = new File([buildPdf(pages, options)], 'photo-print.pdf', { type: 'application/pdf' });
    pdf = { file, url: URL.createObjectURL(file) };
    $('print-open').href = $('print-save').href = pdf.url;
    $('print-save').download = file.name;
    $('print-tips').replaceChildren(
      ...tips().map((text) => Object.assign(document.createElement('li'), { textContent: text })),
    );
    $('print-status').textContent = pages.length > 1 ? `${pages.length} A4 sheets are ready.` : 'Your A4 sheet is ready.';
    $('print-ready').hidden = false;
  } catch (error) {
    if (run === printRun) $('print-status').textContent = `Could not prepare the print. ${error.message}`;
  }
}

$('print').addEventListener('click', () =>
  preparePdf('Print photos', async (progress) => {
    const pages = [];
    for (const [i, item] of items.entries()) {
      progress(`Preparing photo ${i + 1} of ${items.length}…`);
      const page = (pages[item.page] ??= { images: [], lines: [] });
      const rect = rectOf(item);
      page.images.push({ ...(await printImage(item.photo, item)), ...rect });
      if (settings.cutLines) page.lines.push(...outline(rect));
    }
    return pages;
  }, { correction: correction() }),
);

// The test page is never corrected: it measures what the printer does alone.
$('test-page').addEventListener('click', () => {
  $('settings').close();
  preparePdf('Print the test page', async () => [testPage()], {});
});

$('print-now').addEventListener('click', async () => {
  if (isPhone && navigator.canShare?.({ files: [pdf.file] })) {
    try {
      await navigator.share({ files: [pdf.file] });
    } catch (error) {
      if (error.name !== 'AbortError') $('print-status').textContent = 'Sharing did not work. Tap Open the PDF instead.';
    }
    return;
  }
  if (isPhone) {
    window.open(pdf.url, '_blank');
    return;
  }
  document.querySelector('iframe.printer')?.remove();
  const frame = document.createElement('iframe');
  frame.className = 'printer';
  frame.title = 'Print file';
  frame.src = pdf.url;
  frame.onload = () => {
    try {
      frame.contentWindow.focus();
      frame.contentWindow.print();
    } catch {
      window.open(pdf.url, '_blank');
    }
  };
  document.body.append(frame);
});

$('print-dialog').addEventListener('close', () => printRun++);

// ---------- Settings ----------

function renderSettings() {
  $('cut-lines').checked = settings.cutLines;
  $('edge').value = String(settings.edge);
  $('measured').value = settings.measured ?? '';
  renderCorrection();
}
function renderCorrection() {
  const c = correction();
  $('correction-note').textContent =
    c === 1 ? 'No correction is applied.' : `Prints are ${c > 1 ? 'enlarged' : 'reduced'} by ${mm(Math.abs(c - 1) * 100)}% to come out right.`;
}
function settingsChanged() {
  saveSettings();
  for (const item of items) {
    if (!fits(item.w, item.h, margins())) setSize(item, '4x6');
  }
  layout();
  render();
}

$('open-settings').addEventListener('click', () => {
  renderSettings();
  $('settings').showModal();
});
$('cut-lines').addEventListener('change', (e) => {
  settings.cutLines = e.target.checked;
  settingsChanged();
});
$('edge').addEventListener('change', (e) => {
  settings.edge = Number(e.target.value);
  settingsChanged();
});
$('measured').addEventListener('change', (e) => {
  const value = Number(e.target.value);
  if (e.target.value && !(value >= 120 && value <= 180)) {
    $('correction-note').textContent = 'That is far from 150 mm. Check the measurement and enter it in millimetres.';
    return;
  }
  settings.measured = value && value !== TEST_LINE ? value : null;
  settingsChanged();
  renderCorrection();
});

for (const button of document.querySelectorAll('[data-close]')) {
  button.addEventListener('click', () => button.closest('dialog').close());
}

window.addEventListener('resize', () => items.length && !drag && render());
window.addEventListener('beforeunload', (e) => items.length && e.preventDefault());
render();
