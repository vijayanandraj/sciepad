/* What the diagram studio needs to know about mind maps, user journeys, block diagrams and architecture diagrams.
   Each kind measures what Mermaid drew, says where something dragged would land (target, link), and makes the change (drop, next, quick).
   A target may carry the box or line that shows the place. */
(function (root) {
  'use strict';
  const studio = root.DiagramStudio;
  const none = hint => ({ mode:'none', hint, bad:true });
  const centre = b => ({ x:b.x + b.w / 2, y:b.y + b.h / 2 });
  const join = boxes => { const x = Math.min(...boxes.map(b => b.x)), y = Math.min(...boxes.map(b => b.y)); return { x, y, w:Math.max(...boxes.map(b => b.x + b.w)) - x, h:Math.max(...boxes.map(b => b.y + b.h)) - y }; };
  /* Names for the same thing before and after a change, so that it glides to its new place even when its number changed. */
  const keyed = nodes => { const seen = new Map(); for (const node of nodes) { const n = (seen.get(node.name) || 0) + 1; seen.set(node.name, n); node.key = `${node.name} ${n}`; } return nodes; };
  const byId = (svg, id) => svg.querySelector('#' + CSS.escape(id));

  /* ---------- Mind map ---------- */
  studio.register('mindmap', kit => {
    const idea = (shape, icon, label) => ({ icon, label, make:{ shape, label:'Idea' } });
    const palette = [idea('plain', 'shape-plain', 'Idea'), idea('rect', 'shape-rect', 'Box'), idea('round', 'shape-round', 'Rounded'), idea('circle', 'shape-circle', 'Circle'), idea('hexagon', 'shape-hexagon', 'Hexagon'), idea('cloud', 'shape-cloud', 'Cloud'), idea('bang', 'shape-bang', 'Burst')];
    const name = id => `“${kit.nameOf(id)}”`, holds = (a, b) => kit.model.holds(kit.model.item(a), kit.model.item(b)), edit = { edit:true };
    const add = (id, make, beside) => kit.commit(m => ({ kind:'node', ref:beside ? m.addAfter(m.item(id), make) : m.addChild(m.item(id), make) }), edit);
    const move = (id, target, place) => kit.commit(m => { const item = m.item(id); m.move(item, m.item(target), place); return { kind:'node', ref:item }; });
    const sibling = (id, step) => { const m = kit.model, item = m.item(id), parent = m.parent(item), all = parent ? m.children(parent) : [], other = all[all.indexOf(item) + step]; return other && m.idOf(other); };
    return {
      name:'Mind map', icon:'mindmap', palette, handleTip:'Click to add an idea under this one', handles:() => ['right', 'left', 'top', 'bottom'],
      tips:['Drop a shape <b>on an idea</b> to add one under it.', 'Drag an idea onto another to move it there, with everything under it.', 'Click a round <b>+</b> to add an idea.', 'Double-click any text to edit it.', '<kbd>Tab</kbd> adds an idea under this one, <kbd>Shift</kbd>+<kbd>Tab</kbd> next to it, <kbd>Del</kbd> removes it with its branch.'],
      measure(m) { const { box } = kit.ruler(), nodes = [...m.nodes.values()].map(n => { const el = byId(kit.svg, `${kit.svg.id}-node_${n.id}`) || [...kit.svg.querySelectorAll('g.node')].find(g => g.id.endsWith('node_' + n.id)); return el && { id:n.id, name:n.label, el, ...box(el) }; }).filter(Boolean); return { nodes:keyed(nodes), groups:[], edges:[] }; },
      target(p, d) {
        const hit = kit.nodeAt(p, d.kind === 'node' ? 4 : 12), under = hit || kit.geo.nodes.find(n => n.id === '0');
        if (d.kind !== 'node') return { mode:'child', id:under.id, box:under, hint:`Add under ${name(under.id)}` };
        if (d.id === '0') return none('The main idea stays in the middle'); if (!hit || hit.id === d.id) return null; if (holds(d.id, hit.id)) return none('An idea cannot go under its own branch');
        return kit.model.parent(kit.model.item(d.id)) === kit.model.item(hit.id) ? null : { mode:'child', id:hit.id, box:hit, hint:`Move under ${name(hit.id)}` };
      },
      link(p, d) {
        const hit = kit.nodeAt(p, 12); if (!hit) return { mode:'new', hint:'Release to add an idea here' }; if (hit.id === d.id) return null; if (hit.id === '0' || holds(hit.id, d.id)) return none('That would turn the branch around');
        return { mode:'child', id:hit.id, box:hit, hint:`Move ${name(hit.id)} under ${name(d.id)}` };
      },
      drop(d, t) { if (d.kind === 'palette') add(t.id, d.item.make); else if (d.kind === 'link') { if (t.mode === 'new') add(d.id); else move(t.id, d.id, 'inside'); } else move(d.id, t.id, 'inside'); },
      next:(id, side, after) => add(id, {}, !side && !after), quick:(item, s) => add(s?.id || '0', item.make),
      copy(s) { if (s.id === '0') kit.toast('A mind map has one main idea.'); else kit.commit(m => ({ kind:'node', ref:m.copy(m.item(s.id)) })); },
      heading:(m, s) => s.id === '0' ? 'Main idea' : 'Idea',
      settings:() => [kit.h('h3', {}, 'Nothing selected'), kit.h('p', {}, 'Click an idea to change it. Drag a shape onto an idea, or click it, to add one under it.')],
      inspect:{ node(m, s) {
        const n = m.nodes.get(s.id), main = s.id === '0', before = sibling(s.id, -1), after = sibling(s.id, 1);
        return [kit.textField('Text', n.label, value => kit.setText(s, value), { rows:2 }), kit.choices('Shape', palette.map(item => kit.iconButton(item.icon, item.label, () => kit.commit(model => { model.item(s.id).shape = item.make.shape; }), { 'aria-pressed':String(n.shape === item.make.shape) }))),
          kit.actions(kit.labelledButton('plus', 'Add under', () => add(s.id), { title:'Add an idea under this one (Tab)' }), !main && kit.labelledButton('plus', 'Add beside', () => add(s.id, {}, true), { title:'Add an idea next to this one (Shift+Tab)' })),
          !main && kit.actions(before && kit.labelledButton('up', 'Earlier', () => move(s.id, before, 'before')), after && kit.labelledButton('down', 'Later', () => move(s.id, after, 'after')), kit.labelledButton('copy', 'Duplicate', kit.duplicate), kit.removeButton(m.children(m.item(s.id)).length ? 'Delete with its branch' : 'Delete'))];
      } }
    };
  });

  /* ---------- User journey ---------- */
  studio.register('journey', kit => {
    const SCORES = ['', 'Awful', 'Poor', 'Fair', 'Good', 'Great'], edit = { edit:true };
    const steps = () => kit.geo.nodes.filter(n => n.id[0] === 't' && n.id !== 'title'), isStep = id => /^t\d+$/.test(id), isSection = id => /^s\d+$/.test(id), person = id => id.slice(2);
    const spotIn = (m, t) => t?.at ? { ref:m.item(t.at), side:t.side } : null;
    /* The gap between two steps that is nearest. */
    function gapAt(p, hint) {
      const all = steps(); if (!all.length) return { mode:'gap', hint }; const near = [...all].sort((a, b) => Math.abs(centre(a).x - p.x) - Math.abs(centre(b).x - p.x))[0], side = p.x < centre(near).x ? 'before' : 'after', x = side === 'before' ? near.x - 6 : near.x + near.w + 6;
      return { mode:'gap', at:near.id, side, hint, line:[{ x, y:near.y - 4 }, { x, y:kit.geo.floor }] };
    }
    const addStep = (t, make = {}) => kit.commit(m => ({ kind:'node', ref:m.addStep({ ...make, people:[...(make.people || [])] }, spotIn(m, t)) }), edit);
    const give = (id, name) => kit.commit(m => { const step = m.item(id); m.setPeople(step, [...step.people, name ?? m.nextPerson()]); return { kind:'node', id }; });
    return {
      name:'User journey', icon:'journey', handleTip:'Click to add a step', handles:id => isStep(id) ? ['left', 'right'] : [],
      palette:[{ icon:'step', label:'Step', step:{ text:'Step', score:3 } }, { icon:'section', label:'Section', section:true }, { icon:'happy', label:'Good moment', step:{ text:'Good moment', score:5 } }, { icon:'unhappy', label:'Bad moment', step:{ text:'Bad moment', score:1 } }, { icon:'actor', label:'Person', person:true }],
      tips:['Drag a <b>face</b> up or down to change how the step feels.', 'Drag steps left or right to reorder them, also into another section.', 'Drop a person <b>on a step</b> they take part in. People in the list on the left can be dragged too.', 'Double-click any text to edit it.', '<kbd>Tab</kbd> adds the next step, <kbd>Del</kbd> removes, <kbd>Ctrl</kbd>+<kbd>Z</kbd> undoes.'],
      measure(m) {
        const { box } = kit.ruler(), svg = kit.svg, all = selector => [...svg.querySelectorAll(selector)], faces = all('circle.face'), nodes = [];
        all('rect.task').forEach((el, i) => { if (m.steps()[i]) nodes.push({ id:'t' + i, name:'t ' + m.steps()[i].text, el:el.parentElement, ...box(el), face:faces[i] && box(faces[i]) }); });
        // Mermaid leaves out empty sections, and draws one box for neighbours with the same name.
        let previous = null; const shown = m.sections().filter(section => { if (!m.stepsIn(section).length || section.text === previous) return false; previous = section.text; return true; });
        all('rect.journey-section').forEach((el, i) => { if (shown[i]) nodes.push({ id:m.idOf(shown[i]), name:'s ' + shown[i].text, el:el.parentElement, ...box(el) }); });
        const title = [...svg.children].find(el => el.tagName === 'text' && el.getAttribute('font-weight') === 'bold'); if (title && m.title()) nodes.push({ id:'title', name:'title', el:title, ...box(title) });
        const dots = [...svg.children].filter(el => el.tagName === 'circle').map(el => ({ el, ...box(el) })), words = [...svg.children].filter(el => el.classList.contains('legend')).map(box);
        m.people().forEach((name, i) => { const dot = dots[i]; if (!dot) return; const until = dots[i + 1]?.y ?? Infinity; nodes.push({ id:'p:' + name, name:'p ' + name, el:dot.el, ...join([dot, ...words.filter(b => centre(b).y > dot.y - 3 && centre(b).y < until - 3)]) }); });
        const first = nodes.find(n => n.face), zero = first && centre(first.face).y - (5 - m.steps()[Number(first.id.slice(1))].score) * 30;
        return { nodes:keyed(nodes), groups:[], edges:[], top:zero, floor:zero === undefined ? 200 : zero + 150 };
      },
      hit(p) { const on = steps().find(n => n.face && kit.inside(p, n.face, 4)); return on ? { kind:'node', id:on.id, part:'face' } : null; },
      target(p, d) {
        const item = d.item || {}, over = steps().find(n => p.x > n.x && p.x < n.x + n.w && p.y > n.y - 20 && p.y < kit.geo.floor);
        if (item.person || d.id?.startsWith('p:')) { if (!over) return none('Drop it on a step'); const name = item.person ? null : person(d.id); return name && kit.model.item(over.id).people.includes(name) ? none(`${name} is already in this step`) : { mode:'give', id:over.id, name, box:over, hint:`Add ${name || 'a person'} to “${kit.nameOf(over.id)}”` }; }
        if (d.kind === 'palette') return gapAt(p, item.section ? 'Start a section here' : 'Add a step here');
        if (d.part === 'face') { const step = kit.geo.nodes.find(n => n.id === d.id), score = kit.clamp(5 - Math.round((p.y - kit.geo.top) / 30), 1, 5), y = kit.geo.top + (5 - score) * 30; return { mode:'score', score, hint:`${score} of 5: ${SCORES[score]}`, line:[{ x:step.x, y }, { x:step.x + step.w, y }] }; }
        if (isStep(d.id)) { const t = gapAt(p, 'Move here'), all = steps(), at = all.findIndex(n => n.id === t.at), own = all.findIndex(n => n.id === d.id), home = s => kit.model.sectionOf(kit.model.item(s)), beside = at === own + (t.side === 'after' ? -1 : 1); return t.at === d.id || (beside && home(t.at) === home(d.id)) ? null : t; }
        if (isSection(d.id)) { const all = kit.geo.nodes.filter(n => isSection(n.id)).sort((a, b) => a.x - b.x), next = all.find(n => centre(n).x > p.x), at = next ? all.indexOf(next) : all.length, own = all.findIndex(n => n.id === d.id); if (at === own || at === own + 1) return null; const x = next ? next.x - 6 : all.at(-1).x + all.at(-1).w + 6; return { mode:'section', before:next?.id || null, hint:'Move the section here', line:[{ x, y:all[0].y - 4 }, { x, y:kit.geo.floor }] }; }
        return null;
      },
      link:() => null,
      drop(d, t) {
        if (t.mode === 'give') give(t.id, t.name); else if (t.mode === 'score') kit.commit(m => { m.item(d.id).score = t.score; return { kind:'node', id:d.id }; });
        else if (t.mode === 'section') kit.commit(m => { const section = m.item(d.id); m.moveSection(section, t.before && m.item(t.before)); return { kind:'node', ref:section }; });
        else if (d.kind === 'node') kit.commit(m => { const step = m.item(d.id); m.move(step, spotIn(m, t)); return { kind:'node', ref:step }; });
        else if (d.item.section) kit.commit(m => ({ kind:'node', ref:m.addSection('Section', spotIn(m, t)) }), edit); else addStep(t, d.item.step);
      },
      next:(id, side, after) => addNext(id, side ? side !== 'left' : after),
      quick(item, s) {
        const on = s && isStep(s.id) ? s.id : null, last = s && isSection(s.id) && kit.model.stepsIn(kit.model.item(s.id)).at(-1), spot = on ? { at:on, side:'after' } : last ? { at:kit.model.idOf(last), side:'after' } : null;
        if (item.person) { if (on) give(on, null); else kit.toast('Select the step this person takes part in first.'); } else if (item.section) kit.commit(m => ({ kind:'node', ref:m.addSection('Section') }), edit); else addStep(spot, item.step);
      },
      copy(s) { if (isStep(s.id)) kit.commit(m => { const step = m.item(s.id); return { kind:'node', ref:m.addStep({ ...step, people:[...step.people] }, { ref:step, side:'after' }) }; }); },
      heading:(m, s) => s.id === 'title' ? 'Title' : isStep(s.id) ? 'Step' : isSection(s.id) ? 'Section' : 'Person',
      settings:m => [kit.h('h3', {}, 'User journey'), kit.textField('Title', m.title()?.text || '', value => kit.commit(model => { model.setTitle(value); })), kit.h('p', {}, 'Click a step, section, or person to change it. Drag a face up or down to change how a step feels.')],
      inspect:{ node(m, s) {
        const text = label => kit.textField(label, m.nodes.get(s.id).label, value => kit.setText(s, value));
        if (s.id === 'title') return [text('Title'), kit.actions(kit.removeButton())]; if (s.id.startsWith('p:')) return [text('Name'), kit.actions(kit.removeButton('Remove from every step'))]; if (isSection(s.id)) return [text('Name'), kit.actions(kit.labelledButton('plus', 'Add step', () => addNext(s.id, true)), kit.removeButton('Remove section, keep its steps'))];
        const step = m.item(s.id), people = m.people(), toggle = name => kit.commit(model => { const now = model.item(s.id); model.setPeople(now, now.people.includes(name) ? now.people.filter(other => other !== name) : [...now.people, name]); });
        return [text('Text'), kit.choices('How it feels', [1, 2, 3, 4, 5].map(score => kit.h('button', { type:'button', class:'studio-score', title:SCORES[score], 'aria-label':`${score}: ${SCORES[score]}`, 'aria-pressed':String(step.score === score), onclick:() => kit.commit(model => { model.item(s.id).score = score; }) }, String(score)))),
          people.length > 0 && kit.choices('Who takes part', people.map(name => kit.h('button', { type:'button', 'aria-pressed':String(step.people.includes(name)), onclick:() => toggle(name) }, name))), kit.textField('People, with commas between them', step.people.join(', '), value => kit.commit(model => { model.setPeople(model.item(s.id), value.split(',')); })),
          kit.actions(kit.labelledButton('plus', 'Add next', () => addNext(s.id, true), { title:'Add a step after this one (Tab)' }), kit.labelledButton('copy', 'Duplicate', kit.duplicate), kit.removeButton())];
      } }
    };
    /* After a section comes a step at its end. */
    function addNext(id, after) { if (isStep(id)) addStep({ at:id, side:after ? 'after' : 'before' }); else if (isSection(id)) { const last = kit.model.stepsIn(kit.model.item(id)).at(-1); addStep({ at:last ? kit.model.idOf(last) : id, side:'after' }); } }
  });

  /* ---------- Block diagram ---------- */
  studio.register('block', kit => {
    const GAP = 8, edit = { edit:true }, block = (shape, label, text) => ({ icon:'shape-' + shape, label, make:{ shape, label:text || label } });
    const shapes = [block('rect', 'Block'), block('round', 'Rounded'), block('stadium', 'Pill'), block('circle', 'Circle'), block('diamond', 'Diamond'), block('hexagon', 'Hexagon'), block('cylinder', 'Database'), block('subroutine', 'Framed'), block('lean_r', 'Slanted'), block('trapezoid', 'Trapezoid')];
    const ARROWS = [['right', 'Right'], ['left', 'Left'], ['up', 'Up'], ['down', 'Down'], ['x', 'Left and right'], ['y', 'Up and down']], LINES = [['-->', 'Arrow'], ['---', 'Line'], ['-.->', 'Dotted arrow'], ['==>', 'Thick arrow'], ['<-->', 'Two-way arrow'], ['--o', 'Circle end'], ['--x', 'Cross end']];
    const COLUMNS = [['0', 'As many as fit in one row'], ...[1, 2, 3, 4, 5, 6, 7, 8].map(n => [String(n), String(n)])], name = id => kit.model.isGroup(id) ? kit.model.group(id).label || 'the group' : kit.nameOf(id);
    const plain = make => make.space || make.arrow || make.group ? {} : edit; // only blocks start with text to fill in
    const boxOf = id => kit.geo.nodes.find(n => n.id === id) || kit.geo.groups.find(n => n.id === id), groupOf = (m, id) => id ? m.item(id) : m.top;
    const spotIn = (m, t) => t.space ? { fill:m.item(t.space), offset:t.offset } : { group:groupOf(m, t.group), index:t.index };
    const put = (t, make, options = edit) => kit.commit(m => { const spot = spotIn(m, t), item = m.add(make, spot); if (t.pad) m.place({ t:'space', width:t.pad }, { group:spot.group, index:spot.group.children.indexOf(item) }); return { kind:item.t === 'group' ? 'group' : 'node', id:m.idOf(item) }; }, options);
    const resize = (id, width) => kit.commit(m => { m.setWidth(id, kit.clamp(width, 1, 12)); });
    const widthField = (id, width) => kit.choices('Width in columns', [kit.iconButton('minus', 'Narrower', () => resize(id, width - 1), { disabled:width <= 1 }), kit.h('output', { class:'studio-count' }, String(width)), kit.iconButton('plus', 'Wider', () => resize(id, width + 1))]);
    const columnsField = (label, group, id) => kit.pick(label, String(group.columns || 0), COLUMNS, value => kit.commit(m => { m.setColumns(groupOf(m, id), Number(value)); }));
    /* Works out the grid of a group from the blocks in it, as empty spaces are not drawn. Mermaid makes all cells of a group equally wide. */
    function grid(m, group, boxes) {
      const cells = m.cells(group), drawn = cells.filter(c => boxes.has(c.item.id)).map(c => ({ ...c, box:boxes.get(c.item.id) })); if (!drawn.length) return null;
      const w = Math.max(...drawn.map(c => (c.box.w - (c.width - 1) * GAP) / c.width)), h = Math.max(...drawn.map(c => c.box.h)), one = drawn[0], mid = centre(one.box), left = mid.x - one.column * (w + GAP) - (one.width * (w + GAP) - GAP) / 2;
      const rowY = row => { const same = drawn.find(c => c.row === row); if (same) return centre(same.box).y; const near = [...drawn].sort((a, b) => Math.abs(a.row - row) - Math.abs(b.row - row))[0]; return centre(near.box).y + (row - near.row) * (h + GAP); };
      return { cells, w, h, box:(row, column, width = 1) => ({ x:left + column * (w + GAP), y:rowY(row) - h / 2, w:width * (w + GAP) - GAP, h }) };
    }
    return {
      name:'Block diagram', icon:'block', dragsGroups:true, handleTip:'Drag to another block to connect them, or click to add a block', handles:id => kit.model.nodes.get(id)?.space ? [] : ['right', 'left', 'top', 'bottom'],
      palette:[...shapes, { icon:'block-arrow', label:'Arrow', make:{ arrow:'right', shape:'rect', label:'' } }, { icon:'space', label:'Space', make:{ space:true } }, { icon:'group', label:'Group', make:{ group:true } }],
      tips:['Blocks fill a grid from left to right. Drop one <b>between others</b>, or in an empty space.', 'Drag blocks and groups to move them, also in and out of groups.', 'Drag the round <b>+</b> handles to another block to draw a line.', 'Click the background to set the number of columns.', '<kbd>Tab</kbd> adds the next block, <kbd>Del</kbd> removes, <kbd>Ctrl</kbd>+<kbd>Z</kbd> undoes.'],
      measure(m) {
        const { box, point } = kit.ruler(), svg = kit.svg, boxes = new Map(), nodes = [], groups = []; for (const { item, id } of m.walk()) { if (item.t === 'space') continue; const el = byId(svg, `${svg.id}-${id}`); if (!el) continue; const entry = { id, el, ...box(el) }; boxes.set(id, entry); (item.t === 'group' ? groups : nodes).push(entry); }
        const holes = []; for (const group of [m.top, ...m.groups()]) {
          const g = grid(m, group, boxes); if (!g) continue; for (const cell of g.cells) if (cell.item.t === 'space') holes.push({ space:cell.item, offset:cell.offset, ...g.box(cell.row, cell.column) });
          // The rest of the last row, and for the whole diagram one more row, can be dropped on too.
          if (!group.columns) continue; const last = g.cells.at(-1), end = last.column + Math.min(last.width, group.columns - last.column); let pad = 0; for (let column = end; column < group.columns; column++) holes.push({ group:group.id, pad:pad++, ...g.box(last.row, column) }); if (group === m.top) for (let column = 0; column < group.columns; column++) holes.push({ group:null, pad:pad++, below:true, ...g.box(last.row + 1, column) });
        }
        for (const space of new Set(holes.map(hole => hole.space).filter(Boolean))) { const own = holes.filter(hole => hole.space === space), id = m.idOf(space); own.forEach(hole => { hole.id = id; }); nodes.push({ id, el:svg.querySelector('g'), still:true, ...join(own.filter(hole => hole.y === own[0].y)) }); }
        const paths = [...svg.querySelectorAll('path[data-edge="true"]')], labels = [...svg.querySelectorAll('g.edgeLabel g.label[data-id]')], known = m.edges().filter(e => boxes.has(e.from) && boxes.has(e.to));
        const edges = known.map((edge, i) => { const el = paths[i]; if (!el) return null; const label = labels.find(l => l.textContent.trim() && el.dataset.id?.endsWith('-' + l.dataset.id)); return { index:m.edges().indexOf(edge), els:[el], points:kit.tracePath(el, point), label:label ? box(label) : null }; }).filter(Boolean);
        return { nodes, groups, edges, holes };
      },
      empty:() => (kit.geo.holes || []).filter(hole => hole.space),
      target(p, d) {
        const m = kit.model, own = d.kind === 'palette' ? null : m.item(d.id), within = group => { for (let at = group; at && at !== m.top; at = m.find(at.id).group) if (at === own) return true; return false; }, moving = !!own;
        const hole = kit.geo.holes.find(b => kit.inside(p, b, 3) && !(b.group && within(m.item(b.group))) && !(b.space && within(m.find(b.id).group)));
        if (hole?.space) return hole.space === own ? null : { mode:'fill', space:hole.id, offset:hole.offset, box:hole, hint:'Put it in this space' };
        // Close to the edge of a group means next to it, further in means inside it.
        const home = kit.geo.groups.filter(g => { const side = m.find(g.id).group.columns === 1 ? 0 : Math.min(7, g.w / 6), end = side ? 0 : Math.min(7, g.h / 6); return p.x > g.x + side && p.x < g.x + g.w - side && p.y > g.y + end && p.y < g.y + g.h - end; }).filter(g => !within(m.item(g.id))).sort((a, b) => a.w * a.h - b.w * b.h)[0], group = home ? m.item(home.id) : m.top;
        if (hole && (hole.group || null) === (group.id || null)) return { mode:'end', group:group.id, index:group.children.length, pad:hole.pad, box:hole, hint:hole.below ? 'Put it in a new row' : 'Put it here' };
        const near = group.children.map(item => ({ item, box:boxOf(m.idOf(item)) })).filter(c => c.box).sort((a, b) => { const gap = c => Math.hypot(Math.max(c.box.x - p.x, 0, p.x - c.box.x - c.box.w), Math.max(c.box.y - p.y, 0, p.y - c.box.y - c.box.h)); return gap(a) - gap(b); })[0]; if (!near) return null;
        const tall = group.columns === 1, b = near.box, after = tall ? p.y > centre(b).y : p.x > centre(b).x, index = group.children.indexOf(near.item) + (after ? 1 : 0), at = moving && m.find(d.id).group === group ? group.children.indexOf(own) : -1;
        if (at >= 0 && (index === at || index === at + 1)) return null;
        return { mode:'beside', group:group.id, index, hint:`Put ${after ? 'after' : 'before'} “${name(m.idOf(near.item))}”`, line:tall ? [{ x:b.x, y:after ? b.y + b.h + 4 : b.y - 4 }, { x:b.x + b.w, y:after ? b.y + b.h + 4 : b.y - 4 }] : [{ x:after ? b.x + b.w + 4 : b.x - 4, y:b.y }, { x:after ? b.x + b.w + 4 : b.x - 4, y:b.y + b.h }] };
      },
      link(p, d) { const from = d.kind === 'link' ? d.id : null, hit = kit.geo.nodes.filter(n => !n.still && kit.inside(p, n, 6))[0] || kit.groupAt(p); return hit && hit.id !== from ? { mode:'connect', id:hit.id, box:hit, hint:`Connect to “${name(hit.id)}”` } : null; },
      drop(d, t) {
        if (d.kind === 'rewire') return false; if (d.kind === 'link') { kit.commit(m => ({ kind:'edge', ref:m.connect(d.id, t.id) })); return; } if (d.kind === 'palette') { put(t, d.item.make, plain(d.item.make)); return; }
        kit.commit(m => { const item = m.item(d.id), spot = spotIn(m, t); const pad = t.pad + (t.pad && m.find(d.id).group === spot.group ? item.width : 0); m.move(item, spot); if (pad) m.place({ t:'space', width:pad }, { group:spot.group, index:spot.group.children.indexOf(item) }); return { kind:item.t === 'group' ? 'group' : 'node', id:m.idOf(item) }; });
      },
      next(id, side, after) { const { group, item } = kit.model.find(id), before = side ? side === 'left' || side === 'top' : !after; put({ group:group.id, index:group.children.indexOf(item) + (before ? 0 : 1) }, { shape:item.arrow || item.t === 'space' ? 'rect' : item.shape || 'rect', label:'Block' }); },
      quick(item, s) { const entry = s && s.kind !== 'edge' && kit.model.find(s.id), t = !entry ? { group:null, index:kit.model.top.children.length } : entry.item.t === 'space' && !item.make.space ? { space:entry.id, offset:0 } : s.kind === 'group' ? { group:s.id, index:entry.item.children.length } : { group:entry.group.id, index:entry.group.children.indexOf(entry.item) + 1 }; put(t, item.make, plain(item.make)); },
      copy(s) { if (s.kind !== 'node') return; kit.commit(m => { const { item, group } = m.find(s.id), copy = { ...item, ...(item.t === 'space' ? {} : { id:m.nextId() }) }; m.place(copy, { group, index:group.children.indexOf(item) + 1 }); const css = item.id && m.styleOf(item.id); if (css) m.setStyle(copy.id, css); return { kind:'node', id:m.idOf(copy) }; }); },
      heading:(m, s) => s.kind === 'node' ? m.nodes.get(s.id).space ? 'Empty space' : 'Block' : s.kind === 'group' ? 'Group' : null,
      settings:m => [kit.h('h3', {}, 'Block diagram'), columnsField('Columns', m.top, null), kit.h('p', {}, 'Blocks fill the columns from left to right, and then start a new row. Click a block, group, or line to change it.')],
      inspect:{
        node(m, s) {
          const n = m.nodes.get(s.id), item = n.item, change = make => kit.commit(model => { Object.assign(model.item(s.id), make); }); if (n.space) return [kit.h('p', {}, 'Keeps a place in the grid free. Drop a block on it to fill it.'), widthField(s.id, item.width), kit.actions(kit.removeButton())];
          return [kit.textField('Text', n.label, value => { if (item.arrow) change({ label:value.trim() }); else kit.setText(s, value); }, { rows:2 }), item.arrow ? kit.pick('Points', item.arrow, ARROWS, value => change({ arrow:value })) : kit.choices('Shape', shapes.map(entry => kit.iconButton(entry.icon, entry.label, () => change({ shape:entry.make.shape }), { 'aria-pressed':String(n.shape === entry.make.shape) }))),
            widthField(s.id, item.width), kit.colours(m, s.id), kit.actions(kit.labelledButton('plus', 'Add next', () => put({ group:m.find(s.id).group.id, index:m.find(s.id).group.children.indexOf(item) + 1 }, { shape:'rect', label:'Block' }), { title:'Add a block after this one (Tab)' }), kit.labelledButton('copy', 'Duplicate', kit.duplicate), kit.removeButton())];
        },
        // Mermaid draws a group's title behind the blocks in it, so there is no field for one.
        group:(m, s) => { const group = m.group(s.id); return [columnsField('Columns inside', group, s.id), widthField(s.id, group.width), kit.colours(m, s.id), kit.actions(kit.removeButton('Remove group, keep contents'))]; },
        edge(m, s) { const e = m.edges()[s.index], change = make => kit.commit(model => { Object.assign(model.edges()[s.index], make); }); return [kit.h('p', {}, `${name(e.from)} → ${name(e.to)}`), kit.textField('Label', e.label, value => kit.setText(s, value)), kit.pick('Line', e.arrow, LINES, value => change({ arrow:value })), kit.actions(kit.labelledButton('swap', 'Reverse', () => change({ from:e.to, to:e.from })), kit.removeButton())]; }
      }
    };
  });

  /* ---------- Architecture ---------- */
  studio.register('architecture', kit => {
    const SIDES = { right:'R', left:'L', top:'T', bottom:'B' }, WORDS = { R:'right', L:'left', T:'top', B:'bottom' }, WHERE = { R:'to the right of', L:'to the left of', T:'above', B:'below' }, edit = { edit:true };
    const ICONS = [['server', 'server', 'Server'], ['database', 'shape-cylinder', 'Database'], ['disk', 'disk', 'Storage'], ['internet', 'globe', 'Internet'], ['cloud', 'shape-cloud', 'Cloud']], service = ([icon, drawn, label]) => ({ icon:drawn, label, make:{ icon, label } });
    const name = id => kit.nameOf(id), spot = (b, side) => side === 'R' || side === 'L' ? [{ x:side === 'R' ? b.x + b.w + 10 : b.x - 10, y:b.y }, { x:side === 'R' ? b.x + b.w + 10 : b.x - 10, y:b.y + b.h }] : [{ x:b.x, y:side === 'B' ? b.y + b.h + 10 : b.y - 10 }, { x:b.x + b.w, y:side === 'B' ? b.y + b.h + 10 : b.y - 10 }];
    const sideAt = (b, p) => { const c = centre(b), dx = (p.x - c.x) / b.w, dy = (p.y - c.y) / b.h; return Math.abs(dx) > Math.abs(dy) ? dx > 0 ? 'R' : 'L' : dy > 0 ? 'B' : 'T'; };
    const nearNode = (p, skip) => kit.geo.nodes.filter(n => n.id !== skip && kit.inside(p, n, 65)).sort((a, b) => Math.hypot(centre(a).x - p.x, centre(a).y - p.y) - Math.hypot(centre(b).x - p.x, centre(b).y - p.y))[0];
    const attach = (id, side, make) => kit.commit(m => ({ kind:'node', id:m.attach(id, side, { ...make }) }), make.junction ? {} : edit), SERVER = { icon:'server', label:'Service' };
    const freeSide = (id, first) => [first, 'R', 'B', 'L', 'T'].find(side => side && !kit.model.sideTaken(id, side)) || first || 'R', groupPick = (m, s, label) => kit.pick(label, m.item(s.id).in || '', [['', 'None'], ...m.groups().filter(g => g.id !== s.id && !inside(m, g.id, s.id)).map(g => [g.id, g.label || g.id])], value => kit.commit(model => { model.moveToGroup(s.id, value || null); }));
    const inside = (m, id, outer) => { for (let at = m.group(id); at; at = m.group(at.in)) if (at.in === outer) return true; return false; }, iconPick = (m, s) => kit.choices('Icon', ICONS.map(([icon, drawn, label]) => kit.iconButton(drawn, label, () => kit.commit(model => { model.item(s.id).icon = icon; }), { 'aria-pressed':String(m.item(s.id).icon === icon) })));
    return {
      name:'Architecture', icon:'architecture', handleTip:'Drag to connect this side, or click to add a service here', handles:() => Object.keys(SIDES),
      palette:[...ICONS.map(service), { icon:'junction', label:'Junction', make:{ junction:true } }, { icon:'group', label:'Group', group:true }],
      tips:['Drop a service <b>beside another</b> to connect it on that side. Mermaid keeps it there.', 'Drag a service to a different side of its neighbour to move it.', 'Drag a round <b>+</b> handle to another service to connect those two sides.', 'A junction is a point where lines meet or split.', '<kbd>Tab</kbd> adds the next service, <kbd>Del</kbd> removes, <kbd>Ctrl</kbd>+<kbd>Z</kbd> undoes.'],
      measure(m) {
        const { box, point } = kit.ruler(), svg = kit.svg, find = (part, id) => byId(svg, `${svg.id}-${part}-${id}`), nodes = [], counts = {};
        for (const n of m.nodes.values()) { const el = n.junction ? find('node', n.id) : find('service', n.id); if (!el) continue; const b = box(el); nodes.push({ id:n.id, el, ...(n.junction ? { x:b.x + b.w * .32, y:b.y + b.h * .32, w:b.w * .36, h:b.h * .36, still:true } : b) }); }
        const groups = m.groups().map(g => { const el = find('group', g.id); return el && { id:g.id, el, ...box(el) }; }).filter(Boolean);
        const edges = m.edges().map((e, index) => { const stem = `L_${e.from}_${e.to}_`, n = counts[stem] = (counts[stem] ?? -1) + 1, el = byId(svg, `${svg.id}-${stem}${n}`) || [...svg.querySelectorAll('.architecture-edges path.edge')][index]; if (!el) return null; const label = el.parentElement.querySelector('text'); return { index, els:[el], points:kit.tracePath(el, point), label:label?.textContent.trim() ? box(label) : null }; }).filter(Boolean);
        return { nodes, groups, edges };
      },
      empty:() => kit.geo.nodes.filter(n => n.still),
      target(p, d) {
        const m = kit.model, moving = d.kind === 'node', item = d.item || {}, group = kit.groupAt(p);
        if (item.group) { const hit = kit.nodeAt(p, 6); return hit ? { mode:'around', id:hit.id, box:hit, hint:`Group around “${name(hit.id)}”` } : group ? { mode:'inner', id:group.id, box:group, hint:`Add a group inside “${m.group(group.id).label}”` } : { mode:'canvas', hint:'Add a group' }; }
        const near = nearNode(p, moving ? d.id : null), edge = !near || !kit.inside(p, near, 4) ? kit.edgeAt(p, 14, e => moving) : null;
        if (edge) { const e = m.edges()[edge.index]; return { mode:'split', index:edge.index, line:edge.points, hint:`Insert between “${name(e.from)}” and “${name(e.to)}”` }; }
        if (near) { const side = sideAt(near, p); return { mode:'beside', id:near.id, side, line:spot(near, side), hint:`${moving ? 'Move' : 'Add'} ${WHERE[side]} “${name(near.id)}”` }; }
        if (moving) { const home = m.item(d.id).in; if ((group?.id || undefined) === home) return none('Drop it beside another service'); return group ? { mode:'into', id:group.id, box:group, hint:`Move into “${m.group(group.id).label}”` } : { mode:'into', id:null, hint:`Move out of “${m.group(home).label}”` }; }
        return group ? { mode:'into', id:group.id, box:group, hint:`Add inside “${m.group(group.id).label}”` } : { mode:'canvas', hint:'Add to the diagram' };
      },
      link(p, d) {
        const from = d.kind === 'link' ? d.id : kit.model.edges()[d.index][d.end === 'to' ? 'from' : 'to'], hit = kit.nodeAt(p, 14); if (!hit) { if (d.kind !== 'link') return null; const b = kit.geo.nodes.find(n => n.id === d.id); return kit.inside(p, b, 24) ? null : { mode:'new', hint:'Release to add a service here' }; }
        if (hit.id === from) return null; const side = sideAt(hit, p); return { mode:'connect', id:hit.id, side, line:spot(hit, side), hint:`Connect to the ${WORDS[side]} of “${name(hit.id)}”` };
      },
      drop(d, t) {
        if (d.kind === 'rewire') { kit.commit(m => { const edge = m.edges()[d.index]; edge[d.end] = t.id; edge[d.end + 'Side'] = t.side; return { kind:'edge', ref:edge }; }); return; }
        if (d.kind === 'link') { const side = SIDES[d.side]; if (t.mode === 'new') attach(d.id, side, SERVER); else kit.commit(m => ({ kind:'edge', ref:m.connect(d.id, t.id, { fromSide:side, toSide:t.side }) })); return; }
        if (d.kind === 'node') { kit.commit(m => { if (t.mode === 'beside') m.beside(d.id, t.id, t.side); else m.moveToGroup(d.id, t.id); return { kind:'node', id:d.id }; }); return; }
        if (d.item.group) { kit.commit(m => ({ kind:'group', id:m.addGroup('Group', [t.mode === 'around' ? t.id : m.addNode(SERVER)], t.mode === 'around' ? m.item(t.id).in : t.id) }), edit); return; }
        const { make } = d.item; if (t.mode === 'beside') { attach(t.id, t.side, make); return; }
        kit.commit(m => { const edge = t.mode === 'split' && m.edges()[t.index], id = m.addNode({ ...make }, edge ? m.item(edge.from).in === m.item(edge.to).in ? m.item(edge.from).in : null : t.mode === 'into' ? t.id : null); if (edge) m.splitEdge(edge, id); return { kind:'node', id }; }, make.junction ? {} : edit);
      },
      next:(id, side, after) => attach(id, side ? SIDES[side] : freeSide(id, after ? 'R' : 'L'), SERVER),
      quick(item, s) {
        if (item.group) { this.drop({ kind:'palette', item }, s?.kind === 'node' ? { mode:'around', id:s.id } : s?.kind === 'group' ? { mode:'inner', id:s.id } : { mode:'canvas' }); return; }
        this.drop({ kind:'palette', item }, s?.kind === 'node' ? { mode:'beside', id:s.id, side:freeSide(s.id, 'R') } : s?.kind === 'group' ? { mode:'into', id:s.id } : { mode:'canvas' });
      },
      copy(s) { if (s.kind === 'node') kit.commit(m => { const { id:_, t, in:home, ...make } = m.item(s.id); return { kind:'node', id:m.addNode({ ...make, junction:t === 'junction' }, home) }; }); },
      heading:(m, s) => s.kind === 'node' ? m.nodes.get(s.id).junction ? 'Junction' : 'Service' : s.kind === 'group' ? 'Group' : null,
      settings:() => [kit.h('h3', {}, 'Nothing selected'), kit.h('p', {}, 'Click a service, group, or line to change it. Drop a service beside another one to connect it on that side.')],
      inspect:{
        node(m, s) {
          const n = m.nodes.get(s.id), grouped = m.groups().length > 0 && groupPick(m, s, 'Group'), add = kit.choices('Add a service', Object.entries(SIDES).map(([side, letter]) => kit.iconButton({ right:'right', left:'left', top:'up', bottom:'down' }[side], `Add ${WHERE[letter]} this one`, () => attach(s.id, letter, SERVER))));
          if (n.junction) return [kit.h('p', {}, 'Lines meet or split here. It is not drawn.'), grouped, add, kit.actions(kit.removeButton())]; return [kit.textField('Name', n.label, value => kit.setText(s, value)), iconPick(m, s), grouped, add, kit.actions(kit.labelledButton('copy', 'Duplicate', kit.duplicate), kit.removeButton())];
        },
        group:(m, s) => [kit.textField('Name', m.group(s.id).label, value => kit.setText(s, value)), iconPick(m, s), m.groups().length > 1 && groupPick(m, s, 'Inside'), kit.actions(kit.removeButton('Remove group, keep contents'))],
        edge(m, s) {
          const e = m.edges()[s.index], change = make => kit.commit(model => { Object.assign(model.edges()[s.index], make); }), sides = Object.entries(WORDS).map(([letter, word]) => [letter, word[0].toUpperCase() + word.slice(1)]);
          return [kit.h('p', {}, `${name(e.from)} → ${name(e.to)}`), kit.textField('Label', e.label, value => kit.setText(s, value)), kit.pick('Arrows', e.left + '|' + e.right, [['|>', 'At the end'], ['<|', 'At the start'], ['<|>', 'At both ends'], ['|', 'None']], value => { const [left, right] = value.split('|'); change({ left, right }); }),
            kit.pick(`Side of ${name(e.from)}`, e.fromSide, sides, value => change({ fromSide:value })), kit.pick(`Side of ${name(e.to)}`, e.toSide, sides, value => change({ toSide:value })), kit.actions(kit.labelledButton('swap', 'Reverse', () => change({ left:e.right ? '<' : '', right:e.left ? '>' : '' })), kit.removeButton())];
        }
      }
    };
  });
})(globalThis);
