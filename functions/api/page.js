/* Fetches a public web page for someone who imports it into SciePad, because a browser does not let one website read another.
   Cloudflare Pages runs this at /api/page. It keeps nothing: no address, no page, and no record of who asked.
   It only answers the editor on the same website, passes on no cookies, and never returns anything a browser would run. */
const LIMITS = { bytes:25 * 1024 * 1024, redirects:5, wait:20000, perMinute:120 };
const READABLE = /^(text\/(html|plain|markdown|x-markdown)|application\/(xhtml\+xml|pdf|octet-stream|vnd\.openxmlformats-officedocument\.wordprocessingml\.document)|image\/(png|jpeg|gif|webp|svg\+xml|bmp|avif))$/;
const failed = (status, error) => new Response(JSON.stringify({ error }), { status, headers:{ 'content-type':'application/json', 'cache-control':'no-store' } });

/* A public website, by name. Numbers and names that only mean something inside a network are refused. */
export function isPublic(address) {
  let url; try { url = new URL(address); } catch (_) { return false; }
  const host = url.hostname.replace(/\.$/, '').toLowerCase();
  return /^https?:$/.test(url.protocol) && !url.username && !url.password && ['', '80', '443'].includes(url.port) && /^[a-z0-9-]+(\.[a-z0-9-]+)+$/.test(host) && !/^[\d.]+$/.test(host) && !/(^|\.)(localhost|local|localdomain|internal|intranet|lan|home|corp|private|test|example|invalid|onion|arpa)$/.test(host);
}

/* How often one visitor has asked in the last minute. This lives in memory only, so it is a brake and not a wall. */
const visits = new Map();
function tooMany(visitor, now) {
  if (visits.size > 5000) visits.clear(); const seen = visits.get(visitor); if (!seen || now - seen.since > 60000) { visits.set(visitor, { since:now, count:1 }); return false; }
  return ++seen.count > LIMITS.perMinute;
}

export async function relay(request, { fetch:load = fetch, limits = LIMITS } = {}) {
  if (request.method !== 'POST') return failed(405, 'Ask with POST.');
  if (request.headers.get('origin') !== new URL(request.url).origin) return failed(403, 'Only the SciePad editor can use this.');
  if (tooMany(request.headers.get('cf-connecting-ip') || 'local', Date.now())) return failed(429, 'That was a lot of pages in a short time. Wait a minute, then try again.');
  let address; try { ({ url:address } = await request.json()); } catch (_) { return failed(400, 'No address was given.'); }
  const signal = AbortSignal.timeout(limits.wait); let answer;
  try {
    for (let hop = 0; ; hop++) {
      if (typeof address !== 'string' || address.length > 4000 || !isPublic(address)) return failed(400, 'Only public web addresses can be imported.');
      if (new URL(address).hostname === new URL(request.url).hostname) return failed(400, 'That address is SciePad itself.');
      answer = await load(address, { redirect:'manual', signal, headers:{ 'user-agent':'SciePad page import (+https://sciepad.com)', accept:'text/html,application/xhtml+xml,application/pdf;q=0.9,text/markdown;q=0.9,*/*;q=0.5' } });
      const next = answer.status >= 300 && answer.status < 400 && answer.headers.get('location'); if (!next) break; await answer.body?.cancel();
      if (hop >= limits.redirects) return failed(502, 'That address keeps sending visitors somewhere else.'); address = new URL(next, address).href;
    }
  } catch (error) { return failed(502, error?.name === 'TimeoutError' ? 'That website took too long to answer.' : 'That website could not be reached.'); }
  if (!answer.ok) { await answer.body?.cancel(); return failed(502, answer.status === 404 ? 'There is no page at that address.' : [401, 402, 403, 429, 451].includes(answer.status) ? 'That website does not let SciePad read the page.' : `That website answered with an error (${answer.status}).`); }
  const type = (answer.headers.get('content-type') || 'application/octet-stream').split(';')[0].trim().toLowerCase();
  if (!READABLE.test(type)) { await answer.body?.cancel(); return failed(415, 'That address is not a page or a document that can be imported.'); }
  const big = () => 'That page is too large to import.'; if (Number(answer.headers.get('content-length')) > limits.bytes) { await answer.body?.cancel(); return failed(413, big()); }
  let size = 0; const counted = new TransformStream({ transform(part, out) { size += part.byteLength; if (size > limits.bytes) out.error(new Error(big())); else out.enqueue(part); } });
  // Sent as plain bytes with the real type beside them, so the page can never run as if it were part of this website.
  return new Response(answer.body?.pipeThrough(counted) ?? null, { headers:{ 'content-type':'application/octet-stream', 'content-disposition':'attachment', 'x-content-type-options':'nosniff', 'content-security-policy':"default-src 'none'; sandbox", 'cache-control':'no-store', 'x-page-type':encodeURIComponent(answer.headers.get('content-type') || type), 'x-page-address':encodeURIComponent(address) } });
}
export const onRequest = ({ request }) => relay(request);
