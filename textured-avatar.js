/* Microsoft Rocketbox Male Adult 09. MIT. Original mesh/textures retained.
 * Source locomotion is deterministically rebaked; riding/ground contact are runtime IK.
 * Shared WebGL1 renderer and public avatar contract preserved. */
import * as THREE from './vendor/three.module.js?v=20261015-g22-r4';
import {GLTFLoader} from './vendor/GLTFLoader.js?v=20261015-g22-r4';
// Three r160 uses GLSL 3 texelFetch for skinning even on a supplied WebGL1
// context. Preserve the real rig/PBR materials and supply its GLSL 1 equivalent.
export const WEBGL1_SKINNING_CHUNK = `#ifdef USE_SKINNING
uniform mat4 bindMatrix;
uniform mat4 bindMatrixInverse;
uniform highp sampler2D boneTexture;
uniform int boneTextureSize;
mat4 getBoneMatrix(const in float i) {
  float size = float(boneTextureSize);
  float j = i * 4.0;
  float x = mod(j, size);
  float y = (floor(j / size) + 0.5) / size;
  vec4 v1 = texture2D(boneTexture, vec2((x + 0.5) / size, y));
  vec4 v2 = texture2D(boneTexture, vec2((x + 1.5) / size, y));
  vec4 v3 = texture2D(boneTexture, vec2((x + 2.5) / size, y));
  vec4 v4 = texture2D(boneTexture, vec2((x + 3.5) / size, y));
  return mat4(v1, v2, v3, v4);
}
#endif
`;
export function installWebGL1Skinning(model, renderer){
 if(renderer.capabilities.isWebGL2)return {mode:'webgl2-native',materials:0,textureSizes:[]};
 if(!renderer.capabilities.floatVertexTextures)throw Error('此设备不支持人物骨骼所需的浮点纹理，请换用支持 WebGL 的较新浏览器。');
 const patched=new Map(),sizes=new Set();let meshes=0;
 model.traverse(object=>{
  if(!object.isSkinnedMesh||!object.skeleton)return;meshes++;
  const skeleton=object.skeleton;if(!skeleton.boneTexture)skeleton.computeBoneTexture();
  const size=skeleton.boneTexture.image.width;sizes.add(size);
  for(const material of Array.isArray(object.material)?object.material:[object.material]){
   if(!material)continue;if(patched.has(material)){if(patched.get(material)!==size)throw Error('人物骨骼纹理尺寸不一致。');continue;}
   patched.set(material,size);const previous=material.onBeforeCompile,cacheKey=material.customProgramCacheKey();
   material.onBeforeCompile=function(shader,activeRenderer){
    previous.call(this,shader,activeRenderer);
    shader.vertexShader=shader.vertexShader.replace('#include <skinning_pars_vertex>',WEBGL1_SKINNING_CHUNK);
    shader.uniforms.boneTextureSize={value:size};
   };
   material.customProgramCacheKey=()=>cacheKey+'|xjit-webgl1-skin-v1|'+size;
   material.needsUpdate=true;
  }
 });
 return {mode:'webgl1-compatible',meshes,materials:patched.size,textureSizes:[...sizes]};
}

const clamp=(x,a,b)=>Math.max(a,Math.min(b,x));
const TAU=Math.PI*2, mod=x=>(x%1+1)%1;
const vec=a=>new THREE.Vector3(...a), Q=()=>new THREE.Quaternion(), V=()=>new THREE.Vector3();
export const ROCKETBOX_LOCOMOTION=Object.freeze({Walk:{speed:1.4023728669},Jog:{speed:2.4106251675},Run:{speed:5.8394865195}});
export const ROCKETBOX_BONES=Object.freeze({hips:'Bip01_Pelvis',spine:'Bip01_Spine1',head:'Bip01_Head'});
export function selectRocketboxLocomotion(speed,walking,previous='Idle'){
 if(!walking||speed<.06)return 'Idle';
 if(previous==='Walk'&&speed<1.95)return previous;
 if(previous==='Jog'&&speed>=1.72&&speed<4.1)return previous;
 if(previous==='Run'&&speed>=3.8)return previous;
 return speed<1.84?'Walk':speed<3.95?'Jog':'Run';
}
export function normalizeClipTime(source){
 const clip=source.clone(),start=Math.min(...clip.tracks.map(t=>t.times[0]));
 // Blender starts frame 1 at 1/30s. Shift tracks rather than introducing a
 // held first frame on every loop. Do not smooth or alter original rotations.
 for(const track of clip.tracks)track.shift(-start);
 clip.resetDuration();return clip;
}
export class TexturedAvatar {
 constructor(rawRenderer=null){
  this.raw=rawRenderer;this.scene=new THREE.Scene();this.root=new THREE.Group();this.offset=new THREE.Group();this.facing=new THREE.Group();this.facing.rotation.y=Math.PI;this.root.add(this.offset);this.offset.add(this.facing);this.scene.add(this.root);
  this.scene.add(new THREE.HemisphereLight(0xf0f6ed,0x697161,1.8));const sun=new THREE.DirectionalLight(0xfff3df,2.6);sun.position.set(-8,14,7);this.sun=sun;this.scene.add(sun);const fill=new THREE.DirectionalLight(0xddeaf8,.55);fill.position.set(8,5,-10);this.scene.add(fill);
  this.camera=new THREE.PerspectiveCamera(68,1,.15,4500);this.bones={};this.actions={};this.limbs={};this.ready=false;this.visible=true;this.yaw=0;this.initialized=false;this.riding=false;this.pedalPhase=.6;this.height=1.822;this.position=[0,0,0];this.phaseAnchors={};this.grounding=true;this.groundReport={};
 }
 setSunDirection(direction){if(direction?.length===3&&direction.every(Number.isFinite))this.sun.position.fromArray(direction).normalize().multiplyScalar(16);return this;}
 async load(url='./assets/campus_adult09_walk_jog_run.glb',{onProgress=null,idleTimeoutMs=60000,totalTimeoutMs=900000}={}){
  const controller=new AbortController();let idleTimer,totalTimer;
  const armIdle=()=>{clearTimeout(idleTimer);idleTimer=setTimeout(()=>controller.abort(Error('人物数据已停止传输，请检查网络后重试。')),idleTimeoutMs);};
  const deadline=new Promise((_,reject)=>{totalTimer=setTimeout(()=>{const error=Error('人物加载超过十五分钟，请检查网络后重试。');controller.abort(error);reject(error);},totalTimeoutMs);});
  const task=(async()=>{
   armIdle();const response=await fetch(url,{signal:controller.signal});if(!response.ok)throw Error(`人物加载失败（${response.status}）`);
   const expected=30531436;let buffer;
   if(response.body){const reader=response.body.getReader(),chunks=[];let loaded=0;for(;;){const {done,value}=await reader.read();if(done)break;chunks.push(value);loaded+=value.length;armIdle();onProgress?.({loaded,total:expected,phase:'download'});}const bytes=new Uint8Array(loaded);let at=0;for(const chunk of chunks){bytes.set(chunk,at);at+=chunk.length;}buffer=bytes.buffer;}
   else buffer=await response.arrayBuffer();
   clearTimeout(idleTimer);onProgress?.({loaded:buffer.byteLength,total:buffer.byteLength,phase:'parse'});
   const base=typeof document!=='undefined'?new URL('.',new URL(url,document.baseURI)).href:'';const gltf=await new GLTFLoader().parseAsync(buffer,base);if(controller.signal.aborted)throw controller.signal.reason||Error('人物加载已取消。');this.setModel(gltf);return this;
  })();
  try{return await Promise.race([task,deadline]);}catch(error){if(controller.signal.aborted)throw controller.signal.reason||error;throw error;}finally{clearTimeout(idleTimer);clearTimeout(totalTimer);}
 }
 setModel(gltf){
  this.model=gltf.scene;this.facing.add(this.model);this.skins=[];
  this.model.traverse(o=>{if(o.isBone)this.bones[o.name]=o;if(o.isMesh){o.frustumCulled=false;if(o.isSkinnedMesh)this.skins.push(o);for(const m of Array.isArray(o.material)?o.material:[o.material])if(m){m.envMapIntensity=.4;if(m.transparent)m.depthWrite=false;}}});
  this.root.updateMatrixWorld(true);this.basePose={};for(const [n,b]of Object.entries(this.bones))this.basePose[n]={position:b.position.clone(),quaternion:b.quaternion.clone(),scale:b.scale.clone()};
  const wp=o=>o.getWorldPosition(V());
  for(const [side,key,sign]of [['left','L',-1],['right','R',1]]){
   const bone=s=>this.bones['Bip01_'+key+'_'+s],thigh=bone('Thigh'),calf=bone('Calf'),foot=bone('Foot'),upperarm=bone('UpperArm'),lowerarm=bone('Forearm'),hand=bone('Hand');
   if(![thigh,calf,foot,upperarm,lowerarm,hand].every(Boolean))throw Error('人物骨骼与 Rocketbox 动作不匹配。');
   const localAxis=(a,b)=>a.worldToLocal(wp(b)).normalize();
   this.limbs[side]={side,key,sign,thigh,calf,foot,upperarm,lowerarm,hand,upperLeg:wp(thigh).distanceTo(wp(calf)),lowerLeg:wp(calf).distanceTo(wp(foot)),upperArm:wp(upperarm).distanceTo(wp(lowerarm)),lowerArm:wp(lowerarm).distanceTo(wp(hand)),thighAxis:localAxis(thigh,calf),calfAxis:localAxis(calf,foot),upperArmAxis:localAxis(upperarm,lowerarm),lowerArmAxis:localAxis(lowerarm,hand),flatFootQuaternion:foot.getWorldQuaternion(Q()),soleVertices:[],restAnkle:wp(foot)};
  }
  // Sample the actual shoe skin, not a guessed ankle radius. Keep every low
  // shoe vertex; these are used after mixer/IK so calf/toe weights are included.
  this.updateSkeletons();
  for(const mesh of this.skins){const pos=mesh.geometry.attributes.position;for(let i=0;i<pos.count;i++){const point=mesh.getVertexPosition(i,V()).applyMatrix4(mesh.matrixWorld);if(point.y<.145){const l=this.limbs[point.x<0?'left':'right'];if(Math.abs(point.x)>.025)l.soleVertices.push({mesh,index:i});}}}
  for(const l of Object.values(this.limbs)){const bottom=this.soleHeight(l);l.pedalAnkleHeight=l.restAnkle.y-bottom+.0145;l.pedalAnkleBack=.075;}
  this.mixer=new THREE.AnimationMixer(this.model);this.sourceAnimations=gltf.animations;
  for(const source of gltf.animations){const clip=normalizeClipTime(source);this.actions[clip.name]=this.mixer.clipAction(clip);}
  // Match actual left-foot forward-maximum phase between the distinct source
  // gaits. Their authored starts differ by nearly half a cycle.
  for(const name of Object.keys(ROCKETBOX_LOCOMOTION)){const a=this.actions[name];if(!a)continue;this.mixer.stopAllAction();a.reset().play();let min=Infinity,anchor=0;for(let i=0;i<64;i++){a.time=i/64*a.getClip().duration;this.mixer.update(0);this.root.updateMatrixWorld(true);const z=wp(this.limbs.left.foot).z;if(z<min){min=z;anchor=i/64;}}this.phaseAnchors[name]=anchor;}
  this.mixer.stopAllAction();this.action=null;this.restorePose();this.play('Idle',0);this.mixer.update(0);this.ready=true;this.root.updateMatrixWorld(true);return this;
 }
 updateSkeletons(){this.root.updateMatrixWorld(true);for(const mesh of this.skins)mesh.skeleton.update();}
 soleHeight(limb){let min=Infinity;const p=V();for(const v of limb.soleVertices){v.mesh.getVertexPosition(v.index,p).applyMatrix4(v.mesh.matrixWorld);min=Math.min(min,p.y);}return min;}
 play(name,fade=.18){
  const next=this.actions[name]||this.actions.Idle;if(!next||next===this.action)return;
  const prev=this.action,oldName=this.actionName;let phase=null;
  if(prev&&ROCKETBOX_LOCOMOTION[oldName]&&ROCKETBOX_LOCOMOTION[name])phase=mod(prev.time/prev.getClip().duration-this.phaseAnchors[oldName]+this.phaseAnchors[name]);
  next.reset().setEffectiveTimeScale(1).setEffectiveWeight(1).play();if(phase!==null)next.time=phase*next.getClip().duration;
  if(prev&&fade)next.crossFadeFrom(prev,fade,false);else if(prev)prev.stop();this.action=next;this.actionName=next.getClip().name;
 }
 restorePose(){for(const[n,b]of Object.entries(this.bones)){const p=this.basePose[n];b.position.copy(p.position);b.quaternion.copy(p.quaternion);b.scale.copy(p.scale);}}
 update({position=this.position,yaw=this.yaw,walking=false,speed=0,dt=1/60,riding=false,steer=0,pedalPhase=null,exactYaw=false}={}){
  dt=clamp(Number.isFinite(dt)?dt:1/60,0,.1);speed=Math.abs(Number.isFinite(speed)?speed:0);this.position=position.slice();if(!this.initialized){this.yaw=yaw;this.initialized=true;}if(exactYaw)this.yaw=yaw;else this.yaw+=Math.atan2(Math.sin(yaw-this.yaw),Math.cos(yaw-this.yaw))*(1-Math.exp(-dt*13));this.root.position.fromArray(position);this.root.rotation.y=-this.yaw;
  if(!this.ready)return;
  this.combat?.beforePose(riding);
  if(riding){
   if(Number.isFinite(pedalPhase))this.pedalPhase=pedalPhase;else if(speed>.025)this.pedalPhase=(this.pedalPhase-dt*TAU*clamp(speed/4,.35,1.7)+TAU)%TAU;
   this.combat?.cancel('riding');this.mixer.stopAllAction();this.action=null;this.restorePose();this.offset.position.set(0,0,0);this.root.updateMatrixWorld(true);this.poseRide(this.pedalPhase,steer);
  }else{
   if(this.riding){this.mixer.stopAllAction();this.action=null;this.restorePose();}
   this.offset.position.set(0,0,0);const name=selectRocketboxLocomotion(speed,walking,this.actionName);const attacking=this.combat?.beforeUpdate({dt,riding:false,locomotion:name})||false;if(!attacking)this.play(name,this.riding?0:.2);
   const nominal=ROCKETBOX_LOCOMOTION[this.actionName]?.speed;if(this.action)this.action.setEffectiveTimeScale(nominal?clamp(speed/nominal,.03,1.65):1);
   this.mixer.update(dt);this.combat?.afterUpdate(dt);if(this.grounding)this.groundFeet();
  }
  this.combat?.afterPose(dt);this.riding=!!riding;this.root.updateMatrixWorld(true);
 }
 world(a){return this.root.localToWorld(vec(a));}
 setWorldQuaternion(bone,q){bone.quaternion.copy(bone.parent.getWorldQuaternion(Q()).invert().multiply(q));bone.updateMatrixWorld(true);}
 rotateBoneWorld(bone,axis,angle){this.setWorldQuaternion(bone,new THREE.Quaternion().setFromAxisAngle(axis,angle).multiply(bone.getWorldQuaternion(Q())));}
 aim(bone,target,axis){const origin=bone.getWorldPosition(V()),q=bone.getWorldQuaternion(Q()),current=axis.clone().applyQuaternion(q).normalize(),desired=target.clone().sub(origin).normalize();this.setWorldQuaternion(bone,new THREE.Quaternion().setFromUnitVectors(current,desired).multiply(q));}
 solveLimb(upper,lower,target,len1,len2,pole,upperAxis,lowerAxis){const start=upper.getWorldPosition(V()),d=target.clone().sub(start),distance=clamp(d.length(),Math.abs(len1-len2)+.0001,len1+len2-.00001);d.normalize();const along=(len1*len1-len2*len2+distance*distance)/(2*distance),bend=Math.sqrt(Math.max(0,len1*len1-along*along));let bendDir=pole.clone().addScaledVector(d,-pole.dot(d));if(bendDir.lengthSq()<1e-9)bendDir.set(0,0,-1);bendDir.normalize();const middle=start.clone().addScaledVector(d,along).addScaledVector(bendDir,bend);this.aim(upper,middle,upperAxis);this.aim(lower,target,lowerAxis);}
 groundFeet(){
  this.updateSkeletons();this.groundReport={};const ground=this.position[1]+.001;
  for(const l of Object.values(this.limbs)){
   const before=this.soleHeight(l);let total=0,current=before;
   // Only penetrating/contact feet are corrected; airborne swing feet and
   // the authored pelvis bounce remain untouched. No global 9cm root lift.
   for(let pass=0;pass<2;pass++){const raise=ground-current;if(!(raise>.00005))break;const target=l.foot.getWorldPosition(V());target.y+=raise;const q=l.foot.getWorldQuaternion(Q()),start=l.thigh.getWorldPosition(V()),knee=l.calf.getWorldPosition(V()),pole=knee.clone().sub(start);this.solveLimb(l.thigh,l.calf,target,l.upperLeg,l.lowerLeg,pole,l.thighAxis,l.calfAxis);this.setWorldQuaternion(l.foot,q);total+=raise;this.updateSkeletons();current=this.soleHeight(l);}
   this.groundReport[l.side]={before:before-this.position[1],after:current-this.position[1],correction:total};
  }
 }
 poseRide(phase,steer=0){
  const pelvis=this.bones.Bip01_Pelvis,current=this.root.worldToLocal(pelvis.getWorldPosition(V()));this.offset.position.set(-current.x,1.035-current.y,.15-current.z);this.root.updateMatrixWorld(true);
  const axis=vec([1,0,0]).applyQuaternion(this.root.quaternion),forward=vec([0,0,-1]).applyQuaternion(this.root.quaternion);this.rotateBoneWorld(pelvis,axis,-.30);this.rotateBoneWorld(this.bones.Bip01_Spine1,axis,-.54);this.rotateBoneWorld(this.bones.Bip01_Head,axis,.14);
  const turn=clamp(steer,-1,1)*.34;this.rideTargets={};
  for(const [name,add]of [['left',0],['right',Math.PI]]){const l=this.limbs[name],a=phase+add,pedal=[l.sign*.13,.36+Math.cos(a)*.165,Math.sin(a)*.165],ankle=this.world([pedal[0],pedal[1]+l.pedalAnkleHeight,pedal[2]+l.pedalAnkleBack]);
   this.solveLimb(l.thigh,l.calf,ankle,l.upperLeg,l.lowerLeg,forward,l.thighAxis,l.calfAxis);this.setWorldQuaternion(l.foot,this.root.quaternion.clone().multiply(l.flatFootQuaternion));
   const x=l.sign*.20,c=Math.cos(turn),s=Math.sin(turn),grip=[x*c,1.065,-.51-x*s],wrist=this.world([grip[0],grip[1]+.035,grip[2]+.075]);
   const elbowPole=vec([l.sign*.45,-1,.2]).applyQuaternion(this.root.quaternion);this.solveLimb(l.upperarm,l.lowerarm,wrist,l.upperArm,l.lowerArm,elbowPole,l.upperArmAxis,l.lowerArmAxis);
   // Orient the actual palm plane, then curl existing finger bones around
   // the grip. Aiming only the wrist leaves an open, arbitrarily rolled hand.
   const finger=n=>this.bones['Bip01_'+l.key+'_Finger'+n],localForward=finger('2').position.clone().normalize(),localAcross=finger('1').position.clone().sub(finger('4').position);localAcross.addScaledVector(localForward,-localAcross.dot(localForward)).normalize();
   const localNormal=localForward.clone().cross(localAcross).normalize(),handBasis=Q().setFromRotationMatrix(new THREE.Matrix4().makeBasis(localForward,localAcross,localNormal));
   const handForward=this.world(grip).sub(wrist).normalize(),handAcross=vec([-l.sign*c,0,l.sign*s]).applyQuaternion(this.root.quaternion);handAcross.addScaledVector(handForward,-handAcross.dot(handForward)).normalize();const handNormal=handForward.clone().cross(handAcross).normalize();
   this.setWorldQuaternion(l.hand,Q().setFromRotationMatrix(new THREE.Matrix4().makeBasis(handForward,handAcross,handNormal)).multiply(handBasis.invert()));
   for(const f of ['1','2','3','4'])for(const [suffix,bend]of [['',.42],['1',.85],['2',.68]])this.rotateBoneWorld(finger(f+suffix),handAcross,l.sign*bend);
   this.rideTargets[name]={pedal,ankle:ankle.toArray(),grip,wrist:wrist.toArray()};
  }
 }
 setVisible(value){this.visible=!!value;this.root.visible=this.visible;}
 render(raw=this.raw){
  if(!this.ready||!this.visible||!raw||raw.hiddenLayers?.has('tour-avatar'))return;
  if(!this.three){this.three=new THREE.WebGLRenderer({canvas:raw.canvas,context:raw.gl,antialias:true,alpha:false});this.three.autoClear=false;this.three.outputColorSpace=THREE.SRGBColorSpace;this.three.toneMapping=THREE.ACESFilmicToneMapping;this.three.toneMappingExposure=1;this.three.debug.checkShaderErrors=true;this.three.debug.onShaderError=(gl,program,vertex,fragment)=>{this.shaderError={program:gl.getProgramInfoLog(program),vertex:gl.getShaderInfoLog(vertex),fragment:gl.getShaderInfoLog(fragment)};console.error('CAMPUS_AVATAR_SHADER_ERROR',this.shaderError);throw Error('人物着色器未能编译，请反馈此提示。');};this.skinningCompatibility=installWebGL1Skinning(this.model,this.three);if(raw.canvas.dataset)raw.canvas.dataset.avatarSkinning=this.skinningCompatibility.mode;}
  const c=raw.walkCamera;if(!c)return;const camera=this.camera;camera.position.fromArray(c.position);camera.up.set(0,1,0);camera.lookAt(...(c.target||[c.position[0]+Math.sin(c.yaw),c.position[1]+Math.sin(c.pitch),c.position[2]-Math.cos(c.yaw)]));camera.fov=(c.fov||1.1868)*180/Math.PI;camera.aspect=raw.width/Math.max(1,raw.height);camera.near=.15;camera.far=4500;camera.updateProjectionMatrix();camera.updateMatrixWorld(true);
  const r=this.three,gl=raw.gl;r.resetState();r.setViewport(0,0,raw.canvas.width,raw.canvas.height);r.render(this.scene,camera);if(raw.canvas.dataset){raw.canvas.dataset.avatarDrawCalls=String(r.info.render.calls);raw.canvas.dataset.avatarTriangles=String(r.info.render.triangles);}r.resetState();
  // Leave the default framebuffer and original renderer's stable baseline.
  gl.bindFramebuffer(gl.FRAMEBUFFER,null);gl.viewport(0,0,raw.canvas.width,raw.canvas.height);gl.enable(gl.DEPTH_TEST);gl.depthFunc(gl.LEQUAL);gl.depthMask(true);gl.disable(gl.BLEND);gl.disable(gl.CULL_FACE);gl.cullFace(gl.BACK);gl.frontFace(gl.CCW);gl.activeTexture(gl.TEXTURE0);
 }
 dispose(){this.mixer?.stopAllAction();this.model?.traverse(o=>{if(o.isMesh){o.geometry.dispose();for(const m of Array.isArray(o.material)?o.material:[o.material]){if(!m)continue;for(const value of Object.values(m))if(value?.isTexture)value.dispose();m.dispose();}}});this.ready=false;/* Shared context must never be force-lost. */}
}
export {TexturedAvatar as Avatar};
