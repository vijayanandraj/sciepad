// The pages of the website, each a folder with an index.html, and the sitemap that lists them for search engines.
import { readdir } from 'node:fs/promises';

export const ORIGIN = 'https://sciepad.com/';
export async function sitePages() {
  const files = await readdir(new URL('../site/', import.meta.url), { recursive: true });
  return files.map(file => file.replaceAll('\\', '/')).filter(file => /(^|\/)index\.html$/.test(file)).sort();
}
export const addressOf = file => ORIGIN + file.replace(/index\.html$/, '');
export const sitemap = files => `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${[...files.map(addressOf), ORIGIN + 'app/'].sort().map(address => `  <url><loc>${address}</loc></url>`).join('\n')}
</urlset>
`;
