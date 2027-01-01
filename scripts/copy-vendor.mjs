import { cp, mkdir } from 'node:fs/promises';

await mkdir('vendor', { recursive: true });
await cp('node_modules/marked/lib/marked.umd.js', 'vendor/marked.umd.js');
await cp('node_modules/dompurify/dist/purify.min.js', 'vendor/purify.min.js');
await cp('node_modules/mermaid/dist/mermaid.min.js', 'vendor/mermaid.min.js');
await cp('node_modules/docx/dist/index.iife.js', 'vendor/docx.iife.js');
await cp('node_modules/katex/dist/katex.min.js', 'vendor/katex/katex.min.js');
await cp('node_modules/katex/dist/contrib/mhchem.min.js', 'vendor/katex/mhchem.min.js');
await cp('node_modules/katex/dist/katex.min.css', 'vendor/katex/katex.min.css');
// Every supported browser reads WOFF2, so the older WOFF and TTF copies are left out.
await cp('node_modules/katex/dist/fonts', 'vendor/katex/fonts', { recursive: true, filter: path => !/\.(woff|ttf)$/.test(path) });
// Reading PDFs and web pages. These are only loaded when something is imported. The names end in .js because not every
// server knows that .mjs files are scripts.
await cp('node_modules/@mozilla/readability/Readability.js', 'vendor/readability.js');
await cp('node_modules/pdfjs-dist/legacy/build/pdf.min.mjs', 'vendor/pdfjs/pdf.js');
await cp('node_modules/pdfjs-dist/legacy/build/pdf.worker.min.mjs', 'vendor/pdfjs/pdf.worker.js');
for (const folder of ['cmaps', 'standard_fonts', 'wasm', 'iccs']) await cp(`node_modules/pdfjs-dist/${folder}`, `vendor/pdfjs/${folder}`, { recursive:true });
