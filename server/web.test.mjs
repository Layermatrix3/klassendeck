import test from 'node:test';
import assert from 'node:assert/strict';
import { createWebHandler } from './web.mjs';
const request = createWebHandler((_req,res) => { res.writeHead(204);res.end(); }, 'http://localhost:3000');
async function get(url, method='GET',host='localhost:3000') {
  const result={headers:{}};
  const res={setHeader(k,v){result.headers[k]=v;},writeHead(status,headers){result.status=status;Object.assign(result.headers,headers);},end(data){result.data=data;}};
  await request({url,method,headers:{host}},res);return result;
}
test('Both game pages and their local dependencies are served with correct MIME types',async()=>{
  for (const [url, type] of [
    ['/woerterflotte/','text/html'], ['/woerterflotte/css/design.css','text/css'],
    ['/woerterflotte/js/app.js?v=13','text/javascript'], ['/woerterflotte/data/fremdwoerter.json','application/json'],
    ['/woerterflotte/js/vendor/peerjs.min.js','text/javascript'], ['/woerterflotte/sw.js','text/javascript'],
    ['/kommasprung/','text/html'], ['/kommasprung/style.css','text/css'],
    ['/kommasprung/design.css','text/css'], ['/kommasprung/game.js','text/javascript'],
    ['/shared/styles/learning.css','text/css']
  ]) {
    const res=await get(url);assert.equal(res.status,200,url);assert.match(res.headers['Content-Type'],new RegExp(type));assert.ok(res.data.length);
    if(url.endsWith('/')) assert.match(String(res.data),/learning\.css/);
  }
  assert.equal((await get('/woerterflotte?lobby=ABC123')).headers.Location,'/woerterflotte/?lobby=ABC123');
  assert.equal((await get('/kommasprung')).headers.Location,'/kommasprung/');
});
test('Static routes never expose private files or change authentication security',async()=>{
  for(const url of ['/server/data/klassendeck.sqlite','/woerterflotte/../server/data/klassendeck.sqlite','/woerterflotte/test/game.test.js','/kommasprung/../../package.json'])assert.equal((await get(url)).status,404);
  assert.equal((await get('/kommasprung/','POST')).status,404);
  assert.equal((await get('/woerterflotte/','GET','other.test')).status,400);
  const authPage=await get('/');
  assert.equal(authPage.status,200);
  assert.doesNotMatch(authPage.headers['Content-Security-Policy'],/unsafe-inline|peerjs/);
  assert.equal((await get('/api/auth/me')).status,204);
  const gamePage=await get('/kommasprung/');
  assert.match(gamePage.headers['Content-Security-Policy'],/script-src 'self';/);
});

test('Hub, shared module registry, PWA manifest and public icons are served without relaxing CSP', async () => {
  const page = await get('/');
  assert.match(String(page.data), /manifest\.webmanifest/);
  assert.match(String(page.data), /hub\.css/);
  for (const [url, type] of [
    ['/hub.js','text/javascript'], ['/hub.css','text/css'],
    ['/shared/styles/tokens.css','text/css'], ['/shared/ui/theme.js','text/javascript'],
    ['/shared/ui/modules.js','text/javascript'], ['/shared/ui/components.js','text/javascript'],
    ['/sw.js','text/javascript'], ['/manifest.webmanifest','application/manifest\\+json']
  ]) {
    const response = await get(url);
    assert.equal(response.status,200,url);
    assert.match(response.headers['Content-Type'],new RegExp(type));
    assert.equal(response.headers['Cache-Control'],'no-store');
    assert.doesNotMatch(response.headers['Content-Security-Policy'], /unsafe-inline|peerjs/);
  }
  const manifest = JSON.parse((await get('/manifest.webmanifest')).data);
  assert.equal(manifest.display,'standalone'); assert.equal(manifest.start_url,'/'); assert.equal(manifest.scope,'/');
  for (const item of manifest.icons) {
    const response = await get(item.src);
    assert.equal(response.status,200);
    assert.equal(response.headers['Content-Type'],item.type);
    if(item.type==='image/png') {
      const [width,height] = item.sizes.split('x').map(Number);
      assert.equal(response.data.readUInt32BE(16),width);
      assert.equal(response.data.readUInt32BE(20),height);
    }
  }
  const touch=await get('/shared/assets/apple-touch-icon.png');
  assert.equal(touch.status,200);assert.equal(touch.data.readUInt32BE(16),180);
  const { modules } = await import('../shared/ui/modules.js');
  assert.equal(new Set(modules.map(m=>m.id)).size,modules.length);
  assert.deepEqual(modules.filter(m=>m.href).map(m=>m.href), ['/woerterflotte/','/kommasprung/']);
  for (const module of modules) {
    assert.equal((await get(module.icon)).status,200);
    if(module.href) assert.match(String((await get(module.href)).data),/href="\/"[^>]*>‹ KlassenDeck/);
    else assert.equal((await get('/'+module.id+'/')).status,404);
  }
});

test('Root service worker never caches private responses or intercepts API and writes', async () => {
  const { runInNewContext } = await import('node:vm');
  const handlers = {};
  const fetched = [];
  runInNewContext(String((await get('/sw.js')).data), {
    URL, self:{location:{origin:'http://localhost:3000'},addEventListener:(name,handler)=>handlers[name]=handler},
    fetch:(request,options)=>{fetched.push({request,options});return Promise.resolve('network');}
    // No Cache Storage is supplied: attempting to access it fails this test.
  });
  async function simulate(path,mode='navigate',method='GET') {
    let response;
    handlers.fetch({request:{url:'http://localhost:3000'+path,mode,method},respondWith:promise=>response=promise});
    return await response;
  }
  assert.equal(await simulate('/'),'network');
  assert.equal(await simulate('/einladung'),'network');
  assert.equal(await simulate('/einladungen'),'network');
  assert.equal(await simulate('/api/auth/me','cors'),undefined);
  assert.equal(await simulate('/api/auth/logout','cors','POST'),undefined);
  assert.equal(await simulate('/woerterflotte/'),undefined);
  assert.equal(fetched.length,3);
  assert.ok(fetched.every(item=>item.options.cache==='no-store'));
});
