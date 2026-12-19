const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const publicDir = path.resolve(__dirname, '../public');
const handlers = {};
const stores = new Map();
let online = true, missing = '';
const key = req => new URL(typeof req === 'string' ? req : req.url, 'https://test.local').pathname;
const fetchFile = async req => {
  if (!online || key(req) === missing) throw new Error('network unavailable');
  const file = path.join(publicDir, key(req));
  if (key(req) === '/') return new Response('shell');
  return new Response(fs.readFileSync(file));
};
const caches = {
  async open(name) {
    if (!stores.has(name)) stores.set(name, new Map());
    const store = stores.get(name);
    return {
      async addAll(urls) { const responses = await Promise.all(urls.map(fetchFile)); urls.forEach((u, i) => store.set(key(u), responses[i])); },
      async add(url) { store.set(key(url), await fetchFile(url)); },
      async match(url) { return store.get(key(url))?.clone(); },
      async put(url, res) { store.set(key(url), res); },
    };
  },
  async keys() { return [...stores.keys()]; },
  async delete(name) { return stores.delete(name); },
};
const self = { location: { origin: 'https://test.local' }, clients: { async claim() {} }, async skipWaiting() {}, addEventListener(name, fn) { handlers[name] = fn; } };
class MockRequest { constructor(url) { this.url = new URL(url, 'https://test.local').href; this.method = 'GET'; } }
vm.runInNewContext(fs.readFileSync(path.join(publicDir, 'sw-so-cuu.js'), 'utf8'), { self, caches, fetch: fetchFile, URL, Request: MockRequest, Response });
async function install() { let pending; handlers.install({ waitUntil(p) { pending = p; } }); await pending; }
async function request(url, mode = 'same-origin') {
  let response;
  handlers.fetch({ request: { url: new URL(url, 'https://test.local').href, method: 'GET', mode }, respondWith(p) { response = p; } });
  assert.ok(response, `SW did not handle ${url}`);
  return await response;
}
(async () => {
  missing = '/so-cuu/vi/bong.json';
  await assert.rejects(install(), /network unavailable/);
  missing = '';
  await install();
  stores.set('other-app-cache', new Map());
  let activation; handlers.activate({ waitUntil(p) { activation = p; } }); await activation;
  assert.ok(stores.has('other-app-cache'));
  online = false;
  const html = await (await request('/an-toan-offline', 'navigate')).text();
  assert.match(html, /so-cuu-offline\.js/);
  assert.match(html, /An toàn khi mất mạng/);
  const js = await (await request('/so-cuu-offline.js')).text();
  assert.match(js, /Không làm/);
  const index = JSON.parse(fs.readFileSync(path.join(publicDir, 'so-cuu/index.json'), 'utf8'));
  for (const lang of index.langs) {
    assert.equal((await (await request(`/so-cuu/${lang}/index.json`)).json()).length, 21);
    for (const ma of index.ma) {
      const data = await (await request(`/so-cuu/${lang}/${ma}.json`)).json();
      assert.equal(data.ma, ma);
      assert.ok(data.cac_buoc.length && data.khi_nao_goi_115 && data.nguon.length && data.goi_115);
    }
  }
  console.log('PASS: failed install on missing card; offline HTML, JS, 5 indexes and 105 cards; unrelated cache preserved');
})().catch(err => { console.error(err); process.exitCode = 1; });
