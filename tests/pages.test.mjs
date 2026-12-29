import assert from 'node:assert/strict';
import { access, readFile } from 'node:fs/promises';
import { test } from 'node:test';
import { addressOf, ORIGIN, sitePages, sitemap } from '../scripts/pages.mjs';

const site = new URL('../site/', import.meta.url), files = await sitePages();
const pages = await Promise.all([...files.map(async file => ({ address:addressOf(file), html:await readFile(new URL(file, site), 'utf8') })), readFile(new URL('../index.html', import.meta.url), 'utf8').then(html => ({ address:ORIGIN + 'app/', html }))]);
const one = (html, pattern) => { const found = [...html.matchAll(pattern)]; assert.equal(found.length, 1, String(pattern)); return found[0][1]; };

test('every page names its own address, title, and description, so search engines list each of them once', () => {
  const titles = new Set(), descriptions = new Set();
  for (const { address, html } of pages) {
    assert.equal(one(html, /<link rel="canonical" href="([^"]+)"/g), address);
    const title = one(html, /<title>([^<]+)<\/title>/g), description = one(html, /<meta name="description" content="([^"]+)"/g);
    assert.ok(title.length <= 65, `${address} title: ${title.length}`); assert.ok(description.length <= 165, `${address} description: ${description.length}`);
    titles.add(title); descriptions.add(description); one(html, /<h1[\s>]([\s\S]*?)<\/h1>/g);
  }
  assert.equal(titles.size, pages.length); assert.equal(descriptions.size, pages.length);
});

test('the sitemap lists every page', async () => {
  const listed = [...sitemap(files).matchAll(/<loc>([^<]+)<\/loc>/g)].map(match => match[1]);
  assert.deepEqual(listed.sort(), pages.map(page => page.address).sort());
  assert.match(await readFile(new URL('robots.txt', site), 'utf8'), /^Sitemap: https:\/\/sciepad\.com\/sitemap\.xml$/m);
});

test('links and files on every page exist', async () => {
  const known = new Set(pages.map(page => page.address));
  for (const { address, html } of pages.filter(page => page.address !== ORIGIN + 'app/')) for (const [, link] of html.matchAll(/(?:href|src|poster|content)="([^"#]*)(?:#[^"]*)?"/g)) {
    const url = /^(https?:|\/|[\w.-]+\/|\.\/|$)/.test(link) ? new URL(link, address) : null; if (url?.origin !== new URL(ORIGIN).origin) continue;
    if (url.pathname.endsWith('/')) assert.ok(known.has(url.href), `${address} → ${link}`);
    else if (!url.pathname.startsWith('/app/')) await access(new URL('.' + url.pathname, site));
  }
});

test('structured data can be read', () => {
  for (const { html } of pages) for (const [, data] of html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)) assert.equal(JSON.parse(data)['@context'], 'https://schema.org');
});
