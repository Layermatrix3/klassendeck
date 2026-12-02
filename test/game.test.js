import test from 'node:test';
import assert from 'node:assert/strict';
import {accepts,getQuestion} from '../docs/core/questions.js';
import {initialGame,transition} from '../docs/core/game.js';

test('Brüche: Gleichwertigkeit und vollständig gekürzte Antworten',()=>{
  const question={type:'math',answer:'1/2'};
  assert(accepts(question,'2/4'));
  assert(accepts(question,'0,5'));
  assert(!accepts(question,'1/0'));
  assert(!accepts(question,'-1/2'));
  assert(!accepts({...question,reduced:true},'2/4'));
  assert(!accepts({...question,reduced:true},'0,5'));
  assert(accepts({...question,reduced:true},'1/2'));
});

test('Keine bevorzugte Antwortposition in vollständigen Gruppen einer Partie',()=>{
  for (const size of [2,3,4,5,6]) {
    const pool=Array.from({length:9},(_,i)=>({prompt:String(i),answer:'Korrekt',options:['Korrekt',...Array.from({length:size-1},(_,j)=>'Falsch '+j)]}));
    for (const seed of [1,37,42,128,500,700_000,4_294_967_291]) {
      const counts=Array(size).fill(0);
      for (let i=0;i<120;i++) {
        const q=getQuestion(pool,seed,i);
        counts[q.options.indexOf(q.answer)]++;
      }
      assert.deepEqual(counts,Array(size).fill(120/size));
    }
  }
});

test('Lernmodus: richtig, Treffer, falsch, Wasser und Zeitablauf',()=>{
  const config={mode:'learn',size:6,count:1,time:15,special:false};
  const pool=[{answer:'dass',options:['das','dass'],explanation:'Leitet einen Nebensatz ein.'}];
  const board=[{name:'U-Boot',cells:[10,11,12]}];
  let g=initialGame(config,37,0);
  const act=(actor,type,other={},now=1)=>{
    g=transition(g,config,pool,actor,{type,revision:g.revision,...other},now,board);
    assert(g);
  };
  assert.equal(transition(g,config,pool,0,{type:'fire',revision:0,cell:10},1),undefined);
  act(0,'answer',{value:'dass'});
  assert.equal(g.phase,'target');
  act(0,'fire',{cell:10});
  act(1,'resolve');
  assert.equal(g.event.kind,'hit');
  assert.equal(g.turn,0);
  assert.equal(g.phase,'question');
  act(0,'answer',{value:'das'});
  assert.equal(g.event.kind,'wrong');
  assert.equal(g.event.answer,'dass');
  assert.equal(g.turn,1);
  act(1,'answer',{value:'dass'});
  act(1,'fire',{cell:20});
  act(0,'resolve');
  assert.equal(g.event.kind,'miss');
  assert.equal(g.turn,0);
  act(0,'timeout',{},g.deadline);
  assert.equal(g.event.kind,'timeout');
  assert.equal(g.turn,1);
});

test('Klassischer Modus: Bei Wasser wechselt der Zug ohne Frage',()=>{
  const config={mode:'plain',size:6,count:1,time:15,special:false};
  const game=initialGame(config,1,0);
  assert.equal(game.phase,'target');
  const pending=transition(game,config,[],0,{type:'fire',revision:0,cell:20},1);
  const result=transition(pending,config,[],1,{type:'resolve',revision:1},2,[{name:'Schiff',cells:[1,2]}]);
  assert.equal(result.phase,'target');
  assert.equal(result.turn,1);
});

