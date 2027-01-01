import test from 'node:test';
import assert from 'node:assert/strict';
import '../assets/docx-export.js';

const { fitPage } = globalThis.DocxExport;

test('pictures keep their size in Word files, and shrink only to fit the page', () => {
  assert.deepEqual(fitPage(473, 164), { width:473, height:164 });
  assert.deepEqual(fitPage(1200, 500), { width:600, height:250 });
  assert.deepEqual(fitPage(400, 1700), { width:200, height:850 });
  assert.deepEqual(fitPage(5000, 2), { width:600, height:1 });
});
