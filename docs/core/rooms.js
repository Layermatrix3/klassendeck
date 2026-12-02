import {fleet, randomFleet} from './board.js';
import {accepts, getQuestion, normalize, shuffle} from './questions.js';
import {initialGame, transition} from './game.js';

export const POINTS = Object.freeze({answer:100,hit:50,sink:100});
const size = 6;
const roomLife = 8 * 60 * 60 * 1000;
const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const word = new Uint32Array(1);

function randomInt(max) {
  const cutoff = 2 ** 32 - (2 ** 32 % max);
  do { crypto.getRandomValues(word); } while (word[0] >= cutoff);
  return word[0] % max;
}

function token() {
  return Array.from(crypto.getRandomValues(new Uint8Array(24)),n=>n.toString(16).padStart(2,'0')).join('');
}

export function createRoomService() {
  const rooms = new Map();
  const clean = (value, limit=150) => String(value ?? '').trim().slice(0,limit);
  const fail = (status,message) => { throw Object.assign(new Error(message), {status}); };
  const publicQuestion = q => q && ({prompt:q.prompt,type:q.type,options:q.options, fraction:q.type === 'math' && q.answer.includes('/')});
  const solution = q => q && ({answer:q.answer,explanation:q.explanation});
  const active = p => Date.now() - p.seen < 12_000;


  function create(body) {
    const subject = clean(body.subject,20);
    const title = clean(body.title,80);
    const mode = ['quiz','fleet','plain','lesson'].includes(body.mode) ? body.mode : 'quiz';
    if (!['de','ma','en'].includes(subject) || !title) fail(400,'Wähle ein Fach und ein Spiel.');
    const pool = (Array.isArray(body.pool) ? body.pool : []).slice(0,150).map((q,i) => {
      const answer = clean(q.answer);
      const type = ['choice','text','math'].includes(q.type) ? q.type : 'text';
      const options = type === 'choice' ? [...new Set([answer,...(Array.isArray(q.options) ? q.options : []).map(value=>clean(value))])].filter(Boolean).slice(0,6) : [];
      return {id:clean(q.id,80) || String(i),type,prompt:clean(q.prompt,500),answer,options,explanation:clean(q.explanation,400),reduced:q.reduced === true,
        aliases:(Array.isArray(q.aliases) ? q.aliases : []).slice(0,10).map(value=>clean(value)).filter(Boolean)};
    }).filter(q => q.prompt && q.answer);
    if (!pool.length && !['plain','lesson'].includes(mode)) fail(400,'Für dieses Thema fehlt eine Aufgabe.');
    if (rooms.size >= 300) fail(503,'Der Spielserver ist ausgelastet.');
    let code;
    do { code = Array.from({length:5},()=>alphabet[randomInt(alphabet.length)]).join(''); } while (rooms.has(code));
    const room = {code,subject,title,mode,pool,host:token(),screen:token(),created:Date.now(),seed:randomInt(2**32),stage:'lobby',
      players:new Map(),showScores:false,rounds:[],pairs:[],stats:new Map(),seconds:Math.min(120,Math.max(10,Number(body.seconds)||30))};
    if (mode === 'lesson') {
      room.boardRevision = 0;
      room.board = null;
    }
    rooms.set(code,room);
    return {code,token:room.host,screen:room.screen};
  }

  function count(room, q, correct, value, round) {
    const tally = room.stats.get(q.id) || {q,right:0,total:0};
    tally.total++;
    tally.right += Number(correct);
    room.stats.set(q.id,tally);
    if (round && q.options.length) {
      const option = q.options.find(item => normalize(item) === normalize(value));
      if (option) round.answers.set(option,(round.answers.get(option)||0)+1);
    }
  }

  function openQuiz(room,questionId) {
    const index = room.rounds.length;
    const source = questionId ? room.pool.filter(q=>q.id===questionId) : room.pool;
    if (!source.length) fail(400,'Diese Aufgabe ist im Stundenraum nicht verfügbar.');
    const q = getQuestion(source,room.seed,index);
    room.rounds.push({q,votes:new Set(),answers:new Map(),correct:new Set(),right:0,scored:false});
    room.stage = 'open';
  }

  function awardRound(room) {
    const round = room.rounds.at(-1);
    if (!round || round.scored) return;
    for (const player of round.correct) player.points += POINTS.answer;
    round.scored = true;
  }

  function ranking(room) {
    const sorted = [...room.players.values()].sort((a,b)=>b.points-a.points || a.name.localeCompare(b.name,'de'));
    let rank = 0;
    return sorted.map(({name,points},index)=>{
      if (!index || points!==sorted[index-1].points) rank=index+1;
      return {name,points,rank};
    });
  }

  function shareBoard(room, payload) {
    if (!payload || typeof payload !== 'object') fail(400,'Wähle eine Folie für die Tafel.');
    const image = typeof payload.image === 'string' && payload.image.length <= 1_210_000 &&
      /^data:image\/(png|jpeg|webp|gif);base64,[A-Za-z0-9+/=]+$/.test(payload.image) ? payload.image : '';
    const ink = [];
    let pointsLeft = 12000;
    for (const stroke of (Array.isArray(payload.ink) ? payload.ink.slice(-300) : [])) {
      if (!stroke || !Array.isArray(stroke.points) || !pointsLeft) continue;
      const points = stroke.points.slice(0,pointsLeft).filter(point => Array.isArray(point) &&
        point.length === 2 && point.every(Number.isFinite)).map(point=>point.map(n=>Math.max(0,Math.min(1,n))));
      pointsLeft -= points.length;
      if (points.length) ink.push({points,erase:stroke.erase===true,
        color:/^#[0-9a-f]{6}$/i.test(stroke.color) ? stroke.color : '#245bc5',width:Math.min(30,Math.max(1,Number(stroke.width)||4))});
    }
    const q = room.pool.find(q=>q.id===payload.questionId);
    room.board = {id:clean(payload.id,80),title:clean(payload.title,100)||room.title,text:clean(payload.text,1400),image,ink,
      timerEnd:Math.min(Date.now()+15*60*1000,Math.max(0,Number(payload.timerEnd)||0)),
      question:q ? {prompt:q.prompt,options:getQuestion([q],room.seed,room.rounds.length).options} : null};
    room.boardRevision++;
  }

  function startFleet(room, assignments) {
    const players = [...room.players.values()].filter(active);
    if (players.length < 2) fail(409,'Für die Flotte müssen mindestens zwei Personen verbunden sein.');
    if (players.length % 2) fail(409,'Für Zweierteams ist eine gerade Zahl verbundener Personen nötig.');
    let teams;
    if (Array.isArray(assignments) && assignments.length) {
      const ids = new Set(players.map(p=>p.id));
      if (assignments.length * 2 !== ids.size || !assignments.every(pair => Array.isArray(pair) && pair.length === 2 && pair.every(id => ids.delete(id)))) {
        fail(400,'Ordne jede verbundene Person genau einem Paar zu.');
      }
      teams = assignments.map(pair=>pair.map(id=>players.find(p=>p.id===id)));
    } else {
      const mixed = shuffle(players);
      teams = Array.from({length:mixed.length/2},(_,i)=>mixed.slice(i*2,i*2+2));
    }
    room.config = {mode:room.mode === 'plain' ? 'plain' : 'learn',size,count:2,time:room.seconds,special:false};
    room.pairs = teams.map(players => ({players,boards:players.map(()=>randomFleet(size,fleet.slice(2,4))),game:initialGame(room.config,randomInt(2**32),Date.now())}));
    room.stage = 'playing';
  }

  function fleetAction(room,pair,actor,type,body={}) {
    const game = pair.game;
    const now = Date.now();
    if (type !== 'timeout' && body.revision !== game.revision) return;
    const quest = game.phase === 'question' && getQuestion(room.pool,game.seed,game.index);
    if (type === 'answer' && now >= game.deadline) type = 'timeout';
    let next = transition(game,room.config,room.pool,actor,{type,revision:game.revision,value:clean(body.value),cell:body.cell},now);
    if (!next) return;
    if (type === 'answer' || type === 'timeout') {
      const correct = next.event.kind === 'right';
      count(room,quest,correct);
      if (correct) pair.players[actor].points += POINTS.answer;
    }
    if (type === 'fire') {
      next = transition(next,room.config,room.pool,1-actor,{type:'resolve',revision:next.revision},now,pair.boards[1-actor]);
      if (next.event.kind === 'hit') pair.players[actor].points += POINTS.hit;
      if (next.event.kind === 'sunk') pair.players[actor].points += POINTS.hit + POINTS.sink;
    }
    pair.game = next;
    if (room.pairs.every(item=>item.game.phase === 'over')) room.stage = 'ended';
  }

  function tick(room) {
    if (room.stage !== 'playing') return;
    for (const pair of room.pairs) {
      if (pair.game.phase === 'question' && Date.now() >= pair.game.deadline) fleetAction(room,pair,pair.game.turn,'timeout');
    }
  }

  function view(room,role,player,knownBoard) {
    const {code,subject,title,mode,stage} = room;
    const base = {code,subject,title,mode,stage,connected:[...room.players.values()].filter(active).length};
    const round = room.rounds.at(-1);
    if (player) base.points = player.points;
    const scoresAvailable = ['revealed','ended'].includes(stage);
    if (scoresAvailable && (role === 'host' || room.showScores)) base.ranking = ranking(room);
    if (role === 'host') base.showScores = room.showScores;
    if (mode === 'lesson') {
      base.boardRevision = room.boardRevision;
      if (stage !== 'ended' && knownBoard !== String(room.boardRevision)) base.board = room.board;
      if (role === 'host') base.tasks = room.pool.map(({id,prompt})=>({id,prompt}));
    }
    if (role === 'host') {
      base.players = [...room.players.values()].filter(active).map(({id,name})=>({id,name}));
      base.results = [...room.stats.values()].sort((a,b)=>a.right/a.total-b.right/b.total).map(({q,right,total})=>({id:q.id,...publicQuestion(q),...solution(q),right,total}));
      base.total = room.pool.length;
    }
    if (round && (mode !== 'lesson' || ['open','closed','revealed'].includes(stage))) {
      base.number = room.rounds.length;
      base.responses = round.votes.size;
      if (role !== 'screen' || stage !== 'ended') base.question = publicQuestion(round.q);
      if (player) base.answered = round.votes.has(player.id);
      if (stage === 'revealed') {
        base.solution = solution(round.q);
        base.distribution = round.q.options.length ? round.q.options.map(label=>({label,count:round.answers.get(label)||0})) :
          [{label:'Richtig',count:round.right},{label:'Falsch',count:round.votes.size-round.right}];
      }
    }
    if (player && ['fleet','plain'].includes(mode)) {
      const pair = room.pairs.find(item=>item.players.includes(player));
      if (pair) {
        const me = pair.players.indexOf(player);
        const {game} = pair;
        const event = game.event && {...game.event,byYou:game.event.actor===me};
        if (event && event.actor !== me) { delete event.answer; delete event.explanation; }
        base.game = {size,revision:game.revision,phase:game.phase,myTurn:game.turn===me, opponent:pair.players[1-me].name,opponentPoints:pair.players[1-me].points,deadline:game.deadline,
          won:game.winner===me,event,shots:game.p[me].shots||{},incoming:game.p[1-me].shots||{},own:pair.boards[me],
          question:game.phase === 'question' && game.turn===me ? publicQuestion(getQuestion(room.pool,game.seed,game.index)) : null};
      }
    }
    return base;
  }


  function dispatch(rawCode, method, credential, body, knownBoard) {

    const room = rooms.get(rawCode?.toUpperCase());
    if (!room) fail(404,'Raumcode nicht gefunden. Prüfe den Code und versuche es erneut.');
    tick(room);
    
    const player = room.players.get(credential);
    const role = credential === room.host ? 'host' : credential === room.screen ? 'screen' : player ? 'player' : '';
    if (player) player.seen = Date.now();
    if (method === 'GET') {
      if (!role) fail(403,'Deine Verbindung ist abgelaufen. Tritt erneut bei.');
      return view(room,role,player,knownBoard);
    }
    if (method !== 'POST') fail(405,'Aktion nicht verfügbar.');
    if (!body || typeof body !== 'object' || Array.isArray(body)) fail(400,'Ungültige Anfrage.');
    if (body.action === 'join') {
      if (room.stage === 'ended') fail(410,'Diese Runde ist beendet.');
      if (player) return {token:credential,state:view(room,'player',player)};
      if (room.stage !== 'lobby' && room.mode !== 'lesson') fail(409,'Die Runde läuft bereits. Nutze zum Wiedereinstieg deinen ursprünglichen Browser.');
      const name = clean(body.name,30);
      if (!name) fail(400,'Gib einen Anzeigenamen oder ein Kürzel ein.');
      if ([...room.players.values()].some(p=>normalize(p.name)===normalize(name))) fail(409,'Dieses Kürzel ist schon vergeben. Wähle ein anderes.');
      if (room.players.size >= 100) fail(409,'Dieser Raum ist voll.');
      const key = token();
      const person = {id:token(),name,points:0,seen:Date.now()};
      room.players.set(key,person);
      return {token:key,state:view(room,'player',person)};
    }
    if (role === 'host') {
      if (body.action === 'start' && room.stage === 'lobby') {
        if (room.mode === 'quiz') openQuiz(room);
        else if (room.mode === 'lesson') {
          shareBoard(room,body.board);
          room.stage = 'teaching';
        } else startFleet(room,body.pairs);
      } else if (room.mode === 'lesson' && body.action === 'show' && ['teaching','closed','revealed'].includes(room.stage)) {
        if (body.board) shareBoard(room,body.board);
        if (room.stage === 'closed') awardRound(room);
        room.stage = 'teaching';
      } else if (room.mode === 'lesson' && body.action === 'ask' && ['teaching','revealed'].includes(room.stage) && typeof body.questionId === 'string' && body.questionId) {
        if (room.rounds.length >= 150) fail(409,'In dieser Stunde sind bereits 150 Aufgaben geöffnet worden.');
        openQuiz(room,body.questionId);
      } else if (body.action === 'close' && room.stage === 'open') room.stage = 'closed';
      else if (body.action === 'reveal' && room.stage === 'closed') {
        awardRound(room);
        room.stage = 'revealed';
      } else if (body.action === 'share-scores' && ['revealed','ended'].includes(room.stage)) {
        room.showScores = body.visible === true;
      }
      else if (body.action === 'next' && room.mode === 'quiz' && room.stage === 'revealed' && room.rounds.length < room.pool.length) openQuiz(room);
      else if (body.action === 'end') {
        if (['quiz','lesson'].includes(room.mode)) awardRound(room);
        room.stage = 'ended';
        if (room.mode === 'lesson') room.board = null;
      }
      else fail(409,'Diese Aktion ist gerade nicht verfügbar.');
    } else if (role === 'player' && ['quiz','lesson'].includes(room.mode) && body.action === 'answer' && room.stage === 'open') {
      const round = room.rounds.at(-1);
      const value = clean(body.value);
      if (body.number !== room.rounds.length || round.votes.has(player.id) || !value) fail(409,'Diese Antwort kann nicht mehr abgegeben werden.');
      if (round.q.options.length && !round.q.options.includes(value)) fail(400,'Wähle eine Antwort aus.');
      const right = accepts(round.q,value);
      count(room,round.q,right,value,round);
      round.right += Number(right);
      if (right) round.correct.add(player);
      round.votes.add(player.id);
    } else if (role === 'player' && room.stage === 'playing' && ['answer','fire'].includes(body.action)) {
      const pair = room.pairs.find(item=>item.players.includes(player));
      if (!pair) fail(409,'Dein Paar ist nicht verfügbar.');
      fleetAction(room,pair,pair.players.indexOf(player),body.action,body);
    } else fail(409,'Diese Aktion ist gerade nicht verfügbar.');
    return view(room,role,player);
  }

  function sweep() {
    for (const [code,room] of rooms) {
      if (room.created + roomLife < Date.now()) rooms.delete(code);
      else tick(room);
    }
  }

  return {create,dispatch,sweep,discard:code=>rooms.delete(code)};
}
