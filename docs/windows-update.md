# Windows app: what to bring over from the web

The website and the Windows app share one editor: `index.html`, `assets/`, and `vendor/`. A change is live on sciepad.com as soon as it is merged. The Windows app keeps the copy it was built with until a new version is released.

| | Version | Built from |
| --- | --- | --- |
| Website | Always the latest | `main` |
| Microsoft Store | 3.2.0 | `43591f6`, 29 December 2026. 3.4.0 takes the place of 3.3.0, which was built but not uploaded |
| Installer on GitHub | 3.1.0 | `v3.1.0`, 24 December 2026 |

## In 3.4.0

Built on 1 January 2027. It has everything in 3.3.0 as well, so Store users go from 3.2.0 straight to this version.

| # | Change | What Windows users get | Result in the app |
| --- | --- | --- | --- |
| 1 | **Six more diagrams by drag and drop** | Swimlanes, mind maps, user journeys, block diagrams, architecture diagrams, and agent flows, under Diagrams in the Insert panel and in the Diagram menu. Each has its own shapes, and its own way of dragging | All six were added and drawn. A journey's face was dragged to a new score, and a tool was dropped on a line of an agent flow. The rest of the dragging was tried in a browser |
| 2 | **Swimlanes and mind maps use their own layouts** | SciePad's settings made Mermaid draw them as plain flowcharts. Mind maps typed by hand spread out around their main idea again | Works, in dark mode |
| 3 | **User journeys in Word files and PNGs** | A document with one could not be made into pictures, because Mermaid wrote its text as HTML. The empty strip below and beside a journey is gone too | Works. Saved as Word, PDF, and PNG through the Windows dialogs |
| 4 | **Smaller repairs in all diagrams** | A quotation mark at the end of a line no longer shows as a code. A box dropped on a line inside a group stays in that group. A change that Mermaid can read but not draw is undone | Tried in a browser only |
| 5 | **Diagrams in Word files have their real size** | They were at most 8 by 4 cm, whatever their size, and blurred when enlarged. Now they are as large as on the page, up to the width of the text, and three times as sharp | Works. The Word file saved from the app has all six at full size |

What Mermaid does not allow, and the editors avoid: a lane or an agent flow without boxes, a block group without blocks, and a journey section without steps. Each goes when its last part leaves. Mermaid draws the title of a block group behind its blocks, so there is no field for it. A title typed in the code is kept.

Agent flows and swimlanes are new in Mermaid, and `swimlane-beta` still has "beta" in its name. Other programs, GitHub among them, may not draw them yet.

## In 3.3.0

Built and tried on 1 January 2027, and not uploaded. 3.4.0 takes its place.

| # | Change | What Windows users get | Result in the app |
| --- | --- | --- | --- |
| 1 | **Import Word, PDF, and web pages** ([pull request 10](https://github.com/vijayanandraj/sciepad/pull/10)) | Two entries under File, two under Documents, and dropping a .docx or .pdf on the page. Formulas and reactions come in editable, and exam papers as numbered questions with marks. Web pages are fetched by a command in `src-tauri/src/lib.rs`, without the relay the website uses | Works. A Word file exported by the app came back with its formulas and table. A Wikipedia page came in with its formulas and pictures. A PDF made by the app came back too, but a displayed integral was not rebuilt correctly. The app asks people to compare formulas from PDFs |
| 2 | **Redraw a picture** (pull request 10) | Clicking a picture offers to draw it again as a molecule, reaction, or formula, with the picture kept in view | The molecule tools open beside the picture. Drawing was tried in the earlier trial |
| 3 | **Security updates for two libraries** ([pull request 11](https://github.com/vijayanandraj/sciepad/pull/11)): DOMPurify 3.3.1 to 3.5.3, Mermaid 11.12.0 to 12.4.1 | Safer opening of documents written by others. The diagram types in the menu look as before. A line from a box to itself is smaller, and no longer stops other lines in class, state, and entity relationship diagrams from being selected. Typed by hand: C4, mind map, and block diagrams are drawn a little differently | A flowchart was drawn, saved, and printed. Every type was tried in the earlier trial |
| 4 | **The first Save window opens in Documents** | It could open in `C:\Windows\System32`, where Windows starts Store apps. After that, Windows opens the folder that was used last | Works, started from Windows as the Start menu does |
| 5 | **Exports wait for diagrams** | A PDF, Word file, or copied page made while a diagram was open for editing could hold its code instead of the picture. The website gets this fix when it is merged | Works. A PDF and a Word file made with the flowchart open for editing both have the picture |

Saving was tried through the Windows dialogs: Word, Markdown, a diagram as PNG and SVG, and "Save as PDF". All of the files were read back and are complete. The Word file was not opened in Word itself. An earlier trial the same day covered dropping files on the page, drawing by hand, and every type of diagram.

The Store package is 7.4 MB.

Noticed while testing, and not changed: in dark mode, diagrams are printed in their dark colours on white paper. The website does the same.

## In 3.2.0

Built and tried on 29 December 2026, and in the Store since then.

| # | Change | What Windows users get | Result in the app |
| --- | --- | --- | --- |
| 1 | **Copy for LaTeX** ([pull request 8](https://github.com/vijayanandraj/sciepad/pull/8)) | A button in the structure editor that copies the whole `\chemfig{…}` command | Works from the side panel and from the full window |
| 2 | **PDFs named after the document** ([pull request 7](https://github.com/vijayanandraj/sciepad/pull/7)) | "Save as PDF" suggests the document's name instead of "SciePad", and so does the line at the top of printed pages | Works |
| 3 | **Longer page title** (pull request 7) | Nothing they should notice. It is for search engines | The window title still reads "Document name — SciePad", also after printing |
| 4 | **The window fits the screen** | The app could open taller than the space above the taskbar, which hid the end of the tools panel, and the new button with it. It now shrinks to fit, also when it reopens at an older, larger size | Opened at 2560 × 1504 where it had been 2590 × 1630 |

Saving a Markdown file and exporting to Word were tried as well.

## Waiting for the next version

Nothing yet.

## Website only: nothing to do

- Versions in the addresses of scripts and styles ([pull request 12](https://github.com/vijayanandraj/sciepad/pull/12)). Only `npm run build:site` adds them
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

**Not tested for 3.4.0:** updating over an installed 3.2.0, which only the Store can do. It should keep documents, but save a file of anything that matters first.

### What's new, for the Store

> - Six more diagrams to make by dragging: swimlanes, mind maps, user journeys, block diagrams, architecture diagrams, and agent flows.
> - Import Word documents, PDFs, and web pages, from the File menu or by dropping a file on the page. Formulas and chemical equations can be edited, and exam papers become numbered questions with marks.
> - Redraw a picture: click a picture of a molecule, reaction, or formula to draw it again as one you can change.
> - Safer opening of documents written by others, with updated diagram and security libraries.
> - Diagrams always come out as pictures in PDF and Word files, also while you are editing one. In Word they are now full size and sharp.
> - The first Save window opens in Documents.
>
> SciePad asks a website for a page only when you import it. Word and PDF files are read on your device.

### Store listing

These texts changed for 3.3.0 and 3.4.0. Copy them from [microsoft-store.md](microsoft-store.md):

- **Description**: a new IMPORT paragraph, one more sentence under MOLECULES (it was planned for 3.2.0, so it may be there already), the longer list under DIAGRAMS, and the paragraph that starts "Your work stays on your device", which now says when the app uses the internet
- **Product features**: a new line about importing, and eleven kinds of diagram
- **Notes for certification** and **why the app needs `runFullTrust`**: both now mention importing
- **Age ratings**: nothing in the answers should change, but the app can now fetch a web page. See the note there if Partner Center asks again

The privacy page already describes importing, so its address and text stay as they are.

## Keeping this up to date

When a change to `index.html`, `assets/`, `vendor/`, or `src-tauri/` is merged, add a row to the "Waiting" table. To see everything the Store version lacks, run this with the commit from the table at the top:

```powershell
git diff --stat 43591f6 origin/main -- index.html assets src-tauri package-lock.json scripts/copy-vendor.mjs
```

`vendor/` is not in Git, so a new version of a library shows up in `package-lock.json`.
