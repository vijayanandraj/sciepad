/* Finds tables that have lines around their cells on a PDF page, and the exam papers among them: one column with the number of a
   question, a wide one with the question, and one with its marks. Positions are in points from the top left of the page. */
(function (root) {
  'use strict';
  /* Pieces of line that lie on one another or follow on, as whole lines: { at, from, to }. */
  function joined(list) {
    const lines = []; for (const { at, from, to } of list.sort((a, b) => a.at - b.at || a.from - b.from)) { const line = lines.findLast(other => at - other.at < 1.6 && from < other.to + 2.5 && to > other.from - 2.5); if (line) { line.from = Math.min(line.from, from); line.to = Math.max(line.to, to); } else lines.push({ at, from, to }); }
    // Joining can bring two lines together that were apart before.
    for (let i = lines.length - 1; i > 0; i--) { const other = lines.slice(0, i).find(line => Math.abs(line.at - lines[i].at) < 1.6 && line.from < lines[i].to + 2.5 && lines[i].from < line.to + 2.5); if (other) { other.from = Math.min(other.from, lines[i].from); other.to = Math.max(other.to, lines[i].to); lines.splice(i, 1); } }
    return lines;
  }
  const distinct = list => list.sort((a, b) => a - b).filter((value, i, all) => !i || value - all[i - 1] > 3);
  function find(page) {
    const across = [], down = []; for (const { kind, x0, y0, x1, y1 } of page.shapes) if (kind === 'rule') { if (x1 - x0 >= y1 - y0) across.push({ at:(y0 + y1) / 2, from:x0, to:x1 }); if (y1 - y0 >= x1 - x0) down.push({ at:(x0 + x1) / 2, from:y0, to:y1 }); }
    const rows = joined(across).filter(line => line.to - line.from > 12), columns = joined(down).filter(line => line.to - line.from > 7), groups = [], meets = (h, v) => v.at > h.from - 2.5 && v.at < h.to + 2.5 && h.at > v.from - 2.5 && h.at < v.to + 2.5;
    for (const h of rows) { const touching = columns.filter(v => meets(h, v)), old = groups.filter(group => touching.some(v => group.columns.has(v))), into = { rows:new Set([h]), columns:new Set(touching) }; for (const group of old) { for (const line of group.rows) into.rows.add(line); for (const line of group.columns) into.columns.add(line); groups.splice(groups.indexOf(group), 1); } groups.push(into); }
    return groups.flatMap(group => {
      const hs = [...group.rows], vs = [...group.columns], ys = distinct(hs.map(line => line.at)), xs = distinct(vs.map(line => line.at)); if (ys.length < 2 || xs.length < 2) return [];
      const covers = (lines, at, from, to) => lines.some(line => Math.abs(line.at - at) < 3.1 && Math.min(line.to, to) - Math.max(line.from, from) > (to - from) * .6), cells = [], taken = new Set();
      for (let r = 0; r < ys.length - 1; r++) for (let c = 0; c < xs.length - 1; c++) {
        if (taken.has(`${r},${c}`)) continue; let wide = 1, high = 1; while (c + wide < xs.length - 1 && !covers(vs, xs[c + wide], ys[r], ys[r + 1])) wide++; while (r + high < ys.length - 1 && !covers(hs, ys[r + high], xs[c], xs[c + wide])) high++;
        for (let y = 0; y < high; y++) for (let x = 0; x < wide; x++) taken.add(`${r + y},${c + x}`); cells.push({ r, c, wide, high, x0:xs[c], x1:xs[c + wide], y0:ys[r], y1:ys[r + high], items:[], figures:[], grids:[] });
      }
      return [{ x0:xs[0], x1:xs.at(-1), y0:ys[0], y1:ys.at(-1), xs, rows:ys.length - 1, columns:xs.length - 1, cells }];
    });
  }
  const holds = (box, x, y) => x > box.x0 - .5 && x < box.x1 + .5 && y > box.y0 - .5 && y < box.y1 + .5, size = box => (box.x1 - box.x0) * (box.y1 - box.y0);
  /* Gives every piece of text and every figure to the smallest cell around it. Returns the grids that stand on their own, and what is left. */
  function fill(page, figures) {
    const grids = find(page), cells = grids.flatMap(grid => grid.cells).sort((a, b) => size(a) - size(b)), around = (x, y, but) => cells.find(cell => cell !== but && !but?.cells?.includes(cell) && holds(cell, x, y)), items = [], left = [];
    for (const item of page.items) (around((item.x0 + item.x1) / 2, item.y - item.size * .3)?.items || items).push(item); for (const figure of figures) (around((figure.x0 + figure.x1) / 2, (figure.y0 + figure.y1) / 2)?.figures || left).push(figure);
    const top = []; for (const grid of grids) { const cell = cells.find(cell => !grid.cells.includes(cell) && size(cell) > size(grid) && holds(cell, (grid.x0 + grid.x1) / 2, (grid.y0 + grid.y1) / 2)); (cell ? cell.grids : top).push(grid); }
    return { grids:top.filter(grid => grid.cells.some(cell => cell.items.length || cell.figures.length || cell.grids.length)), items, figures:left };
  }

  /* ---------- Exam papers ---------- */
  const NUMBER = /^(?:Q\.? ?)?(\d{1,3})[.)]?$/i, WORTH = /^\[?\(?(\d+(?:\.\d+)?(?:\s*[x×*+]\s*\d+(?:\.\d+)?)*)(?:\s*marks?)?\)?\]?(?:\s*marks?)?$/i;
  const textOf = cell => [...cell.items].sort((a, b) => a.y - b.y || a.x0 - b.x0).map(item => item.text.trim()).filter(Boolean);
  const full = (cell, grid) => cell.wide === grid.columns;
  /* The number in the first column. A letter or two beside it has slipped over from the question. */
  function numbered(cell) { const [first = '', ...rest] = textOf(cell), n = NUMBER.exec(first)?.[1]; return n && rest.join('').length < 4 ? Number(n) : 0; }
  /* What "2x1", "1+1+2" or "3" comes to. */
  function worth(text) { const found = WORTH.exec(text.trim()); if (!found) return 0; const total = found[1].split('+').reduce((sum, part) => sum + part.split(/[x×*]/).reduce((product, n) => product * Number(n), 1), 0); return total > 0 && total <= 100 ? Math.round(total * 100) / 100 : 0; }
  /* Marks may be split into pieces, and there may be some for each choice, one under the other. */
  function marksIn(cell) { const lines = new Map(); for (const item of cell.items) { const key = [...lines.keys()].find(y => Math.abs(y - item.y) < 4) ?? item.y; lines.set(key, [...lines.get(key) || [], item]); } return [...lines].sort((a, b) => a[0] - b[0]).map(([, items]) => items.sort((a, b) => a.x0 - b.x0).map(item => item.text.trim()).join('')); }
  /* Says which grids of a document hold questions. All of them have the same columns, also where a question goes on. */
  function exams(grids) {
    const shape = grid => { const wide = grid.xs.slice(1).map((x, i) => x - grid.xs[i]), body = wide.indexOf(Math.max(...wide)); return grid.columns >= 2 && grid.columns <= 4 && body > 0 && wide[body] > (grid.x1 - grid.x0) * .55 ? body : 0; }, found = [];
    for (const grid of grids) {
      const body = shape(grid); if (!body) continue; const first = grid.cells.filter(cell => cell.c === 0 && !full(cell, grid)), last = grid.cells.filter(cell => cell.c > body), numbers = first.filter(numbered);
      if (numbers.length && first.every(cell => !cell.items.length || numbered(cell)) && last.every(cell => marksIn(cell).every(text => worth(text)))) found.push({ grid, xs:grid.xs, body, counted:numbers.length, marked:last.some(cell => cell.items.length) });
    }
    if (found.reduce((sum, one) => sum + one.counted, 0) < 3 || !found.some(one => one.marked)) return new Map(); const same = (a, b) => a.length === b.length && a.every((x, i) => Math.abs(x - b[i]) < 4), out = new Map();
    for (const grid of grids) { const like = found.find(one => one.grid === grid) || found.find(one => same(one.xs, grid.xs)); if (like && grid.cells.filter(cell => cell.c === 0 && !full(cell, grid)).every(cell => !cell.items.length || numbered(cell))) out.set(grid, like.body); }
    for (const [grid, body] of out) for (const cell of grid.cells) if (cell.c === 0 && !full(cell, grid) && cell.items.length > 1 && numbered(cell)) { const row = grid.cells.find(one => one.r === cell.r && one.c <= body && one.c + one.wide > body), [number, ...rest] = [...cell.items].sort((a, b) => a.y - b.y || a.x0 - b.x0).filter(item => item.text.trim()); if (row && row !== cell) { row.items.push(...rest); cell.items = [number]; } }
    return out;
  }
  /* The questions in such a grid: { n, marks, cell }. One without a number goes on from the one before. A row across all of the
     columns stands apart from the questions, such as the name of a section. */
  function questions(grid, body) {
    return Array.from({ length:grid.rows }, (_, r) => { const at = grid.cells.filter(cell => cell.r === r), cell = at.find(one => one.c <= body && one.c + one.wide > body); if (!cell) return null; if (full(cell, grid)) return { apart:true, cell }; const first = at.find(one => one.c === 0), n = first && cell.c ? numbered(first) : 0; return { n, marks:at.filter(one => one.c > body).flatMap(marksIn).map(worth).find(Boolean) || 0, cell }; }).filter(Boolean);
  }
  root.PdfGrid = Object.freeze({ fill, exams, questions, worth });
})(globalThis);
