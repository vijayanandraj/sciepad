/* Reads a PDF into plain HTML for import-html.js. A PDF only says where each piece of text is drawn, so paragraphs, headings,
   lists, tables and columns are worked out from sizes and positions. Formulas and drawings cannot be read back; they are cut
   out of the page as pictures. pdf.js reads the file on this device; nothing is uploaded.
   All positions are in points from the top left of the page. */
(function (root) {
  'use strict';
  class ImportError extends Error {}
  const escapeHtml = text => String(text).replace(/[&<>"]/g, c => ({ '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;' })[c]);
  const median = list => { const sorted = [...list].sort((a, b) => a - b); return sorted.length ? sorted[sorted.length >> 1] : 0; }, sum = list => list.reduce((total, n) => total + n, 0);
  const MATH_FONT = /^(CMMI|CMSY|CMEX|CMBSY|CMMIB|MSAM|MSBM|EUFM|EUSM|LMMath|LatinModernMath|STIX(Two)?Math|XITSMath|TeXGyre\w*Math|CambriaMath|Cambria-?Math|KaTeX_|MathJax_|MTMI|MTSY|MTEX|RMTMI|txmi|txsy|txex|pxmi|pxsy|Asana-?Math|NewCMMath|Symbol(MT)?$)/i;
  const MONO_FONT = /mono|courier|consol|menlo|typewriter|CMTT|LMMono|inconsolata|source ?code|fira ?code/i;
  // What fonts of signs put in place of letters.
  const SYMBOL = { 0xae:'→', 0xde:'⇒', 0xab:'↔', 0xac:'←', 0xb0:'°', 0xb1:'±', 0xb4:'×', 0xd7:'⋅', 0xb7:'•', 0xa3:'≤', 0xb3:'≥', 0xb9:'≠', 0xbb:'≈', 0xa5:'∞', 0xb6:'∂', 0xd1:'∇', 0xe5:'∑', 0xf2:'∫', 0xd6:'√', 0xce:'∈', 0x44:'Δ', 0x46:'Φ', 0x47:'Γ', 0x4c:'Λ', 0x50:'Π', 0x51:'Θ', 0x53:'Σ', 0x57:'Ω', 0x59:'Ψ', 0x2d:'−', 0x2b:'+', 0x3d:'=', 0x28:'(', 0x29:')' }, WINGDINGS = { 0xe0:'→', 0xe8:'→', 0xdf:'←', 0xf0:'⇒', 0xf3:'↔', 0xa7:'▪', 0xd8:'➢', 0x76:'❖', 0xfc:'✓', 0x6c:'●', 0x6e:'■', 0xa8:'□' };
  [...'αβχδεφγηιϕκλμνοπθρστυϖωξψζ'].forEach((letter, i) => { SYMBOL[0x61 + i] = letter; });
  const named = (text, title) => text.replace(/[\uf020-\uf0ff]/g, sign => (/wingdings|webdings/i.test(title) ? WINGDINGS : SYMBOL)[sign.charCodeAt(0) & 0xff] || sign);
  // The font for large signs in LaTeX has letters where its sums and integrals are. Its other signs are pieces of brackets.
  const LARGE = { P:'∑', X:'∑', Q:'∏', Y:'∏', R:'∫', Z:'∫', S:'⋃', '[':'⋃', T:'⋂', '\\':'⋂' }, large = text => text.trim().replace(/[^∑∏∫⋃⋂]/g, sign => LARGE[sign] || '\ufffd');
  const LABEL = /^(\(?)([A-Z]|[IVX]{1,5}|[a-h]|[ivx]{1,5}|\d{1,2})([.)])$/;
  const MARKS = /^\[\d+(\.\d+)? ?marks?\]$/i, BULLET = /^[•●○◦▪■□‣⁃∙·–—\-➢❖✓●■\uf0b7\uf0a7\uf0d8\uf076]$/, NUMBER = /^(\(?)(\d{1,3}|[a-z]|[ivx]{1,5})([.)])$/;

  /* ---------- What is on a page ---------- */
  const multiply = (a, b) => [a[0] * b[0] + a[2] * b[1], a[1] * b[0] + a[3] * b[1], a[0] * b[2] + a[2] * b[3], a[1] * b[2] + a[3] * b[3], a[0] * b[4] + a[2] * b[5] + a[4], a[1] * b[4] + a[3] * b[5] + a[5]];
  function boxOf(matrix, [x0, y0, x1, y1]) { const points = [[x0, y0], [x1, y0], [x0, y1], [x1, y1]].map(([x, y]) => [matrix[0] * x + matrix[2] * y + matrix[4], matrix[1] * x + matrix[3] * y + matrix[5]]), xs = points.map(p => p[0]), ys = points.map(p => p[1]); return { x0:Math.min(...xs), y0:Math.min(...ys), x1:Math.max(...xs), y1:Math.max(...ys) }; }
  /* Everything drawn that is not text: pictures, lines, boxes, dots, and shapes with curves or slanted lines. */
  function shapes(operators, OPS, start) {
    const out = [], stack = [], hidden = new Set([OPS.endPath, OPS.clip, OPS.eoClip]), cut = (box, by) => by ? { x0:Math.max(box.x0, by.x0), y0:Math.max(box.y0, by.y0), x1:Math.min(box.x1, by.x1), y1:Math.min(box.y1, by.y1) } : box; let matrix = start, clip = null, clipping = false;
    operators.fnArray.forEach((fn, i) => {
      const args = operators.argsArray[i];
      if (fn === OPS.save) stack.push([matrix, clip]); else if (fn === OPS.restore) [matrix, clip] = stack.pop() || [start, null]; else if (fn === OPS.clip || fn === OPS.eoClip) clipping = true; else if (fn === OPS.transform) matrix = multiply(matrix, args);
      else if (fn === OPS.paintFormXObjectBegin) { stack.push([matrix, clip]); if (args[0]) matrix = multiply(matrix, args[0]); } else if (fn === OPS.paintFormXObjectEnd) [matrix, clip] = stack.pop() || [start, null];
      else if ([OPS.paintImageXObject, OPS.paintInlineImageXObject, OPS.paintImageMaskXObject].includes(fn)) out.push({ ...cut(boxOf(matrix, [0, 0, 1, 1]), clip), kind:'image' });
      if (fn === OPS.constructPath && args[2] && clipping) { clip = cut(boxOf(matrix, args[2]), clip); clipping = false; }
      if (fn === OPS.constructPath && args[2] && !hidden.has(args[0])) {
        const box = cut(boxOf(matrix, args[2]), clip), data = args[1][0], width = box.x1 - box.x0, height = box.y1 - box.y0; if (!data || !Number.isFinite(width + height) || width < 0 || height < 0) return; let curved = false, slanted = false, x = 0, y = 0;
        for (let at = 0; at < data.length;) { const op = data[at++], size = [2, 2, 6, 4, 0][op]; if (size === undefined) break; if (op === 2 || op === 3) curved = true; if (size) { const nx = data[at + size - 2], ny = data[at + size - 1]; if (op === 1 && Math.abs(nx - x) > .6 && Math.abs(ny - y) > .6) slanted = true; x = nx; y = ny; at += size; } }
        out.push({ ...box, kind:curved && width > 1.5 && width < 8 && Math.abs(width - height) < 1 ? 'dot' : curved || slanted ? 'shape' : width < 2.5 || height < 2.5 ? 'rule' : 'box' });
      }
    });
    return out;
  }
  async function readPage(page, pdfjs) {
    const view = page.getViewport({ scale:1 }), [content, operators, notes] = await Promise.all([page.getTextContent(), page.getOperatorList(), page.getAnnotations().catch(() => [])]), fonts = new Map(), items = []; let space = false;
    const font = name => { if (!fonts.has(name)) { let found = null; try { found = page.commonObjs.has(name) ? page.commonObjs.get(name) : null; } catch (_) {} const title = (found?.name || '').replace(/^[A-Z]{6}\+/, ''); fonts.set(name, { bold:!!(found?.bold || found?.black) || /bold|black|heavy|demi|medi(?!um)|^CMBX|^CMSSBX|^LMRoman\w*-Bold/i.test(title), italic:!!found?.italic || /ital|obli|^CMTI|^CMMI|^CMSL|^KaTeX_Math/i.test(title), mono:MONO_FONT.test(title) && !/^KaTeX/.test(title) || (content.styles[name]?.fontFamily === 'monospace' && !title), math:MATH_FONT.test(title), roman:/^(CMR|SFRM)\d/.test(title), ex:/^(CMEX|txex|pxex|MTEX)/i.test(title), face:/^(MSBM|KaTeX_AMS)/i.test(title) ? 'mathbb' : /^(CMSY|CMBSY|KaTeX_Cal|txsy|pxsy|MTSY)/i.test(title) ? 'mathcal' : /^(EUFM|KaTeX_Frak)/i.test(title) ? 'mathfrak' : '', title }); } return fonts.get(name); };
    const links = notes.filter(note => note.subtype === 'Link' && /^(https?|mailto):/i.test(note.url || '')).map(note => ({ url:note.url, ...boxOf(view.transform, note.rect) }));
    for (const item of content.items) {
      if (item.str === undefined) continue; if (!item.str.trim()) { space = true; continue; } const at = multiply(view.transform, item.transform), size = Math.hypot(at[2], at[3]); if (Math.abs(Math.atan2(at[1], at[0])) > .1 || !size) continue; // text up the side of a page, such as a stamp
      const text = (font(item.fontName).ex ? large(item.str) : named(item.str, font(item.fontName).title)).replace(/[\ufb00-\ufb06]/g, sign => sign.normalize('NFKC')).replace(/\u00ad/g, '-'), x0 = at[4], x1 = x0 + item.width, middle = (x0 + x1) / 2, link = links.find(box => middle > box.x0 && middle < box.x1 && at[5] > box.y0 - 1 && at[5] < box.y1 + 2 && x1 - x0 < (box.x1 - box.x0) * 1.25);
      // The root sign of LaTeX hangs from its place on the page instead of standing on it.
      const hangs = text.trim() === '√' && /^(CMSY|CMEX|txsy|pxsy|MTSY)/i.test(font(item.fontName).title) ? size * .8 : 0;
      items.push({ text, x0, x1, y:at[5] + hangs, size, ...font(item.fontName), space, href:link?.url || null }); space = false;
    }
    return { width:view.width, height:view.height, items, shapes:shapes(operators, pdfjs.OPS, view.transform) };
  }

  /* ---------- Figures ---------- */
  const near = (a, b, by) => a.x0 < b.x1 + by && b.x0 < a.x1 + by && a.y0 < b.y1 + by && b.y0 < a.y1 + by, grow = (a, b) => { a.x0 = Math.min(a.x0, b.x0); a.y0 = Math.min(a.y0, b.y0); a.x1 = Math.max(a.x1, b.x1); a.y1 = Math.max(a.y1, b.y1); };
  const area = box => (box.x1 - box.x0) * (box.y1 - box.y0);
  function figures(page) {
    const whole = page.width * page.height, groups = []; // a picture behind the whole page is a scan or a background
    for (const shape of page.shapes) if (shape.kind === 'image' ? area(shape) > 60 && (area(shape) < whole * .8 || !page.items.length) : shape.kind === 'shape' && area(shape) < whole * .8) {
      let into = { x0:shape.x0, y0:shape.y0, x1:shape.x1, y1:shape.y1, images:+(shape.kind === 'image'), lines:+(shape.kind === 'shape') }; for (let i = groups.length - 1; i >= 0; i--) if (near(groups[i], into, 9)) { const [old] = groups.splice(i, 1); grow(into, old); into.images += old.images; into.lines += old.lines; i = groups.length; } groups.push(into);
    }
    const found = groups.filter(box => (box.images && box.x1 - box.x0 > 20 && box.y1 - box.y0 > 14) || (box.lines >= 4 && box.x1 - box.x0 > 24 && box.y1 - box.y0 > 20));
    for (let round = 0; round < 3; round++) for (const figure of found) for (const shape of page.shapes) if ((shape.kind === 'box' || shape.kind === 'rule') && figure.lines >= 4 && near(figure, shape, 3) && area(shape) < whole * .6 && shape.x1 - shape.x0 < page.width * .9) grow(figure, shape);
    // Names beside an axis are part of the figure, and so is all the text inside it.
    for (const figure of found) if (figure.lines >= 4) for (const item of page.items) { const middle = item.y - item.size * .3, beside = middle > figure.y0 && middle < figure.y1 && item.text.length < 14 && item.x0 < figure.x1 + 12 && item.x1 > figure.x0 - 12, below = (item.text.length < 8 && /\d/.test(item.text) || (item.text.length < 30 && !/^(fig|tab|source|scheme|chart)/i.test(item.text) && !page.items.some(other => other !== item && Math.abs(other.y - item.y) < 3 && near({ x0:other.x0, x1:other.x1, y0:0, y1:1 }, { x0:figure.x0, x1:figure.x1, y0:0, y1:1 }, 0)))) && item.x0 > figure.x0 - 8 && item.x1 < figure.x1 + 8 && item.y - item.size < figure.y1 + 8 && item.y > figure.y1; if (beside || below) grow(figure, { x0:item.x0, x1:item.x1, y0:item.y - item.size * .8, y1:item.y + item.size * .25 }); }
    for (let i = found.length - 1; i > 0; i--) { const other = found.slice(0, i).find(box => near(box, found[i], 0)); if (other) { grow(other, found[i]); found.splice(i, 1); } }
    return found;
  }

  /* ---------- Lines and columns ---------- */
  /* Joins pieces of text that stand on one line, and splits the line where there is a wide gap. */
  function segments(items) {
    const rows = []; const usual = median(items.map(item => item.size));
    const tiny = item => item.text.trim() === '√' || (item.size < usual * .8 && item.text.trim().length < 4);
    const into = (row, item) => { if (row) { row.items.push(item); row.size = Math.max(row.size, item.size); } else rows.push({ y:item.y, size:item.size, items:[item] }); }, beside = (row, item, by) => row.items.some(other => item.x0 - other.x1 < row.size * by && other.x0 - item.x1 < row.size * by);
    const same = item => rows.findLast(row => Math.abs(row.y - item.y) < .18 * Math.min(row.size, item.size)), order = [...items].sort((a, b) => a.y - b.y || a.x0 - b.x0); let small = []; for (const item of order) if (item.size > usual * .85 && !tiny(item)) into(same(item), item); else small.push(item);
    /* A raised or lowered piece goes with the text it touches, before any line that only has the same height. What touches it in turn
       can only follow once it is in place, so this goes on for as long as something fits. */
    const touching = item => rows.find(row => item.size < row.size * .87 && item.y > row.y - row.size * .75 && item.y < row.y + row.size * .45 && beside(row, item, .35)), loose = item => tiny(item) && rows.find(row => row.size > usual * .85 && item.y > row.y - row.size && item.y < row.y + row.size * .6 && beside(row, item, 1.2));
    const settle = find => { for (let more = true; more;) { more = false; small = small.filter(item => { const row = find(item); if (!row) return true; into(row, item); more = true; return false; }); } }; settle(touching); settle(loose);
    // What is left is small text of its own, such as what stands over an arrow. Its largest pieces come first, and the rest follow them.
    while (small.length) { const largest = Math.max(...small.map(item => item.size)), now = small.filter(item => item.size > largest * .87); small = small.filter(item => !now.includes(item)); for (const item of now) into(same(item), item); settle(touching); }
    return rows.flatMap(row => {
      const out = []; for (const item of row.items.sort((a, b) => a.x0 - b.x0)) { const last = out.at(-1); if (last && item.x0 - last.x1 < row.size * .95) { last.items.push(item); last.x1 = Math.max(last.x1, item.x1); } else out.push({ y:row.y, size:row.size, x0:item.x0, x1:item.x1, items:[item] }); }
      for (const part of out) { const sizes = new Map(); for (const item of part.items) sizes.set(item.size, (sizes.get(item.size) || 0) + item.text.length); part.size = [...sizes].sort((a, b) => b[1] - a[1])[0][0]; const main = part.items.filter(item => Math.abs(item.size - part.size) < .3); part.y = main[0].y; }
      return out;
    });
  }
  const plain = part => part.items ? part.items.map((item, i) => (i && (item.space || item.x0 - part.items[i - 1].x1 > part.size * .15) && !part.items[i - 1].text.endsWith(' ') ? ' ' : '') + item.text).join('').replace(/\s+/g, ' ').trim() : '';
  /* Puts the lines in reading order: across the page, or down each column where there are columns. Returns groups of lines. */
  function columns(parts, depth = 0) {
    const text = parts.filter(part => part.items), x0 = Math.min(...parts.map(part => part.x0)), x1 = Math.max(...parts.map(part => part.x1)), width = x1 - x0; let best = null;
    const prose = side => { const lines = side.filter(part => part.items); return lines.length >= 4 && median(lines.map(part => plain(part).length)) >= 16; };
    if (text.length >= 8 && depth < 3) for (let x = x0 + width * .2; x < x1 - width * .2; x += 2) { const crossing = parts.filter(part => part.x0 < x - 1 && part.x1 > x + 1).length; if (!best || crossing < best.crossing) best = { x, end:x, crossing }; else if (crossing === best.crossing && x - best.end < 2.1) best.end = x; }
    if (best) {
      const x = (best.x + best.end) / 2, left = parts.filter(part => part.x1 <= x + 1), right = parts.filter(part => part.x0 >= x - 1), low = side => Math.min(...side.map(part => part.y)), high = side => Math.max(...side.map(part => part.y));
      if (prose(left) && prose(right) && best.crossing <= Math.min(left.length, right.length) * .6 && Math.min(high(left), high(right)) - Math.max(low(left), low(right)) > Math.min(high(left) - low(left), high(right) - low(right)) * .5) {
        // Lines that run across both columns, such as a title, come between what is above and below them.
        const out = [], across = parts.filter(part => !left.includes(part) && !right.includes(part)).sort((a, b) => a.y - b.y); let from = -Infinity;
        const between = to => { for (const side of [left, right]) { const some = side.filter(part => part.y > from && part.y <= to); if (some.length) out.push(...columns(some, depth + 1)); } };
        let run = []; for (const part of across) { if ([...left, ...right].some(other => other.y > from && other.y <= part.y)) { if (run.length) { out.push(run); run = []; } between(part.y); } run.push(part); from = part.y; } if (run.length) out.push(run); between(Infinity); return out;
      }
    }
    return [parts];
  }
  function rowsOf(group) {
    const rows = []; for (const part of [...group].sort((a, b) => a.y - b.y || a.x0 - b.x0)) { const last = rows.at(-1); if (part.items && last?.cells && Math.abs(last.y - part.y) < .2 * Math.min(last.size, part.size)) { last.cells.push(part); last.cells.sort((a, b) => a.x0 - b.x0); last.size = Math.max(last.size, part.size); } else rows.push(part.items ? { y:part.y, size:part.size, cells:[part] } : part.grid ? { y:part.y, grid:part.grid } : { y:part.y, figure:part }); }
    for (const row of rows) if (row.cells) {
      const last = plain(row.cells.at(-1)); if (row.cells.length > 1 && MARKS.test(last)) { const mark = row.cells.pop(); mark.items[0] = { ...mark.items[0], space:true }; row.cells.at(-1).items.push(...mark.items); } // marks at the edge belong to their question
      const first = row.cells[0], lead = plain(first); if (row.cells.length > 1 && (BULLET.test(lead) || NUMBER.test(lead) || LABEL.test(lead) || lead === 'o')) { row.lead = lead; row.leadX = first.x0; row.cells.shift(); }
      else { const split = /^(\S+)\s+\S/.exec(plain(first)), sign = split?.[1]; if (sign && (BULLET.test(sign) || NUMBER.test(sign) || (LABEL.test(sign) && !/^[A-Z]\.$/.test(sign)))) { const [item, ...rest] = first.items, tail = item.text.trimStart().slice(sign.length).trimStart(); if (item.text.trimStart().startsWith(sign)) { row.lead = sign; row.leadX = first.x0; const share = 1 - tail.length / Math.max(1, item.text.length), items = [...(tail ? [{ ...item, text:tail, x0:item.x0 + (item.x1 - item.x0) * share }] : []), ...rest]; if (items.length) row.cells[0] = { ...first, items, x0:items[0].x0 }; else { row.lead = null; } } } }
      row.x0 = row.cells[0].x0; row.x1 = Math.max(...row.cells.map(cell => cell.x1)); row.text = row.cells.map(plain).join(' ');
      const letters = row.cells.flatMap(cell => cell.items), count = list => sum(list.map(item => item.text.replace(/\s/g, '').length)), all = count(letters); row.bold = count(letters.filter(item => item.bold)) > all * .9; row.mono = count(letters.filter(item => item.mono)) > all * .9;
      row.sums = count(letters.filter(item => item.math)) / all; row.words = letters.filter(item => !item.math || /^[A-Za-z]{4,}/.test(item.text)).flatMap(item => item.text.match(/\p{L}{3,}/gu) || []).length;
    }
    return rows;
  }

  /* ---------- Tables ---------- */
  function tableAt(rows, i, page, width) {
    const multi = row => row?.cells?.length > 1 && !row.lead; if (!multi(rows[i])) return null; let end = i;
    for (let j = i + 1; j < rows.length && rows[j].cells && !rows[j].lead; j++) { const gap = rows[j].y - rows[j - 1].y; if (gap > rows[j].size * 3.6) break; if (multi(rows[j])) end = j; else if (j - end > 2 || rows[j].x1 - rows[j].x0 > width * .65) break; }
    // The last cell of a table may go on below its row.
    while (rows[end + 1]?.cells && !rows[end + 1].lead && rows[end + 1].cells.length === 1 && rows[end + 1].x0 > rows[i].x0 + 20 && rows[end + 1].y - rows[end].y < rows[end].size * 1.4) end++;
    const used = rows.slice(i, end + 1), several = used.filter(multi); if (several.length < 2) return null; const spans = [];
    // The fullest rows say where the columns are. A heading over several columns says nothing about them.
    for (const cell of [...several].sort((a, b) => b.cells.length - a.cells.length).flatMap(row => row.cells)) { const hit = spans.filter(span => cell.x0 < span.x1 + 1 && span.x0 < cell.x1 + 1); if (hit.length > 1) continue; const made = { x0:Math.min(cell.x0, ...hit.map(span => span.x0)), x1:Math.max(cell.x1, ...hit.map(span => span.x1)) }; for (const span of hit) spans.splice(spans.indexOf(span), 1); spans.push(made); }
    const lined = (list, of) => list.filter(cell => list.filter(other => Math.abs(of(other) - of(cell)) < 2.5).length > list.length / 2).length, even = sum(spans.map(span => { const list = several.flatMap(row => row.cells).filter(cell => cell.x0 < span.x1 && cell.x1 > span.x0); return Math.max(lined(list, cell => cell.x0), lined(list, cell => cell.x1), lined(list, cell => (cell.x0 + cell.x1) / 2)); })) / sum(several.map(row => row.cells.length));
    spans.sort((a, b) => a.x0 - b.x0); const top = used[0].y - used[0].size, bottom = used.at(-1).y, left = Math.min(...used.map(row => row.x0)), right = Math.max(...used.map(row => row.x1)); if (spans.length < 2 || several.length < used.length * .4) return null;
    const lines = page.shapes.filter(shape => (shape.kind === 'rule' || shape.kind === 'box') && shape.y0 > top - 14 && shape.y0 < bottom + 20 && shape.x1 > left && shape.x0 < right), levels = new Map(); for (const line of lines) for (const y of line.kind === 'rule' ? (line.x1 - line.x0 > 8 ? [line.y0] : []) : [line.y0, line.y1]) { const key = [...levels.keys()].find(level => Math.abs(level - y) < 2.6) ?? y; levels.set(key, (levels.get(key) || 0) + line.x1 - line.x0); }
    const ruled = [...levels].filter(([, length]) => length > (right - left) * .5).map(([y]) => y).sort((a, b) => a - b); if (several.length < 3 && spans.length < 3 && ruled.length < 2) return null; if (!ruled.length && even < .7) return null;
    // Lines of text that belong to one row: between two rules, or closer together than the rows are.
    // Two rows of numbers are never one row. Where such rows have no line between them, the lines only divide the table into parts.
    const numbers = row => row.cells.slice(1).filter(cell => /^[\d.,%$€£−+-]+$/.test(plain(cell).replace(/\s/g, ''))).length, whole = (row, first) => row.cells.length >= first.cells.length && row.cells[0].x0 < first.cells[0].x1 && first.cells[0].x0 < row.cells[0].x1 && numbers(row) > 0 && numbers(first) > 0;
    const parts = used.some((row, n) => n && whole(row, used[n - 1]) && !ruled.some(y => y > used[n - 1].y - 1 && y < row.y - row.size * .3));
    const groups = [], gaps = used.slice(1).map((row, n) => row.y - used[n].y), tight = Math.min(...gaps), loose = gaps.length > 1 && tight < used[0].size * 1.4 && Math.max(...gaps) > tight * 1.25, boxed = parts ? false : ruled.length >= 4 ? ruled.length >= several.length * .4 : ruled.length === 3 && several.length === 2; // three lines are the usual top, heading and bottom
    used.forEach((row, n) => { const last = groups.at(-1), same = last && !whole(row, last[0]) && (boxed ? !ruled.some(y => y > last.at(-1).y - 1 && y < row.y - row.size * .3) : row.cells.length < spans.length && ((loose && gaps[n - 1] < tight * 1.12) || (!loose && row.x0 > spans[0].x1 && gaps[n - 1] < row.size * 1.4))); if (same) last.push(row); else groups.push([row]); });
    if (groups.length < 2) return null; const grid = groups.map(group => { const cells = spans.map(() => []); for (const row of group) for (const cell of row.cells) { const middle = (cell.x0 + cell.x1) / 2; let at = spans.findIndex(span => cell.x0 < span.x1 && cell.x1 > span.x0); if (at < 0) at = spans.reduce((closest, span, n) => Math.abs((span.x0 + span.x1) / 2 - middle) < Math.abs((spans[closest].x0 + spans[closest].x1) / 2 - middle) ? n : closest, 0); cells[at].push(cell); } return cells; });
    const bold = row => row.cells.every(cell => cell.items.every(item => item.bold)), heading = (groups[0].every(bold) && !groups.slice(1).every(group => group.every(bold))) || (ruled.length >= 3 && !boxed && ruled[0] < groups[0][0].y && ruled[1] > groups[0].at(-1).y - 1 && ruled[1] < groups[1][0].y);
    const spread = list => Math.max(...list) - Math.min(...list), align = spans.map((_, c) => { const cells = grid.slice(heading ? 1 : 0).map(row => row[c][0]).filter(Boolean); if (cells.length < 2) return ''; const l = spread(cells.map(cell => cell.x0)), r = spread(cells.map(cell => cell.x1)), m = spread(cells.map(cell => cell.x0 + cell.x1)) / 2; return l < 2 ? '' : r < 2 ? 'right' : m < 2 ? 'center' : ''; });
    return { end, rows:grid, heading, align };
  }

  /* ---------- Paragraphs ---------- */
  const value = (text, like) => /^\d+$/.test(text) ? Number(text) : like === 'roman' ? ['i', 'ii', 'iii', 'iv', 'v', 'vi', 'vii', 'viii', 'ix', 'x', 'xi', 'xii'].indexOf(text) + 1 : text.length === 1 ? text.charCodeAt(0) - 96 : 0;
  /* A table as something that stands on the page, with the lines in each of its cells. */
  const standing = grid => ({ grid, x0:grid.x0, x1:grid.x1, y0:grid.y0, y1:grid.y1, y:grid.y1 }), within = (cell, page) => rowsOf([...arrows(segments(cell.items), page), ...cell.figures.map(box => ({ ...box, y:box.y1 })), ...cell.grids.map(standing)]);
  /* An arrow that is drawn between two pieces of text joins them, together with what stands over it. */
  function arrows(parts, page) {
    for (const shape of page.shapes) {
      const middle = (shape.y0 + shape.y1) / 2, width = shape.x1 - shape.x0; if (!/^(shape|rule)$/.test(shape.kind) || width < 18 || width > 220 || shape.y1 - shape.y0 > 11 || (shape.kind === 'rule' && !page.shapes.some(head => head.kind === 'shape' && head.x1 - head.x0 < 12 && Math.abs((head.y0 + head.y1) / 2 - middle) < 2 && Math.abs(head.x1 - shape.x1) < 8))) continue;
      const text = parts.filter(part => part.items), level = part => middle < part.y + 1 && middle > part.y - part.size, left = text.filter(part => level(part) && part.x1 < shape.x0 + 4 && shape.x0 - part.x1 < 45).sort((a, b) => b.x1 - a.x1)[0], right = text.filter(part => level(part) && part.x0 > shape.x1 - 4 && part.x0 - shape.x1 < 45).sort((a, b) => a.x0 - b.x0)[0]; if (!left) continue;
      const over = text.filter(part => part !== left && part !== right && (part.x0 + part.x1) / 2 > shape.x0 - 4 && (part.x0 + part.x1) / 2 < shape.x1 + 4 && part.y < middle + 2 && part.y > middle - part.size * 1.6 && part.x1 - part.x0 < width * 1.4).sort((a, b) => a.y - b.y || a.x0 - b.x0), said = over.map(part => part.items.map((item, i) => (i && (item.space || item.x0 - part.items[i - 1].x1 > part.size * .15) ? ' ' : '') + ChemistryImport.mark(item.text, item.size < part.size * .87 ? item.y < part.y - part.size * .12 ? 'sup' : 'sub' : '')).join('')).join(' ').trim();
      const arrow = { ...left.items[0], text:'→', arrow:said, x0:shape.x0, x1:shape.x1, y:left.y, size:left.size, bold:false, italic:false, math:false, href:null, space:true }; left.items.push(arrow); if (right) left.items.push({ ...right.items[0], space:true }, ...right.items.slice(1)); left.x1 = right ? right.x1 : shape.x1; parts = parts.filter(part => part !== right && !over.includes(part));
    }
    return parts;
  }
  /* Turns pages into { html, crops }: each crop is a part of a page to cut out as a picture, where "picture:n" stands. */
  function arrange(pages) {
    const sizes = new Map(), blocks = [], crops = []; for (const page of pages) for (const item of page.items) { const size = Math.round(item.size * 2) / 2; sizes.set(size, (sizes.get(size) || 0) + item.text.length); } const body = [...sizes].sort((a, b) => b[1] - a[1])[0]?.[0] || 11;
    // Computer Modern is the font of the text in some documents, and only of the formulas in others.
    const all = pages.flatMap(page => page.items), letters = list => sum(list.map(item => item.text.length)); if (letters(all.filter(item => item.roman)) < letters(all) * .2) for (const item of all) if (item.roman) item.math = true;
    const sheets = pages.map(page => { const drawn = figures(page), inside = item => drawn.some(box => (item.x0 + item.x1) / 2 > box.x0 - 1 && (item.x0 + item.x1) / 2 < box.x1 + 1 && item.y - item.size * .3 > box.y0 - 1 && item.y - item.size * .3 < box.y1 + 1), whole = PdfGrid.fill({ ...page, items:page.items.filter(item => !inside(item)), shapes:page.shapes.filter(shape => !drawn.some(box => box.lines >= 4 && near(box, shape, 0))) }, drawn); return { page, drawn:whole.figures, parts:[...arrows(segments(whole.items), page), ...whole.grids.map(standing)], grids:whole.grids }; }), exams = PdfGrid.exams(sheets.flatMap(sheet => sheet.grids));
    /* Lines that come back at the top or bottom of other pages, and page numbers. */
    // They stand apart from the text, which may reach as far up or down the page as they do.
    for (const sheet of sheets) {
      const lines = sheet.parts.map(part => part.items ? part : { y:part.y0, size:body }).sort((a, b) => a.y - b.y), { height } = sheet.page; let top = -1, bottom = Infinity;
      for (let i = 1; i < lines.length; i++) { const apart = lines[i].y - lines[i - 1].y > lines[i].size * 1.5; if (apart && lines[i - 1].y < height * .1) top = lines[i - 1].y; if (apart && bottom === Infinity && lines[i].y > height * .9) bottom = lines[i].y; } sheet.edge = part => part.y <= top || part.y >= bottom;
    }
    const repeated = new Map(), edge = (sheet, part) => sheet.edge(part), keyOf = part => plain(part).replace(/\d+/g, '#').toLowerCase(); for (const sheet of sheets) for (const key of new Set(sheet.parts.filter(part => edge(sheet, part)).map(keyOf))) repeated.set(key, (repeated.get(key) || 0) + 1);
    const numbers = /^(page )?[-–—|]?\s*(\d{1,4}|[ivxlc]{1,7})\s*[-–—|]?(\s*(of|\/)\s*\d{1,4})?$/i;
    // A long note that is on every page says something, so it is kept once.
    const notes = sheets.at(-1).parts.filter(part => part.items && edge(sheets.at(-1), part) && plain(part).split(" ").length > 8 && pages.length > 1 && repeated.get(keyOf(part)) > 1);
    const ends = notes.length ? sheets.at(-1).parts.filter(part => part.items && edge(sheets.at(-1), part) && part.y > sheets.at(-1).page.height * .5 && repeated.get(keyOf(part)) > 1 && !numbers.test(plain(part)) && !/:\/\/|\d\/\d/.test(plain(part))) : [];
    for (const sheet of sheets) sheet.parts = sheet.parts.filter(part => ends.includes(part) || !edge(sheet, part) || !(numbers.test(plain(part)) || (pages.length > 1 && repeated.get(keyOf(part)) >= Math.max(2, pages.length * .25))));
    const flows = []; sheets.forEach((sheet, n) => { const parts = [...sheet.parts, ...sheet.drawn.map(box => ({ ...box, y:box.y1 }))]; if (parts.length) for (const group of columns(parts)) flows.push({ page:sheet.page, number:n, rows:rowsOf(group), dots:sheet.page.shapes.filter(shape => shape.kind === 'dot') }); });
    const inner = rows => rows.flatMap(row => row.grid ? row.grid.cells.flatMap(cell => inner(cell.rows)) : [row]), lay = (grid, page) => { for (const cell of grid.cells) { cell.rows = within(cell, page); cell.grids.forEach(one => lay(one, page)); } }; for (const { rows, page } of flows) for (const row of rows) if (row.grid) lay(row.grid, page); const spread = flows.map(flow => ({ ...flow, rows:inner(flow.rows) }));
    const leads = [], known = new Set(), spoken = new Set(all.flatMap(item => item.text.toLowerCase().replace(/^\p{L}+|\p{L}+-$/gu, '').match(/\p{L}+/gu) || [])); for (const { rows } of spread) rows.forEach((row, i) => { const before = rows[i - 1]; if (row.cells && before?.cells && Math.abs(row.size - before.size) < .3) { const gap = (row.y - before.y) / row.size; if (gap > .8 && gap < 3) leads.push(gap); } for (const [word] of (row.text || '').matchAll(/\p{L}+-\p{L}+/gu)) known.add(word.toLowerCase()); }); const lead = median(leads) || 1.25;
    const larger = [...new Set(spread.flatMap(({ rows }) => rows.filter(row => row.cells?.length && row.size > body * 1.09 && /\p{L}/u.test(row.text) && row.text.length < 200).map(row => Math.round(row.size))))].sort((a, b) => b - a), first = Math.max(0, ...spread.filter(flow => flow.number === 0).flatMap(({ rows }) => rows.filter(row => row.cells && /\p{L}{3}/u.test(row.text)).map(row => Math.round(row.size)))); // nothing later is larger than a title on the first page
    if (first > body * 1.25) while (larger[0] > first) larger.shift(); larger.length = Math.min(larger.length, 4);

    let question = null; const keep = block => { block.question = question; blocks.push(block); };
    const crop = (page, number, box, name) => { const more = box.images && !box.lines ? 0 : 3; crops.push({ page:number, x0:Math.max(0, box.x0 - more), y0:Math.max(0, box.y0 - more), x1:Math.min(page.width, box.x1 + more), y1:Math.min(page.height, box.y1 + more) }); keep({ kind:'picture', index:crops.length - 1, width:box.x1 - box.x0 + more * 2, name }); };
    let open = null, lists = []; const shut = () => { open = null; }, put = (kind, more) => { open = { kind, rows:[], ...more }; keep(open); return open; };
    const run = ({ page, number, rows, dots, cell }) => {
      const text = rows.filter(row => row.cells), ends = text.map(row => row.x1).sort((a, b) => a - b), right = ends[Math.floor(ends.length * .92)] ?? 0, left = Math.min(...text.map(row => row.leadX ?? row.x0)); let last = null, opening = true, counted = 0;
      /* Where full lines end around a line. A narrower paragraph, such as a summary, has an edge of its own. */
      const edgeAt = i => { const beside = rows.find(other => other.figure && other.figure.y0 < rows[i].y && other.figure.y1 > rows[i].y - rows[i].size && other.figure.x0 > rows[i].x0 + 20)?.figure; if (beside) return Math.min(right, beside.x0 - rows[i].size * 1.5); const near = []; for (const step of [-1, 1]) for (let j = step < 0 ? i - 1 : i; rows[j]?.cells && near.length < 24; j += step) { near.push(rows[j].x1); const other = rows[j + step]; if (!other?.cells || Math.abs(other.y - rows[j].y) > row_(j) * lead * 1.28) break; } const most = Math.max(...near); return near.filter(x => x > most - 2).length > 1 || near.length > 5 ? Math.min(right, most) : right; }, row_ = j => rows[j].size;
      for (let i = 0; i < rows.length; i++) {
        const row = rows[i]; row.page = page;
        if (row.grid) {
          const { grid } = row, body = exams.get(grid); shut(); last = null;
          if (body) { for (const { n, marks, apart, cell:inside } of PdfGrid.questions(grid, body)) { if (apart) { question = null; lists = []; run({ page, number, rows:inside.rows, dots }); continue; } if (n) { question = { n, marks }; lists = []; } else if (marks && question && !question.marks) question.marks = marks; run({ page, number, rows:inside.rows, dots, cell:true }); } opening = false; continue; }
          if (grid.cells.length === 1) { run({ page, number, rows:grid.cells[0].rows, dots, cell }); continue; }
          const before = blocks.at(-1), made = { kind:'grid', grid, page, number }; if (opening && before?.kind === 'grid' && before.grid.columns === grid.columns && grid.xs.every((x, n) => Math.abs(x - grid.xs[0] - before.grid.xs[n] + before.grid.xs[0]) < 4)) before.more = [...before.more || [], made]; else keep(made); opening = false;
          for (const one of grid.cells) for (const line of one.rows) if (line.figure) { crop(page, number, line.figure, ''); line.index = crops.length - 1; line.width = blocks.pop().width; } continue;
        }
        if (!cell && question) { question = null; lists = []; }
        if (row.figure) { crop(page, number, row.figure, ''); last = null; if (open?.kind !== 'text') shut(); continue; }
        const dot = !row.lead && dots.find(shape => row.x0 - shape.x1 > 0 && row.x0 - shape.x1 < 24 && (shape.y0 + shape.y1) / 2 < row.y && (shape.y0 + shape.y1) / 2 > row.y - row.size); if (dot) { row.lead = '•'; row.leadX = dot.x0; }
        /* A formula on lines of its own, with the small lines that make up its fractions and limits. */
        const sums = (at, started) => rows[at]?.cells && !rows[at].lead && rows[at].size < body * 1.3 && ((rows[at].sums >= .25 && rows[at].words <= 1 + rows[at].cells.length) || (started && rows[at].text.length <= 8 && rows[at].words === 0));
        if (sums(i, false) && !(last && open?.kind === 'text' && row.y - last.y < row.size * lead * 1.28 && (row.text.length < 4 || row.x0 < left + row.size * 1.5))) {
          const from = i, box = { x0:row.x0, x1:row.x1, y0:row.y - row.size, y1:row.y + row.size * .35 }; while (sums(i + 1, true) && rows[i + 1].y - rows[i + 1].size - box.y1 < row.size * .5) { i++; grow(box, { x0:rows[i].x0, x1:rows[i].x1, y0:rows[i].y - rows[i].size, y1:rows[i].y + rows[i].size * .35 }); }
          for (const shape of page.shapes) if (shape.kind !== 'box' && shape.kind !== 'image' && near(box, shape, 1) && shape.y1 - shape.y0 < 90 && shape.x1 - shape.x0 < page.width * .7) grow(box, shape); const taken = rows.slice(from, i + 1).flatMap(one => one.cells.flatMap(part => part.items)), drawn = page.shapes.filter(shape => near(box, shape, -.5)), tex = drawn.every(shape => shape.kind === 'box' || (/^(rule|shape)$/.test(shape.kind) && shape.x0 > box.x0 - 1 && shape.x1 < box.x1 + 1 && shape.y0 > box.y0 - 1 && shape.y1 < box.y1 + 1)) ? PdfFormula.rebuildAll(taken, drawn.filter(shape => shape.kind !== 'box')) : null; if (tex) tex.forEach(one => keep({ kind:'math', tex:one })); else crop(page, number, box, 'Formula'); shut(); last = null; continue;
        }
        const table = tableAt(rows, i, page, right - left); if (table) { const before = blocks.at(-1);
          // A table that goes on in the next column or on the next page, perhaps with its heading again.
          if (opening && before?.kind === 'table' && before.align.length === table.align.length) { const say = row => row.map(cells => cells.map(plain).join(' ')).join('|'), again = say(table.rows[0]) === say(before.rows[0]); before.rows.push(...table.rows.slice(again ? 1 : 0)); i = table.end; opening = false; last = null; continue; }
          opening = false; keep({ kind:'table', ...table, inList:lists.length > 0 && rows[i].x0 > lists.at(-1).x + 8 }); i = table.end; shut(); last = null; continue; }
        const gap = last ? (row.y - last.y) / row.size : Infinity, near_ = gap < lead * 1.28, level = larger.indexOf(Math.round(row.size));
        if (row.mono && !row.lead) { if (open?.kind === 'code' && gap < lead * 2.4) open.rows.push(row); else put('code', { rows:[row] }); last = row; opening = false; continue; }
        const title = row.size > body * 1.09 && level >= 0 && row.text.length < 200, strong = !title && row.bold && !row.lead && row.size > body * .95 && row.text.length < 100 && !/[.,;:]$/.test(row.text) && !(last?.bold && near_ && open?.kind === 'text') && (!rows[i + 1]?.cells || !rows[i + 1].bold || rows[i + 1].y - row.y > row.size * lead * 1.28);
        if ((title || strong) && !cell) {
          const depth = title ? level + 1 : Math.min(larger.length + 1, 5); if (open?.kind === 'heading' && open.level === depth && gap < 1.75 && title) open.rows.push(row); else { if (row.lead) row.label = row.lead; put('heading', { level:depth, rows:[row] }); } lists = []; last = row; opening = false; continue;
        }
        /* A list item starts with a bullet, or with the next number. */
        /* Options A, B, C… and parts I, II… keep the label they have, each on a line of its own. A number in brackets is only a label when it is next in turn. */
        const digits = /^\(?(\d{1,2})[.)]$/.exec(row.lead || '')?.[1], letter = !row.lead && /^([A-Z])[.)]\s/.exec(row.text)?.[1], beside = letter && rows.slice(Math.max(0, i - 4), i + 5).some(other => other !== row && /^[A-Z][.)]\s/.test(other.text || '') && Math.abs(other.text.charCodeAt(0) - letter.charCodeAt(0)) === 1);
        const turn = !digits || Number(digits) === 1 || Number(digits) === counted + 1; if (digits && turn) counted = Number(digits); if (question && !turn) { row.label = row.lead; row.lead = null; }
        const told = (letter && (beside || question)) || row.lead && (question || (LABEL.test(row.lead) && !NUMBER.test(row.lead))) && LABEL.test(row.lead); if (told && row.lead) { row.label = row.lead; row.lead = null; }
        if (row.lead) {
          const found = NUMBER.exec(row.lead), ordered = !!found; while (lists.length && row.leadX < lists.at(-1).x - 5) lists.pop(); const at = lists.at(-1), same = at && Math.abs(at.x - row.leadX) <= 5 && at.ordered === ordered, roman = found && (same ? at.roman : found[2] === 'i' ), n = ordered ? value(found[2], roman ? 'roman' : '') : 0;
          if (!ordered || (same && n === at.n + 1) || n === 1 || (!same && /^\d+$/.test(found[2]) && !lists.length && n < 100 && (rows[i + 1]?.x0 ?? 0) >= row.x0 - 3)) {
            if (same && (!ordered || n === at.n + 1)) at.n = n; else { if (at && Math.abs(at.x - row.leadX) <= 5) lists.pop(); lists.push({ x:row.leadX, ordered, roman, n, id:{} }); }
            const here = lists.at(-1); here.text = row.x0; put('text', { item:{ depth:lists.length, ordered, n, list:here.id }, rows:[row] }); last = row; opening = false; continue;
          }
          row.label = row.lead;
        }
        if (told) { while (lists.length && row.leadX < lists.at(-1).text - 4) lists.pop(); if (open?.options && near_) { row.broken = true; open.rows.push(row); } else put('text', { under:lists.length, options:true, rows:[row] }); last = row; opening = false; continue; }
        const word = (row.cells[0].items[0].x1 - row.cells[0].items[0].x0) * (/^\S+/.exec(row.cells[0].items[0].text)?.[0].length || 1) / Math.max(1, row.cells[0].items[0].text.length);
        // A line that stops although the next word would have fitted was ended on purpose.
        const stopped = last && last.x1 + word + row.size * .3 < edgeAt(i) - row.size * .8, sentence = last && /[.!?:”"]$/.test(last.text), inset = last && row.x0 > left + row.size * .7 && row.x0 > last.x0 + row.size * .7 && !lists.length, after = rows[i + 1], hangs = inset && ((after?.cells && after.y - row.y < row.size * lead * 1.28 && Math.abs(after.x0 - row.x0) < 2) || (!sentence && !stopped)), begins = open?.rows, back = begins?.length > 1 && begins[1].x0 > begins[0].x0 + row.size * .7 && Math.abs(row.x0 - begins[0].x0) < 2 && begins.at(-1).x0 > row.x0 + row.size * .7, set = (inset && !hangs) || back || /^\[\d+\] /.test(row.text);
        if (open?.kind === 'text' && near_ && Math.abs(row.size - last.size) < 1 && !set && !(stopped && (sentence || row.bold !== last.bold))) { if (stopped) row.broken = true; open.rows.push(row); last = row; continue; }
        // A sentence that goes on in the next column or on the next page.
        const before = blocks.findLast(block => block.kind !== 'picture'), words = before?.rows?.at(-1)?.text || ''; if (opening && before?.kind === 'text' && words && !/[.!?:;”")\]]$/.test(words) && /^[\p{Ll}(]/u.test(row.text) && !row.label) { open = before; open.rows.push(row); last = row; opening = false; continue; }
        while (lists.length && row.x0 < lists.at(-1).text - 4) lists.pop(); put('text', { under:lists.length, rows:[row] }); last = row; opening = false;
      }
      shut();
    };
    for (const flow of flows) run(flow);

    // A long sentence in large letters is not a heading.
    for (const block of blocks) if (block.kind === 'heading') { const words = block.rows.map(row => row.text).join(' '); if (words.length > 150 || (words.length > 70 && /\.$/.test(words))) { block.kind = 'text'; block.under = 0; } }

    /* ---- HTML ---- */
    const tag = (html, name) => `<${name}>${html}</${name}>`;
    /* The formulas within a line: pieces in a font for maths, with their raised and lowered parts and the plain signs between them. */
    function formulas({ items, size, page }) {
      const out = new Map(), sum = item => item.math && !item.href && item.arrow === undefined, plainSign = item => /^[\s\d.,()[\]=+−<>|/*_-]+$/.test(item.text) && !item.href && item.arrow === undefined, script = (item, before) => item.size < size * .87 && !!before && item.x0 - before.x1 < size * .3 && item.text.trim().length < 12;
      for (let i = 0; i < items.length; i++) {
        if (!sum(items[i]) && !(script(items[i + 1] || items[i], items[i]) && sum(items[i + 1] || {}) && /^[\p{L}]$/u.test(items[i].text.trim()))) continue; let end = i; for (let j = i + 1; j < items.length; j++) { if (sum(items[j]) || (script(items[j], items[j - 1]) && j - 1 <= end)) end = j; else if (!plainSign(items[j])) break; }
        const some = items.slice(i, end + 1), said = some.map(item => item.text).join(''); if (/[\p{L}∑∫√∂∇∞]/u.test(said.normalize('NFKC')) && !/^[→⇌↔]$/.test(said.trim())) { const x0 = Math.min(...some.map(item => item.x0)), x1 = Math.max(...some.map(item => item.x1)), y = items[0].y, next = items[end + 1], tex = next && next.size < size * .87 && next.x0 - some.at(-1).x1 < size * .2 ? null : PdfFormula.rebuild(some, (page?.shapes || []).filter(shape => shape.kind === 'rule' && shape.x1 - shape.x0 > 2.5 && shape.y1 - shape.y0 < 1.6 && shape.x0 > x0 - 1 && shape.x1 < x1 + 1 && shape.y0 > y - size * 1.5 && shape.y0 < y + size * .2), true); if (tex) some.forEach((item, n) => out.set(item, n ? {} : { tex })); } i = end;
      }
      return out;
    }
    /* The text of some lines, with words that were split at the end of a line put together again. */
    function inline(list, { bold = true } = {}) {
      const runs = []; let text = '';
      const add = (words, style) => { const last = runs.at(-1); if (last && last.style === style) last.text += words; else runs.push({ text:words, style }); text += words; };
      const level = () => { const style = runs.at(-1).style; return /\b(sub|sup)\b|^=/.test(style) ? '|' : style; };
      list.forEach((part, r) => {
        const { items } = part, next = items[0]?.text || ''; if (r && text) { const half = /(\p{L}+)-$/u.exec(text), rest = /^\p{Ll}+/u.exec(next)?.[0]; if (part.broken) add('\n', level()); else if (half && rest) { const joined = (half[1] + rest).toLowerCase(), apart = !spoken.has(joined) && half[1].length > 3 && rest.length > 3 && spoken.has(half[1].toLowerCase()) && spoken.has(rest); if (!apart && !known.has(`${half[1]}-${rest}`.toLowerCase())) { runs.at(-1).text = runs.at(-1).text.slice(0, -1); text = text.slice(0, -1); } } else if (!/[-–—/]$/.test(text) || / [-–—]$/.test(text)) add(' ', level()); }
        const sums = formulas(part); items.forEach((item, i) => {
          if (item.arrow !== undefined) { add(' ', '|'); runs.push({ text:'', style:'=', html:`<span data-arrow="${escapeHtml(item.arrow)}">→</span>` }); add(' ', '|'); text += ' '; return; }
          const sum = sums.get(item); if (sum) { if (!sum.tex) return; const before = items[i - 1]; if (before && !/\s$/.test(text) && (item.space || item.x0 - before.x1 > part.size * .12)) add(' ', '|'); runs.push({ text:'', style:'=', html:`<span data-tex="${escapeHtml(sum.tex)}">${escapeHtml(sum.tex)}</span>` }); text += 'x'; return; }
          const small = item.size < part.size * .87, place = small && item.y < part.y - part.size * .12 ? 'sup' : small && (item.y > part.y + part.size * .06 || (/^[\d.]{1,4}$/.test(item.text.trim()) && items[i - 1] && /[\p{L})\]]$/u.test(items[i - 1].text) && item.x0 - items[i - 1].x1 < part.size * .2)) ? 'sub' : '', before = items[i - 1], style = [bold && item.bold && /[\p{L}\p{N}]/u.test(item.text) && 'strong', item.italic && /\p{L}/u.test(item.text) && 'em', item.mono && 'code', place].filter(Boolean).join() + '|' + (item.href || '');
          if (before && !/\s$/.test(text) && !/^\s/.test(item.text) && ((item.space && !place) || item.x0 - before.x1 > part.size * (place ? .3 : .15))) add(' ', runs.at(-1).style.split('|')[0] === style.split('|')[0] ? style : '|'); const stop = place === 'sub' && /^(\d+)([.,;:])$/.exec(item.text.trim()); if (stop) { add(stop[1], style); add(stop[2], '|'); } else add(item.text, style);
        });
      });
      return runs.map(({ text, style, html:ready }) => { if (ready) return ready; const [names, ...address] = style.split('|'), href = address.join('|'); let html = escapeHtml(text).replace(/\n/g, '<br>'); for (const name of names.split(',').filter(Boolean).reverse()) html = tag(html, name); return href ? `<a href="${escapeHtml(href)}">${html}</a>` : html; }).join('').trim();
    }
    const partsOf = rows => rows.flatMap(row => { const items = row.cells.flatMap((cell, i) => i ? [{ ...cell.items[0], space:true }, ...cell.items.slice(1)] : cell.items); return [{ items:row.label ? [{ ...items[0], math:false, size:row.cells[0].size, text:row.label, x0:row.leadX, x1:row.leadX, href:null, italic:false }, { ...items[0], space:true }, ...items.slice(1)] : items, size:row.cells[0].size, y:row.cells[0].y, broken:row.broken, page:row.page }]; });
    const picture = ({ index, width, name = '' }) => `<p><img src="picture:${index}" alt="${name}" data-shown="${Math.round(width * 4 / 3)}"></p>`;
    /* A table with lines. A line of text that stops early in its cell was ended on purpose. */
    function gridHtml({ grid, more = [] }) {
      const tables = [grid, ...more.map(one => one.grid)], row = (one, r) => one.cells.filter(cell => cell.r === r), strong = cells => { const text = cells.flatMap(cell => cell.rows.filter(line => line.cells)); return text.length > 0 && text.every(line => line.bold); }, heading = strong(row(grid, 0)) && !tables.every((one, t) => Array.from({ length:one.rows }, (_, r) => (!t && !r) || strong(row(one, r))).every(Boolean));
      const say = (one, r) => row(one, r).map(cell => cell.rows.map(line => line.text || '').join(' ')).join('|'), side = cell => { const lines = cell.rows.filter(line => line.cells); if (!lines.length) return ''; const before = Math.min(...lines.map(line => line.x0)) - cell.x0, after = cell.x1 - Math.max(...lines.map(line => line.x1)); return before > 12 && Math.abs(before - after) < 4 ? 'center' : before > 24 && after < 9 ? 'right' : ''; };
      const content = (cell, bold) => { let out = '', text = []; const flush = () => { if (text.length) out += inline(partsOf(text), { bold }); text = []; }; cell.rows.forEach((line, i) => { if (line.index !== undefined) { flush(); out += picture(line); return; } if (line.grid) { flush(); out += gridHtml({ grid:line.grid }); return; } if (!line.cells) return; if (line.lead) line.label = line.lead; const before = cell.rows[i - 1]; line.broken = !!before?.cells && (!!line.label || before.x1 + line.size * .5 * (/^\S+/.exec(line.text)?.[0].length || 1) < cell.x1 - line.size * 1.6); text.push(line); }); flush(); return out; };
      return `<table>${tables.flatMap((one, t) => Array.from({ length:one.rows }, (_, r) => t && !r && say(one, 0) === say(grid, 0) ? '' : `<tr>${row(one, r).map(cell => { const name = heading && !t && !r ? 'th' : 'td', align = side(cell); return `<${name}${cell.wide > 1 ? ` colspan="${cell.wide}"` : ''}${cell.high > 1 ? ` rowspan="${cell.high}"` : ''}${align ? ` align="${align}"` : ''}>${content(cell, name === 'td')}</${name}>`; }).join('')}</tr>`)).join('')}</table>`;
    }
    let html = ''; const stack = [], close = to => { while (stack.length > to) html += `</li></${stack.pop().tag}>`; };
    let asked = null; // the question being written
    for (const block of blocks) {
      if (block.question !== asked) {
        close(0); const now = block.question; if (asked && now?.n === asked.n + 1) html += '</li><li>'; else { if (asked) html += '</li></ol>'; if (now) html += `<ol${now.n > 1 ? ` start="${now.n}"` : ''}><li>`; } asked = now;
        if (asked?.marks) { const worth = ` [${asked.marks} mark${asked.marks === 1 ? '' : 's'}]`; if (block.kind === 'text' && !block.item) { close(block.under); html += tag(inline(partsOf(block.rows)) + worth, 'p'); continue; } html += tag(worth.trim(), 'p'); }
      }
      if (block.kind === 'math') { html += `<p><span data-tex="${escapeHtml(block.tex)}" data-display>${escapeHtml(block.tex)}</span></p>`; continue; }
      if (block.kind === 'grid') { close(0); html += gridHtml(block); continue; }
      if (block.item) {
        const { depth, ordered, n, list } = block.item, name = ordered ? 'ol' : 'ul'; close(depth); const top = stack.at(-1); if (stack.length === depth && top.list === list) html += '</li><li>'; else { if (stack.length === depth) close(depth - 1); html += `<${name}${ordered && n > 1 ? ` start="${n}"` : ''}><li>`; stack.push({ tag:name, list }); } html += tag(inline(partsOf(block.rows)), 'p'); continue;
      }
      if (block.kind === 'picture') { html += picture(block); continue; } close(block.kind === 'text' ? block.under : block.inList ? stack.length : 0);
      if (block.kind === 'heading') html += tag(inline(partsOf(block.rows).map(part => ({ ...part, broken:false })), { bold:false }), `h${block.level}`);
      else if (block.kind === 'code') { const edgeX = Math.min(...block.rows.map(row => row.x0)), letter = median(block.rows.flatMap(row => row.cells.flatMap(cell => cell.items.filter(item => item.text.length > 2).map(item => (item.x1 - item.x0) / item.text.length)))) || body * .6; html += `<pre>${block.rows.map((row, i) => (i && row.y - block.rows[i - 1].y > row.size * lead * 1.5 ? '\n' : '') + row.cells.flatMap(cell => cell.items).reduce((line, item) => line.padEnd(Math.round((item.x0 - edgeX) / letter)) + item.text, '')).map(escapeHtml).join('\n')}</pre>`; }
      else if (block.kind === 'table') html += `<table>${block.rows.map((row, r) => `<tr>${row.map((cells, c) => { const name = block.heading && !r ? 'th' : 'td'; return `<${name}${block.align[c] ? ` align="${block.align[c]}"` : ''}>${inline(cells, { bold:name === 'td' })}</${name}>`; }).join('')}</tr>`).join('')}</table>`;
      else html += tag(inline(partsOf(block.rows)), 'p');
    }
    close(0); if (asked) html += '</li></ol>'; return { html, crops };
  }

  /* ---------- The whole file ---------- */
  const MOST_PAGES = 400, SHARPNESS = 2;
  // Pages are drawn as if for printing: drawing for the screen stops while the browser tab is in the background.
  async function cut(page, boxes) {
    const view = page.getViewport({ scale:SHARPNESS }), sheet = document.createElement('canvas'); sheet.width = Math.ceil(view.width); sheet.height = Math.ceil(view.height); await page.render({ canvas:sheet, canvasContext:sheet.getContext('2d', { willReadFrequently:true }), viewport:view, background:'#fff', intent:'print' }).promise; const out = [];
    for (const box of boxes) { const piece = document.createElement('canvas'); piece.width = Math.max(1, Math.round((box.x1 - box.x0) * SHARPNESS)); piece.height = Math.max(1, Math.round((box.y1 - box.y0) * SHARPNESS)); piece.getContext('2d').drawImage(sheet, -Math.round(box.x0 * SHARPNESS), -Math.round(box.y0 * SHARPNESS)); out.push(await new Promise(resolve => piece.toBlob(resolve, 'image/png'))); }
    sheet.width = sheet.height = 0; return out;
  }
  /* "library" is the folder pdf.js is in. It only tells the names of fonts when asked for their extra properties. onPage is told how far it is; an AbortSignal stops it. */
  async function read(buffer, { pdfjs, library, onPage = () => {}, signal }) {
    const task = pdfjs.getDocument({ data:new Uint8Array(buffer), cMapUrl:library + 'cmaps/', cMapPacked:true, standardFontDataUrl:library + 'standard_fonts/', wasmUrl:library + 'wasm/', iccUrl:library + 'iccs/', fontExtraProperties:true }), halt = () => signal?.throwIfAborted();
    try {
      let file; try { file = await task.promise; } catch (error) { if (error?.name === 'PasswordException') throw new ImportError('This PDF is protected by a password. Save a copy without one, then import that.'); if (/InvalidPDF|MissingPDF/.test(error?.name || '')) throw new ImportError('This is not a PDF, or the file is damaged.'); throw error; }
      const count = Math.min(file.numPages, MOST_PAGES), pages = [], warnings = []; for (let n = 1; n <= count; n++) { halt(); onPage(n, count); const page = await file.getPage(n); pages.push(await readPage(page, pdfjs)); page.cleanup(); }
      const letters = sum(pages.map(page => sum(page.items.map(item => item.text.length)))); if (letters < count * 12 && pages.some(page => page.shapes.some(shape => shape.kind === 'image' && area(shape) > page.width * page.height * .4))) throw new ImportError('This PDF is a scan: its pages are pictures, with no text to edit. Run it through a program that recognises text (OCR) first, then import the result.'); if (!letters) throw new ImportError('There is no text in this PDF.');
      const { html, crops } = arrange(pages), pictures = []; for (const number of new Set(crops.map(crop => crop.page))) { halt(); onPage(count, count); const own = crops.map((crop, i) => ({ ...crop, i })).filter(crop => crop.page === number), made = await cut(await file.getPage(number + 1), own); own.forEach((crop, i) => { pictures[crop.i] = made[i]; }); }
      if (file.numPages > count) warnings.push(`Only the first ${count} of ${file.numPages} pages were imported.`); if (/alt="Formula"/.test(html)) warnings.push('Some formulas could not be rebuilt and came in as pictures.'); if (/data-tex/.test(html)) warnings.push('Other formulas were rebuilt from the page, so compare them with the original.'); warnings.push('The layout was worked out from the page, so check headings, lists, and tables.');
      const { info } = await file.getMetadata().catch(() => ({ info:{} })); return { title:(info?.Title || '').trim(), html, pictures, warnings };
    } finally { await task.destroy(); }
  }
  root.PdfImport = Object.freeze({ read, arrange, readPage, segments, columns, rowsOf, tableAt, figures, ImportError });
})(globalThis);
