# Windows app: what to bring over from the web

The website and the Windows app share one editor: `index.html`, `assets/`, and `vendor/`. A change is live on sciepad.com as soon as it is merged. The Windows app keeps the copy it was built with until a new version is released.

| | Version | Built from |
| --- | --- | --- |
| Website | Always the latest | `main` |
| Microsoft Store | 3.1.0 | `69aea3f`, 26 December 2026 |
| Installer on GitHub | 3.1.0 | `v3.1.0`, 24 December 2026. The same editor as the Store version |

## In 3.2.0

Built and tried on 29 December 2026. It still has to be uploaded to the Store.

| # | Change | What Windows users get | Result in the app |
| --- | --- | --- | --- |
| 1 | **Copy for LaTeX** ([pull request 8](https://github.com/vijayanandraj/sciepad/pull/8)) | A button in the structure editor that copies the whole `\chemfig{…}` command | Works from the side panel and from the full window |
| 2 | **PDFs named after the document** ([pull request 7](https://github.com/vijayanandraj/sciepad/pull/7)) | "Save as PDF" suggests the document's name instead of "SciePad", and so does the line at the top of printed pages | Works |
| 3 | **Longer page title** (pull request 7) | Nothing they should notice. It is for search engines | The window title still reads "Document name — SciePad", also after printing |
| 4 | **The window fits the screen** | The app could open taller than the space above the taskbar, which hid the end of the tools panel, and the new button with it. It now shrinks to fit, also when it reopens at an older, larger size | Opened at 2560 × 1504 where it had been 2590 × 1630 |

Saving a Markdown file and exporting to Word were tried as well.

## Waiting for the next version

| # | Change | What Windows users get | Before releasing |
| --- | --- | --- | --- |
| 1 | **Import Word, PDF, and web pages** | Two entries under File, two under Documents, and dropping a .docx or .pdf on the page. Formulas and reactions come in editable, and exam papers as numbered questions with marks. Web pages are fetched by a new command in `src-tauri/src/lib.rs`, without the relay the website uses | The app grows by about 6 MB for the PDF reader. Mention in the Store listing that it can now ask websites for pages |
| 2 | **Redraw a picture** | Clicking a picture offers to draw it again as a molecule, reaction, or formula, with the picture kept in view | Nothing |
| 3 | **Security updates for two libraries**: DOMPurify 3.3.1 to 3.5.3, Mermaid 11.12.0 to 12.4.1 | Safer opening of documents written by others. The diagram types in the menu look as before. A line from a box to itself is smaller, and no longer stops other lines in class, state, and entity relationship diagrams from being selected. Typed by hand: C4, mind map, and block diagrams are drawn a little differently | Nothing |

All three were tried together in a trial build on 1 January 2027: Word, PDF, and web imports, redrawing by drag and drop, and drawing and opening every type of diagram. Saving the exported file through the Windows dialog was not part of that.

Mermaid 12 is larger: `mermaid.min.js` grew from 2.7 MB to 5.8 MB, so the package grows too.

Noticed while testing 3.2.0, and not changed:

- The first time someone saves a file, the Save window can open in `C:\Windows\System32`. It should start in Documents.

## Website only: nothing to do

- The pages about exam papers, chemical structures, and Mermaid diagrams
- `robots.txt`, the sitemap, structured data, and the search titles and descriptions
- The landing page's links to the Microsoft Store
- The canonical address in `index.html`. It is inside the app too, but does nothing there

## Releasing a version

1. Raise the version in `package.json`, `package-lock.json` (two places), `src-tauri/Cargo.toml`, and `src-tauri/Cargo.lock` (under `sciepad`).
2. Run `npm test` and `cargo test --manifest-path src-tauri/Cargo.toml`.
3. Run `npx tauri build --no-bundle`, then `node scripts/build-store.mjs --trial`, and try the trial package as [microsoft-store.md](microsoft-store.md) describes. Remove it afterwards.
4. Run `node scripts/build-store.mjs` to pack the same program for the Store. The package appears in `src-tauri/target/release/bundle/msix/`.
5. In Partner Center, start an update, upload the package, and paste the text below into "What's new in this version".
6. For people who use the installer, run `npm run app:build` and publish it on GitHub with its SHA-256 checksum.
7. Update the table at the top of this page.

**Not tested for 3.2.0:** updating over an installed 3.1.0, which only the Store can do. It should keep documents, but save a file of anything that matters first.

### What's new, for the Store

> - Copy a molecule for LaTeX: one button copies the whole chemfig command, ready to paste.
> - PDFs are named after your document.
> - The window always fits your screen, so the tools are never hidden behind the taskbar.

### Store listing

Add this to the end of the MOLECULES paragraph:

> Copy any structure as chemfig code for LaTeX.

## Keeping this up to date

When a change to `index.html`, `assets/`, `vendor/`, or `src-tauri/` is merged, add a row to the "Waiting" table. To see everything the Store version lacks, run this with the commit from the table at the top:

```powershell
git diff --stat 69aea3f origin/main -- index.html assets src-tauri package-lock.json scripts/copy-vendor.mjs
```

`vendor/` is not in Git, so a new version of a library shows up in `package-lock.json`.
