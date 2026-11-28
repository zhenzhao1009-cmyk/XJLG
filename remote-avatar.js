/* Remote avatars borrow immutable Rocketbox geometry, textures and clips only.
 * Skeletons, bone textures, poses, materials and AnimationMixers are private.
 * This module never loads assets, creates a renderer, or schedules frames. */
import * as THREE from './vendor/three.module.js?v=20261015-g22-r4';
import {TexturedAvatar,installWebGL1Skinning,normalizeClipTime} from './textured-avatar.js?v=20261015-r37-combat';
import {RocketboxCombatDriver} from './combat-driver.js?v=20261015-r37-combat';

export function cloneRemoteAvatar(source){
 if(!source?.ready||!source.model)throw Error('Local Rocketbox avatar must be loaded before cloning.');
 const avatar=new TexturedAvatar(),objects=new Map(),materials=new Map(),skeletons=new Map();
 avatar.model=source.model.clone(true);
 const pair=(from,to)=>{objects.set(from,to);for(let i=0;i<from.children.length;i++)pair(from.children[i],to.children[i]);};
 pair(source.model,avatar.model);
 avatar.facing.add(avatar.model);avatar.skins=[];avatar.basePose={};
 avatar.model.traverse(object=>{
  if(object.isBone){avatar.bones[object.name]=object;const pose=source.basePose[object.name];if(pose)avatar.basePose[object.name]={position:pose.position.clone(),quaternion:pose.quaternion.clone(),scale:pose.scale.clone()};}
 });
 source.model.traverse(original=>{
  const copy=objects.get(original);if(!original.isMesh)return;
  copy.frustumCulled=false;
  const ownMaterial=material=>{if(!material)return material;if(!materials.has(material))materials.set(material,material.clone());return materials.get(material);};
  copy.material=Array.isArray(original.material)?original.material.map(ownMaterial):ownMaterial(original.material);
  if(original.isSkinnedMesh){
   if(!skeletons.has(original.skeleton)){
    const bones=original.skeleton.bones.map(b=>{const bone=objects.get(b);if(!bone)throw Error('Rocketbox skeleton contains a bone outside the loaded model.');return bone;});
    skeletons.set(original.skeleton,new THREE.Skeleton(bones,original.skeleton.boneInverses.map(m=>m.clone())));
   }
   copy.bind(skeletons.get(original.skeleton),original.bindMatrix);avatar.skins.push(copy);
  }
 });
 for(const [side,limb] of Object.entries(source.limbs)){
  const copy={};for(const [key,value] of Object.entries(limb)){
   if(key==='soleVertices')copy[key]=value.map(v=>({mesh:objects.get(v.mesh),index:v.index}));
   else if(value?.isObject3D)copy[key]=objects.get(value);
   else if(value?.clone)copy[key]=value.clone();else copy[key]=value;
  }avatar.limbs[side]=copy;
 }
 avatar.height=source.height;avatar.phaseAnchors={...source.phaseAnchors};avatar.sourceAnimations=source.sourceAnimations;
 avatar.mixer=new THREE.AnimationMixer(avatar.model);
 for(const sourceClip of source.sourceAnimations||[]){const clip=source.actions[sourceClip.name]?.getClip()||normalizeClipTime(sourceClip);avatar.actions[clip.name]=avatar.mixer.clipAction(clip);}
 avatar.restorePose();avatar.play('Idle',0);avatar.mixer.update(0);avatar.ready=true;avatar.root.updateMatrixWorld(true);
 avatar.remoteOwnership={materials:new Set(materials.values()),skeletons:new Set(skeletons.values()),disposed:false};
 attachRemoteCombat(avatar,source);
 // Never expose TexturedAvatar.dispose(), which disposes shared GLTF resources.
 avatar.dispose=()=>disposeRemoteAvatar(avatar);
 return avatar;
}

export function attachRemoteCombat(avatar,source){
 if(avatar.combat?.ready||!source.combat?.ready)return !!avatar.combat?.ready;
 const clips=source.combat.names.map(name=>source.actions[name]?.getClip());
 if(clips.some(clip=>!clip))return false;
 new RocketboxCombatDriver(avatar,clips);return true;
}

export function patchRemoteSkinning(avatar,renderer){
 if(avatar.skinningCompatibility)return true;
 if(!renderer?.capabilities)return false;
 avatar.skinningCompatibility=installWebGL1Skinning(avatar.model,renderer);return true;
}

export function disposeRemoteAvatar(avatar){
 const owned=avatar.remoteOwnership;if(!owned||owned.disposed)return;owned.disposed=true;
 avatar.mixer?.stopAllAction();avatar.mixer?.uncacheRoot(avatar.model);avatar.root.removeFromParent();
 for(const skeleton of owned.skeletons)skeleton.dispose();
 for(const material of owned.materials)material.dispose();
 owned.materials.clear();owned.skeletons.clear();avatar.ready=false;
}
