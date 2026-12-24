// A small PDF writer: A4 pages, JPEG images and straight lines, nothing else.
import { PAPER, MM_PER_INCH } from './sizes.js';

const PT = 72 / MM_PER_INCH;
const n = (v) => String(Math.round(v * 1000) / 1000);

/**
 * pages: [{ images: [{ jpeg: Uint8Array, pxW, pxH, x, y, w, h }],
 *           lines: [{ x1, y1, x2, y2 }], texts: [{ x, y, size, text }] }]
 * Positions are millimetres from the top left. `correction` enlarges or
 * shrinks everything around the page centre, for printers that change the size.
 */
export function buildPdf(pages, { correction = 1 } = {}) {
  const encoder = new TextEncoder();
  const chunks = [];
  const offsets = [];
  let length = 0;
  const write = (data) => {
    const bytes = typeof data === 'string' ? encoder.encode(data) : data;
    chunks.push(bytes);
    length += bytes.length;
  };
  const object = (id, dict, stream) => {
    offsets[id] = length;
    write(`${id} 0 obj\n${dict}\n`);
    if (stream) {
      write('stream\n');
      write(stream);
      write('\nendstream\n');
    }
    write('endobj\n');
  };

  write('%PDF-1.7\n');
  write(new Uint8Array([0x25, 0xe2, 0xe3, 0xcf, 0xd3, 0x0a]));

  const CATALOG = 1;
  const TREE = 2;
  const FONT = 3;
  let nextId = 4;
  const pageIds = [];
  const W = PAPER.w * PT;
  const H = PAPER.h * PT;

  for (const page of pages) {
    const s = correction;
    let content = `${n(s)} 0 0 ${n(s)} ${n((W * (1 - s)) / 2)} ${n((H * (1 - s)) / 2)} cm\n`;
    const names = [];
    for (const image of page.images ?? []) {
      const id = nextId++;
      object(
        id,
        `<< /Type /XObject /Subtype /Image /Width ${image.pxW} /Height ${image.pxH} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${image.jpeg.length} >>`,
        image.jpeg,
      );
      names.push(`/Im${id} ${id} 0 R`);
      content += `q ${n(image.w * PT)} 0 0 ${n(image.h * PT)} ${n(image.x * PT)} ${n(H - (image.y + image.h) * PT)} cm /Im${id} Do Q\n`;
    }
    content += '0.4 w 0.55 G\n';
    for (const l of page.lines ?? []) {
      content += `${n(l.x1 * PT)} ${n(H - l.y1 * PT)} m ${n(l.x2 * PT)} ${n(H - l.y2 * PT)} l S\n`;
    }
    for (const t of page.texts ?? []) {
      const text = t.text.replace(/[\\()]/g, '\\$&');
      content += `BT /F1 ${t.size} Tf ${n(t.x * PT)} ${n(H - t.y * PT)} Td (${text}) Tj ET\n`;
    }
    const stream = encoder.encode(content);
    const contentId = nextId++;
    object(contentId, `<< /Length ${stream.length} >>`, stream);
    const pageId = nextId++;
    object(
      pageId,
      `<< /Type /Page /Parent ${TREE} 0 R /MediaBox [0 0 ${n(W)} ${n(H)}] /Contents ${contentId} 0 R /Resources << /Font << /F1 ${FONT} 0 R >> /XObject << ${names.join(' ')} >> >> >>`,
    );
    pageIds.push(pageId);
  }

  object(FONT, '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>');
  object(TREE, `<< /Type /Pages /Count ${pageIds.length} /Kids [${pageIds.map((id) => `${id} 0 R`).join(' ')}] >>`);
  // PrintScaling None asks PDF viewers not to resize the page.
  object(CATALOG, `<< /Type /Catalog /Pages ${TREE} 0 R /ViewerPreferences << /PrintScaling /None >> >>`);

  const xref = length;
  write(`xref\n0 ${nextId}\n0000000000 65535 f \n`);
  for (let id = 1; id < nextId; id++) write(`${String(offsets[id]).padStart(10, '0')} 00000 n \n`);
  write(`trailer\n<< /Size ${nextId} /Root ${CATALOG} 0 R >>\nstartxref\n${xref}\n%%EOF\n`);
  return new Blob(chunks, { type: 'application/pdf' });
}

export const outline = ({ x, y, w, h }) => [
  { x1: x, y1: y, x2: x + w, y2: y },
  { x1: x, y1: y + h, x2: x + w, y2: y + h },
  { x1: x, y1: y, x2: x, y2: y + h },
  { x1: x + w, y1: y, x2: x + w, y2: y + h },
];

export const TEST_LINE = 150;

export function testPage() {
  const x = (PAPER.w - TEST_LINE) / 2;
  const y = 120;
  const lines = [{ x1: x, y1: y, x2: x + TEST_LINE, y2: y }];
  for (let mm = 0; mm <= TEST_LINE; mm += 10) {
    const tick = mm === 0 || mm === TEST_LINE ? 9 : 3;
    lines.push({ x1: x + mm, y1: y - tick, x2: x + mm, y2: y + tick });
  }
  return {
    lines,
    texts: [
      { x, y: 85, size: 18, text: 'Photo Print test page' },
      { x, y: 95, size: 11, text: 'Measure from the first tall mark to the last tall mark.' },
      { x, y: 101, size: 11, text: 'It should be 150 mm (15 cm). Type what you measure into the site.' },
    ],
  };
}
