/* Input scheduling only. Authored motion, pose blending and locomotion recovery
 * belong to the separate Rocketbox combat driver. There is no animation loop. */
export const COMBAT_INPUT_DEFAULTS=Object.freeze({resetAfterMs:900,minPressIntervalMs:45,maxPending:1});

export class CombatSequenceState {
 constructor({driver=null,resetAfterMs=900,minPressIntervalMs=45,onError=()=>{}}={}){
  this.driver=driver;this.resetAfterMs=resetAfterMs;this.minPressIntervalMs=minPressIntervalMs;this.onError=onError;
  this.pending=null;this.nextIndex=0;this.sequenceId=1;this.lastInputAt=-Infinity;this.lastPressAt=-Infinity;this.now=0;this.enabled=false;
 }
 setDriver(driver){
  if(driver===this.driver)return;
  this.cancel('driver-changed');this.driver=driver;this.enabled=false;
 }
 ready(){return this.driver?.ready===true&&Number.isInteger(this.driver.sequenceLength)&&this.driver.sequenceLength>0;}
 time(at){if(Number.isFinite(at))this.now=Math.max(this.now,at);return this.now;}
 expire(at){
  if(Number.isFinite(this.lastInputAt)&&at-this.lastInputAt>this.resetAfterMs){
   this.pending=null;this.nextIndex=0;this.sequenceId++;this.lastInputAt=-Infinity;
  }
 }
 status(){return this.driver?.snapshot?.()||{active:false,canChain:false,finished:true};}
 canStart(){const state=this.status();return !state.active||state.canChain===true;}
 start(at){
  const index=this.nextIndex,accepted=this.driver.play(index,{sequenceId:this.sequenceId,at});
  if(accepted===false)return false;
  this.nextIndex=(index+1)%this.driver.sequenceLength;return true;
 }
 update(at,{enabled=true}={}){
  at=this.time(at);this.expire(at);
  if(!enabled||!this.ready()){
   if(this.enabled)this.cancel(enabled?'driver-unavailable':'context-disabled');
   this.enabled=false;return false;
  }
  this.enabled=true;
  try{
   if(this.pending&&this.canStart()&&this.start(at)){this.pending=null;return true;}
  }catch(error){this.fail(error);}
  return false;
 }
 press(at,{enabled=true}={}){
  at=this.time(at);this.update(at,{enabled});
  if(!this.enabled)return {accepted:false,reason:'disabled'};
  if(at-this.lastPressAt<this.minPressIntervalMs)return {accepted:false,reason:'duplicate'};
  this.lastPressAt=at;this.lastInputAt=at;
  try{
   if(!this.pending&&this.canStart()&&this.start(at))return {accepted:true,reason:'started'};
   // A burst can reserve only one following move. Extra presses do not create
   // a backlog, but keep the intent fresh while the player is still clicking.
   if(this.pending)return {accepted:false,reason:'buffer-full'};
   this.pending={at};return {accepted:true,reason:'buffered'};
  }catch(error){this.fail(error);return {accepted:false,reason:'driver-error'};}
 }
 fail(error){this.cancel('driver-error');this.enabled=false;this.onError(error);}
 cancel(reason='cancelled'){
  this.pending=null;this.nextIndex=0;this.sequenceId++;this.lastInputAt=-Infinity;this.lastPressAt=-Infinity;
  try{this.driver?.cancel?.(reason);}catch(error){this.onError(error);}
 }
 snapshot(){return {enabled:this.enabled,sequenceId:this.sequenceId,nextIndex:this.nextIndex,pending:this.pending?1:0,lastInputAt:this.lastInputAt};}
}

// Exact targeting matters: UI elements and a touch on the scene never attack.
// This predicate is evaluated on document capture, before the HUD requests lock.
export function isLockedSceneAttack(event,{canvas,pointerLockElement,enabled}){
 return !!enabled&&pointerLockElement===canvas&&event.target===canvas&&event.pointerType==='mouse'&&event.button===0;
}

export function isButtonTap(start,event,at,{maxDurationMs=450,maxTravelPx=14}={}){
 return !!start&&start.id===event.pointerId&&event.type==='pointerup'&&at-start.at<=maxDurationMs&&Math.hypot(event.clientX-start.x,event.clientY-start.y)<=maxTravelPx&&!start.dragged;
}
