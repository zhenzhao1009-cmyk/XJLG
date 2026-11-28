/* Copies only virtual character state. Never sends camera, keys, model data,
 * device identifiers, arbitrary text, or user account information. */
export class LocalMultiplayerState {
 constructor(){this.attackId=0;this.previousCombat=null;}
 sample({position,yaw=0,speed=0,riding=false,steer=0,pedal=0,active=true,driver=null}={}){
  if(!Array.isArray(position)||position.length!==3||!position.every(Number.isFinite))return null;
  const snap=driver?.snapshot?.();let combat=null;
  if(active&&!riding&&snap?.phase==='attack'&&Number.isInteger(snap.index)&&snap.index>=0&&snap.index<3&&Number.isFinite(snap.time)){
   const prior=this.previousCombat;
   if(!prior||prior.index!==snap.index||prior.action!==driver.current||prior.sequence!==driver.sequenceId||snap.time+0.02<prior.time)this.attackId=(this.attackId%2147483646)+1;
   combat={id:this.attackId,index:snap.index,time:Math.max(0,snap.time)};
   this.previousCombat={index:snap.index,time:snap.time,action:driver.current,sequence:driver.sequenceId};
  }else this.previousCombat=null;
  return {p:position.slice(),yaw:Number.isFinite(yaw)?yaw:0,speed:active&&Number.isFinite(speed)?Math.max(0,Math.min(14,speed)):0,riding:!!riding,steer:Number.isFinite(steer)?Math.max(-1,Math.min(1,steer)):0,pedal:Number.isFinite(pedal)?pedal:0,active:!!active,combat};
 }
}
