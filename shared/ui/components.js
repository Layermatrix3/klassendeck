export function el(tag, attrs = {}, ...children) {
  const node = document.createElement(tag);
  for (const [key, value] of Object.entries(attrs)) {
    if (value == null) continue;
    if (key === 'class') node.className = value;
    else if (key.startsWith('on') && typeof value === 'function') node.addEventListener(key.slice(2).toLowerCase(), value);
    else node.setAttribute(key, value);
  }
  node.append(...children.flat(Infinity).filter(child => child != null));
  return node;
}
const shapes = {
  overview: '<rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/><rect x="14" y="14" width="7" height="7" rx="1.5"/>',
  games: '<rect x="3" y="6" width="18" height="12" rx="5"/><path d="M7 12h6M10 9v6M16.5 10.5h.01M18 13.5h.01"/>',
  classes: '<circle cx="9" cy="8" r="3"/><path d="M2 20v-2a7 7 0 0 1 14 0v2M16 5a3 3 0 0 1 0 6M22 20v-2a6 6 0 0 0-5-6"/>',
  rooms: '<rect x="4" y="3" width="16" height="16" rx="2"/><path d="M9 22h6M12 19v3M8 8h8M8 12h5"/>',
  results: '<path d="M4 20h16M7 16v-5M12 16V4M17 16V8"/>',
  settings: '<circle cx="12" cy="12" r="3"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3M5 5l2 2M17 17l2 2M19 5l-2 2M7 17l-2 2"/><circle cx="12" cy="12" r="7"/>',
  arrow: '<path d="M5 12h14m-6-6 6 6-6 6"/>',
  chevron: '<path d="m9 6 6 6-6 6"/>',
  profile: '<circle cx="12" cy="8" r="4"/><path d="M4 21v-2a8 8 0 0 1 16 0v2"/>',
  invite: '<path d="M3 6h18v12H3zM3 6l9 7 9-7"/>',
  sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M2 12h2M20 12h2M5 5l1 1M18 18l1 1M19 5l-1 1M6 18l-1 1"/>',
  moon: '<path d="M20 15a9 9 0 0 1-11-11 9 9 0 1 0 11 11Z"/>',
  system: '<rect x="3" y="4" width="18" height="13" rx="2"/><path d="M8 21h8M12 17v4"/>',
  logout: '<path d="M10 4H4v16h6M9 12h12m-4-4 4 4-4 4"/>'
};
export function icon(name) {
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg');
  for (const [k,v] of Object.entries({ viewBox:'0 0 24 24', fill:'none', stroke:'currentColor', 'stroke-width':'1.7', 'stroke-linecap':'round', 'stroke-linejoin':'round', 'aria-hidden':'true', class:'kd-icon' })) svg.setAttribute(k,v);
  // Only developer-authored SVG constants, never account or API data.
  svg.innerHTML = shapes[name] || shapes.overview;
  return svg;
}
export function moduleCard(module) {
  const content = [
    el('div', {class:'module-art ' + module.color}, el('img', {src:module.icon, alt:'', width:92, height:92}), el('span', {class:'module-state' + (module.href ? ' available' : '')}, module.href ? 'Verfügbar' : 'Demnächst verfügbar')),
    el('div', {class:'module-copy'}, el('span', {class:'module-subject'}, module.subject), el('h3', {}, module.name), el('p', {}, module.description),
      el('span', {class:'module-action'}, module.href ? ['Spiel öffnen', icon('arrow')] : 'In Entwicklung'))
  ];
  return module.href ? el('a', {class:'module-card', href:module.href}, content) : el('article', {class:'module-card future'}, content);
}
