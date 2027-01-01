import test from 'node:test';
import assert from 'node:assert/strict';
import '../assets/diagram-models.js';
import '../assets/diagram-models-more.js';

const { parse } = globalThis.DiagramModels;
/* Parses, checks that nothing is lost when it is written back, and returns the model. */
const same = text => { const model = parse(text); assert.equal(model.unsupported, undefined); assert.equal(model.serialize(), text); return model; };
const again = model => { const next = parse(model.serialize()); assert.equal(next.unsupported, undefined); return next; };
const AWKWARD = 'a; b: c # d #12; "R&D" (x) [y] {z} <p>';

test('swimlanes: lanes, steps and lines survive', () => {
  const model = same(['swimlane-beta LR', '  subgraph buyer[Buyer team]', '    A[Order] --> B{"OK?"}', '  end', '  subgraph Store', '    C(Ship)', '  end', '  B -->|Yes| C', '  style A fill:#dbeafe'].join('\n').replace('{"OK?"}', '{OK?}'));
  assert.equal(model.type, 'swimlane'); assert.equal(model.direction, 'LR'); assert.equal(model.membership().get('C'), 'Store');
  model.direction = 'TB'; assert.ok(model.serialize().startsWith('swimlane-beta TB\n'));
});

test('swimlanes: a lane moves with its steps, and lines keep their ends', () => {
  const model = parse('swimlane-beta LR\n  subgraph a\n    A\n  end\n  subgraph b\n    B\n  end\n  A --> B'); model.moveGroup('b', 'a');
  assert.equal(model.serialize(), 'swimlane-beta LR\n  subgraph b\n    B\n  end\n  subgraph a\n    A\n  end\n  A --> B');
  model.moveGroup('b', null); assert.equal(model.serialize(), 'swimlane-beta LR\n  subgraph a\n    A\n  end\n  subgraph b\n    B\n  end\n  A --> B');
  assert.equal(model.addGroup('New', []), 'lane1');
});

test('swimlanes: a lane goes with its last step, and a deleted lane hands its steps on', () => {
  const text = 'swimlane-beta\n  subgraph a\n    A\n  end\n  subgraph b\n    B\n  end\n  subgraph kept\n  end\n  A --> B', model = parse(text); model.moveToGroup('A', 'b');
  assert.equal(model.serialize(), 'swimlane-beta\n  subgraph b\n    B\n    A\n  end\n  subgraph kept\n  end\n  A --> B');
  const other = parse(text); other.removeLane('b'); assert.equal(other.membership().get('B'), 'a'); assert.ok(!other.isGroup('b'));
});

test('agent flow: details, flows, connectors and the three kinds of line survive', () => {
  const model = same(['agentflow TB', '  flow team["Team"]', '    check["Check it"]@{ shape: decision, model: "x, y" }', '    fix["Fix"]@{ shape: task }', '    check -->|"no"| fix', '  end', '  connector gh["GitHub"]', '  gh@{ protocol: "http" }', '  fix -.- gh', '  fix --x check', '  team@{ view: "expanded" }'].join('\n'));
  assert.deepEqual(model.nodes.get('check').meta, [['model', '"x, y"']]); assert.equal(model.nodes.get('gh').connector, true); assert.equal(model.edges().length, 3);
});

test('agent flow: details written inside a line, apart from the box, or over several lines are kept', () => {
  const model = parse(['agentflow', '  a["A"]@{ shape: input } --> b["B"]', '  b@{ shape: tool }', '  c["C"]@{', '    shape: task', '    params:', '      - one', '      - two', '  }', '  b -- text --> c'].join('\n'));
  assert.equal(model.unsupported, undefined); assert.equal(model.nodes.get('a').shape, 'input'); assert.equal(model.nodes.get('b').shape, 'tool');
  const text = model.serialize(); assert.match(text, /a\["A"\]@\{ shape: input \}\n/); assert.match(text, / {2}c\["C"\]@\{\n {4}shape: task\n {4}params:\n {6}- one\n {6}- two\n {2}\}/); assert.match(text, /b -->\|"text"\| c/);
  assert.equal(parse(text).serialize(), text);
});

test('agent flow: a flow that loses its last box goes too, as Mermaid cannot draw it', () => {
  const model = parse('agentflow\n  flow f["F"]\n    a["A"]\n  end\n  b["B"]\n  f@{ view: "collapsed" }'); model.moveToGroup('a', null);
  assert.doesNotMatch(model.serialize(), /flow f|end|collapsed/); assert.ok(model.nodes.has('a'));
});

test('agent flow: a box put on a line gets a line of its own', () => {
  const model = parse('agentflow\n  a["A"]\n  b["B"]\n  a --> b'), id = model.nextId(); model.ensure(id, { label:'Task', shape:'task' }); model.splitEdge(model.edges()[0], id);
  assert.equal(model.serialize(), 'agentflow\n  a["A"]\n  b["B"]\n  step1["Task"]@{ shape: task }\n  a --> step1\n  step1 --> b');
});

test('mind map: shapes, icons, classes, comments and uneven indents survive', () => {
  const model = same(['mindmap', '  root((Main idea))', '    First', '    ::icon(fa fa-book)', '      x["Quoted: text (ok)"]', '    b(Second)', '    %% note', '    {{Hex}}', '    )Cloud(', '    ))Bang(('].join('\n'));
  assert.deepEqual([...model.nodes.values()].map(n => n.shape), ['circle', 'plain', 'rect', 'round', 'hexagon', 'cloud', 'bang']);
  const uneven = parse('mindmap\nroot\n  A\n      B\n    C\n  D'); assert.deepEqual(uneven.ideas().map(i => i.depth), [0, 1, 2, 2, 1]);
});

test('mind map: ideas are added, moved with their branch, and removed', () => {
  const model = parse('mindmap\n  root\n    A\n      A1\n    B'), [main, a, , b] = model.ideas();
  model.addChild(a, { label:'A2' }); model.move(a, b); assert.equal(model.serialize(), 'mindmap\n  root\n    B\n      A\n        A1\n        A2');
  assert.throws(() => model.move(b, a), /own branch/); assert.throws(() => model.removeNode('0'), /main idea/);
  model.move(a, main, 'after'); assert.equal(a.depth, 1); model.move(a, b, 'before'); assert.deepEqual(model.children(main).map(i => i.label), ['A', 'B']); model.removeNode(model.idOf(a)); assert.equal(model.serialize(), 'mindmap\n  root\n    B');
});

test('journey: title, sections, scores and people survive', () => {
  const model = same(['journey', '  title My day', '  section Morning', '    Make tea: 5: Me', '    Go up: 3: Me, Cat', '  section Home', '    Sit down: 1'].join('\n'));
  assert.deepEqual(model.people(), ['Cat', 'Me']); model.rename('p:Me', 'You'); assert.match(model.serialize(), /Go up: 3: You, Cat/); model.removeNode('p:Cat'); assert.doesNotMatch(model.serialize(), /Cat/);
});

test('journey: steps move between sections, and an emptied section goes', () => {
  const model = parse('journey\n  section One\n    A: 3\n    B: 3\n  section Two\n    C: 3'), [a, , c] = model.steps(); model.move(c, { ref:a, side:'before' });
  assert.equal(model.serialize(), 'journey\n  section One\n    C: 3\n    A: 3\n    B: 3');
  model.addSection('New', { ref:a, side:'after' }); assert.equal(model.serialize(), 'journey\n  section One\n    C: 3\n    A: 3\n  section New\n    B: 3');
  model.addSection('Last'); assert.match(model.serialize(), /section Last\n {4}Step: 3$/);
});

test('block diagram: columns, spaces, groups, arrows, lines and styles survive', () => {
  const model = same(['block-beta', '  columns 3', '  a["Front end"]:2 b(("Go"))', '  space', '  block:grp["Group"]:2', '    columns 2', '    c d[("DB")]', '  end', '  arr<["Next"]>(right)', '  a --> c', '  b -- "uses" --> d', '  style a fill:#dbeafe', '  classDef hot fill:#f00', '  class b hot'].join('\n'));
  assert.deepEqual(model.cells(model.top).map(c => [c.row, c.column]), [[0, 0], [0, 2], [1, 0], [1, 1], [2, 0]]); assert.equal(model.nodes.get('space 0').space, true);
});

test('block diagram: blocks named first in a line, and groups without a name', () => {
  const model = parse('block-beta\n  a["A"] --> b["B"]\n  block\n    c\n  end'); assert.equal(model.serialize(), 'block-beta\n  a["A"] b["B"]\n  block:group1\n    c\n  end\n  a --> b'); assert.ok(parse('block-beta\n  a --> b --> c').unsupported);
});

test('block diagram: moving, filling a space, and groups that empty', () => {
  const model = parse('block-beta\n  columns 3\n  a space:2 b\n  block:g\n    c\n  end\n  a --> c');
  const space = model.item('space 0'); model.move(model.item('b'), { fill:space, offset:1 }); assert.match(model.serialize(), /a space b\n/);
  model.move(model.item('c'), { group:model.top, index:0 }); assert.equal(model.serialize(), 'block-beta\n  columns 3\n  c a space\n  b\n  a --> c');
  model.removeNode('c'); assert.doesNotMatch(model.serialize(), /c$/m); const group = model.add({ group:true }); assert.throws(() => model.move(group, { group, index:0 }), /into itself/);
});

test('block diagram: a wide block moves to the next row when it no longer fits, and back', () => {
  const text = 'block-beta\n  columns 3\n  a b c\n  wide:3\n  d', model = parse(text), added = model.add({ shape:'rect', label:'New' }, { group:model.top, index:1 });
  assert.equal(model.serialize(), 'block-beta\n  columns 3\n  a e["New"] b\n  c space:2\n  wide:3\n  d'); model.removeNode(added.id); assert.equal(model.serialize(), text);
  model.setWidth('b', 2); assert.equal(model.serialize(), 'block-beta\n  columns 3\n  a b:2\n  c space:2\n  wide:3\n  d');
});

test('architecture: groups, services, junctions and lines survive', () => {
  const model = same(['architecture-beta', '  group api(cloud)[API]', '  group inner(server)[Inner] in api', '  service db(database)[Database] in inner', '  service web(internet)[Web]', '  junction j', '  db:L -- R:j', '  web:B <--> T:j', '  db{group}:R -[calls]-> L:web', '  align row db web'].join('\n'));
  assert.equal(model.edges()[2].label, 'calls'); model.removeNode('web'); assert.doesNotMatch(model.serialize(), /web|align/);
});

test('architecture: groups are written before what is in them, and lines turn', () => {
  const model = parse('architecture-beta\n  service a(server)[A]\n  service b(disk)[B]\n  a:R --> L:b'), id = model.addGroup('Mine', ['a']); assert.ok(model.serialize().indexOf('group ' + id) < model.serialize().indexOf('service a'));
  model.beside('b', 'a', 'B'); assert.match(model.serialize(), /a:B --> T:b/); const next = model.attach('b', 'R', { label:'C' }); assert.match(model.serialize(), new RegExp(`b:R --> L:${next}`));
  const middle = model.addNode({ label:'M' }); model.splitEdge(model.edges()[0], middle); assert.match(model.serialize(), new RegExp(`a:B --> T:${middle}`)); assert.match(model.serialize(), new RegExp(`${middle}:B --> T:b`)); model.ungroup(id); assert.doesNotMatch(model.serialize(), / in /);
});

test('text with Mermaid punctuation round-trips in the newer diagram types', () => {
  for (const [source, id] of [['swimlane-beta\n  subgraph l\n    A[One]\n  end', 'A'], ['agentflow\n  A["One"]@{ shape: task }', 'A'], ['mindmap\n  root\n    One', '1'], ['mindmap\n  root\n    (One)', '1'], ['journey\n  title T\n  section S\n    One: 3: Me', 't0'], ['journey\n  title T\n  section S\n    One: 3: Me', 's0'], ['journey\n  title T\n    One: 3: Me', 'title'], ['block-beta\n  a["One"]', 'a'], ['architecture-beta\n  service a(server)[One]', 'a']]) {
    const model = parse(source); model.rename(id, AWKWARD); assert.equal(again(model).nodes.get(id).label, AWKWARD, source);
  }
  let model = parse('journey\n  A: 3: Me'); model.rename('p:Me', 'R&D: a, b'); assert.deepEqual(again(model).people(), ['R&D: a, b']);
  model = parse('architecture-beta\n  service a(server)[A]\n  service b(server)[B]\n  a:R --> L:b'); model.edges()[0].label = AWKWARD; assert.equal(again(model).edges()[0].label, AWKWARD);
  model = parse('block-beta\n  a b\n  a --> b'); model.edges()[0].label = AWKWARD; assert.equal(again(model).edges()[0].label, AWKWARD);
});

test('source the newer editors cannot follow is left as code', () => {
  for (const text of ['agentflow\n  global\n    a["A"]\n  end', 'mindmap', 'mindmap\n  A\n  B', 'journey\n  A: high: Me', 'block-beta\n  columns 2', 'architecture-beta\n  service a("txt")[A]']) assert.ok(parse(text).unsupported, text);
});
