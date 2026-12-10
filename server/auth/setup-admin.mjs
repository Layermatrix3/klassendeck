import { createInterface } from 'node:readline';
import { Writable } from 'node:stream';
import { openDatabase } from './db.mjs';
import { createFirstAdmin, adminExists } from './admin.mjs';

process.umask(0o077);
const db = openDatabase();
if (adminExists(db)) {
  console.error('Ein Administratorkonto ist bereits eingerichtet.');
  db.close();
  process.exit(1);
}
if (!process.stdin.isTTY) {
  console.error('Bitte führe npm run setup in einem interaktiven Terminal aus.');
  db.close();
  process.exit(1);
}
let hidden = false;
const output = new Writable({ write(chunk, encoding, callback) {
  if (!hidden) process.stdout.write(chunk, encoding);
  callback();
}});
const rl = createInterface({ input: process.stdin, output, terminal: true });
function ask(prompt, secret = false) {
  process.stdout.write(prompt);
  hidden = secret;
  return new Promise(resolve => rl.question('', answer => {
    hidden = false;
    if (secret) process.stdout.write('\n');
    resolve(answer);
  }));
}
rl.on('SIGINT', () => { rl.close(); process.exit(130); });
try {
  console.log('KlassenDeck – einmalige Admin-Einrichtung');
  const name = (await ask('Dein Name: ')).trim();
  const username = (await ask('Benutzername: ')).trim();
  const password = await ask('Passwort (mindestens 12 Zeichen): ', true);
  const confirm = await ask('Passwort wiederholen: ', true);
  if (password !== confirm) throw new Error('Die Passwörter stimmen nicht überein.');
  await createFirstAdmin(db, { name, username, password });
  console.log('Administratorkonto erstellt. Du kannst dich jetzt anmelden.');
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
} finally {
  rl.close();
  db.close();
}
