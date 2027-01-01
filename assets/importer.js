/* Brings a Word document, a PDF or a web page into a new document. Each reader gives { title, html, pictures, warnings };
   this turns that into Markdown, makes the pictures small enough to keep, and says what to check afterwards. */
(function (root) {
  'use strict';
  // On the website a library has its version in its address, which scripts/versions.mjs leaves in the head of the page.
  const LIBRARY = name => { const version = JSON.parse(document.querySelector('meta[name="late-files"]')?.content || '{}')[name]; return new URL(`vendor/${name}${version ? `?v=${version}` : ''}`, document.baseURI).href; }, WORD = /\.(docx|docm|dotx)$/i, PDF = /\.pdf$/i, HTML = /\.(html?|xhtml)$/i, OLD = /\.(doc|dot|rtf|odt|pages)$/i;
  let app = null; class ImportError extends Error {}
  const known = error => error instanceof ImportError || error instanceof root.DocxImport.ImportError || error instanceof root.PdfImport.ImportError;
  const parsed = html => new DOMParser().parseFromString(html, 'text/html'), nameOf = name => name.replace(/\.[a-z]+$/i, '').trim();
  /* The libraries are large, so they are only loaded when they are needed. */
  const scripts = new Map(); function script(name) { if (!scripts.has(name)) scripts.set(name, new Promise((resolve, reject) => { const tag = document.createElement('script'); tag.src = LIBRARY(name); tag.onload = resolve; tag.onerror = () => { scripts.delete(name); tag.remove(); reject(new ImportError('A part of SciePad could not be loaded. Check the connection, then try again.')); }; document.head.append(tag); })); return scripts.get(name); }
  async function pdfLibrary() {
    if (location.protocol === 'file:') throw new ImportError('PDFs cannot be imported while SciePad is opened as a file. Use sciepad.com, the Windows app, or “npm run serve”.');
    let pdfjs; try { pdfjs = await import(LIBRARY('pdfjs/pdf.js')); } catch (error) { console.error(error); throw new ImportError('The PDF reader could not be loaded. Check the connection, then try again.'); } pdfjs.GlobalWorkerOptions.workerSrc = LIBRARY('pdfjs/pdf.worker.js'); return pdfjs;
  }

  /* ---------- Reading ---------- */
  async function readBytes(buffer, kind, { onStep, signal }) {
    if (kind === 'word') { onStep('Reading the document…'); return root.DocxImport.read(buffer); }
    return root.PdfImport.read(buffer, { pdfjs:await pdfLibrary(), library:LIBRARY('pdfjs/'), signal, onPage:(page, count) => onStep(`Reading page ${page} of ${count}…`) });
  }
  function decode(buffer, type) {
    const start = new TextDecoder('latin1').decode(buffer.slice(0, 2048)), named = /charset=["']?([\w-]+)/i.exec(type || '')?.[1] || /<meta[^>]+charset=["']?([\w-]+)/i.exec(start)?.[1] || 'utf-8'; try { return new TextDecoder(named).decode(buffer); } catch (_) { return new TextDecoder().decode(buffer); }
  }
  async function readHtml(text, address) {
    await script('readability.js'); const { title, article } = root.HtmlImport.readPage(parsed(text), address, root.Readability); if (!article?.textContent.trim()) throw new ImportError('There is no text on that page. It may be drawn by a program after it opens. Copy it in your browser and paste it below instead.');
    return { title, body:article, warnings:[] };
  }
  /* A page that was copied in a browser, or anything else from the clipboard. */
  function readPasted(html, text) { const page = html ? parsed(html) : null; if (!page) { const lines = document.implementation.createHTMLDocument(); for (const part of text.split(/\n\s*\n/)) { const p = lines.createElement('p'); part.trim().split('\n').forEach((line, i) => { if (i) p.append(lines.createElement('br')); p.append(line); }); lines.body.append(p); } return { title:text.trim().split('\n')[0].slice(0, 60), body:lines.body, warnings:[] }; } root.HtmlImport.readFormulas(page); return { title:(page.querySelector('h1, h2')?.textContent || '').replace(/\s+/g, ' ').trim(), body:page.body, warnings:[] }; }

  /* ---------- Fetching ---------- */
  const SAME = { 'docs.google.com':url => { const id = /\/document\/d\/([\w-]+)/.exec(url.pathname)?.[1]; return id && [`https://docs.google.com/document/d/${id}/export?format=docx`]; }, 'arxiv.org':url => { const id = /^\/abs\/(.+?)\/?$/.exec(url.pathname)?.[1]; return id && [`https://arxiv.org/html/${id}`, `https://arxiv.org/pdf/${id}`]; }, 'github.com':url => { const file = /^\/([^/]+\/[^/]+)\/blob\/(.+\.(?:md|markdown))$/i.exec(url.pathname); return file && [`https://raw.githubusercontent.com/${file[1]}/${file[2]}`]; } };
  /* Where the whole document is, for websites that show it in a viewer or only give a summary. */
  const places = url => SAME[url.hostname.replace(/^www\./, '')]?.(url) || [url.href];
  /* Gives { buffer, type, address }. The Windows app asks the website itself; the website has to ask through its relay. */
  async function load(address, signal) {
    if (root.Desktop) { try { return await root.Desktop.fetchPage(address); } catch (error) { throw new ImportError(String(error?.message || error)); } }
    const own = location.protocol !== 'file:' && await fetch(new URL('/api/page', location.href), { method:'POST', signal, headers:{ 'content-type':'application/json' }, body:JSON.stringify({ url:address }) }).catch(error => { if (error.name === 'AbortError') throw error; return null; });
    if (own?.headers.has('x-page-type')) { try { return { buffer:await own.arrayBuffer(), type:decodeURIComponent(own.headers.get('x-page-type')), address:decodeURIComponent(own.headers.get('x-page-address')) }; } catch (error) { if (error.name === 'AbortError') throw error; throw new ImportError('The page stopped arriving, or is too large.'); } }
    const reason = own && /json/.test(own.headers.get('content-type') || '') ? (await own.json().catch(() => ({}))).error : ''; if (reason) throw new ImportError(reason);
    try { const answer = await fetch(address, { signal, credentials:'omit', referrerPolicy:'no-referrer' }); if (!answer.ok) throw new Error(answer.status); return { buffer:await answer.arrayBuffer(), type:answer.headers.get('content-type') || '', address:answer.url || address }; } catch (error) { if (error.name === 'AbortError') throw error; throw new ImportError('That page could not be read from here.'); }
  }
  async function readAddress(text, step) {
    let url; try { url = new URL(/^[a-z][a-z\d+.-]*:/i.test(text.trim()) ? text.trim() : `https://${text.trim()}`); } catch (_) { url = null; } if (!url || !/^https?:$/.test(url.protocol) || !url.hostname.includes('.')) throw new ImportError('That is not a web address.');
    step.onStep('Fetching the page…'); let found = null, problem; for (const place of places(url)) { try { found = await load(place, step.signal); break; } catch (error) { if (error.name === 'AbortError') throw error; problem ||= error; } } if (!found) throw problem;
    const { buffer, type, address } = found, start = new TextDecoder('latin1').decode(buffer.slice(0, 5)), file = nameOf(decodeURIComponent(new URL(address).pathname.split('/').pop() || '').replace(/[\\/]/g, '')) || url.hostname; let result;
    if (start === '%PDF-' || (start.startsWith('PK') && !/^image/.test(type))) { result = await readBytes(buffer, start === '%PDF-' ? 'pdf' : 'word', step); result.title = /<h1>([^]*?)<\/h1>/.test(result.html) && parsed(result.html).querySelector('h1').textContent.trim() || result.title || file; }
    else if (/html|^$/.test(type) || /^\s*<(!doctype|html)/i.test(start)) { step.onStep('Finding the article…'); result = await readHtml(decode(buffer, type), address); }
    else if (/^text\//.test(type)) return { title:file, markdown:decode(buffer, type).replace(/\r\n?/g, '\n'), warnings:[] }; else throw new ImportError('That address is not a page or a document that can be imported.');
    return { ...result, source:url.href, load:address => load(address, step.signal) };
  }

  /* ---------- Pictures ---------- */
  const asData = blob => new Promise((resolve, reject) => { const reader = new FileReader(); reader.onload = () => resolve(reader.result); reader.onerror = reject; reader.readAsDataURL(blob); });
  /* Documents live in the browser's storage, which holds about five million letters in all. Pictures take most of that, so they
     are made smaller until they fit. The size they are shown at does not change. */
  const ROOM = [{ width:1400, quality:.86, letters:2400000 }, { width:900, quality:.76, letters:1600000 }, { width:560, quality:.62, letters:900000 }], MOST = 60;
  async function opened(blob) { const url = URL.createObjectURL(blob), image = new Image(); try { image.src = url; await image.decode(); return { blob, image, width:image.naturalWidth || 300, height:image.naturalHeight || 150 }; } finally { setTimeout(() => URL.revokeObjectURL(url), 60000); } }
  async function fitted({ blob, image, width, height, shown }, { width:most, quality }) {
    const scale = Math.min(1, most / width, shown ? shown * 2.2 / width : 1); if (scale === 1 && /^image\/(png|jpeg|gif)$/.test(blob.type) && blob.size < 160000) return { data:await asData(blob), width };
    const canvas = document.createElement('canvas'), vector = blob.type === 'image/svg+xml' ? Math.min(2, most / width) : 0; canvas.width = Math.max(1, Math.round(width * (vector || scale))); canvas.height = Math.max(1, Math.round(height * (vector || scale))); const draw = canvas.getContext('2d'); draw.imageSmoothingQuality = 'high'; draw.drawImage(image, 0, 0, canvas.width, canvas.height);
    const png = canvas.toDataURL('image/png'); let data = png; if (png.length > 60000) { draw.globalCompositeOperation = 'destination-over'; draw.fillStyle = '#fff'; draw.fillRect(0, 0, canvas.width, canvas.height); const jpeg = canvas.toDataURL('image/jpeg', quality); if (jpeg.length < png.length * .7) data = jpeg; }
    return { data, width:canvas.width };
  }
  /* Opens every picture once. Those on the web are fetched too, so the document also works offline and in Word. */
  async function collect(body, { pictures = [], load:get }, { onStep, signal }) {
    const images = [...body.querySelectorAll('img')], found = new Map(), web = images.filter(image => /^https?:/i.test(image.getAttribute('src') || '')); let lost = 0, done = 0;
    const open = async (key, blob) => { try { if (blob) found.set(key, await opened(blob)); } catch (_) { found.delete(key); } };
    for (const image of images) { const key = image.getAttribute('src') || '', own = /^picture:(\d+)$/.exec(key); if (own && !found.has(key)) await open(key, pictures[own[1]]); else if (/^data:image\//i.test(key) && !found.has(key)) await open(key, await fetch(key).then(answer => answer.blob(), () => null)); }
    if (get) { const queue = [...new Set(web.map(image => image.getAttribute('src')))].slice(0, MOST), total = queue.length; await Promise.all(Array.from({ length:4 }, async () => { while (queue.length) { const key = queue.shift(); signal?.throwIfAborted(); onStep(`Fetching picture ${++done} of ${total}…`); try { const { buffer, type } = await get(key); if (/^image\//.test(type)) await open(key, new Blob([buffer], { type:type.split(';')[0].trim() })); } catch (error) { if (error.name === 'AbortError') throw error; } } })); }
    for (const image of images) {
      const key = image.getAttribute('src') || '', picture = found.get(key); if (picture) { const shown = Number(image.getAttribute('data-shown')) || (get ? Number(image.getAttribute('width')) : 0) || 0; picture.shown = Math.max(picture.shown || 0, shown) || undefined; if (!shown && get && picture.width < 4) image.remove(); continue; } // a dot that only counts visitors
      if (/^https?:/i.test(key)) continue; lost++; image.remove();
    }
    return { found, lost };
  }
  async function place(body, found, size) {
    const made = new Map(); let letters = 0; for (const image of body.querySelectorAll('img')) {
      const key = image.dataset.from || image.getAttribute('src'), picture = found.get(key); if (!picture) continue; if (!made.has(key)) made.set(key, await fitted(picture, size)); const { data, width } = made.get(key), shown = Number(image.getAttribute('data-shown')) || Number(image.getAttribute('width')) || (picture.blob.type === 'image/svg+xml' ? picture.width : 0);
      image.dataset.from = key; image.setAttribute('src', data); if (shown && Math.abs(shown - width) > width * .08) image.setAttribute('data-width', Math.min(shown, 700)); else image.removeAttribute('data-width'); letters += data.length;
    }
    return letters;
  }

  /* ---------- From what was read to a document ---------- */
  async function keep(result, step) {
    const name = (result.title || 'Imported document').replace(/\s+/g, ' ').slice(0, 110), warnings = [...result.warnings || []]; if (result.markdown !== undefined) { save(name, result.markdown); return { name, warnings }; }
    const body = result.body || parsed(result.html).body, { found, lost } = await collect(body, result, step); if (lost) warnings.push(lost === 1 ? 'A picture could not be read and was left out.' : `${lost} pictures could not be read and were left out.`); step.onStep('Writing the document…'); root.ChemistryImport.convert(body);
    const write = () => { let text = root.HtmlImport.toMarkdown(body); if (result.source) { const first = /^# (.+)$/m.exec(text.slice(0, 2000)), head = first ? '' : `# ${name.replace(/[\\*_`$<[\]]/g, '\\$&').replace(/\\([[\]])/g, '$1')}\n\n`; text = `${head}Source: <${result.source}>\n\n${text}`; } return text; };
    for (const [i, size] of ROOM.entries()) { step.signal?.throwIfAborted(); if (await place(body, found, size) > size.letters && i < ROOM.length - 1) continue; try { save(name, write()); if (i && found.size) warnings.push('Pictures were made smaller to fit in this browser’s storage.'); return { name, warnings }; } catch (error) { if (!/quota/i.test(error?.name || '')) throw error; if (!found.size) break; } }
    for (const image of body.querySelectorAll('img')) image.remove(); try { save(name, write()); } catch (_) { throw new ImportError('There is no room left in this browser for the document. Save and delete some documents under Documents, then try again.'); }
    warnings.push('There was no room for the pictures, so they were left out. Delete some documents under Documents, then import it again.'); return { name, warnings };
  }
  function save(name, text) { if (!text.trim()) throw new ImportError('There is no text in this document.'); app.create(name, text); }

  /* ---------- Windows ---------- */
  const make = (tag, props = {}, ...children) => { const element = Object.assign(document.createElement(tag), props); element.append(...children); return element; };
  function show(title, ...parts) {
    const dialog = make('dialog', { className:'ask-dialog import-dialog' }), heading = make('h2', { textContent:title, id:'importTitle' }); dialog.setAttribute('aria-labelledby', 'importTitle'); dialog.append(heading, ...parts); document.body.append(dialog); dialog.addEventListener('keydown', event => event.stopPropagation()); dialog.addEventListener('close', () => dialog.remove()); dialog.showModal(); return dialog;
  }
  const explain = error => { if (known(error)) return error.message; console.error('Import error:', error); return 'This could not be imported. The file may be damaged, or made in a way SciePad does not know.'; };
  const finished = ({ name, warnings }, from) => app.done({ name, from, warnings });
  /* Opens a file that was chosen or dropped. */
  async function open(file) {
    const stop = new AbortController(), status = make('p', { textContent:'Opening…' }), cancel = make('button', { type:'button', textContent:'Cancel' }); status.setAttribute('role', 'status'); const dialog = show(`Importing ${file.name}`, status, make('div', { className:'ask-buttons' }, cancel)), step = { onStep:text => { status.textContent = text; }, signal:stop.signal };
    cancel.addEventListener('click', () => dialog.close()); dialog.addEventListener('close', () => stop.abort());
    try {
      if (OLD.test(file.name)) throw new ImportError('SciePad reads .docx files. Open this one in Word, or the program it was made in, and save it as “Word Document (.docx)”.');
      const buffer = await file.arrayBuffer(), result = HTML.test(file.name) ? await readHtml(decode(buffer), '') : await readBytes(buffer, PDF.test(file.name) ? 'pdf' : 'word', step); stop.signal.throwIfAborted(); result.title = nameOf(file.name); const made = await keep(result, step); dialog.close(); finished(made, file.name); return true;
    } catch (error) {
      if (stop.signal.aborted) { app.status('Import cancelled'); return false; } status.textContent = explain(error); status.className = 'import-error'; dialog.querySelector('h2').textContent = `Could not import ${file.name}`; cancel.textContent = 'Close'; return false;
    }
  }
  /* Asks for an address, or for the page itself when a website will not give it. */
  function openAddress() {
    const field = make('input', { type:'text', inputMode:'url', placeholder:'https://', spellcheck:false, autocomplete:'off' }), status = make('p', { className:'import-status' }), go = make('button', { type:'submit', className:'primary', textContent:'Import' }), cancel = make('button', { type:'button', textContent:'Cancel' }), paste = make('div', { className:'import-paste', contentEditable:'true', tabIndex:0 }); let stop = null;
    field.setAttribute('aria-label', 'Web address'); status.setAttribute('role', 'status'); paste.setAttribute('role', 'textbox'); paste.setAttribute('aria-label', 'Paste a copied page here'); paste.dataset.hint = 'Click here and paste';
    const form = make('form', {}, make('p', { textContent:'Works for articles, documentation, Wikipedia, arXiv, shared Google Docs, and links to PDF or Word files.' }), field, status, make('div', { className:'ask-buttons' }, cancel, go)), note = make('p', { textContent:'Or copy the page in your browser (Ctrl+A, then Ctrl+C) and paste it below. This also works for pages you have to sign in to.' }), dialog = show('Import a web page', form, make('hr'), note, paste);
    if (!root.Desktop) form.firstChild.append(' The SciePad website fetches the page for you and keeps no record of it.'); field.focus(); cancel.addEventListener('click', () => dialog.close()); dialog.addEventListener('close', () => stop?.abort());
    const run = async work => {
      stop = new AbortController(); const { signal } = stop; go.disabled = field.disabled = true; paste.contentEditable = 'false'; status.classList.remove('import-error');
      try { const made = await work({ onStep:text => { status.textContent = text; }, signal }); signal.throwIfAborted(); dialog.close(); finished(made, made.from); } catch (error) { if (signal.aborted) return; status.textContent = explain(error); status.classList.add('import-error'); } finally { go.disabled = field.disabled = false; paste.contentEditable = 'true'; }
    };
    form.addEventListener('submit', event => { event.preventDefault(); if (field.value.trim() && !go.disabled) run(async step => { const result = await readAddress(field.value, step); return { ...await keep(result, step), from:new URL(result.source || (/^https?:/i.test(field.value.trim()) ? field.value.trim() : `https://${field.value.trim()}`)).hostname }; }); });
    paste.addEventListener('beforeinput', event => { if (event.inputType !== 'insertFromPaste') event.preventDefault(); });
    paste.addEventListener('paste', event => { event.preventDefault(); const html = event.clipboardData.getData('text/html'), text = event.clipboardData.getData('text/plain'); if (html || text.trim()) run(async step => ({ ...await keep({ ...readPasted(html, text), load:address => load(address, step.signal) }, step), from:'what you pasted' })); });
  }
  root.Importer = Object.freeze({
    /* create(name, text) keeps a new document and may fail when storage is full; done({ name, from, warnings }) comes after it. */
    configure:options => { app = options; },
    canOpen:file => [WORD, PDF, HTML, OLD].some(kind => kind.test(file.name)) || file.type === 'application/pdf', ACCEPT:'.docx,.docm,.dotx,.pdf,.html,.htm,.doc,.odt,.rtf', open, openAddress
  });
})(globalThis);
