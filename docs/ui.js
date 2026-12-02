const paths = {
  plan:'M5 4h14v16H5z M8 8h8m-8 4h8m-8 4h5',calendar:'M4 6h16v14H4z M8 3v6m8-6v6M4 10h16m-12 4h2m4 0h2m-8 3h2',
  people:'M9 10a3 3 0 1 0 0-6 3 3 0 0 0 0 6Zm-5 9v-2a4 4 0 0 1 4-4h2a4 4 0 0 1 4 4v2m1-15a3 3 0 0 1 0 6m5 9v-2a4 4 0 0 0-3-4',
  book:'M4 5h6a2 2 0 0 1 2 2v13a3 3 0 0 0-3-3H4zm16 0h-6a2 2 0 0 0-2 2v13a3 3 0 0 1 3-3h5z',
  board:'M3 4h18v13H3zm9 13v4m-4 0h8', game:'M7 8h10c2 0 3 2 4 6s-1 6-4 3l-2-2H9l-2 2c-3 3-5 1-4-3s2-6 4-6Zm1 2v5m-2.5-2.5h5m5-.5h.01m3 2h.01',
  help:'M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20Zm-3-13a3 3 0 1 1 4.5 2.6C12 12.5 12 13 12 14m0 3h.01',
  join:'M11 4H5v16h6m2-13 5 5-5 5m5-5H8',plus:'M12 5v14M5 12h14',play:'m8 5 12 7-12 7z',chevron:'m9 6 6 6-6 6',
  clock:'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18Zm0-14v5l3 2', layers:'m12 3 9 5-9 5-9-5zm-9 9 9 5 9-5m-18 4 9 5 9-5',
  pencil:'m4 16-1 5 5-1L20 8l-4-4Zm9-9 4 4', copy:'M8 8h12v12H8zM4 16V4h12', x:'m6 6 12 12M6 18 18 6',
  check:'m4 12 5 5L20 6', up:'m5 15 7-7 7 7', down:'m5 9 7 7 7-7',undo:'M8 4 3 9l5 5M3 9h11a6 6 0 0 1 0 12',
  trash:'M4 6h16M9 6V3h6v3m3 0-1 14H7L6 6m4 4v6m4-6v6', chart:'M4 4v16h16M9 16v-4m5 4V8m5 8v-6',
  expand:'M9 3H3v6m12-6h6v6M3 15v6h6m12-6v6h-6', link:'M10 13a4 4 0 0 0 6 0l3-3a4 4 0 0 0-6-6l-1 1m2 6a4 4 0 0 0-6 0l-3 3a4 4 0 0 0 6 6l1-1'
};
export const e = value => String(value ?? '').replace(/[&<>"']/g,char=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[char]);
export const icon = key => paths[key] ? '<svg aria-hidden="true" class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="'+paths[key]+'"/></svg>' : '';
const iconLabels = {x:'Schließen',plus:'Hinzufügen',trash:'Entfernen',up:'Nach oben',down:'Nach unten'};
export const btn = (label,action,{key='',style='',id='',disabled=false}={}) => '<button type="button" class="btn '+style+'" data-action="'+action+'" data-id="'+e(id)+'" '+(disabled?'disabled ':'')+(!label?'aria-label="'+e(iconLabels[key]||key)+'" ':'')+'>'+icon(key)+e(label)+'</button>';
export const opt = (value,label,selected) => '<option value="'+e(value)+'" '+(value===selected?'selected':'')+'>'+e(label)+'</option>';
export const field = (label,markup) => '<label class="field"><span>'+e(label)+'</span>'+markup.replace(/^<(input|select|textarea)\b/,tag=>tag+' aria-label="'+e(label)+'"')+'</label>';
export const input = (name,value='',attr='') => '<input name="'+name+'" value="'+e(value)+'" '+attr+'>';
export const area = (name,value='',attr='') => '<textarea name="'+name+'" '+attr+'>'+e(value)+'</textarea>';
export const select = (name,options,attr='') => '<select name="'+name+'" '+attr+'>'+options+'</select>';
export const tag = (text,c='') => '<span class="tag '+c+'">'+e(text)+'</span>';
export const brand = '<button type="button" class="brand" data-action="home" aria-label="KlassenDeck Startseite"><img src="./mark.svg" alt=""><span>KlassenDeck<span>Dein Unterrichtsdeck</span></span></button>';
export const mins = lesson => (lesson?.phases || []).reduce((n,p)=>n+Number(p.min),0);
export const slideImage = img => typeof img === 'string' && /^data:image\/(png|jpeg|webp|gif);base64,[A-Za-z0-9+/=]+$/.test(img) ? '<img src="'+img+'" alt="Bild zur Folie">' : '';
