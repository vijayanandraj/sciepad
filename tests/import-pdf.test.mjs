import assert from 'node:assert/strict';
import { test } from 'node:test';
import { JSDOM } from 'jsdom';
import * as pdfjs from 'pdfjs-dist/legacy/build/pdf.mjs';
import '../assets/math.js';
import '../assets/tables.js';
import '../assets/import-html.js';
import '../assets/import-docx.js';
import '../assets/import-chemistry.js';
import '../assets/pdf-grid.js';
import '../assets/pdf-formula.js';
import '../assets/import-pdf.js';

const { window } = new JSDOM(''), { PdfImport, HtmlImport } = globalThis;
const markdown = pages => HtmlImport.toMarkdown(new window.DOMParser().parseFromString(PdfImport.arrange(pages).html, 'text/html').body);
/* A piece of text, with every letter half as wide as it is high. */
const at = (x, y, text, more = {}) => { const size = more.size || 10; return { text, x0:x, x1:x + text.length * size / 2, y, size, bold:false, italic:false, mono:false, math:false, space:false, href:null, ...more }; };
const page = (items, shapes = []) => ({ width:600, height:800, items, shapes }), rule = (x0, x1, y) => ({ kind:'rule', x0, x1, y0:y, y1:y + .5 });
/* Lines of a paragraph, each of them full. */
const LINE = 'these are words that fill the whole width of the column and then go on to the next one of them', lines = (x, y, count, width = 94, end = 'the end.') => Array.from({ length:count }, (_, i) => at(x, y + i * 12, i === count - 1 ? end : LINE.slice(0, width).trim()));

test('lines become paragraphs, and words split at the end of a line are joined', () => {
  assert.equal(markdown([page([at(50, 100, 'The first line of a paragraph that fills the page from one side of it to the other, and is meas-'), at(50, 112, 'ured in state-of-the-art units.'), at(50, 140, 'Another paragraph.'), ...lines(50, 170, 2)])]), `The first line of a paragraph that fills the page from one side of it to the other, and is measured in state-of-the-art units.\n\nAnother paragraph.\n\n${LINE} the end.\n`);
});

test('a hyphen that belongs to a word stays', () => {
  assert.match(markdown([page([at(50, 100, 'The sequence here is aligned with care, and that makes a network of the kind we call sequence-'), at(50, 112, 'aligned for short.')])]), /call sequence-aligned for short/);
});

test('a narrower paragraph is not broken into lines, and entries with a hanging indent stay whole', () => {
  const narrow = [0, 1, 2].map(i => at(100, 200 + i * 12, LINE.slice(0, 70).trim())), out = markdown([page([...lines(50, 100, 4), ...narrow, at(50, 300, `[1] ${LINE.slice(0, 88)}`), at(70, 312, 'and its second line.'), at(50, 324, '[2] Another entry.')])]);
  assert.ok(!/<br>|[a-z]\n[a-z]/.test(out), out); assert.match(out, /and its second line\.\n\n\[2\] Another/);
});

test('larger and bold lines are headings', () => {
  assert.equal(markdown([page([at(50, 80, 'A title', { size:20 }), ...lines(50, 110, 3), at(50, 160, 'A section', { size:14 }), ...lines(50, 180, 3), at(50, 230, 'A part', { bold:true }), ...lines(50, 250, 3)])]).split('\n').filter(line => line.startsWith('#')).join(), '# A title,## A section,### A part');
});

test('bold, slanted, raised and lowered text, and links', () => {
  assert.equal(markdown([page([at(50, 100, 'Water is H'), at(100, 102.5, '2', { size:7 }), at(103.5, 100, 'O and'), at(131, 100, 'bold', { bold:true }), at(153, 100, 'it', { italic:true }), at(166, 100, 'here', { href:'https://a.b/' })])]), 'Water is H<sub>2</sub>O and **bold** *it* [here](https://a.b/)\n');
});

test('columns are read one after the other, under a title that runs across both', () => {
  const out = markdown([page([at(120, 60, 'A title across the page, above both of its columns', { size:14 }), ...lines(50, 100, 8, 46, 'left ends.'), ...lines(320, 100, 8, 46, 'right ends.')])]); assert.ok(out.startsWith('# A title')); assert.ok(out.indexOf('left ends.') > 0 && out.indexOf('left ends.') < out.indexOf('right ends.')); assert.equal(out.split('\n\n').length, 3);
});

test('lists, with bullets, numbers, and dots that are drawn', () => {
  assert.equal(markdown([page([at(60, 100, '•'), at(80, 100, 'One'), at(60, 112, '•'), at(80, 112, 'Two'), at(90, 124, 'o'), at(110, 124, 'Inner'), at(60, 150, '1. First'), at(60, 162, '2. Second'), at(50, 190, 'It was in'), at(50, 202, '2024. A good year')])]), '- One\n- Two\n  - Inner\n\n1. First\n2. Second\n\nIt was in\n2024\\. A good year\n');
  assert.equal(markdown([page([at(80, 100, 'Dot one'), at(80, 112, 'Dot two')], [98, 110].map(y => ({ kind:'dot', x0:66, x1:70, y0:y - 2, y1:y + 2 })))]), '- Dot one\n- Dot two\n');
});

test('tables are found from their columns and lines', () => {
  const row = (y, ...cells) => cells.map((text, i) => at(60 + i * 120, y, text));
  assert.equal(markdown([page([...row(100, 'Name', 'Mark', 'Note'), ...row(120, 'Asha', '9', 'a long note'), at(300, 132, 'that wraps'), ...row(150, 'Ben', '7', 'ok')].map(item => item.y === 100 ? { ...item, bold:true } : item))]), '| Name | Mark | Note                   |\n| ---- | ---- | ---------------------- |\n| Asha | 9    | a long note that wraps |\n| Ben  | 7    | ok                     |\n');
  assert.equal(markdown([page([...row(100, 'Name', 'Mark'), ...row(112, 'Asha', '9'), ...row(124, 'Ben', '7')], [rule(50, 300, 88), rule(50, 300, 103), rule(50, 300, 128)])]), '| Name | Mark |\n| ---- | ---- |\n| Asha | 9    |\n| Ben  | 7    |\n');
  const tight = [[72, 'System', 'Score', 'Cost'], [90, 'One', '23.7', '5'], [101, 'Two', '24.6', '7'], [118, 'Three', '26.3', '9'], [129, 'Four', '28.4', '8']].flatMap(([y, ...cells]) => row(y, ...cells)); assert.equal(markdown([page(tight, [60, 78, 106, 134].map(y => rule(50, 400, y)))]).trim().split('\n').length, 6, 'rows of numbers are never joined');
  const first = page([...lines(50, 100, 3), ...row(720, 'a', 'b', 'c'), ...row(740, 'd', 'e', 'f')]), second = page([...row(60, 'g', 'h', 'i'), ...row(80, 'j', 'k', 'l'), ...lines(50, 110, 3)]); assert.match(markdown([first, second]), /\| a .*\n\| d .*\n\| g .*\n\| j /);
});

test('running headers and page numbers go, but text at the edge of a page stays', () => {
  const sheet = n => page([at(50, 30, `My report, chapter ${n}`), ...lines(50, 64, 56, 94, 'goes on without a stop'), at(290, 770, `${n}`)]), out = markdown([sheet(1), sheet(2), sheet(3)]); assert.doesNotMatch(out, /My report|\d/); assert.equal(out.split('goes on without a stop').length, 4); assert.equal(out.split('\n\n').length, 1, 'a sentence goes on across pages');
});

test('formulas are rebuilt, and drawings are cut out as pictures', () => {
  const shape = (x0, y0, x1, y1) => ({ kind:'shape', x0, y0, x1, y1 }), { html, crops } = PdfImport.arrange([page([...lines(50, 100, 3), at(250, 150, 'E=mc', { math:true, italic:true }), at(270, 146, '2', { math:true, size:7 }), ...lines(50, 180, 3), at(150, 300, 'label'), ...lines(50, 420, 3)], [shape(100, 250, 200, 350), shape(120, 260, 220, 300), shape(110, 300, 240, 340), shape(130, 250, 260, 360)])]);
  assert.equal(crops.length, 1); assert.match(html, /data-tex="E=mc\^\{2\}" data-display/); assert.doesNotMatch(html, /label/); assert.ok(crops[0].x0 <= 100 && crops[0].x1 >= 260 && crops[0].y0 <= 250 && crops[0].y1 >= 360);
});

test('code keeps its lines and indents', () => { assert.equal(markdown([page([...lines(50, 100, 3), at(60, 160, 'for x in y:', { mono:true }), at(80, 172, 'print(x)', { mono:true })])]).split('\n\n').at(-1), '```\nfor x in y:\n    print(x)\n```\n'); });

/* The smallest PDF with the given drawing commands on its page. */
function pdf(commands) {
  const objects = ['<</Type/Catalog/Pages 2 0 R>>', '<</Type/Pages/Kids[3 0 R]/Count 1>>', '<</Type/Page/Parent 2 0 R/MediaBox[0 0 600 800]/Contents 4 0 R/Resources<</Font<</F 5 0 R/B 6 0 R>>>>>>', `<</Length ${commands.length}>>stream\n${commands}\nendstream`, '<</Type/Font/Subtype/Type1/BaseFont/Helvetica>>', '<</Type/Font/Subtype/Type1/BaseFont/Helvetica-Bold>>']; let out = '%PDF-1.4\n'; const places = objects.map((body, i) => { const place = out.length; out += `${i + 1} 0 obj${body}endobj\n`; return place; }), start = out.length;
  return `${out}xref\n0 ${objects.length + 1}\n0000000000 65535 f \n${places.map(place => `${String(place).padStart(10, '0')} 00000 n \n`).join('')}trailer<</Size ${objects.length + 1}/Root 1 0 R>>\nstartxref\n${start}\n%%EOF`;
}
test('a real file is read through pdf.js, with its fonts and shapes', async () => {
  const task = pdfjs.getDocument({ data:new TextEncoder().encode(pdf('BT /B 20 Tf 50 700 Td (Heading) Tj ET BT /F 10 Tf 50 670 Td (Some text and ) Tj /B 10 Tf (bold.) Tj ET 50 600 100 0.5 re f 10 10 m 20 40 60 80 90 90 c S')), fontExtraProperties:true, verbosity:0 }), sheet = await PdfImport.readPage(await (await task.promise).getPage(1), pdfjs);
  assert.deepEqual(sheet.items.map(item => [item.text.trim(), item.bold, Math.round(item.y), item.size]), [['Heading', true, 100, 20], ['Some text and', false, 130, 10], ['bold.', true, 130, 10]]); assert.deepEqual(sheet.shapes.map(shape => shape.kind), ['rule', 'shape']); assert.equal(markdown([sheet]), '# Heading\n\nSome text and **bold.**\n'); await task.destroy();
});

test('files that cannot be used are turned away with a reason', async () => {
  await assert.rejects(PdfImport.read(new TextEncoder().encode('not a pdf').buffer, { pdfjs, library:'' }), /not a PDF/); await assert.rejects(PdfImport.read(new TextEncoder().encode(pdf('')).buffer, { pdfjs, library:'' }), /no text/);
});
