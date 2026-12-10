import { transaction } from './db.mjs';
import { hashPassword, validName, validUsername, validPassword, usernameRule, passwordRule } from './security.mjs';

export const adminExists = db => Boolean(db.prepare("SELECT id FROM accounts WHERE role='admin'").get());
export async function createFirstAdmin(db, { name, username, password }) {
  if (adminExists(db)) throw new Error('Ein Administratorkonto ist bereits eingerichtet.');
  if (!validName(name)) throw new Error('Bitte gib einen gültigen Namen ein (1–100 Zeichen).');
  if (!validUsername(username)) throw new Error(usernameRule);
  if (!validPassword(password)) throw new Error(passwordRule);
  const hash = await hashPassword(password);
  return transaction(db, () => {
    if (adminExists(db)) throw new Error('Ein Administratorkonto ist bereits eingerichtet.');
    db.prepare("INSERT INTO accounts(name,username,password_hash,role,created_at) VALUES (?,?,?,'admin',?)")
      .run(name.trim(), username.toLowerCase(), hash, Date.now());
  });
}
