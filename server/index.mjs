import { createServer } from 'node:http';
import { createWebHandler } from './web.mjs';
import { openDatabase } from './auth/db.mjs';
import { createAuthHandler } from './auth/routes.mjs';

process.umask(0o077);
const port = Number(process.env.PORT || 3000);
const host = process.env.HOST || '127.0.0.1';
const origin = new URL(process.env.KLASSENDECK_ORIGIN || `http://localhost:${port}`).origin;
const secure = origin.startsWith('https:');
const db = openDatabase();
const auth = await createAuthHandler(db, { origin, secure });
const server = createServer(createWebHandler(auth, origin));
server.requestTimeout = 15000;
server.headersTimeout = 10000;
server.on('error', error => {
  console.error('KlassenDeck konnte nicht gestartet werden: ' + error.message);
  auth.dispose();
  db.close();
  process.exitCode = 1;
});
server.listen(port, host, () => console.log('KlassenDeck läuft: ' + origin));
for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, () => {
  server.close(() => { auth.dispose(); db.close(); process.exit(0); });
});
