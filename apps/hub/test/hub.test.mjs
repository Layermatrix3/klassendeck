import test from 'node:test';
import assert from 'node:assert/strict';

// Minimal DOM test harness, no browser/third-party dependency needed. Tests
// real hub render/update handlers, not visual layout or browser compatibility.
class MockNode {
  constructor(tag='') { this.tag=tag;this.children=[];this.attrs=new Map();this.dataset={};this.handlers={};this._text='';this.hidden=false; }
  set className(value){this.setAttribute('class',value);}
  get className(){return this.getAttribute('class')||'';}
  set textContent(value){this._text=String(value);this.children=[];}
  get textContent(){return this._text+this.children.map(n=>n.textContent).join('');}
  setAttribute(key,value){this.attrs.set(key,String(value));if(key.startsWith('data-'))this.dataset[key.slice(5).replace(/-([a-z])/g,(_,m)=>m.toUpperCase())]=String(value);if(key==='hidden')this.hidden=true;}
  getAttribute(key){return this.attrs.get(key)??null;}
  removeAttribute(key){this.attrs.delete(key);}
  addEventListener(name,fn){this.handlers[name]=fn;}
  append(...children){for(const node of children){if(node instanceof MockNode)this.children.push(node);else{const t=new MockNode('#text');t.textContent=node;this.children.push(t);}}}
  replaceChildren(...children){this._text='';this.children=[];this.append(...children);}
  focus(){}
  matches(selector){
    if(selector.startsWith('.'))return this.className.split(' ').includes(selector.slice(1));
    if(selector.startsWith('['))return this.attrs.has(selector.slice(1,-1));
    return this.tag===selector;
  }
  querySelectorAll(selector){return this.children.flatMap(n=>[...(n.matches(selector)?[n]:[]),...n.querySelectorAll(selector)]);}
  querySelector(selector){
    if(selector==='.profile-popover button:last-child')return this.querySelector('.profile-popover').children.at(-1);
    return this.querySelectorAll(selector)[0]??null;
  }
  contains(node){return this===node||this.children.some(c=>c.contains(node));}
  click(){return this.handlers.click?.({target:this});}
}
const root=new MockNode('html');
const storage=new Map();
Object.defineProperty(globalThis,'localStorage',{configurable:true,value:{getItem:key=>storage.get(key)??null,setItem:(key,value)=>storage.set(key,String(value))}});
globalThis.document={createElement:tag=>new MockNode(tag),createElementNS:(_ns,tag)=>new MockNode(tag),documentElement:root};
globalThis.window={addEventListener(){},scrollTo(){}};
const { mountHub } = await import('../hub.js');
const { readTheme, applyTheme } = await import('../../../shared/ui/theme.js');
const teacher = { name:'Test Lehrkraft', username:'testlehrkraft', role:'teacher', access_status:'active', access_reason:'' };

test('Hub renders actual account name, public game links, upcoming cards and all navigation sections', () => {
  const main=new MockNode('main');
  const hub=mountHub(main,teacher,{logout:async()=>{}});
  assert.match(main.textContent,/Hallo, Test Lehrkraft!/);
  assert.equal(main.querySelectorAll('.module-card').length,4);
  assert.equal(main.querySelectorAll('.module-card').filter(n=>n.tag==='a').length,2);
  assert.match(main.textContent,/Demnächst verfügbar/);
  assert.doesNotMatch(main.textContent,/Einladungen verwalten/);
  const links=main.querySelectorAll('.nav-item');
  assert.equal(links.length,6);
  assert.equal(links[0].getAttribute('aria-current'),'page');
  for(const idx of [2,3,4]){
    links[idx].click();
    assert.match(main.textContent,/Demnächst verfügbar/);
    assert.equal(links[idx].getAttribute('aria-current'),'page');
  }
  links[1].click();assert.equal(main.querySelectorAll('.module-card').length,4);
  links[5].click();assert.match(main.textContent,/testlehrkraft/);
  hub.update({...teacher,access_status:'restricted',access_reason:'Testhinweis'});
  assert.match(main.querySelector('.hub-notice').textContent,/Testhinweis/);
  assert.match(main.textContent,/Eingeschränkt/);
  links[0].click();assert.equal(main.querySelectorAll('.module-card').filter(n=>n.tag==='a').length,2);
  hub.update(teacher);assert.equal(main.querySelector('.hub-notice').hidden,true);
});

test('Admin retains invitation link; account values are inserted as text; settings logout works', async () => {
  const main=new MockNode('main');
  let logoutCount=0;
  mountHub(main,{...teacher,role:'admin',name:'<Test Admin>'},{logout:async()=>{logoutCount++;}});
  assert.match(main.textContent,/Hallo, <Test Admin>!/);
  assert.equal(main.querySelectorAll('.quick-item').find(n=>n.getAttribute('href')==='/einladungen')?.tag,'a');
  main.querySelectorAll('.nav-item')[5].click();
  await main.querySelector('.logout-button').click();
  assert.equal(logoutCount,1);
});

test('Appearance defaults to system, updates and persists locally, invalid choices are rejected', () => {
  storage.clear();assert.equal(readTheme(),'system');
  const main=new MockNode('main');
  mountHub(main,teacher,{logout:async()=>{}});
  main.querySelectorAll('.nav-item')[5].click();
  const options=main.querySelectorAll('.theme-option');
  for(const theme of ['dark','light','system']){
    options.find(n=>n.dataset.themeValue===theme).click();
    assert.equal(readTheme(),theme);
    assert.equal(root.dataset.appearance,theme);
    assert.equal(options.filter(n=>n.getAttribute('aria-pressed')==='true').length,1);
  }
  assert.equal(applyTheme('invalid',true),'system');
  assert.equal(readTheme(),'system');
});
