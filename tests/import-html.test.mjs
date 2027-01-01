import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readFile } from 'node:fs/promises';
import { JSDOM } from 'jsdom';
import { Marked } from 'marked';
import '../assets/math.js';
import '../assets/tables.js';
import '../assets/import-html.js';
import '../assets/import-docx.js';

const { window } = new JSDOM(''), { HtmlImport, MathText } = globalThis, marked = new Marked(MathText.extension);
const parse = html => new window.DOMParser().parseFromString(html, 'text/html'), markdown = html => HtmlImport.toMarkdown(parse(html).body), drawn = text => marked.parse(text, { gfm:true, breaks:true });
const Readability = new Function(`${await readFile(new URL('../node_modules/@mozilla/readability/Readability.js', import.meta.url), 'utf8')}; return Readability;`)();

test('ordinary HTML', () => {
  for (const [html, want] of [
    ['<h2>Two <b>bold</b></h2><p>A <em>b</em>\n c<br>d</p>', '## Two bold\n\nA *b* c\nd\n'], ['<ul><li>a<ul><li>b</li></ul></li><li><p>c</p></li></ul>', '- a\n  - b\n- c\n'],
    ['<ol start="3"><li>a</li><li><p>b</p><p>c</p></li></ol>', '3. a\n\n4. b\n\n   c\n'], ['<blockquote><p>a</p><p>b</p></blockquote>', '> a\n>\n> b\n'], ['<ul><li>a</li></ul><ul><li>b</li></ul>', '- a\n\n* b\n'],
    ['<pre><code class="language-js">a\n  b</code></pre>', '```js\na\n  b\n```\n'], ['<p><code>a`b</code></p>', '``a`b``\n'], ['<p>H<sub>2</sub>O<script>x</script></p>', 'H<sub>2</sub>O\n'], ['<div>one<div>two</div>three</div>', 'one\n\ntwo\n\nthree\n'],
    ['<p><a href="https://a.b/c d">x</a> <a href="javascript:alert(1)">y</a> <a href="#z">z</a></p>', '[x](<https://a.b/c d>) y z\n'], ['<p><img src="https://a.b/c.png" alt="A [b]"></p>', '![A b](https://a.b/c.png)\n'], ['<img src="x" alt=\'"\' data-width="40">', '<p><img src="x" alt="&quot;" width="40"></p>\n'],
    ['<hr data-page-break><div data-space="3cm"></div>', '\\newpage\n\n\\vspace{3cm}\n'], ['<p><strong>a</strong><strong>b</strong> <strong> c </strong></p>', '**ab** **c**\n'], ['<figure><img src="https://a.b/c.png"><figcaption>Cap</figcaption></figure>', '![](https://a.b/c.png)\n\n*Cap*\n']
  ]) assert.equal(markdown(html), want, html);
});

test('text comes back as the same text, whatever signs are in it', () => {
  for (const text of ['# not a heading', '1. not a list', '- nor this', '+ or this', '> quote', '5 * 3 * 2', '*stars* and _lines_', 'snake_case_name', 'a\\b', '\\(x\\)', '\\[1\\]', '[1]', '[a](b)', '[a]: b', 'costs $5', 'from $5 to $10', '$x$ and $y$', '~~a~~', '`a` b', '<b>x</b>', 'a < b & c', '&amp; &copy;', '\\ce{H2O}', '\\newpage', '| a | b |', '---', '===', '**', 'a*b*c', '2024. A year']) {
    const html = drawn(markdown(`<p>${text.replace(/&/g, '&amp;').replace(/</g, '&lt;')}</p>`)), page = parse(html).body; assert.equal(page.textContent.trim(), text, html); assert.equal(page.children.length, 1, html); assert.equal(page.firstElementChild.children.length, 0, html);
  }
});

test('bold is still bold next to letters', () => {
  for (const html of ['<p><b>Note:</b>text</p>', '<p>a<b>(b)</b>c</p>', '<p><b>a</b><i>b</i></p>', '<p><i>a <b>b</b></i></p>', '<p>x <b>a</b>, <i>b</i>.</p>']) { const text = parse(html).body, page = parse(drawn(markdown(html))).body; assert.equal(page.textContent.trim(), text.textContent); assert.equal(page.querySelectorAll('strong').length, text.querySelectorAll('b').length, markdown(html)); assert.equal(page.querySelectorAll('em').length, text.querySelectorAll('i').length, markdown(html)); }
});

test('tables: no heading row, alignment, lists in cells, and tables used for layout', () => {
  assert.equal(markdown('<table><tr><td>1</td><td align="right">2</td></tr><tr><td><ul><li>a</li><li>b</li></ul></td><td align="right">3</td></tr></table>'), '|              |     |\n| ------------ | --: |\n| 1            |   2 |\n| • a<br>• b |   3 |\n'.replace(/ {12}\|     \|/, '            |     |').replace('|              |', '|            |').replace('| ------------ |', '| ---------- |').replace('| 1            |', '| 1          |'));
  assert.equal(markdown('<table><tr><td><h2>A</h2><p>b</p></td></tr></table>'), '## A\n\nb\n'); assert.equal(markdown('<table><caption>Cap</caption><tr><th>A</th></tr><tr><td>1</td></tr></table>'), '*Cap*\n\n| A   |\n| --- |\n| 1   |\n');
});

test('formulas are found however the page draws them', () => {
  const read = html => { const page = parse(html); HtmlImport.readFormulas(page); return HtmlImport.toMarkdown(page.body); };
  assert.equal(read('<p>a <span class="katex"><math><semantics><mi>x</mi><annotation encoding="application/x-tex">x^2</annotation></semantics></math><span aria-hidden="true">x2</span></span></p>'), 'a $x^2$\n');
  assert.equal(read('<p>b <script type="math/tex">y_1</script></p><script type="math/tex; mode=display">\\frac ab</script>'), 'b $y_1$\n\n$$\n\\frac ab\n$$\n');
  assert.equal(read('<span class="mwe-math-element"><span><math alttext="{\\displaystyle E=mc^{2}}"></math></span><img src="x.svg"></span>'), '$E=mc^{2}$\n');
  assert.equal(read('<script src="/mathjax.js"></script><p>So $a_1 * b_1$ and \\(c\\), then $$d$$ ends.</p><pre>$x$ $y$</pre>'), 'So $a_1 * b_1$ and $c$, then\n\n$$\nd\n$$\n\nends.\n\n```\n$x$ $y$\n```\n');
  assert.equal(read('<p><math class="mwe-math-element" data-mw=\'{"name":"math","body":{"extsrc":"\\\\frac{d\\\\mathbf{p}}{dt}"}}\'><mi>x</mi></math></p>'), '$\\frac{d\\mathbf{p}}{dt}$\n');
  for (const [mathml, tex] of [['<mi>x</mi><mo>=</mo><mfrac><mrow><mo>−</mo><mi>b</mi><mo>±</mo><msqrt><msup><mi>b</mi><mn>2</mn></msup></msqrt></mrow><mrow><mn>2</mn><mi>a</mi></mrow></mfrac>', 'x=\\frac{-b\\pm \\sqrt{b^{2}}}{2a}'], ['<munderover><mo>∑</mo><mi>i</mi><mi>n</mi></munderover><msub><mi>x</mi><mi>i</mi></msub>', '\\sum_{i}^{n}x_{i}'], ['<mi>sin</mi><mi>θ</mi>', '\\sin \\theta'], ['<mrow><mo>(</mo><mtable><mtr><mtd><mn>1</mn></mtd><mtd><mn>0</mn></mtd></mtr></mtable><mo>)</mo></mrow>', '\\begin{pmatrix} 1 & 0 \\end{pmatrix}'], ['<mover><mi>v</mi><mo>→</mo></mover>', '\\vec{v}'], ['<mi>π</mi><mi>r</mi>', '\\pi r']]) assert.equal(read(`<math>${mathml}</math>`), `$${tex}$\n`);
  assert.equal(read('<p>It costs $5 or $6.</p>'), 'It costs \\$5 or \\$6.\n');
});

test('a web page gives its article, with whole addresses', () => {
  const text = 'This is a long enough paragraph, with commas, that reads like the body of an article. '.repeat(4), html = `<html><head><title>My piece | Site</title></head><body><nav><a href="/">Home</a></nav><article><h1>My piece</h1><p>${text}<a href="../more">more</a> <a href="#x">there</a></p><pre class="highlight"><code class="language-python">x = 1</code></pre><p><img data-src="/a.png" alt="A"> ${text}</p></article><footer>Cookies</footer></body></html>`;
  const { title, article } = HtmlImport.readPage(parse(html), 'https://example.com/blog/post/', Readability), out = HtmlImport.toMarkdown(article);
  assert.match(out, / there\n/); assert.equal(title, 'My piece'); assert.match(out, /\[more\]\(https:\/\/example\.com\/blog\/more\)/); assert.match(out, /!\[A\]\(https:\/\/example\.com\/a\.png\)/); assert.match(out, /```python\nx = 1\n```/); assert.doesNotMatch(out, /Home|Cookies/);
});
