/* Finds chemical formulas and reactions that were typed as ordinary text, such as CH3CH2OH or H2 + I2 ⇌ 2HI, and turns them into
   \ce{…} formulas that can be edited. It works on the HTML that the importers make: a subscript may be a <sub>, or only a digit.
   <span data-arrow="what stands over it"> is an arrow that was drawn rather than typed.
   Words and codes that only look like a formula (B2B, H1N1, HIV, OH) are left alone. */
(function (root) {
  'use strict';
  const ELEMENTS = new Set('H He Li Be B C N O F Ne Na Mg Al Si P S Cl Ar K Ca Sc Ti V Cr Mn Fe Co Ni Cu Zn Ga Ge As Se Br Kr Rb Sr Y Zr Nb Mo Tc Ru Rh Pd Ag Cd In Sn Sb Te I Xe Cs Ba La Ce Pr Nd Pm Sm Eu Gd Tb Dy Ho Er Tm Yb Lu Hf Ta W Re Os Ir Pt Au Hg Tl Pb Bi Po At Rn Fr Ra Ac Th Pa U Np Pu Am Cm Bk Cf Es Fm Md No Lr'.split(' '));
  const PAIRS = /^(H2|N2|O2|O3|F2|Cl2|Br2|I2|P4|S8|D2)$/, WORDS = /^(NaN|CoS|PoC|SiP|BiOS|CoP|CoC|PoS|InC|NoSe)$/;
  // Lowered and raised text is marked inside the string, so that a formula can be read from left to right.
  const LOW = '\ue101', HIGH = '\ue102', END = '\ue103', DRAWN = '\ue104', MINUS = /[-–−⁻]/, ARROWS = { '→':'->', '⟶':'->', '⇌':'<=>', '⇋':'<=>', '⇄':'<=>', '↔':'<->', '⟷':'<->', '⇒':'->', '->':'->', '-->':'->' };

  /* One substance, starting exactly at a place: { end, tex, units, counted, … }, or null. */
  function substance(text, start) {
    let at = start, tex = '', counted = 0, marked = 0, charge = false, bracket = false, two = false; const symbols = [];
    const number = () => { const low = new RegExp(`${LOW}(\\d{1,2}|[nxy])${END}`, 'y'), bare = /\d{1,2}/y; low.lastIndex = bare.lastIndex = at; const found = low.exec(text) || bare.exec(text); if (!found) return ''; const value = found[1] ?? found[0]; if (value === '1' || value === '0') return null; if (found[1]) marked++; at += found[0].length; counted++; return value; };
    const many = /(\d{1,2}|½)[ \u00a0]?(?=[A-Z[(])/y; many.lastIndex = at; const lead = many.exec(text); if (lead) { at += lead[0].length; tex += lead[1] === '½' ? '1/2' : lead[1]; } const first = at; if (/[-–]/.test(text[at] || '') && /[A-Z(]/.test(text[at + 1] || '') && !lead) { tex += '-'; at++; }
    function units(depth) {
      let some = 0; for (;;) {
        const sign = text[at]; if (sign === undefined) break;
        if (sign === '(' || sign === '[') {
          const back = [at, tex, symbols.length, counted, marked], close = sign === '(' ? ')' : ']', roman = /\((0|[IVX]{1,4})\)/y; roman.lastIndex = at; const state = roman.exec(text); if (state) { if (!some) return some; tex += state[0]; at += state[0].length; continue; }
          at++; tex += sign; const inner = depth < 4 && units(depth + 1); if (!inner || text[at] !== close) { [at, tex] = back; symbols.length = back[2]; counted = back[3]; marked = back[4]; break; } at++; tex += close; const count = number(); if (count === null) return 0; tex += count; if (sign === '[') bracket = true; some++; continue;
        }
        if (some && /[-–=≡]/.test(sign) && /[A-Z([]/.test(text[at + 1] || '')) { const back = [at, tex]; at++; tex += sign === '≡' ? '#' : sign === '=' ? '=' : '-'; const before = symbols.length; const more = units(depth); if (!more || symbols.length === before) { [at, tex] = back; break; } some += more; break; }
        const pair = text.slice(at, at + 2), symbol = ELEMENTS.has(pair) ? pair : ELEMENTS.has(sign) ? sign : ''; if (!symbol) break; at += symbol.length; if (symbol.length > 1) two = true; symbols.push(symbol); const count = number(); if (count === null) return 0; tex += symbol + count; some++;
      }
      return some;
    }
    const some = units(0); if (!some || at === first) return null;
    const high = new RegExp(`${HIGH}(\\d?)[ ]?([+]|${MINUS.source})(\\d?)${END}|([⁺⁻])`, 'y'); high.lastIndex = at; const ion = high.exec(text); if (ion) { const sign = (ion[2] || ion[4]) === '+' || ion[4] === '⁺' ? '+' : '-'; tex += `^${ion[1] || ion[3] || ''}${sign}`; at = high.lastIndex; charge = true; }
    if (/[\p{L}\p{N}]/u.test(text[at] || '') || text[at] === LOW || (text[at] === HIGH && !charge)) return null;
    const phase = /[ \u00a0]?\((s|l|g|aq)\)/y; phase.lastIndex = at; const state = phase.exec(text); if (state) { tex += `(${state[1]})`; at = phase.lastIndex; }
    const water = /[ ]?[·•∙.][ ]?(\d{0,2})H(?:\ue1012\ue103|2)O(?![\p{L}\p{N}])/yu; water.lastIndex = at; const crystal = counted && water.exec(text); if (crystal) { tex += `*${crystal[1]}H2O`; at = water.lastIndex; }
    const kinds = new Set(symbols).size, bare = symbols.join('');
    return { start, end:at, tex, lead:!!lead, state:!!state, certain:(kinds > 1 && (counted > 0 || charge || bracket)) || (kinds > 1 && two && symbols.length < 5 && !WORDS.test(bare)), small:symbols.length < 4, likely:kinds === 1 && symbols.length === 1 && (charge || !!state || marked > 0 || PAIRS.test(tex.replace(/\(.*|^\d+/g, ''))) };
  }
  const arrowAt = (text, at) => { const found = /-->|->|[→⟶⇌⇋⇄↔⟷⇒]/y; found.lastIndex = at; const hit = found.exec(text); return hit && { end:found.lastIndex, tex:ARROWS[hit[0]] }; };
  const skip = (text, at) => { while (/[ \u00a0]/.test(text[at] || '')) at++; return at; };
  /* Something in a reaction that is not a formula: a letter that stands for a substance, or a name. */
  function named(text, at) { const found = /[A-Z](?![\p{L}\d])|(?:\d{1,2} ?)?\p{L}{3}[\p{L}\d]*(?:[ -]\p{L}{3}[\p{L}\d]*){0,3}/yu; found.lastIndex = at; const hit = found.exec(text); return hit && { start:at, end:found.lastIndex, tex:/^[A-Z]$/.test(hit[0]) ? hit[0] : `{${hit[0]}}`, name:true }; }

  /* What stands over an arrow: formulas where it has them, and words elsewhere. */
  function label(text) {
    let out = '', words = ''; const flush = () => { const plain = words.replace(/[\ue100-\ue1ff]/g, '').replace(/\s+/g, ' '); if (plain.trim()) out += /^[\s+,]+$/.test(plain) ? plain.replace(/,/g, '{,}') : `{${plain}}`; else out += plain && ' '; words = ''; };
    for (let at = 0; at < text.length;) { const found = !/[\p{L}\p{N}]/u.test(text[at - 1] || ' ') && substance(text, at); if (found && (found.certain || found.likely)) { flush(); out += found.tex; at = found.end; } else words += text[at++]; } flush(); return out.replace(/[[\]]/g, '').trim();
  }
  /* A whole reaction, from its first substance. "open" allows letters and names, for an arrow that was drawn. */
  function reaction(text, start, drawn) {
    let at = start, tex = '', arrows = 0, formulas = 0, open = drawn.length > 0;
    for (;;) {
      const found = substance(text, at), word = (!found || (!found.certain && !found.likely && !found.state)) && open ? named(text, at) : null, next = word && (!found || word.end > found.end) ? word : found; if (!next) break; if (next.certain || next.likely) formulas++; tex += next.tex; at = next.end;
      let ahead = skip(text, at); if (text[ahead] === '+') { const then = skip(text, ahead + 1); if (!substance(text, then) && !(open && named(text, then))) break; tex += ' + '; at = then; continue; }
      const typed = arrowAt(text, ahead), shape = text[ahead] === DRAWN ? drawn[text.charCodeAt(ahead + 1) - 0xe200] : undefined; if (!typed && shape === undefined) break; arrows++; tex += typed ? ` ${typed.tex} ` : ` ->${shape ? `[${label(shape)}]` : ''} `; at = typed ? typed.end : ahead + 2; ahead = skip(text, at);
      if (!substance(text, ahead) && !(open && named(text, ahead))) break; at = ahead;
    }
    return arrows && (formulas || open) ? { start, end:at, tex:tex.trim(), reaction:true } : null;
  }

  function findAll(text, drawn = []) {
    const found = []; for (let at = 0; at < text.length;) {
      const before = text[at - 1] || ' ', can = !/[\p{L}\p{N}\ue101-\ue104$\\]/u.test(before) && /[A-Z\d[(½–-]/.test(text[at]) && !(/\d/.test(text[at]) && /[.,]/.test(before) && /\d/.test(text[at - 2] || '')); let hit = null;
      if (can) { hit = reaction(text, at, drawn); if (hit && !drawn.length && !/[\d^]/.test(hit.tex)) hit = null; if (!hit) { const one = substance(text, at); if (one && (one.certain || one.likely)) { hit = one; if (!one.certain) hit.weak = true; } } }
      // A space inside a formula is a slip: nothing else puts two of them next to each other.
      const last = found.at(-1); if (hit && !hit.reaction && last && !last.reaction && !hit.lead && !hit.weak === !last.weak | hit.small && /^[ \u00a0]$/.test(text.slice(last.end, hit.start)) && !/[)^+-]$/.test(last.tex.replace(/\)$/, ''))) { last.tex += hit.tex; last.end = hit.end; at = hit.end; continue; }
      if (hit) { found.push(hit); at = hit.end; } else at++;
    }
    return found;
  }

  /* ---------- In a page ---------- */
  const valid = tex => { if (!root.katex) return true; try { root.katex.renderToString(tex, { throwOnError:true, strict:'ignore' }); return true; } catch (_) { return false; } };
  /* Turns the formulas inside an element into <span data-tex>. Returns how many there were. */
  function convert(body) {
    const document = body.ownerDocument, runs = []; for (const span of [...body.querySelectorAll('span:not([data-tex]):not([data-arrow])')]) span.replaceWith(...span.childNodes)
    const usable = node => node.nodeType === 3 || (node.nodeType === 1 && ((/^(sub|sup)$/.test(node.localName) && !node.children.length) || node.hasAttribute('data-arrow')));
    /* Where a run of text meets something else without a space between, a formula may go on in there, and only part of it would be found. */
    const meets = node => !!node && node.nodeType === 1 && !/^(br|img|input)$/.test(node.localName) && !/^(address|article|aside|blockquote|div|dl|figure|h[1-6]|hr|li|ol|p|pre|section|table|ul)$/.test(node.localName);
    const walk = element => { let run = []; const end = () => { if (run.some(node => node.nodeType === 1 || /[A-Z]/.test(node.data))) runs.push(run); run = []; }; for (const node of [...element.childNodes]) { if (usable(node)) { run.push(node); continue; } end(); if (node.nodeType === 1 && !/^(code|pre|a|kbd|samp|script|style|svg|math)$/.test(node.localName) && !node.hasAttribute('data-tex')) walk(node); } end(); }; walk(body);
    const read = run => { const drawn = []; const text = run.map(node => { if (node.nodeType === 3) return node.data.replace(/\s/g, ' '); if (node.hasAttribute('data-arrow')) { drawn.push(node.getAttribute('data-arrow')); return DRAWN + String.fromCharCode(0xe200 + drawn.length - 1); } return (node.localName === 'sub' ? LOW : HIGH) + node.textContent.trim() + END; }).join(''); const first = run[0].previousSibling, last = run.at(-1).nextSibling, open = meets(first) && /[\p{L}\p{N})\]]$/u.test(first.textContent), goesOn = meets(last) && /^[\p{L}\p{N}([+-]/u.test(last.textContent); return { run, text, found:findAll(text, drawn).filter(hit => !(open && hit.start === 0) && !(goesOn && hit.end === text.length)) }; };
    const pages = runs.map(read), sure = new Set(pages.flatMap(({ found }) => found.filter(hit => !hit.weak).map(hit => hit.tex))), chemical = sure.size >= 3 || pages.some(({ found }) => found.some(hit => hit.reaction)); let count = 0;
    for (const { run, text, found } of pages) {
      const good = found.filter(hit => (chemical || !hit.weak) && (chemical || sure.size > 1 || hit.reaction || /\ue101/.test(text.slice(hit.start, hit.end))) && valid(`\\ce{${hit.tex}}`)); if (!good.length && !run.some(node => node.nodeType === 1 && node.hasAttribute('data-arrow'))) continue;
      const parts = [], plain = piece => { for (const [, low, high, drawn, words] of piece.matchAll(new RegExp(`${LOW}([^${END}]*)${END}|${HIGH}([^${END}]*)${END}|${DRAWN}(.)|([^${LOW}${HIGH}${DRAWN}]+)`, 'g'))) { if (words) parts.push(words); else if (drawn) parts.push(' → '); else { const tag = document.createElement(low !== undefined ? 'sub' : 'sup'); tag.textContent = low ?? high; parts.push(tag); } } };
      const only = good.length === 1 && good[0].reaction && !(text.slice(0, good[0].start) + text.slice(good[0].end)).trim() && run.length === run[0].parentNode.childNodes.length && run[0].parentNode.localName === 'p'; let at = 0;
      for (const hit of good) { plain(text.slice(at, hit.start)); const span = document.createElement('span'), tex = `\\ce{${hit.tex}}`; span.setAttribute('data-tex', tex); if (only) span.setAttribute('data-display', ''); span.textContent = tex; parts.push(span); at = hit.end; count++; } plain(text.slice(at));
      run[0].before(...parts); for (const node of run) node.remove();
    }
    return count;
  }
  /* The same marks for text that is not on a page yet: what the PDF reader puts over a drawn arrow. */
  const mark = (text, place) => place === 'sub' ? text.trim().replace(/^(.*?)([.,;:]?)$/, `${LOW}$1${END}$2`) : place === 'sup' ? HIGH + text + END : text;
  root.ChemistryImport = Object.freeze({ convert, find:findAll, mark });
})(globalThis);
