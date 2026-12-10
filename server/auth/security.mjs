import { randomBytes, scrypt, timingSafeEqual, createHash } from 'node:crypto';
import { promisify } from 'node:util';
const derive = promisify(scrypt);
const settings = { N: 32768, r: 8, p: 3, maxmem: 64 * 1024 * 1024 };

export const newToken = () => randomBytes(32).toString('base64url');
export const tokenHash = token => createHash('sha256').update(token).digest('hex');
export const validToken = token => typeof token === 'string' && /^[A-Za-z0-9_-]{43}$/.test(token);
export const validUsername = username => typeof username === 'string' && /^[a-zA-Z0-9._-]{3,40}$/.test(username);
export const validName = name => typeof name === 'string' && name.trim().length >= 1 && name.trim().length <= 100;
export const validPassword = password => typeof password === 'string' && password.length >= 12 && Buffer.byteLength(password) <= 1024;

export async function hashPassword(password) {
  const salt = randomBytes(16);
  const key = await derive(password, salt, 64, settings);
  return `scrypt:${salt.toString('hex')}:${key.toString('hex')}`;
}
export async function verifyPassword(password, stored) {
  const [, salt, key] = stored.split(':');
  const actual = await derive(password, Buffer.from(salt, 'hex'), 64, settings);
  return timingSafeEqual(actual, Buffer.from(key, 'hex'));
}
export const usernameRule = 'Der Benutzername muss 3–40 Zeichen lang sein und darf Buchstaben (A–Z), Zahlen, Punkte, Unterstriche und Bindestriche enthalten.';
export const passwordRule = 'Das Passwort muss mindestens 12 Zeichen und höchstens 1024 Bytes lang sein.';
