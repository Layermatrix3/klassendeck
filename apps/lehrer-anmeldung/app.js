import { mountHub } from '/hub.js';
import { modules } from '/shared/ui/modules.js';
import '/shared/ui/theme.js';
const main = document.querySelector('#main');
const invalidInvitation = 'Diese Einladung ist ungültig oder abgelaufen. Bitte wende dich an die Verwaltung von KlassenDeck.';
const fmt = value => new Intl.DateTimeFormat('de-DE', { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(value));
const qs = (selector, root = main) => root.querySelector(selector);
let refreshTimer;
let hubGeneration = 0;
let stopHubRefresh = () => {};

function show(template) {
  clearInterval(refreshTimer);
  stopHubRefresh();
  document.body.classList.remove('hub-active');
  main.replaceChildren(document.getElementById(template).content.cloneNode(true));
  main.setAttribute('aria-busy', 'false');
}
function element(tag, value, className) {
  const node = document.createElement(tag);
  if (value) node.textContent = value;
  if (className) node.className = className;
  return node;
}
function showMessage(node, text, isError = true) {
  node.textContent = text;
  node.hidden = !text;
  node.className = 'message ' + (isError ? 'error' : 'success');
}
function simple(title, text, success = false) {
  clearInterval(refreshTimer);
  stopHubRefresh();
  document.body.classList.remove('hub-active');
  const card = element('section', '', 'card narrow');
  const heading = element('h1', title);
  const msg = element('p', text, 'message ' + (success ? 'success' : 'error'));
  const back = element('a', 'Zur Anmeldung', 'back-link');
  back.href = '/';
  card.append(heading, element('p', 'KlassenDeck', 'subtitle'), msg, back);
  main.replaceChildren(card);
  main.setAttribute('aria-busy', 'false');
}
async function api(path, body) {
  let res;
  try {
    res = await fetch('/api/' + path, body === undefined ? {cache:'no-store'} : {
      cache:'no-store',
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body)
    });
  } catch { throw new Error('Der Server ist gerade nicht erreichbar. Bitte versuche es erneut.'); }
  const data = await res.json();
  if (!res.ok) {
    const error = new Error(data.error || 'Die Anfrage ist fehlgeschlagen.');
    error.status = res.status;
    throw error;
  }
  return data;
}
function wirePasswords() {
  const toggle = qs('.password-toggle');
  if (!toggle) return;
  toggle.addEventListener('click', () => {
    const fields = [qs('#password'), qs('#confirm')].filter(Boolean);
    const visible = fields[0].type === 'password';
    fields.forEach(f => f.type = visible ? 'text' : 'password');
    toggle.textContent = visible ? 'Passwort verbergen' : 'Passwort anzeigen';
    toggle.setAttribute('aria-pressed', String(visible));
  });
}
function wireForm(form, work) {
  const submit = qs('[type=submit]', form);
  const msg = qs('.message', form);
  form.addEventListener('submit', async e => {
    e.preventDefault();
    if (submit.disabled) return;
    showMessage(msg, '');
    submit.disabled = true;
    try { await work(Object.fromEntries(new FormData(form))); }
    catch (error) { showMessage(msg, error.message); }
    finally { submit.disabled = false; }
  });
}
function wireLogout(error) {
  const button = qs('#logout');
  button.addEventListener('click', async () => {
    button.disabled = true;
    try { await api('auth/logout', {}); location.assign('/'); }
    catch (err) { showMessage(error, err.message); button.disabled = false; }
  });
}
function login(setupRequired) {
  show('login-template');
  qs('#setup-notice').hidden = !setupRequired;
  const gameNav = qs('.game-nav');
  gameNav.replaceChildren(element('h2','Lernspiele'));
  for (const module of modules.filter(module=>module.href)) {
    const link = element('a',module.name);
    link.href=module.href;
    link.append(element('span','→'));
    gameNav.append(link);
  }
  wirePasswords();
  wireForm(qs('#login-form'), async data => {
    const { account } = await api('auth/login', { username: data.username.trim(), password: data.password });
    if (location.pathname === '/einladungen' && account.role === 'admin') admin();
    else if (location.pathname === '/einladungen') simple('Kein Zugriff', 'Diese Funktion ist nur für die Verwaltung verfügbar.');
    else dashboard(account);
  });
}
function dashboard(account) {
  stopHubRefresh();
  clearInterval(refreshTimer);
  const generation = ++hubGeneration;
  document.body.classList.add('hub-active');
  main.setAttribute('aria-busy','false');
  const hub = mountHub(main, account, { logout: async () => {
    await api('auth/logout', {});
    main.replaceChildren();
    location.replace('/');
  } });
  let checking = false;
  async function checkSession() {
    if (checking || generation !== hubGeneration) return;
    checking = true;
    try {
      const { account: current, setupRequired } = await api('auth/me');
      if (generation !== hubGeneration) return;
      if (!current) {
        login(setupRequired);
        showMessage(qs('#login-form .message'), 'Deine Sitzung wurde beendet. Bitte melde dich erneut an.');
      } else hub.update(current);
    } catch { /* Temporary network errors do not change account status. */ }
    finally { checking = false; }
  }
  const onVisible = () => { if (!document.hidden) checkSession(); };
  refreshTimer = setInterval(checkSession, 10000);
  document.addEventListener('visibilitychange',onVisible);
  const onPageShow = event => {
    if (event.persisted) { location.reload(); return; }
    checkSession();
  };
  window.addEventListener('pageshow',onPageShow);
  stopHubRefresh = () => {
    hubGeneration++;
    document.removeEventListener('visibilitychange',onVisible);
    window.removeEventListener('pageshow',onPageShow);
    stopHubRefresh=()=>{};
  };
}
async function redeem() {
  // Fragment keeps the secret out of the server access URL and referrers.
  const token = location.hash.slice(1);
  let invitation;
  try { invitation = await api('invitations/check', { token }); }
  catch (err) { simple('Einladung nicht verfügbar', err.message); return; }
  show('redeem-template');
  qs('#recipient-display').textContent = 'Einladung für ' + invitation.recipient;
  qs('#expiry-display').textContent = 'Gültig bis ' + fmt(invitation.expiresAt);
  wirePasswords();
  wireForm(qs('#redeem-form'), async data => {
    if (data.password !== data.confirm) throw new Error('Die Passwörter stimmen nicht überein.');
    try {
      await api('invitations/redeem', { token, name: data.name.trim(), username: data.username.trim(), password: data.password });
    } catch (error) {
      if (error.message === invalidInvitation) { simple('Einladung nicht verfügbar', invalidInvitation); return; }
      throw error;
    }
    history.replaceState(null, '', '/einladung');
    simple('Konto erstellt', 'Dein Konto wurde erstellt. Du kannst dich jetzt mit deinem Benutzernamen und Passwort anmelden.', true);
  });
}
function localDate(value) {
  const d = new Date(value);
  return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
}
async function admin() {
  show('admin-template');
  const error = qs('#admin-error');
  wireLogout(error);
  const expires = qs('#expires');
  function setDates() {
    expires.min = localDate(Date.now() + 60000);
    expires.max = localDate(Date.now() + 90 * 86400000);
    expires.value = localDate(Date.now() + 7 * 86400000);
  }
  setDates();
  let loading = false;
  async function load() {
    if (loading) return;
    loading = true;
    try {
      const { invitations } = await api('invitations');
      const list = qs('#invites');
      list.replaceChildren();
      qs('#list-status').textContent = invitations.length === 0 ? 'Noch keine Einladungen vorhanden.' : invitations.length + (invitations.length === 1 ? ' Einladung' : ' Einladungen');
      for (const invite of invitations) {
        const row = element('article', '', 'invite-row');
        const info = element('div');
        info.append(element('strong', invite.recipient), element('p', 'Gültig bis ' + fmt(invite.expires_at)), element('p', 'Erstellt: ' + fmt(invite.created_at)));
        if (invite.redeemed_at) info.append(element('p', 'Eingelöst am ' + fmt(invite.redeemed_at) + ' · ' + invite.redeemed_name));
        if (invite.revoked_at) info.append(element('p', 'Zurückgezogen am ' + fmt(invite.revoked_at)));
        const actions = element('div', '', 'invite-actions');
        const statuses = { open: 'Offen', redeemed: 'Eingelöst', expired: 'Abgelaufen', revoked: 'Zurückgezogen' };
        actions.append(element('span', statuses[invite.status], 'badge ' + invite.status));
        if (invite.status === 'open') {
          const revoke = element('button', 'Zurückziehen', 'secondary small');
          revoke.type = 'button';
          revoke.addEventListener('click', async () => {
            if (!confirm('Einladung für ' + invite.recipient + ' zurückziehen? Der Link wird dadurch ungültig.')) return;
            revoke.disabled = true;
            try { await api('invitations/' + invite.id + '/revoke', {}); await load(); }
            catch (err) { showMessage(error, err.message); revoke.disabled = false; }
          });
          actions.append(revoke);
        }
        row.append(info, actions);
        list.append(row);
      }
    } catch (err) {
      if (err.status === 401) { location.assign('/'); return; }
      if (err.status === 403) { simple('Kein Zugriff', err.message); return; }
      showMessage(error, err.message);
    } finally { loading = false; }
  }
  qs('#refresh').addEventListener('click', load);
  wireForm(qs('#invite-form'), async data => {
    const { link, expiresAt } = await api('invitations', { recipient: data.recipient.trim(), expiresAt: new Date(data.expires).getTime() });
    qs('#link-output').value = link;
    qs('#created-expiry').textContent = 'Gültig bis ' + fmt(expiresAt);
    qs('#created-link').hidden = false;
    qs('#copy-status').textContent = 'Kopiere den Link jetzt und gib ihn der Lehrkraft weiter. Er wird später nicht erneut angezeigt.';
    qs('#recipient').value = '';
    setDates();
    await load();
  });
  qs('#copy-link').addEventListener('click', async () => {
    const input = qs('#link-output');
    const status = qs('#copy-status');
    try {
      await navigator.clipboard.writeText(input.value);
      status.textContent = 'Link wurde kopiert.';
    } catch {
      input.focus(); input.select(); input.setSelectionRange(0, input.value.length);
      status.textContent = 'Der Link ist markiert. Du kannst ihn jetzt manuell kopieren.';
    }
  });
  await load();
  refreshTimer = setInterval(load, 30000);
}
try {
  if (location.pathname === '/einladung') await redeem();
  else {
    const { account, setupRequired } = await api('auth/me');
    if (!account) login(setupRequired);
    else if (location.pathname === '/einladungen' && account.role === 'admin') await admin();
    else if (location.pathname === '/einladungen') simple('Kein Zugriff', 'Diese Funktion ist nur für die Verwaltung verfügbar.');
    else dashboard(account);
  }
} catch (error) { simple('KlassenDeck nicht erreichbar', error.message); }

// Network-only root worker; no account or invitation data is stored in Cache Storage.
if ('serviceWorker' in navigator) navigator.serviceWorker.register('/sw.js').catch(() => {});
