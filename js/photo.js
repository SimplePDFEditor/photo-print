// Loading photos and drawing them into their print frame. The preview and the
// printed file both use drawFrame, so they always match.
const PREVIEW_MAX = 1400;

const load = (url) =>
  new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('unreadable'));
    img.src = url;
  });

export async function openPhoto(file) {
  const url = URL.createObjectURL(file);
  try {
    const img = await load(url);
    const w = img.naturalWidth;
    const h = img.naturalHeight;
    if (!w || !h) throw new Error('unreadable');
    const k = Math.min(1, PREVIEW_MAX / Math.max(w, h));
    const preview = document.createElement('canvas');
    preview.width = Math.max(1, Math.round(w * k));
    preview.height = Math.max(1, Math.round(h * k));
    preview.getContext('2d').drawImage(img, 0, 0, preview.width, preview.height);
    return { url, name: file.name, w, h, preview };
  } catch (error) {
    URL.revokeObjectURL(url);
    throw error;
  }
}

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

/** The part of the photo that is printed, in fractions of its width and height. */
export function cropOf(photo, item) {
  const target = item.w / item.h;
  const own = photo.w / photo.h;
  const w = Math.min(1, target / own) / item.zoom;
  const h = Math.min(1, own / target) / item.zoom;
  return {
    w,
    h,
    x: clamp(item.cx - w / 2, 0, 1 - w),
    y: clamp(item.cy - h / 2, 0, 1 - h),
  };
}

/** Draws into an upright frame of W by H pixels. */
export function drawFrame(ctx, source, photo, item, W, H) {
  const sw = source.naturalWidth ?? source.width;
  const sh = source.naturalHeight ?? source.height;
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, W, H);
  ctx.imageSmoothingQuality = 'high';
  if (item.mode === 'whole') {
    const k = Math.min(W / photo.w, H / photo.h);
    const w = photo.w * k;
    const h = photo.h * k;
    ctx.drawImage(source, (W - w) / 2, (H - h) / 2, w, h);
    return;
  }
  const c = cropOf(photo, item);
  ctx.drawImage(source, c.x * sw, c.y * sh, c.w * sw, c.h * sh, 0, 0, W, H);
}

/** Draws the frame as it lies on the sheet, turned a quarter if needed. */
export function drawPlaced(canvas, source, photo, item, pxPerMm) {
  const W = Math.max(1, Math.round(item.w * pxPerMm));
  const H = Math.max(1, Math.round(item.h * pxPerMm));
  canvas.width = item.turned ? H : W;
  canvas.height = item.turned ? W : H;
  const ctx = canvas.getContext('2d');
  if (item.turned) {
    ctx.translate(H, 0);
    ctx.rotate(Math.PI / 2);
  }
  drawFrame(ctx, source, photo, item, W, H);
}

/** Pixels per printed inch the original photo can supply. */
export function sharpness(photo, item) {
  if (item.mode === 'whole') return Math.max(photo.w / item.w, photo.h / item.h) * 25.4;
  return ((cropOf(photo, item).w * photo.w) / item.w) * 25.4;
}

const PRINT_PX_PER_MM = 300 / 25.4;

export async function printImage(photo, item) {
  const source = await load(photo.url);
  const canvas = document.createElement('canvas');
  drawPlaced(canvas, source, photo, item, PRINT_PX_PER_MM);
  const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.93));
  if (!blob) throw new Error('This phone ran out of memory while preparing a photo.');
  const result = { jpeg: new Uint8Array(await blob.arrayBuffer()), pxW: canvas.width, pxH: canvas.height };
  canvas.width = canvas.height = 0; // lets iOS free the memory right away
  return result;
}
