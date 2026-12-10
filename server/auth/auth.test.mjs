import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createServer } from 'node:net';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { openDatabase } from './db.mjs';
import { createFirstAdmin } from './admin.mjs';
import { createAuthHandler, invalidInvitation } from './routes.mjs';
import { Readable } from 'node:stream';
import { randomBytes } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';

const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
test('Migration vorhandener Konten: Daten bleiben erhalten und Status ist aktiv', () => {
  const directory = mkdtempSync(join(tmpdir(), 'klassendeck-migration-'));
  const path = join(directory, 'legacy.sqlite');
  try {
    const legacy = new DatabaseSync(path);
    legacy.exec(`CREATE TABLE accounts (
      id INTEGER PRIMARY KEY, name TEXT NOT NULL, username TEXT NOT NULL COLLATE NOCASE UNIQUE,
      password_hash TEXT NOT NULL, role TEXT NOT NULL CHECK(role IN ('admin','teacher')), created_at INTEGER NOT NULL
    );
    INSERT INTO accounts VALUES (1,'Bestehende Lehrkraft','bestehend','test-hash','teacher',12345);`);
    legacy.close();
    for (let i = 0; i < 2; i++) {
      const current = openDatabase(path);
      try {
        const account = current.prepare('SELECT * FROM accounts WHERE id=1').get();
        assert.equal(account.name, 'Bestehende Lehrkraft');
        assert.equal(account.password_hash, 'test-hash');
        assert.equal(account.access_status, 'active');
        assert.equal(account.access_reason, '');
      } finally { current.close(); }
    }
  } finally { rmSync(directory, { recursive: true, force: true }); }
});
test('KlassenDeck: vollständiger Anmelde- und Einladungsablauf', async t => {
  const directory = mkdtempSync(join(tmpdir(), 'klassendeck-test-'));
  const dbPath = join(directory, 'test.sqlite');
  const network = process.env.KLASSENDECK_TEST_HTTP === '1';
  let port = 3000;
  let child, db, handler;
  if (network) {
    const reserve = createServer();
    reserve.listen(0, '127.0.0.1');
    await once(reserve, 'listening');
    port = reserve.address().port;
    await new Promise(resolve => reserve.close(resolve));
  }
  const origin = 'http://127.0.0.1:' + port;
  async function start() {
    if (!network) {
      db = openDatabase(dbPath);
      handler = await createAuthHandler(db, { origin });
      return;
    }
    child = spawn(process.execPath, ['server/index.mjs'], {
      env: { ...process.env, HOST: '127.0.0.1', PORT: String(port), KLASSENDECK_ORIGIN: origin, KLASSENDECK_DB: dbPath }
    });
    let logs = '';
    child.stderr.on('data', data => logs += data);
    for (let i = 0; i < 100; i++) {
      if (child.exitCode !== null) throw new Error('Serverstart fehlgeschlagen: ' + logs);
      try { if ((await fetch(origin + '/api/auth/me')).ok) return; } catch {}
      await sleep(50);
    }
    throw new Error('Serverstart: Timeout ' + logs);
  }
  async function stop() {
    if (!network) {
      handler?.dispose();
      db?.close();
      handler = db = null;
    } else if (child && child.exitCode === null) {
      const exited = once(child, 'exit');
      child.kill('SIGTERM');
      await exited;
    }
  }
  t.after(async () => { await stop(); rmSync(directory, { recursive: true, force: true }); });
  const call = async (path, body, cookie, headers = {}) => {
    const requestHeaders = { ...(body === undefined ? {} : { Origin: origin, 'Content-Type': 'application/json' }), ...(cookie ? { Cookie: cookie } : {}), ...headers };
    if (network) {
      const res = await fetch(origin + '/api/' + path, {
        method: body === undefined ? 'GET' : 'POST',
        headers: requestHeaders,
        ...(body === undefined ? {} : { body: JSON.stringify(body) })
      });
      return { status: res.status, data: await res.json(), cookie: res.headers.get('set-cookie')?.split(';')[0], rawCookie: res.headers.get('set-cookie') };
    }
    const req = Readable.from(body === undefined ? [] : [Buffer.from(JSON.stringify(body))]);
    req.method = body === undefined ? 'GET' : 'POST';
    req.headers = Object.fromEntries(Object.entries(requestHeaders).map(([k,v]) => [k.toLowerCase(),v]));
    req.socket = { remoteAddress: '127.0.0.1' };
    const responseHeaders = {};
    let status, data;
    const res = {
      headersSent: false,
      setHeader(k,v) { responseHeaders[k.toLowerCase()] = v; },
      writeHead(code, headers) { status = code; this.headersSent = true; Object.entries(headers).forEach(([k,v]) => this.setHeader(k,v)); },
      end(text) { data = JSON.parse(text); }
    };
    await handler(req, res, '/api/' + path);
    return { status, data, cookie: responseHeaders['set-cookie']?.split(';')[0], rawCookie: responseHeaders['set-cookie'] };
  };
  const secret = randomBytes(24).toString('base64url');
  let adminCookie, teacherCookie, redeemed, revoked, expired, concurrent;
  const createInvite = async (recipient, expiresAt = Date.now() + 60000) => {
    const response = await call('invitations', { recipient, expiresAt }, adminCookie);
    assert.equal(response.status, 201);
    assert.equal(new URL(response.data.link).origin, origin);
    return { id: response.data.invitationId, token: new URL(response.data.link).hash.slice(1) };
  };
  const redeem = (invite, username) => call('invitations/redeem', { token: invite.token, username, name: 'Frau Lehrkraft', password: secret });

  await start();
  await t.test('Erstes Admin-Konto einmalig einrichten; Passwort gehasht; Anmeldung', async () => {
    assert.equal((await call('auth/me')).data.setupRequired, true);
    const db = openDatabase(dbPath);
    try {
      await createFirstAdmin(db, { name: 'Test Admin', username: 'Admin', password: secret });
      await assert.rejects(() => createFirstAdmin(db, { name: 'Zweiter', username: 'admin2', password: secret }), /bereits eingerichtet/);
      const stored = db.prepare('SELECT password_hash FROM accounts').get().password_hash;
      assert.match(stored, /^scrypt:/);
      assert.notEqual(stored, secret);
    } finally { db.close(); }
    assert.equal((await call('auth/me')).data.setupRequired, false);
    assert.equal((await call('auth/login', { username: 'admin', password: 'falsch' })).status, 401);
    const login = await call('auth/login', { username: 'ADMIN', password: secret });
    assert.equal(login.status, 200);
    assert.equal(login.data.account.role, 'admin');
    assert.match(login.rawCookie, /HttpOnly/);
    assert.match(login.rawCookie, /SameSite=Strict/);
    adminCookie = login.cookie;
    assert.equal((await call('invitations')).status, 401);
  });
  await t.test('Einladung anlegen, prüfen, Lehrkonto erstellen und anmelden', async () => {
    redeemed = await createInvite('Frau Müller');
    const check = await call('invitations/check', { token: redeemed.token });
    assert.equal(check.status, 200);
    assert.equal(check.data.recipient, 'Frau Müller');
    assert.equal((await redeem(redeemed, 'lehrkraft')).status, 201);
    const login = await call('auth/login', { username: 'lehrkraft', password: secret });
    assert.equal(login.status, 200);
    teacherCookie = login.cookie;
    assert.equal(login.data.account.role, 'teacher');
    const rows = (await call('invitations', undefined, adminCookie)).data.invitations;
    assert.equal(rows.find(i => i.id === redeemed.id).status, 'redeemed');
    assert.equal(JSON.stringify(rows).includes(redeemed.token), false);
  });
  await t.test('Eingelöste, ungültige, abgelaufene und zurückgezogene Links ablehnen', async () => {
    revoked = await createInvite('Herr Zurückgezogen');
    assert.equal((await call('invitations/' + revoked.id + '/revoke', {}, adminCookie)).status, 200);
    expired = await createInvite('Frau Abgelaufen', Date.now() + 500);
    await sleep(550);
    for (const [i, invite] of [redeemed, revoked, expired, { token: 'bad' }].entries()) {
      const check = await call('invitations/check', { token: invite.token });
      assert.equal(check.status, 400);
      assert.equal(check.data.error, invalidInvitation);
      const attempt = await redeem(invite, 'unzulässig' + i);
      assert.equal(attempt.status, 400);
      assert.equal(attempt.data.error, invalidInvitation);
    }
    const rows = (await call('invitations', undefined, adminCookie)).data.invitations;
    assert.equal(rows.find(i => i.id === expired.id).status, 'expired');
    assert.equal(rows.find(i => i.id === revoked.id).status, 'revoked');
  });
  await t.test('Lehrkräfte und fremde Webseiten können Einladungen nicht verwalten', async () => {
    const open = await createInvite('Herr Offen');
    assert.equal((await call('invitations', undefined, teacherCookie)).status, 403);
    assert.equal((await call('invitations', { recipient: 'X', expiresAt: Date.now() + 60000 }, teacherCookie)).status, 403);
    assert.equal((await call('invitations/' + open.id + '/revoke', {}, teacherCookie)).status, 403);
    assert.equal((await call('invitations', { recipient: 'X', expiresAt: Date.now() + 60000 }, adminCookie, { Origin: 'https://example.invalid' })).status, 403);
    assert.equal((await call('invitations', undefined, adminCookie)).data.invitations.find(i => i.id === open.id).status, 'open');
  });
  await t.test('Native Verwaltungsübersicht: nur Admin, keine Passwort- oder Sitzungstoken', async () => {
    assert.equal((await call('admin/overview')).status, 401);
    assert.equal((await call('admin/overview', undefined, teacherCookie)).status, 403);
    const overview = await call('admin/overview', undefined, adminCookie);
    assert.equal(overview.status, 200);
    assert.deepEqual(Object.keys(overview.data.teachers[0]).sort(), ['access_reason','access_status','access_updated_at','created_at','id','name','username','valid_sessions']);
    assert.equal(overview.data.teachers[0].username, 'lehrkraft');
    assert.equal(overview.data.counts.redeemed, 1);
    assert.equal(overview.data.counts.open, 1);
    assert.equal(overview.data.counts.expired, 1);
    assert.equal(overview.data.counts.revoked, 1);
    assert.equal(overview.data.activeTeacherSessions, 1);
  });
  await t.test('Zwei gleichzeitige Einlösungen: nur eine ist erfolgreich', async () => {
    concurrent = await createInvite('Parallel');
    const result = await Promise.all([redeem(concurrent, 'parallel-a'), redeem(concurrent, 'parallel-b')]);
    assert.deepEqual(result.map(r => r.status).sort(), [201, 400]);
    const db = openDatabase(dbPath);
    try {
      assert.equal(db.prepare("SELECT COUNT(*) AS n FROM accounts WHERE username LIKE 'parallel-%'").get().n, 1);
      const stored = db.prepare('SELECT token_hash FROM invitations WHERE id=?').get(concurrent.id).token_hash;
      assert.notEqual(stored, concurrent.token);
    } finally { db.close(); }
  });
  await t.test('Kontoverwaltung: einschränken, sperren, entsperren und Sitzungen widerrufen', async () => {
    const overview = (await call('admin/overview', undefined, adminCookie)).data;
    const id = overview.teachers.find(row => row.username === 'lehrkraft').id;
    const adminId = (await call('auth/me', undefined, adminCookie)).data.account.id;
    const path = 'admin/teachers/' + id;
    const change = (status, reason = '', cookie = adminCookie) => call(path + '/access', { status, reason }, cookie);
    assert.equal((await change('blocked', '', teacherCookie)).status, 403);
    assert.equal((await call(path + '/revoke-sessions', {}, teacherCookie)).status, 403);
    assert.equal((await call('admin/teachers/' + adminId + '/access', { status: 'blocked', reason: '' }, adminCookie)).status, 404);
    assert.equal((await change('unknown')).status, 400);
    assert.equal((await change('restricted', 'x'.repeat(501))).status, 400);
    assert.equal((await call('teacher/access', undefined, teacherCookie)).status, 200);
    assert.equal((await change('restricted', 'Bitte Verwaltung kontaktieren')).status, 200);
    const me = await call('auth/me', undefined, teacherCookie);
    assert.equal(me.data.account.access_status, 'restricted');
    assert.equal(me.data.account.access_reason, 'Bitte Verwaltung kontaktieren');
    assert.equal((await call('teacher/access', undefined, teacherCookie)).status, 403);
    const restrictedLogin = await call('auth/login', { username: 'lehrkraft', password: secret });
    assert.equal(restrictedLogin.status, 200);
    assert.equal(restrictedLogin.data.account.access_status, 'restricted');
    assert.equal((await change('blocked', 'Kontaktiere die Verwaltung')).status, 200);
    assert.equal((await call('auth/me', undefined, teacherCookie)).data.account, null);
    assert.equal((await call('auth/me', undefined, restrictedLogin.cookie)).data.account, null);
    const blockedLogin = await call('auth/login', { username: 'lehrkraft', password: secret });
    assert.equal(blockedLogin.status, 403);
    assert.match(blockedLogin.data.error, /gesperrt/);
    const blocked = (await call('admin/overview', undefined, adminCookie)).data.teachers.find(row => row.id === id);
    assert.equal(blocked.access_status, 'blocked');
    assert.equal(blocked.valid_sessions, 0);
    assert.equal((await change('active')).status, 200);
    const restored = await call('auth/login', { username: 'lehrkraft', password: secret });
    assert.equal(restored.status, 200);
    assert.equal(restored.data.account.access_status, 'active');
    assert.equal(restored.data.account.access_reason, '');
    assert.equal((await call('teacher/access', undefined, restored.cookie)).status, 200);
    assert.equal((await call(path + '/revoke-sessions', {}, adminCookie)).status, 200);
    assert.equal((await call('auth/me', undefined, restored.cookie)).data.account, null);
    teacherCookie = (await call('auth/login', { username: 'lehrkraft', password: secret })).cookie;
    assert.equal((await change('restricted', 'Test Neustart')).status, 200);
  });
  await t.test('Konten, Einladungen und Sitzungen bleiben nach Neustart erhalten; Abmeldung invalidiert Sitzung', async () => {
    await stop();
    await start();
    assert.equal((await call('auth/me', undefined, teacherCookie)).data.account.username, 'lehrkraft');
    assert.equal((await call('auth/me', undefined, teacherCookie)).data.account.access_status, 'restricted');
    assert.equal((await call('auth/login', { username: 'lehrkraft', password: secret })).status, 200);
    const rows = (await call('invitations', undefined, adminCookie)).data.invitations;
    assert.equal(rows.find(i => i.id === redeemed.id).status, 'redeemed');
    assert.equal((await call('auth/logout', {}, teacherCookie)).status, 200);
    assert.equal((await call('auth/me', undefined, teacherCookie)).data.account, null);
  });
});
