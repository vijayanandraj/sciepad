import assert from 'node:assert/strict';
import { test } from 'node:test';
import { JSDOM } from 'jsdom';
import katex from 'katex';
import 'katex/contrib/mhchem';
import '../assets/math.js';
import '../assets/tables.js';
import '../assets/import-html.js';
import '../assets/import-docx.js';
import '../assets/import-chemistry.js';
import '../assets/pdf-grid.js';
import '../assets/pdf-formula.js';
import '../assets/import-pdf.js';

globalThis.katex = katex; const { window } = new JSDOM(''), { PdfFormula, PdfGrid, PdfImport, ChemistryImport, HtmlImport } = globalThis;
const at = (text, x0, x1, y, size = 12, more = {}) => ({ text, x0, x1, y, size, math:true, ...more }), rule = (x0, x1, y) => ({ kind:'rule', x0, x1, y0:y, y1:y + .8 });
/* The signs and lines of two equations, as Word puts them in a PDF. */
const QUADRATIC = [at('𝑥 = ', 244.7, 267.1, 425.3), at('−𝑏 ± √𝑏', 267.1, 311.4, 416.2), at('2', 311.8, 316.8, 412.6, 8.5), at('− 4𝑎𝑐', 319.9, 350.4, 416.2), at('2𝑎', 302, 315.3, 433.4)], ROOT = rule(305, 350.8, 405.2), BAR = rule(267, 350.7, 421.5);
const SUM = [at('∑', 256.3, 272.2, 467.6), at('𝑖', 274.3, 278.1, 467.6), at('𝑛', 261.4, 266.9, 449.7, 8.5), at('𝑖=1', 257, 271.5, 482.9, 8.5), at('= ', 281.7, 294.1, 467.6), at('𝑛(𝑛 + 1)', 294.1, 339.1, 458.5), at('2', 313.3, 319.9, 475.6)], HALF = rule(294, 339.2, 463.7);

test('fractions, roots, powers and limits are rebuilt from where they stand', () => {
  assert.equal(PdfFormula.rebuild(QUADRATIC, [ROOT, BAR]), 'x = \\frac{-b \\pm \\sqrt{b^{2}- 4ac}}{2a}'); assert.equal(PdfFormula.rebuild(SUM, [HALF]), '\\sum_{i=1}^{n} i= \\frac{n(n + 1)}{2}');
  assert.deepEqual(PdfFormula.rebuildAll([...QUADRATIC, ...SUM], [ROOT, BAR, HALF]).length, 2, 'formulas under each other stay two');
  assert.equal(PdfFormula.rebuild([at('E=mc', 0, 24, 100, 12, { italic:true }), at('2', 24, 28, 95, 8), at('(3)', 200, 214, 100)]), 'E=mc^{2} \\tag{3}'); assert.equal(PdfFormula.rebuild([at('Λ', 0, 8, 100), at('𝑜', 8, 12, 95, 8), at('𝑚', 8, 14, 103, 8)]), '\\Lambda_{m}^{o}');
});

test('letters that have a sign of their own are neither lost nor left as they are', () => {
  assert.equal(PdfFormula.rebuild([at('ℓ', 0, 6, 100), at('= 2𝜋ℎ', 8, 40, 100)]), '\\ell = 2\\pi h'); assert.equal(globalThis.DocxImport.symbols('ℎ𝑥ℝ'), 'hx\\mathbb{R}');
});

test('nothing is claimed when a part is missing or cannot be explained', () => {
  const quiet = (items, shapes) => PdfFormula.rebuild(items, shapes);
  assert.equal(quiet(QUADRATIC, [BAR]), null, 'a root without its line'); assert.equal(quiet(SUM, []), null, 'a fraction without its bar'); assert.equal(quiet([at('T = 2π', 0, 40, 100), at('g', 60, 66, 100)]), null, 'a gap'); assert.equal(quiet([at('f(x', 0, 20, 100)]), null, 'half a bracket');
  assert.equal(quiet([at('a\ue0f3', 0, 12, 100)]), null, 'a sign without a meaning'); assert.equal(quiet([at('q=', 0, 12, 100), at('=1', 12, 20, 103, 8)]), null, 'a limit without its sum'); assert.equal(quiet([at('ab', 0, 12, 100)], [{ kind:'shape', x0:40, y0:90, x1:60, y1:100 }]), null, 'an unknown shape');
});

test('marks are counted however they are written', () => { for (const [text, total] of [['1', 1], ['2x1', 2], ['1+1+2', 4], ['2x1.5', 3], ['3 × 1', 3], ['[5 marks]', 5], ['(2)', 2], ['Marks', 0], ['2024', 0]]) assert.equal(PdfGrid.worth(text), total, text); });

/* A paper with the numbers of its questions, the questions, and their marks between lines. */
function paper() {
  const word = (x, y, text, more = {}) => at(text, x, x + text.length * 5, y, 10, { math:false, ...more }), ys = [90, 110, 170, 230, 260], xs = [50, 80, 450, 500], line = (x0, x1, y0, y1) => ({ kind:'rule', x0, x1, y0, y1 });
  return { width:600, height:800, items:[word(200, 104, 'Section-A', { bold:true }), word(60, 124, '1'), word(90, 124, 'Which of these is made by heating CH'), at('3', 265, 269, 124.5, 7, { math:false }), word(269, 124, 'CH'), at('2', 279, 283, 124.5, 7, { math:false }), word(283, 124, 'OH?'), word(470, 124, '1'), word(100, 140, 'A. water'), word(100, 152, 'B. ethene'), word(60, 184, '2'), word(90, 184, 'Write the equation:'), word(465, 184, '2x1'), word(100, 200, 'H'), at('2', 105, 109, 200.5, 7, { math:false }), word(112, 200, '+ I'), at('2', 127, 131, 200.5, 7, { math:false }), word(134, 200, '⇌ 2HI'), word(60, 244, '3'), word(90, 244, 'Explain why NaOH and KMnO'), at('4', 215, 219, 244.5, 7, { math:false }), word(222, 244, 'react.'), word(465, 244, '1+1')],
    shapes:[...ys.map(y => line(50, 500, y, y + .5)), line(50, 50.5, 90, 260), line(500, 500.5, 90, 260), ...[80, 450].map(x => line(x, x + .5, 110, 260))] };
}
test('an exam paper laid out as a table becomes numbered questions with marks and editable formulas', () => {
  const { body } = new window.DOMParser().parseFromString(PdfImport.arrange([paper()]).html, 'text/html'); ChemistryImport.convert(body);
  assert.equal(HtmlImport.toMarkdown(body).replace(/^#+ (?=Section)/m, '# '), '# Section-A\n\n1. Which of these is made by heating $\\ce{CH3CH2OH}$? [1 mark]\n\n   A. water\n   B. ethene\n\n2. Write the equation: [2 marks]\n\n   $$\n   \\ce{H2 + I2 <=> 2HI}\n   $$\n\n3. Explain why $\\ce{NaOH}$ and $\\ce{KMnO4}$ react. [2 marks]\n');
});

test('a table with lines keeps its cells, also where text wraps or cells are joined', () => {
  const word = (x, y, text, more = {}) => at(text, x, x + text.length * 5, y, 10, { math:false, ...more }), line = (x0, x1, y0, y1) => ({ kind:'rule', x0, x1, y0, y1 });
  const page = { width:600, height:800, items:[word(60, 114, 'Name', { bold:true }), word(160, 114, 'Note', { bold:true }), word(60, 134, 'Asha'), word(160, 134, 'a note that'), word(160, 146, 'goes on'), word(60, 166, 'All of them')], shapes:[...[100, 120, 152, 172].map(y => line(50, 250, y, y + .5)), line(50, 50.5, 100, 172), line(250, 250.5, 100, 172), line(150, 150.5, 100, 152)] };
  assert.equal(HtmlImport.toMarkdown(new window.DOMParser().parseFromString(PdfImport.arrange([page]).html, 'text/html').body), '| Name        | Note                |\n| ----------- | ------------------- |\n| Asha        | a note that goes on |\n| All of them |                     |\n');
});

test('an arrow that is drawn joins what stands beside it, with what stands over it', () => {
  const word = (x, y, text, size = 10) => at(text, x, x + text.length * size / 2, y, size, { math:false }), page = { width:600, height:800, items:[word(50, 100, 'CH3CH2Cl'), word(100, 94, 'NaOH', 7), word(150, 100, 'CH3CH2OH')], shapes:[{ kind:'shape', x0:95, x1:145, y0:95, y1:99 }] };
  const { body } = new window.DOMParser().parseFromString(PdfImport.arrange([page]).html, 'text/html'); ChemistryImport.convert(body); assert.equal(HtmlImport.toMarkdown(body), '$$\n\\ce{CH3CH2Cl ->[NaOH] CH3CH2OH}\n$$\n');
});
