// Local owner-only helper for the private macOS app. Never exposed as an HTTP route.
import { openDatabase } from './db.mjs';
import { createFirstAdmin } from './admin.mjs';
process.umask(0o077);
let db;
try {
  let total = 0;
  const chunks = [];
  for await (const chunk of process.stdin) {
    total += chunk.length;
    if (total > 8192) throw new Error('Eingabe zu groß.');
    chunks.push(chunk);
  }
  const input = JSON.parse(Buffer.concat(chunks).toString('utf8'));
  db = openDatabase();
  await createFirstAdmin(db, { name: input.name, username: input.username, password: input.password });
  console.log('Administratorkonto erstellt.');
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
} finally {
  db?.close();
}
