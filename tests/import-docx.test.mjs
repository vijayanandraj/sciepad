import assert from 'node:assert/strict';
import { test } from 'node:test';
import { JSDOM } from 'jsdom';
import * as docx from 'docx';
import katex from 'katex';
import { Marked } from 'marked';
import '../assets/math.js';
import '../assets/tables.js';
import '../assets/import-html.js';
import '../assets/import-docx.js';
import '../assets/docx-export.js';

const { window } = new JSDOM(''), { DocxImport, HtmlImport, DocxExport, MathText } = globalThis;
Object.assign(globalThis, { docx, Node:window.Node, document:window.document });
const body = html => new window.DOMParser().parseFromString(html, 'text/html').body;
const W = 'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:m="http://schemas.openxmlformats.org/officeDocument/2006/math" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"';

/* A ZIP with nothing compressed is enough to hold a small document. */
function zip(files) {
  const parts = [], index = []; let at = 0; const head = (sign, size) => { const view = Buffer.alloc(size); view.writeUInt32LE(sign, 0); return view; };
  for (const [name, text] of Object.entries(files)) {
    const title = Buffer.from(name), data = Buffer.from(text), local = head(0x04034b50, 30), entry = head(0x02014b50, 46); local.writeUInt32LE(data.length, 18); local.writeUInt32LE(data.length, 22); local.writeUInt16LE(title.length, 26);
    entry.writeUInt32LE(data.length, 20); entry.writeUInt32LE(data.length, 24); entry.writeUInt16LE(title.length, 28); entry.writeUInt32LE(at, 42); parts.push(local, title, data); index.push(entry, title); at += 30 + title.length + data.length;
  }
  const list = Buffer.concat(index), end = head(0x06054b50, 22); end.writeUInt16LE(index.length / 2, 10); end.writeUInt32LE(list.length, 12); end.writeUInt32LE(at, 16); const all = Buffer.concat([...parts, list, end]); return all.buffer.slice(all.byteOffset, all.byteOffset + all.length);
}
const document = (content, files = {}) => zip({ 'word/document.xml':`<w:document ${W}><w:body>${content}</w:body></w:document>`, ...files });
const readAll = async buffer => { const result = await DocxImport.read(buffer, { DOMParser:window.DOMParser }); return { ...result, markdown:HtmlImport.toMarkdown(body(result.html)) }; };
const markdown = async (content, files) => (await readAll(document(content, files))).markdown;
const p = (text, props = '') => `<w:p>${props && `<w:pPr>${props}</w:pPr>`}<w:r><w:t xml:space="preserve">${text}</w:t></w:r></w:p>`;
const equation = xml => DocxImport.toLatex(new window.DOMParser().parseFromString(`<m:oMath ${W}>${xml}</m:oMath>`, 'application/xml').documentElement);
const r = (text, props = '') => `<m:r>${props && `<m:rPr>${props}</m:rPr>`}<m:t xml:space="preserve">${text}</m:t></m:r>`;

const STYLES = { 'word/_rels/document.xml.rels':`<Relationships><Relationship Id="s" Type="x/styles" Target="styles.xml"/><Relationship Id="n" Type="x/numbering" Target="numbering.xml"/><Relationship Id="f" Type="x/footnotes" Target="footnotes.xml"/><Relationship Id="web" Type="x/hyperlink" Target="https://example.com/a" TargetMode="External"/></Relationships>`,
  'word/styles.xml':`<w:styles ${W}><w:style w:type="paragraph" w:styleId="T"><w:name w:val="Title"/></w:style><w:style w:type="paragraph" w:styleId="H1"><w:name w:val="heading 1"/><w:rPr><w:b/></w:rPr></w:style><w:style w:type="paragraph" w:styleId="Mine"><w:basedOn w:val="H1"/><w:name w:val="Chapter"/></w:style><w:style w:type="paragraph" w:styleId="Q"><w:name w:val="Quote"/><w:rPr><w:i/></w:rPr></w:style></w:styles>`,
  'word/numbering.xml':`<w:numbering ${W}><w:abstractNum w:abstractNumId="1"><w:lvl w:ilvl="0"><w:start w:val="1"/><w:numFmt w:val="decimal"/><w:lvlText w:val="%1."/><w:pPr><w:ind w:left="720"/></w:pPr></w:lvl><w:lvl w:ilvl="1"><w:start w:val="1"/><w:numFmt w:val="lowerLetter"/><w:lvlText w:val="%1)"/><w:pPr><w:ind w:left="1440"/></w:pPr></w:lvl></w:abstractNum><w:abstractNum w:abstractNumId="2"><w:lvl w:ilvl="0"><w:numFmt w:val="bullet"/><w:lvlText w:val="•"/><w:pPr><w:ind w:left="720"/></w:pPr></w:lvl></w:abstractNum><w:abstractNum w:abstractNumId="3"><w:lvl w:ilvl="0"><w:start w:val="1"/><w:numFmt w:val="decimal"/><w:lvlText w:val="%1"/></w:lvl><w:lvl w:ilvl="1"><w:start w:val="1"/><w:numFmt w:val="decimal"/><w:lvlText w:val="%1.%2"/></w:lvl></w:abstractNum><w:num w:numId="1"><w:abstractNumId w:val="1"/></w:num><w:num w:numId="2"><w:abstractNumId w:val="2"/></w:num><w:num w:numId="3"><w:abstractNumId w:val="3"/></w:num></w:numbering>`,
  'word/footnotes.xml':`<w:footnotes ${W}><w:footnote w:id="5">${p('See the appendix.')}</w:footnote></w:footnotes>` };
const item = (text, id, level = 0) => p(text, `<w:numPr><w:ilvl w:val="${level}"/><w:numId w:val="${id}"/></w:numPr>`), styled = (text, id, more = '') => p(text, `<w:pStyle w:val="${id}"/>${more}`);

test('headings keep their level, with the title above them', async () => {
  assert.equal(await markdown(styled('My report', 'T') + styled('Introduction', 'H1') + p('Text.') + styled('Made from a heading', 'Mine'), STYLES), '# My report\n\n## Introduction\n\nText.\n\n## Made from a heading\n');
  const number = level => `<w:numPr><w:ilvl w:val="${level}"/><w:numId w:val="3"/></w:numPr>`;
  assert.equal(await markdown(styled('One', 'H1', number(0)) + styled('Inner', 'H1', number(1)) + styled('Two', 'H1', number(0)) + styled('Inner', 'H1', number(1)), STYLES), '# 1 One\n\n# 1.1 Inner\n\n# 2 Two\n\n# 2.1 Inner\n');
});

test('headings made by hand are found when there are no styles', async () => {
  const sized = (text, size, bold) => `<w:p><w:r><w:rPr>${bold ? '<w:b/>' : ''}<w:sz w:val="${size}"/></w:rPr><w:t>${text}</w:t></w:r></w:p>`, long = 'This sentence is part of the ordinary text of the document, and is long.';
  assert.equal(await markdown(sized('Big', 36) + sized(long, 22) + sized('Smaller', 28, true) + sized(long, 22)), `# Big\n\n${long}\n\n## Smaller\n\n${long}\n`);
});

test('formatting that Word splits into pieces is joined, and links and notes are kept', async () => {
  const run = (text, props = '') => `<w:r><w:rPr>${props}</w:rPr><w:t xml:space="preserve">${text}</w:t></w:r>`;
  assert.equal(await markdown(`<w:p>${run('A ')}${run('bo', '<w:b/>')}${run('ld ', '<w:b/>')}${run('word, x')}${run('2', '<w:vertAlign w:val="superscript"/>')}${run(' and ')}${run('not', '<w:b w:val="0"/>')}<w:hyperlink r:id="web">${run('a link', '<w:u w:val="single"/>')}</w:hyperlink>${run('.')}<w:r><w:footnoteReference w:id="5"/></w:r></w:p>`, STYLES), 'A **bold** word, x<sup>2</sup> and not[a link](https://example.com/a).<sup>1</sup>\n\n---\n\n1. See the appendix.\n');
});

test('tracked changes are accepted and fields show their result', async () => {
  const field = type => `<w:r><w:fldChar w:fldCharType="${type}"/></w:r>`, buffer = document(`<w:p><w:r><w:t>Page </w:t></w:r>${field('begin')}<w:r><w:instrText> PAGE </w:instrText></w:r>${field('separate')}<w:r><w:t>7</w:t></w:r>${field('end')}<w:ins><w:r><w:t> new</w:t></w:r></w:ins><w:del><w:r><w:delText> old</w:delText></w:r></w:del></w:p>`), result = await readAll(buffer);
  assert.equal(result.markdown, 'Page 7 new\n'); assert.deepEqual(result.warnings, ['Tracked changes were accepted.']);
});

test('lists nest, and go on counting after something else', async () => {
  assert.equal(await markdown(item('One', 1) + item('first', 1, 1) + item('second', 1, 1) + item('Two', 1) + p('Between.') + item('Three', 1) + item('dot', 2), STYLES), '1. One\n   1. first\n   2. second\n2. Two\n\nBetween.\n\n3. Three\n\n- dot\n');
});

test('tables keep merged cells in place, and boxes are only their text', async () => {
  const cell = (text, props = '') => `<w:tc><w:tcPr>${props}</w:tcPr><w:p><w:r><w:rPr>${text.startsWith('!') ? '<w:b/>' : ''}</w:rPr><w:t>${text.replace('!', '')}</w:t></w:r></w:p></w:tc>`, row = (...cells) => `<w:tr>${cells.join('')}</w:tr>`;
  assert.equal(await markdown(`<w:tbl>${row(cell('!Name'), cell('!Mark'), cell('!Note'))}${row(cell('Asha', '<w:vMerge w:val="restart"/>'), cell('a | b', '<w:gridSpan w:val="2"/>'))}${row(cell('', '<w:vMerge/>'), cell('9'), cell('ok'))}</w:tbl>`), '| Name | Mark   | Note |\n| ---- | ------ | ---- |\n| Asha | a \\| b |      |\n|      | 9      | ok   |\n');
  assert.equal(await markdown(`<w:tbl>${row(cell('Only a box'))}</w:tbl>`), 'Only a box\n');
});

test('page breaks, rules, quotes and code', async () => {
  const mono = text => `<w:p><w:r><w:rPr><w:rFonts w:ascii="Consolas"/></w:rPr><w:t xml:space="preserve">${text}</w:t></w:r></w:p>`;
  assert.equal(await markdown(p('A') + '<w:p><w:r><w:br w:type="page"/></w:r></w:p>' + p('B') + '<w:p><w:pPr><w:pBdr><w:bottom w:val="single"/></w:pBdr></w:pPr></w:p>' + styled('Said', 'Q') + mono('if (a) {') + mono('  b();') + mono('}'), STYLES), 'A\n\n\\newpage\n\nB\n\n---\n\n> *Said*\n\n```\nif (a) {\n  b();\n}\n```\n');
});

test('Word equations become LaTeX', () => {
  const f = (top, bottom, props = '') => `<m:f>${props}<m:num>${top}</m:num><m:den>${bottom}</m:den></m:f>`, pair = (name, ...parts) => `<m:${name}>${parts.map(([tag, xml]) => `<m:${tag}>${xml}</m:${tag}>`).join('')}</m:${name}>`;
  const cases = [
    [f(r('a'), r('b+1')), '\\frac{a}{b+1}'], [pair('sSup', ['e', r('x')], ['sup', r('2')]) + r('≤α'), 'x^{2}\\le \\alpha'],
    [`<m:nary><m:naryPr><m:chr m:val="∑"/><m:limLoc m:val="undOvr"/></m:naryPr><m:sub>${r('i=1')}</m:sub><m:sup>${r('n')}</m:sup><m:e>${r('i')}</m:e></m:nary>`, '\\sum_{i=1}^{n} i'],
    [`<m:rad><m:radPr><m:degHide m:val="1"/></m:radPr><m:deg/><m:e>${r('x')}</m:e></m:rad>`, '\\sqrt{x}'], [`<m:func><m:fName>${r('sin', '<m:sty m:val="p"/>')}</m:fName><m:e>${r('θ')}</m:e></m:func>`, '\\sin \\theta'],
    [`<m:d><m:dPr><m:begChr m:val="["/><m:endChr m:val="]"/></m:dPr><m:e><m:m><m:mr><m:e>${r('1')}</m:e><m:e>${r('0')}</m:e></m:mr><m:mr><m:e>${r('0')}</m:e><m:e>${r('1')}</m:e></m:mr></m:m></m:e></m:d>`, '\\begin{bmatrix} 1 & 0 \\\\ 0 & 1 \\end{bmatrix}'],
    [`<m:d><m:dPr><m:begChr m:val="{"/><m:endChr m:val=""/></m:dPr><m:e><m:eqArr><m:e>${r('x')}</m:e><m:e>${r('y')}</m:e></m:eqArr></m:e></m:d>`, '\\begin{cases} x \\\\ y \\end{cases}'],
    [`<m:d><m:e>${f(r('n'), r('k'), '<m:fPr><m:type m:val="noBar"/></m:fPr>')}</m:e></m:d>`, '\\binom{n}{k}'], [`<m:eqArr><m:e>${r('E=m')}${r('#(1)')}</m:e></m:eqArr>`, 'E=m \\tag{1}'],
    [r('𝑥') + r('if x', '<m:nor/>'), 'x\\text{if x}'], [`<m:acc><m:accPr><m:chr m:val="⃗"/></m:accPr><m:e>${r('v')}</m:e></m:acc>`, '\\vec{v}'], [r('R', '<m:scr m:val="double-struck"/>'), '\\mathbb{R}']
  ];
  for (const [xml, tex] of cases) { assert.equal(equation(xml), tex); assert.doesNotThrow(() => katex.renderToString(tex, { displayMode:true }), tex); }
});

test('equations SciePad wrote to Word come back meaning the same', () => {
  const draw = tex => katex.renderToString(tex, { displayMode:true, throwOnError:true }), element = tex => { const el = window.document.createElement('div'); el.innerHTML = draw(tex); return el; };
  for (const tex of ['x = \\frac{-b \\pm \\sqrt{b^2 - 4ac}}{2a}', '\\int_0^\\infty e^{-x^2} \\, dx = \\frac{\\sqrt{\\pi}}{2}', '\\sum_{k=1}^{n} k = \\frac{n(n+1)}{2}', '\\lim_{x \\to 0} \\frac{\\sin x}{x} = 1', '\\begin{pmatrix} a & b \\\\ c & d \\end{pmatrix}', '\\vec{F} = m\\vec{a}', 'f(x) = \\begin{cases} 1 & x > 0 \\\\ 0 & x \\le 0 \\end{cases}', '\\left( \\frac{a}{b} \\right)^2', '\\hat{H}\\psi = E\\psi', 'A \\cup B \\subseteq C', '\\overline{AB} \\perp \\overline{CD}', '\\binom{n}{k}', '\\sqrt[3]{8}']) {
    const once = equation(DocxExport.toOmml(element(tex), false).replace(/^<m:oMath>|<\/m:oMath>$/g, '')), again = equation(DocxExport.toOmml(element(once), false).replace(/^<m:oMath>|<\/m:oMath>$/g, ''));
    assert.equal(again, once, `${tex} became ${once}, then ${again}`); assert.ok(once.length < tex.length * 2, once);
    const plain = html => html.textContent.replace(/[\s\u200b\u2061]/g, ''), first = element(tex).querySelector('.katex-html'), second = element(once).querySelector('.katex-html'); assert.equal(plain(second), plain(first), once);
  }
});

test('a document survives going to Word and back', async () => {
  const source = '# Paper\n\nSome **bold**, *slanted* and `code` text with $x^{2}$ in it, and [a link](https://example.com/).\n\n## Questions\n\n1. First $a+b$ [3 marks]\n   1. a part\n   2. another\n\n2. Second\n\n   $$\n   \\frac{a}{b}\n   $$\n\n3. Third\n\n- one\n- two\n  - inner\n\n| Name | Mark |\n| ---- | ---: |\n| Asha |    9 |\n| Ben  |    7 |\n\n\\vspace{3cm}\n\n> Quoted\n\n```\nlet a = 1;\n  b();\n```\n\n\\newpage\n\n---\n\nEnd.\n';
  const page = window.document.createElement('div'); page.innerHTML = new Marked(MathText.extension).parse(source, { gfm:true, breaks:true }); for (const el of page.querySelectorAll('.math')) { const tex = el.textContent; el.innerHTML = katex.renderToString(tex, { displayMode:el.classList.contains('math-display') }); el.dataset.tex = tex; }
  const file = await docx.Packer.toBuffer(await DocxExport.build(page, {})), back = await readAll(file.buffer.slice(file.byteOffset, file.byteOffset + file.length)); assert.deepEqual(back.warnings, []);
  assert.equal(back.markdown, source.replace('> Quoted', 'Quoted'));
});

test('files that are not Word documents are turned away with a reason', async () => {
  await assert.rejects(readAll(new TextEncoder().encode('just some text, nothing more').buffer), /not a Word document/); await assert.rejects(readAll(new Uint8Array([0xd0, 0xcf, 0x11, 0xe0, 0, 0, 0, 0]).buffer), /old Word format/); await assert.rejects(readAll(zip({ 'a.txt':'x' })), /not a Word document/);
});
