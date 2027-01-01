import assert from 'node:assert/strict';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { addLateVersions, addVersions, LATE, versionOf } from '../scripts/versions.mjs';

/* A small site: a page at the top, one in a folder, and the files they use. */
async function site(run) {
  const root = await mkdtemp(join(tmpdir(), 'sciepad-versions-')); await mkdir(join(root, 'sub')); await writeFile(join(root, 'a.js'), 'one'); await writeFile(join(root, 'a.css'), 'two'); await writeFile(join(root, 'sub', 'b.js'), 'three');
  try { await run(root); } finally { await rm(root, { recursive:true }); }
}

test('scripts and styles get the version of what is in them, wherever the page is', () => site(async root => {
  const a = await versionOf(join(root, 'a.js')), css = await versionOf(join(root, 'a.css')), b = await versionOf(join(root, 'sub', 'b.js')); assert.match(a, /^[0-9a-f]{8}$/);
  assert.equal(await addVersions('<script src="./a.js"></script><link rel="stylesheet" href="a.css">', 'index.html', root), `<script src="./a.js?v=${a}"></script><link rel="stylesheet" href="a.css?v=${css}">`);
  assert.equal(await addVersions('<link href="/a.css" rel="stylesheet"><script defer src="b.js"></script>', 'sub/index.html', root), `<link href="/a.css?v=${css}" rel="stylesheet"><script defer src="b.js?v=${b}"></script>`);
  await writeFile(join(root, 'a.js'), 'changed'); assert.notEqual(await versionOf(join(root, 'a.js')), a, 'a change gives a new address');
}));

test('other addresses stay as they are, and a missing file stops the build', () => site(async root => {
  for (const html of ['<script src="https://a.b/c.js"></script>', '<link rel="icon" href="a.svg">', '<link rel="preload" href="a.css" as="style">', '<a href="a.js">code</a>', '<script>let src="a.js"</script>']) assert.equal(await addVersions(html, 'index.html', root), html);
  await assert.rejects(addVersions('<script src="gone.js"></script>', 'index.html', root), /gone\.js/);
}));

test('libraries that are loaded later can be found in the head of the editor', async () => {
  const page = await readFile(new URL('../index.html', import.meta.url), 'utf8'), importer = await readFile(new URL('../assets/importer.js', import.meta.url), 'utf8'); for (const name of LATE) assert.ok(importer.includes(`'${name}'`), `${name} is loaded by the importer`);
  const root = await mkdtemp(join(tmpdir(), 'sciepad-late-')); try {
    await mkdir(join(root, 'pdfjs')); for (const name of LATE) await writeFile(join(root, name), name); const made = await addLateVersions(page, root), [, found] = /<meta name="late-files" content='([^']+)'>/.exec(made);
    assert.deepEqual(Object.keys(JSON.parse(found)), LATE); assert.ok(made.indexOf('late-files') < made.indexOf('<script')); await assert.rejects(addLateVersions('<p>no head</p>', root));
  } finally { await rm(root, { recursive:true }); }
});
