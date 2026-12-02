import http from 'node:http';
import {readFile} from 'node:fs/promises';
import {networkInterfaces} from 'node:os';
import {extname} from 'node:path';
import {fileURLToPath} from 'node:url';
import {createRoomService} from './docs/core/rooms.js';

const root = new URL('./docs/',import.meta.url);
const service = createRoomService();
const port = Number(process.env.PORT || 4173);
const lan = Object.entries(networkInterfaces()).sort(([a],[b]) => Number(b === 'en0') - Number(a === 'en0'))
  .flatMap(([,items]) => items).filter(item => item.family === 'IPv4' && !item.internal).map(item => item.address);
const mime = {'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.json':'application/json','.svg':'image/svg+xml'};
const fail = (status,message) => { throw Object.assign(new Error(message), {status}); };
async function bodyOf(req, limit=200_000) {
  let text = '';
  for await (const chunk of req) {
    text += chunk;
    if (text.length > limit) fail(413,'Die übertragenen Inhalte sind zu groß. Verkleinere das Bild oder die Zeichnung.');
  }
  let value;
  try { value = JSON.parse(text || '{}'); } catch { fail(400,'Ungültige Anfrage.'); }
  if (!value || typeof value !== 'object' || Array.isArray(value)) fail(400,'Ungültige Anfrage.');
  return value;
}

async function api(req,url) {
  const [, , head, rawCode] = url.pathname.split('/');
  if (head === 'network' && req.method === 'GET') return {lan:process.env.PUBLIC_ORIGIN || (lan[0] ? 'http://' + lan[0] + ':' + req.socket.localPort : '')};
  if (head !== 'rooms') fail(404,'Unbekannte Adresse.');
  if (!rawCode && req.method === 'POST') return service.create(await bodyOf(req));
  const body = req.method === 'POST' ? await bodyOf(req,2_500_000) : undefined;
  const credential = req.headers.authorization?.replace(/^Bearer /,'');
  return service.dispatch(rawCode,req.method,credential,body,url.searchParams.get('board'));
}

const server = http.createServer(async (req,res)=>{
  const url = new URL(req.url,'http://klassendeck.local');
  try {
    if (url.pathname.startsWith('/api/')) {
      const result = await api(req,url);
      res.writeHead(200,{'Content-Type':mime['.json'],'Cache-Control':'no-store'});
      res.end(JSON.stringify(result));
      return;
    }
    const pathname = url.pathname === '/' ? 'index.html' : decodeURIComponent(url.pathname.slice(1));
    const file = new URL(pathname,root);
    if (file.protocol !== 'file:' || !fileURLToPath(file).startsWith(fileURLToPath(root))) fail(404,'Datei nicht gefunden.');
    const data = await readFile(file).catch(()=>fail(404,'Datei nicht gefunden.'));
    res.writeHead(200,{'Content-Type':mime[extname(pathname)] || 'application/octet-stream','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer'});
    res.end(pathname === 'index.html' ? data.toString().replace('data-rooms="browser"','data-rooms="server"') : data);
  } catch (error) {
    if (!error.status) console.error(error);
    res.writeHead(error.status || 500,{'Content-Type':mime['.json'],'Cache-Control':'no-store'});
    res.end(JSON.stringify({error:error.status ? error.message : 'Der Spielserver konnte die Anfrage nicht verarbeiten.'}));
  }
});
setInterval(service.sweep,1000).unref();
server.listen(port,'0.0.0.0',()=>{
  const address = server.address().port;
  console.log('KlassenDeck: http://localhost:'+address);
  for (const host of lan) console.log('Im WLAN: http://'+host+':'+address);
});
