import { transaction } from './db.mjs';
import { hashPassword, verifyPassword, newToken, tokenHash, validToken, validUsername, validName, validPassword, usernameRule, passwordRule } from './security.mjs';

export const invalidInvitation = 'Diese Einladung ist ungültig oder abgelaufen. Bitte wende dich an die Verwaltung von KlassenDeck.';
const loginError = 'Benutzername oder Passwort sind falsch.';
const day = 86400000;
const cookieName = 'klassendeck_session';
class HttpError extends Error {
  constructor(status, message) { super(message); this.status = status; }
}
const fail = (status, message) => { throw new HttpError(status, message); };
const statusOf = (invite, now = Date.now()) => invite.redeemed_at !== null ? 'redeemed'
  : invite.revoked_at !== null ? 'revoked' : invite.expires_at <= now ? 'expired' : 'open';
const safeAccount = account => ({ id: account.id, name: account.name, username: account.username, role: account.role, access_status: account.access_status, access_reason: account.access_reason });

async function readJson(req) {
  if ((req.headers['content-type'] || '').split(';')[0].trim() !== 'application/json') fail(415, 'Bitte sende JSON-Daten.');
  let size = 0;
  const chunks = [];
  for await (const chunk of req) {
    size += chunk.length;
    if (size > 8192) fail(413, 'Die Anfrage ist zu groß.');
    chunks.push(chunk);
  }
  try {
    const value = JSON.parse(Buffer.concat(chunks).toString('utf8'));
    if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error();
    return value;
  } catch { fail(400, 'Ungültige Anfrage.'); }
}
function cookieValue(req) {
  return (req.headers.cookie || '').split(';').map(v => v.trim()).find(v => v.startsWith(cookieName + '='))?.slice(cookieName.length + 1);
}
function setCookie(res, token, secure, maxAge) {
  res.setHeader('Set-Cookie', `${cookieName}=${token}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${maxAge}${secure ? '; Secure' : ''}`);
}

export async function createAuthHandler(db, { origin, secure = false }) {
  // Always perform a password derivation, even for an unknown username.
  const dummyHash = await hashPassword(newToken());
  const attempts = new Map();
  let activeDerivations = 0;
  const timer = setInterval(() => {
    const now = Date.now();
    for (const [k,v] of attempts) if (v.until <= now) attempts.delete(k);
    db.prepare('DELETE FROM sessions WHERE expires_at <= ?').run(now);
  }, 60000);
  timer.unref();
  function limit(key, max, window = 15 * 60 * 1000) {
    const now = Date.now();
    let value = attempts.get(key);
    if (!value || value.until <= now) value = { count: 0, until: now + window };
    if (value.count >= max) fail(429, 'Zu viele Versuche. Bitte warte etwas und versuche es erneut.');
    value.count++;
    attempts.set(key, value);
  }
  async function expensive(work) {
    if (activeDerivations >= 4) fail(429, 'Bitte warte einen Moment und versuche es erneut.');
    activeDerivations++;
    try { return await work(); } finally { activeDerivations--; }
  }
  function auth(req) {
    const token = cookieValue(req);
    if (!validToken(token)) return null;
    return db.prepare("SELECT a.* FROM sessions s JOIN accounts a ON a.id=s.account_id WHERE s.token_hash=? AND s.expires_at>? AND a.access_status != 'blocked'")
      .get(tokenHash(token), Date.now()) || null;
  }
  function requireAdmin(req) {
    const account = auth(req);
    if (!account) fail(401, 'Bitte melde dich zuerst an.');
    if (account.role !== 'admin') fail(403, 'Diese Funktion ist nur für die Verwaltung verfügbar.');
    return account;
  }
  function requireActiveTeacher(req) {
    const account = auth(req);
    if (!account) fail(401, 'Bitte melde dich zuerst an.');
    if (account.role !== 'teacher' || account.access_status !== 'active') fail(403, 'Der Zugriff auf Lehrkraft-Funktionen ist eingeschränkt.');
    return account;
  }
  function signIn(req, res, account) {
    const token = newToken();
    const previous = cookieValue(req);
    const current = transaction(db, () => {
      const current = db.prepare('SELECT * FROM accounts WHERE id=?').get(account.id);
      if (!current || current.password_hash !== account.password_hash) fail(401, loginError);
      if (current.access_status === 'blocked') fail(403, 'Dein Konto wurde gesperrt. Bitte wende dich an die Verwaltung.' + (current.access_reason ? ' Hinweis: ' + current.access_reason : ''));
      if (validToken(previous)) db.prepare('DELETE FROM sessions WHERE token_hash=?').run(tokenHash(previous));
      db.prepare('INSERT INTO sessions(token_hash,account_id,expires_at) VALUES (?,?,?)')
        .run(tokenHash(token), account.id, Date.now() + day);
      return current;
    });
    setCookie(res, token, secure, day / 1000);
    return current;
  }
  function invitation(token) {
    if (!validToken(token)) fail(400, invalidInvitation);
    const invite = db.prepare('SELECT * FROM invitations WHERE token_hash=?').get(tokenHash(token));
    if (!invite || statusOf(invite) !== 'open') fail(400, invalidInvitation);
    return invite;
  }
  function json(res, status, data) {
    res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
    res.end(JSON.stringify(data));
  }
  async function handler(req, res, path) {
    try {
      const method = req.method;
      if (method === 'POST') {
        if (req.headers.origin !== origin || req.headers['sec-fetch-site'] === 'cross-site') fail(403, 'Anfrage aus einer fremden Webseite abgelehnt.');
      }
      const ip = req.socket.remoteAddress || 'unknown';
      if (method === 'GET' && path === '/api/auth/me') {
        const account = auth(req);
        return json(res, 200, { account: account ? safeAccount(account) : null, setupRequired: !db.prepare("SELECT id FROM accounts WHERE role='admin'").get() });
      }
      if (method === 'POST' && path === '/api/auth/login') {
        const body = await readJson(req);
        limit('login:' + ip, 60);
        if (!validUsername(body.username) || typeof body.password !== 'string' || Buffer.byteLength(body.password) > 1024) fail(401, loginError);
        const username = body.username.toLowerCase();
        const account = db.prepare('SELECT * FROM accounts WHERE username=?').get(username);
        limit('login-user:' + ip + ':' + username, 12);
        const ok = await expensive(() => verifyPassword(body.password, account?.password_hash || dummyHash));
        if (!account || !ok) fail(401, loginError);
        attempts.delete('login-user:' + ip + ':' + username);
        const current = signIn(req, res, account);
        return json(res, 200, { account: safeAccount(current) });
      }
      if (method === 'POST' && path === '/api/auth/logout') {
        await readJson(req);
        const token = cookieValue(req);
        if (validToken(token)) db.prepare('DELETE FROM sessions WHERE token_hash=?').run(tokenHash(token));
        setCookie(res, '', secure, 0);
        return json(res, 200, { ok: true });
      }
      if (method === 'GET' && path === '/api/admin/overview') {
        requireAdmin(req);
        const now = Date.now();
        const teachers = db.prepare(`SELECT a.id,a.name,a.username,a.created_at,a.access_status,a.access_reason,a.access_updated_at,
          (SELECT COUNT(*) FROM sessions s WHERE s.account_id=a.id AND s.expires_at>?) AS valid_sessions
          FROM accounts a WHERE a.role='teacher' ORDER BY a.name COLLATE NOCASE`).all(now);
        const invitations = db.prepare('SELECT redeemed_at,revoked_at,expires_at FROM invitations').all();
        const counts = { open: 0, redeemed: 0, expired: 0, revoked: 0 };
        for (const invite of invitations) counts[statusOf(invite, now)]++;
        const sessions = db.prepare("SELECT COUNT(*) AS n FROM sessions s JOIN accounts a ON a.id=s.account_id WHERE s.expires_at>? AND a.role='teacher'").get(now).n;
        return json(res, 200, { teachers, counts, activeTeacherSessions: sessions, serverTime: now, uptimeSeconds: Math.floor(process.uptime()) });
      }
      const teacherMatch = path.match(/^\/api\/admin\/teachers\/(\d+)\/(access|revoke-sessions)$/);
      if (method === 'POST' && teacherMatch) {
        requireAdmin(req);
        const body = await readJson(req);
        const id = Number(teacherMatch[1]);
        if (!Number.isSafeInteger(id) || id < 1) fail(404, 'Lehrerkonto nicht gefunden.');
        const action = teacherMatch[2];
        if (action === 'access' && (!['active','restricted','blocked'].includes(body.status)
            || typeof body.reason !== 'string' || body.reason.trim().length > 500)) fail(400, 'Ungültiger Kontostatus oder Hinweis (maximal 500 Zeichen).');
        return json(res, 200, transaction(db, () => {
          const teacher = db.prepare("SELECT id FROM accounts WHERE id=? AND role='teacher'").get(id);
          if (!teacher) fail(404, 'Lehrerkonto nicht gefunden.');
          if (action === 'revoke-sessions') {
            const result = db.prepare('DELETE FROM sessions WHERE account_id=?').run(id);
            return { ok: true, revoked: Number(result.changes) };
          }
          const reason = body.status === 'active' ? '' : body.reason.trim();
          db.prepare("UPDATE accounts SET access_status=?,access_reason=?,access_updated_at=? WHERE id=? AND role='teacher'")
            .run(body.status, reason, Date.now(), id);
          if (body.status === 'blocked') db.prepare('DELETE FROM sessions WHERE account_id=?').run(id);
          return { ok: true };
        }));
      }
      // This guard is the entry point for future teacher modules; restricted teachers
      // retain their account status view and logout, but may not use teaching functions.
      if (method === 'GET' && path === '/api/teacher/access') {
        requireActiveTeacher(req);
        return json(res, 200, { ok: true });
      }
      if (method === 'GET' && path === '/api/invitations') {
        requireAdmin(req);
        const rows = db.prepare(`SELECT i.id, i.recipient, i.created_at, i.expires_at, i.redeemed_at, i.revoked_at, a.name AS redeemed_name
          FROM invitations i LEFT JOIN accounts a ON a.id=i.redeemed_by ORDER BY i.created_at DESC, i.id DESC`).all();
        return json(res, 200, { invitations: rows.map(row => ({ ...row, status: statusOf(row) })) });
      }
      if (method === 'POST' && path === '/api/invitations') {
        const admin = requireAdmin(req);
        const body = await readJson(req);
        const expires = body.expiresAt;
        if (!validName(body.recipient)) fail(400, 'Bitte gib den Namen der Lehrkraft ein.');
        if (!Number.isSafeInteger(expires) || expires <= Date.now() || expires > Date.now() + 90 * day) fail(400, 'Das Ablaufdatum muss in der Zukunft liegen (höchstens 90 Tage).');
        const token = newToken();
        const result = db.prepare('INSERT INTO invitations(recipient,token_hash,created_by,created_at,expires_at) VALUES (?,?,?,?,?)')
          .run(body.recipient.trim(), tokenHash(token), admin.id, Date.now(), expires);
        return json(res, 201, { invitationId: Number(result.lastInsertRowid), link: origin + '/einladung#' + token, expiresAt: expires });
      }
      const revokeMatch = path.match(/^\/api\/invitations\/(\d+)\/revoke$/);
      if (method === 'POST' && revokeMatch) {
        requireAdmin(req);
        await readJson(req);
        const now = Date.now();
        const result = db.prepare('UPDATE invitations SET revoked_at=? WHERE id=? AND redeemed_at IS NULL AND revoked_at IS NULL AND expires_at>?')
          .run(now, Number(revokeMatch[1]), now);
        if (!result.changes) fail(409, 'Diese Einladung ist nicht mehr offen.');
        return json(res, 200, { ok: true });
      }
      if (method === 'POST' && path === '/api/invitations/check') {
        limit('check:' + ip, 120);
        const body = await readJson(req);
        const invite = invitation(body.token);
        return json(res, 200, { recipient: invite.recipient, expiresAt: invite.expires_at });
      }
      if (method === 'POST' && path === '/api/invitations/redeem') {
        limit('redeem:' + ip, 30);
        const body = await readJson(req);
        invitation(body.token);
        if (!validName(body.name)) fail(400, 'Bitte gib deinen Namen ein (1–100 Zeichen).');
        if (!validUsername(body.username)) fail(400, usernameRule);
        if (!validPassword(body.password)) fail(400, passwordRule);
        const hash = await expensive(() => hashPassword(body.password));
        transaction(db, () => {
          // Recheck under SQLite's write lock; the account and redemption are committed together.
          const invite = invitation(body.token);
          const username = body.username.toLowerCase();
          if (db.prepare('SELECT id FROM accounts WHERE username=?').get(username)) fail(409, 'Dieser Benutzername ist bereits vergeben.');
          const now = Date.now();
          const result = db.prepare("INSERT INTO accounts(name,username,password_hash,role,created_at) VALUES (?,?,?,'teacher',?)")
            .run(body.name.trim(), username, hash, now);
          const updated = db.prepare('UPDATE invitations SET redeemed_at=?,redeemed_by=? WHERE id=? AND redeemed_at IS NULL AND revoked_at IS NULL AND expires_at>?')
            .run(now, result.lastInsertRowid, invite.id, now);
          if (!updated.changes) fail(400, invalidInvitation);
        });
        return json(res, 201, { ok: true });
      }
      return json(res, 404, { error: 'Diese Funktion existiert nicht.' });
    } catch (error) {
      if (!(error instanceof HttpError)) console.error(error);
      if (!res.headersSent) json(res, error.status || 500, { error: error.status ? error.message : 'Ein Serverfehler ist aufgetreten. Bitte versuche es erneut.' });
    }
  }
  handler.requireActiveTeacher = requireActiveTeacher;
  handler.dispose = () => clearInterval(timer);
  return handler;
}
