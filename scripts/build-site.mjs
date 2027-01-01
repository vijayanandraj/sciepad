// Puts the website together in public/: the landing page, and a page about each main use, at the top, and the editor under app/.
// The editor stays on the same address as before, because browsers keep saved documents separately for each address.
import { cp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { sitePages, sitemap } from './pages.mjs';
import { linkSamples } from './samples.mjs';
import { addLateVersions, addVersions } from './versions.mjs';

await rm('public', { recursive: true, force: true });
await mkdir('public/app', { recursive: true });
await cp('site', 'public', { recursive: true });
// The samples travel inside the links on the page, so the files themselves are not needed.
await rm('public/samples', { recursive: true });
const pages = await sitePages();
for (const page of pages) await writeFile(`public/${page}`, await linkSamples(await readFile(`site/${page}`, 'utf8')));
await writeFile('public/sitemap.xml', sitemap(pages));
for (const path of ['index.html', 'assets', 'vendor']) await cp(path, `public/app/${path}`, { recursive: true });
// Last, when every file is in its place.
for (const page of [...pages, '404.html', 'app/index.html']) {
  const html = await readFile(`public/${page}`, 'utf8');
  await writeFile(`public/${page}`, await addVersions(page === 'app/index.html' ? await addLateVersions(html, 'public/app/vendor') : html, page, 'public'));
}
