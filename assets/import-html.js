/* Turns HTML into the Markdown SciePad writes. Word files, PDFs and web pages are all read into plain HTML first, so this is
   the one place that decides how a heading, a table or a formula is written down.
   Besides ordinary HTML it understands <span data-tex="…" data-display>, a formula; <hr data-page-break>, a page break;
   and <div data-space="3cm">, working space. */
(function (root) {
  'use strict';
  const BLOCK = /^(address|article|aside|blockquote|body|center|dd|details|dialog|div|dl|dt|fieldset|figcaption|figure|footer|form|h[1-6]|header|hr|html|li|main|nav|ol|p|pre|section|summary|table|ul)$/;
  const SKIP = /^(script|style|noscript|template|head|title|meta|link|button|select|textarea|iframe|object|embed|audio|video|canvas|svg|dialog|nav)$/;
  const MARKS = { strong:'**', b:'**', em:'*', i:'*', cite:'*', dfn:'*', var:'*', del:'~~', s:'~~', strike:'~~' }, TAGS = { sup:'sup', sub:'sub', u:'u', ins:'u', mark:'mark' };
  const FULL = { '**':'strong', '*':'em', '~~':'del' };
  const isElement = node => node.nodeType === 1, isText = node => node.nodeType === 3, nameOf = node => node.localName;
  const isFormula = node => isElement(node) && node.hasAttribute('data-tex');
  const isBlock = node => isElement(node) && !isFormula(node) && (BLOCK.test(nameOf(node)) || (!SKIP.test(nameOf(node)) && !/^(code|a)$/.test(nameOf(node)) && [...node.children].some(isBlock)) || (nameOf(node) === 'a' && [...node.children].some(child => isBlock(child) && !/^(figure|div|p)$/.test(nameOf(child)))));
  const escapeAttribute = text => text.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/\s+/g, ' ');

  /* ---------- Text ---------- */
  /* Signs that only mean something in pairs are left alone when there is just one of them, so "costs $5" stays readable. */
  function pairs(nodes) {
    let text = '', formula = false; const walk = node => { if (isText(node)) text += node.data; else if (isFormula(node)) formula = true; else if (isElement(node) && !/^(code|pre|kbd)$/.test(nameOf(node))) node.childNodes.forEach(walk); }; nodes.forEach(walk);
    const many = sign => text.split(sign).length > 2; return { '$':formula || many('$'), '~':many('~'), '`':many('`') };
  }
  function escapeText(text, paired) {
    return text.replace(/[\\*_~`$<&]|\](?=[(:[])/g, (sign, at) => {
      const before = text[at - 1] || ' ', after = text[at + 1] || ' ', alone = /\s/.test(before) && /\s/.test(after);
      if (sign === '\\' || sign === ']') return '\\' + sign; if (sign === '<') return /[a-z/!?]/i.test(after) ? '\\<' : '<'; if (sign === '&') return /^&(#\d+|#x[\da-f]+|[a-z][a-z\d]*);/i.test(text.slice(at)) ? '\\&' : '&';
      if (alone && sign !== '$' && sign !== '`') return sign; if (sign === '_' && /[\p{L}\p{N}]/u.test(before) && /[\p{L}\p{N}]/u.test(after)) return sign;
      return sign in paired && !paired[sign] ? sign : '\\' + sign;
    });
  }
  /* Keeps text that happens to start like a heading or a list from turning into one. */
  const escapeLine = line => line.replace(/^(?:#{1,6}(?=\s|$)|[-+](?=\s|$)|>|=+\s*$|-{2,}\s*$|\|)/, '\\$&').replace(/^(\d{1,9})([.)])(?=\s|$)/, '$1\\$2').replace(/^\\\\(?=newpage|vspace)/, '&#92;');
  function codeSpan(text) { const clean = text.replace(/\s+/g, ' '); if (!clean.trim()) return clean; const longest = Math.max(0, ...[...clean.matchAll(/`+/g)].map(run => run[0].length)), fence = '`'.repeat(longest + 1), pad = /^`|`$/.test(clean) ? ' ' : ''; return fence + pad + clean.trim() + pad + fence; }
  function formula(node, inline) {
    const tex = node.getAttribute('data-tex').trim(), display = !inline && node.hasAttribute('data-display'), write = root.MathText?.write;
    return tex && ((write ? write(tex, display) : display ? `$$\n${tex}\n$$` : `$${tex}$`) ?? codeSpan(tex));
  }
  function picture(node) {
    const source = node.getAttribute('src') || ''; if (!source) return ''; const alt = (node.getAttribute('alt') || '').replace(/\s+/g, ' ').trim(), width = Math.round(Number(node.getAttribute('data-width')) || 0);
    if (width) return `<img src="${escapeAttribute(source)}" alt="${escapeAttribute(alt)}" width="${width}">`;
    return `![${alt.replace(/[[\]\\]/g, '')}](${/[\s()<>]/.test(source) ? `<${source.replace(/[<>\n]/g, encodeURIComponent)}>` : source})`;
  }

  /* Each piece is { text, mark }: a mark such as ** is only added at the end, when its neighbours are known. */
  function pieces(nodes, state) {
    const out = [], put = (text, mark) => { if (!text) return; const last = out.at(-1); if (last && !last.mark && !mark && /[ \n]$/.test(last.text)) text = text.replace(/^ +/, ''); if (last && last.mark === mark) last.text += text; else out.push({ text, mark }); };
    for (const node of nodes) {
      if (isText(node)) { put(escapeText(node.data.replace(/[\s\u00a0]+/g, ' ').replace(/[\u200b\ufeff\u00ad]/g, ''), state.paired)); continue; }
      if (!isElement(node)) continue; const name = nameOf(node); if (SKIP.test(name) || node.hidden) continue;
      if (isFormula(node)) { put(formula(node, true)); continue; }
      if (name === 'br') { put('\n'); continue; } if (name === 'img') { put(picture(node)); continue; }
      if (name === 'input') { if (node.type === 'checkbox') put(node.hasAttribute('checked') ? '[x] ' : '[ ] '); continue; }
      if (/^(code|kbd|samp|tt)$/.test(name) && !node.querySelector('img, [data-tex]')) { put(codeSpan(node.textContent)); continue; }
      const inner = inline([...node.childNodes], state), [, lead, core, tail] = /^(\s*)([\s\S]*?)(\s*)$/.exec(inner); if (!core) { put(lead + tail); continue; }
      // Marks for a question are bold by themselves.
      const mark = /^\[\d+(\.\d+)? marks?\]$/i.test(core) ? undefined : MARKS[name];
      if (name === 'a') {
        const href = (node.getAttribute('href') || '').trim(), usable = /^(https?|mailto):/i.test(href) || (/^[^\s:#][^\s:]*$/.test(href) && !/^javascript/i.test(href)); put(lead);
        put(!usable || /^(!\[|<img )/.test(core) ? core : core === href && /^https?:\/\/[^\s<>*_]+$/.test(href) ? href : `[${core.replace(/\n+/g, ' ')}](${/[\s()<>]/.test(href) ? `<${href.replace(/[<>\n]/g, encodeURIComponent)}>` : href})`); put(tail);
      } else if (mark && !state.marks.includes(mark) && !/^(!\[|<img )[^\n]*$/.test(core)) { put(lead); put(inline([...node.childNodes], { ...state, marks:[...state.marks, mark] }).trim(), mark); put(tail); }
      else if (TAGS[name]) { put(lead); put(`<${TAGS[name]}>${core}</${TAGS[name]}>`); put(tail); }
      else if (name === 'q') put(`${lead}“${core}”${tail}`); else put(inner);
    }
    return out;
  }
  /* Markdown only sees bold in "**Note:**" when what follows is not a letter. Where it is, the HTML tag is used. */
  function inline(nodes, state) {
    const list = pieces(nodes, state); let out = '';
    for (const [i, { text, mark }] of list.entries()) {
      if (!mark) { out += out.endsWith(' ') || out.endsWith('\n') ? text.replace(/^ +/, '') : text; continue; }
      const before = out.at(-1) || ' ', after = list[i + 1]?.text[0] || ' ', word = /[\p{L}\p{N}]/u, sign = /[^\p{L}\p{N}\s]/u;
      const closes = !(sign.test(text.at(-1)) && word.test(after)) && !(sign.test(text[0]) && word.test(before)) && !(mark[0] === '*' && (/\*$/.test(out) || list[i + 1]?.mark?.[0] === '*'));
      out += closes ? mark + text + mark : `<${FULL[mark]}>${text}</${FULL[mark]}>`;
    }
    return out.replace(/ *\n */g, '\n');
  }
  const line = (nodes, state = {}) => inline(nodes, { marks:[], ...state, paired:pairs(nodes) }).replace(/\n{2,}/g, '\n').trim();

  /* ---------- Blocks ---------- */
  const indent = (text, by) => text.split('\n').map((row, i) => i && row ? by + row : row).join('\n');
  function codeBlock(node) {
    const code = node.querySelector('code') || node, named = [node.getAttribute('data-language'), ...[code, node, node.parentElement].map(el => /(?:^|\s)(?:lang(?:uage)?-|highlight-source-|brush:\s*)([\w+#-]+)/.exec(el?.getAttribute('class') || '')?.[1])].find(Boolean) || '';
    const copy = node.cloneNode(true); copy.querySelectorAll('br').forEach(br => br.replaceWith('\n')); const text = copy.textContent.replace(/\u00a0/g, ' ').replace(/\r\n?/g, '\n').replace(/^\n+|\s+$/g, ''); if (!text) return '';
    const fence = '`'.repeat(Math.max(3, ...[...text.matchAll(/`{3,}/g)].map(run => run[0].length + 1))); return `${fence}${/^(text|plain(text)?|none)$/i.test(named) ? '' : named.toLowerCase()}\n${text}\n${fence}`;
  }
  function list(node, state, mark) {
    const ordered = nameOf(node) === 'ol'; let number = parseInt(node.getAttribute('start'), 10); if (!(number >= 0)) number = 1; const items = []; let loose = false;
    for (const item of node.children) {
      if (/^(ul|ol)$/.test(nameOf(item)) && items.length) { const [lead, text] = items.pop(); items.push([lead, [text, indentBlock(list(item, state, '-'), lead)].filter(Boolean).join('\n')]); continue; } // a list put straight inside a list
      if (nameOf(item) !== 'li') continue; const lead = ordered ? `${number++}${mark} ` : `${mark} `, parts = blocks(item, state); if (!parts.length) { items.push([lead, '']); continue; }
      let text = parts[0].text; for (const part of parts.slice(1)) { const tight = part.kind === 'list' && !text.includes('\n\n'); if (!tight) loose = true; text += (tight ? '\n' : '\n\n') + part.text; } items.push([lead, indentRest(text, lead)]);
    }
    return items.map(([lead, text]) => (lead + text).trimEnd() || lead.trimEnd()).join(loose ? '\n\n' : '\n');
  }
  const spaces = lead => ' '.repeat(lead.length), indentRest = (text, lead) => indent(text, spaces(lead)), indentBlock = (text, lead) => spaces(lead) + indentRest(text, lead);

  /* What a table cell holds, on as few lines as it takes. Lists become lines that start with a bullet. */
  function cellText(cell) {
    const out = []; let loose = []; const flush = () => { const text = line(loose); if (text) out.push(text); loose = []; };
    for (const node of cell.childNodes) {
      if (!isBlock(node)) { loose.push(node); continue; } flush(); const name = nameOf(node); if (SKIP.test(name)) continue;
      if (name === 'ul' || name === 'ol') [...node.children].forEach((item, i) => { const text = cellText(item); if (text) out.push(`${name === 'ol' ? `${(parseInt(node.getAttribute('start'), 10) || 1) + i}.` : '•'} ${text}`); });
      else if (name === 'table') for (const row of node.rows) { const text = [...row.cells].map(cellText).filter(Boolean).join(' · '); if (text) out.push(text); }
      else if (name === 'pre') out.push(...node.textContent.trim().split('\n').map(codeSpan)); else if (/^h[1-6]$/.test(name)) { const text = line([...node.childNodes], { marks:['**'] }); if (text) out.push(`**${text}**`); }
      else if (name !== 'hr') { const text = cellText(node); if (text) out.push(text); }
    }
    flush(); return out.join('\n');
  }
  function table(node, state) {
    const rows = [...node.rows].filter(row => row.closest('table') === node), caption = node.caption ? line([...node.caption.childNodes]) : '', note = caption ? [{ text:`*${caption.replace(/^\*+|\*+$/g, '')}*` }] : [];
    const width = Math.max(0, ...rows.map(row => [...row.cells].reduce((sum, cell) => sum + (cell.colSpan || 1), 0)));
    // A table used only to place things on the page, such as a box around some text, is not a table to edit.
    const layout = node.getAttribute('role') === 'presentation' || (rows.length === 1 && width === 1) || (width === 1 && !!node.querySelector('ul, ol, pre, h1, h2, h3, h4, table')) || (rows.length <= 2 && !!node.querySelector('td table, td h1, td h2, td h3'));
    if (!rows.length || !width) return note; if (layout) return [...note, ...rows.flatMap(row => [...row.cells].flatMap(cell => blocks(cell, state)))];
    const grid = rows.map(() => []), sides = []; let heading = true;
    rows.forEach((row, r) => {
      let c = 0; for (const cell of row.cells) {
        while (grid[r][c] !== undefined) c++; const text = cellText(cell), side = (cell.getAttribute('align') || cell.style?.textAlign || cell.firstElementChild?.style?.textAlign || '').toLowerCase();
        if (r === 0 && nameOf(cell) !== 'th' && !cell.closest('thead')) heading = false; if (r || rows.length === 1) (sides[c] ||= []).push(/^(center|right)$/.test(side) ? side : '');
        for (let down = 0; down < Math.min(cell.rowSpan || 1, rows.length - r); down++) for (let across = 0; across < (cell.colSpan || 1); across++) grid[r + down][c + across] = down || across ? '' : text; c += cell.colSpan || 1;
      }
    });
    const filled = grid.map(row => Array.from({ length:width }, (_, c) => row[c] || '')), used = filled.filter((row, r) => !r || row.some(Boolean)), keep = Array.from({ length:width }, (_, c) => used.some(row => row[c])), cut = row => row.filter((_, c) => keep[c]); if (!keep.some(Boolean)) return note;
    // The heading row says in bold what its place already says.
    const final = used.map(cut); if (heading) final[0] = final[0].map(text => /^\*\*[^*]+\*\*$/.test(text) ? text.slice(2, -2) : text);
    const most = list => { const counts = {}; for (const side of list || []) counts[side] = (counts[side] || 0) + 1; return Object.entries(counts).find(([, count]) => count > (list.length / 2))?.[0] || ''; };
    return [...note, { kind:'table', text:root.MarkdownTables.serialize({ header:heading, align:cut(Array.from({ length:width }, (_, c) => most(sides[c]))), rows:final }) }];
  }

  /* The blocks inside an element, as { kind, text }. */
  function blocks(parent, state = {}) {
    const out = []; let loose = [], lists = null; const add = (text, kind = 'text') => { if (text) { out.push({ kind, text }); lists = null; } };
    const flush = () => {
      // A display formula in the middle of a paragraph gets lines of its own. A picture with a width is HTML, which is only a
      // paragraph when it says so.
      let run = []; const end = () => { const text = line(run); if (/^<img [^>]*>$/.test(text)) add(`<p>${text}</p>`); else if (text) add(text.split('\n').map(escapeLine).join('\n')); run = []; };
      for (const node of loose) if (isFormula(node) && node.hasAttribute('data-display')) { end(); add(formula(node), 'math'); } else run.push(node);
      end(); loose = [];
    };
    for (const node of parent.childNodes) {
      if (!isBlock(node)) { loose.push(node); continue; } flush(); const name = nameOf(node); if (SKIP.test(name) || node.hidden) continue;
      if (/^h[1-6]$/.test(name)) { const text = line([...node.childNodes], { marks:['**'] }).replace(/\n/g, ' '); add(text && `${'#'.repeat(name[1])} ${text.replace(/(^|\s)(#+)$/, '$1\\$2')}`, 'heading'); }
      else if (name === 'hr') add(node.hasAttribute('data-page-break') ? '\\newpage' : '---', 'rule');
      else if (node.hasAttribute('data-space')) add(`\\vspace{${node.getAttribute('data-space')}}`, 'space');
      else if (name === 'pre') add(codeBlock(node), 'code'); else if (name === 'table') for (const part of table(node, state)) add(part.text, part.kind);
      else if (name === 'ul' || name === 'ol') {
        // Two lists in a row would join into one, so the second gets the other kind of marker.
        const kind = name === 'ol' ? ['.', ')'] : ['-', '*'], again = lists?.name === name ? 1 - lists.turn : 0, text = list(node, state, kind[again]); add(text, 'list'); if (text) lists = { name, turn:again };
      } else if (name === 'blockquote') add(join(blocks(node, state)).split('\n').map(row => row ? '> ' + row : '>').join('\n').replace(/^>$/, ''), 'quote');
      else if (name === 'dt') add(line([...node.childNodes], { marks:['**'] }).replace(/^[\s\S]+$/, text => `**${text}**`)); else if (name === 'figcaption') add(line([...node.childNodes], { marks:['*'] }).replace(/^[\s\S]+$/, text => `*${text.replace(/\n/g, ' ')}*`));
      else for (const part of blocks(node, state)) { const turn = part.kind === 'list' ? lists : null; out.push(part); lists = turn; }
    }
    flush(); return out;
  }
  const join = parts => parts.map(part => part.text).join('\n\n');
  const toMarkdown = element => join(blocks(element)).replace(/[ \t]+$/gm, '').trim() + '\n';

  /* ---------- Web pages ---------- */
  const CODE_LANGUAGE = /(?:^|\s)(?:lang(?:uage)?-|highlight-source-|brush:\s*)([\w+#-]+)/;
  const made = (document, tex, display) => { const span = document.createElement('span'); span.setAttribute('data-tex', tex.trim()); if (display) span.setAttribute('data-display', ''); span.textContent = tex.trim(); return span; };
  /* Wikipedia keeps what its authors wrote beside each formula. */
  function sourceOf(math) { try { return JSON.parse(math.closest('[data-mw]')?.getAttribute('data-mw') || '{}').body?.extsrc || ''; } catch (_) { return ''; } }
  /* Finds the formulas that KaTeX, MathJax, Wikipedia and arXiv draw, and puts their LaTeX back. */
  function readFormulas(document) {
    const wrapper = '.katex-display, .MathJax_Display, mjx-container[display="true"], .mwe-math-element-block, .ltx_equation, .ltx_eqn_cell, .math-display';
    const clean = tex => { let text = tex.trim(); const whole = /^\{\\(display|text|script)style\s*([\s\S]*)\}$/.exec(text); if (whole) text = whole[2].trim(); return text.replace(/^%\s*\n/, '').replace(/%\n\s*/g, ''); };
    // Wikipedia puts the charge of an ion over the number before it: two blocks in one. The number comes first in a formula.
    for (const pair of document.querySelectorAll('.template-chem2-su')) { const [high, low] = [...pair.children].map(part => part.textContent.trim()), make = (name, text) => Object.assign(document.createElement(name), { textContent:text }); if (high !== undefined && low !== undefined) pair.replaceWith(...(low ? [make('sub', low)] : []), ...(high ? [make('sup', high)] : [])); }
    for (const script of document.querySelectorAll('script[type^="math/tex"]')) { const near = script.previousElementSibling; if (near?.matches('.MathJax, .MathJax_Display, .MathJax_Preview, .MathJax_SVG, .MathJax_CHTML')) near.remove(); script.replaceWith(made(document, clean(script.textContent), /mode=display/.test(script.type))); }
    for (const math of document.querySelectorAll('math')) {
      const tex = math.querySelector('annotation[encoding="application/x-tex"]')?.textContent || sourceOf(math) || math.getAttribute('alttext') || root.DocxImport?.mathmlToLatex(math); if (!tex) continue;
      const holder = math.closest('.katex-display, .katex, .mwe-math-element, mjx-container, .MathJax') || math; if (!holder.isConnected) continue;
      holder.replaceWith(made(document, clean(tex), math.getAttribute('display') === 'block' || !!holder.closest(wrapper) || math.matches('.mwe-math-element-block')));
    }
    // Pages drawn by a script have the LaTeX in their text. Dollar signs only count where the page uses such a script.
    if (!root.MathText || !/mathjax|katex/i.test(document.documentElement.innerHTML)) return; const texts = [], walk = node => { for (const child of node.childNodes) { if (isText(child)) { if (/[$\\]/.test(child.data)) texts.push(child); } else if (isElement(child) && !/^(script|style|pre|code|textarea)$/.test(nameOf(child)) && !isFormula(child)) walk(child); } }; if (document.body) walk(document.body);
    for (const text of texts) { const found = root.MathText.find(text.data); if (!found.length) continue; const parts = []; let at = 0; for (const { start, end, tex, display } of found) { parts.push(text.data.slice(at, start), made(document, tex, display)); at = end; } text.replaceWith(...parts, text.data.slice(at)); }
  }
  /* A whole web page: { title, article, byline, site }, with only the part that is worth reading. */
  function readPage(document, address, Readability) {
    const absolute = value => { try { return new URL(value, address).href; } catch (_) { return value; } };
    if (address) { const base = document.querySelector('base[href]'); if (base) { address = absolute(base.getAttribute('href')); base.remove(); } }
    readFormulas(document); document.querySelectorAll('.mw-editsection, .noprint, [aria-hidden="true"]:not([data-tex]), a.anchor:empty, a.headerlink, .example-header, .ltx_note_type, .ltx_note_content > .ltx_note_mark, .ltx_tag_note').forEach(el => el.remove());
    for (const pre of document.querySelectorAll('pre')) { const language = [pre.querySelector('code'), pre, pre.parentElement].map(el => CODE_LANGUAGE.exec(el?.getAttribute('class') || '')?.[1]).find(Boolean); if (language) pre.setAttribute('data-language', language); }
    for (const image of document.querySelectorAll('img')) { const late = image.getAttribute('data-src') || image.getAttribute('data-original') || image.getAttribute('data-lazy-src'); if (late) image.setAttribute('src', late); }
    // Addresses are made whole first, because nothing later knows where the page came from. Links to a place on the page itself
    // would lead away from the document, so only their text is kept.
    if (address) {
      const here = address.split('#')[0]; for (const link of document.querySelectorAll('a[href]')) { const href = absolute(link.getAttribute('href').trim()); link.setAttribute('href', href.startsWith(here + '#') ? href.slice(here.length) : href); }
      for (const image of document.querySelectorAll('img[src]')) image.setAttribute('src', absolute(image.getAttribute('src').trim()));
    }
    // The heading of a page is its title without the name of the website.
    const whole = document.body, tops = [...document.querySelectorAll('h1')].map(el => el.textContent.replace(/\s+/g, ' ').trim()).filter(Boolean), title = document.querySelector('meta[property="og:title"]')?.content || document.title || document.querySelector('h1')?.textContent || ''; let found = null;
    if (Readability && whole) { try { found = new Readability(document.cloneNode(true), { serializer:element => element }).parse(); } catch (error) { console.warn('Could not find the article in this page:', error); } }
    // A short result usually means that the page is not an article, so all of it is kept.
    const article = found?.content && (found.textContent || '').trim().length > 200 ? found.content : whole;
    const named = (found?.title || title).replace(/\s+/g, ' ').trim(), top = tops.find(text => text.length > 3 && named.startsWith(text)); return { title:top || named, article, byline:(found?.byline || '').replace(/\s+/g, ' ').trim(), site:found?.siteName || '' };
  }
  root.HtmlImport = Object.freeze({ toMarkdown, readPage, readFormulas });
})(globalThis);
