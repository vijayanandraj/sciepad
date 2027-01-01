import assert from 'node:assert/strict';
import { test } from 'node:test';
import { isPublic, relay } from '../functions/api/page.js';

const HERE = 'https://sciepad.com', ask = (url, { origin = HERE, method = 'POST', visitor = Math.random().toString() } = {}) => new Request(`${HERE}/api/page`, { method, headers:{ origin, 'cf-connecting-ip':visitor }, ...(method === 'POST' ? { body:JSON.stringify({ url }) } : {}) });
const page = (body, type = 'text/html; charset=utf-8', more = {}) => new Response(body, { headers:{ 'content-type':type, ...more } }), reason = async answer => [answer.status, (await answer.json()).error];

test('only public web addresses are fetched', () => {
  for (const good of ['https://example.org/a?b=c', 'http://en.wikipedia.org/wiki/X', 'https://xn--bcher-kva.de/', 'https://a.co:443/']) assert.ok(isPublic(good), good);
  for (const bad of ['http://localhost/', 'http://127.0.0.1/', 'http://2130706433/', 'http://0x7f.1/', 'http://[::1]/', 'http://10.0.0.5/', 'http://169.254.169.254/latest/meta-data/', 'http://router/', 'http://nas.local/', 'http://db.internal/', 'https://a.com:8080/', 'https://user:pass@a.com/', 'file:///etc/passwd', 'ftp://a.com/', 'javascript:alert(1)', 'http://localhost./', '', 'nothing']) assert.ok(!isPublic(bad), bad);
});

test('a page comes back as plain bytes that no browser would run', async () => {
  const sent = [], answer = await relay(ask('https://site.org/a'), { fetch:async (url, options) => { sent.push([url, options]); return page('<script>1</script>', undefined, { 'set-cookie':'a=b' }); } });
  assert.equal(await answer.text(), '<script>1</script>'); assert.equal(answer.headers.get('content-type'), 'application/octet-stream'); assert.equal(answer.headers.get('x-content-type-options'), 'nosniff'); assert.match(answer.headers.get('content-security-policy'), /sandbox/); assert.equal(answer.headers.get('set-cookie'), null);
  assert.equal(decodeURIComponent(answer.headers.get('x-page-type')), 'text/html; charset=utf-8'); assert.equal(decodeURIComponent(answer.headers.get('x-page-address')), 'https://site.org/a'); assert.deepEqual(Object.keys(sent[0][1].headers), ['user-agent', 'accept']);
});

test('other websites and other ways of asking are refused', async () => {
  const never = { fetch:() => assert.fail('nothing should be fetched') };
  assert.equal((await relay(ask('https://a.org/', { origin:'https://evil.com' }), never)).status, 403); assert.equal((await relay(ask('https://a.org/', { method:'GET' }), never)).status, 405); assert.equal((await relay(ask('http://127.0.0.1/'), never)).status, 400); assert.equal((await relay(ask(`${HERE}/app/`), never)).status, 400); assert.equal((await relay(ask(5), never)).status, 400);
});

test('redirects are followed only to public addresses, and not for ever', async () => {
  const to = (location, status = 302) => new Response(null, { status, headers:{ location } });
  assert.equal(decodeURIComponent((await relay(ask('https://a.org/x/'), { fetch:async url => url.endsWith('/x/') ? to('../y') : page('ok') })).headers.get('x-page-address')), 'https://a.org/y');
  assert.equal((await relay(ask('https://a.org/'), { fetch:async url => url === 'https://a.org/' ? to('http://169.254.169.254/') : assert.fail('followed inside') })).status, 400); assert.equal((await relay(ask('https://a.org/'), { fetch:async () => to('https://a.org/') })).status, 502);
});

test('what goes wrong is said in words', async () => {
  assert.deepEqual(await reason(await relay(ask('https://a.org/'), { fetch:async () => new Response('', { status:404 }) })), [502, 'There is no page at that address.']); assert.match((await reason(await relay(ask('https://a.org/'), { fetch:async () => new Response('', { status:403 }) })))[1], /does not let/);
  assert.equal((await relay(ask('https://a.org/'), { fetch:async () => page('', 'video/mp4') })).status, 415); assert.equal((await relay(ask('https://a.org/'), { fetch:async () => page('x', undefined, { 'content-length':'99999999' }) })).status, 413); assert.match((await reason(await relay(ask('https://a.org/'), { fetch:async () => { throw new TypeError('no'); } })))[1], /could not be reached/);
  const long = await relay(ask('https://a.org/'), { fetch:async () => page('x'.repeat(100)), limits:{ bytes:50, redirects:5, wait:1000, perMinute:9 } }); await assert.rejects(long.text());
});

test('one visitor cannot ask without end', async () => {
  let last; for (let i = 0; i < 121; i++) last = await relay(ask('https://a.org/', { visitor:'same' }), { fetch:async () => page('ok') }); assert.equal(last.status, 429); assert.equal((await relay(ask('https://a.org/', { visitor:'other' }), { fetch:async () => page('ok') })).status, 200);
});
