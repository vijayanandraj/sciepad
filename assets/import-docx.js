/* Reads a Word document into plain HTML for import-html.js. Nothing leaves the device: a .docx file is a ZIP of XML files,
   and the browser can read both. Word equations become LaTeX, the opposite of what docx-export.js does. */
(function (root) {
  'use strict';
  const escapeHtml = text => String(text).replace(/[&<>"]/g, c => ({ '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;' })[c]);
  class ImportError extends Error {}

  /* ---------- ZIP ---------- */
  const LARGEST = 400 * 1024 * 1024;
  async function unzip(buffer) {
    const view = new DataView(buffer), bytes = new Uint8Array(buffer), broken = () => new ImportError('This is not a Word document, or the file is damaged.'); let end = buffer.byteLength - 22;
    while (end >= 0 && view.getUint32(end, true) !== 0x06054b50) end--; if (end < 0) throw broken(); const files = new Map(); let at = view.getUint32(end + 16, true), total = 0;
    for (let i = view.getUint16(end + 10, true); i; i--) {
      if (at + 46 > buffer.byteLength || view.getUint32(at, true) !== 0x02014b50) throw broken(); const length = view.getUint16(at + 28, true), name = new TextDecoder().decode(bytes.subarray(at + 46, at + 46 + length));
      files.set(name.replace(/^\//, '').toLowerCase(), { method:view.getUint16(at + 10, true), packed:view.getUint32(at + 20, true), size:view.getUint32(at + 24, true), start:view.getUint32(at + 42, true) }); total += view.getUint32(at + 24, true); at += 46 + length + view.getUint16(at + 30, true) + view.getUint16(at + 32, true);
    }
    if (total > LARGEST) throw new ImportError('This document is too large to import.');
    return { has:name => files.has(name.toLowerCase()), async read(name) {
      const file = files.get(name.toLowerCase()); if (!file) return null; const start = file.start + 30 + view.getUint16(file.start + 26, true) + view.getUint16(file.start + 28, true), packed = bytes.subarray(start, start + file.packed);
      if (!file.method) return packed.slice(); if (file.method !== 8) throw broken(); const reader = new Blob([packed]).stream().pipeThrough(new DecompressionStream('deflate-raw')).getReader(), parts = []; let size = 0;
      for (;;) { const { done, value } = await reader.read(); if (done) break; size += value.length; if (size > LARGEST) { reader.cancel(); throw new ImportError('This document is too large to import.'); } parts.push(value); }
      return new Uint8Array(await new Blob(parts).arrayBuffer());
    } };
  }

  /* ---------- XML ---------- */
  const kids = (node, name) => node ? [...node.children].filter(child => !name || child.localName === name) : [], kid = (node, ...path) => path.reduce((at, name) => at && [...at.children].find(child => child.localName === name), node) || null;
  // Attribute prefixes differ between programs, so attributes are found by their own name.
  const attr = (node, name) => { if (!node) return null; for (const item of node.attributes) if (item.localName === name) return item.value; return null; };
  const val = (node, ...path) => attr(kid(node, ...path), 'val'), isOn = (node, name) => { const found = kid(node, name); return found ? !/^(0|false|off|none)$/.test(attr(found, 'val') ?? '1') : undefined; };
  const all = (node, name) => [...node.getElementsByTagName('*')].filter(el => el.localName === name);

  /* ---------- Equations ---------- */
  const SYMBOLS = {
    α:'alpha', β:'beta', γ:'gamma', δ:'delta', ε:'varepsilon', ϵ:'epsilon', ζ:'zeta', η:'eta', θ:'theta', ϑ:'vartheta', ι:'iota', κ:'kappa', λ:'lambda', μ:'mu', µ:'mu', ν:'nu', ξ:'xi', π:'pi', ϖ:'varpi', ρ:'rho', ϱ:'varrho', σ:'sigma', ς:'varsigma', τ:'tau', υ:'upsilon', φ:'varphi', ϕ:'phi', χ:'chi', ψ:'psi', ω:'omega',
    Γ:'Gamma', Δ:'Delta', '∆':'Delta', Θ:'Theta', Λ:'Lambda', Ξ:'Xi', Π:'Pi', Σ:'Sigma', Υ:'Upsilon', Φ:'Phi', Ψ:'Psi', Ω:'Omega',
    '×':'times', '÷':'div', '±':'pm', '∓':'mp', '·':'cdot', '⋅':'cdot', '∙':'bullet', '∗':'ast', '⋆':'star', '∘':'circ', '⊕':'oplus', '⊗':'otimes', '⊖':'ominus', '†':'dagger', '‡':'ddagger',
    '≤':'le', '≥':'ge', '≠':'ne', '≈':'approx', '≡':'equiv', '∼':'sim', '≃':'simeq', '≅':'cong', '∝':'propto', '≪':'ll', '≫':'gg', '≺':'prec', '≻':'succ', '∣':'mid', '∤':'nmid', '∥':'parallel', '⊥':'perp', '⊢':'vdash', '⊨':'models',
    '∈':'in', '∉':'notin', '∋':'ni', '⊂':'subset', '⊃':'supset', '⊆':'subseteq', '⊇':'supseteq', '∪':'cup', '∩':'cap', '∖':'setminus', '∅':'emptyset', '∀':'forall', '∃':'exists', '∄':'nexists', '¬':'neg', '∧':'land', '∨':'lor', '∴':'therefore', '∵':'because',
    '→':'to', '←':'leftarrow', '↔':'leftrightarrow', '⇒':'Rightarrow', '⇐':'Leftarrow', '⇔':'Leftrightarrow', '↦':'mapsto', '↑':'uparrow', '↓':'downarrow', '⟶':'longrightarrow', '⟵':'longleftarrow', '⟷':'longleftrightarrow', '⟹':'Longrightarrow', '⟺':'Longleftrightarrow', '⇌':'rightleftharpoons', '⇋':'leftrightharpoons', '⇄':'rightleftarrows',
    '∞':'infty', '∂':'partial', '∇':'nabla', '′':'prime', '…':'dots', '⋯':'cdots', '⋮':'vdots', '⋱':'ddots', '∠':'angle', '△':'triangle', '□':'square', ℏ:'hbar', ℓ:'ell', ℜ:'Re', ℑ:'Im', ℵ:'aleph', ℘:'wp', ℝ:'mathbb{R}', ℕ:'mathbb{N}', ℤ:'mathbb{Z}', ℚ:'mathbb{Q}', ℂ:'mathbb{C}',
    '⟨':'langle', '⟩':'rangle', '〈':'langle', '〉':'rangle', '⌊':'lfloor', '⌋':'rfloor', '⌈':'lceil', '⌉':'rceil', '‖':'Vert', '{':'{', '}':'}', '%':'%', '#':'#', '&':'&', $:'$', _:'_', '\\':'backslash', '\u2009':',', '\u2005':':', '\u2004':';', '\u2003':'quad', '\u00a0':' ', '\u2002':'enspace',
    '∑':'sum', '∏':'prod', '∐':'coprod', '∫':'int', '∬':'iint', '∭':'iiint', '∮':'oint', '∯':'oiint', '⋃':'bigcup', '⋂':'bigcap', '⋁':'bigvee', '⋀':'bigwedge', '⨁':'bigoplus', '⨂':'bigotimes', '⨀':'bigodot', '⨆':'bigsqcup'
  };
  const LITERAL = { '−':'-', '–':'-', '°':'^\\circ', '″':"''", '‴':"'''", '≔':':=', '⁡':'', '\u200b':'', '\u2061':'', '\u2062':'', '\u2063':'', '\u2064':'', '^':'\\hat{}', '~':'\\sim ', '\t':' ' };
  const FUNCTIONS = new Set('sin cos tan cot sec csc sinh cosh tanh coth arcsin arccos arctan log ln lg exp lim limsup liminf max min sup inf det dim ker hom arg deg gcd Pr'.split(' '));
  const ACCENTS = { '\u0302':'hat', '^':'hat', 'ˆ':'hat', '\u0303':'tilde', '~':'tilde', '˜':'tilde', '\u0304':'bar', '\u0305':'overline', '¯':'bar', '‾':'overline', '\u0307':'dot', '˙':'dot', '\u0308':'ddot', '¨':'ddot', '\u20db':'dddot', '\u030c':'check', 'ˇ':'check', '\u0306':'breve', '˘':'breve', '\u0301':'acute', '´':'acute', '\u0300':'grave', '`':'grave', '\u20d7':'vec', '→':'vec', '\u20d6':'overleftarrow', '\u20e1':'overleftrightarrow' };
  const WIDE = { hat:'widehat', tilde:'widetilde', vec:'overrightarrow', bar:'overline' }, SCRIPTS = { 'double-struck':'mathbb', script:'mathcal', fraktur:'mathfrak', 'sans-serif':'mathsf', monospace:'mathtt' };
  function symbols(text) {
    let out = ''; for (const raw of text) {
      // Letters for maths are ordinary letters in LaTeX. Some of the older ones, such as an italic h, are in a block of their own.
      const char = /[\u{1d400}-\u{1d7ff}]/u.test(raw) || (/[\u2100-\u214f]/.test(raw) && !SYMBOLS[raw]) ? raw.normalize('NFKC') : raw;
      if (char in LITERAL) out += LITERAL[char]; else if (SYMBOLS[char]) { const name = SYMBOLS[char]; out += '\\' + name + (/[A-Za-z]$/.test(name) ? ' ' : ''); } else out += char;
    }
    return out;
  }
  const words = text => `\\text{${text.replace(/[\u200b\u2061]/g, '').replace(/\\/g, '\\textbackslash{}').replace(/[{}%#&$_]/g, '\\$&').replace(/\^/g, '\\^{}').replace(/~/g, '\\~{}')}}`;
  function mathRun(node) {
    const text = kids(node, 't').map(t => t.textContent).join('').replace(/[\u200b\u2061]/g, ''), props = [...node.children].find(child => child.localName === 'rPr' && /officeDocument.*math/.test(child.namespaceURI || '')) || null; if (!text) return kid(node, 'br') ? ' ' : '';
    if (isOn(props, 'nor')) return text.trim() || /^ +$/.test(text) ? words(text) : symbols(text); const script = SCRIPTS[val(props, 'scr')], style = val(props, 'sty') || 'i';
    if (script) return `\\${script}{${text.normalize('NFKC')}}`; if (/^(b|bi)$/.test(style)) { const plain = symbols(text).trim(); return plain ? `\\${style === 'b' && /^[\w\s]+$/.test(plain) ? 'mathbf' : 'boldsymbol'}{${plain}}` : ''; }
    // Upright letters are names of functions, units, and elements.
    return style === 'p' ? text.split(/([A-Za-z]+)/).map((part, i) => i % 2 ? FUNCTIONS.has(part) ? `\\${part} ` : `\\mathrm{${part}}` : symbols(part)).join('') : symbols(text);
  }
  const row = node => kids(node).map(math).join('').replace(/([^\\\s]) {2,}/g, '$1 ');
  const inside = (node, name) => { const found = kid(node, name); return found ? row(found).trim() : ''; }, group = text => `{${text}}`;
  /* What a script is attached to. More than one sign needs brackets of its own. */
  const base = text => !text ? '{}' : /^(?:[^\\{}^_]|\\[A-Za-z]+|\\(?:mathrm|mathbf|mathbb|mathcal|mathfrak|mathsf|boldsymbol|text|vec|hat|bar|dot|ddot|tilde|overline)\{[^{}]*\}|\\left[\s\S]*\\right.)$/.test(text) ? text : group(text);
  const FENCES = { '(':'(', ')':')', '[':'[', ']':']', '{':'\\{', '}':'\\}', '|':'|', '∣':'|', '‖':'\\|', '∥':'\\|', '⟨':'\\langle ', '⟩':'\\rangle ', '〈':'\\langle ', '〉':'\\rangle ', '⌊':'\\lfloor ', '⌋':'\\rfloor ', '⌈':'\\lceil ', '⌉':'\\rceil ', '/':'/', '<':'\\langle ', '>':'\\rangle ', '':'.' };
  function matrixRows(node) { return kids(node, 'mr').map(line => kids(line, 'e').map(cell => row(cell).trim()).join(' & ')).join(' \\\\ '); }
  function math(node) {
    const props = kid(node, `${node.localName}Pr`), e = () => inside(node, 'e');
    switch (node.localName) {
      case 'r': return mathRun(node);
      case 'f': { const top = inside(node, 'num'), bottom = inside(node, 'den'), type = val(props, 'type'); return type === 'lin' || type === 'skw' ? `${base(top)}/${base(bottom)}` : type === 'noBar' ? `{${top} \\atop ${bottom}}` : `\\frac{${top}}{${bottom}}`; }
      case 'sSup': { const sup = inside(node, 'sup'); return sup ? `${base(e())}${/^'+$|^\\prime$/.test(sup) ? sup.replace('\\prime', "'") : `^${group(sup)}`}` : e(); }
      case 'sSub': { const sub = inside(node, 'sub'); return sub ? `${base(e())}_${group(sub)}` : e(); }
      case 'sSubSup': return `${base(e())}_${group(inside(node, 'sub'))}^${group(inside(node, 'sup'))}`;
      case 'sPre': return `{}_${group(inside(node, 'sub'))}^${group(inside(node, 'sup'))}${e()}`;
      case 'rad': { const degree = isOn(props, 'degHide') ? '' : inside(node, 'deg'); return `\\sqrt${degree ? `[${degree}]` : ''}{${e()}}`; }
      case 'nary': {
        const sign = attr(kid(props, 'chr'), 'val') ?? '∫', sub = isOn(props, 'subHide') ? '' : inside(node, 'sub'), sup = isOn(props, 'supHide') ? '' : inside(node, 'sup'), integral = /[∫∬∭∮∯]/.test(sign), place = val(props, 'limLoc');
        const name = SYMBOLS[sign] ? '\\' + SYMBOLS[sign] : `\\mathop{${symbols(sign)}}`, limits = place === 'undOvr' && integral && (sub || sup) ? '\\limits' : place === 'subSup' && !integral && (sub || sup) ? '\\nolimits' : '';
        return `${name}${limits}${sub ? `_${group(sub)}` : ''}${sup ? `^${group(sup)}` : ''} ${e()}`;
      }
      case 'd': {
        const open = attr(kid(props, 'begChr'), 'val') ?? (kid(props, 'begChr') ? '' : '('), close = attr(kid(props, 'endChr'), 'val') ?? (kid(props, 'endChr') ? '' : ')'), between = attr(kid(props, 'sepChr'), 'val') ?? '|', parts = kids(node, 'e'), only = parts.length === 1 && parts[0].children.length === 1 ? parts[0].children[0] : null;
        if (only?.localName === 'm') { const kind = { '()':'pmatrix', '[]':'bmatrix', '{}':'Bmatrix', '||':'vmatrix', '∣∣':'vmatrix', '‖‖':'Vmatrix' }[open + close]; if (kind) return `\\begin{${kind}} ${matrixRows(only)} \\end{${kind}}`; }
        if (open === '{' && !close && (only?.localName === 'eqArr' || only?.localName === 'm')) return `\\begin{cases} ${only.localName === 'm' ? matrixRows(only) : equationRows(only).join(' \\\\ ')} \\end{cases}`;
        if (only?.localName === 'f' && val(only, 'fPr', 'type') === 'noBar' && open + close === '()') return `\\binom{${inside(only, 'num')}}{${inside(only, 'den')}}`;
        const body = parts.map(part => row(part).trim()).join(between === '|' || between === '∣' ? ' \\middle| ' : ` ${symbols(between)} `), tall = /\\(frac|sum|prod|int|sqrt|begin|binom|middle|left|over|under|atop)|[\^_]/.test(body);
        if (!tall && open && close) return `${FENCES[open] ?? symbols(open)}${body}${FENCES[close]?.trim() ?? symbols(close)}`; return `\\left${FENCES[open] ?? symbols(open)}${body}\\right${(FENCES[close] ?? symbols(close)).trim()}`;
      }
      case 'func': { const name = inside(node, 'fName'), body = e(); return `${name.replace(/^\\mathrm\{([A-Za-z]+)\}$/, '\\operatorname{$1}')}${/^[({[]|^\\left/.test(body) ? '' : ' '}${body}`; }
      case 'limLow': case 'limUpp': { const low = node.localName === 'limLow', body = e(), limit = inside(node, 'lim'), sign = low ? '_' : '^'; if (/^\\(lim|limsup|liminf|max|min|sup|inf|det|gcd|Pr|sum|prod|int)$/.test(body) || /^\\(under|over)brace/.test(body)) return `${body}${sign}${group(limit)} `; return low ? `\\underset{${limit}}{${body}}` : `\\overset{${limit}}{${body}}`; }
      case 'm': return `\\begin{matrix} ${matrixRows(node)} \\end{matrix}`;
      case 'eqArr': { const rows = equationRows(node); return rows.length === 1 ? rows[0] : `\\begin{aligned} ${rows.join(' \\\\ ')} \\end{aligned}`; }
      case 'acc': { const name = ACCENTS[attr(kid(props, 'chr'), 'val') ?? '\u0302'], body = e(); return name ? `\\${body.replace(/\\[A-Za-z]+/g, 'x').length > 2 && WIDE[name] || name}{${body}}` : body; }
      case 'bar': return `\\${val(props, 'pos') === 'top' ? 'overline' : 'underline'}{${e()}}`;
      case 'groupChr': {
        const sign = attr(kid(props, 'chr'), 'val') ?? '⏟', top = val(props, 'pos') === 'top', body = e(); if (sign === '⏟') return `\\underbrace{${body}}`; if (sign === '⏞') return `\\overbrace{${body}}`;
        const arrow = { '→':'xrightarrow', '←':'xleftarrow', '↔':'xleftrightarrow', '⇌':'xrightleftharpoons', '⇒':'xRightarrow', '⇐':'xLeftarrow', '⇔':'xLeftrightarrow' }[sign], label = body.replace(/^(?:\\quad )+|(?:\\quad ?)+$/g, '').trim(); return arrow ? `\\${arrow}${top ? `[${label}]{}` : `{${label}}`}` : `\\${top ? 'overset' : 'underset'}{${symbols(sign)}}{${body}}`;
      }
      case 'borderBox': { const body = e(), struck = ['strikeBLTR', 'strikeTLBR'].filter(name => isOn(props, name)); if (struck.length) return `\\${struck.length > 1 ? 'xcancel' : struck[0] === 'strikeTLBR' ? 'bcancel' : 'cancel'}{${body}}`; return isOn(props, 'strikeH') ? `\\sout{${body}}` : isOn(props, 'hideTop') && isOn(props, 'hideLeft') ? body : `\\boxed{${body}}`; }
      case 'phant': return isOn(props, 'show') === false ? `\\phantom{${e()}}` : e();
      case 'box': return e(); case 'del': case 'moveFrom': return ''; case 'oMathPara': return kids(node, 'oMath').map(row).join(' \\\\ ');
      default: return /Pr$/.test(node.localName) ? '' : row(node);
    }
  }
  /* In Word a single "&" marks where lines line up, and "#" puts a number at the edge. */
  const equationRows = node => kids(node, 'e').map(line => row(line).trim().replace(/\\&/g, '&').replace(/\s*\\#\s*\(?(.+?)\)?$/, ' \\tag{$1}'));
  // Spaces beside a function's name are part of how it is drawn, in Word and in LaTeX alike.
  const NAMED = `\\\\(?:${[...FUNCTIONS].join('|')})(?![A-Za-z])`, AFTER = new RegExp(`(${NAMED}(?:[_^]\\{[^{}]*\\})* ?)\\\\, ?`, 'g'), BEFORE = new RegExp(`\\\\, ?(?=${NAMED})`, 'g');
  const toLatex = node => tidy(math(node)), tidy = text => text.replace(AFTER, '$1').replace(BEFORE, '').replace(/\s+/g, ' ').replace(/ (?=[,.;)}\]^_])/g, (space, at, text) => text[at - 1] === '\\' ? space : '').trim();

  /* The same for MathML, which web pages use. Gives null when there is something in it that LaTeX has no simple form for. */
  const TALL = /\\(frac|sum|prod|int|sqrt|begin|binom|left|over|under)|[_^]/;
  function fromMathML(node) {
    const list = [...node.children], text = node.textContent.trim(), at = n => list[n] ? fromMathML(list[n]).trim() : '', variant = node.getAttribute('mathvariant') || '', fence = sign => FENCES[sign] ?? symbols(sign);
    const line = nodes => { let out = ''; for (const child of nodes) { const next = fromMathML(child); out += /\\[A-Za-z]+$/.test(out) && /^[A-Za-z]/.test(next) ? ' ' + next : next; } return out; }, scripted = (low, high) => { const on = at(0); return `${base(on)}${low ? `_${group(low)}` : ''}${high ? /^'+$|^\\prime$/.test(high) ? high.replace('\\prime', "'") : `^${group(high)}` : ''}`; };
    switch (node.localName) {
      case 'mi': if (text.length > 1 && /^[A-Za-z ]+$/.test(text)) return FUNCTIONS.has(text) ? `\\${text} ` : `\\operatorname{${text}}`; return /bold/.test(variant) || /[\u{1d400}-\u{1d433}]/u.test(text) ? `\\mathbf{${symbols(text).trim()}}` : variant === 'double-struck' ? `\\mathbb{${text}}` : variant === 'script' ? `\\mathcal{${text}}` : variant === 'normal' && /^[A-Za-z]$/.test(text) ? `\\mathrm{${text}}` : symbols(text);
      case 'mn': return symbols(text); case 'mo': return symbols(text); case 'mtext': case 'ms': { const words_ = node.textContent.normalize('NFKC').replace(/\u00a0/g, ' '); return !words_.trim() ? (words_ ? '\\ ' : '') : /bold/.test(variant) ? `\\mathbf{${words_.trim()}}` : words(words_); }
      case 'mspace': { const width = parseFloat(node.getAttribute('width')) || 0; return width >= .9 ? '\\quad ' : width > .1 ? '\\,' : ''; }
      case 'mfrac': return /^0/.test(node.getAttribute('linethickness') || '') ? `{${at(0)} \\atop ${at(1)}}` : `\\frac{${at(0)}}{${at(1)}}`; case 'msqrt': return `\\sqrt{${line(list).trim()}}`; case 'mroot': return `\\sqrt[${at(1)}]{${at(0)}}`;
      case 'msub': return scripted(at(1), ''); case 'msup': return scripted('', at(1)); case 'msubsup': return scripted(at(1), at(2)); case 'mmultiscripts': return null;
      case 'mover': case 'munder': { const mark = list[1]?.textContent.trim(), over = node.localName === 'mover', body = at(0); if (over && ACCENTS[mark]) { const name = ACCENTS[mark]; return `\\${body.replace(/\\[A-Za-z]+/g, 'x').length > 2 && WIDE[name] || name}{${body}}`; } if (mark === '⏞' || mark === '⏟') return `\\${over ? 'overbrace' : 'underbrace'}{${body}}`; if (/^\\(sum|prod|int|lim|max|min|sup|inf|bigcup|bigcap|limsup|liminf|(over|under)brace)\b/.test(body)) return `${body}${over ? '^' : '_'}${group(at(1))}`; return `\\${over ? 'overset' : 'underset'}{${at(1)}}{${body}}`; }
      case 'munderover': { const body = at(0); return /^\\[A-Za-z]+$/.test(body) ? `${body}_${group(at(1))}^${group(at(2))}` : `\\overset{${at(2)}}{\\underset{${at(1)}}{${body}}}`; }
      case 'mfenced': return `\\left${fence(node.getAttribute('open') ?? '(')}${list.map(fromMathML).join(',')}\\right${fence(node.getAttribute('close') ?? ')').trim()}`;
      case 'mtable': return `\\begin{matrix} ${list.map(rowOf => [...rowOf.children].filter(cell => cell.localName === 'mtd').map(cell => line([...cell.children]).trim()).join(' & ')).join(' \\\\ ')} \\end{matrix}`;
      case 'menclose': return /box/.test(node.getAttribute('notation') || '') ? `\\boxed{${line(list)}}` : line(list); case 'mphantom': return `\\phantom{${line(list)}}`; case 'annotation': case 'annotation-xml': return '';
      default: {
        // Brackets grow when what is between them is tall.
        const first = list[0], last = list.at(-1), open = first?.localName === 'mo' && first.textContent.trim(), close = last?.localName === 'mo' && last.textContent.trim(); if (list.length > 2 && /^[([{|‖⟨⌊⌈]$/.test(open) && /^[)\]}|‖⟩⌋⌉]$/.test(close)) { const body = line(list.slice(1, -1)).trim(); if (TALL.test(body)) { const whole = /^\\begin\{matrix\}([\s\S]*)\\end\{matrix\}$/.exec(body), kind = { '()':'pmatrix', '[]':'bmatrix', '||':'vmatrix' }[open + close]; return whole && kind ? `\\begin{${kind}}${whole[1]}\\end{${kind}}` : `\\left${fence(open)}${body}\\right${fence(close).trim()}`; } }
        if (list.length > 1 && open === '{' && last.localName === 'mtable') return `\\begin{cases}${fromMathML(last).replace(/^\\begin\{matrix\}|\\end\{matrix\}$/g, '')}\\end{cases}`; return list.length ? line(list) : node.childElementCount ? '' : symbols(text);
      }
    }
  }
  const mathmlToLatex = node => node.querySelector('mmultiscripts') ? null : tidy(fromMathML(node));

  /* ---------- Numbering ---------- */
  const roman = n => [[1000, 'm'], [900, 'cm'], [500, 'd'], [400, 'cd'], [100, 'c'], [90, 'xc'], [50, 'l'], [40, 'xl'], [10, 'x'], [9, 'ix'], [5, 'v'], [4, 'iv'], [1, 'i']].reduce((out, [value, sign]) => { while (n >= value) { out += sign; n -= value; } return out; }, '');
  const letter = n => String.fromCharCode(97 + (n - 1) % 26).repeat(Math.ceil(n / 26));
  const label = (n, format) => ({ lowerLetter:letter, upperLetter:x => letter(x).toUpperCase(), lowerRoman:roman, upperRoman:x => roman(x).toUpperCase(), decimalZero:x => String(x).padStart(2, '0') }[format] || String)(n);

  const MONO = /courier|consolas|mono|menlo|lucida console|source code|fira code/i, SYMBOL_FONT = 'αβχδεφγηιϕκλμνοπθρστυϖωξψζ';
  const PICTURES = { png:'image/png', jpg:'image/jpeg', jpeg:'image/jpeg', gif:'image/gif', bmp:'image/bmp', webp:'image/webp', svg:'image/svg+xml' };

  async function read(buffer, { DOMParser:Parser = root.DOMParser } = {}) {
    const start = new Uint8Array(buffer, 0, Math.min(8, buffer.byteLength)); if (start[0] === 0xd0 && start[1] === 0xcf) throw new ImportError('This file is in the old Word format, or is protected by a password. In Word, choose Save As and pick “Word Document (.docx)”, without a password.');
    const zip = await unzip(buffer), parse = async name => { const bytes = await zip.read(name); if (!bytes) return null; const xml = new Parser().parseFromString(new TextDecoder(bytes[0] === 0xff && bytes[1] === 0xfe ? 'utf-16le' : 'utf-8').decode(bytes), 'application/xml'); return xml.getElementsByTagName('parsererror').length ? null : xml.documentElement; };
    const folder = name => name.slice(0, name.lastIndexOf('/') + 1), resolve = (from, target) => { const out = []; for (const part of (target.startsWith('/') ? target : folder(from) + target).split('/')) if (part === '..') out.pop(); else if (part && part !== '.') out.push(part); return out.join('/'); };
    const relations = async name => new Map(kids(await parse(`${folder(name)}_rels/${name.slice(folder(name).length)}.rels`)).map(rel => [attr(rel, 'Id'), { type:attr(rel, 'Type') || '', target:attr(rel, 'TargetMode') === 'External' ? attr(rel, 'Target') : resolve(name, attr(rel, 'Target') || ''), external:attr(rel, 'TargetMode') === 'External' }]));
    const main = [...(await relations('')).values()].find(rel => /\/officeDocument$/.test(rel.type))?.target || 'word/document.xml', document = await parse(main), body = kid(document, 'body'); if (!body) throw new ImportError('This is not a Word document, or the file is damaged.');
    const links = await relations(main), part = type => [...links.values()].find(rel => rel.type.endsWith('/' + type))?.target, [styleSheet, numbers, footnotes, endnotes, core] = await Promise.all([parse(part('styles') || ''), parse(part('numbering') || ''), parse(part('footnotes') || ''), parse(part('endnotes') || ''), parse('docProps/core.xml')]);
    const noteLinks = { footnote:part('footnotes') ? await relations(part('footnotes')) : links, endnote:part('endnotes') ? await relations(part('endnotes')) : links };
    const left = { drawings:0, pictures:0, equations:0, comments:all(document, 'commentReference').length, changes:all(document, 'ins').length + all(document, 'del').length }, pictures = [], notes = [];

    /* ---- Styles ---- */
    const styles = new Map(kids(styleSheet, 'style').map(style => [attr(style, 'styleId'), style])), chain = id => { const out = []; for (let style = styles.get(id); style && out.length < 20; style = styles.get(val(style, 'basedOn'))) out.push(style); return out; };
    const styleCache = new Map(), styleOf = id => {
      if (!id) return {}; if (styleCache.has(id)) return styleCache.get(id); const all = chain(id), names = all.map(style => (val(style, 'name') || attr(style, 'styleId') || '').toLowerCase()), first = find => { for (const style of all) { const found = find(style); if (found !== undefined && found !== null) return found; } };
      const heading = names.map(name => /^heading ?([1-9])$/.exec(name)?.[1]).find(Boolean), outline = first(style => val(style, 'pPr', 'outlineLvl'));
      const made = { name:names[0] || '', heading:heading ? Number(heading) : outline && outline < 9 && !/^toc/.test(names[0]) ? Number(outline) + 1 : 0, title:names.includes('title'), quote:names.some(name => /^(intense )?quote$|^block text$/.test(name)), code:names.some(name => /^html preformatted$|code|^macro text$|verbatim/.test(name)), toc:/^(toc \d|toc heading|table of figures)$/.test(names[0]),
        num:first(style => kid(style, 'pPr', 'numPr')), left:first(style => attr(kid(style, 'pPr', 'ind'), 'left') ?? attr(kid(style, 'pPr', 'ind'), 'start')), align:first(style => val(style, 'pPr', 'jc')), size:first(style => val(style, 'rPr', 'sz')), font:first(style => attr(kid(style, 'rPr', 'rFonts'), 'ascii')), run:name => first(style => isOn(kid(style, 'rPr'), name)) };
      styleCache.set(id, made); return made;
    };
    const normal = [...styles.values()].find(style => attr(style, 'type') === 'paragraph' && /^(1|true|on)$/.test(attr(style, 'default') || ''));

    /* ---- Lists ---- */
    const plans = new Map(kids(numbers, 'abstractNum').map(plan => [attr(plan, 'abstractNumId'), plan])), lists = new Map(), counters = new Map();
    for (const num of kids(numbers, 'num')) {
      let plan = plans.get(val(num, 'abstractNumId')); const linked = val(plan, 'numStyleLink'); if (linked) plan = [...plans.values()].find(other => val(other, 'styleLink') === linked) || plan;
      const levels = new Map(kids(plan, 'lvl').map(level => [Number(attr(level, 'ilvl')), level])), starts = new Map(); for (const change of kids(num, 'lvlOverride')) { const at = Number(attr(change, 'ilvl')), level = kid(change, 'lvl'), from = val(change, 'startOverride'); if (level) levels.set(at, level); if (from !== null) starts.set(at, Number(from)); }
      lists.set(attr(num, 'numId'), { levels, starts, key:starts.size ? `num${attr(num, 'numId')}` : `plan${val(num, 'abstractNumId')}` });
    }
    /* Counts on, and returns where a paragraph stands in its list. */
    function numbered(props, style) {
      const own = kid(props, 'numPr'), from = own && kid(own, 'numId') ? own : style.num, id = val(from, 'numId'), list = id && id !== '0' && lists.get(id); if (!list) return null; const level = Number(val(own, 'ilvl') ?? val(style.num, 'ilvl') ?? 0), spec = list.levels.get(level); if (!spec) return null;
      const counts = counters.get(list.key) || []; counters.set(list.key, counts); const first = at => list.starts.get(at) ?? Number(val(list.levels.get(at), 'start') ?? 1); for (let at = 0; at < level; at++) counts[at] ??= first(at); counts[level] = counts[level] === undefined ? first(level) : counts[level] + 1; counts.length = level + 1;
      const format = val(spec, 'numFmt') || 'decimal', text = (val(spec, 'lvlText') || '').replace(/%(\d)/g, (_, n) => label(counts[n - 1] ?? 1, val(list.levels.get(n - 1), 'numFmt') || 'decimal')), ind = kid(props, 'ind') || kid(spec, 'pPr', 'ind');
      return { id, level, ordered:!/^(bullet|none)$/.test(format), none:format === 'none' && !text, count:counts[level], text, left:Number(attr(ind, 'left') ?? attr(ind, 'start') ?? style.left ?? 720 * (level + 1)) };
    }

    /* ---- Runs ---- */
    async function picture(id, from, name, width) {
      const rel = from.get(id); if (!rel) return ''; if (rel.external) return /^https?:/i.test(rel.target) ? `<img src="${escapeHtml(rel.target)}" alt="${escapeHtml(name)}">` : '';
      const type = PICTURES[rel.target.split('.').pop().toLowerCase()], bytes = type && await zip.read(rel.target); if (!bytes) { left.pictures++; return name ? `<em>[Picture: ${escapeHtml(name)}]</em>` : ''; }
      let at = pictures.findIndex(item => item.target === rel.target); if (at < 0) at = pictures.push({ target:rel.target, blob:new Blob([bytes], { type }) }) - 1; return `<img src="picture:${at}" alt="${escapeHtml(name)}"${width ? ` data-shown="${Math.round(width)}"` : ''}>`;
    }
    async function drawing(node, context) {
      const blip = all(node, 'blip')[0], about = all(node, 'docPr')[0], name = (attr(about, 'descr') || '').replace(/\s+/g, ' ').trim(), width = Number(attr(all(node, 'extent')[0], 'cx')) / 9525;
      if (blip) { const svg = all(blip, 'svgBlip')[0]; return picture(attr(blip, 'embed') || attr(blip, 'link') || attr(svg, 'embed'), context.links, name, width); }
      const box = all(node, 'txbxContent')[0]; if (box) { context.after.push(await blocks(box, context)); return ''; } left.drawings++; return '';
    }
    async function oldPicture(node, context) {
      const image = all(node, 'imagedata')[0], box = all(node, 'txbxContent')[0], equation = all(node, 'OLEObject').some(item => /equation|mathtype/i.test(attr(item, 'ProgID') || '')); if (equation) { left.equations++; return '<em>[Equation]</em>'; } if (box) { context.after.push(await blocks(box, context)); return ''; }
      const width = /width:([\d.]+)pt/.exec(attr(all(node, 'shape')[0], 'style') || '')?.[1]; return image ? picture(attr(image, 'id'), context.links, attr(image, 'title') || '', width ? width * 4 / 3 : 0) : '';
    }
    const SWITCHES = [['b', 'strong'], ['i', 'em'], ['strike', 'del'], ['dstrike', 'del'], ['u', 'u']];
    /* The formatting of a run, as the tags it needs. */
    function look(props, style, context) {
      const own = styleOf(val(props, 'rStyle')), paragraph = context.plain ? {} : style, tags = new Set();
      for (const [name, tag] of SWITCHES) { if (tag === 'u' && context.link) continue; const on = isOn(props, name) ?? own.run?.(name) ?? paragraph.run?.(name); if (on) tags.add(tag); }
      const font = attr(kid(props, 'rFonts'), 'ascii') || own.font || style.font || ''; if (MONO.test(font) || /code|verbatim|html (code|keyboard|sample)/.test(own.name || '')) tags.add('code');
      const place = val(props, 'vertAlign'); if (place === 'superscript') tags.add('sup'); if (place === 'subscript') tags.add('sub'); return [...tags];
    }
    /* Reads what is on a line into { html, tags, text }, joined up where the formatting is the same. */
    async function runs(node, style, context, out = []) {
      const put = (html, tags = [], text = '') => { const last = out.at(-1), key = tags.join() + (context.href || ''); if (last && last.key === key) { last.html += html; last.text += text; } else out.push({ html, tags, text, key, href:context.href }); };
      for (const child of node.children) switch (child.localName) {
        case 'r': {
          const props = kid(child, 'rPr'); if (isOn(props, 'vanish')) break; const tags = look(props, style, context), size = Number(val(props, 'sz') || style.size || 0), fields = context.fields;
          for (const item of child.children) {
            if (item.localName === 'fldChar') { const kind = attr(item, 'fldCharType'); if (kind === 'begin') fields.push({ code:'', shown:false }); else if (kind === 'separate' && fields.length) { const field = fields.at(-1); field.shown = true; const address = /^\s*HYPERLINK\s+"([^"]+)"/i.exec(field.code)?.[1]; if (address) { field.link = true; context.href = address; } } else if (kind === 'end') { if (fields.pop()?.link) context.href = null; } continue; }
            if (item.localName === 'instrText') { if (fields.length) fields.at(-1).code += item.textContent; continue; } if (fields.some(field => !field.shown)) continue;
            switch (item.localName) {
              case 't': { const text = item.textContent; put(escapeHtml(text), tags, text); if (size) context.sizes?.push([size, text.length]); break; }
              case 'tab': case 'ptab': put(tags.includes('code') ? '    ' : ' ', tags, ' '); break; case 'noBreakHyphen': put('-', tags, '-'); break; case 'cr': put('<br>', tags, '\n'); break;
              case 'br': { const type = attr(item, 'type'); if (type === 'page') { out.push({ html:'<hr data-page-break>', tags:[], text:'', key:'page', page:true }); } else if (type !== 'column') put('<br>', tags, '\n'); break; }
              case 'sym': { const code = parseInt(attr(item, 'char'), 16) & 0xff, symbol = /symbol/i.test(attr(item, 'font') || '') && code >= 0x61 && code <= 0x7a ? SYMBOL_FONT[code - 0x61] : '•'; put(symbol, tags, symbol); break; }
              case 'drawing': put(await drawing(item, context), [], '\ufffc'); break; case 'pict': case 'object': put(await oldPicture(item, context), [], '\ufffc'); break;
              case 'AlternateContent': { const choice = kid(item, 'Choice') || kid(item, 'Fallback'), inner = choice?.children[0]; if (inner) put(inner.localName === 'drawing' ? await drawing(inner, context) : await oldPicture(inner, context), [], '\ufffc'); break; }
              case 'footnoteReference': case 'endnoteReference': { const kind = item.localName.slice(0, -9), id = attr(item, 'id'); notes.push({ kind, id }); if (!/^(1|true|on)$/.test(attr(item, 'customMarkFollows') || '')) put(`<sup>${notes.length}</sup>`, [], ''); break; }
            }
          }
          break;
        }
        case 'hyperlink': { const rel = context.links.get(attr(child, 'id')), address = rel?.external ? rel.target : null, before = [context.href, context.link]; context.href = address || context.href; context.link = true; await runs(child, style, context, out); [context.href, context.link] = before; break; }
        case 'oMath': case 'oMathPara': { const display = child.localName === 'oMathPara'; for (const one of display ? kids(child, 'oMath') : [child]) { const tex = toLatex(one); if (tex) out.push({ html:`<span data-tex="${escapeHtml(tex)}"${display ? ' data-display' : ''}>${escapeHtml(tex)}</span>`, tags:[], text:'', key:'math', math:true, display }); } break; }
        case 'AlternateContent': { const choice = kid(child, 'Choice') || kid(child, 'Fallback'); if (choice) await runs(choice, style, context, out); break; }
        case 'sdt': await runs(kid(child, 'sdtContent') || child, style, context, out); break; case 'ins': case 'moveTo': case 'smartTag': case 'fldSimple': case 'customXml': case 'dir': case 'bdo': await runs(child, style, context, out); break;
      }
      return out;
    }
    const wrap = ({ html, tags, href }, skip = []) => { let out = html; for (const tag of ['code', 'sub', 'sup', 'u', 'del', 'em', 'strong']) if (tags.includes(tag) && !skip.includes(tag)) out = `<${tag}>${out}</${tag}>`; return href ? `<a href="${escapeHtml(href)}">${out}</a>` : out; };

    /* ---- Paragraphs ---- */
    async function paragraph(node, outer) {
      const props = kid(node, 'pPr'), style = styleOf(val(props, 'pStyle') || attr(normal, 'styleId')), context = { ...outer, after:[], fields:outer.fields, sizes:[] }, outline = val(props, 'outlineLvl'), level = outline !== null && outline < 9 ? Number(outline) + 1 : style.heading; if (style.toc) return null;
      context.plain = !!level || style.title; const list = numbered(props, style), all = await runs(node, style, context), pages = all.filter(item => item.page).length, parts = all.filter(item => !item.page), text = parts.map(item => item.text).join(''), ind = kid(props, 'ind'), left = Number(attr(ind, 'left') ?? attr(ind, 'start') ?? style.left ?? 0) || 0;
      const block = { left, list, text, after:context.after.filter(Boolean).join(''), align:{ center:'center', right:'right', end:'right' }[val(props, 'jc') || style.align] || '', breakBefore:isOn(props, 'pageBreakBefore') || (all[0]?.page && pages === 1), breakAfter:pages && !all[0]?.page };
      const real = parts.filter(item => item.math || item.text.trim() || /<img|<sup|<br/.test(item.html)); if (!real.length) {
        const spacing = kid(props, 'spacing'), height = attr(spacing, 'lineRule') === 'exact' ? Number(attr(spacing, 'line')) / 567 : 0; block.empty = true; if (kid(props, 'pBdr', 'bottom') || kid(props, 'pBdr', 'top')) block.html = '<hr>'; else if (height >= .9) block.html = `<div data-space="${Math.round(height * 10) / 10}cm"></div>`; return block;
      }
      if (level || style.title) { block.heading = level || 1; block.title = style.title && !level; const number = list?.ordered && list.text ? escapeHtml(list.text) + ' ' : ''; block.list = null; block.html = number + parts.map(item => wrap(item, ['strong'])).join(''); return block; }
      // An equation that has a paragraph to itself is centred by Word, whichever way it was typed.
      if (parts.every(item => item.math || !item.html.trim())) { for (const item of parts) if (item.math && !item.display) item.html = item.html.replace('<span ', '<span data-display '); }
      const solid = parts.filter(item => item.text.trim()); if (solid.length && solid.every(item => item.tags.includes('code')) && !parts.some(item => item.math || /<img/.test(item.html)) && (style.code || !list)) { block.code = parts.map(item => item.html.replace(/<br>/g, '\n')).join(''); block.boxed = style.code || !!kid(props, 'shd') || block.code.includes('\n'); }
      // A paragraph that is all large or all bold is often a heading that was made by hand.
      const shown = solid.reduce((sum, item) => sum + item.text.length, 0); block.sizes = context.sizes; block.size = context.sizes.length && context.sizes.reduce((sum, [, n]) => sum + n, 0) >= shown * .9 ? Math.min(...context.sizes.map(([size]) => size)) : 0; block.bold = solid.length > 0 && solid.every(item => item.tags.includes('strong')); block.plainHeading = parts.map(item => wrap(item, ['strong'])).join('');
      block.html = parts.map(item => wrap(item)).join(''); block.quote = style.quote; return block;
    }

    /* ---- Tables ---- */
    async function table(node, context) {
      const rows = [], spread = (parent, name) => [...parent.children].flatMap(child => child.localName === name ? [child] : /^(sdt|sdtContent|ins|customXml)$/.test(child.localName) ? spread(child, name) : []), open = new Map(); let first = false;
      for (const [r, line] of spread(node, 'tr').entries()) {
        const props = kid(line, 'trPr'), cells = []; let column = Number(val(props, 'gridBefore')) || 0; if (column) cells.push({ html:'', span:column }); if (kid(props, 'del')) continue; if (!r && isOn(props, 'tblHeader')) first = true;
        for (const cell of spread(line, 'tc')) {
          const own = kid(cell, 'tcPr'), span = Number(val(own, 'gridSpan')) || 1, merge = kid(own, 'vMerge'); if (merge && attr(merge, 'val') !== 'restart' && open.has(column)) { open.get(column).down++; column += span; continue; }
          const inner = []; const html = await blocks(cell, { ...context, inner }), made = { html, span, down:1, align:inner.find(block => block.align)?.align || '', bold:inner.length > 0 && inner.every(block => block.empty || block.bold), filled:inner.some(block => !block.empty) }; if (merge) open.set(column, made); else open.delete(column); cells.push(made); column += span;
        }
        rows.push(cells);
      }
      const head = rows[0] || []; first ||= rows.length > 1 && head.some(cell => cell.filled) && head.every(cell => cell.bold || !cell.filled) && !rows.slice(1).every(row => row.every(cell => cell.bold || !cell.filled));
      return `<table>${rows.map((row, r) => `<tr>${row.map(cell => { const tag = first && !r ? 'th' : 'td'; return `<${tag}${cell.span > 1 ? ` colspan="${cell.span}"` : ''}${cell.down > 1 ? ` rowspan="${cell.down}"` : ''}${cell.align ? ` align="${cell.align}"` : ''}>${cell.html}</${tag}>`; }).join('')}</tr>`).join('')}</table>`;
    }

    /* ---- Putting the blocks together ---- */
    async function collect(parent, context, out = []) {
      for (const child of parent.children) switch (child.localName) {
        case 'p': { const block = await paragraph(child, context); if (block) out.push(block); break; } case 'tbl': out.push({ table:true, html:await table(child, context), left:Number(attr(kid(child, 'tblPr', 'tblInd'), 'w')) || 0 }); break;
        case 'sdt': if (!/table of contents/i.test(val(child, 'sdtPr', 'docPartObj', 'docPartGallery') || '')) await collect(kid(child, 'sdtContent') || child, context, out); break; case 'ins': case 'moveTo': case 'customXml': await collect(child, context, out); break;
        case 'AlternateContent': { const choice = kid(child, 'Choice') || kid(child, 'Fallback'); if (choice) await collect(choice, context, out); break; } case 'altChunk': left.drawings++; break;
        case 'oMathPara': case 'oMath': { const tex = toLatex(child); if (tex) out.push({ html:`<span data-tex="${escapeHtml(tex)}" data-display>${escapeHtml(tex)}</span>`, left:0 }); break; }
      }
      return out;
    }
    function assemble(list, { top = false } = {}) {
      const out = [], stack = []; const close = to => { while (stack.length > to) out.push(`</li></${stack.pop().tag}>`); }, pageBreak = '<hr data-page-break>', shift = top && list.some(block => block.title) ? 1 : 0;
      for (let i = 0; i < list.length; i++) {
        const block = list[i]; if (block.breakBefore) { close(0); out.push(pageBreak); }
        if (block.list && !block.empty && !block.list.none) {
          const { id, level, ordered, count, left } = block.list, tag = ordered ? 'ol' : 'ul'; let depth = stack.length;
          // Within one list its own levels decide; between two lists, how far each is indented.
          while (depth && (stack[depth - 1].id === id ? stack[depth - 1].level > level : stack[depth - 1].left > left + 60)) depth--; close(depth); const top = stack.at(-1), deeper = top && (top.id === id ? level > top.level : left > top.left + 60);
          if (top && !deeper && top.tag === tag && (top.id === id || !ordered)) out.push('</li><li>'); else { if (top && !deeper) close(stack.length - 1); out.push(`<${tag}${ordered && count !== 1 ? ` start="${count}"` : ''}><li>`); stack.push({ id, level, left, tag }); }
          out.push(`<p>${block.html}</p>${block.after}`); if (block.breakAfter) { close(0); out.push(pageBreak); } continue;
        }
        if (block.empty && !block.html && !block.after) { if (block.breakAfter) { close(0); out.push(pageBreak); } continue; }
        // A paragraph indented as far as the text of a list item belongs to that item. A table does too when the list goes on after it.
        const next = list.slice(i + 1).find(other => !other.empty && !other.table); let keep = stack.length; if (block.table) keep = next?.list && stack.some(item => item.id === next.list.id) ? keep : 0; else while (keep && !(block.left && block.left >= stack[keep - 1].left - 60)) keep--; close(block.heading ? 0 : keep);
        if (block.heading) { const level = Math.min(6, block.heading + (shift && !block.title ? 1 : 0)); out.push(`<h${level}>${block.html}</h${level}>`); }
        else if (block.code !== undefined && (block.boxed || list[i + 1]?.code !== undefined)) { const lines = [block.code]; while (list[i + 1]?.code !== undefined || (list[i + 1]?.empty && !list[i + 1].html && list[i + 2]?.code !== undefined)) lines.push(list[++i].code ?? ''); out.push(`<pre>${lines.join('\n')}</pre>`); }
        else if (block.quote) { const lines = [block]; while (list[i + 1]?.quote) lines.push(list[++i]); out.push(`<blockquote>${lines.map(item => `<p>${item.html}</p>${item.after}`).join('')}</blockquote>`); }
        else if (block.table || /^<(hr|div)/.test(block.html || '')) out.push(block.html); else if (block.html) out.push(`<p>${block.html}</p>`);
        if (block.after) out.push(block.after); if (block.breakAfter) { close(0); out.push(pageBreak); }
      }
      close(0); return out.join('');
    }
    async function blocks(parent, context) { const list = await collect(parent, { ...context, fields:[] }); context.inner?.push(...list); return assemble(list); }
    /* Finds headings that were made by hand, in a document that has no heading styles at all. */
    function guessHeadings(list) {
      if (list.some(block => block.heading)) return; const counts = new Map(), fallback = Number(val(styleSheet, 'docDefaults', 'rPrDefault', 'rPr', 'sz') || 20); let words = 0; for (const block of list) { for (const [size, n] of block.sizes || []) counts.set(size, (counts.get(size) || 0) + n); words += block.text?.length || 0; }
      const counted = [...counts.values()].reduce((sum, n) => sum + n, 0), usual = counted > words / 2 ? [...counts].sort((a, b) => b[1] - a[1])[0][0] : fallback, can = block => block.text && !block.list && !block.table && block.text.trim().length <= 120 && !/[.,;:]$/.test(block.text.trim()) && !/<br>|<img|data-tex/.test(block.html) && /\p{L}/u.test(block.text);
      const sizes = [...new Set(list.filter(block => can(block) && block.size >= usual * 1.15).map(block => block.size))].sort((a, b) => b - a).slice(0, 3); for (const block of list) { if (!can(block)) continue; const at = sizes.indexOf(block.size); if (at >= 0) { block.heading = at + 1; block.html = block.plainHeading; } else if (block.bold && sizes.length) { block.heading = Math.min(sizes.length + 1, 4); block.html = block.plainHeading; } }
    }
    const list = await collect(body, { links, fields:[] }); guessHeadings(list); let html = assemble(list, { top:true });
    if (notes.length) {
      const items = []; for (const { kind, id } of notes) { const note = kids(kind === 'footnote' ? footnotes : endnotes, kind).find(item => attr(item, 'id') === id); items.push(`<li>${note ? await blocks(note, { links:noteLinks[kind], fields:[] }) : ''}</li>`); } html += `<hr><ol>${items.join('')}</ol>`;
    }
    const warnings = [], some = (count, one, many) => count === 1 ? one : `${count} ${many}`, were = count => count === 1 ? 'was' : 'were';
    if (left.equations) warnings.push(`${some(left.equations, 'An equation', 'equations')} from the old equation editor ${were(left.equations)} left out. “[Equation]” marks each place.`);
    if (left.pictures) warnings.push(`${some(left.pictures, 'A picture', 'pictures')} in a format browsers cannot show ${were(left.pictures)} left out.`);
    if (left.drawings) warnings.push(`${some(left.drawings, 'A drawing or chart', 'drawings or charts')} made in Word ${were(left.drawings)} left out.`);
    if (left.comments) warnings.push('Comments were left out.'); if (left.changes) warnings.push('Tracked changes were accepted.');
    return { title:(kid(core, 'title')?.textContent || '').trim(), html, pictures:pictures.map(item => item.blob), warnings };
  }
  root.DocxImport = Object.freeze({ read, symbols, toLatex, mathmlToLatex, unzip, ImportError });
})(globalThis);
