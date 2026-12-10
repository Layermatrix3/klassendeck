import { el, icon, moduleCard } from '../../shared/ui/components.js';
import { modules } from '../../shared/ui/modules.js';
import { applyTheme, readTheme, themes } from '../../shared/ui/theme.js';

const sections = [
  ['overview', 'Übersicht', 'Übersicht'],
  ['games', 'Lernspiele', 'Spiele'],
  ['classes', 'Meine Klassen', 'Klassen'],
  ['rooms', 'Unterrichtsräume', 'Räume'],
  ['results', 'Ergebnisse', 'Ergebnisse'],
  ['settings', 'Einstellungen', 'Optionen']
];
const futureText = {
  classes: 'Hier kannst du später deine Klassen organisieren und verwalten.',
  rooms: 'Hier können später gemeinsame Unterrichtsräume erstellt werden. Die öffentlichen Spielräume der Lernspiele bleiben verfügbar.',
  results: 'Hier werden später die Lernergebnisse deiner Klassen angezeigt.'
};
const role = account => account.role === 'admin' ? 'Administrator' : 'Lehrkraft';
const initials = name => [...name.trim().split(/\s+/).slice(0,2).map(part => [...part][0] || '')].join('').toLocaleUpperCase('de');
const date = () => new Intl.DateTimeFormat('de-DE', {weekday:'long', day:'numeric', month:'long', year:'numeric'}).format(new Date());

export function mountHub(main, initialAccount, { logout }) {
  let account = initialAccount;
  let section = 'overview';
  const profileName = el('strong');
  const profileRole = el('small');
  const avatar = el('span', {class:'avatar'});
  const notice = el('div', {class:'hub-notice', role:'status'});
  const content = el('div', {class:'hub-content', id:'hub-content'});
  const dateLabel = el('p', {class:'hub-date'}, date());
  const error = el('p', {class:'message error', role:'alert', hidden:''});
  const profile = el('details', {class:'profile-menu'},
    el('summary', {'aria-label':'Profilmenü'}, avatar, el('span', {class:'profile-label'}, profileName, profileRole), icon('chevron')),
    el('div', {class:'profile-popover'}, el('button', {type:'button', onClick:()=> go('settings')}, icon('settings'), 'Einstellungen'),
      el('button', {type:'button', onClick:()=> signOut()}, icon('logout'), 'Abmelden')));
  const nav = el('nav', {class:'hub-nav', 'aria-label':'Hauptnavigation'});
  const sidebar = el('aside', {class:'hub-sidebar'}, el('a', {href:'/', class:'hub-brand'}, el('img', {src:'/shared/assets/klassendeck.svg', alt:'', width:46, height:46}), el('span', {}, 'KlassenDeck', el('small', {}, 'Dein digitaler Klassenraum'))),
    el('div', {class:'nav-caption'}, 'ARBEITSBEREICH'), nav,
    el('div', {class:'sidebar-bottom'}, 'KlassenDeck · 0.2'));
  const shell = el('div', {class:'hub-shell'}, sidebar,
    el('section', {class:'hub-workspace'}, el('header', {class:'hub-header'}, el('div', {class:'header-title'}, el('img', {class:'mobile-brand', src:'/shared/assets/klassendeck.svg', alt:'KlassenDeck', width:42,height:42}), el('div',{},dateLabel, el('span', {class:'header-section'}))), profile), notice, error, content));
  const buttons = new Map();
  shell.addEventListener('click', event => { if (!profile.contains(event.target)) profile.open=false; });
  shell.addEventListener('keydown', event => {
    if (event.key==='Escape' && profile.open) { profile.open=false; profile.querySelector('summary').focus(); }
  });
  for (const [id,label,short] of sections) {
    const button = el('button', {class:'nav-item', type:'button', 'aria-label':label, onClick:()=>go(id)}, icon(id), el('span', {class:'nav-label'}, label), el('span', {class:'nav-short'}, short));
    buttons.set(id,button); nav.append(button);
  }
  main.replaceChildren(shell);
  async function signOut() {
    error.hidden = true;
    const controls = [...shell.querySelectorAll('[data-logout]'), profile.querySelector('.profile-popover button:last-child')];
    controls.forEach(button => button.disabled = true);
    try { await logout(); }
    catch (err) { error.textContent = err.message; error.hidden = false; controls.forEach(button => button.disabled = false); profile.open = false; }
  }
  function heading(title, description) { return el('div', {class:'page-heading'}, el('h1', {tabindex:'-1'}, title), el('p', {}, description)); }
  function moduleGrid() { return el('div', {class:'module-grid'}, modules.map(moduleCard)); }
  function quick(id, title, description, href = null) {
    const children = [el('span', {class:'quick-icon'}, icon(id)), el('span', {class:'quick-copy'}, el('strong',{},title), el('small',{},description)), icon('chevron')];
    return href ? el('a', {href, class:'quick-item'}, children) : el('button', {type:'button', class:'quick-item', onClick:()=>go(id)}, children);
  }
  function overview() {
    return [
      el('section', {class:'welcome-panel'}, el('div', {}, el('span', {class:'welcome-kicker'}, role(account).toUpperCase() + ' · DEIN KLASSENDECK'), el('h1', {tabindex:'-1'}, 'Hallo, ' + account.name + '!'), el('p', {}, 'Alles für deinen digitalen Unterricht an einem Ort.'), el('button', {class:'welcome-button', type:'button', onClick:()=>go('games')}, 'Lernspiele entdecken', icon('arrow'))),
        el('img', {class:'welcome-logo', src:'/shared/assets/klassendeck.svg', alt:''})),
      el('section', {class:'hub-section'}, el('div', {class:'section-title'}, el('div', {}, el('h2', {}, 'Deine Lernspiele'), el('p', {}, 'Spielen, lernen und Neues entdecken.')), el('button', {class:'text-button', type:'button', onClick:()=>go('games')}, 'Alle Spiele', icon('arrow'))), moduleGrid()),
      el('section', {class:'hub-section'}, el('div', {class:'section-title'}, el('h2', {}, 'Schnellzugriff')), el('div', {class:'quick-grid'}, quick('games','Lernspiele','Alle Module im Überblick'), quick('settings','Erscheinungsbild & Profil','KlassenDeck personalisieren'), account.role === 'admin' ? quick('invite','Einladungen verwalten','Lehrkräfte einladen und Status prüfen','/einladungen') : null))
    ];
  }
  function settings() {
    const options = el('div', {class:'theme-options', role:'group', 'aria-label':'Erscheinungsbild'});
    for (const [value,label] of Object.entries(themes)) {
      const button = el('button', {type:'button', class:'theme-option', 'aria-pressed':String(readTheme()===value), 'data-theme-value':value, onClick:()=>{
        applyTheme(value,true);
        for (const b of options.children) b.setAttribute('aria-pressed',String(b.dataset.themeValue===value));
      }}, icon(value==='light'?'sun':value==='dark'?'moon':'system'), label);
      options.append(button);
    }
    const row = (label,value)=>el('div',{class:'setting-row'},el('span',{},label),el('strong',{},value));
    return [heading('Einstellungen','Passe KlassenDeck an deine Bedürfnisse an.'),
      el('section',{class:'settings-card'},el('h2',{},'Profil'),el('dl',{class:'profile-data'}, ...[['Name',account.name],['Benutzername',account.username],['Rolle',role(account)],['Kontostatus',account.access_status==='restricted'?'Eingeschränkt':'Aktiv']].map(([label,value])=>el('div',{class:'setting-row'},el('dt',{},label),el('dd',{},value))))),
      el('section',{class:'settings-card'},el('h2',{},'Erscheinungsbild'),el('p',{class:'muted'},'Deine Auswahl wird lokal in diesem Browser gespeichert.'), options),
      el('section',{class:'settings-card'},el('h2',{},'Über KlassenDeck'),row('Version','0.2 · Entwicklungsphase 2'),el('p',{class:'muted'},'Eine modulare Bildungsplattform für Lehrkräfte und Schüler.'),el('p',{class:'muted'},'Installierbar in unterstützten Browsern. Für Anmeldung und Unterricht ist eine Serververbindung erforderlich.')),
      el('button',{class:'logout-button',type:'button','data-logout':'',onClick:signOut},icon('logout'),'Abmelden')];
  }
  function render() {
    for(const [id,b] of buttons) {
      if(id===section)b.setAttribute('aria-current','page');else b.removeAttribute('aria-current');
    }
    shell.querySelector('.header-section').textContent=sections.find(([id])=>id===section)[1];
    if(section==='overview') content.replaceChildren(...overview());
    else if(section==='games')content.replaceChildren(heading('Lernspiele','Entdecke die Lernmodule von KlassenDeck.'),moduleGrid());
    else if(section==='settings')content.replaceChildren(...settings());
    else content.replaceChildren(heading(sections.find(([id])=>id===section)[1], 'Dein digitaler Unterricht entwickelt sich weiter.'),el('section',{class:'coming-panel'},el('div',{class:'coming-icon'},icon(section)),el('span',{class:'coming-badge'},'Demnächst verfügbar'),el('h2',{},'Hier entsteht etwas Neues.'),el('p',{},futureText[section]),el('button',{type:'button',class:'secondary',onClick:()=>go('overview')},'Zur Übersicht')));
  }
  function go(id) {
    section=id; profile.open=false; render();
    content.querySelector('h1')?.focus({preventScroll:true});
    window.scrollTo(0,0);
  }
  function update(current) {
    const changed = account.name!==current.name || account.username!==current.username || account.role!==current.role || account.access_status!==current.access_status || account.access_reason!==current.access_reason;
    account=current;
    dateLabel.textContent=date();
    profileName.textContent=current.name; profileRole.textContent=role(current); avatar.textContent=initials(current.name);
    const restricted=current.role==='teacher' && current.access_status==='restricted';
    notice.hidden=!restricted;
    notice.textContent=restricted?'Dein Konto ist eingeschränkt. Lehrkraft-Funktionen sind nicht verfügbar. Öffentliche Lernspiele bleiben zugänglich.'+(current.access_reason?' Hinweis: '+current.access_reason:''):'';
    if(changed) render();
  }
  update(initialAccount); render();
  return { update };
}
