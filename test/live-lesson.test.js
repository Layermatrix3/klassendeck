import test from 'node:test';
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {createInterface} from 'node:readline';
import {fileURLToPath} from 'node:url';

test('Live-Stunde veröffentlicht ausschließlich freigegebene Tafel und anonyme Antworten', {timeout:8000}, async t=>{
  const server=spawn(process.execPath,[fileURLToPath(new URL('../server.mjs',import.meta.url))],{
    env:{...process.env,PORT:'0'},stdio:['ignore','pipe','inherit']
  });
  t.after(()=>server.kill());
  const output=createInterface({input:server.stdout});
  const firstLine=await new Promise((resolve,reject)=>{
    output.once('line',resolve);
    server.once('error',reject);
    server.once('exit',code=>reject(new Error('Serverstart fehlgeschlagen: '+code)));
  });
  const origin=firstLine.match(/http:\/\/localhost:\d+/)?.[0];
  assert(origin);
  async function send(path,key,body) {
    const response=await fetch(origin+'/api/rooms'+path,{
      method:body?'POST':'GET',
      headers:{...(key?{Authorization:'Bearer '+key}:{}),...(body?{'Content-Type':'application/json'}:{})},
      body:body?JSON.stringify(body):undefined
    });
    return {status:response.status,data:await response.json()};
  }
  const task={id:'q',prompt:'1 + 1?',answer:'2',options:['2','8'],type:'choice',explanation:'Eins und eins.'};
  const {data:room}=await send('',null,{mode:'lesson',title:'Kopfrechnen',subject:'ma',pool:[task],notes:'Privater Text'});
  const path='/'+room.code;
  const {data:{token}}=await send(path,null,{action:'join',name:'P1'});
  const starting=await send(path,room.token,{action:'start',board:{id:'slide-1',title:'Tafel',text:'Willkommen',notes:'Privater Text'}});
  assert.equal(starting.data.stage,'teaching');
  const {data:student}=await send(path,token);
  assert.equal(student.board.text,'Willkommen');
  assert.equal(student.board.notes,undefined);
  assert.equal(student.players,undefined);
  assert.equal(student.tasks,undefined);
  const known=await send(path+'?board='+student.boardRevision,token);
  assert.equal(known.data.boardRevision,student.boardRevision);
  assert.equal(known.data.board,undefined);
  assert.equal((await send(path,token,{action:'show',board:{title:'Unbefugt'}})).status,409);
  const question=await send(path,room.token,{action:'ask',questionId:task.id});
  assert.equal(question.data.stage,'open');
  assert.equal((await send(path,token,{action:'answer',value:'2',number:question.data.number})).status,200);
  assert.equal((await send(path,token,{action:'answer',value:'8',number:question.data.number})).status,409);
  const before=await send(path,room.screen);
  assert.equal(before.data.solution,undefined);
  assert.equal(before.data.distribution,undefined);
  assert.equal(before.data.players,undefined);
  await send(path,room.token,{action:'close'});
  await send(path,room.token,{action:'reveal'});
  const revealed=await send(path,room.screen);
  assert.equal(revealed.data.solution.answer,'2');
  assert.equal(revealed.data.distribution.find(option=>option.label==='2').count,1);
  const returned=await send(path,room.token,{action:'show'});
  assert.equal(returned.data.stage,'teaching');
  assert.equal(returned.data.solution,undefined);
  const late=await send(path,null,{action:'join',name:'P2'});
  assert.equal(late.data.state.board.title,'Tafel');
  await send(path,room.token,{action:'end'});
  const ended=await send(path,token);
  assert.equal(ended.data.stage,'ended');
  assert.equal(ended.data.board,undefined);
});
