import test from 'node:test';
import assert from 'node:assert/strict';
import { buildPdf, testPage } from '../js/pdf.js';

const read = async (blob) => new TextDecoder('latin1').decode(await blob.arrayBuffer());

test('a 4x6 inch photo is 288 by 432 points on an A4 page', async () => {
  const image = { jpeg: new Uint8Array(4), pxW: 1, pxH: 1, x: 5, y: 5, w: 101.6, h: 152.4 };
  const pdf = await read(buildPdf([{ images: [image] }]));
  assert.match(pdf, /MediaBox \[0 0 595\.276 841\.89\]/);
  assert.match(pdf, /q 288 0 0 432 14\.173 /);
  assert.match(pdf, /PrintScaling \/None/);
});

test('every cross-reference offset points at its object', async () => {
  const pdf = await read(buildPdf([testPage(), testPage()]));
  const table = pdf.slice(Number(pdf.match(/startxref\n(\d+)/)[1]));
  const offsets = [...table.matchAll(/(\d{10}) 00000 n/g)].map((m) => Number(m[1]));
  assert.ok(offsets.length > 5);
  offsets.forEach((offset, i) => assert.ok(pdf.slice(offset).startsWith(`${i + 1} 0 obj`)));
});
