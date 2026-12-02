import test from 'node:test';
import assert from 'node:assert/strict';
import {createRoomService,POINTS} from '../docs/core/rooms.js';

function setup(mode,pool) {
  const service=createRoomService();
  const room=service.create({mode,subject:'de',title:'Testrunde',pool});
  const send=(key,body)=>service.dispatch(room.code,body?'POST':'GET',key,body);
  const join=name=>send(null,{action:'join',name}).token;
  return {room,send,join,host:body=>send(room.token,body)};
}
const question=id=>({id,type:'choice',prompt:'1 + 1?',answer:'2',options:['2','8']});

test('Quizpunkte bleiben bis zur Freigabe offen, summieren sich und ergeben geteilte Ränge',()=>{
  const {room,send,join,host}=setup('quiz',[question('q1'),question('q2')]);
  const a=join('Alpha'), b=join('Beta'), c=join('Gamma');
  assert.throws(()=>join('ALPHA'),/vergeben/);
  const open=host({action:'start'});
  send(a,{action:'answer',number:open.number,value:'2'});
  send(b,{action:'answer',number:open.number,value:'2'});
  send(c,{action:'answer',number:open.number,value:'8'});
  assert.equal(send(a).points,0);
  assert.throws(()=>send(a,{action:'answer',number:open.number,value:'2'}),/nicht mehr/);
  host({action:'close'});
  assert.equal(send(a).points,0);
  host({action:'reveal'});
  assert.equal(send(a).points,POINTS.answer);
  assert.equal(send(c).points,0);
  assert.equal(send(b).ranking,undefined);
  assert.equal(send(room.screen).ranking,undefined);
  host({action:'share-scores',visible:true});
  assert.deepEqual(send(room.screen).ranking,[
    {name:'Alpha',points:POINTS.answer,rank:1},{name:'Beta',points:POINTS.answer,rank:1},{name:'Gamma',points:0,rank:3}
  ]);
  const next=host({action:'next'});
  assert.equal(send(room.screen).ranking,undefined);
  send(a,{action:'answer',number:next.number,value:'2'});
  host({action:'close'});
  host({action:'reveal'});
  const result=host({action:'end'});
  assert.equal(result.ranking[0].points,POINTS.answer*2);
  assert.equal(send(a).points,POINTS.answer*2);
  host({action:'share-scores',visible:false});
  assert.equal(send(room.screen).ranking,undefined);
});

test('Flotten-Duell vergibt Trefferpunkte und den Versenkbonus genau einmal',()=>{
  const {send,join,host}=setup('plain',[]);
  const a=join('Nord'), b=join('Süd');
  host({action:'start'});
  const attacker=send(a).game.myTurn?a:b;
  const defender=attacker===a?b:a;
  const cells=send(defender).game.own[0].cells;
  for (const [index,cell] of cells.entries()) {
    const {game}=send(attacker);
    const command={action:'fire',revision:game.revision,cell};
    const current=(index+1)*POINTS.hit+(index===cells.length-1?POINTS.sink:0);
    assert.equal(send(attacker,command).points,current);
    assert.equal(send(attacker,command).points,current);
    assert.equal(send(defender).game.opponentPoints,current);
  }
  assert.equal(send(defender).points,0);
});
