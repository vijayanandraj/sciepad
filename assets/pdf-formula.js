/* Rebuilds a formula from a PDF as LaTeX. The file only says where each sign stands and where lines are drawn, so fractions, roots,
   limits, and raised or lowered parts are worked out from that. rebuild() gives null whenever something does not add up: a picture
   of the right formula is better than the wrong formula. */
(function (root) {
  'use strict';
  const BIG = /^[∑∏∐∫∬∭∮⋃⋂⨁⨂⋁⋀]$/, OPEN = /[([{⟨⌊⌈|]$/, FUNCTIONS = /^(sin|cos|tan|cot|sec|csc|sinh|cosh|tanh|arcsin|arccos|arctan|log|ln|exp|lim|max|min|sup|inf|det|dim|ker|gcd|arg|Pr)$/;
  const box = node => ({ ...node, y0:node.y0 ?? node.y - node.size * .75, y1:node.y1 ?? node.y + node.size * .22 }), middle = node => (node.x0 + node.x1) / 2, most = list => Math.max(...list), least = list => Math.min(...list);
  const around = nodes => ({ x0:least(nodes.map(n => n.x0)), x1:most(nodes.map(n => n.x1)), y0:least(nodes.map(n => n.y0)), y1:most(nodes.map(n => n.y1)) });
  class Unclear extends Error {}

  /* The LaTeX of one piece of text. */
  function letters(item) {
    const text = item.text.replace(/[\u200b\u2061-\u2064]/g, ''), symbols = root.DocxImport.symbols; if (/[\ue000-\uf8ff\ufffd]/.test(text)) throw new Unclear('a sign without a meaning');
    return text.split(/([A-Za-z]{2,}|[A-Za-z])/).map((part, i) => {
      if (!(i % 2)) return symbols(part); if (item.face && /^[A-Z]+$/.test(part)) return `\\${item.face}{${part}}`; if (item.bold) return `\\mathbf{${part}}`; if (item.italic) return part; // letters in italics next to each other are factors
      return FUNCTIONS.test(part) ? `\\${part} ` : part.length > 1 ? `\\mathrm{${part}}` : `\\mathrm{${part}}`;
    }).join('');
  }
  /* Cuts a text in two at a place on the line. Letters are taken to be equally wide, which is near enough between two signs. */
  function cutAt(item, index, x) { const rest = item.text.length - index, width = item.x1 - item.x0, at = x ?? item.x0 + width * index / item.text.length; return [{ ...item, text:item.text.slice(0, index), x1:at }, { ...item, text:item.text.slice(-rest), x0:at }].filter(part => part.text.trim()); }

  function row(nodes, size) {
    if (!nodes.length) return ''; const list = [...nodes].sort((a, b) => a.x0 - b.x0); size = most(list.map(node => node.size)); let out = '', last = null;
    for (let i = 0; i < list.length; i++) {
      const base = list[i], scripts = []; if (last && base.x0 < last.x1 - size * .6 && base.x1 > last.x0 + size * .6 && !base.raised) throw new Unclear('signs on top of each other');
      while (list[i + 1] && !list[i + 1].level && list[i + 1].size < base.size * .88 && !base.small) { const next = list[i + 1], by = (base.level ? base.axis ?? base.y : base.y) - next.y; if (by > base.size * .18 || by < -base.size * .05 || scripts.length) scripts.push(list[++i]); else break; }
      let tex = base.tex ?? letters(base), up = [], low = []; if (scripts.length) { const line = base.level ? base.y : base.y; for (const part of scripts) (part.y < line - base.size * .1 ? up : low).push(part); if (up.length && low.length && least(up.map(n => n.y)) > most(low.map(n => n.y))) throw new Unclear('scripts out of place'); }
      if (Math.abs(base.y - (last?.y ?? base.y)) > size * .3 && !base.level && !last?.level) throw new Unclear('more than one line');
      // A script belongs to the last sign of the piece in front of it.
      if (scripts.length && base.tex === undefined) { const found = /^([\s\S]*?)((?:\\[A-Za-z]+(?:\{[^{}]*\})?|\\?[^\\\s]) ?)$/.exec(tex.trimEnd()); if (found) { out += join(out, found[1]); tex = found[2].trimEnd(); } }
      if (last && base.x0 - last.x1 > size * .9) { if (!/(?:[,;:.]|\\mathrm\{[a-z]{2,}\}) ?$/.test(out)) throw new Unclear('a gap where something may be missing'); out += '\\quad '; } else if (last && base.x0 - last.x1 > size * .15 && /\\mathrm\{[A-Za-z]{2,}\}$/.test(out) && /[A-Za-z]{2}/.test(base.text || '')) out += '\\ '; out += join(out, tex); if (low.length) out = out.trimEnd() + `_{${script(low)}}`; if (up.length) { const raised = script(up); out = out.trimEnd() + (/^(\\prime ?)+$/.test(raised) ? "'".repeat(raised.match(/prime/g).length) : `^{${raised}}`); } last = scripts.length ? { ...base, x1:most([base.x1, ...scripts.map(n => n.x1)]) } : base;
    }
    return out.trim();
  }
  /* A raised or lowered part. One that starts with a sign such as = has lost what it belongs to. */
  function script(nodes) { const tex = row(nodes); if (/^[=<>]|^\\(le|ge|ne|in)\b/.test(tex)) throw new Unclear('a script without its start'); return tex; }
  const join = (before, next) => /\\[A-Za-z]+$/.test(before) && /^[A-Za-z]/.test(next) ? ' ' + next : next;

  function build(items, shapes, inline) {
    const size = most(items.map(item => item.size)); let nodes = items.filter(item => item.text.trim()).map(item => item.ex ? { ...item, y0:item.y, y1:item.y + item.size * 1.2, y:item.y + item.size * .85, level:true } : { ...item });
    const lines = shapes.filter(shape => shape.kind === 'rule' && shape.x1 - shape.x0 > 2.5 && shape.y1 - shape.y0 < 1.6).map(shape => ({ x0:shape.x0, x1:shape.x1, y:(shape.y0 + shape.y1) / 2 })), roots = shapes.filter(shape => shape.kind === 'shape');
    /* The sign of a root stands in the middle of a piece of text, and the line over what follows starts where the sign ends. */
    nodes = nodes.flatMap(node => { const at = node.text.indexOf('√'); if (at < 0 || node.text.trim() === '√') return [node]; const line = lines.find(one => one.x0 > node.x0 - 1 && one.x0 < node.x1 && one.y > node.y - node.size * 1.6 && one.y < node.y); if (!line) return [node]; const sign = { ...node, text:'√', x0:line.x0 - node.size * .6, x1:line.x0 }; return [...(at ? [{ ...node, text:node.text.slice(0, at), x1:sign.x0 }] : []), sign, ...(at < node.text.length - 1 ? [{ ...node, text:node.text.slice(at + 1), x0:line.x0 }] : [])]; });
    for (const line of lines) nodes = nodes.flatMap(node => node.tex === undefined && node.text.length > 1 && node.y > line.y && node.y < line.y + node.size * 1.3 && node.x0 < line.x1 - 2 && node.x1 > line.x1 + 3 && node.x0 > line.x0 - 2 ? cutAt(node, Math.max(1, Math.min(node.text.length - 1, Math.round((line.x1 - node.x0) / (node.x1 - node.x0) * node.text.length)))) : [node]);
    nodes = nodes.map(box); const take = (used, made) => { nodes = nodes.filter(node => !used.includes(node)); nodes.push(made); };
    /* A root drawn as one shape, with everything under it inside. */
    const radical = (inside, x0, y0, sign = []) => { if (!inside.length) throw new Unclear('an empty root'); const all = around(inside), own = most(inside.map(n => n.size)), index = nodes.filter(node => !sign.includes(node) && !inside.includes(node) && node.size < own * .75 && node.x1 < x0 + own * .5 && node.x1 > x0 - own * .5 && node.y < all.y1 - own * .4 && node.y > y0); take([...inside, ...sign, ...index], { tex:`\\sqrt${index.length ? `[${row(index)}]` : ''}{${level(inside)}}`, x0:least([x0, ...index.map(n => n.x0)]), x1:all.x1, y0, y1:all.y1, y:inside.find(n => n.size === own).y, size:own, level:true, axis:inside[0].y }); };
    /* Narrow lines are inside wider ones, so they come first. */
    for (const mark of [...lines.map(line => ({ line, width:line.x1 - line.x0 })), ...roots.map(shape => ({ shape, width:shape.x1 - shape.x0 }))].sort((a, b) => a.width - b.width)) {
      if (mark.shape) { const { shape } = mark, inside = nodes.filter(node => middle(node) > shape.x0 && middle(node) < shape.x1 + 1 && node.y > shape.y0 && node.y0 > shape.y0 - 3 && node.y < shape.y1 + 3); if (shape.x1 - shape.x0 < 5 || !inside.length) throw new Unclear('a shape'); radical(inside, shape.x0, shape.y0); continue; }
      const { line } = mark, within = node => middle(node) > line.x0 - 1.5 && middle(node) < line.x1 + 1.5 && node.x0 > line.x0 - size * .6 && node.x1 < line.x1 + size * .6, sign = nodes.find(node => node.text?.trim() === '√' && Math.abs(node.x1 - line.x0) < size * .35 && node.y > line.y - 3 && node.y0 < line.y + size);
      if (sign) { const under = nodes.filter(node => node !== sign && within(node) && node.y > line.y && node.y0 > line.y - size * .5 && node.y0 < line.y + size * 1.4); radical(under, sign.x0, line.y - 1, [sign]); continue; }
      const near = (list, gap) => { const first = list.filter(node => gap(node) < node.size * .75); if (!first.length) return []; const all = around(first); return list.filter(node => first.includes(node) || (node.y0 > all.y0 - node.size * .7 && node.y1 < all.y1 + node.size * .7)); }, top = near(nodes.filter(node => within(node) && node.y < line.y + 1), node => line.y - node.y1), bottom = near(nodes.filter(node => within(node) && node.y > line.y + 1), node => node.y0 - line.y);
      if (top.length && bottom.length) { const own = most([...top, ...bottom].map(n => n.size)), above = around(top), below = around(bottom); take([...top, ...bottom], { tex:`\\frac{${level(top)}}{${level(bottom)}}`, x0:line.x0, x1:line.x1, y0:above.y0, y1:below.y1, y:line.y + own * .27, size:own, level:true }); }
      else if (bottom.length && !inline) { const all = around(bottom), own = most(bottom.map(n => n.size)); take(bottom, { tex:`\\overline{${level(bottom)}}`, ...all, y0:line.y, y:bottom.find(n => n.size === own).y, size:own, level:bottom.some(n => n.level) }); } else throw new Unclear('a line that belongs to nothing');
    }
    /* What stands over and under a sum, an integral or "lim". */
    for (const sign of nodes.filter(node => node.tex === undefined && (BIG.test(node.text.trim()) || /(^|[^a-z])(lim|max|min)$/.test(node.text.trim())))) {
      const high = sign.ex ? sign.y0 + 2 : sign.y - sign.size * .65, low = sign.ex ? sign.y1 - 2 : sign.y + sign.size * .2, limits = nodes.filter(node => node !== sign && node.size < size * .88 && middle(node) > sign.x0 - size * .9 && middle(node) < sign.x1 + size * .9 && (node.y < high || node.y0 > low - size * .35) && node.y > high - size * 1.6 && node.y < low + size * 1.9), up = limits.filter(node => node.y < high), down = limits.filter(node => node.y >= high); if (!limits.length) continue;
      const name = letters(sign).trim(), wide = around([sign, ...limits]); take([sign, ...limits], { tex:`${name}${down.length ? `_{${level(down)}}` : ''}${up.length ? `^{${level(up)}}` : ''} `, ...wide, y:sign.y, size:sign.size, level:true });
    }
    return level(nodes);
  }
  /* A group of nodes that should be one line by now. */
  function level(nodes) { return row(nodes); }

  const checks = tex => { if (/[^\x20-\x7e]/.test(tex) || !tex) return false; if (!root.katex) return true; try { root.katex.renderToString(tex, { displayMode:true, throwOnError:true, strict:'ignore' }); return true; } catch (_) { return false; } };
  /* Every letter and digit that goes in has to come out again. */
  const counted = text => (text.match(/[A-Za-z\d]/g) || []).length, kept = (items, tex) => counted(items.map(item => root.DocxImport.symbols(item.text).replace(/\\[A-Za-z]+/g, '')).join('')) === counted(tex.replace(/\\(sin|cos|tan|cot|sec|csc|sinh|cosh|tanh|arcsin|arccos|arctan|log|ln|exp|lim|max|min|sup|inf|det|dim|ker|gcd|arg|Pr)(?![A-Za-z])/g, '$1').replace(/\\[A-Za-z]+/g, ''));
  function one(items, shapes, inline) {
    const size = most(items.map(item => item.size)), number = items.filter(item => /^\(\d+(\.\d+)?[a-z]?\)$/.test(item.text.trim()) && !items.some(other => other !== item && other.x1 > item.x0 - size * 1.5)); let main = items, tag = ''; if (number.length === 1 && items.length > 1) { main = items.filter(item => item !== number[0]); tag = ` \\tag{${number[0].text.trim().slice(1, -1)}}`; }
    const tex = (build(main, shapes, inline) + tag).replace(/\s+/g, ' ').replace(/ (?=[,.;)}\]^_])/g, '').trim(); if (!checks(tex)) throw new Unclear('LaTeX that cannot be drawn: ' + tex); const count = sign => tex.split(sign).length; if (!kept(items, tex)) throw new Unclear('something was lost: ' + tex); if (count('(') !== count(')')) throw new Unclear('a bracket without its other half'); return tex;
  }
  const attempt = work => { try { return work(); } catch (error) { if (!(error instanceof Unclear) || root.PDF_FORMULA_REASONS) console.warn('Could not rebuild a formula:', error.message); return null; } };
  /* Within a line of text, a stray line over a sign is more likely the end of a root than a bar. */
  const rebuild = (items, shapes = [], inline = false) => attempt(() => one(items, shapes, inline));
  /* The same for formulas that stand under each other, as a list. */
  const rebuildAll = (items, shapes = []) => attempt(() => {
    const parts = [...items.map(item => ({ ...box(item), item })), ...shapes.map(shape => ({ ...shape, shape }))].sort((a, b) => a.y0 - b.y0), rows = []; for (const part of parts) { const last = rows.at(-1); if (last && part.y0 < last.y1 + 2.5) { last.parts.push(part); last.y1 = Math.max(last.y1, part.y1); } else rows.push({ parts:[part], y1:part.y1 }); }
    return rows.map(({ parts }) => one(parts.filter(part => part.item).map(part => part.item), parts.filter(part => part.shape).map(part => part.shape)));
  });
  root.PdfFormula = Object.freeze({ rebuild, rebuildAll });
})(globalThis);
