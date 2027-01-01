import assert from 'node:assert/strict';
import { test } from 'node:test';
import { JSDOM } from 'jsdom';
import katex from 'katex';
import 'katex/contrib/mhchem';
import '../assets/math.js';
import '../assets/tables.js';
import '../assets/import-html.js';
import '../assets/import-chemistry.js';

const { window } = new JSDOM(''), { ChemistryImport, HtmlImport } = globalThis; globalThis.katex = katex;
const CHEMICAL = '<p>H2SO4, KMnO4 and NaHCO3.</p>'; // makes the document one about chemistry
const markdown = (html, context = CHEMICAL) => { const { body } = new window.DOMParser().parseFromString(html + context, 'text/html'); ChemistryImport.convert(body); return HtmlImport.toMarkdown(body).split('\n\n').slice(0, context ? -1 : undefined).join('\n\n').trim(); };

test('formulas typed as text become editable', () => {
  for (const [html, want] of [
    ['heating CH3CH(CH3)CH2OH with Na2Cr2O7', 'heating $\\ce{CH3CH(CH3)CH2OH}$ with $\\ce{Na2Cr2O7}$'], ['CH3CH2C(CH3)=CHCH3', '$\\ce{CH3CH2C(CH3)=CHCH3}$'], ['HgSO4/H2SO4', '$\\ce{HgSO4}$/$\\ce{H2SO4}$'],
    ['H<sub>2</sub>O and CO<sub>2</sub>.', '$\\ce{H2O}$ and $\\ce{CO2}$.'], ['[Co(NH3)5(NO2)]Cl2 is', '$\\ce{[Co(NH3)5(NO2)]Cl2}$ is'], ['Ni<sup>2+</sup> and SO<sub>4</sub><sup>2–</sup>', '$\\ce{Ni^2+}$ and $\\ce{SO4^2-}$'],
    ['NaOH or HCl', '$\\ce{NaOH}$ or $\\ce{HCl}$'], ['CuSO4·5H2O', '$\\ce{CuSO4*5H2O}$'], ['HOOC-CH2CH(NH2)CH2COOH.Predict', '$\\ce{HOOC-CH2CH(NH2)CH2COOH}$.Predict'], ['<b>BaCl2 on</b> Na2SO4', '**$\\ce{BaCl2}$ on** $\\ce{Na2SO4}$'], ['with Cl2 in', 'with $\\ce{Cl2}$ in']
  ]) assert.equal(markdown(`<p>${html}</p>`), want, html);
});

test('a formula is found whole or not at all', () => {
  assert.equal(markdown('<p>2H<sub>2</sub>SO<sub>4</sub> ⇌ H<sub>3</sub>SO<span><sub>4</sub><sup>+</sup></span> + HSO<sub>4</sub><sup>−</sup></p>'), '$$\n\\ce{2H2SO4 <=> H3SO4^+ + HSO4^-}\n$$'); assert.doesNotMatch(markdown('<p>from H<sub>3</sub>SO<i>4</i></p>'), /ce\{/); assert.match(markdown('<p>see <i>1</i>H2SO4</p>'), /H2SO4$/);
  const page = new window.DOMParser().parseFromString('<p>H<sub>3</sub>SO<span class="template-chem2-su"><span>+</span><span>4</span></span></p>' + CHEMICAL, 'text/html'); HtmlImport.readFormulas(page); ChemistryImport.convert(page.body); assert.match(HtmlImport.toMarkdown(page.body), /^\$\\ce\{H3SO4\^\+\}\$/);
});

test('reactions are one formula, and stand alone when they have a line to themselves', () => {
  for (const [html, want] of [
    ['H2 + I2 ⇌ 2HI', 'H2 + I2 <=> 2HI'], ['SO2Cl2 (g) → SO2(g) + Cl2 (g)', 'SO2Cl2(g) -> SO2(g) + Cl2(g)'], ['Ni (s) + Cu<sup>2+</sup> (aq) → Ni<sup>2+</sup> (aq) + Cu (s)', 'Ni(s) + Cu^2+(aq) -> Ni^2+(aq) + Cu(s)'],
    ['5NO2<sup>–</sup> + 2MnO4<sup>–</sup> + 6H<sup>+</sup> →', '5NO2^- + 2MnO4^- + 6H^+ ->'], ['CH3CH2Cl <span data-arrow="NaOH + Ethanol"></span> A', 'CH3CH2Cl ->[NaOH{ + Ethanol}] A'], ['A <span data-arrow="H\ue1012\ue103O, H\ue102+\ue103"></span> B', 'A ->[H2O{,} H^+] B']
  ]) assert.equal(markdown(`<p>${html}</p>`), `$$\n\\ce{${want}}\n$$`, html);
  assert.equal(markdown('<p>I. H2 + I2 → 2HI happens.</p>'), 'I. $\\ce{H2 + I2 -> 2HI}$ happens.');
});

test('what only looks like a formula is left alone', () => {
  for (const text of ['B2B and P2P', 'H1N1', 'HIV', 'BUT NO', 'OH group', 'EDTA', 'Section-C', 'Fe(III)-EDTA', 'DNP', 'CBSE', 'A+B → C', 'IN 2026', 'vitamin B12', 'Option A or B', 'Co is a firm', 'page 2', '$5']) assert.equal(markdown(`<p>${text}</p>`).replace(/\\/g, ''), text.replace(/\\/g, ''), text);
  for (const text of ['An H2 heading and an H3 heading', 'the CO2 level', 'Windows NT4 with SiO2']) assert.equal(markdown(`<p>${text}</p>`, ''), text, 'one code alone says nothing');
  assert.equal(markdown('<p>See <code>H2SO4</code> and <a href="https://a.b/">CH4</a></p>'), 'See `H2SO4` and [CH4](https://a.b/)');
});

test('everything found can be drawn', () => { for (const text of ['K4[Fe(CN)6]', '(CH3)2CHCH2OH', 'Al2(SO4)3', 'CH2=CH-C≡N', 'Ca(OH)2(aq)', 'C6H5-NH2']) { const [hit] = ChemistryImport.find(text); assert.equal(hit?.end, text.length, text); assert.doesNotThrow(() => katex.renderToString(`\\ce{${hit.tex}}`, { throwOnError:true })); } });
