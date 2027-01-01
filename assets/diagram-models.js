/* Editable models of Mermaid source, used by the diagram studio.
   A diagram is kept as an ordered list of statements. Lines a parser does not recognise stay in place as
   'raw' statements and are written back untouched, so visual edits never drop hand-written Mermaid. */
(function (root) {
  'use strict';

  const HEADERS = [
    ['flowchart', /^(?:flowchart|graph)(?:\s+(TB|TD|BT|RL|LR))?\s*;?$/],
    ['state', /^stateDiagram(?:-v2)?$/],
    ['class', /^classDiagram(?:-v2)?$/],
    ['er', /^erDiagram$/],
    ['sequence', /^sequenceDiagram$/],
    ['swimlane', /^swimlane(?:-beta)?(?:\s+(TB|TD|BT|RL|LR))?\s*;?$/],
    ['agentflow', /^agentflow(?:-beta)?(?:\s+(TB|TD|BT|RL|LR))?\s*;?$/]
  ];
  // Swimlanes are flowcharts whose groups are lanes. Agent flows share the lines and groups, and describe a box in "@{ … }".
  const FLOWS = ['flowchart', 'swimlane', 'agentflow'], isFlow = type => FLOWS.includes(type);
  const ID = '[\\p{L}\\p{N}_](?:[\\p{L}\\p{N}_.]|-(?![->.]))*';
  const PLAIN_ID = /^[\p{L}_][\p{L}\p{N}_]*$/u;

  /* Splits off front matter, directives and comments that come before the diagram keyword. */
  function splitSource(text) {
    const lines = text.replace(/\r\n?/g, '\n').split('\n');
    let index = 0;
    while (index < lines.length && !lines[index].trim()) index++;
    if (lines[index]?.trim() === '---') { index++; while (index < lines.length && lines[index].trim() !== '---') index++; index++; }
    while (index < lines.length && (!lines[index].trim() || lines[index].trim().startsWith('%%'))) {
      if (lines[index].includes('%%{') && !lines[index].includes('}%%')) while (index < lines.length && !lines[index].includes('}%%')) index++;
      index++;
    }
    return { prelude:lines.slice(0, index), header:(lines[index] || '').trim(), body:lines.slice(index + 1) };
  }

  /* ---------- Labels ---------- */
  const NAMED = { quot:'"', amp:'&', lt:'<', gt:'>' };
  const decodeEntity = (whole, name) => NAMED[name] ?? (/^\d+$/.test(name) && Number(name) < 0x110000 ? String.fromCodePoint(Number(name)) : whole);
  const decodeLabel = text => text.replace(/<br\s*\/?>/gi, '\n').replace(/#(\w+);/g, decodeEntity);
  // Mermaid reads "#name;" as an entity, ";" as the end of a statement and, in some places, ":" as the start of a label.
  const escapeText = (text, special) => text.replace(/#(?=\w+;)|[;:]/g, c => c === "#" || c.match(special) ? `#${c.charCodeAt(0)};` : c);
  function flowLabel(text) {
    const clean = text.replace(/\r/g, '');
    if (clean && clean === clean.trim() && /^[\p{L}\p{N} _,.!?']+$/u.test(clean) && !/\bend\b/i.test(clean)) return clean;
    return '"' + quotedLabel(clean) + '"';
  }
  const quotedLabel = text => (text.trim() ? text : ' ').replace(/#(?=\w+;)/g, '#35;').replace(/"/g, '#quot;').replace(/\n/g, '<br/>');
  const unquote = text => { const value = text.trim(); return /^"[\s\S]*"$/.test(value) ? value.slice(1, -1) : value; };
  const oneLine = (text, special = /;/g) => escapeText(text, special).replace(/\s*\n\s*/g, '<br/>').trim();
  const quoted = text => oneLine(text, /[;:]/g).replace(/"/g, "'");
  const messageText = text => text.replace(/[#;]/g, c => `#${c.charCodeAt(0)};`).replace(/\s*\n\s*/g, '<br/>').trim();

  /* ---------- Shared graph model (flowchart, swimlanes, agent flow, state, class, ER) ---------- */
  class GraphModel {
    constructor(type, source) { this.type = type; this.prelude = source.prelude; this.header = source.header; this.nodes = new Map(); this.st = []; }
    edges() { return this.st.filter(s => s.t === 'edge'); }
    groups() { return this.st.filter(s => s.t === 'group'); }
    group(id) { return this.st.find(s => s.t === 'group' && s.id === id); }
    isGroup(id) { return !!this.group(id); }
    ensure(id, props = {}) {
      const node = this.nodes.get(id) || { id, label:id };
      Object.assign(node, props); this.nodes.set(id, node); return node;
    }
    mentions(s) { return s.t === 'node' ? [s.id] : s.t === 'edge' ? [s.from, s.to] : []; }
    /* node id -> group id. A node belongs to the first group that closes after naming it, as in Mermaid. */
    membership() {
      const owner = new Map(), stack = [];
      for (const s of this.st) {
        if (s.t === 'group') stack.push({ id:s.id, ids:[] });
        else if (s.t === 'end') { const top = stack.pop(); if (!top) continue; for (const id of top.ids) if (!owner.has(id)) owner.set(id, top.id); stack.at(-1)?.ids.push(top.id); }
        else stack.at(-1)?.ids.push(...this.mentions(s));
      }
      return owner;
    }
    groupEnd(id) {
      let depth = 0; const start = this.st.indexOf(this.group(id));
      for (let i = start; i < this.st.length; i++) { if (this.st[i].t === 'group') depth++; if (this.st[i].t === 'end' && --depth === 0) return i; }
      return this.st.length;
    }
    insertIndex(groupId) {
      if (groupId && this.isGroup(groupId)) return this.groupEnd(groupId);
      for (let i = this.st.length - 1; i >= 0; i--) if (['node', 'edge', 'end', 'group'].includes(this.st[i].t)) return i + 1;
      return this.st.length;
    }
    insert(statement, groupId) { this.st.splice(this.insertIndex(groupId), 0, statement); return statement; }
    /* Runs a change, then re-declares any node that lost its last mention or slipped out of its group. */
    keeping(change, moved = []) {
      const before = this.membership(), empty = this.emptyGroups(), result = change(), after = this.membership();
      const mentioned = new Set(this.st.flatMap(s => this.mentions(s)));
      for (const [id, node] of [...this.nodes]) {
        if (node.pseudo) { if (!mentioned.has(id)) this.nodes.delete(id); continue; }
        if (this.isGroup(id)) continue;
        const home = before.get(id), lost = home && home !== after.get(id) && this.isGroup(home) && !moved.includes(id);
        if (!mentioned.has(id) || lost) this.insert({ t:'node', id }, moved.includes(id) ? null : home);
      }
      if (this.type === 'agentflow' || this.type === 'swimlane') this.dropEmptyGroups(empty);
      return result;
    }
    emptyGroups() { return this.groups().filter(group => !this.st.slice(this.st.indexOf(group) + 1, this.groupEnd(group.id)).some(s => ['node', 'edge', 'group'].includes(s.t))).map(group => group.id); }
    /* Mermaid cannot draw an agent flow that holds nothing, and draws an empty lane across the others. So a group goes with the last thing in it. */
    dropEmptyGroups(known = []) {
      for (let id; (id = this.emptyGroups().find(empty => !known.includes(empty)));) {
        const start = this.st.indexOf(this.group(id)), end = this.groupEnd(id), gone = this.edges().filter(e => e.from === id || e.to === id); this.st = this.st.filter((s, i) => (i < start || i > end) && !gone.includes(s) && s.ref !== id); this.dropLinkStyles(gone);
      }
    }
    nextId() {
      const taken = id => this.nodes.has(id) || this.isGroup(id);
      if (this.type === 'flowchart' || this.type === 'swimlane') for (let code = 65; code <= 90; code++) if (!taken(String.fromCharCode(code))) return String.fromCharCode(code);
      const stem = { flowchart:'n', swimlane:'n', agentflow:'step', state:'State', class:'Class', er:'ENTITY' }[this.type];
      let n = 1; while (taken(stem + n)) n++; return stem + n;
    }
    addNode(props = {}, groupId = null) {
      const id = props.id || this.nextId(); this.ensure(id, { label:id, ...props, id }); this.insert({ t:'node', id }, groupId); return id;
    }
    newEdge(from, to, props = {}) {
      const defaults = { flowchart:{ arrow:'-->' }, swimlane:{ arrow:'-->' }, agentflow:{ arrow:'-->' }, state:{}, class:{ left:'', line:'--', right:'>' }, er:{ left:'||', line:'--', right:'o{', label:'has' } }[this.type];
      return { t:'edge', from, to, label:'', ...defaults, ...props };
    }
    connect(from, to, props) {
      return this.keeping(() => {
        const owner = this.membership(), shared = owner.get(from) === owner.get(to) ? owner.get(from) : null;
        return this.insert(this.newEdge(from, to, props), shared);
      });
    }
    /* Adds a new node connected to an existing one, in the same group. */
    attach(id, after, props) {
      const home = this.membership().get(id) || null, next = this.addNode(props, home); if (after) this.connect(id, next); else this.connect(next, id);
      // Flowchart links can carry the definition themselves, which reads better than a line of its own.
      const at = this.st.findIndex(s => s.t === 'node' && s.id === next), edge = this.st[at + 1];
      if ((this.type === 'flowchart' || this.type === 'swimlane') && edge?.t === 'edge' && this.mentions(edge).includes(next)) this.st.splice(at, 1);
      return next;
    }
    removeEdge(edge) { this.keeping(() => { this.st = this.st.filter(s => s !== edge); this.dropLinkStyles([edge]); }); }
    dropLinkStyles(edges) {
      for (const s of this.st) if (s.t === 'linkStyle') s.edges = s.edges.filter(edge => !edges.includes(edge));
      this.st = this.st.filter(s => s.t !== 'linkStyle' || s.edges.length);
    }
    removeNode(id) {
      const gone = this.edges().filter(edge => edge.from === id || edge.to === id);
      this.keeping(() => {
        this.st = this.st.filter(s => !gone.includes(s) && !(s.t === 'node' && s.id === id) && s.ref !== id);
        for (const s of this.st) if (s.t === 'assign') s.ids = s.ids.filter(entry => entry !== id);
        this.st = this.st.filter(s => s.t !== 'assign' || s.ids.length);
        this.dropLinkStyles(gone); this.nodes.delete(id);
      });
    }
    splitEdge(edge, id) {
      return this.keeping(() => {
        const second = this.newEdge(id, edge.to, isFlow(this.type) ? { arrow:edge.arrow } : {});
        // The inserted node may have been declared elsewhere on the way in; the edges now carry it.
        this.st = this.st.filter(s => !(s.t === 'node' && s.id === id));
        edge.to = id; this.st.splice(this.st.indexOf(edge) + 1, 0, second); return second;
      }, [id]);
    }
    canLift(id) {
      const into = this.edges().filter(e => e.to === id && e.from !== id).length, out = this.edges().filter(e => e.from === id && e.to !== id).length;
      return into <= 1 || out <= 1;
    }
    /* Takes a node out of its flow and joins its neighbours together, ready to be dropped somewhere else. */
    lift(id) {
      this.keeping(() => {
        const into = this.edges().filter(e => e.to === id && e.from !== id), out = this.edges().filter(e => e.from === id && e.to !== id);
        let gone = into.concat(out);
        if (out.length === 1) { for (const e of into) e.to = out[0].to; gone = into.length ? out : gone; }
        else if (into.length === 1) { for (const e of out) e.from = into[0].from; gone = out.length ? into : gone; }
        gone = gone.concat(this.edges().filter(e => e.from === id && e.to === id));
        this.st = this.st.filter(s => !gone.includes(s)); this.dropLinkStyles(gone);
      });
    }
    swapNodes(a, b) {
      const flip = id => id === a ? b : id === b ? a : id;
      for (const s of this.st) { if (s.t === 'edge') { s.from = flip(s.from); s.to = flip(s.to); } else if (s.t === 'node') s.id = flip(s.id); }
    }
    moveToGroup(id, groupId) {
      this.keeping(() => {
        const stray = []; let current = [];
        this.st = this.st.filter(s => {
          if (s.t === 'group') current.push(s.id);
          else if (s.t === 'end') current.pop();
          else if (s.t === 'node' && s.id === id) return false;
          else if (s.t === 'edge' && current.length && current.at(-1) !== groupId && (s.from === id || s.to === id)) { stray.push(s); return false; }
          return true;
        });
        if (groupId) this.insert({ t:'node', id }, groupId);
        for (const edge of stray) this.insert(edge, null);
      }, [id]);
    }
    /* Puts a lane, with everything in it, in front of another lane, or last. */
    moveGroup(id, before) {
      const start = this.st.indexOf(this.group(id)), part = this.st.splice(start, this.groupEnd(id) - start + 1), last = this.groups().at(-1);
      this.st.splice(before ? this.st.indexOf(this.group(before)) : last ? this.groupEnd(last.id) + 1 : this.st.length, 0, ...part);
    }
    /* Takes a lane away. Its steps go to the lane next to it, because Mermaid puts steps without a lane in an unnamed one. */
    removeLane(id) {
      const owner = this.membership(), lanes = this.groups().filter(g => !owner.has(g.id)), at = lanes.findIndex(g => g.id === id), next = lanes[at - 1] || lanes[at + 1];
      if (at >= 0 && next) for (const [node, home] of owner) if (home === id && this.nodes.has(node)) this.moveToGroup(node, next.id);
      if (this.isGroup(id)) this.ungroup(id);
    }
    addGroup(label, members = []) {
      const stem = { swimlane:'lane', agentflow:'flow' }[this.type] || 'group'; let n = 1; while (this.nodes.has(stem + n) || this.isGroup(stem + n)) n++;
      const id = stem + n; this.st.splice(this.insertIndex(null), 0, { t:'group', id, label }, { t:'end' });
      for (const member of members) this.moveToGroup(member, id); return id;
    }
    ungroup(id) {
      this.keeping(() => {
        const end = this.groupEnd(id), start = this.st.indexOf(this.group(id));
        const gone = this.edges().filter(e => e.from === id || e.to === id);
        this.st = this.st.filter((s, i) => i !== start && i !== end && !(i > start && i < end && s.t === 'raw' && /^direction\s/.test(s.text)) && !gone.includes(s) && s.ref !== id);
        this.dropLinkStyles(gone);
      });
    }
    get direction() {
      if (isFlow(this.type)) return (this.header.match(/\s(TB|TD|BT|RL|LR)\b/)?.[1] || 'TB').replace('TD', 'TB');
      const line = this.st.find(s => s.t === 'direction'); return line ? line.value.replace('TD', 'TB') : 'TB';
    }
    set direction(value) {
      if (isFlow(this.type)) { this.header = this.header.replace(/^(\S+?);?(?:\s.*)?$/, `$1 ${value}`); return; }
      const line = this.st.find(s => s.t === 'direction'); if (line) line.value = value; else this.st.unshift({ t:'direction', value });
    }
    rename(id, text) {
      const node = this.nodes.get(id), label = text.trim(); if (!node || !label) return id;
      if (isFlow(this.type) || this.type === 'state') {
        node.label = label;
        if (this.type === 'state' && !this.st.some(s => s.t === 'node' && s.id === id)) {
          const first = this.st.findIndex(s => this.mentions(s).includes(id)); this.st.splice(Math.max(first, 0), 0, { t:'node', id });
        }
        return id;
      }
      // Class and entity names double as ids, so a rename follows every reference.
      const allowed = this.type === 'er' ? /^[^"\n%\\]+$/.test(label) : PLAIN_ID.test(label);
      if (!allowed) { if (this.type === 'class') node.label = label; return id; }
      if (label === id) { node.label = id; return id; }
      if (this.nodes.has(label)) throw new Error(`“${label}” already exists in this diagram`);
      const swap = value => value === id ? label : value;
      this.nodes = new Map([...this.nodes].map(([key, value]) => key === id ? [label, { ...value, id:label, label }] : [key, value]));
      const word = new RegExp(`(?<![\\p{L}\\p{N}_])${id.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![\\p{L}\\p{N}_])`, 'u');
      for (const s of this.st) {
        if (s.t === 'edge') { s.from = swap(s.from); s.to = swap(s.to); } else if (s.t === 'node') s.id = swap(s.id);
        else if (s.ref === id) { s.ref = label; s.text = s.text.replace(word, label); }
      }
      return label;
    }
    styleOf(id) { return this.st.find(s => s.t === 'style' && s.ref === id)?.css || ''; }
    setStyle(id, css) {
      const line = this.st.find(s => s.t === 'style' && s.ref === id);
      if (!css) this.st = this.st.filter(s => s !== line); else if (line) line.css = css; else this.st.push({ t:'style', ref:id, css });
    }
    /* An agent flow's boxes carry details, so each is described on a line of its own before the lines that use it. */
    describeAll() {
      const listed = new Set(this.st.filter(s => s.t === 'node').map(s => s.id));
      for (const [id, node] of this.nodes) if (!listed.has(id) && (node.label !== id || node.shape || node.bracket || node.meta?.length)) { const at = this.st.findIndex(s => this.mentions(s).includes(id)); if (at >= 0) this.st.splice(at, 0, { t:'node', id }); }
    }
    serialize() {
      if (this.type === 'agentflow') this.describeAll();
      const out = [], defined = new Set(), edges = this.edges(), flow = isFlow(this.type); let depth = 1;
      const write = text => out.push('  '.repeat(depth) + text);
      for (const s of this.st) {
        if (s.t === 'end') { depth = Math.max(1, depth - 1); write(flow ? 'end' : '}'); continue; }
        if (s.t === 'group' && this.type === 'agentflow') { write(`flow ${s.id}["${quotedLabel(s.label)}"]`); depth++; continue; }
        if (s.t === 'group') { write(flow ? `subgraph ${s.id}${s.label === s.id ? '' : `[${flowLabel(s.label)}]`}` : `state ${s.label === s.id ? '' : `"${quoted(s.label)}" as `}${s.id} {`); depth++; continue; }
        if (s.t === 'node') { for (const line of WRITERS[this.type].node(this, s, defined)) write(line); continue; }
        if (s.t === 'edge') { write(WRITERS[this.type].edge(this, s, defined)); continue; }
        if (s.t === 'direction') { write(`direction ${s.value}`); continue; }
        if (s.t === 'style') { write(`style ${s.ref} ${s.css}`); continue; }
        if (s.t === 'assign') { write(`class ${s.ids.join(',')} ${s.name}`); continue; }
        if (s.t === 'linkStyle') { write(`linkStyle ${s.edges.map(edge => edges.indexOf(edge)).join(',')} ${s.css}`); continue; }
        if (s.t === 'raw') out.push(s.text ? '  '.repeat(depth) + s.text : '');
      }
      while (out.length && !out.at(-1)) out.pop();
      return [...this.prelude, this.header, ...out].join('\n');
    }
  }

  /* ---------- Flowchart ---------- */
  const SHAPES = {
    rect:['[', ']'], round:['(', ')'], stadium:['([', '])'], subroutine:['[[', ']]'], cylinder:['[(', ')]'], circle:['((', '))'], doublecircle:['(((', ')))'],
    diamond:['{', '}'], hexagon:['{{', '}}'], lean_r:['[/', '/]'], lean_l:['[\\', '\\]'], trapezoid:['[/', '\\]'], inv_trapezoid:['[\\', '/]'], flag:['>', ']']
  };
  const SHAPE_ORDER = Object.entries(SHAPES).sort((a, b) => b[1][0].length - a[1][0].length);

  function readFlowNode(text, at) {
    const idMatch = new RegExp(ID, 'uy'); idMatch.lastIndex = at;
    const id = idMatch.exec(text)?.[0]; if (!id) return null;
    let pos = at + id.length, best = null;
    for (const [shape, [open, close]] of SHAPE_ORDER) {
      if (!text.startsWith(open, pos) || (best && open.length < best.open)) continue;
      const start = pos + open.length; let end, label;
      if (text[start] === '"') {
        const quote = text.indexOf('"', start + 1); if (quote < 0 || !text.startsWith(close, quote + 1)) continue;
        label = text.slice(start + 1, quote); end = quote + 1 + close.length;
      } else {
        const stop = text.indexOf(close, start); if (stop < 0) continue;
        label = text.slice(start, stop); if (/[[\](){}"|]/.test(label)) continue;
        end = stop + close.length;
      }
      if (!best || end < best.end) best = { shape, label:decodeLabel(label.trim()), end, open:open.length };
    }
    const node = { id }; if (best) { node.shape = best.shape; node.label = best.label; pos = best.end; }
    else if (/[[({]/.test(text[pos] || '') || text.startsWith('@{', pos)) return null;
    const cls = /:::([\w-]+)/y; cls.lastIndex = pos; const match = cls.exec(text); if (match) { node.cls = match[1]; pos += match[0].length; }
    return { node, pos };
  }
  function readFlowLink(text, at) {
    const attempt = pattern => { const re = new RegExp(pattern, 'y'); re.lastIndex = at; return re.exec(text); };
    let match = attempt('(~~~+|[xo<]?--+[-xo>]|[xo<]?==+[=xo>]|[xo<]?-\\.+-[xo>]?)'), arrow, label = '', pos;
    if (match) {
      arrow = match[1]; pos = at + match[0].length;
      const piped = /\s*\|((?:"[^"]*")|[^|"]*)\|/y; piped.lastIndex = pos; const text2 = piped.exec(text);
      if (text2) { label = decodeLabel(unquote(text2[1])); pos += text2[0].length; }
      return { arrow, label, pos };
    }
    match = attempt('([xo<]?)--\\s*("[^"]*"|[^|"]+?)\\s*(--+[-xo>])') || attempt('([xo<]?)==\\s*("[^"]*"|[^|"]+?)\\s*(==+[=xo>])');
    if (match) return { arrow:match[1] + match[3], label:decodeLabel(unquote(match[2])), pos:at + match[0].length };
    match = attempt('([xo<]?)-\\.\\s*("[^"]*"|[^|"]+?)\\s*(\\.+-[xo>]?)');
    return match ? { arrow:match[1] + '-' + match[3], label:decodeLabel(unquote(match[2])), pos:at + match[0].length } : null;
  }
  /* Reads "A[One] & B -->|yes| C --> D". Returns null unless the whole line is understood. */
  function readFlowLine(text) {
    const statements = [], found = [], skip = pos => { while (/\s/.test(text[pos] || '')) pos++; return pos; };
    let pos = skip(0), previous = null, link = null;
    while (pos < text.length) {
      const set = [];
      for (;;) {
        const read = readFlowNode(text, pos); if (!read) return null;
        found.push(read.node); set.push(read.node.id); pos = skip(read.pos);
        if (text[pos] !== '&') break; pos = skip(pos + 1);
      }
      if (previous) for (const from of previous) for (const to of set) statements.push({ t:'edge', from, to, arrow:link.arrow, label:link.label });
      if (pos >= text.length || text[pos] === ';') {
        if (!previous) for (const id of set) statements.push({ t:'node', id });
        if (text[pos] === ';') { pos = skip(pos + 1); previous = null; link = null; }
        continue;
      }
      link = readFlowLink(text, pos); if (!link) return null;
      previous = set; pos = skip(link.pos); if (pos >= text.length) return null;
    }
    return { statements, found };
  }
  function parseFlow(source, type = 'flowchart') {
    const model = new GraphModel(type, source), linkStyles = []; let depth = 0, unnamed = 0;
    for (const line of source.body) {
      const text = line.trim(); let m;
      if (!text || text.startsWith('%%') || /^(classDef|accTitle|accDescr|direction)\b/.test(text) || /^linkStyle\s+default\b/.test(text)) { model.st.push({ t:'raw', text }); continue; }
      if ((m = text.match(/^subgraph\b\s*(.*?);?$/))) {
        depth++; const named = m[1].match(new RegExp(`^(${ID})\\s*\\[(.*)\\]$`, 'u')); let id, label;
        if (named) { id = named[1]; label = decodeLabel(unquote(named[2])); }
        else { label = decodeLabel(unquote(m[1])); id = new RegExp(`^${ID}$`, 'u').test(label) ? label : null; }
        if (!id) { do id = 'group' + ++unnamed; while (source.body.some(other => new RegExp(`\\b${id}\\b`).test(other))); }
        model.st.push({ t:'group', id, label:label || ' ' }); continue;
      }
      if (/^end\s*;?$/.test(text)) { if (--depth < 0) return unsupported(type, 'it has an unmatched “end”'); model.st.push({ t:'end' }); continue; }
      if ((m = text.match(new RegExp(`^style\\s+(${ID})\\s+(.+?);?$`, 'u')))) { model.st.push({ t:'style', ref:m[1], css:m[2] }); continue; }
      if ((m = text.match(new RegExp(`^class\\s+(${ID}(?:\\s*,\\s*${ID})*)\\s+([\\w-]+);?$`, 'u')))) { model.st.push({ t:'assign', ids:m[1].split(/\s*,\s*/), name:m[2] }); continue; }
      if ((m = text.match(new RegExp(`^click\\s+(${ID})\\s`, 'u')))) { model.st.push({ t:'raw', text, ref:m[1] }); continue; }
      if ((m = text.match(/^linkStyle\s+([\d,\s]+?)\s+(\D.*)$/))) { const s = { t:'linkStyle', numbers:m[1].split(',').map(Number), css:m[2] }; linkStyles.push(s); model.st.push(s); continue; }
      const read = readFlowLine(text); if (!read) return unsupported(type, `this line is only editable as code: ${text}`);
      for (const node of read.found) model.ensure(node.id, node); model.st.push(...read.statements);
    }
    if (depth) return unsupported(type, 'a subgraph is missing its “end”');
    const edges = model.edges(); for (const s of linkStyles) { s.edges = s.numbers.map(n => edges[n]).filter(Boolean); delete s.numbers; }
    for (const { id } of model.groups()) if (!model.nodes.get(id)?.shape) model.nodes.delete(id);
    return model;
  }

  /* ---------- Agent flow ---------- */
  /* Reads the details in "@{ shape: task, model: "x" }". Values stay as they were written. Nested values keep their lines. */
  function readDetails(text, at) {
    let quote = false, pos = at + 2; while (pos < text.length && (quote || text[pos] !== '}')) { if (text[pos] === '"') quote = !quote; pos++; }
    if (pos >= text.length) return null; const body = text.slice(at + 2, pos), entries = [];
    if (body.trim().includes('\n')) {
      const lines = body.split('\n').filter(line => line.trim()), margin = Math.min(...lines.map(line => line.match(/^\s*/)[0].length));
      for (const line of lines) { const m = line.slice(margin).match(/^([\w-]+)\s*:\s*(.*)$/); if (m) entries.push([m[1], m[2].trim()]); else if (entries.length) entries.at(-1)[1] += '\n' + line.slice(margin).trimEnd(); else return null; }
    } else for (const part of body.match(/(?:"[^"]*"|\[[^\]]*\]|[^,])+/g) || []) { if (!part.trim()) continue; const m = part.trim().match(/^([\w-]+)\s*:\s*(.*)$/); if (!m) return null; entries.push([m[1], m[2].trim()]); }
    return { entries, pos:pos + 1 };
  }
  function parseAgentflow(source) {
    const model = new GraphModel('agentflow', source), lines = [], code = text => unsupported('agentflow', `this line is only editable as code: ${text.split('\n')[0]}`); let depth = 0;
    for (const line of source.body) { if (lines.length && /@\{(?:[^}"]|"[^"]*")*$/.test(lines.at(-1)) && !lines.at(-1).trim().startsWith('%%')) lines[lines.length - 1] += '\n' + line; else lines.push(line); }
    const describe = (id, entries) => {
      const node = model.nodes.get(id); node.meta ??= [];
      for (const [key, value] of entries) { if (key === 'shape') { node.shape = unquote(value); delete node.bracket; } else if (key === 'label') node.label = decodeLabel(unquote(value)); else { const old = node.meta.find(entry => entry[0] === key); if (old) old[1] = value; else node.meta.push([key, value]); } }
    };
    for (const line of lines) {
      const text = line.trim(); let m;
      if (!text || text.startsWith('%%') || /^(classDef|accTitle|accDescr|direction|linkStyle|click)\b/.test(text)) { if (/^linkStyle\s+\d/.test(text)) return code(text); model.st.push({ t:'raw', text, ref:text.match(new RegExp(`^click\\s+(${ID})\\s`, 'u'))?.[1] }); continue; }
      if (/^global\b/.test(text)) return unsupported('agentflow', 'it has a “global” block');
      if ((m = text.match(new RegExp(`^flow\\s+(${ID})\\s*(?:\\[(.*)\\])?\\s*;?$`, 'u')))) { depth++; model.st.push({ t:'group', id:m[1], label:m[2] === undefined ? m[1] : decodeLabel(unquote(m[2])) || ' ' }); continue; }
      if (/^end\s*;?$/.test(text)) { if (--depth < 0) return unsupported('agentflow', 'it has an unmatched “end”'); model.st.push({ t:'end' }); continue; }
      if ((m = text.match(new RegExp(`^connector\\s+(${ID})\\s*(?:\\[(.*)\\])?\\s*;?$`, 'u')))) { model.ensure(m[1], { connector:true, ...(m[2] === undefined ? {} : { label:decodeLabel(unquote(m[2])) }) }); model.st.push({ t:'node', id:m[1] }); continue; }
      if ((m = text.match(new RegExp(`^style\\s+(${ID})\\s+(.+?);?$`, 'u')))) { model.st.push({ t:'style', ref:m[1], css:m[2] }); continue; }
      if ((m = text.match(new RegExp(`^class\\s+(${ID}(?:\\s*,\\s*${ID})*)\\s+([\\w-]+);?$`, 'u')))) { model.st.push({ t:'assign', ids:m[1].split(/\s*,\s*/), name:m[2] }); continue; }
      // Details are taken out first, so that what is left reads like a line of a flowchart.
      const found = []; let plain = '', pos = 0, quote = false;
      while (pos < text.length) {
        if (text[pos] === '"') quote = !quote;
        if (!quote && text.startsWith('@{', pos)) { const read = readDetails(text, pos); if (!read) return code(text); const last = readBackId(plain); if (!last) return code(text); found.push([last, read.entries]); pos = read.pos; } else plain += text[pos++];
      }
      if (found.length === 1 && plain.trim() === found[0][0]) {
        const [id, entries] = found[0]; if (model.isGroup(id)) { model.st.push({ t:'raw', text, ref:id }); continue; }
        if (model.nodes.has(id)) { describe(id, entries); continue; }
      }
      const read = readFlowLine(plain); if (!read) return code(text);
      for (const { shape, ...node } of read.found) { model.ensure(node.id, { ...node, ...(shape && shape !== 'rect' && !model.nodes.get(node.id)?.shape ? { bracket:shape } : {}) }); }
      for (const [id, entries] of found) { if (!model.nodes.has(id)) return code(text); describe(id, entries); }
      model.st.push(...read.statements);
    }
    if (depth) return unsupported('agentflow', 'a flow is missing its “end”');
    for (const { id } of model.groups()) model.nodes.delete(id);
    return model;
  }
  /* The id of the box that a line read so far ends with: "a --> b["Two"]" gives b. */
  function readBackId(text) {
    for (let at = 0; at < text.length; at++) { if (at && /[\p{L}\p{N}_.-]/u.test(text[at - 1])) continue; const read = readFlowNode(text, at); if (read && !text.slice(read.pos).trim()) return read.node.id; }
    return null;
  }

  /* ---------- State ---------- */
  function parseState(source) {
    const model = new GraphModel('state', source), scopes = []; let note = null;
    const end = `(\\[\\*\\]|${ID})(?::::([\\w-]+))?`;
    const scope = () => scopes.at(-1) || 'root';
    const node = (raw, role) => {
      if (raw !== '[*]') { model.ensure(raw); return raw; }
      const id = `[*]${role}:${scope()}`; model.ensure(id, { label:role === 'start' ? 'Start' : 'End', kind:role, pseudo:true, scope:scope() }); return id;
    };
    for (const line of source.body) {
      const text = line.trim(); let m;
      if (note) { note.text += '\n' + text; if (/^end note$/.test(text)) note = null; continue; }
      if ((m = text.match(new RegExp(`^note\\s+(?:left|right)\\s+of\\s+(${ID})\\s*(:.*)?$`, 'u')))) { const s = { t:'raw', text, ref:m[1] }; model.st.push(s); if (!m[2]) note = s; continue; }
      if (!text || /^(%%|classDef|class|style|click|hide|scale|accTitle|accDescr|note|--$)/.test(text)) { const ref = text.match(new RegExp(`^(?:style|click|class)\\s+(${ID})\\s`, 'u'))?.[1]; model.st.push({ t:'raw', text, ref }); continue; }
      if ((m = text.match(/^direction\s+(TB|TD|BT|LR|RL)$/))) { model.st.push(scopes.length ? { t:'raw', text } : { t:'direction', value:m[1] }); continue; }
      if (text === '}') { if (!scopes.pop()) return unsupported('state', 'it has an unmatched “}”'); model.st.push({ t:'end' }); continue; }
      if ((m = text.match(new RegExp(`^state\\s+(?:"([^"]*)"\\s+as\\s+)?(${ID})\\s*\\{$`, 'u')))) { scopes.push(m[2]); model.nodes.delete(m[2]); model.st.push({ t:'group', id:m[2], label:decodeLabel(m[1] || m[2]) }); continue; }
      if ((m = text.match(new RegExp(`^state\\s+"([^"]*)"\\s+as\\s+(${ID})$`, 'u')))) { model.ensure(m[2], { label:decodeLabel(m[1]) }); model.st.push({ t:'node', id:m[2] }); continue; }
      if ((m = text.match(new RegExp(`^state\\s+(${ID})(?:\\s+(?:<<|\\[\\[)(choice|fork|join)(?:>>|\\]\\]))?$`, 'u')))) { model.ensure(m[1], m[2] ? { kind:m[2], label:'' } : {}); model.st.push({ t:'node', id:m[1] }); continue; }
      if ((m = text.match(new RegExp(`^${end}\\s*-->\\s*${end}\\s*(?::\\s*(.*))?$`, 'u')))) {
        const from = node(m[1], 'start'), to = node(m[3], 'end'); if (m[2]) model.ensure(from, { cls:m[2] }); if (m[4]) model.ensure(to, { cls:m[4] });
        model.st.push({ t:'edge', from, to, label:decodeLabel(m[5] || '') }); continue;
      }
      if ((m = text.match(new RegExp(`^(${ID})(?::::([\\w-]+))?(?:\\s*:\\s*(.+))?$`, 'u')))) {
        if (m[3] && model.nodes.get(m[1])?.described) { model.st.push({ t:'raw', text, ref:m[1] }); continue; }
        model.ensure(m[1], { ...(m[3] ? { label:decodeLabel(m[3]), described:true } : {}), ...(m[2] ? { cls:m[2] } : {}) }); model.st.push({ t:'node', id:m[1] }); continue;
      }
      return unsupported('state', `this line is only editable as code: ${text}`);
    }
    if (scopes.length || note) return unsupported('state', 'a block is not closed');
    for (const { id } of model.groups()) model.nodes.delete(id);
    return model;
  }

  /* ---------- Class ---------- */
  function parseClass(source) {
    const model = new GraphModel('class', source), name = '([\\p{L}\\p{N}_]+)(?:~([^\\s]+)~)?'; let open = null;
    const declare = (id, generic) => model.ensure(id, generic ? { generic } : {});
    const entry = id => { const node = declare(id); node.members ??= []; return node; };
    const member = (node, text) => { const a = text.match(/^<<\s*(.+?)\s*>>$/); if (a) node.annotation = a[1]; else node.members.push(text); };
    const listed = id => { if (!model.st.some(s => s.t === 'node' && s.id === id)) model.st.push({ t:'node', id }); };
    for (const line of source.body) {
      const text = line.trim(); let m;
      if (open) { if (text === '}') open = null; else if (text) member(open, text); continue; }
      if ((m = text.match(/^direction\s+(TB|TD|BT|LR|RL)$/))) { model.st.push({ t:'direction', value:m[1] }); continue; }
      if ((m = text.match(new RegExp(`^class\\s+${name}(?:\\["([^"]*)"\\])?(?::::([\\w-]+))?\\s*(\\{(.*?)(\\})?)?$`, 'u')))) {
        const node = entry(m[1]); if (m[2]) node.generic = m[2]; if (m[3]) node.label = decodeLabel(m[3]); if (m[4]) node.cls = m[4];
        listed(m[1]); if (m[5]) { if (m[6].trim()) member(node, m[6].trim()); if (!m[7]) open = node; } continue;
      }
      if ((m = text.match(new RegExp(`^${name}\\s*(?:"([^"]*)")?\\s*(<\\||\\*|o|<|\\(\\))?(--|\\.\\.)(\\|>|\\*|o|>|\\(\\))?\\s*(?:"([^"]*)")?\\s*${name}\\s*(?::\\s*(.*))?$`, 'u')))) {
        declare(m[1], m[2]); declare(m[8], m[9]);
        model.st.push({ t:'edge', from:m[1], to:m[8], fromCount:m[3] || '', toCount:m[7] || '', left:m[4] || '', line:m[5], right:m[6] || '', label:decodeLabel(m[10] || '') }); continue;
      }
      if ((m = text.match(new RegExp(`^<<\\s*(.+?)\\s*>>\\s+${name}$`, 'u')))) { entry(m[2]).annotation = m[1]; listed(m[2]); continue; }
      if ((m = text.match(new RegExp(`^${name}\\s*:\\s*(.+)$`, 'u')))) { member(entry(m[1]), m[3]); listed(m[1]); continue; }
      const ref = text.match(new RegExp(`^(?:style|click|link|callback|cssClass|note\\s+for)\\s+"?(${ID})`, 'u'))?.[1];
      model.st.push({ t:'raw', text, ref });
    }
    if (open) return unsupported('class', 'a class body is not closed');
    return model;
  }

  /* ---------- Entity relationship ---------- */
  function parseEr(source) {
    const model = new GraphModel('er', source), name = '("[^"]+"|[\\p{L}_][\\p{L}\\p{N}_-]*?)'; let open = null;
    const id = raw => raw.replace(/^"|"$/g, '');
    for (const line of source.body) {
      const text = line.trim(); let m;
      if (open) { if (text === '}') open = null; else if (text) open.members.push(text); continue; }
      if ((m = text.match(/^direction\s+(TB|TD|BT|LR|RL)$/))) { model.st.push({ t:'direction', value:m[1] }); continue; }
      if ((m = text.match(new RegExp(`^${name}\\s*(\\|o|\\|\\||\\}o|\\}\\|)(--|\\.\\.)(o\\||\\|\\||o\\{|\\|\\{)\\s*${name}\\s*(?::\\s*(.*))?$`, 'u')))) {
        model.ensure(id(m[1])); model.ensure(id(m[5])); model.st.push({ t:'edge', from:id(m[1]), to:id(m[5]), left:m[2], line:m[3], right:m[4], label:unquote(m[6] || '') }); continue;
      }
      if (!/^(style|classDef|class|title|accTitle|accDescr|%%)/.test(text) && (m = text.match(new RegExp(`^${name}(?:\\[(.+?)\\])?(?::::([\\w-]+))?\\s*(\\{(.*?)(\\})?)?$`, 'u')))) {
        const node = model.ensure(id(m[1])); node.members ??= []; if (m[2]) node.alias = unquote(m[2]); if (m[3]) node.cls = m[3];
        if (!model.st.some(s => s.t === 'node' && s.id === node.id)) model.st.push({ t:'node', id:node.id });
        if (m[4]) { if (m[5].trim()) node.members.push(m[5].trim()); if (!m[6]) open = node; } continue;
      }
      model.st.push({ t:'raw', text, ref:text.match(new RegExp(`^style\\s+(${ID})`, 'u'))?.[1] });
    }
    if (open) return unsupported('er', 'an entity body is not closed');
    return model;
  }

  const suffix = node => node.cls ? `:::${node.cls}` : '';
  const block = (head, lines) => lines.length ? [`${head} {`, ...lines.map(line => '  ' + line), '}'] : [head];
  const erName = id => /^[\p{L}_][\p{L}\p{N}_-]*$/u.test(id) ? id : `"${id}"`;
  function flowRef(model, id, defined) {
    const node = model.nodes.get(id); if (!node || defined.has(id)) return id; defined.add(id);
    const [open, close] = SHAPES[node.shape || 'rect'];
    return (!node.shape && node.label === id ? id : id + open + flowLabel(node.label) + close) + suffix(node);
  }
  const detailText = ([key, value]) => `${key}:${value.startsWith('\n') ? '' : ' '}${value}`;
  /* A box of an agent flow, as one line, or as several when a detail has lines of its own. */
  function agentNode(model, id, defined) {
    const node = model.nodes.get(id); if (!node || defined.has(id)) return [id]; defined.add(id);
    const details = [...(node.shape ? [['shape', node.shape]] : []), ...(node.meta || [])], [open, close] = SHAPES[node.bracket || 'rect'], name = node.label === id && !node.bracket && !node.connector ? id : `${id}${open}"${quotedLabel(node.label)}"${close}`, styled = node.connector ? name : name + suffix(node);
    const block = head => !details.length ? [] : details.some(entry => entry[1].includes('\n')) ? [head + '@{', ...details.flatMap(entry => detailText(entry).split('\n').map(line => '  ' + line)), '}'] : [`${head}@{ ${details.map(detailText).join(', ')} }`];
    if (node.connector) return [`connector ${name}`, ...block(id)];
    return block(styled).length ? block(styled) : [styled];
  }
  const statePoint = (model, id, defined) => { const node = model.nodes.get(id); if (node?.pseudo) return '[*]'; if (!node?.cls || defined.has(id)) return id; defined.add(id); return id + suffix(node); };
  const WRITERS = {
    flowchart:{
      node:(model, s, defined) => [flowRef(model, s.id, defined)],
      edge:(model, s, defined) => { const from = flowRef(model, s.from, defined); return `${from} ${s.arrow}${s.label ? `|${flowLabel(s.label)}|` : ''} ${flowRef(model, s.to, defined)}`; }
    },
    agentflow:{
      node:(model, s, defined) => agentNode(model, s.id, defined),
      edge:(model, s) => `${s.from} ${s.arrow}${s.label ? `|"${quotedLabel(s.label)}"|` : ''} ${s.to}`
    },
    state:{
      node:(model, s, defined) => {
        const node = model.nodes.get(s.id); if (!node) return [];
        if (node.kind) return [`state ${s.id} <<${node.kind}>>`];
        return node.label && node.label !== s.id ? [`state "${quoted(node.label)}" as ${s.id}`] : [statePoint(model, s.id, defined)];
      },
      edge:(model, s, defined) => `${statePoint(model, s.from, defined)} --> ${statePoint(model, s.to, defined)}${s.label ? ` : ${oneLine(s.label)}` : ''}`
    },
    class:{
      node:(model, s) => { const node = model.nodes.get(s.id); return block(`class ${s.id}${node.generic ? `~${node.generic}~` : ''}${node.label !== s.id ? `["${quoted(node.label)}"]` : ''}${suffix(node)}`, [...(node.annotation ? [`<<${node.annotation}>>`] : []), ...(node.members || [])]); },
      edge:(model, s) => `${s.from}${s.fromCount ? ` "${s.fromCount}"` : ''} ${s.left}${s.line}${s.right} ${s.toCount ? `"${s.toCount}" ` : ''}${s.to}${s.label ? ` : ${oneLine(s.label, /[;:]/g)}` : ''}`
    },
    er:{
      node:(model, s) => { const node = model.nodes.get(s.id); return block(erName(s.id) + (node.alias ? `["${node.alias}"]` : '') + suffix(node), node.members || []); },
      edge:(model, s) => `${erName(s.from)} ${s.left}${s.line}${s.right} ${erName(s.to)} : ${/^[\p{L}\p{N}_-]+$/u.test(s.label) ? s.label : `"${(s.label || ' ').replace(/"/g, "'").replace(/\n/g, ' ')}"`}`
    }
  };

  WRITERS.swimlane = WRITERS.flowchart;

  /* ---------- Sequence ---------- */
  const ARROWS = ['<<-->>', '<<->>', '-->>', '->>', '--x', '-x', '--)', '-)', '-->', '->'];
  const ARROW_PATTERN = ARROWS.map(arrow => arrow.replace(/[()]/g, '\\$&')).join('|');
  const BLOCKS = /^(loop|alt|opt|par|critical|break|rect|box)\b\s*(.*)$/;
  class SequenceModel {
    constructor(source) { this.type = 'sequence'; this.prelude = source.prelude; this.header = source.header; this.st = []; }
    /* Participants in display order: declared ones and names first used by a message. */
    participants() {
      const seen = new Map(), use = id => { if (!seen.has(id)) seen.set(id, { id, label:id, kind:'participant' }); };
      for (const s of this.st) {
        if (s.t === 'participant') { if (!seen.has(s.id) || !seen.get(s.id).declared) seen.set(s.id, { id:s.id, label:s.label, kind:s.kind, declared:true }); }
        else if (s.t === 'message') { use(s.from); use(s.to); } else if (s.t === 'note') s.ids.forEach(use);
      }
      return [...seen.values()];
    }
    items() { return this.st.filter(s => s.t === 'message' || s.t === 'note'); }
    messages() { return this.st.filter(s => s.t === 'message'); }
    notes() { return this.st.filter(s => s.t === 'note'); }
    /* Block captions in the order Mermaid draws them: a block is drawn when it closes, inner blocks first. */
    captions() {
      const out = [], stack = [];
      for (const s of this.st) { if (s.t === 'block') stack.push([s]); else if (s.t === 'section') stack.at(-1)?.push(s); else if (s.t === 'end') { const top = stack.pop(); if (top && !['rect', 'box'].includes(top[0].kind)) out.push(...top); } }
      return out;
    }
    get fixedOrder() { return this.st.some(s => (s.t === 'block' && s.kind === 'box') || (s.t === 'raw' && /^(create|destroy)\b/.test(s.text))); }
    declareAll(order = this.participants()) {
      if (this.fixedOrder) return;
      const at = Math.max(0, this.st.findIndex(s => s.t === 'participant'));
      this.st = this.st.filter(s => s.t !== 'participant');
      this.st.splice(Math.min(at, this.st.length), 0, ...order.map(p => ({ t:'participant', id:p.id, label:p.label, kind:p.kind })));
    }
    addParticipant(kind, index) {
      const people = this.participants(), ids = new Set(people.map(p => p.id)); let n = people.length + 1; const stem = kind === 'actor' ? 'Actor' : 'Service';
      while (ids.has(stem + n)) n++; const entry = { id:stem + n, label:`${stem} ${n}`, kind };
      if (this.fixedOrder) this.st.push({ t:'participant', ...entry }); else { people.splice(index ?? people.length, 0, entry); this.declareAll(people); }
      return entry.id;
    }
    moveParticipant(id, index) {
      const people = this.participants(), from = people.findIndex(p => p.id === id), [entry] = people.splice(from, 1);
      people.splice(index > from ? index - 1 : index, 0, entry); this.declareAll(people);
    }
    setParticipant(id, props) { if (!this.st.some(s => s.t === 'participant' && s.id === id)) this.declareAll(); Object.assign(this.st.find(s => s.t === 'participant' && s.id === id) || {}, props); }
    removeParticipant(id) {
      this.declareAll();
      this.st = this.st.filter(s => !(s.t === 'participant' && s.id === id) && !(s.t === 'message' && (s.from === id || s.to === id)) && s.ref !== id);
      for (const s of this.st) if (s.t === 'note') s.ids = s.ids.filter(entry => entry !== id);
      this.st = this.st.filter(s => s.t !== 'note' || s.ids.length);
    }
    /* place: { ref: statement, side: 'before' | 'after' }, or null for the end of the diagram. */
    insert(statements, place) {
      this.declareAll(); const at = place ? this.st.indexOf(place.ref) + (place.side === 'after' ? 1 : 0) : this.st.length;
      this.st.splice(at, 0, ...statements); return statements[0];
    }
    move(statement, place) { if (place?.ref === statement) return; this.declareAll(); this.st = this.st.filter(s => s !== statement); this.insert([statement], place); }
    remove(statement) { this.declareAll(); this.st = this.st.filter(s => s !== statement); }
    wrap(statement, kind, text) {
      const tail = kind === 'alt' ? [{ t:'section', kind:'else', text:'Otherwise' }] : kind === 'par' ? [{ t:'section', kind:'and', text:'Also' }] : [];
      this.insert([{ t:'block', kind, text }], { ref:statement, side:'before' }); this.insert([...tail, { t:'end' }], { ref:statement, side:'after' });
      return this.st[this.st.indexOf(statement) - 1];
    }
    unwrap(block) {
      let depth = 0; const start = this.st.indexOf(block), gone = [block];
      if (block.t === 'section') { this.st.splice(start, 1); return; }
      for (let i = start; i < this.st.length; i++) { const s = this.st[i]; if (s.t === 'block') depth++; else if (s.t === 'section' && depth === 1) gone.push(s); else if (s.t === 'end' && --depth === 0) { gone.push(s); break; } }
      this.st = this.st.filter(s => !gone.includes(s));
    }
    serialize() {
      const out = []; let depth = 1; const write = (text, at = depth) => out.push('  '.repeat(Math.max(at, 1)) + text);
      for (const s of this.st) {
        if (s.t === 'participant') write(`${s.kind} ${s.id}${s.label !== s.id ? ` as ${messageText(s.label)}` : ''}`);
        else if (s.t === 'message') write(`${s.from}${s.arrow}${s.mark || ''}${s.to}: ${messageText(s.text)}`);
        else if (s.t === 'note') write(`Note ${s.side} ${s.ids.join(',')}: ${messageText(s.text)}`);
        else if (s.t === 'block') { write(`${s.kind} ${messageText(s.text)}`.trim()); depth++; }
        else if (s.t === 'section') write(`${s.kind} ${messageText(s.text)}`.trim(), depth - 1);
        else if (s.t === 'end') { depth--; write('end'); }
        else out.push(s.text ? '  '.repeat(Math.max(depth, 1)) + s.text : '');
      }
      while (out.length && !out.at(-1)) out.pop();
      return [...this.prelude, this.header, ...out].join('\n');
    }
  }
  function parseSequence(source) {
    const model = new SequenceModel(source); let depth = 0;
    for (const line of source.body) {
      const text = line.trim(); let m;
      if ((m = text.match(/^(participant|actor)\s+([^\s@]+?)(?:\s+as\s+(.+))?$/))) { model.st.push({ t:'participant', kind:m[1], id:m[2], label:decodeLabel(m[3] || m[2]) }); continue; }
      if ((m = text.match(/^note\s+(over|left of|right of)\s+([^:]+?)\s*:\s*(.*)$/i))) { model.st.push({ t:'note', side:m[1].toLowerCase(), ids:m[2].split(/\s*,\s*/), text:decodeLabel(m[3]) }); continue; }
      if ((m = text.match(BLOCKS))) { depth++; model.st.push({ t:'block', kind:m[1], text:decodeLabel(m[2]) }); continue; }
      if ((m = text.match(/^(else|and|option)\b\s*(.*)$/))) { model.st.push({ t:'section', kind:m[1], text:decodeLabel(m[2]) }); continue; }
      if (/^end$/.test(text)) { if (--depth < 0) return unsupported('sequence', 'it has an unmatched “end”'); model.st.push({ t:'end' }); continue; }
      if (!/^(%%|autonumber|activate|deactivate|create|destroy|title|links?|properties|accTitle|accDescr)\b|^%%/.test(text) && (m = text.match(new RegExp(`^([^:;]+?)\\s*(${ARROW_PATTERN})\\s*([+-])?\\s*([^:;]+?)\\s*:\\s*(.*)$`)))) {
        model.st.push({ t:'message', from:m[1], arrow:m[2], mark:m[3] || '', to:m[4], text:decodeLabel(m[5]) }); continue;
      }
      model.st.push({ t:'raw', text, ref:text.match(/^(?:activate|deactivate|destroy|links?|properties)\s+([^\s:]+)/)?.[1] });
    }
    return depth ? unsupported('sequence', 'a block is missing its “end”') : model;
  }

  function unsupported(type, reason) { return { type, unsupported:reason }; }
  const PARSERS = { flowchart:parseFlow, state:parseState, class:parseClass, er:parseEr, sequence:parseSequence, swimlane:source => parseFlow(source, 'swimlane'), agentflow:parseAgentflow };
  /* Adds a diagram type: how its first line looks, and what turns its source into a model. */
  const register = (type, header, parser) => { HEADERS.push([type, header]); PARSERS[type] = parser; };
  /* Returns a model with .serialize(), or { type, unsupported } when the source can only be edited as code. */
  function parse(text) {
    const source = splitSource(text), match = HEADERS.find(([, pattern]) => pattern.test(source.header));
    if (!match) return unsupported(source.header.split(/\s/)[0] || 'diagram', source.header ? 'this diagram type has no visual editor yet' : 'the diagram is empty');
    return PARSERS[match[0]](source);
  }

  /* Finds ```mermaid fences in a Markdown document, skipping ones shown inside other code blocks. */
  function findBlocks(markdown) {
    const blocks = []; let offset = 0, open = null;
    for (const line of markdown.split('\n')) {
      const next = offset + line.length + 1;
      if (!open) {
        const m = line.match(/^(\s*)(`{3,}|~{3,})\s*([^\s`]*)[^`]*$/);
        if (m) open = { indent:m[1], fence:m[2], mermaid:m[3] === 'mermaid', start:offset, bodyStart:next, lines:[] };
      } else {
        const m = line.match(/^\s*(`{3,}|~{3,})\s*$/);
        if (m && m[1][0] === open.fence[0] && m[1].length >= open.fence.length) {
          if (open.mermaid) blocks.push({ start:open.start, end:offset + line.length, bodyStart:open.bodyStart, bodyEnd:offset, indent:open.indent, source:open.lines.map(l => l.startsWith(open.indent) ? l.slice(open.indent.length) : l.trimStart()).join('\n') });
          open = null;
        } else open.lines.push(line);
      }
      offset = next;
    }
    return blocks;
  }

  /* Mermaid 12 leaves quotes and numbered characters in its SVG labels as codes, so "#quot;" shows as "&quot;". This turns them into the characters. */
  function repairLabels(svg) {
    // A long word is broken over two rows without regard for such a code, so its halves are joined first.
    for (const row of svg.querySelectorAll('.text-outer-tspan')) {
      const last = row.querySelector('.text-inner-tspan:last-child'), next = row.nextElementSibling?.querySelector('.text-inner-tspan'), head = last?.textContent.match(/&#?\w*$/)?.[0], tail = head && next?.textContent.match(/^#?\w*;/)?.[0];
      if (tail && /^&#?(quot|\d+);$/.test(head + tail)) { last.textContent += tail; next.textContent = next.textContent.slice(tail.length); }
    }
    for (const word of svg.querySelectorAll('.text-inner-tspan')) if (word.textContent.includes('&')) word.textContent = word.textContent.replace(/&#?(quot|\d+);/g, decodeEntity);
    repairJourney(svg);
  }
  /* A user journey is drawn with plain SVG text, as HTML text would stop it from becoming a picture. Mermaid then leaves that text in the
     colour of its box and on one line, so both are set here. */
  function repairJourney(svg) {
    const sections = svg.querySelectorAll('text.journey-section'), texts = [...svg.querySelectorAll('text.task'), ...sections]; if (!texts.length || svg.querySelector('foreignObject')) return;
    const ink = getComputedStyle(svg.querySelector('.journey-section, .task').closest('svg')).fill;
    for (const text of texts) {
      text.style.fill = ink; const box = text.parentElement.querySelector('rect.task, rect.journey-section'), line = text.querySelector('tspan'); if (!box || !line || text.parentElement.querySelectorAll('text').length > 1) continue;
      const room = Number(box.getAttribute('width')) - 10, words = line.textContent.split(/\s+/), rows = []; if (!(text.getComputedTextLength() > room)) continue;
      for (const word of words) { const longer = rows.length ? rows.at(-1) + ' ' + word : word; line.textContent = longer; if (rows.length && text.getComputedTextLength() <= room) rows[rows.length - 1] = longer; else rows.push(word); }
      const x = line.getAttribute('x'), size = 14; line.remove();
      rows.forEach((row, i) => { const next = document.createElementNS('http://www.w3.org/2000/svg', 'tspan'); next.setAttribute('x', x); next.setAttribute('dy', i ? size : -(rows.length - 1) * size / 2); next.textContent = row; text.append(next); });
    }
    // Mermaid leaves a wide empty strip on the right and below, and writes "&" in the title as a code.
    const picture = texts[0].closest('svg'), title = [...picture.children].find(el => el.tagName === 'text' && el.getAttribute('font-weight') === 'bold'), drawn = picture.getBBox(), edge = 10; if (!drawn.width) return;
    if (title) title.textContent = title.textContent.replace(/&(amp|lt|gt);/g, decodeEntity);
    picture.setAttribute('viewBox', `${drawn.x - edge} ${drawn.y - edge} ${drawn.width + edge * 2} ${drawn.height + edge * 2}`); picture.removeAttribute('height'); picture.style.maxWidth = drawn.width + edge * 2 + 'px';
  }

  root.DiagramModels = Object.freeze({ parse, findBlocks, repairLabels, register, isFlow, SHAPES:Object.keys(SHAPES), ARROWS, text:{ decodeLabel, flowLabel, quotedLabel, unquote, unsupported } });
})(globalThis);
