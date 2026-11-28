import {MULTIPLAYER_LIMITS,RemoteSnapshotBuffer,parseServerMessage,sanitizeLocalState,validRoom} from './multiplayer-state.js?v=20261016-r38-multiplayer';

const noop=()=>{},DEFAULT_NOW=()=>globalThis.performance?.now?.()??Date.now();
const SOFT_BUFFER=256*1024,HARD_BUFFER=1024*1024;
const GAP=(a,b)=>Math.hypot(a[0]-b[0],a[1]-b[1],a[2]-b[2]);
/* One instance, one existing animation loop. No RAF or 10 Hz interval is owned
 * here. The sole recurring timer is the established connection's heartbeat;
 * a visible aerial scene may legitimately stop the application's RAF. */
export class CampusMultiplayerClient {
 constructor({onStatus=noop,onPlayers=noop,environment={}}={}){
  this.onStatus=typeof onStatus==='function'?onStatus:noop;this.onPlayers=typeof onPlayers==='function'?onPlayers:noop;
  this.env={location:globalThis.location,document:globalThis.document,WebSocket:globalThis.WebSocket,now:DEFAULT_NOW,setTimeout:globalThis.setTimeout.bind(globalThis),clearTimeout:globalThis.clearTimeout.bind(globalThis),random:Math.random,...environment};
  this.buffer=new RemoteSnapshotBuffer();this.running=false;this.generation=0;this.socket=null;this.timers={connect:null,reconnect:null,heartbeat:null};this.lastAccepted=null;this.lastReceivedAt=0;
  this.status={id:null,nick:'',room:'',count:0,capacity:24,state:'offline',code:null};this.lastStatus='';this.welcomed=false;this.room='auto';this.local=null;this.lastSent=null;this.lastGround=null;this.seq=0;this.retryAttempt=0;this.clockOffset=0;this.nextSendAt=0;this.nextPingAt=Infinity;this.pendingPing=null;this.pendingTeleport=false;this.lastTeleportAt=-Infinity;this.teleportNotBefore=0;this.movementErrors=0;this.resumePending=false;this.badMessages=[];this.lastNow=0;this.lastError=null;
  this.visibility=()=>this._visibility();
 }
 start(){
  if(this.running)return;
  const loc=this.env.location;
  if(!loc||!['http:','https:'].includes(loc.protocol)||!loc.host||typeof this.env.WebSocket!=='function'){this._status({state:'offline',code:'unavailable'});return;}
  const rooms=new URLSearchParams(loc.search||'').getAll('room');
  if(rooms.length>1||(rooms.length===1&&!validRoom(rooms[0]))){this._status({state:'offline',code:'bad_room'});return;}
  this.room=rooms[0]||'auto';this.url=`${loc.protocol==='https:'?'wss:':'ws:'}//${loc.host}/multiplayer/ws`;
  this.running=true;this.retryAttempt=0;this.lastError=null;this.pendingTeleport=false;this.teleportNotBefore=0;this.movementErrors=0;
  this.env.document?.addEventListener?.('visibilitychange',this.visibility);
  this._connect();
 }
 stop(){
  this.running=false;this.generation++;this._clearTimers();this._closeSocket();this.env.document?.removeEventListener?.('visibilitychange',this.visibility);this._resetSession();this.local=null;this.lastGround=null;this.pendingTeleport=false;this._status({id:null,nick:'',count:0,state:'offline',code:null});this._players([]);
 }
 tick(timeMs,localState){
  try{
   const now=this._now(timeMs),local=sanitizeLocalState(localState);
   if(local){this.local=local;if(local.active)this.lastGround={...local,p:[...local.p]};}
   if(this.running&&this.welcomed){
    if(now-this.lastReceivedAt>45000){this._disconnect('timeout');this._players([]);return [];}
    if(now>=this.nextPingAt){this._ping(now);this._heartbeatTimer();}
    if(!this._hidden()&&local&&now>=this.nextSendAt){
     if(this.resumePending){if(this.lastSent&&GAP(local.p,this.lastSent.p)>2)this.markTeleport();this.resumePending=false;}
     this._sendLocal(now);
    }
   }
   const entries=this.sample(now);this._players(entries);return entries;
  }catch{return []; /* A network failure must not interrupt single-player. */}
 }
 markTeleport(){this.pendingTeleport=true;this.nextSendAt=0;}
 sample(timeMs=this.env.now()){
  return this.welcomed?this.buffer.sample(timeMs+this.clockOffset):[];
 }
 _now(at=this.env.now()){if(Number.isFinite(at))this.lastNow=Math.max(this.lastNow,at);return this.lastNow;}
 _hidden(){return this.env.document?.hidden===true;}
 _status(patch){
  this.status={...this.status,...patch};const key=JSON.stringify(this.status);
  if(key===this.lastStatus)return;this.lastStatus=key;
  try{this.onStatus({...this.status});}catch{/* Subscriber errors are isolated. */}
 }
 _players(entries){try{this.onPlayers(entries);}catch{/* Subscriber errors are isolated. */}}
 _clear(name){if(this.timers[name]!==null)this.env.clearTimeout(this.timers[name]);this.timers[name]=null;}
 _clearTimers(){for(const name of Object.keys(this.timers))this._clear(name);}
 _later(name,ms,fn){
  this._clear(name);const generation=this.generation;
  const timer=this.env.setTimeout(()=>{if(this.timers[name]!==timer)return;this.timers[name]=null;if(this.running&&generation===this.generation)fn();},ms);this.timers[name]=timer;
 }
 _closeSocket(){
  const ws=this.socket;this.socket=null;if(!ws)return;
  ws.onopen=ws.onmessage=ws.onclose=ws.onerror=null;
  try{if(ws.readyState===0||ws.readyState===1)ws.close(1000,'reconnect');}catch{}
 }
 _resetSession(){
  this.welcomed=false;this.buffer.reset();this.seq=0;this.lastSent=null;this.lastAccepted=null;this.nextSendAt=0;this.nextPingAt=Infinity;this.pendingPing=null;this.badMessages=[];this.lastTeleportAt=-Infinity;
 }
 _connect(){
  if(!this.running)return;
  this.generation++;this._clearTimers();this._closeSocket();this._resetSession();
  this._status({id:null,nick:'',count:0,room:this.room==='auto'?'':this.room,state:this.retryAttempt?'reconnecting':'connecting',code:this.lastError});
  const generation=this.generation;let ws;
  try{ws=new this.env.WebSocket(this.url);}catch{this._disconnect('network');return;}
  this.socket=ws;
  const current=()=>this.running&&this.generation===generation&&this.socket===ws;
  ws.onopen=()=>{
   if(!current())return;
   if(!this._send({t:'hello',v:1,room:this.room}))return;
   this._later('connect',5000,()=>this._disconnect('hello_timeout'));
  };
  ws.onmessage=event=>{if(current())this._receive(event.data);};
  ws.onerror=()=>{if(current())this._disconnect('network');};
  ws.onclose=event=>{
   if(!current())return;
   const fatal=event.code===1008&&['bad_protocol','bad_message'].includes(this.lastError);
   this._disconnect(this.lastError||'network',0,fatal);
  };
  this._later('connect',10000,()=>this._disconnect('open_timeout'));
 }
 _disconnect(code='network',retryAfterMs=0,fatal=false){
  if(!this.running)return;
  this.generation++;this._clearTimers();this._closeSocket();this._resetSession();this.lastError=code;
  this._status({id:null,nick:'',count:0,state:fatal?'offline':'reconnecting',code});this._players([]);
  if(fatal){this.running=false;this.env.document?.removeEventListener?.('visibilitychange',this.visibility);return;}
  const base=Math.min(15000,1000*2**Math.min(this.retryAttempt,4));this.retryAttempt++;
  const random=Math.max(0,Math.min(1,this.env.random()));
  const delay=Math.max(retryAfterMs,Math.min(15000,base*(0.8+0.4*random)));
  this._later('reconnect',Math.max(1000,delay),()=>this._connect());
 }
 _send(data){
  const ws=this.socket;if(!ws||ws.readyState!==1)return false;
  if(ws.bufferedAmount>HARD_BUFFER){this._disconnect('backpressure');return false;}
  if(ws.bufferedAmount>SOFT_BUFFER)return false;
  try{const text=JSON.stringify(data);if(new TextEncoder().encode(text).length>MULTIPLAYER_LIMITS.stateBytes)return false;ws.send(text);return true;}catch{this._disconnect('network');return false;}
 }
 _sendLocal(now,forceInactive=false){
  if(!this.welcomed||!this.local)return false;
  const inactive=forceInactive||this._hidden()||!this.local.active;
  let state={...this.local,p:[...this.local.p],combat:this.local.combat?{...this.local.combat}:null};
  if(inactive){
   const ground=this.lastSent||this.lastGround;
   if(!ground)return false;
   state={...state,p:[...ground.p],yaw:ground.yaw,pedal:ground.pedal,speed:0,active:false,combat:null};
  }
  const teleport=!inactive&&this.pendingTeleport;
  if(teleport&&now<Math.max(this.lastTeleportAt+2000,this.teleportNotBefore))return false;
  if(this.seq>=MULTIPLAYER_LIMITS.maxSeq){this._disconnect('sequence_exhausted');return false;}
  const payload={t:'state',seq:this.seq+1,...state,teleport};
  if(!this._send(payload))return false;
  this.seq++;this.lastSent={...state,p:[...state.p]};this.nextSendAt=now+100;
  if(teleport){this.lastTeleportAt=now;this.pendingTeleport=false;}
  return true;
 }
 _receive(text){
  const now=this._now(),message=parseServerMessage(text);
  if(!message){this.badMessages=this.badMessages.filter(at=>now-at<30000);this.badMessages.push(now);if(this.badMessages.length>=8)this._disconnect('bad_protocol');return;}
  this.lastReceivedAt=now;
  if(message.t==='error'){
   this.lastError=message.code;this._status({code:message.code});
   if(message.code==='room_full'||message.code==='server_full'){this._disconnect(message.code,Math.max(3000,message.retryAfterMs));return;}
   if(message.code==='bad_protocol'){this._disconnect(message.code,0,true);return;}
   if(message.code==='bad_movement'){
    this.movementErrors=Math.min(4,this.movementErrors+1);this.pendingTeleport=true;
    if(this.lastAccepted)this.lastSent={...this.lastAccepted,p:[...this.lastAccepted.p]};
    this.teleportNotBefore=Math.max(this.teleportNotBefore,now+Math.max(message.retryAfterMs,Math.min(15000,2000*2**(this.movementErrors-1))));
   }
   if(message.code==='rate_limited')this.nextSendAt=Math.max(this.nextSendAt,now+Math.max(1000,message.retryAfterMs));
   return;
  }
  if(message.t==='welcome'){
   if(this.welcomed){this._disconnect('bad_protocol',0,true);return;}
   this._clear('connect');this.welcomed=true;this.room=message.room;this.retryAttempt=0;this.lastError=null;this.clockOffset=message.serverTime-now;this.heartbeatMs=message.heartbeatMs;this.nextPingAt=now+this.heartbeatMs;this.buffer.reset(message.id);this.buffer.ingest(message);this.movementErrors=0;this.teleportNotBefore=0;
   this._status({id:message.id,nick:message.nick,room:message.room,capacity:message.capacity,count:Math.min(message.capacity,message.players.filter(p=>p.id!==message.id).length+1),state:'online',code:null});
   this._heartbeatTimer();if(this._hidden())this._sendLocal(now,true);return;
  }
  if(!this.welcomed)return;
  if(message.t==='snapshot'){
   if(Math.abs(message.serverTime-(now+this.clockOffset))>120000)return;
   if(this.buffer.ingest(message)){
    const own=message.players.find(p=>p.id===this.status.id);
    if(own&&own.seq<=this.seq&&(!this.lastAccepted||own.seq>=this.lastAccepted.seq))this.lastAccepted=own;
    if(own&&own.seq===this.seq){this.movementErrors=0;this.lastError=null;this._status({code:null});}
    this._status({count:Math.min(this.status.capacity,message.players.filter(p=>p.id!==this.status.id).length+1)});
   }return;
  }
  if(message.t==='left'){if(message.id!==this.status.id)this.buffer.remove(message.id);return;}
  if(message.t==='joined'){return; /* Complete snapshots own membership. */}
  if(message.t==='pong'){
   if(this.pendingPing===null||message.at!==this.pendingPing||now-message.at<0||now-message.at>10000)return;
   const offset=message.serverTime-(message.at+now)/2;
   if(Math.abs(offset-this.clockOffset)<=10000)this.clockOffset=this.clockOffset*0.8+offset*0.2;
   this.pendingPing=null;
  }
 }
 _ping(now){
  if(!this.welcomed||now<this.nextPingAt)return;
  if(now-this.lastReceivedAt>45000){this._disconnect('timeout');return;}
  this.nextPingAt=now+this.heartbeatMs;
  if(this._send({t:'ping',at:now}))this.pendingPing=now;
 }
 _heartbeatTimer(){
  this._clear('heartbeat');if(!this.running||!this.welcomed)return;
  this._later('heartbeat',Math.max(1,this.nextPingAt-this._now()),()=>{this._ping(this._now());this._heartbeatTimer();});
 }
 _visibility(){
  if(!this.running)return;
  const now=this._now();
  if(this._hidden()){this._sendLocal(now,true);this._heartbeatTimer();}
  else{this.resumePending=true;this.nextSendAt=0;this._heartbeatTimer();}
 }
}
