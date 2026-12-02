import {createRoomService} from './core/rooms.js?v=2';

const server = createRoomService();
const prefix = 'klassendeck-v1-';
let hosting;
let client;
let outgoing = null;
let loading;
let sequence = 0;
const roomId = code=>prefix+code.toLowerCase();
const fault = (status,message)=>Object.assign(Error(message),{status});
const connectionLost = ()=>fault(503,'Verbindung unterbrochen. Der KlassenDeck-Tab der Lehrkraft muss geöffnet bleiben.');

async function peerLibrary() {
  loading ||= new Promise((resolve,reject)=>{
    const script = document.createElement('script');
    script.src = new URL('./vendor/peerjs.min.js',import.meta.url);
    script.onload = ()=>window.Peer ? resolve(window.Peer) : reject(connectionLost());
    script.onerror = ()=>reject(connectionLost());
    document.head.append(script);
  }).catch(error=>{loading=null;throw error;});
  return loading;
}

async function newPeer(id) {
  const Peer = await peerLibrary();
  const peer = id ? new Peer(id) : new Peer();
  peer.on('disconnected',()=>{
    if (!peer.destroyed) {
      try {peer.reconnect();} catch {}
    }
  });
  return new Promise((resolve,reject)=>{
    const timeout=setTimeout(()=>failed(connectionLost()),8500);
    function failed(error) {
      clearTimeout(timeout);
      peer.off('open',opened);
      peer.off('error',failed);
      peer.destroy();
      reject(error);
    }
    function opened() {
      clearTimeout(timeout);
      peer.off('error',failed);
      resolve(peer);
    }
    peer.once('error',failed);
    peer.once('open',opened);
  });
}

function acceptConnection(channel,room,channels) {
  if (channels.size>=110) {channel.close();return;}
  channels.add(channel);
  channel.on('close',()=>channels.delete(channel));
  channel.on('error',()=>{channels.delete(channel);channel.close();});
  channel.on('data',message=>{
    if (!message || !Number.isSafeInteger(message.id) || !['GET','POST'].includes(message.method)) return;
    if (message.body && JSON.stringify(message.body).length>200_000) {
      channel.send({id:message.id,status:413,error:'Die Anfrage ist zu groß.'});
      return;
    }
    try {
      // Host actions stay in the teacher's tab; guests send only their own session or projection key.
      const credential = message.key===room.token ? null : message.key;
      const data = server.dispatch(room.code,message.method,credential,message.body,message.knownBoard);
      channel.send({id:message.id,data});
    } catch (error) {
      channel.send({id:message.id,status:error.status||500,error:error.status?error.message:'Der Raum konnte die Anfrage nicht verarbeiten.'});
    }
  });
}

export function forgetBrowserRoom() {
  if (!hosting) return;
  const {peer,room,timer}=hosting;
  clearInterval(timer);
  server.discard(room.code);
  peer.destroy();
  hosting=null;
}

async function create(body) {
  forgetBrowserRoom();
  for(let attempt=0;attempt<4;attempt++) {
    const room=server.create(body);
    try {
      const peer=await newPeer(roomId(room.code));
      const channels=new Set();
      peer.on('error',()=>{});
      peer.on('connection',channel=>acceptConnection(channel,room,channels));
      hosting={room,peer,timer:setInterval(server.sweep,1000)};
      return room;
    } catch (error) {
      server.discard(room.code);
      if(error.type!=='unavailable-id') throw fault(503,'Der Online-Verbindungsdienst ist gerade nicht erreichbar.');
    }
  }
  throw fault(503,'Es konnte kein freier Online-Raum eröffnet werden.');
}

async function clientPeer() {
  if(client?.peer && !client.peer.destroyed) return client.peer;
  if(client?.pending) return client.pending;
  client={pending:newPeer().then(peer=>{
    peer.on('error',()=>{});
    client={peer};
    return peer;
  }).catch(()=>{client=null;throw connectionLost();})};
  return client.pending;
}

async function dial(code) {
  const peer=await clientPeer();
  if (outgoing?.code===code && outgoing.channel.open) return outgoing;
  if (outgoing?.code===code && outgoing.opening) return outgoing.opening;
  outgoing?.channel.close();
  const channel=peer.connect(roomId(code),{reliable:true});
  if (!channel) throw connectionLost();
  const connection={code,channel,calls:new Map()};
  outgoing=connection;
  connection.opening=new Promise((resolve,reject)=>{
    const timeout=setTimeout(()=>failed(connectionLost()),8500);
    function failed(error) {
      clearTimeout(timeout);
      peer.off('error',unavailable);
      connection.opening=null;
      if(outgoing===connection) outgoing=null;
      reject(error);
      channel.close();
    }
    function unavailable(error) {
      if(error.type==='peer-unavailable') failed(fault(404,'Raumcode nicht gefunden. Prüfe den Code und ob der Tab der Lehrkraft noch geöffnet ist.'));
    }
    peer.on('error',unavailable);
    channel.once('open',()=>{
      clearTimeout(timeout);
      peer.off('error',unavailable);
      connection.opening=null;
      resolve(connection);
    });
    channel.on('data',message=>{
      const call=connection.calls.get(message?.id);
      if (!call) return;
      clearTimeout(call.timer);
      connection.calls.delete(message.id);
      if (message.status) call.reject(fault(message.status,message.error));
      else call.resolve(message.data);
    });
    channel.on('close',()=>{
      if(connection.opening) failed(connectionLost());
      if(outgoing===connection) outgoing=null;
      for(const call of connection.calls.values()) {
        clearTimeout(call.timer);
        call.reject(connectionLost());
      }
      connection.calls.clear();
    });
    channel.on('error',()=>{if(connection.opening) failed(connectionLost());else channel.close();});
  });
  return connection.opening;
}

export async function browserRequest(path,{method='GET',key,body}={}) {
  if(path==='network') return {lan:''};
  if(path==='rooms' && method==='POST') return create(body);
  const match=/^rooms\/([A-HJ-NP-Z2-9]{5})(?:\?board=(\d+))?$/.exec(path);
  if(!match) throw fault(404,'Raumcode nicht gefunden. Prüfe den Code und versuche es erneut.');
  const [,code,knownBoard]=match;
  if(hosting?.room.code===code) return server.dispatch(code,method,key,body,knownBoard);
  const connection=await dial(code);
  const id=++sequence;
  return new Promise((resolve,reject)=>{
    const timer=setTimeout(()=>{
      connection.calls.delete(id);
      connection.channel.close();
      reject(connectionLost());
    },6500);
    connection.calls.set(id,{resolve,reject,timer});
    try { connection.channel.send({id,method,key,body,knownBoard}); }
    catch {
      clearTimeout(timer);
      connection.calls.delete(id);
      connection.channel.close();
      reject(connectionLost());
    }
  });
}
