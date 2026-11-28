/* Multiplayer presentation only. The network client supplies interpolated feet
 * positions and authored action times. All roots use localAvatar.scene/camera;
 * there is no extra render pass, context, network request or animation loop. */
import * as THREE from './vendor/three.module.js?v=20261015-g22-r4';
import {cloneRemoteAvatar,attachRemoteCombat,patchRemoteSkinning,disposeRemoteAvatar} from './remote-avatar.js?v=20261016-r38-multiplayer';
import {createBikeTemplate,RemoteBike} from './remote-bike.js?v=20261016-r38-multiplayer';
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v)),finite=Number.isFinite;
const validPosition=p=>Array.isArray(p)&&p.length===3&&p.every(finite);
const safeName=nick=>typeof nick==='string'?nick.slice(0,20):'';

export class RemotePlayers {
 constructor({localAvatar,rawRenderer,container=null,maxPlayers=23,onError=null}={}){
  if(!localAvatar?.scene||!localAvatar?.camera)throw Error('A loaded local avatar scene is required.');
  this.localAvatar=localAvatar;this.raw=rawRenderer;this.container=container;this.onError=onError;
  this.maxPlayers=clamp(Math.floor(maxPlayers)||23,1,23);this.players=new Map();this.pending=new Map();this.failedIds=new Set();this.enabled=true;this.disposed=false;
  this.root=new THREE.Group();this.root.name='campus-remote-players';localAvatar.scene.add(this.root);
  this.frustum=new THREE.Frustum();this.matrix=new THREE.Matrix4();this.sphere=new THREE.Sphere(new THREE.Vector3(),1.7);
  this.point=new THREE.Vector3();this.viewPoint=new THREE.Vector3();this.stats={players:0,visible:0,animated:0,errors:0};
  const document=container?.ownerDocument;
  if(document){this.labelLayer=document.createElement('div');this.labelLayer.className='multiplayer-name-labels';this.labelLayer.setAttribute('aria-hidden','true');Object.assign(this.labelLayer.style,{position:'absolute',inset:'0',pointerEvents:'none',overflow:'hidden',zIndex:'5'});container.appendChild(this.labelLayer);}
 }
 _label(nick,self=false){
  if(!this.labelLayer)return null;
  const label=this.labelLayer.ownerDocument.createElement('div');label.className=self?'multiplayer-name-label is-self':'multiplayer-name-label';label.textContent=safeName(nick);
  Object.assign(label.style,{position:'absolute',left:'0',top:'0',display:'none',pointerEvents:'none',whiteSpace:'nowrap',maxWidth:'180px',overflow:'hidden',textOverflow:'ellipsis',font:'600 12px/1.4 system-ui, sans-serif',color:'#fff',background:self?'rgba(28,65,52,.80)':'rgba(20,32,28,.72)',border:'1px solid rgba(255,255,255,.28)',borderRadius:'7px',padding:'3px 7px',textShadow:'0 1px 2px rgba(0,0,0,.45)',willChange:'transform'});
  this.labelLayer.appendChild(label);return label;
 }
 _error(error,id=null){this.lastError=error;this.stats.errors++;try{this.onError?.(error,id);}catch{} }
 _remove(id){const record=this.players.get(id);if(!record)return;record.label?.remove();record.bike?.dispose();disposeRemoteAvatar(record.avatar);this.players.delete(id);}
 sync(entries=[]){
  if(this.disposed)return this;
  const keep=new Set();
  for(const entry of Array.isArray(entries)?entries:[]){
   if(keep.size>=this.maxPlayers)break;
   if(!entry||typeof entry.id!=='string'||entry.id.length>128||!validPosition(entry.p)||!finite(entry.yaw)||keep.has(entry.id))continue;
   keep.add(entry.id);let record=this.players.get(entry.id);
   if(!record&&!this.failedIds.has(entry.id))this.pending.set(entry.id,entry);
   if(record){if(record.entry.riding!==entry.riding||record.entry.combat?.id!==entry.combat?.id||record.entry.active!==entry.active)record.force=true;record.entry=entry;const name=safeName(entry.nick);if(record.label&&record.label.textContent!==name)record.label.textContent=name;}
  }
  for(const id of this.players.keys())if(!keep.has(id))this._remove(id);
  for(const id of this.pending.keys())if(!keep.has(id))this.pending.delete(id);
  for(const id of this.failedIds)if(!keep.has(id))this.failedIds.delete(id);
  this.stats.players=this.players.size;return this;
 }
 _spawnOne(){
  if(!this.localAvatar.ready||!this.pending.size)return;
  const [id,entry]=this.pending.entries().next().value;this.pending.delete(id);
  try{const avatar=cloneRemoteAvatar(this.localAvatar);this.root.add(avatar.root);avatar.root.visible=false;this.players.set(id,{avatar,label:this._label(entry.nick),entry,elapsed:0,force:true,combatSerial:null,combatIndex:null,bike:null});}
  catch(error){this.failedIds.add(id);this._error(error,id);}
 }
 setSelf(entry=null){
  if(this.disposed)return this;
  this.self=entry&&validPosition(entry.p)?{nick:safeName(entry.nick),p:entry.p.slice(),riding:!!entry.riding}:null;
  if(this.self&&!this.selfLabel)this.selfLabel=this._label(this.self.nick,true);
  if(this.selfLabel){this.selfLabel.textContent=this.self?.nick||'';if(!this.self)this.selfLabel.style.display='none';}
  return this;
 }
 setEnabled(enabled){this.enabled=!!enabled;this.root.visible=this.enabled;if(this.labelLayer)this.labelLayer.style.display=this.enabled?'':'none';return this;}
 _camera(){
  const raw=this.raw,c=raw?.walkCamera;if(!c||!validPosition(c.position))return false;
  const camera=this.localAvatar.camera;camera.position.fromArray(c.position);camera.up.set(0,1,0);camera.lookAt(...(c.target||[c.position[0]+Math.sin(c.yaw),c.position[1]+Math.sin(c.pitch),c.position[2]-Math.cos(c.yaw)]));
  camera.fov=(c.fov||1.1868)*180/Math.PI;camera.aspect=raw.width/Math.max(1,raw.height);camera.near=.15;camera.far=4500;camera.updateProjectionMatrix();camera.updateMatrixWorld(true);
  this.matrix.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse);this.frustum.setFromProjectionMatrix(this.matrix);
  const canvasRect=raw.canvas?.getBoundingClientRect?.(),containerRect=this.container?.getBoundingClientRect?.();
  this.labelViewport={left:(canvasRect?.left||0)-(containerRect?.left||0),top:(canvasRect?.top||0)-(containerRect?.top||0),width:canvasRect?.width||raw.width,height:canvasRect?.height||raw.height};return true;
 }
 _placeLabel(label,position,height=2.03,bone=null){
  if(!label)return;
  const camera=this.localAvatar.camera,point=this.point;
  if(bone)bone.getWorldPosition(point).addScaledVector(THREE.Object3D.DEFAULT_UP,.31);else point.fromArray(position).y+=height;
  if(point.distanceToSquared(camera.position)>80*80){label.style.display='none';return;}
  this.viewPoint.copy(point).applyMatrix4(camera.matrixWorldInverse);
  if(this.viewPoint.z>=-camera.near){label.style.display='none';return;}
  point.project(camera);
  if(point.z< -1||point.z>1||Math.abs(point.x)>1||Math.abs(point.y)>1){label.style.display='none';return;}
  const v=this.labelViewport,x=v.left+(point.x*.5+.5)*v.width,y=v.top+(-point.y*.5+.5)*v.height;
  label.style.transform=`translate(${x.toFixed(1)}px,${y.toFixed(1)}px) translate(-50%,-100%)`;label.style.display='block';
 }
 _animate(record,dt){
  const {avatar,entry}=record,active=entry.active!==false,riding=!!entry.riding;
  const state={position:entry.p,yaw:entry.yaw,walking:active&&entry.speed>.06,speed:active&&finite(entry.speed)?clamp(entry.speed,0,14):0,riding,steer:finite(entry.steer)?clamp(entry.steer,-1,1):0,pedalPhase:finite(entry.pedal)?entry.pedal:avatar.pedalPhase,exactYaw:true};
  attachRemoteCombat(avatar,this.localAvatar);
  // Establish dismount/mount transitions before playing a new received strike.
  if(avatar.riding!==riding)avatar.update({...state,dt:0});
  const combat=active&&!riding&&entry.combat&&Number.isInteger(entry.combat.index)&&entry.combat.index>=0&&entry.combat.index<3&&finite(entry.combat.time)?entry.combat:null;
  if(avatar.combat){
   if(combat&&(record.combatSerial!==combat.id||record.combatIndex!==combat.index)){
    // The accepted network serial is authoritative. A delayed snapshot can skip
    // the previous chain window; do not let local input gating reject it.
    if(avatar.combat.phase==='attack'&&!avatar.combat.snapshot().canChain){
     avatar.combat.elapsed=Math.max(.2,(avatar.combat.current?.getClip().duration||0)-.2);
    }
    if(avatar.combat.play(combat.index,{sequenceId:combat.id})){record.combatSerial=combat.id;record.combatIndex=combat.index;}
   }else if(!combat){avatar.combat.cancel(riding?'riding':'network-end');record.combatSerial=null;record.combatIndex=null;}
  }
  const elapsed=clamp(dt,0,.4),steps=Math.max(1,Math.ceil(elapsed/.1)),step=elapsed/steps;
  if(combat&&avatar.combat?.phase==='attack'){
   const current=avatar.combat.current,duration=current.getClip().duration,target=clamp(combat.time,0,duration-.001),start=Math.max(0,target-elapsed);
   current.time=start;avatar.combat.elapsed=start;
  }
  for(let i=0;i<steps;i++)avatar.update({...state,dt:step});
  if(riding){
   if(!record.bike){this.bikeTemplate??=createBikeTemplate();record.bike=new RemoteBike(this.bikeTemplate);this.root.add(record.bike.root);}
   record.bike.update({...state,dt:elapsed,pedalPhase:state.pedalPhase});
  }else if(record.bike)record.bike.root.visible=false;
 }
 update(dt=1/60,timeSeconds=0){
  if(this.disposed)return false;
  this.stats.visible=0;this.stats.animated=0;
  // No WebGLRenderer is created here. If the local pass has not initialized its
  // renderer yet, remote roots stay hidden for that first frame, then patch.
  if(!this.enabled||!this._camera()){this.root.visible=false;if(this.labelLayer)this.labelLayer.style.display='none';return false;}
  this.root.visible=true;if(this.labelLayer)this.labelLayer.style.display='';this._spawnOne();
  const elapsed=clamp(finite(dt)?dt:1/60,0,.25),camera=this.localAvatar.camera;
  for(const [id,record] of this.players){
   try{
    const {avatar,entry}=record;record.elapsed=Math.min(.4,record.elapsed+elapsed);
    avatar.root.position.fromArray(entry.p);avatar.root.rotation.y=-entry.yaw;avatar.position=entry.p.slice();avatar.yaw=entry.yaw;
    this.sphere.center.set(entry.p[0],entry.p[1]+.9,entry.p[2]);const distance=camera.position.distanceTo(this.sphere.center),inView=this.frustum.intersectsSphere(this.sphere),visible=distance<=240&&inView;
    const compatible=patchRemoteSkinning(avatar,this.localAvatar.three);avatar.root.visible=visible&&compatible;
    if(record.bike){record.bike.root.position.fromArray(entry.p);record.bike.root.rotation.y=-entry.yaw;record.bike.root.visible=visible&&compatible&&!!entry.riding;}
    const interval=distance<32&&inView?0:!inView||distance>160?.2:distance>70?.1:1/30;
    if(compatible&&(record.force||record.elapsed>=interval)&&distance<=260){avatar.grounding=distance<45;this._animate(record,record.elapsed);record.elapsed=0;record.force=false;this.stats.animated++;if(record.bike)record.bike.root.visible=visible&&!!entry.riding;}
    if(visible&&compatible){this.stats.visible++;this._placeLabel(record.label,entry.p,entry.riding?1.8:2.03,avatar.bones.Bip01_Head);}else if(record.label)record.label.style.display='none';
   }catch(error){this._error(error,id);this._remove(id);this.failedIds.add(id);}
  }
  if(this.self)this._placeLabel(this.selfLabel,this.self.p,this.self.riding?1.8:2.03,this.localAvatar.bones?.Bip01_Head);else if(this.selfLabel)this.selfLabel.style.display='none';
  this.stats.players=this.players.size;this.lastUpdateTime=timeSeconds;return this.players.size>0||this.pending.size>0;
 }
 clear(){for(const id of this.players.keys())this._remove(id);this.pending.clear();this.failedIds.clear();this.setSelf(null);this.stats.players=0;return this;}
 dispose(){if(this.disposed)return;this.clear();this.disposed=true;this.root.removeFromParent();this.bikeTemplate?.dispose();this.labelLayer?.remove();this.selfLabel=null;this.stats.players=0;}
}
