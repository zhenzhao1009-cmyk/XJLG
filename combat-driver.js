/* CMU 15_13 body mocap retargeted to Rocketbox; Quaternius CC0 finger guard mask.
 * CMU permits game/product inclusion, prohibits direct motion-data resale.
 * See LICENSES-COMBAT.txt for provenance and complete source references. */
import * as THREE from './vendor/three.module.js?v=20261015-g22-r4';
export class RocketboxCombatDriver {
 constructor(avatar,clips){
  this.avatar=avatar;this.sequenceLength=3;this.names=['Punch_Jab','Punch_Cross','Punch_Hook'];this.ready=false;this.current=null;this.phase='idle';this.elapsed=0;this.blendOut=.22;this.exitElapsed=0;this.sequenceId=0;
  for(const name of this.names){const clip=clips.find(c=>c.name===name);if(!clip)throw Error('缺少格斗动画：'+name);const action=avatar.mixer.clipAction(clip);action.setLoop(THREE.LoopOnce,1);action.clampWhenFinished=true;avatar.actions[name]=action;}
  this.ready=true;avatar.combat=this;
 }
 play(index,{sequenceId=0}={}){
  if(!this.ready||this.avatar.riding)return false;
  if(this.phase==='attack'&&!this.snapshot().canChain)return false;
  const next=this.avatar.actions[this.names[index%this.sequenceLength]];if(!next)return false;
  const prev=this.avatar.action;
  // Existing clip's full authored trajectory is retained. A short mixer fade
  // bridges distinct source guard poses; no hand-made bone poses are added.
  next.stopFading().reset().setEffectiveTimeScale(1).setEffectiveWeight(1).play();
  if(prev&&prev!==next)next.crossFadeFrom(prev,this.phase==='attack'?.16:.28,false);
  this.avatar.action=next;this.avatar.actionName=next.getClip().name;
  this.current=next;this.phase='attack';this.elapsed=0;this.sequenceId=sequenceId;return true;
 }
 snapshot(){
  const duration=this.current?.getClip().duration||0;
  return {active:this.phase!=='idle'||!!this.poseTransition,canChain:this.phase==='attack'&&this.elapsed>=Math.max(.2,duration-.2),finished:this.phase==='idle'&&!this.poseTransition,phase:this.phase,index:this.current?this.names.indexOf(this.current.getClip().name):-1,time:this.elapsed,duration};
 }
 cancel(reason='cancel'){
  this.cancelReason=reason;
  if(reason==='riding'||reason==='ride'){this.current?.stop();this.phase='idle';this.current=null;return;}
  if(this.phase==='attack'){this.phase='exit';this.exitElapsed=0;}
 }
 beforePose(riding){
  if(!!riding===!!this.avatar.riding)return;
  this.poseTransition={elapsed:0,duration:.36,offset:this.avatar.offset.position.clone(),bones:Object.fromEntries(Object.entries(this.avatar.bones).map(([n,b])=>[n,{p:b.position.clone(),q:b.quaternion.clone(),s:b.scale.clone()}]))};
 }
 afterPose(dt){
  const transition=this.poseTransition;if(!transition){this.supportContact();return;}
  transition.elapsed+=dt;const u=Math.min(1,transition.elapsed/transition.duration),alpha=u*u*(3-2*u);
  for(const[n,b]of Object.entries(this.avatar.bones)){const p=transition.bones[n];b.position.lerpVectors(p.p,b.position,alpha);b.quaternion.slerpQuaternions(p.q,b.quaternion.clone(),alpha);b.scale.lerpVectors(p.s,b.scale,alpha);}
  this.avatar.offset.position.lerpVectors(transition.offset,this.avatar.offset.position,alpha);
  if(u>=1)this.poseTransition=null;
 }
 supportContact(){
  if(this.phase==='idle'||this.avatar.riding||this.poseTransition)return;
  const a=this.avatar;a.updateSkeletons();const floor=a.position[1]+.001;
  const low=Math.min(...Object.values(a.limbs).map(l=>a.soleHeight(l)));
  const down=Math.max(0,low-floor);
  if(down>0){a.offset.position.y-=down;a.updateSkeletons();}
  this.contactCorrection=down;
  for(const l of Object.values(a.limbs)){a.groundReport[l.side]??={};a.groundReport[l.side].after=a.soleHeight(l)-a.position[1];a.groundReport[l.side].wholeBodySupportShift=down;}
 }
 beforeUpdate({dt,riding,locomotion}){
  if(riding){this.cancel('riding');return false;}
  if(this.phase==='attack'&&this.elapsed>=this.current.getClip().duration-.025){this.phase='exit';this.exitElapsed=0;}
  if(this.phase==='exit'){
   if(this.exitElapsed===0)this.avatar.play(locomotion,this.blendOut);
   this.exitElapsed+=dt;
   if(this.exitElapsed>=this.blendOut){this.current?.stop();this.current=null;this.phase='idle';}
  }
  return this.phase==='attack';
 }
 afterUpdate(dt){if(this.phase==='attack')this.elapsed+=dt;}
}

export async function loadRocketboxCombat(avatar,url,{signal,expectedSHA256=null,expectedBytes=null}={}){
 if(!avatar?.ready||!avatar.mixer)throw Error('人物尚未加载，无法安装格斗动作。');
 const response=await fetch(url,{signal});if(!response.ok)throw Error(`格斗动作加载失败（${response.status}）`);
 const buffer=await response.arrayBuffer();
 if(expectedBytes!==null&&buffer.byteLength!==expectedBytes)throw Error('格斗动作文件大小校验失败。');
 if(expectedSHA256!==null){
  const digest=await crypto.subtle.digest('SHA-256',buffer),actual=[...new Uint8Array(digest)].map(v=>v.toString(16).padStart(2,'0')).join('');
  if(actual!==expectedSHA256.toLowerCase())throw Error('格斗动作文件校验失败。');
 }
 const data=JSON.parse(new TextDecoder().decode(buffer)),clips=(data.clips||[]).map(json=>{
  if(!json.uuid)throw Error('格斗动作缺少唯一标识。');return THREE.AnimationClip.parse(json);
 });
 if(new Set(clips.map(c=>c.uuid)).size!==clips.length)throw Error('格斗动作标识重复。');
 return new RocketboxCombatDriver(avatar,clips);
}
