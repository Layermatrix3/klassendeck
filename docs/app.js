import {subjects,uid,examples} from './data.js?v=2';
import {accepts,fraction} from './core/questions.js';
import {coordinates} from './core/board.js';
import {POINTS} from './core/rooms.js?v=2';
import {e,icon,btn,opt,field,input,area,select,tag,brand,slideImage} from './ui.js';

const browserMode = document.documentElement.dataset.rooms === 'browser';
const appBase = new URL('./',import.meta.url);
const browserTransport = browserMode ? import('./browser-rooms.js?v=2') : null;
const app = document.querySelector('#app');
const dialog = document.querySelector('#dialog');
const toast = document.querySelector('#toast');
const storeKey = 'klassendeck-v1';
const read = (key,fallback=null)=>{try{return JSON.parse(localStorage.getItem(key)) ?? fallback;}catch{return fallback;}};
let data = read(storeKey);
let prefs = read('kd-prefs',{subject:'de',lessonId:'das',view:'board'});
const query = new URLSearchParams(location.search);
const hash = new URLSearchParams(location.hash.slice(1));
let joinCode = query.get('join') || '';
let page = query.has('screen') ? 'screen' : query.has('join') ? 'join' : query.has('start') ? 'home' : query.has('plan') ? 'board' : (['board','games','lesson-room'].includes(prefs.view)?prefs.view:'board');
let selectedSlide = '';
let gameConfig = {mode:'quiz',topic:'',seconds:30};
let host = read('kd-host');
let student = null;
let screen = query.has('screen') ? {code:query.get('screen'),token:hash.get('token')} : null;
let state = null;
let offline = '';
let net = null;
let pairs = {};
let lessonTask = '';
let phaseTime = 300;
let timerEnd = 0;
let pen = {color:'#245bc5',width:4,erase:false};
let storedInk = read('kd-ink',{});
let review = null;
let tutorial = 0;
let tutorialReturn = 'join';
let toastTimer;
let requestPending = false;
let pollScope = 0;
let feedbackUntil = 0;
let feedbackRevision = -1;
let lastSignature = '';
const moveChannel = typeof BroadcastChannel !== 'undefined' ? new BroadcastChannel('kd-slide-control') : null;
const projectionKey = 'kd-project-';
const screens = {board:'Tafel',games:'Spiele','lesson-room':'Live-Stunde'};
const nav = [['board','board'],['games','game']];
const lesson = ()=>data.lessons.find(l=>l.id===prefs.lessonId) || data.lessons[0];
const topics = (subject=prefs.subject)=>data.topics.filter(t=>t.subject===subject);
const subjectMark = id=>'<span class="subject-mark '+id+'">'+subjects[id].short+'</span>';
const subjectLabel = id=>subjectMark(id)+' '+subjects[id].name;
const teacherView = ()=>Boolean(screens[page]);
const isHostPage = ()=>page==='games' || page==='lesson-room' || page==='board' && Boolean(host?.lessonId);
const liveLesson = ()=>data.lessons.find(l=>l.id===host?.lessonId);
const roomPage = ()=>host?.lessonId?'lesson-room':'games';
function persist() {
  try { localStorage.setItem(storeKey,JSON.stringify(data)); return true; }
  catch { notify('Der lokale Speicher ist voll. Entferne ein Bild oder andere Inhalte und versuche es erneut.'); return false; }
}
function remember() { localStorage.setItem('kd-prefs',JSON.stringify(prefs)); }
function notify(text) {
  toast.textContent=text; toast.hidden=false;
  clearTimeout(toastTimer);
  toastTimer=setTimeout(()=>toast.hidden=true,3400);
}
function setPage(next) {
  if (next !== page) {
    pollScope++;
    offline='';
    lastSignature='';
    if (!['games','lesson-room','screen','live'].includes(next) && !(next==='board' && host?.lessonId)) state=null;
  }
  page=next;
  if ((teacherView() || next==='home') && joinCode) {
    joinCode='';
    history.replaceState(null,'',appBase);
  }
  if (teacherView()) { prefs.view=next; remember(); }
  render();
  window.scrollTo(0,0);
  void poll();
}
function head(title,subtitle='',actions='',label='') {
  return '<header class="page-head"><div>'+(label?'<div class="eyebrow">'+e(label)+'</div>':'')+'<h1>'+e(title)+'</h1>'+(subtitle?'<p>'+e(subtitle)+'</p>':'')+'</div><div class="row">'+actions+'</div></header>';
}
function filters() {
  return '<div class="filters"><div class="segments" role="group" aria-label="Fach">'+Object.keys(subjects).map(id=>'<button type="button" data-action="subject" data-id="'+id+'" aria-pressed="'+(prefs.subject===id)+'">'+subjectLabel(id)+'</button>').join('')+'</div></div>';
}
function shell(content) {
  const tabs=nav.map(([id,key])=>{
    const current=page===id || page==='lesson-room' && id==='board';
    return '<button type="button" class="workspace-tab" data-action="nav" data-id="'+id+'" '+(current?'aria-current="page"':'')+'>'+icon(key)+'<span>'+screens[id]+'</span></button>';
  }).join('');
  return '<div class="teaching-shell"><header class="masthead"><div class="masthead-inner">'+brand+
    '<nav aria-label="Arbeitsbereiche">'+tabs+'</nav><div class="masthead-actions">'+
    (host && page!==roomPage()?btn(host.lessonId?'Live-Stunde':'Spielraum','resume-room',{key:'play',style:'current-room'}):'')+
    btn('Beitreten','join',{key:'join',style:'masthead-join'})+'</div></div></header><main class="workspace">'+content+'</main></div>';
}
function stage(content) {
  return '<main class="standalone"><header class="row spread">'+brand+btn('Hilfe','help',{key:'help'})+'</header>'+content+'</main>';
}
function modal(title,content,submit,options='') {
  dialog.innerHTML='<div class="dialog-body"><div class="dialog-head"><h2>'+e(title)+'</h2>'+btn('','cancel',{key:'x',style:'square quiet'})+'</div><form class="stack" id="modal-form">'+content+'<p class="error" role="alert"></p><div class="form-actions">'+options+btn('Abbrechen','cancel',{style:'quiet'})+'<button class="btn primary" type="submit">'+e(typeof submit==='string'?submit:'Speichern')+'</button></div></form></div>';
  if (!dialog.open) dialog.showModal();
  return dialog.querySelector('form');
}
function onSave(form,fn) {
  form.onsubmit=async ev=>{
    ev.preventDefault();
    if (form.dataset.pending) return;
    form.dataset.pending='1';
    try {
      await fn(Object.fromEntries(new FormData(form)),form);
      if (dialog.contains(form)) dialog.close();
    } catch (error) {
      form.querySelector('.error').textContent=error.message;
    } finally { delete form.dataset.pending; }
  };
}
function editBoard(existing) {
  const f=modal(existing?'Tafel bearbeiten':'Neue Tafel',field('Titel',input('title',existing?.title,'required maxlength="100"'))+
    (existing?'':field('Fach',select('subject',Object.entries(subjects).map(([id,s])=>opt(id,s.name,prefs.subject)).join('')))));
  onSave(f,value=>{
    const title=value.title.trim();
    if (!title) throw Error('Gib der Tafel einen Titel.');
    if (existing) existing.title=title;
    else {
      const blank={id:uid(),title,subject:value.subject,topic:'',slides:[{id:uid(),title:'Tafelbild',text:''}]};
      data.lessons.unshift(blank);
      prefs.lessonId=blank.id;
      selectedSlide='';
      review=null;
      remember();
    }
    persist();
    render();
  });
}
function slide() {
  const slides=lesson()?.slides || [];
  return slides.find(s=>s.id===selectedSlide) || slides[0];
}
function safeSlide(s) {
  if (review) return {...review,ink:[]};
  const q=data.questions.find(q=>q.id===s?.question);
  return {title:s?.title||lesson()?.title||'Digitale Tafel',text:s?.text||'',image:s?.image||'',
    question:q && {prompt:q.prompt,options:q.options},ink:storedInk[s?.id]||[]};
}
function slideMarkup(s) {
  return '<div class="slide-content">'+(s.text?'<p>'+e(s.text)+'</p>':'')+slideImage(s.image)+(s.question?'<div class="stack"><h2 class="question">'+e(s.question.prompt)+'</h2>'+optionsDisplay(s.question.options)+'</div>':'')+'</div>';
}
function lessonSwitch() {
  return '<select class="control board-select" data-change="board-lesson" aria-label="Tafel auswählen">'+data.lessons.map(l=>opt(l.id,l.title,lesson()?.id)).join('')+'</select>';
}
function boardView() {
  const l=lesson(), s=slide();
  const content = review || s ? '<div class="card board-surface stack"><div class="row spread"><h2>'+e(review?.title||s.title)+'</h2><div class="row">'+(review?btn('Zurück zu den Folien','clear-review'):btn('Folie bearbeiten','edit-slide',{key:'pencil'}))+'</div></div>'+
    slideMarkup(safeSlide(s))+(review?'':'<div class="row toolbar" aria-label="Zeichenwerkzeuge"><label class="row small">Farbe <input type="color" data-change="pen-color" aria-label="Stiftfarbe" value="'+pen.color+'"></label><label class="row small">Stärke <select class="control" data-change="pen-width" aria-label="Stiftstärke">'+[2,4,8,14].map(n=>opt(n,n+' px',pen.width)).join('')+'</select></label>'+
    '<button class="btn '+(pen.erase?'soft':'')+'" data-action="eraser" aria-pressed="'+pen.erase+'">Radiergummi</button>'+btn('Rückgängig','undo-ink',{key:'undo'})+btn('Tafel leeren','clear-ink',{key:'trash',style:'danger'})+'</div><canvas class="ink" aria-label="Freie Schreibfläche für Finger und Stift"></canvas>')+'</div>' :
    '<div class="card empty">'+(l?'Füge eine Folie hinzu.':'Lege eine Tafel an, um loszulegen.')+'</div>';
  const shared=l && host?.lessonId===l.id;
  const actions=(s||review?btn('Präsentieren','present',{key:'board'}):'')+
    (shared&&!review?btn('Folie an Klasse senden','send-board',{key:'board',style:'primary'}):
      l?btn('Live-Stunde eröffnen','open-lesson-room',{key:'play',style:'primary'}):'');
  return head('Tafel','',actions)+'<div class="filters board-tools">'+
    (l?lessonSwitch()+btn('Umbenennen','rename-board',{key:'pencil',style:'quiet'}):'')+btn('Neue Tafel','new-board',{key:'plus'})+
    '</div><div class="board-layout"><aside class="card card-pad stack"><div class="row spread"><h2>Folien</h2>'+btn('Folie hinzufügen','new-slide',{key:'plus',disabled:!l})+'</div><div class="slides">'+(l?.slides||[]).map((item,i)=>'<button class="btn slide-option" data-action="select-slide" data-id="'+e(item.id)+'" aria-pressed="'+(s?.id===item.id&&!review)+'">'+(i+1)+' · '+e(item.title)+'</button>').join('')+'</div>'+
    (s && !review?'<div class="row">'+btn('','move-up',{key:'up',style:'square',disabled:l.slides[0]===s})+btn('','move-down',{key:'down',style:'square',disabled:l.slides.at(-1)===s})+'</div>':'')+'<div style="border-top:1px solid var(--line);padding-top:12px" class="stack"><div class="row spread"><strong>Tafel-Timer</strong><span class="timer" data-timer></span></div>'+select('duration',[60,120,180,300,600,900].map(n=>opt(n,n/60+' Min.',phaseTime)).join(''),'class="control" data-change="timer" aria-label="Timerdauer"')+'<div class="row">'+btn(timerEnd?'Neu starten':'Starten','timer-play',{key:'clock'})+(timerEnd?btn('Stoppen','timer-stop'): '')+'</div></div></aside>'+content+'</div>';
}
function editSlide(s) {
  const l=lesson();
  if (!l) return;
  const bySubject=data.questions.filter(q=>topics(l.subject).some(t=>t.id===q.topic));
  const f=modal(s?'Folie bearbeiten':'Folie hinzufügen',field('Überschrift',input('title',s?.title,'required maxlength="100"'))+
    field('Text',area('text',s?.text,'maxlength="1400"'))+field('Aufgabe (optional)',select('question',opt('','Keine Aufgabe',s?.question||'')+bySubject.map(q=>opt(q.id,q.prompt,s?.question)).join('')))+
    field('Bild (PNG, JPEG, WebP oder GIF, bis 900 KB)','<input type="file" name="image" accept="image/png,image/jpeg,image/webp,image/gif">')+
    (s?.image?'<label class="row"><input type="checkbox" name="remove"> Vorhandenes Bild entfernen</label>':''), 'Speichern',s?btn('Folie löschen','delete-slide',{key:'trash',style:'danger',id:s.id}):'');
  onSave(f,async v=>{
    if (!v.title.trim()) throw Error('Gib der Folie eine Überschrift.');
    let image=v.remove?'':s?.image||'';
    if (v.image?.size) {
      if (v.image.size>900_000 || !['image/png','image/jpeg','image/webp','image/gif'].includes(v.image.type)) throw Error('Wähle ein unterstütztes Bild bis 900 KB.');
      image=await new Promise((resolve,reject)=>{
        const reader=new FileReader();
        reader.onload=()=>resolve(reader.result);
        reader.onerror=()=>reject(Error('Das Bild konnte nicht gelesen werden.'));
        reader.readAsDataURL(v.image);
      });
    }
    const next={id:s?.id||uid(),title:v.title.trim(),text:v.text,question:v.question,image};
    const index=s?l.slides.indexOf(s):l.slides.length;
    l.slides[index]=next;
    if (!persist()) {
      if (s) l.slides[index]=s; else l.slides.pop();
      throw Error('Für diese Folie ist zu wenig lokaler Speicher verfügbar.');
    }
    review=null; selectedSlide=next.id;
    render();
  });
}
function storeInk(id, strokes) {
  storedInk[id]=strokes;
  try{localStorage.setItem('kd-ink',JSON.stringify(storedInk));}catch{notify('Die Zeichnung konnte nicht gespeichert werden.');}
}
function drawInk(canvas,strokes) {
  const ctx=canvas.getContext('2d');
  ctx.clearRect(0,0,canvas.width,canvas.height);
  ctx.lineCap='round';ctx.lineJoin='round';
  for (const stroke of strokes) {
    ctx.globalCompositeOperation=stroke.erase?'destination-out':'source-over';
    ctx.strokeStyle=stroke.color;
    ctx.lineWidth=stroke.width*(devicePixelRatio||1)*(stroke.erase?3:1);
    ctx.beginPath();
    for (const [i,[x,y]] of stroke.points.entries()) {
      if (!i) {ctx.moveTo(x*canvas.width,y*canvas.height);ctx.lineTo(x*canvas.width+.01,y*canvas.height);}
      else ctx.lineTo(x*canvas.width,y*canvas.height);
    }
    ctx.stroke();
  }
  ctx.globalCompositeOperation='source-over';
}
let inkObserver;
function canvasInit(canvas,strokes,editable=false) {
  const resize=()=>{
    if (!canvas.isConnected) return;
    canvas.width=Math.round(canvas.clientWidth*devicePixelRatio);
    canvas.height=Math.round(canvas.clientHeight*devicePixelRatio);
    drawInk(canvas,strokes);
  };
  inkObserver?.disconnect();
  inkObserver=new ResizeObserver(resize); inkObserver.observe(canvas); resize();
  if (!editable) return;
  let stroke, pointer;
  const point=ev=>{
    const rect=canvas.getBoundingClientRect();
    return [(ev.clientX-rect.left)/rect.width,(ev.clientY-rect.top)/rect.height];
  };
  const id=slide().id;
  canvas.onpointerdown=ev=>{
    if (stroke || ev.button!==0) return;
    pointer=ev.pointerId;canvas.setPointerCapture(pointer);
    stroke={...pen,points:[point(ev)]};
    strokes.push(stroke);drawInk(canvas,strokes);
  };
  canvas.onpointermove=ev=>{
    if (!stroke || ev.pointerId!==pointer) return;
    for (const event of ev.getCoalescedEvents?.().length?ev.getCoalescedEvents():[ev]) stroke.points.push(point(event));
    drawInk(canvas,strokes);
  };
  canvas.onpointerup=canvas.onpointercancel=canvas.onlostpointercapture=ev=>{
    if (!stroke || ev.pointerId!==pointer) return;
    stroke=null;
    storeInk(id,strokes);
    publishSlide();
  };
}
let presentationId = '';
function present() {
  if (!lesson()&&!review) return;
  if (!slide() && !review) {
    notify('Lege eine Folie für die Präsentation an.');
    setPage('board'); editSlide(); return;
  }
  presentationId=uid();
  publishSlide();
  const link=new URL('?slide='+encodeURIComponent(presentationId),appBase);
  const slidePopup=window.open(link,'kd-present-'+presentationId);
  if (!slidePopup) location.assign(link);
}
function publishSlide() {
  const s=slide();
  if (!presentationId || (!s&&!review)) return;
  const payload={...safeSlide(s),hasNext:!review && lesson().slides.at(-1)!==s,hasPrev:!review && lesson().slides[0]!==s,
    timerEnd};
  try { sessionStorage.setItem(projectionKey+presentationId,JSON.stringify(payload)); } catch {}
  moveChannel?.postMessage({id:presentationId,payload});
}
let slideProjection = null;
const slideId=query.get('slide');
if (slideId) {
  try {slideProjection=JSON.parse(sessionStorage.getItem(projectionKey+slideId));} catch {}
  page='projection';
}
if (moveChannel) moveChannel.onmessage=({data:message})=>{
  if (slideId && message.id===slideId && message.payload) {
    slideProjection=message.payload;
    sessionStorage.setItem(projectionKey+slideId,JSON.stringify(slideProjection));
    render();
  }
  if (message.id===presentationId && message.direction) changeSlide(message.direction);
};
function changeSlide(direction) {
  const l=lesson();
  if (!l || review) return;
  const next=l.slides[l.slides.indexOf(slide())+direction];
  if (!next) return;
  selectedSlide=next.id;
  render();
}
function projectionSlideView() {
  const s=slideProjection;
  return '<main class="projection"><section class="projection-content">'+(s?'<h1>'+e(s.title)+'</h1>'+slideMarkup(s)+(s.ink.length?'<canvas class="ink" aria-label="Tafelzeichnung"></canvas>':'')+(s.timerEnd?'<span class="timer" data-timer></span>':'')+
    '<div class="row projection-nav">'+(moveChannel?btn('Zurück','screen-prev',{disabled:!s.hasPrev})+btn('Weiter','screen-next',{disabled:!s.hasNext}):'')+btn('Vollbild','fullscreen',{key:'expand'})+'</div>':'<h1>Digitale Tafel</h1><p>Öffne die Präsentation über die Tafel.</p>')+'</section></main>';
}
function tickClock() {
  const shared=app.querySelector('[data-shared-timer]');
  if (shared && state?.board?.timerEnd) {
    const rest=Math.max(0,Math.ceil((state.board.timerEnd-Date.now())/1000));
    shared.textContent=Math.floor(rest/60)+':'+String(rest%60).padStart(2,'0');
  }
  const target=page==='projection' ? slideProjection?.timerEnd : timerEnd;
  const seconds=target?Math.max(0,Math.ceil((target-Date.now())/1000)):phaseTime;
  const text=String(Math.floor(seconds/60)).padStart(2,'0')+':'+String(seconds%60).padStart(2,'0');
  app.querySelectorAll('[data-timer]').forEach(node=>node.textContent=text);
  const countdown=app.querySelector('[data-countdown]');
  if (countdown && state?.game) countdown.textContent=Math.max(0,Math.ceil((state.game.deadline-Date.now())/1000))+' s';
}
const roomStages={teaching:'Tafel live',lobby:'Warteraum',open:'Antworten offen',closed:'Frage geschlossen',revealed:'Lösung freigegeben',playing:'Partien laufen',ended:'Runde beendet'};
function gameName(mode,subject=prefs.subject) {
  return mode==='quiz'?'Klassenquiz':mode==='plain'?'Klassisches Schiffeversenken':subjects[subject].fleet+' · '+subjects[subject].name;
}
function poolForGame() { return data.questions.filter(q=>q.topic===gameConfig.topic); }
function syncGameTopic() {
  if (!topics().some(t=>t.id===gameConfig.topic)) gameConfig.topic=topics().find(t=>t.id===lesson()?.topic)?.id || topics()[0]?.id || '';
}
function invite(code) {
  const local=['localhost','127.0.0.1','[::1]'].includes(location.hostname);
  const origin=!browserMode && local && net?.lan ? net.lan+'/' : appBase;
  return new URL('?join='+encodeURIComponent(code),origin).href;
}
function sharing(code) {
  const url=invite(code);
  const reachable=browserMode || !['localhost','127.0.0.1','[::1]'].includes(new URL(url).hostname);
  let qr='';
  if (reachable && window.qrcode) {
    const graphic=window.qrcode(0,'M');
    graphic.addData(url);graphic.make();
    qr='<figure class="qr" role="img" aria-label="QR-Code zum Beitritt">'+graphic.createSvgTag(5,20)+'</figure>';
  }
  return {qr,reachable,url};
}
function optionsDisplay(options) {
  return options?.length?'<div class="choices">'+options.map(x=>'<div class="btn choice">'+e(x)+'</div>').join('')+'</div>':'';
}
function bars(values,total) {
  return '<div class="bars">'+values.map(x=>'<div class="bar"><label>'+e(x.label)+'</label><progress aria-label="'+e(x.label)+'" value="'+x.count+'" max="'+Math.max(1,total)+'"></progress><strong>'+x.count+'</strong></div>').join('')+'</div>';
}
function solutionMarkup(s) {
  return s.solution?'<div class="notice stack"><strong>Lösung · '+e(s.solution.answer)+'</strong>'+(s.solution.explanation?'<p>'+e(s.solution.explanation)+'</p>':'')+'</div>'+bars(s.distribution,s.responses):'';
}
const number = new Intl.NumberFormat('de-DE');
function pointChip(points) {
  return '<span class="point-chip" aria-label="Deine Punkte: '+points+'">'+icon('chart')+'<strong>'+number.format(points)+'</strong> <span>Punkte</span></span>';
}
function scoreRules(mode) {
  const values = mode==='plain'?[]:[POINTS.answer+' pro richtiger Antwort'];
  if (['plain','fleet'].includes(mode)) values.push(POINTS.hit+' pro Treffer',POINTS.sink+' zusätzlich pro versenktem Schiff');
  return values.join(' · ');
}
function scoreboard(s,teacher=false) {
  if (!s.ranking?.length) return '';
  const rows=s.ranking.map(({rank,name,points})=>'<li class="score-row"><span class="score-place" aria-label="Platz '+rank+'">'+rank+'</span><strong>'+e(name)+'</strong><span class="score-value">'+number.format(points)+' <small>Pkt.</small></span></li>').join('');
  return '<section class="scoreboard stack" aria-label="Punktestand"><div class="row spread"><h2>Punktestand</h2>'+
    (teacher?btn(s.showScores?'Punktestand ausblenden':'Punktestand teilen','share-scores',{key:'chart',style:s.showScores?'':'soft'}):'')+
    '</div><ol class="score-list" aria-label="Rangliste">'+rows+'</ol></section>';
}
function roomHostView() {
  const s=state;
  if (!s || s.code!==host?.code) return '<div class="card card-pad stack"><h2>Spielraum '+e(host.code)+'</h2><p class="'+(offline?'error':'muted')+'">'+e(offline || 'Spielraum wird geladen …')+'</p>'+btn('Raum schließen','forget-room',{style:'quiet'})+'</div>';
  if (s.stage==='ended') return '<div class="card card-pad stack"><div class="row spread"><h2>Auswertung</h2>'+tag(s.mode==='lesson'?'Stunde beendet':'Runde beendet','neutral')+'</div><p class="muted small">'+e(s.title)+' · '+subjects[s.subject].name+'</p>'+scoreboard(s,true)+
    (s.results.length?'<details><summary>Antworten im Detail</summary><div class="list result-details">'+s.results.map(q=>'<div class="item"><div class="grow"><h3>'+e(q.prompt)+'</h3><p>'+q.right+' richtig · '+(q.total-q.right)+' falsch · '+q.total+' Antworten</p></div>'+btn('Auf die Tafel','review-question',{key:'board',id:q.id})+'</div>').join('')+'</div></details>':'')+
    '<div class="row">'+btn(s.mode==='lesson'?'Zur Tafel':'Neue Runde vorbereiten','forget-room',{key:s.mode==='lesson'?'board':'plus',style:'primary'})+'</div></div>';
  const err='<p class="error" role="alert">'+e(offline)+'</p>';
  const gameLabel='<p class="muted small">'+e(subjects[s.subject].name)+' · '+e(s.title)+'</p>';
  const foot='<div class="row">'+btn('Auf der Tafel zeigen','project-room',{key:'board'})+btn('Runde beenden','end-room',{style:'quiet danger'})+'</div>';
  if(s.stage==='lobby') {
    const {qr,reachable}=sharing(s.code);
    const pairing=s.mode!=='quiz' && s.players.length>=2?'<details '+(Object.keys(pairs).length?'open':'')+' class="stack"><summary>Paare zuweisen (optional)</summary><div class="cols" style="margin-top:10px">'+s.players.map(p=>field(p.name,select('pair',opt('','Automatisch',pairs[p.id]||'')+Array.from({length:Math.ceil(s.players.length/2)},(_,i)=>opt(String(i+1),'Paar '+(i+1),pairs[p.id])).join(''),'data-change="pair" data-id="'+e(p.id)+'"'))).join('')+'</div></details>':'';
    return '<div class="card card-pad stack"><div class="row spread"><h2>Beitritt</h2>'+tag('Warteraum')+'</div>'+gameLabel+'<div class="lobby">'+qr+'<div class="stack"><span class="eyebrow">Raumcode</span><strong class="room-code">'+e(s.code)+'</strong><p class="connection">● '+s.connected+' verbunden</p>'+
      (reachable?btn('Einladungslink kopieren','copy-link',{key:'link'}):'<p class="muted small">Öffne KlassenDeck über die im Terminal angezeigte WLAN-Adresse, um Geräte einzuladen.</p>')+'</div></div>'+pairing+
      '<div class="row">'+btn('Runde starten','host-start',{style:'primary',key:'play',disabled:s.connected<(s.mode==='quiz'?1:2)||s.mode!=='quiz'&&s.connected%2!==0})+'</div>'+
      (s.mode!=='quiz'&&s.connected%2===1?'<p class="small muted">Für Zweierteams ist eine gerade Zahl verbundener Personen nötig.</p>':'')+foot+err+'</div>';
  }
  if(s.stage==='playing') return '<div class="card card-pad stack"><div class="row spread"><h2>'+e(s.title)+'</h2>'+tag('Partien laufen','ok')+'</div><p>'+s.connected+' verbunden · '+(s.players.length?e(subjects[s.subject].name):'')+'</p>'+foot+err+'</div>';
  const next=s.stage==='open'?btn('Frage schließen','host-close',{style:'primary'}):s.stage==='closed'?btn('Lösung und Verteilung zeigen','host-reveal',{style:'primary'}):
    s.number<s.total?btn('Nächste Frage','host-next',{style:'primary'}):btn('Auswertung öffnen','host-end',{style:'primary',key:'chart'});
  return '<div class="card card-pad stack"><div class="row spread"><h2>Frage '+s.number+' von '+s.total+'</h2>'+tag(roomStages[s.stage])+'</div>'+gameLabel+'<h3 class="question">'+e(s.question.prompt)+'</h3>'+
    (s.solution?solutionMarkup(s):optionsDisplay(s.question.options))+'<p class="connection">'+s.responses+' '+(s.responses===1?'Antwort':'Antworten')+' · '+s.connected+' verbunden</p><div>'+next+'</div>'+scoreboard(s,true)+foot+err+'</div>';
}
function boardPresentation(board) {
  if (!board) return '<h1>Digitale Tafel</h1>';
  return '<h1>'+e(board.title)+'</h1>'+slideMarkup(board)+
    (board.ink.length?'<canvas class="ink shared-ink" data-shared-ink aria-label="Geteilte Tafelzeichnung"></canvas>':'')+
    (board.timerEnd?'<span class="timer shared-timer" data-shared-timer></span>':'');
}
function lessonInvite(s) {
  const {qr,reachable}=sharing(s.code);
  return '<div class="lobby">'+qr+'<div class="stack"><span class="eyebrow">Raumcode</span><strong class="room-code">'+e(s.code)+'</strong>'+
    '<p class="connection" role="status">'+s.connected+' verbunden</p>'+
    (reachable?btn('Einladungslink kopieren','copy-link',{key:'link'}):'<p class="muted small">Öffne KlassenDeck auf den iPads über die WLAN-Adresse aus dem Terminal.</p>')+'</div></div>';
}
function lessonRoomView() {
  const s=state;
  if (!host?.lessonId) return head('Live-Stunde')+'<div class="card empty">Wähle eine Tafel für die Live-Stunde. '+btn('Zur Tafel','nav',{id:'board'})+'</div>';
  if (!s || s.code!==host.code) return head('Live-Stunde')+roomHostView();
  if (s.stage==='ended') return head(s.title,'Die Live-Stunde ist beendet.')+roomHostView();
  const l=liveLesson();
  const info=subjects[s.subject].name;
  const err='<p class="error" role="alert">'+e(offline)+'</p>';
  const footer='<div class="row">'+btn('Beitritt projizieren','project-room',{key:'board'})+
    btn('Stunde beenden','end-lesson',{style:'quiet danger'})+'</div>';
  if (s.stage==='lobby') return head(s.title,info,'','Live-Stunde')+'<section class="card card-pad stack"><h2>iPads verbinden</h2>'+
    '<p class="muted">Lass die Klasse den QR-Code scannen oder den Raumcode über „Beitreten“ eingeben.</p>'+(browserMode?'<p class="muted small">Lass diesen Tab während der Stunde geöffnet.</p>':'')+lessonInvite(s)+
    '<div class="row">'+btn('Unterricht starten','start-lesson',{key:'play',style:'primary'})+'</div>'+footer+err+'</section>';
  const label=head(s.title,info,btn('iPads einladen','lesson-invite',{key:'link'})+btn('Stunde beenden','end-lesson',{style:'danger'}),'Live-Stunde');
  const connected='<span class="tag ok" role="status">'+s.connected+' verbunden</span>';
  if (s.stage!=='teaching') {
    const next=s.stage==='open'?btn('Frage schließen','host-close',{style:'primary'}):s.stage==='closed'?
      btn('Lösung und Verteilung zeigen','host-reveal',{style:'primary'}) : '';
    return label+'<section class="card card-pad stack"><div class="row spread">'+tag(roomStages[s.stage])+connected+'</div>'+
      '<h2 class="question">'+e(s.question.prompt)+'</h2>'+(s.solution?solutionMarkup(s):optionsDisplay(s.question.options))+
      '<p class="connection">'+s.responses+' '+(s.responses===1?'Antwort':'Antworten')+'</p>'+
      '<div class="row">'+next+(s.stage!=='open'?btn('Zurück zur Tafel','return-shared-board',{key:'board',style:next?'':'primary'}):'')+'</div>'+scoreboard(s,true)+err+'</section>';
  }
  const slides=l?.slides || [];
  const onAir=slides.findIndex(slide=>slide.id===s.board?.id);
  const preferred=slides[onAir]?.question;
  const task=s.tasks.find(t=>t.id===lessonTask) || s.tasks.find(t=>t.id===preferred) || s.tasks[0];
  const options=slides.map(slide=>opt(slide.id,slide.title,s.board?.id)).join('');
  return label+'<div class="layout"><section class="card card-pad stack lesson-live-preview"><div class="row spread">'+tag('Tafel live','ok')+connected+'</div>'+
    boardPresentation(s.board)+err+'</section><aside class="card card-pad stack"><h2>Tafel steuern</h2>'+
    (slides.length?field('Geteilte Folie',select('live-slide',opt('','Folie wählen','')+options,'data-change="live-slide"'))+'<div class="row">'+
      btn('Vorherige','share-relative',{id:'-1',disabled:onAir<=0})+btn('Nächste','share-relative',{id:'1',disabled:onAir>=slides.length-1})+'</div>':'')+
    btn('Tafel bearbeiten','edit-live-board',{key:'pencil',disabled:!l})+btn('Tafel projizieren','project-room',{key:'board'})+
    '<div class="stack live-task-tools"><h2>Mitmach-Aufgabe</h2>'+
    (task?field('Aufgabe wählen',select('live-task',s.tasks.map(t=>opt(t.id,t.prompt,task.id)).join(''),'data-change="lesson-task"'))+
      btn('Aufgabe an iPads senden','ask-lesson',{key:'play',id:task.id,style:'primary'}):'<p class="muted small">Füge einer Folie eine Aufgabe hinzu.</p>')+'</div></aside></div>';
}
function lessonStudentView(s) {
  const full=document.fullscreenElement || document.webkitFullscreenElement || navigator.standalone || matchMedia('(display-mode: standalone)').matches;
  const controls='<header class="lesson-student-bar"><div class="row">'+tag(subjects[s.subject].name)+
    '<span class="small muted">'+e(s.title)+'</span></div><div class="row">'+(s.stage!=='lobby'?pointChip(s.points):'')+
    (s.stage!=='ended'&&!full?btn('Vollbild','fullscreen',{key:'expand',style:'soft'}):'')+'</div></header>';
  const error='<p class="error" role="alert">'+e(offline)+'</p>';
  let content;
  if (s.stage==='lobby') content='<section class="lesson-wait stack"><p class="connection" role="status">● Verbunden · Warte auf den Start</p>'+
    '<h1>'+e(s.title)+'</h1><p class="muted">Die Tafel erscheint, sobald deine Lehrkraft die Stunde startet.</p>'+
    (!full?'<div>'+btn('Unterricht im Vollbild öffnen','fullscreen',{key:'expand',style:'primary'})+'</div>':'')+'</section>';
  else if (s.stage==='teaching') content='<section class="lesson-presentation stack">'+boardPresentation(s.board)+'</section>';
  else if (s.stage==='ended') content='<section class="lesson-wait stack"><h1>Stunde beendet</h1><p>Deine Lehrkraft hat die Stunde beendet.</p>'+scoreboard(s)+'<div>'+
    btn('Zur Startseite','home',{style:'primary'})+'</div></section>';
  else content='<section class="lesson-presentation lesson-answer stack">'+tag('Mitmach-Aufgabe','neutral')+'<h1 class="question">'+e(s.question.prompt)+'</h1>'+
    (s.stage==='revealed'?solutionMarkup(s):s.stage==='closed'?'<p class="muted">Frage geschlossen. Warte auf die Tafel oder die Lösung.</p>':
      s.answered?'<p class="connection" role="status">✓ Antwort abgegeben</p>':answerForm(s.question))+scoreboard(s)+'</section>';
  return '<main class="lesson-student">'+controls+error+'<div class="lesson-student-content">'+content+'</div></main>';
}
function gamesView() {
  syncGameTopic();
  if (host?.lessonId) return head('Spiele')+'<section class="card card-pad stack"><h2>Live-Stunde läuft</h2><p class="muted">Mitmach-Aufgaben kannst du direkt im Live-Raum starten.</p><div>'+
    btn('Zur Live-Stunde','resume-room',{key:'board',style:'primary'})+'</div></section>';
  if (host) return head('Spiele')+roomHostView();
  const pool=poolForGame();
  const cards=[['quiz','Klassenquiz','Alle spielen um Punkte.','chart'],
    ['fleet',gameName('fleet'),'Duelle mit Fragen und Treffern.','game'],
    ['plain',gameName('plain'),'Duelle mit Punkten für Treffer.','game']].map(([mode,title,desc,key])=>
    '<button type="button" class="game-option" data-action="select-game" data-id="'+mode+'" aria-pressed="'+(gameConfig.mode===mode)+'">'+
    '<span class="tile">'+icon(key)+'</span><span class="game-option-text"><strong>'+e(title)+'</strong><span>'+e(desc)+'</span></span>'+
    (gameConfig.mode===mode?icon('check'):'')+'</button>').join('');
  return head('Spiele')+filters()+
    '<div class="layout"><div class="game-picker" aria-label="Spiel wählen">'+cards+'</div><section class="card card-pad stack"><h2>'+e(gameName(gameConfig.mode))+'</h2>'+
    '<p class="score-rule">'+e(scoreRules(gameConfig.mode))+'</p>'+
    (gameConfig.mode!=='plain'?field('Thema',select('game-topic',topics().map(t=>opt(t.id,t.name,gameConfig.topic)).join(''),'data-change="game-topic"'))+
      '<p class="muted small">'+pool.length+' '+(pool.length===1?'Frage':'Fragen')+'</p>':'')+
    (gameConfig.mode==='fleet'?field('Antwortzeit pro Zug',select('seconds',[15,30,45,60,90].map(t=>opt(t,t+' Sekunden',gameConfig.seconds)).join(''),'data-change="game-seconds"')):'')+
    btn('Spielraum öffnen','create-room',{style:'primary',key:'play',disabled:gameConfig.mode!=='plain'&&!pool.length})+'<p class="error" role="alert">'+e(offline)+'</p></section></div>';
}
function answerForm(q,{choiceAction='quiz-choice'}={}) {
  if(q.options.length) return '<div class="choices">'+q.options.map(value=>btn(value,choiceAction,{style:'choice',id:value})).join('')+'</div>';
  const fields=q.fraction?'<div class="fraction">'+field('Zähler',input('numerator','','required maxlength="15" inputmode="decimal" autocomplete="off"'))+field('Nenner',input('denominator','','required maxlength="15" inputmode="numeric" autocomplete="off"'))+'</div>':
    field('Deine Antwort',input('value','',q.type==='math'?'required maxlength="150" inputmode="decimal" autocomplete="off"':'required maxlength="150" autocomplete="off"'));
  return '<form id="answer-form" class="stack" autocomplete="off">'+fields+'<div><button class="btn primary" type="submit">Antwort abgeben</button></div></form>';
}
function joinView() {
  const code=joinCode;
  return stage('<div class="card center-card stack">'+head('Ich spiele mit','Tritt mit dem Raumcode deiner Lehrkraft bei.')+
    '<form id="join-form" class="stack">'+field('Raumcode',input('code',code,'class="join-code" required minlength="5" maxlength="5" pattern="[A-Za-z0-9]{5}" autocapitalize="characters" autocomplete="off" autocorrect="off" spellcheck="false" placeholder="ABC23" aria-describedby="join-error"'))+
    field('Anzeigename oder Kürzel',input('name',read('kd-name',''),'required maxlength="30" autocomplete="nickname" placeholder="z. B. Sam"'))+
    '<p class="error" id="join-error" role="alert">'+e(offline)+'</p><button class="btn primary" type="submit">Beitreten</button></form>'+(!read('kd-tutorial',false)?btn('Tutorial ansehen','help',{key:'help',style:'quiet'}):'')+'</div>');
}
function homeView() {
  return stage(head('KlassenDeck')+'<div class="role-grid"><section class="card stack"><div class="tile">'+icon('plan')+'</div><h2>Ich unterrichte</h2><p class="muted">Öffne die Tafel oder starte ein Spiel.</p>'+btn('Ich unterrichte','teach',{style:'primary',key:'plan'})+'</section><section class="card stack"><div class="tile">'+icon('join')+'</div><h2>Ich spiele mit</h2><p class="muted">Tritt mit dem Raumcode deiner Lehrkraft bei.</p>'+btn('Ich spiele mit','join',{key:'join'})+'</section></div>');
}
function battleGrid(g,own=false) {
  const shots=own?g.incoming:g.shots;
  const occupied=new Set(g.own.flatMap(ship=>ship.cells));
  return '<div class="cells">'+Array.from({length:g.size*g.size},(_,i)=>{
    const shot=shots[i]||'';
    const ship=own&&occupied.has(i);
    const status=shot==='miss'?'Wasser':shot==='sunk'?'versenkt':shot==='hit'?'Treffer':ship?'Schiff':'frei';
    const label=coordinates(i,g.size);
    const open=!own&&g.myTurn&&g.phase==='target'&&!shot;
    return '<button type="button" class="cell '+shot+(ship?' ship':'')+'" data-action="fire" data-id="'+i+'" aria-label="'+label+': '+status+'" '+(open?'':'disabled')+'>'+(shot==='miss'?'•':shot?'×':ship?'■':label)+'</button>';
  }).join('')+'</div>';
}
function fleetView(s) {
  const g=s.game;
  const event=g.event;
  const banner = event ? {right:'Richtig! Wähle dein Zielfeld.',wrong:'Falsche Antwort',timeout:'Zeit abgelaufen',miss:'Wasser',hit:'Treffer!',sunk:'Schiff versenkt!'}[event.kind]:'';
  const gained=event?.byYou ? {right:POINTS.answer,hit:POINTS.hit,sunk:POINTS.hit+POINTS.sink}[event.kind] : 0;
  const notice=banner?'<div class="notice" role="status"><strong>'+banner+(gained?' · +'+gained+' Punkte':'')+'</strong>'+(event.answer?'<p>Lösung · '+e(event.answer)+'</p>':'')+(event.explanation?'<p>'+e(event.explanation)+'</p>':'')+'</div>':'';
  if (g.phase==='over') return '<div class="card center-card stack"><h1>'+ (g.won?'Du hast gewonnen!':'Die Partie ist vorbei.')+'</h1>'+notice+'</div>';
  if (g.question && Date.now()>=feedbackUntil) return '<div class="stack game-question"><div class="row spread">'+tag('Du bist dran · Antworte','ok')+'<strong class="timer-line" data-countdown></strong></div>'+notice+'<h1 class="question">'+e(g.question.prompt)+'</h1>'+answerForm(g.question,{choiceAction:'fleet-choice'})+'</div>';
  const status=g.myTurn?(g.phase==='question'?'Du bist dran · Die nächste Aufgabe folgt':'Du bist dran · Wähle ein Zielfeld'):'Warte auf '+g.opponent;
  return '<div class="stack"><div class="row spread">'+tag(status,g.myTurn?'ok':'neutral')+'</div>'+notice+'<div class="battle"><section><h3>Gegnerisches Feld</h3>'+battleGrid(g)+'</section><section><h3>Deine Flotte</h3>'+battleGrid(g,true)+'</section></div></div>';
}
function liveView() {
  const s=state;
  if (s?.mode==='lesson') return lessonStudentView(s);
  if (!s) return stage('<div class="card center-card stack"><h1>Spielraum</h1><p class="muted">'+e(offline||'Verbindung wird aufgebaut …')+'</p>'+btn('Zum Beitritt','join')+'</div>');
  const points=s.game?'<div class="duel-score">'+pointChip(s.points)+'<span class="opponent-score"><strong>'+e(s.game.opponent)+'</strong> '+number.format(s.game.opponentPoints)+' Pkt.</span></div>':pointChip(s.points);
  const meta='<div class="row spread"><div class="row">'+tag(subjects[s.subject].name)+tag(s.title,'neutral')+'</div>'+
    (s.stage==='lobby'?tag('Raum '+s.code,'neutral'):points)+'</div>';
  let content;
  if (s.stage==='lobby') content='<div class="card center-card stack"><p class="connection">● Verbunden · Warte auf den Start</p><h1>'+e(s.title)+'</h1><p class="muted">Sobald deine Lehrkraft startet, geht es hier los.</p></div>';
  else if (s.stage==='ended' && s.game?.phase!=='over') content='<div class="card center-card stack"><h1>Runde beendet</h1><p>Deine Lehrkraft hat die Runde beendet.</p>'+btn('Zur Startseite','home',{style:'primary'})+'</div>';
  else if (s.game) content=fleetView(s);
  else if (s.mode==='quiz' && s.stage!=='ended') content='<section class="card card-pad stack">'+tag('Frage '+s.number,'neutral')+'<h1 class="question">'+e(s.question.prompt)+'</h1>'+
    (s.stage==='revealed'?solutionMarkup(s):s.stage==='closed'?'<p class="muted">Frage geschlossen. Warte auf die Lösung.</p>':s.answered?'<p class="connection" role="status">✓ Antwort abgegeben</p><p class="muted">Warte, bis die Frage geschlossen wird.</p>':answerForm(s.question))+'</section>';
  else content='<div class="card center-card stack"><h1>Runde läuft</h1><p>Aktiviere deine ursprüngliche Browser-Sitzung, um mitzuspielen.</p></div>';
  return stage('<div class="stack">'+meta+'<p class="error" role="alert">'+e(offline)+'</p>'+content+scoreboard(s)+'</div>');
}
function screenRoomView() {
  const s=state;
  let content='<h1>Spielraum</h1><p>'+e(offline||'Verbindung wird aufgebaut …')+'</p>';
  if (s) {
    const meta='<div class="row">'+tag(subjects[s.subject].name)+tag(s.title,'neutral')+'</div>';
    if (s.stage==='lobby' || (s.stage!=='ended' && s.mode==='lesson' && hash.get('view')==='invite')) {
      const {qr,reachable}=sharing(s.code);
      content=meta+'<h1>Mach mit!</h1><div class="lobby">'+qr+'<div class="stack"><span class="eyebrow">Raumcode</span><strong class="room-code">'+e(s.code)+'</strong><p>'+s.connected+' verbunden</p>'+(!reachable?'<p>Beitritt über dieselbe WLAN-Adresse.</p>':'')+'</div></div>';
    } else if (s.stage==='teaching') {
      content=meta+boardPresentation(s.board);
    } else if (s.stage==='open'||s.stage==='closed'||s.stage==='revealed') {
      content=meta+'<h1 class="question">'+e(s.question.prompt)+'</h1>'+(s.solution?solutionMarkup(s):optionsDisplay(s.question.options))+(s.stage==='closed'?'<p>Frage geschlossen</p>':'');
    } else content=meta+'<h1>'+e(roomStages[s.stage])+'</h1>';
    if (s.ranking && hash.get('view')!=='invite') content+=scoreboard(s);
    if (offline) content+='<p class="error">'+e(offline)+'</p>';
  }
  return '<main class="projection"><div class="projection-content">'+content+'<div class="projection-nav">'+btn('Vollbild','fullscreen',{key:'expand'})+'</div></div></main>';
}
function tutorialView() {
  const intro=tutorial===0;
  let body=intro?'<h1>Kurze Übungsrunde</h1><p class="muted">Beantworte eine Aufgabe und probiere einen Zug auf dem Spielfeld aus.</p>'+btn('Übung starten','tutorial-start',{style:'primary',key:'play'}):
    tutorial===1?'<h1 class="question">Ich hoffe, ___ du mitspielst.</h1><div class="choices">'+btn('das','tutorial-choice',{style:'choice',id:'das'})+btn('dass','tutorial-choice',{style:'choice',id:'dass'})+'</div>':
    tutorial===2?'<h1>Richtig! Du darfst schießen.</h1><p>Wähle ein Feld auf dem Übungsbrett.</p><div class="cells" style="grid-template-columns:repeat(3,1fr);max-width:250px">'+Array.from({length:9},(_,i)=>'<button class="cell" data-action="tutorial-fire" aria-label="'+coordinates(i,3)+'">'+coordinates(i,3)+'</button>').join('')+'</div>':
    '<h1>Treffer!</h1><p>Im Lernmodus gibt dir ein Treffer die nächste Aufgabe. Bei Wasser oder einer falschen Antwort wechselt der Zug.</p>'+btn('Übung abschließen','tutorial-finish',{style:'primary',key:'check'});
  return stage('<div class="card center-card stack">'+tag('Übung · Demo')+body+btn('Überspringen','tutorial-finish',{style:'quiet'})+'</div>');
}
function render() {
  const localViews={board:boardView,games:gamesView,'lesson-room':lessonRoomView};
  const standalone={home:homeView,join:joinView,live:liveView,screen:screenRoomView,projection:projectionSlideView,tutorial:tutorialView};
  app.innerHTML=teacherView()?shell(localViews[page]()):(standalone[page]||homeView)();
  if (page==='board' && !review && slide()) {
    const id=slide().id;
    const strokes=storedInk[id] ||= [];
    canvasInit(app.querySelector('canvas'),strokes,true);
  }
  if (page==='projection' && slideProjection?.ink.length) canvasInit(app.querySelector('canvas'),slideProjection.ink);
  const sharedCanvas=app.querySelector('[data-shared-ink]');
  if (sharedCanvas && state?.board?.ink.length) canvasInit(sharedCanvas,state.board.ink);
  tickClock();
  if (teacherView()) publishSlide();
}
async function request(path,{method='GET',key,body}={}) {
  if (browserTransport) return (await browserTransport).browserRequest(path,{method,key,body});
  const headers={};
  if (key) headers.Authorization='Bearer '+key;
  if (body) headers['Content-Type']='application/json';
  const res=await fetch(new URL('api/'+path,appBase),{method,headers,body:body?JSON.stringify(body):undefined,signal:AbortSignal.timeout(6000)});
  const value=await res.json();
  if (!res.ok) throw Object.assign(Error(value.error || 'Der Spielserver meldet einen Fehler.'),{status:res.status});
  return value;
}
const requestError = error => error.status ? error.message : 'Verbindung unterbrochen. KlassenDeck versucht, die Verbindung wiederherzustellen.';
function applyState(result) {
  const g=result.game;
  if (g && feedbackRevision!==g.revision) {
    feedbackRevision=g.revision;
    if (g.question && ['hit','sunk','miss','wrong','timeout'].includes(g.event?.kind)) {
      feedbackUntil=Date.now()+850;
      setTimeout(()=>{if(page==='live' && state?.game?.revision===g.revision) render();},870);
    } else feedbackUntil=0;
  }
  if (result.mode==='lesson' && result.stage!=='ended' && !Object.hasOwn(result,'board') &&
      state?.code===result.code && result.boardRevision===state.boardRevision) result.board=state.board;
  state=result;
  const {board,connected,...playerState}=result;
  const signature=JSON.stringify(page==='live'&&result.stage!=='lobby'?playerState:{...playerState,connected});
  if (signature!==lastSignature || offline) {
    offline='';
    lastSignature=signature;
    render();
  }
}
let polling=false;
async function poll() {
  const room=(page==='games' || page==='lesson-room')?host:page==='live'?student:page==='screen'?screen:null;
  if (!room || polling || requestPending) return;
  const scope=pollScope;
  polling=true;
  try {
    const knownBoard=state?.code===room.code && state.boardRevision!==undefined?'?board='+state.boardRevision:'';
    const result=await request('rooms/'+room.code+knownBoard,{key:room.token});
    if (scope===pollScope && !requestPending) applyState(result);
  } catch(error) {
    if (scope!==pollScope || requestPending) return;
    const message=requestError(error);
    if (offline!==message) { offline=message; render(); }
  } finally { polling=false; }
}
async function roomAction(action,extra={}) {
  const room=isHostPage()?host:student;
  if (!room || requestPending) return;
  requestPending=true;
  pollScope++;
  try {
    const result=await request('rooms/'+room.code,{method:'POST',key:room.token,body:{action,...extra}});
    if ((isHostPage()?host:student)===room) applyState(result);
    return true;
  } catch(error) {
    offline=requestError(error);
    const alert=app.querySelector('.error');
    if (alert) alert.textContent=offline;
    else notify(offline);
    return false;
  } finally { requestPending=false; }
}
async function createRoom(prepared) {
  if (requestPending || host) return;
  requestPending=true;
  const course=prepared?.subject || prefs.subject;
  const {seconds}=gameConfig;
  const mode=prepared?'lesson':gameConfig.mode;
  const title=prepared?.title || gameName(mode,course);
  const linked=new Set(prepared?.slides.map(slide=>slide.question) || []);
  const permitted=prepared?.topic?[prepared.topic]:topics(course).map(t=>t.id);
  const pool=prepared?[...data.questions.filter(q=>linked.has(q.id)),
    ...data.questions.filter(q=>!linked.has(q.id) && permitted.includes(q.topic))].slice(0,150):
    mode==='plain'?[]:poolForGame();
  try {
    const result=await request('rooms',{method:'POST',body:{subject:course,mode,seconds,title,pool}});
    host=prepared?{...result,lessonId:prepared.id}:result;
    localStorage.setItem('kd-host',JSON.stringify(host));
    lessonTask='';
    if (prepared) setPage('lesson-room');
    const s=await request('rooms/'+host.code,{key:host.token});
    if (page===roomPage()) applyState(s);
  } catch(error) {
    const message=requestError(error);
    if (page==='games' || page==='lesson-room') {offline=message;render();}
    else notify(message);
  } finally { requestPending=false; }
}
async function joinRoom(form) {
  if (requestPending) return;
  const values=Object.fromEntries(new FormData(form));
  const code=values.code.trim().toUpperCase();
  requestPending=true;
  const previous=read('kd-student-'+code);
  try {
    const result=await request('rooms/'+code,{method:'POST',key:previous?.token,body:{action:'join',name:values.name}});
    student={code,token:result.token};
    joinCode=code;
    history.replaceState(null,'',new URL('?join='+encodeURIComponent(code),appBase));
    localStorage.setItem('kd-student-'+code,JSON.stringify(student));
    localStorage.setItem('kd-name',JSON.stringify(values.name));
    setPage('live');
    applyState(result.state);
  } catch(error) {
    const errorNode=document.querySelector('#join-error');
    if(errorNode) errorNode.textContent=requestError(error);
  } finally { requestPending=false; }
}
function beginTutorial(returnTo) {
  tutorial=0;
  tutorialReturn=returnTo;
  setPage('tutorial');
}
function beginJoin() {
  if (read('kd-tutorial',false)) setPage('join'); else beginTutorial('join');
}
async function copyInvite() {
  const url=invite(host.code);
  if (navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(url);
      notify('Einladungslink kopiert');
      return;
    } catch {}
  }
  const f=modal('Einladungslink',field('Link zum Kopieren',input('link',url,'readonly')),'Fertig');
  const link=f.elements.link;
  link.focus();
  link.setSelectionRange(0,link.value.length);
  try {
    if (document.execCommand('copy')) {
      dialog.close();
      notify('Einladungslink kopiert');
      return;
    }
  } catch {}
  onSave(f,()=>{});
}
function requireConfirm(title,message,submit,action) {
  const form=modal(title,'<p>'+e(message)+'</p>',submit);
  onSave(form,action);
}
function displayFullscreen() {
  const el=document.documentElement;
  const fallback=()=>{
    if (page==='live' && state?.mode==='lesson') {
      const form=modal('KlassenDeck ohne Safari-Leiste',
        '<p>Tippe in Safari auf „Teilen“ und dann auf „Zum Home-Bildschirm“. Öffne KlassenDeck anschließend über das Symbol und tritt bei Bedarf mit dem Raumcode bei.</p><p><strong>Raumcode '+e(state.code)+'</strong></p>','Verstanden');
      onSave(form,()=>{});
    } else notify('Nutze die Bildschirmspiegelung im iPad-Kontrollzentrum.');
  };
  if (document.fullscreenElement) document.exitFullscreen().catch(()=>{});
  else if (el.requestFullscreen) el.requestFullscreen().catch(fallback);
  else if (el.webkitRequestFullscreen) {
    try { Promise.resolve(el.webkitRequestFullscreen()).catch(fallback); } catch { fallback(); }
  } else fallback();
}
function goToBoard() { review=null; setPage('board'); }
function liveBoardPayload(l,s) {
  let remaining=12000;
  const ink=[];
  for (const stroke of (storedInk[s?.id]||[]).slice(-300).reverse()) {
    if (!remaining) break;
    const points=stroke.points.slice(-remaining).map(pair=>pair.map(value=>Number(value.toFixed(5))));
    remaining-=points.length;
    ink.unshift({...stroke,points});
  }
  return {id:s?.id || '',title:s?.title || l?.title || state?.title,
    text:s?.text || '',image:s?.image || '',questionId:s?.question || '',ink,timerEnd};
}
function shareLiveSlide(id) {
  const l=liveLesson();
  const slide=l?.slides.find(s=>s.id===id);
  if (!slide) return;
  lessonTask='';
  return roomAction('show',{board:liveBoardPayload(l,slide)});
}
function openLessonRoom() {
  const l=lesson();
  if (!l) return;
  if (host) {
    setPage(roomPage());
    if (host.lessonId!==l.id) notify('Beende den vorhandenen Raum, bevor du diese Stunde eröffnest.');
  } else void createRoom(l);
}
const actions = {
  home:()=>setPage('home'),teach:()=>setPage('board'),nav:id=>{if(id==='board') goToBoard(); else setPage(id);},
  join:beginJoin,help:()=>beginTutorial(page),cancel:()=>dialog.close(),
  subject:id=>{prefs.subject=id;gameConfig.topic='';remember();render();},
  'new-board':()=>editBoard(), 'rename-board':()=>editBoard(lesson()), present,
  'open-lesson-room':openLessonRoom,'resume-room':()=>setPage(roomPage()),
  'start-lesson':()=>{
    const l=liveLesson();
    roomAction('start',{board:liveBoardPayload(l,l?.slides[0])});
  },
  'lesson-invite':()=>{
    const f=modal('iPads verbinden',lessonInvite(state)+btn('Einladung projizieren','project-invite',{key:'board'}),'Fertig');
    onSave(f,()=>{});
  },
  'project-invite':()=>openRoomProjection('invite'),
  'share-relative':direction=>{
    const slides=liveLesson()?.slides || [];
    const next=slides[slides.findIndex(s=>s.id===state?.board?.id)+Number(direction)];
    if (next) shareLiveSlide(next.id);
  },
  'ask-lesson':fallback=>roomAction('ask',{questionId:lessonTask||fallback}),
  'return-shared-board':()=>roomAction('show'),
  'end-lesson':()=>requireConfirm('Stunde beenden','Der Raum wird für alle iPads geschlossen. Die bisherigen Antworten sind in der Auswertung sichtbar.','Stunde beenden',()=>roomAction('end')),
  'edit-live-board':()=>{
    const l=liveLesson();
    if (!l) return;
    prefs.lessonId=l.id;
    selectedSlide=state?.board?.id||'';
    goToBoard();
  },
  'send-board':async ()=>{
    const l=lesson();
    if (!host?.lessonId || l?.id!==host.lessonId) return;
    if (state?.stage==='lobby') {notify('Starte erst den Unterricht im Live-Raum.');return;}
    if (!slide()) {editSlide();return;}
    if (await shareLiveSlide(slide().id)) notify('Die Klasse sieht diese Folie.');
  },
  'new-slide':()=>editSlide(),'edit-slide':()=>editSlide(slide()),
  'delete-slide':id=>requireConfirm('Folie löschen','Die Folie und ihre Zeichnung werden aus der Stunde entfernt.','Löschen',()=>{
    lesson().slides=lesson().slides.filter(s=>s.id!==id);storeInk(id,[]);selectedSlide='';persist();render();
  }),
  'select-slide':id=>{selectedSlide=id;review=null;render();},
  'move-up':()=>moveSlide(-1),'move-down':()=>moveSlide(1),
  eraser:()=>{pen.erase=!pen.erase;render();},
  'undo-ink':()=>{const id=slide().id;storeInk(id,(storedInk[id]||[]).slice(0,-1));render();},
  'clear-ink':()=>requireConfirm('Tafel leeren','Die Zeichnung auf dieser Folie wird gelöscht.','Tafel leeren',()=>{storeInk(slide().id,[]);render();}),
  'timer-play':()=>{timerEnd=Date.now()+phaseTime*1000;render();},'timer-stop':()=>{timerEnd=0;render();},
  'screen-prev':()=>moveChannel?.postMessage({id:slideId,direction:-1}),
  'screen-next':()=>moveChannel?.postMessage({id:slideId,direction:1}),
  fullscreen:displayFullscreen,
  'select-game':id=>{gameConfig.mode=id;render();},
  'create-room':()=>createRoom(),'copy-link':copyInvite,
  'host-start':()=>{
    const players=state.players;
    const assignments=players.some(p=>pairs[p.id])?
      Object.values(players.reduce((acc,p)=>{(acc[pairs[p.id]||'']||=[]).push(p.id);return acc;},{})):[];
    if (assignments.length && (players.some(p=>!pairs[p.id])||assignments.some(pair=>pair.length!==2))) {
      notify('Weise jeder Person einen Platz in einem Zweierpaar zu.');return;
    }
    roomAction('start',{pairs:assignments});
  },
  'host-close':()=>roomAction('close'),'host-reveal':()=>roomAction('reveal'),'host-next':()=>roomAction('next'),'host-end':()=>roomAction('end'),
  'share-scores':()=>roomAction('share-scores',{visible:!state.showScores}),
  'end-room':()=>requireConfirm('Runde beenden','Die Geräte der Klasse verlassen danach das laufende Spiel.','Runde beenden',()=>roomAction('end')),
  'forget-room':()=>{
    const wasLesson=Boolean(host?.lessonId);
    host=null;state=null;offline='';pairs={};lastSignature='';lessonTask='';pollScope++;
    localStorage.removeItem('kd-host');
    if (browserTransport) void browserTransport.then(module=>module.forgetBrowserRoom());
    if (wasLesson) setPage('board'); else render();
  },
  'project-room':()=>openRoomProjection(),
  'review-question':id=>{
    const q=state.results.find(q=>q.id===id);
    if (!q) return;
    review={title:'Aufgabe besprechen',text:'',question:{prompt:q.prompt,options:q.options}};
    setPage('board');
  },
  'clear-review':()=>{review=null;render();},
  'quiz-choice':value=>roomAction('answer',{number:state.number,value}),
  'fleet-choice':value=>roomAction('answer',{revision:state.game.revision,value}),
  fire:id=>roomAction('fire',{revision:state.game.revision,cell:Number(id)}),
  'tutorial-start':()=>{tutorial=1;render();},
  'tutorial-choice':value=>{if(accepts({answer:'dass'},value)){tutorial=2;render();}else notify('Hier leitet „dass“ einen Nebensatz ein. Versuch es noch einmal.');},
  'tutorial-fire':()=>{tutorial=3;render();},
  'tutorial-finish':()=>{localStorage.setItem('kd-tutorial','true');setPage(tutorialReturn);},
};
function openRoomProjection(view='') {
  if (!host) return;
  const url=new URL('?screen='+encodeURIComponent(host.code)+'#token='+encodeURIComponent(host.screen)+(view?'&view='+view:''),appBase);
  window.open(url,'kd-screen-'+host.code+'-'+view,'noopener');
}
function moveSlide(direction) {
  const l=lesson(),current=slide();
  const index=l.slides.indexOf(current);
  const target=index+direction;
  if(target<0 || target>=l.slides.length) return;
  [l.slides[index],l.slides[target]]=[l.slides[target],l.slides[index]];
  selectedSlide=current.id;persist();render();
}
document.addEventListener('click',ev=>{
  const button=ev.target.closest('[data-action]');
  if (!button || button.disabled) return;
  actions[button.dataset.action]?.(button.dataset.id);
});
document.addEventListener('change',ev=>{
  const el=ev.target;
  const {value}=el;
  switch(el.dataset.change){
    case 'board-lesson': prefs.lessonId=value;selectedSlide='';review=null;remember();render();break;
    case 'game-topic': gameConfig.topic=value;render();break;
    case 'lesson-task': lessonTask=value;break;
    case 'live-slide': if(value) shareLiveSlide(value);break;
    case 'game-seconds': gameConfig.seconds=Number(value);break;
    case 'timer': phaseTime=Number(value);tickClock();break;
    case 'pen-color': pen.color=value;break;
    case 'pen-width': pen.width=Number(value);break;
    case 'pair': if(value) pairs[el.dataset.id]=value; else delete pairs[el.dataset.id];break;
  }
});
document.addEventListener('submit',ev=>{
  const f=ev.target;
  if (f.id==='join-form') {ev.preventDefault();joinRoom(f);}
  if (f.id==='answer-form') {
    ev.preventDefault();
    const v=Object.fromEntries(new FormData(f));
    const value=(v.value ?? v.numerator.trim()+'/'+v.denominator.trim()).trim();
    if (!value) return;
    if (v.numerator && !fraction(value)) {notify('Gib Zähler und einen Nenner größer als null ein.');return;}
    roomAction('answer',state.game?{revision:state.game.revision,value}:{number:state.number,value});
  }
});
document.addEventListener('fullscreenchange',()=>{if(page==='live' && state?.mode==='lesson') render();});
document.addEventListener('webkitfullscreenchange',()=>{if(page==='live' && state?.mode==='lesson') render();});
document.addEventListener('keydown',ev=>{
  if (page==='projection' && moveChannel && ['ArrowLeft','ArrowRight'].includes(ev.key)) {
    moveChannel.postMessage({id:slideId,direction:ev.key==='ArrowLeft'?-1:1});
  }
});
window.addEventListener('online',poll);
document.addEventListener('visibilitychange',()=>{if(!document.hidden) poll();});
if (!data) {
  try {data=await examples();persist();}
  catch {app.innerHTML='<main class="standalone"><h1>KlassenDeck</h1><p>Die Beispieldaten konnten nicht geladen werden. Lade die Seite erneut.</p></main>';throw Error('Beispieldaten konnten nicht geladen werden.');}
}
if (!subjects[prefs.subject]) prefs.subject='de';
if (page==='lesson-room' && !host?.lessonId) page='board';
if (page==='join' && query.get('join')) {
  const previous=read('kd-student-'+query.get('join').toUpperCase());
  if(previous?.token) {student=previous;page='live';}
}
render();
request('network').then(result=>{net=result;if(page==='screen'||page==='games'||page==='lesson-room') render();}).catch(()=>{});
void poll();
setInterval(poll,900);
setInterval(tickClock,200);
