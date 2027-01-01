// Puts a version behind the address of every script and style on a page: app.css becomes app.css?v=1f0c9a2b. Browsers may keep these
// files for hours, and would otherwise run a new page with old scripts after a release. The version comes from what is in the
// file, so a file that did not change keeps its address and is not downloaded again.
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';

const FILES = /(<script\b[^>]*?\ssrc="|<link\b(?=[^>]*\brel="stylesheet")[^>]*?\shref=")([^"?#:]+\.(?:js|css))(?=")/g;
export async function versionOf(file) { return createHash('sha256').update(await readFile(file)).digest('hex').slice(0, 8); }

/* "page" is the place of the HTML file in the site, and "root" the folder the site is in. A file that is missing stops the build. */
export async function addVersions(html, page, root) {
  const found = new Map(); for (const [, , address] of html.matchAll(FILES)) if (!found.has(address)) found.set(address, await versionOf(address.startsWith('/') ? join(root, address) : join(root, dirname(page), address)));
  return html.replace(FILES, (_, before, address) => `${before}${address}?v=${found.get(address)}`);
}

/* Some libraries are only loaded when something is imported. assets/importer.js finds their versions in the head of the page. */
export const LATE = ['readability.js', 'pdfjs/pdf.js', 'pdfjs/pdf.worker.js'];
export async function addLateVersions(html, vendor) {
  const versions = {}; for (const name of LATE) versions[name] = await versionOf(join(vendor, name));
  const made = html.replace(/<meta charset="utf-8">/, tag => `${tag}\n  <meta name="late-files" content='${JSON.stringify(versions)}'>`); if (made === html) throw new Error('There is no place for the versions of the libraries that are loaded later'); return made;
}
