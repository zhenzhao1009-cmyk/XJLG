/* Reuses the existing authored e-bike. Avatar is instantiated once with a CPU
 * capture adapter: no real GL calls, raw scene meshes or external assets.
 * Only five private dynamic bike batches per rider enter the shared Three scene. */
import * as THREE from './vendor/three.module.js?v=20261015-g22-r4';
import {Avatar as AuthoredAvatar} from './avatar.js?v=20261015-g22-r7-motion';
const TAU=Math.PI*2,clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
const rotateX=(p,a)=>[p[0],p[1]*Math.cos(a)-p[2]*Math.sin(a),p[1]*Math.sin(a)+p[2]*Math.cos(a)];
const rotateY=(p,a)=>[p[0]*Math.cos(a)-p[2]*Math.sin(a),p[1],p[0]*Math.sin(a)+p[2]*Math.cos(a)];
const turnAround=(point,pivot,x,y)=>{const p=rotateY(rotateX(point.map((v,i)=>v-pivot[i]),x),y);return p.map((v,i)=>v+pivot[i]);};

export function createBikeTemplate(){
 const sink={meshes:[],gl:{ARRAY_BUFFER:34962,DYNAMIC_DRAW:35048,bindBuffer(){},bufferData(){},bufferSubData(){}},addMesh(){this.meshes.push({});}};
 const source=new AuthoredAvatar(sink),batches=[];
 for(const batch of Object.values(source.batches))if(batch.bike)batches.push({key:batch.key,color:batch.color.slice(),indices:batch.indices.slice(),length:batch.positions.length,parts:batch.parts.map(p=>({name:p.name,group:p.group,start:p.start,geo:p.geo,rest:p.rest.slice(),restBasis:p.restBasis.slice(),restScale:p.restScale.slice()}))});
 return {batches,materials:batches.map(batch=>new THREE.MeshStandardMaterial({color:new THREE.Color().setRGB(...batch.color.slice(0,3)),roughness:batch.key==='bikeMetal'?.4:.75,metalness:batch.key==='bikeMetal'?.45:.05})),dispose(){for(const material of this.materials)material.dispose();}};
}

export class RemoteBike {
 constructor(template){
  this.template=template;this.root=new THREE.Group();this.root.visible=false;this.wheelPhase=0;this.disposed=false;
  this.batches=template.batches.map((batch,index)=>{
   const positions=new Float32Array(batch.length),normals=new Float32Array(batch.length),geometry=new THREE.BufferGeometry();
   geometry.setAttribute('position',new THREE.BufferAttribute(positions,3).setUsage(THREE.DynamicDrawUsage));geometry.setAttribute('normal',new THREE.BufferAttribute(normals,3).setUsage(THREE.DynamicDrawUsage));geometry.setIndex(new THREE.BufferAttribute(batch.indices,1));
   const mesh=new THREE.Mesh(geometry,template.materials[index]);mesh.frustumCulled=false;this.root.add(mesh);return {definition:batch,positions,normals,geometry};
  });
 }
 update({position,yaw,steer=0,pedalPhase=.6,speed=0,dt=0}){
  this.root.position.fromArray(position);this.root.rotation.y=-yaw;this.root.visible=true;
  this.wheelPhase=(this.wheelPhase-dt*Math.abs(speed)/.34)%TAU;
  const turn=clamp(steer,-1,1)*.34;
  for(const {definition,positions,normals,geometry} of this.batches){
   for(const part of definition.parts){
    let center=part.rest,basis=part.restBasis,scale=part.restScale;
    const transformBasis=(x,y)=>{const out=[];for(let i=0;i<9;i+=3)out.push(...rotateY(rotateX(part.restBasis.slice(i,i+3),x),y));return out;};
    if(part.group==='frontWheel'||part.group==='rearWheel'){
     const front=part.group==='frontWheel',pivot=[0,.34,front?-.56:.56];center=turnAround(part.rest,pivot,this.wheelPhase,front?turn:0);basis=transformBasis(this.wheelPhase,front?turn:0);
    }else if(part.group==='handlebar'){center=turnAround(part.rest,[0,1.065,-.51],0,turn);basis=transformBasis(0,turn);}
    else if(part.group==='frontFork'){center=turnAround(part.rest,[0,.34,-.56],0,turn);basis=transformBasis(0,turn);}
    else if(part.group==='pedal'||part.group==='crank'){
     const left=part.name.startsWith('left'),side=left?-1:1,a=pedalPhase+(left?0:Math.PI),pedal=[side*.13,.36+Math.cos(a)*.165,Math.sin(a)*.165];
     if(part.group==='pedal')center=[pedal[0],pedal[1],pedal[2]+(part.name.endsWith('Reflector')?-.043:0)];
     else{const shaped={};AuthoredAvatar.prototype.bone(shaped,[side*.09,.36,0],[side*.09,pedal[1],pedal[2]],.013,.013,0);center=shaped.center;basis=shaped.basis;scale=shaped.scale;}
    }
    const {geo,start}=part,b=basis;
    for(let i=0;i<geo.positions.length;i+=3){
     const x=geo.positions[i]*scale[0],y=geo.positions[i+1]*scale[1],z=geo.positions[i+2]*scale[2];
     positions[start+i]=b[0]*x+b[3]*y+b[6]*z+center[0];positions[start+i+1]=b[1]*x+b[4]*y+b[7]*z+center[1];positions[start+i+2]=b[2]*x+b[5]*y+b[8]*z+center[2];
     const nx=geo.normals[i]/scale[0],ny=geo.normals[i+1]/scale[1],nz=geo.normals[i+2]/scale[2],ax=b[0]*nx+b[3]*ny+b[6]*nz,ay=b[1]*nx+b[4]*ny+b[7]*nz,az=b[2]*nx+b[5]*ny+b[8]*nz,n=Math.hypot(ax,ay,az)||1;
     normals[start+i]=ax/n;normals[start+i+1]=ay/n;normals[start+i+2]=az/n;
    }
   }
   geometry.attributes.position.needsUpdate=true;geometry.attributes.normal.needsUpdate=true;
  }
 }
 dispose(){if(this.disposed)return;this.disposed=true;this.root.removeFromParent();for(const batch of this.batches)batch.geometry.dispose();this.batches=[];}
}
