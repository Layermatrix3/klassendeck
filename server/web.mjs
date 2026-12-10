import { readFile } from 'node:fs/promises';

const root = new URL('../', import.meta.url);
const assets = new Map([
  ['/', ['apps/lehrer-anmeldung/index.html', 'text/html; charset=utf-8']],
  ['/einladung', ['apps/lehrer-anmeldung/index.html', 'text/html; charset=utf-8']],
  ['/einladungen', ['apps/lehrer-anmeldung/index.html', 'text/html; charset=utf-8']],
  ['/styles.css', ['apps/lehrer-anmeldung/styles.css', 'text/css; charset=utf-8']],
  ['/app.js', ['apps/lehrer-anmeldung/app.js', 'text/javascript; charset=utf-8']],
  ['/shared/styles/learning.css', ['shared/styles/learning.css', 'text/css; charset=utf-8']],
  ['/hub.js', ['apps/hub/hub.js', 'text/javascript; charset=utf-8']],
  ['/hub.css', ['apps/hub/hub.css', 'text/css; charset=utf-8']],
  ['/manifest.webmanifest', ['apps/hub/manifest.webmanifest', 'application/manifest+json; charset=utf-8']],
  ['/sw.js', ['apps/hub/sw.js', 'text/javascript; charset=utf-8']],
  ['/shared/styles/tokens.css', ['shared/styles/tokens.css', 'text/css; charset=utf-8']],
  ...['modules','components','theme'].map(name => ['/shared/ui/' + name + '.js', ['shared/ui/' + name + '.js', 'text/javascript; charset=utf-8']]),
  ...['klassendeck','woerterflotte','kommasprung','stilflotte','matheflotte'].map(name => ['/shared/assets/' + name + '.svg', ['shared/assets/' + name + '.svg', 'image/svg+xml']]),
  ...['icon-192','icon-512','apple-touch-icon'].map(name => ['/shared/assets/' + name + '.png', ['shared/assets/' + name + '.png', 'image/png']]),
]);
const mime = { html: 'text/html; charset=utf-8', js: 'text/javascript; charset=utf-8', css: 'text/css; charset=utf-8', json: 'application/json; charset=utf-8', svg: 'image/svg+xml', png: 'image/png' };
// Serve only explicitly enumerated public game files; never source outside the app or database files.
for (const [module, files] of Object.entries({
  woerterflotte: [
    'index.html', 'manifest.json', 'sw.js', 'css/style.css', 'css/design.css',
    'assets/radar.svg', 'assets/ship.svg', 'assets/touch.png', 'data/fremdwoerter.json',
    ...['app','ui','board','game','questions','subjects','peer-online','battle-view','pages','sounds','tutorial'].map(name => 'js/' + name + '.js'),
    'js/vendor/peerjs.min.js', 'js/vendor/qrcode.js'
  ],
  kommasprung: ['index.html', 'style.css', 'design.css', 'game.js']
})) {
  for (const file of files) assets.set('/' + module + '/' + file, ['apps/' + module + '/' + file, mime[file.split('.').pop()]]);
  assets.set('/' + module + '/', assets.get('/' + module + '/index.html'));
}
export function createWebHandler(auth, origin) {
return async (req, res) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Referrer-Policy', 'no-referrer');
  res.setHeader('Content-Security-Policy', "default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self'; connect-src 'self'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'");
  res.setHeader('Cache-Control', 'no-store');
  // Reject arbitrary Host values (including local DNS rebinding attempts).
  if (req.headers.host !== new URL(origin).host) {
    res.writeHead(400); return res.end('Bitte öffne KlassenDeck unter ' + origin);
  }
  const path = (req.url || '/').split('?')[0];
  if (path.startsWith('/api/')) return auth(req, res, path);
  if (req.method === 'GET' && ['/woerterflotte', '/kommasprung'].includes(path)) {
    res.writeHead(308, { Location: path + '/' + (req.url.includes('?') ? '?' + req.url.split('?').slice(1).join('?') : '') });
    return res.end();
  }
  // Existing game multiplayer uses the PeerJS signaling service; no external scripts.
  if (path.startsWith('/woerterflotte/') || path.startsWith('/kommasprung/')) {
    const inlineStyles = path.startsWith('/kommasprung/') ? " 'unsafe-inline'" : "";
    res.setHeader('Content-Security-Policy', "default-src 'self'; script-src 'self'; style-src 'self'" + inlineStyles + "; img-src 'self' data:; connect-src 'self' https://0.peerjs.com wss://0.peerjs.com; base-uri 'none'; frame-ancestors 'none'; form-action 'self'");
  }
  const asset = assets.get(path);
  if (req.method !== 'GET' || !asset) { res.writeHead(404); return res.end('Seite nicht gefunden'); }
  try {
    const bytes = await readFile(new URL(asset[0], root));
    res.writeHead(200, { 'Content-Type': asset[1] }); res.end(bytes);
  } catch (error) { console.error(error); res.writeHead(500); res.end('Serverfehler'); }
};
}
