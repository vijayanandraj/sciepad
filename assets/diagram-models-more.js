/* Editable models for mind maps, user journeys, block diagrams and architecture diagrams.
   Each has nodes (a map from id to { id, label, … }), rename(), removeNode() and serialize(), so the studio can treat them alike.
   As in diagram-models.js, lines that are not understood stay in place, or the diagram is edited as code. */
(function (root) {
  'use strict';
  const { register, text:{ decodeLabel, quotedLabel, unquote, unsupported } } = root.DiagramModels;
  const finish = (model, out) => { while (out.length && !out.at(-1)) out.pop(); return [...model.prelude, model.header, ...out].join('\n'); };
  // Characters that would end a piece of text early are written as numbered ones.
  const numbered = (text, special) => text.replace(new RegExp(`#(?=\\w+;)|${special.source}`, 'g'), c => `#${c.charCodeAt(0)};`);
  const oneLine = text => text.replace(/\s*\n\s*/g, ' ').trim();

  /* ---------- Mind map ---------- */
  const IDEA_SHAPES = { circle:['((', '))'], hexagon:['{{', '}}'], bang:['))', '(('], rect:['[', ']'], round:['(', ')'], cloud:[')', '('] };
  class MindmapModel {
    constructor(source) { this.type = 'mindmap'; this.prelude = source.prelude; this.header = source.header; this.st = []; }
    ideas() { return this.st.filter(s => s.t === 'idea'); }
    get nodes() { return new Map(this.ideas().map((idea, i) => [String(i), { id:String(i), label:idea.label, shape:idea.shape, depth:idea.depth }])); }
    item(id) { return this.ideas()[Number(id)]; }
    idOf(item) { return String(this.ideas().indexOf(item)); }
    /* An idea with everything under it, as positions in the list. */
    span(item) { const start = this.st.indexOf(item); let end = start + 1; while (end < this.st.length && (this.st[end].t !== 'idea' || this.st[end].depth > item.depth)) end++; while (end > start + 1 && this.st[end - 1].t !== 'idea') end--; return [start, end]; }
    parent(item) { for (let i = this.st.indexOf(item) - 1; i >= 0; i--) if (this.st[i].t === 'idea' && this.st[i].depth < item.depth) return this.st[i]; return null; }
    children(item) { const [start, end] = this.span(item); return this.st.slice(start + 1, end).filter(s => s.t === 'idea' && s.depth === item.depth + 1); }
    holds(item, other) { const [start, end] = this.span(item), at = this.st.indexOf(other); return at >= start && at < end; }
    addChild(parent, make = {}) { const item = { t:'idea', depth:parent.depth + 1, shape:'plain', label:'Idea', extra:[], ...make }; this.st.splice(this.span(parent)[1], 0, item); return item; }
    addAfter(item, make = {}) { if (!item.depth) return this.addChild(item, make); const next = { t:'idea', depth:item.depth, shape:'plain', label:'Idea', extra:[], ...make }; this.st.splice(this.span(item)[1], 0, next); return next; }
    /* Moves an idea and its branch under another idea, or next to one. */
    move(item, target, place = 'inside') {
      if (!target.depth) place = 'inside'; // nothing goes next to the main idea
      if (!item.depth) throw new Error('The main idea stays in the middle'); if (this.holds(item, target)) throw new Error('An idea cannot be moved into its own branch');
      const [start, end] = this.span(item), part = this.st.splice(start, end - start), shift = target.depth + (place === 'inside' ? 1 : 0) - item.depth;
      for (const s of part) if (s.t === 'idea') s.depth += shift;
      this.st.splice(place === 'before' ? this.st.indexOf(target) : this.span(target)[1], 0, ...part);
    }
    copy(item) { const [start, end] = this.span(item), part = this.st.slice(start, end).map(s => s.t === 'idea' ? { ...s, extra:[...s.extra] } : { ...s }); this.st.splice(end, 0, ...part); return part[0]; }
    removeNode(id) { const item = this.item(id); if (!item.depth) throw new Error('A mind map needs its main idea'); const [start, end] = this.span(item); this.st.splice(start, end - start); }
    rename(id, text) { if (text.trim()) this.item(id).label = text.trim(); return id; }
    serialize() {
      const out = []; let depth = 0;
      for (const s of this.st) {
        if (s.t !== 'idea') { out.push(s.text ? '  '.repeat(depth + 1) + s.text : ''); continue; }
        depth = s.depth; const [open, close] = IDEA_SHAPES[s.shape] || [], margin = '  '.repeat(depth + 1);
        const label = s.markdown ? '"`' + s.label + '`"' : /^[\p{L}\p{N}][\p{L}\p{N} _,.!?'&-]*$/u.test(s.label) ? s.label : `"${quotedLabel(s.label)}"`;
        out.push(margin + (open ? (s.name || '') + open + label + close : numbered(s.label.trim(), /[()[\]{}"%;]|^:+/g).replace(/\n/g, '<br/>')));
        for (const line of s.extra) out.push(margin + line);
      }
      return finish(this, out);
    }
  }
  function parseMindmap(source) {
    const model = new MindmapModel(source), above = [];
    for (const line of source.body) {
      const text = line.trim(); if (!text || text.startsWith('%%')) { model.st.push({ t:'raw', text }); continue; }
      const last = model.ideas().at(-1); if (text.startsWith(':::') || /^::icon\(/i.test(text)) { if (!last) return unsupported('mindmap', 'it starts with a style instead of an idea'); last.extra.push(text); continue; }
      const level = line.match(/^\s*/)[0].length; while (above.length && above.at(-1).level >= level) above.pop(); if (last && !above.length) return unsupported('mindmap', 'it has more than one main idea');
      const item = { t:'idea', depth:above.length, shape:'plain', extra:[] }, name = text.match(/^[^([\n){}]*/)[0], rest = text.slice(name.length);
      if (!rest) item.label = decodeLabel(text);
      else {
        const found = Object.entries(IDEA_SHAPES).find(([, [open, close]]) => rest.startsWith(open) && rest.endsWith(close) && rest.length >= open.length + close.length) || (rest.startsWith('(-') && rest.endsWith('-)') ? ['cloud', ['(-', '-)']] : null); if (!found) return unsupported('mindmap', `this line is only editable as code: ${text}`);
        const [shape, [open, close]] = found, inner = rest.slice(open.length, rest.length - close.length).trim(); if (!inner.startsWith('"') && /[()[\]{}]/.test(inner)) return unsupported('mindmap', `this line is only editable as code: ${text}`);
        item.shape = shape; item.name = name; item.label = decodeLabel(unquote(inner)); if (/^`[\s\S]*`$/.test(item.label)) { item.label = item.label.slice(1, -1); item.markdown = true; }
      }
      above.push({ level }); model.st.push(item);
    }
    return model.ideas().length ? model : unsupported('mindmap', 'it has no ideas yet');
  }

  /* ---------- User journey ---------- */
  const JOURNEY_SPECIAL = /[:;#]/g, journeyText = text => text.replace(JOURNEY_SPECIAL, c => `#${c.charCodeAt(0)};`).replace(/\s*\n\s*/g, '<br>').trim() || 'Step';
  class JourneyModel {
    constructor(source) { this.type = 'journey'; this.prelude = source.prelude; this.header = source.header; this.st = []; }
    steps() { return this.st.filter(s => s.t === 'task'); }
    sections() { return this.st.filter(s => s.t === 'section'); }
    title() { return this.st.find(s => s.t === 'title'); }
    people() { return [...new Set(this.steps().flatMap(step => step.people))].sort(); }
    /* Steps are t0, t1…, sections s0, s1…, people "p:Name". */
    get nodes() {
      const map = new Map(); this.steps().forEach((step, i) => map.set('t' + i, { id:'t' + i, label:step.text, item:step })); this.sections().forEach((section, i) => map.set('s' + i, { id:'s' + i, label:section.text, item:section }));
      for (const name of this.people()) map.set('p:' + name, { id:'p:' + name, label:name, person:true }); if (this.title()) map.set('title', { id:'title', label:this.title().text, item:this.title() }); return map;
    }
    item(id) { return this.nodes.get(id)?.item; }
    idOf(item) { return item.t === 'title' ? 'title' : item.t === 'task' ? 't' + this.steps().indexOf(item) : 's' + this.sections().indexOf(item); }
    sectionOf(step) { for (let i = this.st.indexOf(step) - 1; i >= 0; i--) if (this.st[i].t === 'section') return this.st[i]; return null; }
    stepsIn(section) { const out = []; for (let i = this.st.indexOf(section) + 1; i < this.st.length && this.st[i].t !== 'section'; i++) if (this.st[i].t === 'task') out.push(this.st[i]); return out; }
    /* spot: { ref, side: 'before' | 'after' }, or null for the end. */
    insert(items, spot) { const last = this.st.findLastIndex(s => s.t === 'task' || s.t === 'section'), at = spot ? this.st.indexOf(spot.ref) + (spot.side === 'after' ? 1 : 0) : last < 0 ? this.st.length : last + 1; this.st.splice(at, 0, ...items); return items[0]; }
    addStep(make = {}, spot = null) { return this.insert([{ t:'task', text:'Step', score:3, people:[], ...make }], spot); }
    /* A section is only drawn when it holds a step, so it comes with one. Steps after the place it is put in join it. */
    addSection(text, spot = null) { const section = { t:'section', text }, rest = spot && this.st.slice(this.st.indexOf(spot.ref) + (spot.side === 'after' ? 1 : 0)), joins = rest?.find(s => s.t === 'task' || s.t === 'section')?.t === 'task'; this.insert(joins ? [section] : [section, { t:'task', text:'Step', score:3, people:[] }], spot); return section; }
    move(step, spot) { if (spot.ref === step) return; this.st = this.st.filter(s => s !== step); this.insert([step], spot); this.tidy(); }
    moveSection(section, before) { const part = [section, ...this.stepsIn(section)]; this.st = this.st.filter(s => !part.includes(s)); this.insert(part, before ? { ref:before, side:'before' } : null); }
    /* Mermaid leaves out a section without steps. */
    tidy() { this.st = this.st.filter(s => s.t !== 'section' || this.stepsIn(s).length); }
    setTitle(text) { const line = this.title(), value = oneLine(text); if (!value) this.st = this.st.filter(s => s !== line); else if (line) line.text = value; else this.st.unshift({ t:'title', text:value }); }
    setPeople(step, names) { step.people = [...new Set(names.map(name => name.trim()).filter(Boolean))]; }
    nextPerson() { const people = this.people(); let n = people.length + 1; while (people.includes('Person ' + n)) n++; return 'Person ' + n; }
    removeNode(id) {
      if (id.startsWith('p:')) { for (const step of this.steps()) step.people = step.people.filter(name => name !== id.slice(2)); return; }
      const item = this.item(id); if (item.t === 'task' && this.steps().length === 1) throw new Error('A journey needs at least one step'); this.st = this.st.filter(s => s !== item); if (item.t === 'task') this.tidy();
    }
    rename(id, text) {
      if (id === 'title') { this.setTitle(text); return id; } if (!text.trim()) return id;
      if (id.startsWith('p:')) { const name = oneLine(text); for (const step of this.steps()) this.setPeople(step, step.people.map(person => person === id.slice(2) ? name : person)); return 'p:' + name; }
      this.item(id).text = text.trim(); return id;
    }
    serialize() {
      const out = []; let inside = false;
      for (const s of this.st) {
        if (s.t === 'title') out.push('  title ' + journeyText(s.text).replace(/<br>/g, ' ')); else if (s.t === 'section') { inside = true; out.push('  section ' + journeyText(s.text)); }
        else if (s.t === 'task') out.push(`${inside ? '    ' : '  '}${journeyText(s.text)}: ${s.score}${s.people.length ? ': ' + s.people.map(name => name.replace(/[:;#,]/g, c => `#${c.charCodeAt(0)};`)).join(', ') : ''}`);
        else out.push(s.text ? '  ' + s.text : '');
      }
      return finish(this, out);
    }
  }
  function parseJourney(source) {
    const model = new JourneyModel(source), plain = text => text.replace(/#(\d+);/g, '\u0001$1\u0002'), back = text => decodeLabel(text.replace(/\u0001(\d+)\u0002/g, '#$1;')).trim();
    for (const line of source.body) {
      const text = line.trim(), safe = plain(text); let m;
      if (!text || /^(%%|#|accTitle|accDescr)/.test(text)) { model.st.push({ t:'raw', text }); continue; }
      if (/[;#]/.test(safe)) return unsupported('journey', `this line is only editable as code: ${text}`);
      if ((m = safe.match(/^title\s+(.+)$/i))) { if (model.title()) return unsupported('journey', 'it has more than one title'); model.st.push({ t:'title', text:back(m[1]) }); continue; }
      if ((m = safe.match(/^section\s+([^:]+)$/i))) { model.st.push({ t:'section', text:back(m[1]) }); continue; }
      if ((m = safe.match(/^([^:]+):\s*(-?\d+(?:\.\d+)?)\s*(?::([^:]*))?$/))) { model.st.push({ t:'task', text:back(m[1]), score:Number(m[2]), people:(m[3] || '').split(',').map(back).filter(Boolean) }); continue; }
      return unsupported('journey', `this line is only editable as code: ${text}`);
    }
    return model;
  }

  /* ---------- Block diagram ---------- */
  const BLOCK_SHAPES = { doublecircle:['(((', ')))'], stadium:['([', '])'], subroutine:['[[', ']]'], cylinder:['[(', ')]'], circle:['((', '))'], hexagon:['{{', '}}'], lean_r:['[/', '/]'], lean_l:['[\\', '\\]'], trapezoid:['[/', '\\]'], inv_trapezoid:['[\\', '/]'], rect:['[', ']'], round:['(', ')'], diamond:['{', '}'], flag:['>', ']'] };
  const BLOCK_ID = /[^([\n\-){}\s<>:=,;"]+/y;
  class BlockModel {
    constructor(source) { this.type = 'block'; this.prelude = source.prelude; this.header = source.header; this.top = { t:'group', id:null, children:[], columns:null }; this.links = []; this.styles = []; }
    /* Every block with the group it is in. Empty spaces have no name, so they count as "space 0", "space 1"… */
    walk() { const out = []; let spaces = 0; const visit = group => { for (const item of group.children) { out.push({ item, group, id:item.t === 'space' ? 'space ' + spaces++ : item.id }); if (item.t === 'group') visit(item); } }; visit(this.top); return out; }
    get nodes() { return new Map(this.walk().filter(({ item }) => item.t !== 'group').map(({ item, id }) => [id, { id, label:item.t === 'space' ? 'Empty space' : item.label, shape:item.shape, space:item.t === 'space', width:item.width, item }])); }
    groups() { return this.walk().filter(({ item }) => item.t === 'group').map(({ item }) => item); }
    group(id) { return this.groups().find(group => group.id === id); }
    isGroup(id) { return !!this.group(id); }
    edges() { return this.links; }
    find(id) { return this.walk().find(entry => entry.id === id); }
    item(id) { return this.find(id)?.item; }
    idOf(item) { return this.walk().find(entry => entry.item === item)?.id; }
    nextId(stem) { const taken = new Set(this.walk().map(entry => entry.id)); if (!stem) for (let code = 97; code <= 122; code++) if (code !== 120 && !taken.has(String.fromCharCode(code))) return String.fromCharCode(code); stem ||= 'block'; let n = 1; while (taken.has(stem + n)) n++; return stem + n; }
    fresh(make) { return make.space ? { t:'space', width:1 } : make.group ? { t:'group', id:this.nextId('group'), label:'', width:1, columns:1, children:[{ t:'block', id:this.nextId(), label:'Block', shape:'rect', width:1 }] } : { t:'block', id:this.nextId(), width:1, ...make, label:make.label }; }
    /* spot: { group, index } or { fill } to take the place of an empty space. */
    place(item, spot) {
      if (spot?.fill) { const entry = this.walk().find(e => e.item === spot.fill); if (entry) { const at = entry.group.children.indexOf(spot.fill), before = Math.min(spot.offset || 0, spot.fill.width - 1), after = spot.fill.width - before - Math.min(item.width, spot.fill.width - before); entry.group.children.splice(at, 1, ...(before ? [{ t:'space', width:before }] : []), item, ...(after ? [{ t:'space', width:after }] : [])); return item; } }
      const group = spot?.group || this.top; group.children.splice(spot?.index ?? group.children.length, 0, item); return item;
    }
    add(make, spot) { const item = this.fresh(make); this.place(item, spot); this.reflow(); return item; }
    /* Mermaid lets a wide block run out of the grid when too few columns are left in its row. Empty spaces in front of it push it to the next row, and go again when it fits. */
    reflow() {
      for (const group of [this.top, ...this.groups()]) {
        const columns = group.columns || 0, out = []; let at = 0; if (columns < 2) continue;
        for (const item of group.children) {
          if (item.t !== 'space' && item.width > 1 && item.width <= columns && at % columns + item.width > columns) { while (out.at(-1)?.t === 'space') at -= out.pop().width; const pad = at % columns + item.width > columns ? columns - at % columns : 0; if (pad) { out.push({ t:'space', width:pad }); at += pad; } }
          out.push(item); at += item.t === 'space' ? item.width : Math.min(item.width, columns - at % columns);
        }
        group.children = out;
      }
    }
    setWidth(id, width) { this.item(id).width = Math.max(1, width); this.reflow(); }
    setColumns(group, columns) { group.columns = columns || null; this.reflow(); }
    move(item, spot) {
      if (spot.fill === item) return; if (item.t === 'group') { const inside = group => group === item || group.children.some(child => child.t === 'group' && inside(child)); for (const group of [spot.group, this.walk().find(e => e.item === spot.fill)?.group]) for (let at = group; at; at = this.walk().find(e => e.item === at)?.group) if (at === item) throw new Error('A group cannot be moved into itself'); }
      const from = this.walk().find(entry => entry.item === item).group, at = from.children.indexOf(item), index = spot.group === from && spot.index > at ? spot.index - 1 : spot.index;
      from.children.splice(at, 1); this.place(item, { ...spot, index }); this.tidy(); this.reflow();
    }
    swapNodes(a, b) { const one = this.find(a), two = this.find(b), i = one.group.children.indexOf(one.item), j = two.group.children.indexOf(two.item); one.group.children[i] = two.item; two.group.children[j] = one.item; }
    /* Mermaid does not accept a group that holds nothing. */
    tidy() { for (const { item, group } of this.walk().reverse()) if (item.t === 'group' && !item.children.some(child => child.t !== 'space')) { group.children = group.children.filter(child => child !== item); this.forget([item.id]); } }
    forget(ids) { this.links = this.links.filter(edge => !ids.includes(edge.from) && !ids.includes(edge.to)); for (const s of this.styles) s.ids = s.ids?.filter(id => !ids.includes(id)); this.styles = this.styles.filter(s => !s.ids || s.ids.length); }
    removeNode(id) { const { item, group } = this.find(id); if (item.t !== 'space' && this.walk().filter(entry => entry.item.t === 'block').length === 1) throw new Error('A diagram needs at least one block'); group.children = group.children.filter(child => child !== item); if (item.t !== 'space') this.forget([id]); this.tidy(); this.reflow(); }
    /* Takes a group away and leaves its blocks where it was. */
    ungroup(id) { const { item, group } = this.find(id); group.children.splice(group.children.indexOf(item), 1, ...item.children); this.forget([id]); this.reflow(); }
    connect(from, to, props = {}) { const edge = { from, to, arrow:'-->', label:'', ...props }; this.links.push(edge); return edge; }
    removeEdge(edge) { this.links = this.links.filter(e => e !== edge); }
    keeping(change) { return change(); }
    rename(id, text) { const item = this.item(id); if (item && item.t !== 'space' && text.trim()) item.label = text.trim(); return id; }
    styleOf(id) { return this.styles.find(s => s.t === 'style' && s.ids.includes(id))?.css || ''; }
    setStyle(id, css) { for (const s of this.styles) if (s.t === 'style') s.ids = s.ids.filter(entry => entry !== id); this.styles = this.styles.filter(s => s.t !== 'style' || s.ids.length); if (css) this.styles.push({ t:'style', ids:[id], css }); }
    /* The cells of a group's grid, in the order Mermaid fills them: [{ item, row, column, span }]. */
    cells(group) {
      let at = 0; const columns = group.columns || 0;
      return group.children.flatMap(item => (item.t === 'space' ? Array.from({ length:item.width }, (_, offset) => ({ item, offset, width:1 })) : [{ item, width:item.width }])).map(cell => { const row = columns ? Math.floor(at / columns) : 0, column = columns ? at % columns : at; at += columns ? Math.min(cell.width, columns - column) : cell.width; return { ...cell, row, column }; });
    }
    serialize() {
      const out = [], size = item => item.width > 1 ? ':' + item.width : '';
      const text = item => item.t === 'space' ? 'space' + size(item) : item.arrow ? `${item.id}<["${quotedLabel(item.label || ' ')}"]>(${item.arrow})${size(item)}` : item.shape === 'rect' && item.label === item.id ? item.id + size(item) : `${item.id}${BLOCK_SHAPES[item.shape][0]}"${quotedLabel(item.label)}"${BLOCK_SHAPES[item.shape][1]}${size(item)}`;
      const write = (group, depth) => {
        const margin = '  '.repeat(depth); if (group.columns !== null) out.push(`${margin}columns ${group.columns || 'auto'}`); let row = [], current = 0; const flush = () => { if (row.length) out.push(margin + row.join(' ')); row = []; }, rows = new Map(this.cells(group).reverse().map(cell => [cell.item, cell.row]));
        for (const item of group.children) {
          if (rows.get(item) !== current) { flush(); current = rows.get(item); } if (item.t !== 'group') { row.push(text(item)); continue; }
          flush(); out.push(`${margin}block:${item.id}${item.label ? `["${quotedLabel(item.label)}"]` : ''}${size(item)}`); write(item, depth + 1); out.push(margin + 'end');
        }
        flush();
      };
      write(this.top, 1);
      for (const edge of this.links) out.push(`  ${edge.from} ${edge.label ? `${edge.arrow.startsWith('=') ? '==' : edge.arrow.startsWith('-.') ? '-.' : '--'} "${quotedLabel(edge.label)}" ` : ''}${edge.arrow} ${edge.to}`);
      for (const s of this.styles) out.push('  ' + (s.t === 'raw' ? s.text : s.t === 'style' ? `style ${s.ids.join(',')} ${s.css}` : `class ${s.ids.join(',')} ${s.name}`));
      return finish(this, out);
    }
  }
  function readBlock(text, at) {
    BLOCK_ID.lastIndex = at; const id = BLOCK_ID.exec(text)?.[0]; if (!id) return null; let pos = at + id.length; const item = { t:'block', id, shape:'rect', label:id, width:1 };
    if (text.startsWith('<[', pos)) {
      const m = /<\[\s*"([^"]*)"\s*\]>\s*\(([^)]*)\)/y; m.lastIndex = pos; const found = m.exec(text); if (!found) return null;
      Object.assign(item, { label:decodeLabel(found[1]).trim(), arrow:found[2].split(',').map(part => part.trim()).filter(Boolean).join(', '), given:true }); pos += found[0].length;
    } else for (const [shape, [open, close]] of Object.entries(BLOCK_SHAPES)) {
      if (!text.startsWith(open, pos)) continue; const quote = /\s*"([^"]*)"\s*/y; quote.lastIndex = pos + open.length; const found = quote.exec(text); if (!found || !text.startsWith(close, quote.lastIndex)) continue;
      Object.assign(item, { shape, label:decodeLabel(found[1]), given:true }); pos = quote.lastIndex + close.length; break;
    }
    if (!item.given && /[[({<>]/.test(text[pos] || '')) return null;
    const size = /:(\d+)/y; size.lastIndex = pos; const width = size.exec(text); if (width) { item.width = Math.max(1, Number(width[1])); pos = size.lastIndex; }
    return { item, pos };
  }
  function parseBlock(source) {
    const model = new BlockModel(source), stack = [model.top], known = new Map(), code = text => unsupported('block', `this line is only editable as code: ${text}`); let unnamed = 0;
    const meet = item => { const { given, ...rest } = item, old = known.get(item.id); if (!old) { known.set(item.id, rest); stack.at(-1).children.push(rest); } else if (given) Object.assign(old, { shape:rest.shape, label:rest.label, ...(rest.arrow ? { arrow:rest.arrow } : {}) }); };
    for (const line of source.body) {
      const text = line.trim(); let m;
      if (!text) continue; if (/^(%%|classDef\b|accTitle|accDescr)/.test(text)) { model.styles.push({ t:'raw', text }); continue; }
      if ((m = text.match(/^style\s+(\S+(?:\s*,\s*\w+)*)\s+(.+?);?$/))) { model.styles.push({ t:'style', ids:m[1].split(/\s*,\s*/), css:m[2] }); continue; }
      if ((m = text.match(/^class\s+(\S+(?:\s*,\s*\w+)*)\s+([\w-]+);?$/))) { model.styles.push({ t:'class', ids:m[1].split(/\s*,\s*/), name:m[2] }); continue; }
      let pos = 0; const skip = () => { while (/\s/.test(text[pos] || '')) pos++; };
      for (skip(); pos < text.length; skip()) {
        const rest = text.slice(pos);
        if ((m = rest.match(/^columns\s+(auto|\d+)(?=\s|$)/))) { stack.at(-1).columns = m[1] === 'auto' ? 0 : Number(m[1]); pos += m[0].length; continue; }
        if ((m = rest.match(/^space(?::(\d+))?(?=\s|$)/))) { stack.at(-1).children.push({ t:'space', width:Math.max(1, Number(m[1] || 1)) }); pos += m[0].length; continue; }
        if (/^end(?=\s|$)/.test(rest)) { const group = stack.pop(); if (!stack.length) return unsupported('block', 'it has an unmatched “end”'); if (!group.children.length) return unsupported('block', 'a group is empty'); pos += 3; continue; }
        if ((m = rest.match(/^block:/))) { const read = readBlock(text, pos + 6); if (!read || known.has(read.item.id)) return code(text); const { item } = read, group = { t:'group', id:item.id, label:item.given ? item.label : '', width:item.width, columns:null, children:[] }; known.set(group.id, group); stack.at(-1).children.push(group); stack.push(group); pos = read.pos; continue; }
        if (/^block(?=\s|$)/.test(rest)) { let id; do id = 'group' + ++unnamed; while (known.has(id) || source.body.some(other => new RegExp(`\\b${id}\\b`).test(other))); const group = { t:'group', id, label:'', width:1, columns:null, children:[] }; known.set(id, group); stack.at(-1).children.push(group); stack.push(group); pos += 5; continue; }
        const first = readBlock(text, pos); if (!first) return code(text); pos = first.pos; skip();
        const link = text.slice(pos).match(/^(?:([xo<]?(?:--|==|-\.))\s*"([^"]*)"\s*)?([xo<]?(?:--+[-xo>]|==+[=xo>]|-?\.+-[xo>]?))\s*/); meet(first.item); if (!link) continue;
        pos += link[0].length; const second = readBlock(text, pos); if (!second) return code(text); pos = second.pos; meet(second.item); skip(); if (/^(?:[xo<]?--|[xo<]?==|[xo<]?-\.)/.test(text.slice(pos))) return code(text);
        model.links.push({ from:first.item.id, to:second.item.id, label:decodeLabel(link[2] || ''), arrow:(/^[xo<]/.test(link[1] || '') ? link[1][0] : '') + link[3] });
      }
    }
    if (stack.length > 1) return unsupported('block', 'a group is missing its “end”');
    return model.walk().some(entry => entry.item.t === 'block') ? model : unsupported('block', 'it has no blocks yet');
  }

  /* ---------- Architecture ---------- */
  const OPPOSITE = { L:'R', R:'L', T:'B', B:'T' }, ARCH_ID = '\\w(?:[-\\w]*\\w)?', ARCH_TITLE = '\\[(?:"(?:[^"\\\\]|\\\\.)*"|\'(?:[^\'\\\\]|\\\\.)*\'|[^\\[\\]]+)\\]';
  const archTitle = label => /^[\p{L}\p{N}][\p{L}\p{N} _,.!?&/+-]*$/u.test(label) ? `[${label}]` : `["${numbered(oneLine(label), /["\\]/g)}"]`;
  const readTitle = raw => { const text = raw.slice(1, -1).trim(); return decodeLabel(/^(["']).*\1$/.test(text) ? text.slice(1, -1).replace(/\\(["'])/g, '$1') : text).trim(); };
  class ArchitectureModel {
    constructor(source) { this.type = 'architecture'; this.prelude = source.prelude; this.header = source.header; this.st = []; }
    get nodes() { return new Map(this.st.filter(s => s.t === 'service' || s.t === 'junction').map(s => [s.id, s.t === 'junction' ? { ...s, label:'Junction', junction:true } : s])); }
    groups() { return this.st.filter(s => s.t === 'group'); }
    group(id) { return this.groups().find(group => group.id === id); }
    isGroup(id) { return !!this.group(id); }
    edges() { return this.st.filter(s => s.t === 'edge'); }
    item(id) { return this.st.find(s => s.id === id && s.t !== 'edge'); }
    nextId(stem = 'service') { let n = 1; while (this.item(stem + n)) n++; return stem + n; }
    membership() { return new Map(this.st.filter(s => s.id && s.in).map(s => [s.id, s.in])); }
    insert(s) { const rank = { group:['group'], service:['group', 'service', 'junction'], junction:['group', 'service', 'junction'] }[s.t], at = rank ? this.st.findLastIndex(other => rank.includes(other.t)) + 1 : this.st.length; this.st.splice(at || (s.t === 'group' ? Math.max(0, this.st.findIndex(other => other.t !== 'raw')) : this.st.length), 0, s); return s; }
    addNode(make = {}, groupId = null) { const t = make.junction ? 'junction' : 'service', { junction:_, ...rest } = make, id = this.nextId(t); this.insert({ t, id, ...(t === 'service' ? { icon:'server', label:'Service' } : {}), ...rest, in:groupId || undefined }); return id; }
    sideTaken(id, side) { return this.edges().some(e => (e.from === id && e.fromSide === side) || (e.to === id && e.toSide === side)); }
    connect(from, to, props = {}) { if (from === to) throw new Error('A service cannot be connected to itself'); return this.insert({ t:'edge', from, to, fromSide:'R', toSide:'L', left:'', right:'>', label:'', ...props }); }
    /* Adds a service on one side of another, connected to it and in the same group. */
    attach(id, side, make) { const next = this.addNode(make, this.item(id).in || null); this.connect(id, next, { fromSide:side, toSide:OPPOSITE[side] }); return next; }
    /* Puts one service on a given side of another: by turning the line between them, or with a new one. */
    beside(id, other, side) { const edge = this.edges().find(e => (e.from === id && e.to === other) || (e.to === id && e.from === other)); if (!edge) return this.connect(other, id, { fromSide:side, toSide:OPPOSITE[side] }); const near = edge.from === other ? 'from' : 'to', far = near === 'from' ? 'to' : 'from'; edge[near + 'Side'] = side; edge[far + 'Side'] = OPPOSITE[side]; return edge; }
    splitEdge(edge, id) { const { to, toSide, right } = edge; edge.to = id; edge.toSide = OPPOSITE[edge.fromSide]; edge.right = this.item(id).t === 'junction' ? '' : right; edge.toGroup = false; return this.connect(id, to, { fromSide:OPPOSITE[toSide], toSide, right }); }
    removeEdge(edge) { this.st = this.st.filter(s => s !== edge); }
    keeping(change) { return change(); }
    removeNode(id) {
      this.st = this.st.filter(s => s.id !== id && !(s.t === 'edge' && (s.from === id || s.to === id))); for (const s of this.st) if (s.t === 'align') s.ids = s.ids.filter(entry => entry !== id); this.st = this.st.filter(s => s.t !== 'align' || s.ids.length > 1);
    }
    swapNodes(a, b) { const flip = id => id === a ? b : id === b ? a : id, one = this.item(a), two = this.item(b); [one.in, two.in] = [two.in, one.in]; for (const s of this.st) if (s.t === 'edge') { s.from = flip(s.from); s.to = flip(s.to); } else if (s.t === 'align') s.ids = s.ids.map(flip); }
    moveToGroup(id, groupId) { this.item(id).in = groupId || undefined; }
    addGroup(label, members = [], parent) { const id = this.nextId('group'); this.insert({ t:'group', id, icon:'cloud', label, in:parent || undefined }); for (const member of members) this.item(member).in = id; return id; }
    ungroup(id) { const up = this.group(id).in; for (const s of this.st) if (s.in === id) s.in = up; this.st = this.st.filter(s => !(s.t === 'group' && s.id === id)); }
    rename(id, text) { const item = this.item(id); if (item && item.t !== 'junction' && text.trim()) item.label = oneLine(text); return id; }
    serialize() {
      // A group has to come before what is in it.
      const groups = [], visit = group => { if (!group || groups.includes(group)) return; visit(this.group(group.in)); groups.push(group); }; for (const group of this.groups()) visit(group);
      const seen = new Set(), ordered = this.st.every(s => { if (s.t === 'group') seen.add(s.id); return !s.in || seen.has(s.in); }); if (!ordered) { const at = Math.max(0, this.st.findIndex(s => s.t !== 'raw')); this.st = this.st.filter(s => s.t !== 'group'); this.st.splice(at, 0, ...groups); }
      const out = this.st.map(s => {
        if (s.t === 'raw') return s.text ? '  ' + s.text : ''; if (s.t === 'align') return `  align ${s.way} ${s.ids.join(' ')}`; const home = s.in ? ` in ${s.in}` : ''; if (s.t === 'junction') return `  junction ${s.id}${home}`;
        if (s.t !== 'edge') return `  ${s.t} ${s.id}${s.iconText ? `("${s.iconText}")` : s.icon ? `(${s.icon})` : ''}${s.label ? archTitle(s.label) : ''}${home}`;
        const a = this.item(s.from)?.in, b = this.item(s.to)?.in, edge = (flag, own) => flag && own && a !== b ? '{group}' : ''; return `  ${s.from}${edge(s.fromGroup, a)}:${s.fromSide} ${s.left}-${s.label ? archTitle(s.label) : ''}-${s.right} ${s.toSide}:${s.to}${edge(s.toGroup, b)}`;
      });
      return finish(this, out);
    }
  }
  function parseArchitecture(source) {
    const model = new ArchitectureModel(source), home = `(?:\\s+in\\s+(${ARCH_ID}))?`, piece = new RegExp(`^(group|service)\\s+(${ARCH_ID})\\s*(?:\\(([\\w:-]+)\\)|\\("((?:[^"\\\\]|\\\\.)*)"\\)|"([^"]*)")?\\s*(${ARCH_TITLE})?${home}$`);
    const line = new RegExp(`^(${ARCH_ID})(\\{group\\})?\\s*:\\s*([LRTB])\\s*(<)?\\s*-(?:\\s*(${ARCH_TITLE})\\s*)?-\\s*(>)?\\s*([LRTB])\\s*:\\s*(${ARCH_ID})(\\{group\\})?$`);
    for (const raw of source.body) {
      const text = raw.trim(); let m; if (!text || /^(%%|title\b|accTitle|accDescr)/.test(text)) { model.st.push({ t:'raw', text }); continue; }
      if ((m = text.match(piece))) { if (m[4] || m[5]) return unsupported('architecture', 'a service shows text instead of an icon'); model.st.push({ t:m[1], id:m[2], icon:m[3], label:m[6] ? readTitle(m[6]) : '', in:m[7] }); continue; }
      if ((m = text.match(new RegExp(`^junction\\s+(${ARCH_ID})${home}$`)))) { model.st.push({ t:'junction', id:m[1], in:m[2] }); continue; }
      if ((m = text.match(/^align\s+(row|column)\s+(.+)$/))) { model.st.push({ t:'align', way:m[1], ids:m[2].split(/\s+/) }); continue; }
      if ((m = text.match(line))) { model.st.push({ t:'edge', from:m[1], fromGroup:!!m[2], fromSide:m[3], left:m[4] || '', label:m[5] ? readTitle(m[5]) : '', right:m[6] || '', toSide:m[7], to:m[8], toGroup:!!m[9] }); continue; }
      return unsupported('architecture', `this line is only editable as code: ${text}`);
    }
    return model;
  }

  register('mindmap', /^mindmap$/i, parseMindmap); register('journey', /^journey$/i, parseJourney); register('block', /^block(?:-beta)?$/, parseBlock); register('architecture', /^architecture(?:-beta)?$/, parseArchitecture);
  root.DiagramShapes = Object.freeze({ IDEAS:Object.keys(IDEA_SHAPES), BLOCKS:Object.keys(BLOCK_SHAPES), OPPOSITE });
})(globalThis);
