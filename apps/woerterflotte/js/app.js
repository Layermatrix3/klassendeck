import {el, button, section, row, field, select, read, store, backLink} from './ui.js';
import {types, modes, levels, questionPool, getQuestion, validateCatalog} from './questions.js?v=12';
import {shipSpecs, randomFleet, placement, coordinates, chooseShot} from './board.js';
import {powers, initialGame, transition, summary, cellAvailable} from './game.js';
import {connect, seed, validCode, roomCode} from './peer-online.js';
import {soundsPage, learnPage, teacherPage} from './pages.js';
import {sound, soundSettings} from './sounds.js';
import {turnDetails, hullTiles, battleNotice} from './battle-view.js';
import {subjectModes} from './subjects.js';
import {tutorialPage} from './tutorial.js';

const app = document.querySelector('#app');
const toast = document.querySelector('#toast');
const status = document.querySelector('#connection');
const mute = document.querySelector('#mute');
const defaults = {name:'', mode:'classic', level:2, size:10, time:45, count:5, special:false, ai:2, custom:false};
let selection = {...defaults, ...read('options', {})};
let page = 'home';
let catalog;
let online;
let connection;
let room;
let code;
let present = {};
let catalogSource;
let activeCatalog;
let pool;
let specs;
let board = [];
let enemy = [];
let selected = 0;
let vertical = false;
let local;
let showingRoom = false;
let seenGame = '';
let seenTurn = '';
let dismissedQuestion = null;
let busy = false;
let moveBusy = false;
let resolveBusy = false;
let aiTimer;
let toastTimer;
let noticeTimer;
const gameNotice = el('div', {className:'game-notice', hidden:true, role:'status'});
document.body.append(gameNotice);

function hideGameNotice() {
  clearTimeout(noticeTimer);
  gameNotice.hidden = true;
}

function showGameNotice(notice, nextNotice) {
  hideGameNotice();
  gameNotice.className = 'game-notice notice-' + notice.tone;
  gameNotice.replaceChildren(el('div', {className:'game-notice-content'},
    el('span', {className:'game-notice-symbol', ariaHidden:'true'}, notice.symbol),
    el('strong', {}, notice.title),
    notice.detail ? el('span', {className:'game-notice-detail'}, notice.detail) : null));
  gameNotice.hidden = false;
  noticeTimer = setTimeout(() => nextNotice ? showGameNotice(nextNotice) : hideGameNotice(), notice.duration);
}

gameNotice.addEventListener('click', hideGameNotice);
document.addEventListener('keydown', event => { if (event.key === 'Escape') hideGameNotice(); });
let feedback;
let resultsAfter = 0;
let learnFilter;
let resume = read('resume', null);
if (!validCode(resume?.code)) resume = null;
let roomError = '';
let setupFocus;
let placementFlash = [];
let aim = null;
const initialCode = (new URLSearchParams(location.search).get('lobby') || '').toUpperCase();

const feedbackText = {
  right:'Richtige Antwort!', wrong:'Lösung', timeout:'Zeit abgelaufen. Lösung',
  hit:'Treffer!', miss:'Fehlschuss', sunk:'Schiff versenkt!', radar:'Radar ausgewertet', blocked:'Angriff abgewehrt!'
};

function notify(message, error = false) {
  window.clearTimeout(toastTimer);
  toast.textContent = message;
  toast.className = error ? 'visible error' : 'visible';
  toastTimer = window.setTimeout(() => { toast.className = ''; }, 4300);
}

function report(error) {
  notify(error?.message || 'Die Aktion konnte nicht abgeschlossen werden.', true);
}

function guarded(work) {
  return async event => {
    event?.preventDefault();
    if (busy) return;
    busy = true;
    const submit = event?.submitter;
    if (submit) submit.disabled = true;
    try { await work(event); }
    catch (error) { report(error); }
    finally { busy = false; if (submit) submit.disabled = false; }
  };
}

function updateStatus() {
  const text = online?.online ? 'Live verbunden' : !navigator.onLine || online ? 'Offline' :
    'Online-Spiel verfügbar';
  status.textContent = text;
  status.classList.toggle('live', Boolean(online?.online));
  if (code && ['room','setup','battle'].includes(page)) {
    updatePresence();
    if (online?.online) schedule();
  }
}

async function network() {
  if (!navigator.onLine) throw Error('Du bist offline. Prüfe deine Internetverbindung.');
  if (!connection) connection = connect(() => setTimeout(updateStatus, 0)).catch(error => {
    connection = null;
    throw error;
  });
  online = await connection;
  await online.waitForConnection();
  updateStatus();
  return online;
}

function sharedGame() { return code ? room?.game : local?.game; }
function config() { return code ? room?.config : local?.config; }
function role() { return code && room?.guest?.uid === online.uid ? 1 : 0; }
function time() { return code ? online.now() : Date.now(); }
function names() { return code ? [room.host.name, room.guest?.name || 'Gast'] : [local.config.name, 'Computer']; }
function boardKey(target = room) { return 'board-' + code + '-' + target.instance + '-' + target.round + '-' + online.uid; }

function show(id) {
  if (id !== 'battle') hideGameNotice();
  page = id;
  render();
  window.scrollTo(0, 0);
}

function resetPlacement() {
  board = [];
  selected = 0;
  vertical = false;
  setupFocus = null;
  placementFlash = [];
  feedback = null;
}

function prepare(settings, questions) {
  activeCatalog = questions;
  specs = shipSpecs(settings, questions);
  pool = questionPool(questions, settings.mode, settings.level);
  if (settings.mode !== 'plain' && !pool.length) throw Error('Für diesen Modus sind keine Fragen vorhanden.');
}

function savedCatalog() {
  return validateCatalog(read('catalog', catalog));
}

function finishTutorial() {
  try { store('tutorial-seen', true); } catch { /* The tutorial can still be skipped in this session. */ }
  goHome();
}

function goHome() {
  if (code) {
    online.unwatch();
    room = null;
    code = null;
    present = {};
  }
  local = null;
  showingRoom = false;
  show('home');
}

function clearLobby() {
  resume = null;
  try { store('resume', null); } catch { /* Lokaler Speicher ist deaktiviert. */ }
  goHome();
}

function attachRoom(newCode) {
  code = newCode;
  room = null;
  roomError = '';
  present = {};
  showingRoom = false;
  local = null;
  resetPlacement();
  show('room');
  online.watch(newCode, next => {
    if (code !== newCode) return;
    if (!next || next.stage === 'closed' || next.expires <= time()) {
      if (next?.expires <= time() && next.host.uid === online.uid) online.expire(newCode, next).catch(() => {});
      if (next?.stage === 'closed' && next.host.uid === online.uid) online.leave(next).catch(() => {});
      clearLobby();
      notify('Die Lobby wurde geschlossen oder ist abgelaufen.', true);
      return;
    }
    if (next.host.uid !== online.uid && next.guest?.uid !== online.uid) {
      clearLobby();
      notify('Du gehörst nicht mehr zu dieser Lobby.', true);
      return;
    }
    const changedRound = !room || next.instance !== room.instance || next.round !== room.round;
    if (changedRound) {
      resetPlacement();
      try {
        prepare(next.config, validateCatalog(JSON.parse(next.catalog)));
        board = read(boardKey(next), []);
      } catch (error) {
        clearLobby();
        report(error);
        return;
      }
    }
    if (room && !room.guest && next.guest) {
      sound('join');
      notify(next.guest.name + ' ist beigetreten.');
    }
    room = next;
    if (!resume || resume.code !== code || resume.instance !== room.instance) {
      resume = {code, instance:room.instance};
      try { store('resume', resume); } catch { /* Spiel bleibt im aktuellen Tab verfügbar. */ }
    }
    const stage = page === 'learn' && learnFilter?.fromBattle && next.game?.phase === 'over' ? 'learn' : room.stage === 'waiting' || (showingRoom && room.game?.phase === 'over') ? 'room' :
      room.stage === 'setup' ? 'setup' : 'battle';
    const current = page;
    if (changedRound) showingRoom = false;
    observe(stage === 'battle');
    if (stage !== current) show(stage);
    else if (stage !== 'learn') render();
    schedule();
  }, next => {
    present = next;
    updatePresence();
  }, () => {
    if (code !== newCode) return;
    roomError = 'Die Lobby ist nicht erreichbar. Prüfe den Code und die Verbindung.';
    if (!room) {
      clearLobby();
      notify(roomError, true);
    } else {
      updatePresence();
      notify(roomError, true);
    }
  });
}

function updatePresence() {
  if (!room) return;
  for (const player of [room.host, room.guest]) {
    const label = player && document.getElementById('presence-' + player.uid);
    if (label) {
      const connected = online.online && Boolean(present[player.uid]);
      label.textContent = connected ? 'Verbunden' : 'Nicht verbunden';
      label.classList.toggle('live', connected);
    }
  }
  const offline = document.querySelector('#reconnecting');
  if (offline) offline.hidden = online.online && !roomError;
}

function observe(inBattle = page === 'battle') {
  const game = sharedGame();
  if (!game) return;
  const match = room ? room.instance + '/' + room.round : String(local.id);
  const key = match + '/' + game.revision;
  if (key === seenGame) return;
  seenGame = key;
  aim = null;
  const event = game.event;
  if (!event) feedback = null;
  if (event) {
    const label = feedbackText[event.kind] || '';
    const detail = event.answer ? ': ' + event.answer : event.sunk?.length ? ' ' + event.sunk.join(', ') : '';
    feedback = {label: label + detail, kind:event.kind, cell:event.cell, actor:event.actor};
    if (event.actor === role() || !['right','wrong','timeout'].includes(event.kind)) {
      sound(event.kind);
    }
  }
  const notice = inBattle && game.revision > 0 ? battleNotice(game,role(),names()) : null;
  const turnKey = match + '/' + game.turn;
  const turnChanged = seenTurn !== turnKey;
  seenTurn = turnKey;
  const turnNotice = inBattle && turnChanged && game.phase !== 'over' ? {
    tone:game.turn === role() ? 'good' : 'water', symbol:'➜',
    title:game.turn === role() ? 'Du bist dran!' : names()[game.turn] + ' ist dran!',
    detail:turnDetails(game,role(),names(),config().size).instruction, duration:800
  } : null;
  if (notice) showGameNotice(notice,turnNotice);
  else if (turnNotice) showGameNotice(turnNotice);
  if (game.phase === 'over') {
    const delay = notice?.duration || 0;
    resultsAfter = performance.now() + delay;
    setTimeout(() => {
      if (page === 'battle' && seenGame === key) {
        sound(game.winner === role() ? 'win' : 'lose');
        render();
      }
    }, delay + 15);
  }
}

async function move(type, details = {}) {
  const game = sharedGame();
  if (!game || (code && !online.online) || (type === 'resolve' ? resolveBusy : moveBusy)) return;
  const action = {type, revision:game.revision, ...details};
  if (type === 'resolve') resolveBusy = true;
  else moveBusy = true;
  try {
    if (code) {
      await online.move(room, pool, action, board);
    } else {
      const actor = details.actor ?? role();
      const defender = game.turn === 0 ? enemy : board;
      const result = transition(game, config(), pool, actor, action, time(), defender);
      if (result) {
        local.game = result;
        observe();
        render();
      }
    }
  } catch (error) { report(error); }
  finally {
    if (type === 'resolve') resolveBusy = false;
    else moveBusy = false;
    schedule();
  }
}

function schedule() {
  clearTimeout(aiTimer);
  const game = sharedGame();
  if (!game || page !== 'battle' || game.phase === 'over') return;
  if (code) {
    if (online.online && game.phase === 'pending' && game.turn !== role() && board.length) {
      aiTimer = setTimeout(() => move('resolve'), 490);
    }
    return;
  }
  if (game.phase === 'pending') {
    aiTimer = setTimeout(() => move('resolve', {actor:1 - game.turn}), 490);
  } else if (game.turn === 1) {
    aiTimer = setTimeout(() => {
      if (game.phase === 'question') {
        const question = getQuestion(pool, game.seed, game.index);
        const chance = [.65, .82, .95][config().ai - 1];
        move('answer', {actor:1, value:Math.random() < chance ? question.answer : ''});
      } else {
        const cell = chooseShot(config().size, game.p[1].shots || {}, config().ai);
        sound('fire');
        move('fire', {actor:1, cell});
      }
    }, game.phase === 'question' ? 2600 + Math.random() * 1600 : 1350 + Math.random() * 800);
  }
}

setInterval(() => {
  const game = sharedGame();
  if (code && room && room.expires <= time()) {
    if (online.online && role() === 0) online.expire(code, room).catch(() => {});
    clearLobby();
    notify('Die Lobby ist abgelaufen.', true);
    return;
  }
  if (!game || page !== 'battle' || game.phase !== 'question') return;
  const remaining = Math.max(0, Math.ceil((game.deadline - time()) / 1000));
  const timer = document.querySelector('#timer');
  if (timer) { timer.textContent = remaining + ' s'; timer.classList.toggle('urgent', remaining <= 5); }
  if (!remaining) move('timeout');
}, 250);

function homePage() {
  const links = [
    ['Fremdwörter lernen','learn'], ['Spielanleitung','help'],
    ['Lehrermodus','teacher'], ['Einstellungen','settings']
  ];
  return el('div', {className:'home-shell'},
    el('section', {className:'home-intro'},
      el('div', {className:'hero-mark', ariaHidden:'true'}, el('img', {src:'./assets/radar.svg', alt:''})),
      el('div', {className:'kicker'}, 'DEUTSCH · LERNSPIEL'),
      el('h1', {}, 'WörterFlotte'),
      el('p', {}, 'Schiffe versenken – allein oder zu zweit. Mit Aufgaben oder im klassischen Modus.'),
      el('div', {className:'home-play'},
        button('Lobby erstellen', () => show('create'), {className:'primary'}),
        button('Lobby beitreten', () => show('join')),
        button('Einzelspieler', () => show('solo'))),
      resume ? button('Partie fortsetzen', guarded(async () => {
        const mp = await network();
        await mp.resume(resume.code);
        attachRoom(resume.code);
      }), {className:'ghost home-resume'}) : null),
    el('nav', {className:'home-links', ariaLabel:'Weitere Funktionen'},
      links.map(([label, target]) => button(label, () => openPage(target), {className:'ghost'}))),
    el('footer', {}, 'KlassenDeck · Lernspiele'));
}

function openPage(target) {
  if (target === 'learn') learnFilter = undefined;
  show(target);
}

function configurePage(solo) {
  const opts = {...selection};
  const form = el('form');
  const name = el('input', {name:'name', required:true, maxLength:20, autocomplete:'nickname',
    placeholder: solo ? 'Kapitän' : 'Dein Spitzname', value:opts.name});
  if (solo && !name.value) name.value = 'Kapitän';
  const size = select({6:'6 × 6',8:'8 × 8',10:'10 × 10'}, opts.size, {name:'size'});
  const count = select({2:'2 Schiffe',3:'3 Schiffe',4:'4 Schiffe',5:'5 Schiffe'}, opts.count, {name:'count'});
  const limit = select({15:'15 Sekunden',25:'25 Sekunden',45:'45 Sekunden',90:'90 Sekunden'}, opts.time, {name:'time'});
  const mode = select(modes, opts.mode, {name:'mode', onChange: () => {
    if (mode.value === 'quick') { size.value = '6'; count.value = '2'; limit.value = '15'; }
    updateModeFields();
  }});
  const level = select(levels, opts.level, {name:'level'});
  const ai = select(levels, opts.ai, {name:'ai'});
  const special = el('input', {type:'checkbox', checked:opts.special});
  const custom = el('input', {type:'checkbox', checked:opts.custom});
  const levelField = field('Aufgaben-Schwierigkeit', level);
  const timeField = field('Zeit pro Aufgabe', limit);
  const specialField = el('label', {className:'check'}, special, ' Spezialfähigkeiten');
  const customField = el('label', {className:'check'}, custom, ' Lokalen Lehrerkatalog verwenden');
  function updateModeFields() {
    const plain = mode.value === 'plain';
    levelField.hidden = timeField.hidden = specialField.hidden = plain;
    customField.hidden = plain || subjectModes.includes(mode.value);
  }
  updateModeFields();
  form.append(el('div', {className:'form-grid'}, field('Spielername', name), field('Spielmodus', mode),
    levelField, field('Spielfeldgröße', size), timeField, field('Flotte', count),
    solo ? field('Computergegner', ai) : null),
  row(specialField,customField),
  row(el('button', {type:'submit', className:'primary'}, solo ? 'Zur Schiffsplatzierung' : 'Lobby erstellen'), backLink(goHome)));
  form.addEventListener('submit', guarded(async () => {
    const settings = {name:checkName(name.value), mode:mode.value, level:+level.value, size:+size.value,
      time:+limit.value, count:+count.value, special:mode.value !== 'plain' && special.checked, ai:+ai.value};
    selection = {...settings, custom:custom.checked};
    const questions = !customField.hidden && custom.checked ? savedCatalog() : catalog;
    prepare(settings, questions);
    try { store('options', selection); } catch { /* Einstellungen gelten für diese Sitzung. */ }
    resetPlacement();
    if (solo) {
      local = {id:seed(), config:settings, catalog:questions};
      show('setup');
    } else {
      const mp = await network();
      attachRoom(await mp.create(settings, questions));
    }
  }));
  return section(solo ? 'Einzelspieler' : 'Lobby erstellen',
    !solo ? el('p', {className:'muted'}, 'Erstelle einen Raum und teile den sechsstelligen Code. Lass deinen Browser während der Partie geöffnet.') : null,
    form);
}

function checkName(input) {
  const name = input.normalize('NFC').trim().replace(/\s+/gu, ' ');
  if (!/^[A-Za-zÄÖÜäöüß0-9][A-Za-zÄÖÜäöüß0-9 ._'-]{0,19}$/.test(name)) {
    throw Error('Der Name braucht 1 bis 20 Zeichen. Erlaubt sind Buchstaben, Zahlen, Leerzeichen, Punkt, Bindestrich, Unterstrich und Apostroph.');
  }
  return name;
}

function joinPage() {
  const name = el('input', {required:true,maxLength:20,autocomplete:'nickname',placeholder:'Dein Spitzname',value:selection.name});
  const id = el('input', {required:true,autocapitalize:'characters',spellcheck:false,placeholder:'AB7K3P',
    value:validCode(initialCode) ? initialCode : '', autocomplete:'off', enterKeyHint:'go'});
  const joinStatus = el('p', {className:'notice', role:'status', hidden:true});
  return section('Lobby beitreten', el('p', {className:'muted'}, 'Gib den Raumcode des Gastgebers ein oder öffne dessen Einladungslink.'),
    el('form', {onSubmit:guarded(async () => {
      const nickname = checkName(name.value);
      const inviteCode = roomCode(id.value);
      joinStatus.hidden = false;
      if (!inviteCode) {
        joinStatus.textContent = 'Gib den sechsstelligen Raumcode ein oder füge den Einladungslink ein.';
        id.focus();
        return;
      }
      id.value = inviteCode;
      joinStatus.textContent = 'Verbindung zu Raum ' + inviteCode + ' wird aufgebaut …';
      try {
        const mp = await network();
        await mp.join(inviteCode, nickname);
      } catch (error) {
        joinStatus.textContent = error.message || 'Die Lobby ist zurzeit nicht erreichbar.';
        return;
      }
      selection.name = nickname;
      try { store('options', selection); } catch { /* Name gilt für diese Sitzung. */ }
      attachRoom(inviteCode);
      sound('join');
    })}, el('div', {className:'form-grid'}, field('Spielername', name), field('Raumcode oder Einladungslink', id)), joinStatus,
    row(el('button', {type:'submit', className:'primary'}, 'Beitreten'), backLink(goHome))));
}

function inviteURL() {
  const url = new URL('./', location.href);
  url.searchParams.set('lobby', code);
  return url.href;
}

let qrModule;
function invite() {
  const url = inviteURL();
  const link = el('input', {readOnly:true, value:url, onFocus:event => event.currentTarget.select()});
  const canvas = el('canvas', {className:'qr-code', width:128, height:128, role:'img', ariaLabel:'QR-Code zur Lobby'});
  const qrStatus = el('span', {className:'muted'}, 'QR-Code lädt …');
  qrModule ||= new Promise((resolve, reject) => {
    const script = el('script', {src:'./js/vendor/qrcode.js',
      onLoad:() => typeof window.qrcode === 'function' ? resolve(window.qrcode) : reject(Error('QR-Modul fehlt.')),
      onError:() => reject(Error('QR-Modul nicht erreichbar.'))});
    document.head.append(script);
  }).catch(error => { qrModule = null; throw error; });
  qrModule.then(makeCode => {
    const qr = makeCode(0, 'M');
    qr.addData(url);
    qr.make();
    const count = qr.getModuleCount();
    const scale = Math.max(2, Math.floor(200 / (count + 8)));
    canvas.width = canvas.height = (count + 8) * scale;
    const context = canvas.getContext('2d');
    context.fillStyle = '#fff';
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.fillStyle = '#092238';
    for (let y = 0; y < count; y++) {
      for (let x = 0; x < count; x++) {
        if (qr.isDark(y, x)) context.fillRect((x + 4) * scale, (y + 4) * scale, scale, scale);
      }
    }
    qrStatus.remove();
  }).catch(() => { canvas.hidden = true; qrStatus.textContent = 'QR-Code gerade nicht verfügbar.'; });
  return el('div', {className:'invite'}, el('div', {}, el('span', {className:'muted'}, 'Raumcode'),
    el('strong', {className:'lobby-code'}, code), field('Einladungslink', link),
    button('Link kopieren', guarded(async () => {
      link.select();
      if (navigator.clipboard) await navigator.clipboard.writeText(url);
      else if (!document.execCommand('copy')) throw Error('Der Link ist markiert und kann manuell kopiert werden.');
      notify('Einladungslink kopiert.');
    }), {className:'small'})), el('div', {}, canvas, qrStatus));
}

function leaveButton() {
  return button(role() === 0 ? 'Lobby auflösen' : 'Lobby verlassen', guarded(async () => {
    if (!room) { clearLobby(); return; }
    if (!online.online) throw Error('Die Verbindung fehlt. Über das Hauptmenü kannst du die Lobby später fortsetzen.');
    const current = room;
    await online.leave(current);
    if (code) clearLobby();
  }), {className:'ghost'});
}

function roomPage() {
  if (!room) return section('Lobby', el('p', {}, roomError || 'Lobby wird geladen …'), backLink(goHome));
  const player = role() === 0 ? room.host : room.guest;
  const waiting = room.stage === 'waiting';
  const players = [room.host, room.guest].map((person, index) => el('div', {className:'player-card'},
    el('span', {className:'muted'}, index === 0 ? 'Gastgeber' : 'Zweiter Spieler'),
    el('strong', {}, person?.name || 'Wartet auf Beitritt'),
    person ? el('span', {className:'presence', id:'presence-' + person.uid}) : null,
    person ? el('span', {}, person.ready ? 'Bereit' : 'Nicht bereit') : null));
  return section('Online-Lobby', el('p', {id:'reconnecting', className:'notice', hidden:true}, 'Verbindung unterbrochen. Die Lobby bleibt gespeichert.'),
    el('p', {className:'muted'}, modes[room.config.mode] + ' · ' + levels[room.config.level] + ' · ' +
      room.config.size + ' × ' + room.config.size + ' · ' + room.config.time + ' s'),
    el('div', {className:'players'}, players), waiting ? invite() : null,
    row(waiting ? button(player.ready ? 'Bereitschaft zurücknehmen' : 'Bereit', guarded(async () => {
      if (!online.online) throw Error('Warte, bis die Verbindung wiederhergestellt ist.');
      await online.ready(room, !player.ready);
    }), {className:'primary'}) : button('Ergebnis anzeigen', () => { showingRoom = false; show('battle'); }),
    waiting && role() === 0 ? button('Spiel starten', guarded(async () => {
      if (!online.online) throw Error('Warte, bis die Verbindung wiederhergestellt ist.');
      await online.start(room);
    }), {disabled:!(room.host.ready && room.guest?.ready)}) : null,
    !waiting ? rematchButton() : null, leaveButton(), backLink(goHome)));
}

function place(cell) {
  const size = config().size;
  if (selected < 0) return;
  const cells = placement(size, cell, specs[selected].length, vertical, board.filter((_, index) => index !== selected));
  if (!cells) {
    render();
    notify('Das Schiff würde überlappen oder aus dem Raster ragen.', true);
    return;
  }
  board[selected] = {...specs[selected], cells};
  selected = specs.findIndex((_, index) => !board[index]);
  setupFocus = cell;
  placementFlash = cells;
  render();
  document.querySelector('[data-cell="' + cell + '"]')?.focus({preventScroll:true});
}

function grid(title, boardSize, options = {}) {
  const {ships = [], shots = {}, interactive = false, handler, setup = false, impact, incoming, scan, side, subtitle, aimCell, toolbar} = options;
  const gridNode = el('div', {className:'board-grid'});
  gridNode.style.setProperty('--size', boardSize);
  const own = hullTiles(ships, boardSize);
  gridNode.append(el('span', {className:'axis'}, ''));
  for (let column = 0; column < boardSize; column++) gridNode.append(el('span', {className:'axis'}, column + 1));
  for (let line = 0; line < boardSize; line++) {
    gridNode.append(el('span', {className:'axis'}, String.fromCharCode(65 + line)));
    for (let column = 0; column < boardSize; column++) {
      const index = line * boardSize + column;
      const shot = shots[index];
      const details = {hit:'Treffer',miss:'Fehlschuss',sunk:'Versenkt'}[shot] || (own.has(index) ? 'Eigenes Schiff' : 'Wasser');
      const tile = own.get(index);
      const className = ['cell', shot || (tile ? 'ship' : 'sea'),
        index === incoming ? (scan ? 'radar-target' : 'incoming') : '',
        index === impact ? 'impact' : '', setup && index === setupFocus ? 'selected-cell' : '',
        setup && placementFlash.includes(index) ? 'placed-flash' : '',
        index === aimCell ? 'aim-cell' : ''].join(' ');
      const props = {className, 'data-cell':index, ariaLabel:coordinates(index, boardSize) + ' · ' + details};
      if (interactive && !setup && !shot) props.ariaPressed = String(index === aimCell);
      const content = [
        tile ? el('span', {className:'hull ' + tile.direction + ' ' + tile.part + (tile.cabin ? ' cabin' : ''), ariaHidden:'true'}) : null,
        el('span', {className:'cell-mark', ariaHidden:'true'}, shot ? {hit:'×', miss:'•', sunk:'✦'}[shot] : tile?.letter || (index === aimCell ? '⊕' : '')),
        index === incoming && !scan ? el('span', {className:'projectile', ariaHidden:'true'}) : null
      ];
      gridNode.append(interactive && !shot ? button(content, () => handler(index), props) : el('div', {...props, role:'img'}, content));
    }
  }
  return el('section', {className:'board-panel' + (side ? ' side-' + side : '') + (interactive && !setup ? ' board-active' : '')},
    el('div', {className:'board-heading'}, el('h3', {}, title), subtitle ? el('span', {}, subtitle) : null), toolbar, gridNode);
}

let drag;
function previewPlacement(event) {
  const grid = document.querySelector('.setup-layout .board-grid');
  if (!grid) return;
  for (const cell of grid.querySelectorAll('.drop-preview,.drop-invalid')) cell.classList.remove('drop-preview','drop-invalid');
  const target = document.elementFromPoint(event.clientX,event.clientY)?.closest('button[data-cell]');
  drag.target = target && grid.contains(target) ? Number(target.dataset.cell) : null;
  if (drag.target === null) return;
  const cells = placement(config().size,drag.target,specs[drag.index].length,vertical,board.filter((_,index) => index !== drag.index));
  for (const cell of cells || [drag.target]) {
    grid.querySelector('[data-cell="' + cell + '"]')?.classList.add(cells ? 'drop-preview' : 'drop-invalid');
  }
}

window.addEventListener('pointermove', event => {
  if (!drag || drag.pointer !== event.pointerId) return;
  if (Math.hypot(event.clientX - drag.x,event.clientY - drag.y) < 6 && !drag.moved) return;
  drag.moved = true;
  previewPlacement(event);
});
window.addEventListener('pointerup', event => {
  if (!drag || drag.pointer !== event.pointerId) return;
  if (drag.moved) previewPlacement(event);
  const current = drag;
  drag = null;
  if (!current.moved) return;
  event.preventDefault();
  selected = current.index;
  if (current.target !== null) place(current.target);
  else render();
});
window.addEventListener('pointercancel', event => {
  if (!drag || drag.pointer !== event.pointerId) return;
  drag = null;
  document.querySelectorAll('.drop-preview,.drop-invalid').forEach(cell => cell.classList.remove('drop-preview','drop-invalid'));
});

function setupPage() {
  const settings = config();
  const locked = Boolean(code && (role() === 0 ? room.host.placed : room.guest.placed));
  const complete = specs.every((_, index) => Boolean(board[index]));
  const opponentPlaced = Boolean(code && (role() === 0 ? room.guest?.placed : room.host.placed));
  const fleet = specs.map((spec, index) => button(el('span', {},
    el('strong', {}, spec.name),
    el('span', {className:'ship-sample', ariaHidden:'true'}, Array.from({length:spec.length}, () => el('i'))),
    el('small', {}, spec.length + ' Felder' + (board[index] ? ' · platziert' : ''))), () => {
    selected = index;
    render();
    document.querySelector('[data-ship="' + index + '"]')?.focus({preventScroll:true});
  }, {
    className:'ship-option' + (selected === index ? ' selected' : ''),
    disabled:locked, 'data-ship':index, ariaPressed:String(selected === index),
    onPointerDown:event => {
      if (!locked && event.isPrimary && event.button === 0) {
        drag = {index, pointer:event.pointerId, x:event.clientX, y:event.clientY, moved:false,target:null};
        event.currentTarget.setPointerCapture?.(event.pointerId);
      }
    }
  }));
  return section('Flotte positionieren',
    el('p', {className:'muted'}, locked ? 'Deine Flotte ist startklar. Warte auf die andere Flotte.' :
      'Zieh links ein Schiff ins Raster. Du kannst es auch antippen und danach ein Startfeld wählen.'),
    code ? el('p', {className:'muted'}, names()[1 - role()] + (opponentPlaced ? ' ist bereit.' : ' platziert die Flotte.')) : null,
    code ? el('p', {id:'reconnecting', className:'notice', hidden:true}, 'Offline. Die Partie wird nach dem Verbinden fortgesetzt.') : null,
    locked ? el('div', {className:'fleet-confirmed', role:'status'}, el('span', {ariaHidden:'true'}, '✓'), 'Flotte abgegeben') : null,
    el('div', {className:'setup-layout'},
      el('div', {className:'setup-controls'}, el('h3', {}, 'Schiffe'), el('div', {className:'fleet'}, fleet),
        row(button(vertical ? 'Drehen · senkrecht' : 'Drehen · waagerecht', () => {
          vertical = !vertical;
          render();
          document.querySelector('#rotate')?.focus({preventScroll:true});
        }, {disabled:locked, id:'rotate'}),
        button('Zufällig', () => { board = randomFleet(settings.size, specs); selected = -1; setupFocus = null; placementFlash = board.flatMap(ship => ship.cells); render(); }, {disabled:locked}),
        button('Zurücksetzen', () => { resetPlacement(); render(); }, {disabled:locked})),
        button(locked ? 'Flotte bereit' : 'Flotte bestätigen', guarded(async () => {
          if (code) {
            if (!online.online) throw Error('Warte, bis die Verbindung wiederhergestellt ist.');
            store(boardKey(), board);
            if (await online.lock(room)) sound('right');
            else throw Error('Die Flotte konnte nicht bestätigt werden. Prüfe die Verbindung und versuche es erneut.');
          } else {
            enemy = randomFleet(settings.size, specs);
            sound('right');
            local.game = initialGame(settings, seed(), Date.now());
            feedback = null;
            show('battle');
            observe();
            schedule();
          }
        }), {className:'primary', disabled:locked || !complete})),
      grid('Deine Flotte', settings.size, {ships:board, interactive:!locked, handler:place, setup:true, side:'mine', subtitle:names()[role()]})),
    row(code ? leaveButton() : null, backLink(goHome)));
}

function questionBlock(question, onAnswer, header = []) {
  const input = el('input', {required:true, maxLength:260, placeholder:'Deine Antwort', autocomplete:'off',
    autocapitalize:'off', spellcheck:false, inputMode:question.type === 'math' ? 'numeric' : 'text', enterKeyHint:'go', 'aria-label':'Deine Antwort'});
  return el('div', {className:'question'},
    row(el('span', {className:'kicker'}, types[question.type]), header),
    el('h3', {}, question.prompt),
    question.options.length
      ? el('div', {className:'options'}, question.options.map(option => button(option, () => onAnswer(option))))
      : el('form', {className:'answer-form', onSubmit:event => {
        event.preventDefault();
        if (input.value.trim()) onAnswer(input.value);
      }}, input, el('button', {type:'submit', className:'primary'}, 'Antwort prüfen')));
}

function powerBar(game) {
  const self = game.p[role()];
  if (!config().special) return null;
  const consumed = game.usedPower === game.index;
  const questions = game.phase === 'question' && game.turn === role();
  const targeting = game.phase === 'target' && game.turn === role() && !consumed && game.remaining === 1;
  const multiple = questions && getQuestion(pool, game.seed, game.index).options.length >= 4;
  return el('div', {className:'powers'}, el('span', {className:'muted'}, 'Spezialfähigkeiten · ' + self.stats.credits + ' Ladungen'),
    row(Object.entries(powers).map(([id, label]) => button(label, () => move('power', {power:id}), {
      className:'small', disabled:!self.stats.credits || (id === 'joker' ? !multiple || game.joker : !targeting || (id === 'shield' && self.shield))
    }))), self.shield ? el('small', {}, 'Dein Schutzschild ist aktiv.') : null);
}

function battlePage() {
  const game = sharedGame();
  if (game.phase === 'over' && performance.now() >= resultsAfter) return resultsPage(game);
  const settings = config();
  const mine = role();
  const ownTurn = game.turn === mine;
  const self = game.p[mine];
  const other = game.p[1 - mine];
  const labels = names();
  const stats = summary(game, mine);
  const timer = Math.max(0, Math.ceil((game.deadline - time()) / 1000));
  const activity = turnDetails(game,mine,labels,settings.size);
  const target = game.phase === 'pending' ? game.pending.cell : undefined;
  const scan = game.pending?.power === 'radar';
  const timerLabel = () => el('span', {id:'timer', className:'timer' + (timer <= 5 ? ' urgent' : '')}, timer + ' s');
  const question = game.phase === 'question' ? getQuestion(pool, game.seed, game.index, game.joker) : null;
  const canAim = ownTurn && game.phase === 'target';
  const aimedCell = canAim && aim !== null && cellAvailable(game,settings,aim) ? aim : null;
  const shotHint = canAim ? aimedCell === null ? 'Zielfeld antippen' : 'Ziel ' + coordinates(aimedCell,settings.size) : '';
  const shotToolbar = el('div', {className:'shot-toolbar'},
    el('span', {role:'status'}, shotHint),
    button('Schießen', () => {
      if (aimedCell === null || sharedGame()?.revision !== game.revision || moveBusy) return;
      sound('fire');
      move('fire', {cell:aimedCell});
    }, {className:'primary fire-button', hidden:!canAim, disabled:aimedCell === null}));
  const questionKey = (room ? room.instance + '/' + room.round : String(local.id)) + '/' + game.index;
  const questionHidden = dismissedQuestion === questionKey;
  function toggleQuestion(showQuestion) {
    dismissedQuestion = showQuestion ? null : questionKey;
    render();
  }
  const fullQuestion = question ? el('section', {hidden:questionHidden, className:'question-screen ' + (ownTurn ? 'question-own' : 'question-other'), ariaLabel:ownTurn ? 'Deine Aufgabe' : 'Aufgabe der anderen Person'},
    el('div', {className:'question-screen-inner'},
      el('div', {className:'question-screen-heading'}, el('span', {className:'question-emblem', ariaHidden:'true'}, '?'),
        el('div', {}, el('span', {className:'kicker'}, modes[settings.mode]),
          el('h2', {}, ownTurn ? 'Du bist dran!' : labels[1 - mine] + ' ist dran!'))),
      question && ownTurn ? questionBlock(question, value => move('answer', {value}), timerLabel()) :
          question ? el('div', {className:'question watching-question'},
            row(el('span', {className:'kicker'}, 'Frage an ' + labels[1 - mine]), timerLabel()),
            el('h3', {}, question.prompt),
            question.options.length ? el('ul', {className:'watching-options'}, question.options.map(option => el('li', {}, option))) :
              el('p', {className:'muted'}, 'Die Antwort wird eingetippt.')) : null,
      powerBar(game),
      button('Spielfeld ansehen', () => toggleQuestion(false), {className:'ghost question-exit'}))) : null;
  return el('div', {className:'battle'},
    fullQuestion,
    el('div', {className:'battle-top'}, el('span', {className:'kicker'}, modes[settings.mode])),
    el('div', {className:'turn-banner ' + (ownTurn ? 'turn-own' : 'turn-other'), role:'status'},
      el('div', {className:'turn-players'}, labels.map((_, seat) => {
        const player = seat === 0 ? mine : 1 - mine;
        const active = player === game.turn && game.phase !== 'over';
        return el('div', {className:'turn-player' + (active ? ' is-active' : ''), ariaCurrent:active ? 'true' : null},
          el('span', {className:'turn-player-name'}, seat === 0 ? 'DU · ' + labels[player] : labels[player]),
          active ? el('span', {className:'turn-indicator'}, 'Am Zug') : null);
      })),
      el('div', {className:'turn-instruction'}, el('strong', {}, activity.title), el('span', {}, activity.instruction),
        question && questionHidden ? button('Frage öffnen', () => toggleQuestion(true), {className:'small'}) : null)),
    code ? el('p', {id:'reconnecting', className:'notice', hidden:true}, 'Verbindung unterbrochen. Online-Aktionen werden nach der Wiederverbindung freigegeben.') : null,
    code && !board.length ? el('p', {className:'notice'}, 'Deine Flotte fehlt im lokalen Speicher. Öffne die Partie auf dem Gerät, auf dem du sie platziert hast.') : null,
    el('div', {className:'combat-layout'},
      el('div', {className:'boards'},
        grid('Deine Flotte', settings.size, {side:'mine', subtitle:labels[mine], ships:board, shots:other.shots,
          incoming:ownTurn ? undefined : target, scan, impact:feedback?.actor !== mine ? feedback?.cell : undefined}),
        grid('Gegnerische Flotte', settings.size, {side:'enemy', subtitle:labels[1 - mine], ships:self.wrecks, shots:self.shots,
          incoming:ownTurn ? target : undefined, scan, impact:feedback?.actor === mine ? feedback?.cell : undefined,
          interactive:canAim, aimCell:aimedCell, toolbar:shotToolbar, handler:cell => {
            if (!cellAvailable(game,settings,cell)) return;
            aim = cell;
            render();
            document.querySelector('.side-enemy button[data-cell="' + cell + '"]')?.focus({preventScroll:true});
          }})),
      el('aside', {className:'combat-controls'},
        feedback
          ? el('div', {className:'battle-feedback ' + feedback.kind}, feedback.actor === mine ? feedback.label : feedback.kind === 'right' ? labels[1 - mine] + ' hat richtig geantwortet.' :
            ['wrong','timeout'].includes(feedback.kind) ? labels[1 - mine] + ' hat keine richtige Antwort abgegeben. ' + feedback.label : feedback.label) : null,
        self.scan ? el('p', {className:'muted'}, 'Letzter Scan um ' + coordinates(self.scan.cell, settings.size) + ': ' + self.scan.count + ' ungetroffene Schiffsteile.') : null,
        question ? null : powerBar(game))),
    el('div', {className:'metrics'},
      ['Eigene Schiffe ' + (settings.count - other.stats.sunk), 'Gegnerische Schiffe ' + (settings.count - self.stats.sunk),
        'Richtig ' + stats.right, 'Falsch ' + stats.wrong, 'Trefferquote ' + stats.accuracy + '%',
        'Ø Antwortzeit ' + stats.average.toFixed(1).replace('.', ',') + ' s'].map(item => el('span', {}, item))),
    row(code ? leaveButton() : null, backLink(goHome)));
}

function rematchButton() {
  const player = code && (role() === 0 ? room.host : room.guest);
  return button(player?.again ? 'Warte auf Revanche …' : 'Revanche', guarded(async () => {
    if (code) {
      if (!online.online) throw Error('Warte, bis die Verbindung wiederhergestellt ist.');
      await online.rematch(room);
    } else {
      local = {...local, id:seed(), game:null};
      resetPlacement();
      show('setup');
    }
  }), {className:'primary', disabled:Boolean(player?.again)});
}

function resultsPage(game) {
  const labels = names();
  const won = role() === game.winner;
  const stats = summary(game, role());
  const duration = Math.max(0, Math.round((game.finished - game.started) / 1000));
  const keys = {right:'Richtige Antworten', wrong:'Falsche Antworten', sunk:'Versenkte Schiffe',
    best:'Längste richtige Serie', points:'Punkte'};
  return section(won ? 'Sieg!' : 'Niederlage',
    el('p', {}, labels[game.winner] + ' gewinnt gegen ' + labels[1 - game.winner] + '. Spieldauer ' +
      Math.floor(duration / 60) + ' min ' + duration % 60 + ' s.'),
    el('div', {className:'score-grid'}, labels.map((name, index) => {
      const result = summary(game, index);
      return el('article', {className:'player-card'}, el('h3', {}, name),
        el('dl', {}, Object.entries(keys).map(([key, title]) => [el('dt', {}, title), el('dd', {}, result[key])]),
          el('dt', {}, 'Trefferquote'), el('dd', {}, result.accuracy + '%'),
          el('dt', {}, 'Ø Antwortzeit'), el('dd', {}, result.average.toFixed(1).replace('.', ',') + ' s')));
    })),
    config().mode !== 'plain' ? el('h3', {}, 'Deine Aufgaben zum Wiederholen') : null,
    stats.errors.length ? el('ul', {className:'error-list'}, stats.errors.map(item =>
      el('li', {}, el('strong', {}, item.word), el('span', {}, item.prompt), el('span', {}, 'Richtige Lösung: ' + item.answer))))
      : config().mode !== 'plain' ? el('p', {className:'muted'}, 'Alle beantworteten Aufgaben waren richtig.') : null,
    row(rematchButton(), button('Neue Partie', () => {
      const target = code ? 'play' : 'solo';
      goHome();
      show(target);
    }), code ? button('Zurück zur Lobby', () => { showingRoom = true; show('room'); }) : null,
    stats.errors.length && !subjectModes.includes(config().mode) ? button('Fehler wiederholen', () => {
      learnFilter = {words: stats.errors.map(item => item.word), catalog:activeCatalog, fromBattle:true};
      show('learn');
    }) : null, backLink(goHome)));
}

function helpPage() {
  return section('Spielanleitung', button('Mitmach-Tutorial starten', () => show('tutorial'), {className:'primary'}), el('ol', {className:'help-list'},
    el('li', {}, 'Erstelle eine Lobby und teile Code oder QR-Link. Beide melden sich bereit und der Gastgeber startet. Im Einzelspieler kannst du direkt beginnen.'),
    el('li', {}, 'Platziere deine Schiffe. Du kannst sie drehen, automatisch verteilen oder einzeln antippen und ziehen.'),
    el('li', {}, 'In einem Lernmodus löst du vor jedem regulären Schuss eine Aufgabe. Bei einer falschen Antwort oder nach Ablauf der Zeit wechselt der Zug. Im Modus ohne Fragen kannst du sofort zielen.'),
    el('li', {}, 'Wähle ein freies gegnerisches Feld und tippe auf „Schießen“. Bei einem Treffer bleibst du dran. Bei einem Fehlschuss wechselt der Zug. Treffer sind rot, Fehlschüsse weiß und versenkte Schiffe orange. Wer die gegnerische Flotte zuerst versenkt, gewinnt.')),
    el('h3', {}, 'Spezialfähigkeiten'), el('p', {}, 'Wenn aktiviert, gibt es nach je drei richtigen Antworten in Folge eine Ladung (maximal zwei). Pro Zug ist eine Fähigkeit für die Zielphase möglich.'),
    el('ul', {className:'help-list'},
      el('li', {}, 'Radar meldet ungetroffene Schiffsteile in einem 3 × 3-Bereich. Ein regulärer Schuss bleibt.'),
      el('li', {}, 'Doppelschuss erlaubt zwei Schüsse. Der Luftangriff trifft ein Zielfeld samt direkten Nachbarfeldern.'),
      el('li', {}, 'Das Schutzschild blockiert den nächsten direkten Angriff oder Luftangriff.'),
      el('li', {}, 'Der Joker entfernt zwei falsche Antworten einer Frage mit vier Optionen.')), backLink(goHome));
}

function render() {
  if (!catalog) return;
  const pages = {
    home:homePage, create:() => configurePage(false), join:joinPage, solo:() => configurePage(true), room:roomPage,
    setup:setupPage, battle:battlePage, help:helpPage, tutorial:() => tutorialPage(finishTutorial), settings:() => soundsPage(goHome, updateSound),
    teacher:() => teacherPage(savedCatalog(), catalog, changed => {
      if (changed) selection = {...defaults, ...read('options', {})};
      goHome();
    }, notify),
    learn:() => learnPage(learnFilter?.catalog || savedCatalog(), learnFilter?.words, questionBlock, () => {
      if (learnFilter?.fromBattle && sharedGame()) show('battle');
      else goHome();
    }, Boolean(learnFilter?.fromBattle)),
    play:() => section('Spielen', row(button('Lobby erstellen', () => show('create'), {className:'primary'}),
      button('Lobby beitreten', () => show('join')), button('Einzelspieler', () => show('solo')), backLink(goHome)))
  };
  app.replaceChildren(pages[page]());
  if (code) updatePresence();
}

function updateSound() {
  mute.textContent = soundSettings.muted ? 'Ton aus' : 'Ton an';
  mute.setAttribute('aria-pressed', String(soundSettings.muted));
  try { store('sound', soundSettings); } catch { /* Einstellung gilt für diese Sitzung. */ }
}

document.addEventListener('click', event => { if (event.target.closest('button')) sound('click'); }, true);
document.querySelector('#home').addEventListener('click', () => page === 'tutorial' ? finishTutorial() : goHome());
mute.addEventListener('click', () => {
  soundSettings.muted = !soundSettings.muted;
  updateSound();
  if (page === 'settings') render();
});
window.addEventListener('online', updateStatus);
window.addEventListener('offline', updateStatus);
Object.assign(soundSettings, read('sound', {}));
let deckAppearance = 'system';
try { deckAppearance = localStorage.getItem('klassendeck.appearance') || 'system'; } catch {}
document.documentElement.dataset.theme = read('theme', ['light','dark','system'].includes(deckAppearance) ? deckAppearance : 'system');
updateSound();
updateStatus();

async function startApp() {
  try {
    const response = await fetch('./data/fremdwoerter.json');
    if (!response.ok) throw Error('Der Fremdwörterkatalog konnte nicht geladen werden.');
    catalog = validateCatalog(await response.json());
    show(validCode(initialCode) ? 'join' : read('tutorial-seen', false) ? 'home' : 'tutorial');
    if ('serviceWorker' in navigator) navigator.serviceWorker.register('./sw.js').catch(() => {});
  } catch (error) {
    app.replaceChildren(section('Wörterflotte konnte nicht starten', el('p', {},
      location.protocol === 'file:' ? 'Öffne das Spiel über einen lokalen Webserver oder GitHub Pages.' : error.message),
    button('Neu laden', () => location.reload())));
  }
}

startApp();
