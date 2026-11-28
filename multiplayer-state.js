/* Protocol boundaries and render sampling; deliberately independent of Three.js. */
export const MULTIPLAYER_LIMITS = Object.freeze({ players:24, messageBytes:128*1024, stateBytes:2048, history:32, interpolationMs:120, extrapolationMs:150, maxSeq:2147483647 });
export const COMBAT_DURATIONS = Object.freeze([1.1,1.2,1.7]);
const TAU=Math.PI*2, MAX_SEQ=MULTIPLAYER_LIMITS.maxSeq;
const own=(o,k)=>Object.prototype.hasOwnProperty.call(o,k);
const plain=o=>o!==null&&typeof o==='object'&&!Array.isArray(o)&&Object.getPrototypeOf(o)===Object.prototype;
const finite=(n,min,max)=>typeof n==='number'&&Number.isFinite(n)&&n>=min&&n<=max;
const integer=(n,min,max)=>Number.isInteger(n)&&n>=min&&n<=max;
const bool=b=>typeof b==='boolean';
export const normalizeYaw=n=>((n+Math.PI)%TAU+TAU)%TAU-Math.PI;
export const normalizePedal=n=>((n%TAU)+TAU)%TAU;
export const shortestArc=(a,b,f)=>a+normalizeYaw(b-a)*f;
export const validRoom=room=>typeof room==='string'&&/^campus-[1-9][0-9]{0,8}$/.test(room);
export const validId=id=>typeof id==='string'&&/^[A-Za-z0-9_-]{1,80}$/.test(id);
export const validNickname=nick=>typeof nick==='string'&&[...nick].length<=20&&/^[\p{L}\p{N} _·-]+$/u.test(nick);
const epoch=n=>integer(n,1,Number.MAX_SAFE_INTEGER);
const exact=(o,required,optional=[])=>plain(o)&&required.every(k=>own(o,k))&&Object.keys(o).every(k=>required.includes(k)||optional.includes(k));
function combatCopy(combat) { return combat?{id:combat.id,index:combat.index,time:combat.time}:null; }
function validCombat(combat) {
 return combat===null||(exact(combat,['id','index','time'])&&integer(combat.id,0,MAX_SEQ)&&integer(combat.index,0,2)&&finite(combat.time,0,COMBAT_DURATIONS[combat.index]+0.100001));
}
function validPose(o) {
 return Array.isArray(o.p)&&o.p.length===3&&finite(o.p[0],-2000,2000)&&finite(o.p[1],-5,100)&&finite(o.p[2],-2000,2000)&&finite(o.yaw,-Math.PI-1e-6,TAU+1e-6)&&finite(o.speed,0,14)&&bool(o.riding)&&finite(o.steer,-1,1)&&finite(o.pedal,0,TAU+1e-6)&&bool(o.active)&&bool(o.teleport)&&validCombat(o.combat)&&(!o.riding||o.combat===null)&&(o.active||(o.speed===0&&o.combat===null));
}
const POSE_KEYS=['seq','p','yaw','speed','riding','steer','pedal','active','teleport','combat'];
export function copyPose(o) {
 return {seq:o.seq,p:[...o.p],yaw:normalizeYaw(o.yaw),speed:o.speed,riding:o.riding,steer:o.steer,pedal:normalizePedal(o.pedal),active:o.active,teleport:o.teleport,combat:combatCopy(o.combat)};
}
function player(o,serverTime) {
 if(!exact(o,['id','nick',...POSE_KEYS,'updatedAt'])||!validId(o.id)||!validNickname(o.nick)||!integer(o.seq,0,MAX_SEQ)||!validPose(o)||!epoch(o.updatedAt)||o.updatedAt>serverTime+1000)return null;
 return {id:o.id,nick:o.nick,...copyPose(o),updatedAt:o.updatedAt};
}
function players(list,serverTime) {
 if(!Array.isArray(list)||list.length>MULTIPLAYER_LIMITS.players)return null;
 const ids=new Set(),out=[];
 for(const raw of list){const p=player(raw,serverTime);if(!p||ids.has(p.id))return null;ids.add(p.id);out.push(p);}
 return out;
}
export function parseServerMessage(text) {
 if(typeof text!=='string'||text.length>MULTIPLAYER_LIMITS.messageBytes||new TextEncoder().encode(text).length>MULTIPLAYER_LIMITS.messageBytes)return null;
 let o;try{o=JSON.parse(text);}catch{return null;}
 if(!plain(o)||typeof o.t!=='string')return null;
 if(o.t==='welcome'){
  if(!exact(o,['t','v','id','nick','room','capacity','serverTime','heartbeatMs','snapshotHz','players'])||o.v!==1||!validId(o.id)||!validNickname(o.nick)||!validRoom(o.room)||!integer(o.capacity,1,MULTIPLAYER_LIMITS.players)||!epoch(o.serverTime)||!integer(o.heartbeatMs,1000,60000)||!integer(o.snapshotHz,1,20))return null;
  const list=players(o.players,o.serverTime);if(!list||list.length>o.capacity)return null;
  return {t:'welcome',v:1,id:o.id,nick:o.nick,room:o.room,capacity:o.capacity,serverTime:o.serverTime,heartbeatMs:o.heartbeatMs,snapshotHz:o.snapshotHz,players:list};
 }
 if(o.t==='snapshot'){
  if(!exact(o,['t','serverTime','players'])||!epoch(o.serverTime))return null;
  const list=players(o.players,o.serverTime);return list?{t:'snapshot',serverTime:o.serverTime,players:list}:null;
 }
 if(o.t==='pong')return exact(o,['t','at','serverTime'])&&finite(o.at,0,Number.MAX_SAFE_INTEGER)&&epoch(o.serverTime)?{t:'pong',at:o.at,serverTime:o.serverTime}:null;
 if(o.t==='left')return exact(o,['t','id'])&&validId(o.id)?{t:'left',id:o.id}:null;
 if(o.t==='joined')return exact(o,['t','id','nick','room'])&&validId(o.id)&&validNickname(o.nick)&&validRoom(o.room)?{t:'joined',id:o.id,nick:o.nick,room:o.room}:null;
 if(o.t==='error')return exact(o,['t','code'],['retryAfterMs'])&&['room_full','server_full','bad_protocol','bad_message','rate_limited','bad_state','bad_movement'].includes(o.code)&&(!own(o,'retryAfterMs')||integer(o.retryAfterMs,0,60000))?{t:'error',code:o.code,retryAfterMs:o.retryAfterMs||0}:null;
 return null;
}
/* This is an outgoing, trusted local API. Clamp animation inputs, reject invalid
 * coordinates, and derive inactive/riding combinations rather than transmitting
 * arbitrary application properties. */
export function sanitizeLocalState(o) {
 if(!o||typeof o!=='object'||!Array.isArray(o.p)||o.p.length!==3||!finite(o.p[0],-2000,2000)||!finite(o.p[1],-5,100)||!finite(o.p[2],-2000,2000)||!Number.isFinite(o.yaw)||!Number.isFinite(o.speed)||!Number.isFinite(o.steer)||!Number.isFinite(o.pedal)||!bool(o.riding)||!bool(o.active))return null;
 const combat=o.active&&!o.riding&&validCombat(o.combat)?combatCopy(o.combat):null;
 return {p:[...o.p],yaw:normalizeYaw(o.yaw),speed:o.active?Math.max(0,Math.min(14,o.speed)):0,riding:o.riding,steer:Math.max(-1,Math.min(1,o.steer)),pedal:normalizePedal(o.pedal),active:o.active,combat};
}
function copyEntry(p) {return {id:p.id,nick:p.nick,...copyPose(p),updatedAt:p.updatedAt};}
function distance(a,b){return Math.hypot(a[0]-b[0],a[1]-b[1],a[2]-b[2]);}
function advanceCombat(combat,ms){if(!combat)return null;const time=combat.time+Math.max(0,ms)/1000;return time>COMBAT_DURATIONS[combat.index]?null:{id:combat.id,index:combat.index,time};}
export class RemoteSnapshotBuffer {
 constructor({interpolationMs=120,extrapolationMs=150}={}){
  this.interpolationMs=Math.max(0,Math.min(500,interpolationMs));this.extrapolationMs=Math.max(0,Math.min(150,extrapolationMs));this.reset();
 }
 reset(selfId=null){this.selfId=selfId;this.tracks=new Map();this.identities=new Map();this.lastServerTime=-Infinity;}
 remove(id){this.tracks.delete(id);this.identities.delete(id);}
 ingest(snapshot){
  if(snapshot.serverTime<=this.lastServerTime)return false;
  this.lastServerTime=snapshot.serverTime;
  const present=new Set();
  for(const raw of snapshot.players.filter(p=>p.id!==this.selfId).slice(0,MULTIPLAYER_LIMITS.players-1)){
   const known=this.identities.get(raw.id);
   if(known&&known!==raw.nick){if(this.tracks.has(raw.id))present.add(raw.id);continue;}
   if(!known)this.identities.set(raw.id,raw.nick);
   present.add(raw.id);
   let history=this.tracks.get(raw.id)||[];const prev=history[history.length-1];
   if(prev&&(raw.seq<=prev.seq||raw.updatedAt<prev.updatedAt))continue;
   const next=copyEntry(raw);
   if(prev&&(next.teleport||distance(prev.p,next.p)>20)){next.teleport=true;history=[];}
   history.push(next);if(history.length>MULTIPLAYER_LIMITS.history)history.shift();
   this.tracks.set(raw.id,history);
  }
  for(const id of this.tracks.keys())if(!present.has(id))this.remove(id);
  return true;
 }
 sample(serverNow){
  const target=serverNow-this.interpolationMs,out=[];
  for(const history of this.tracks.values()){
   if(!history.length)continue;
   const latest=history[history.length-1];let a=history[0],b=null;
   for(let i=1;i<history.length;i++){if(history[i].updatedAt>target){b=history[i];break;}a=history[i];}
   const entry=copyEntry(a);entry.ageMs=Math.max(0,target-latest.updatedAt);entry.stale=entry.ageMs>this.extrapolationMs;
   if(b&&target>a.updatedAt){
    const f=Math.min(1,(target-a.updatedAt)/Math.max(1,b.updatedAt-a.updatedAt));
    entry.p=a.p.map((n,i)=>n+(b.p[i]-n)*f);entry.yaw=normalizeYaw(shortestArc(a.yaw,b.yaw,f));entry.pedal=normalizePedal(shortestArc(a.pedal,b.pedal,f));entry.speed=a.speed+(b.speed-a.speed)*f;entry.steer=a.steer+(b.steer-a.steer)*f;
    if(a.combat&&b.combat&&a.combat.id===b.combat.id&&a.combat.index===b.combat.index)entry.combat={...a.combat,time:a.combat.time+(b.combat.time-a.combat.time)*f};
    else entry.combat=advanceCombat(a.combat,target-a.updatedAt);
   }else if(target>a.updatedAt){
    const ms=Math.min(this.extrapolationMs,target-a.updatedAt),prev=history[history.length-2];
    if(a.active&&prev&&a.updatedAt>prev.updatedAt&&!a.teleport){
     const dt=a.updatedAt-prev.updatedAt,delta=a.p.map((n,i)=>(n-prev.p[i])/dt),maxSpeed=(a.riding?14:7)/1000,length=Math.hypot(...delta),scale=length>maxSpeed?maxSpeed/length:1;
     entry.p=a.p.map((n,i)=>Math.max(i===1?-5:-2000,Math.min(i===1?100:2000,n+delta[i]*scale*ms)));
     entry.yaw=normalizeYaw(a.yaw+normalizeYaw(a.yaw-prev.yaw)/dt*ms);entry.pedal=normalizePedal(a.pedal+normalizeYaw(a.pedal-prev.pedal)/dt*ms);
    }
    entry.combat=advanceCombat(a.combat,ms);
   }
   if(!entry.active||entry.stale){entry.speed=0;entry.combat=null;}
   out.push(entry);
  }
  return out;
 }
}
