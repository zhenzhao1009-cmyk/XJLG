/** r30 optional PRC flag: one small CPU-deformed cloth, existing renderer/RAF.
 * A verified exact-design static cloth and complete pole are installed first.
 * Wind is procedural visual animation, not a physical cloth simulation.
 */
import * as THREE from './vendor/three.module.js?v=20261015-g22-r4';
import {installLandscapeLighting,syncLandscapeCamera} from './scene-details.js?v=20261015-g24-r8e-flora';
import {NATIONAL_FLAG_GRID,NATIONAL_FLAG_MOTION_VERSION,writeNationalFlagPositions} from './national-flag-motion.js?v=20261015-r30-national-flag';
const featureId=mesh=>mesh.featureId??mesh.extras?.featureId;
const finite3=value=>Array.isArray(value)&&value.length===3&&value.every(Number.isFinite);
const checksum=async bytes=>Array.from(new Uint8Array(await globalThis.crypto.subtle.digest('SHA-256',bytes)),v=>v.toString(16).padStart(2,'0')).join('');
export function validateNationalFlagContract(contract){
 const f=contract?.flag,t=contract?.texture,d=contract?.design;
 if(!f||!finite3(f.hoistTopXYZ)||!Array.isArray(f.flyDirectionXZ)||f.flyDirectionXZ.length!==2||!f.flyDirectionXZ.every(Number.isFinite)||Math.abs(Math.hypot(...f.flyDirectionXZ)-1)>.00001||!(f.width>0&&f.height>0)||Math.abs(f.width/f.height-1.5)>.000001)throw Error('National flag geometry must have a verified anchor, unit fly direction and 3:2 dimensions.');
 if(d?.verified!==true||d.aspectRatio?.[0]!==3||d.aspectRatio?.[1]!==2||!Array.isArray(d.sources)||!d.sources.length||d.sources.some(s=>typeof s!=='string'||!/^https:\/\//.test(s)))throw Error('Official national flag design sources are missing.');
 if(typeof contract.staticFlagLayer!=='string'||!contract.staticFlagLayer||typeof contract.poleLayer!=='string'||!contract.poleLayer||contract.staticFlagLayer===contract.poleLayer)throw Error('Flag cloth and pole require separate fallback layers.');
 if(!t||typeof t.url!=='string'||!t.url||!Number.isInteger(t.bytes)||t.bytes<24||!/^[a-f0-9]{64}$/.test(t.sha256)||!Number.isInteger(t.width)||!Number.isInteger(t.height)||t.width/t.height!==1.5)throw Error('Verified national flag texture is missing.');
 if(!Number.isInteger(contract.sourceGLBBytes)||contract.sourceGLBBytes<20||!/^[a-f0-9]{64}$/.test(contract.sourceGLBSHA256))throw Error('National flag base asset checksum is missing.');
 const hidden=contract.hideCoreFeatureIds,added=contract.addedFeatureIds;
 if(!Array.isArray(hidden)||!Array.isArray(added)||!added.length||new Set(hidden).size!==hidden.length||new Set(added).size!==added.length||hidden.some(id=>added.includes(id)||!Number.isInteger(contract.expectedCorePrimitiveCounts?.[id]))||added.some(id=>!Number.isInteger(contract.expectedAddedPrimitiveCounts?.[id])||contract.expectedAddedPrimitiveCounts[id]<1))throw Error('Exact national flag replacement feature contract is missing.');
 return contract;
}
export function nationalFlagObstacles(contract){
 if(!contract.obstacles)return [];
 if(!Array.isArray(contract.obstacles)||contract.obstacles.length!==1)throw Error('National flag requires one isolated plinth obstacle.');
 return contract.obstacles.map(source=>{
  if(source.id!=='ground44-flagpole-plinth'||!Number.isFinite(source.height)||source.height<=0||source.polygons?.length!==1||source.polygons[0]?.length!==1)throw Error('Invalid national flag plinth contract.');
  const ring=source.polygons[0][0];if(!Array.isArray(ring)||ring.length!==5||ring.some(p=>!Array.isArray(p)||p.length!==2||!p.every(Number.isFinite))||ring[0].some((v,i)=>v!==ring[4][i]))throw Error('National flag plinth ring is invalid.');
  const area=ring.slice(0,-1).reduce((sum,p,i)=>{const q=ring[(i+1)%4];return sum+p[0]*q[1]-q[0]*p[1];},0);if(Math.abs(area)<.01||Math.abs(area)>32)throw Error('National flag obstacle is not a small isolated plinth.');
  const xs=ring.map(p=>p[0]),zs=ring.map(p=>p[1]);return {...source,polygons:[[ring.map(p=>[...p])]],bounds:[Math.min(...xs),Math.min(...zs),Math.max(...xs),Math.max(...zs)],collisionGroup:'national-flag-base-r30'};
 });
}
async function readVerifiedAsset(url,bytes,sha256,{fetchImpl=fetch,signal}={}){
 const response=await fetchImpl(url,{signal});if(!response.ok)throw Error(`National flag asset unavailable (${response.status}).`);
 const buffer=await response.arrayBuffer();if(buffer.byteLength!==bytes||await checksum(buffer)!==sha256)throw Error('National flag asset does not match its verified checksum.');return buffer;
}
/** Synchronous append transaction; no camera, terrain, collision or other layer edits. */
export function installNationalFlagBase(raw,buffer,contract){
 validateNationalFlagContract(contract);
 if(buffer.byteLength!==contract.sourceGLBBytes)throw Error('National flag base size changed.');
 const hidden=contract.hideCoreFeatureIds,addedIDs=contract.addedFeatureIds,original=raw.meshes.filter(m=>hidden.includes(featureId(m)));
 if(hidden.some(id=>original.filter(m=>featureId(m)===id).length!==contract.expectedCorePrimitiveCounts[id])||raw.meshes.some(m=>addedIDs.includes(featureId(m))))throw Error('National flag source features are missing or already replaced.');
 const before=raw.meshes.slice(),camera=raw.camera,walkCamera=raw.walkCamera,counts=original.map(m=>m.count),keys=['bounds','triangles','span','shadowAnchor','shadowCenter','shadowRange','lightVP','shadowDirty'];
 const state=Object.fromEntries(keys.map(k=>[k,raw[k]])),ids=raw.ids.slice(),idIndex=new Map(raw.idIndex),hiddenLayers=new Set(raw.hiddenLayers),buildingBounds=new Map([...raw.buildingBounds].map(([id,b])=>[id,{min:[...b.min],max:[...b.max]}]));
 try{
  raw.parse(buffer,{append:true});const added=raw.meshes.slice(before.length);
  if(!added.length||added.some(m=>!addedIDs.includes(featureId(m)))||addedIDs.some(id=>added.filter(m=>featureId(m)===id).length!==contract.expectedAddedPrimitiveCounts[id])||!added.some(m=>m.layer===contract.staticFlagLayer)||!added.some(m=>m.layer===contract.poleLayer)||added.some(m=>![contract.staticFlagLayer,contract.poleLayer].includes(m.layer)))throw Error('National flag base does not match its feature/layer contract.');
  original.forEach(m=>{m.count=0;});raw.camera=camera;raw.walkCamera=walkCamera;raw.setupLight();raw.shadowDirty=true;
  return {addedPrimitives:added.length,replacedPrimitives:original.length,staticFlagLayer:contract.staticFlagLayer,poleLayer:contract.poleLayer};
 }catch(error){
  for(const m of raw.meshes.slice(before.length))for(const key of ['positions','normals','index'])if(m[key])raw.gl.deleteBuffer(m[key]);
  raw.meshes.splice(0,raw.meshes.length,...before);original.forEach((m,i)=>{m.count=counts[i];});raw.ids=ids;raw.idIndex=idIndex;raw.hiddenLayers=hiddenLayers;raw.buildingBounds=buildingBounds;Object.assign(raw,state);throw error;
 }finally{raw.camera=camera;raw.walkCamera=walkCamera;}
}
export function createNationalFlagGeometry(contract){
 const {width,height}=validateNationalFlagContract(contract).flag,{columns,rows}=NATIONAL_FLAG_GRID;
 const positions=new Float32Array((columns+1)*(rows+1)*3),uv=new Float32Array((columns+1)*(rows+1)*2),indices=new Uint16Array(columns*rows*6);
 for(let row=0,p=0;row<=rows;row++)for(let col=0;col<=columns;col++){uv[p++]=col/columns;uv[p++]=1-row/rows;}
 for(let row=0,p=0;row<rows;row++)for(let col=0;col<columns;col++){const a=row*(columns+1)+col,b=a+1,c=a+columns+1,d=c+1;indices.set([a,c,b,b,c,d],p);p+=6;}
 writeNationalFlagPositions(positions,{columns,rows,width,height,time:0});
 const geometry=new THREE.BufferGeometry();geometry.setAttribute('position',new THREE.BufferAttribute(positions,3).setUsage(THREE.DynamicDrawUsage));geometry.setAttribute('uv',new THREE.BufferAttribute(uv,2));geometry.setIndex(new THREE.BufferAttribute(indices,1));geometry.computeVertexNormals();geometry.attributes.normal.setUsage(THREE.DynamicDrawUsage);
 // Fixed conservative bounds cover every wind phase without per-frame scans.
 geometry.boundingBox=new THREE.Box3(new THREE.Vector3(0,-height*1.07,-width*.13),new THREE.Vector3(width,height*.025,width*.13)).expandByScalar(.00001);geometry.boundingSphere=geometry.boundingBox.getBoundingSphere(new THREE.Sphere());
 return geometry;
}
export class NationalFlagOverlay{
 constructor(raw,landscape,contract,{onReady=null,onError=null,requestRender=null}={}){
  validateNationalFlagContract(contract);if(!landscape||landscape.raw!==raw)throw Error('National flag needs the existing landscape renderer.');
  this.raw=raw;this.landscape=landscape;this.contract=contract;this.onReady=onReady;this.onError=onError;this.requestRender=requestRender;this.enabled=true;this.ready=false;this.disposed=false;this.failed=false;this.initialized=false;this.startMs=null;this.lastUpdateMs=-Infinity;this.drawnThisFrame=false;
  this.scene=new THREE.Scene();this.camera=new THREE.PerspectiveCamera();this.frustum=new THREE.Frustum();this.vp=new THREE.Matrix4();this.worldSphere=new THREE.Sphere();
  for(const light of landscape.scene.children.filter(o=>o.isLight))this.scene.add(light.clone());
  this.fallbackWasHidden=raw.hiddenLayers.has(contract.staticFlagLayer);this.suppressedFallback=false;
  this.stats={motionVersion:NATIONAL_FLAG_MOTION_VERSION,vertices:NATIONAL_FLAG_GRID.vertices,triangles:NATIONAL_FLAG_GRID.triangles,drawCalls:0,updates:0,simulation:'procedural wind, not physical cloth'};
 }
 async load({fetchImpl=fetch,signal}={}){
  const t=this.contract.texture;let url=null,texture=null;
  try{
   const buffer=await readVerifiedAsset(t.url,t.bytes,t.sha256,{fetchImpl,signal});if(this.disposed)throw Error('National flag was disposed while loading.');
   url=URL.createObjectURL(new Blob([buffer],{type:'image/png'}));texture=await new THREE.TextureLoader().loadAsync(url);
   if(this.disposed)throw Error('National flag was disposed while decoding.');
   if(texture.image.width!==t.width||texture.image.height!==t.height||t.width>this.landscape.maxTextureSize||t.height>this.landscape.maxTextureSize)throw Error('National flag texture size is unsupported or changed.');
   texture.colorSpace=THREE.SRGBColorSpace;texture.flipY=true;texture.generateMipmaps=false;texture.minFilter=THREE.LinearFilter;texture.magFilter=THREE.LinearFilter;texture.wrapS=texture.wrapT=THREE.ClampToEdgeWrapping;texture.anisotropy=this.landscape.textureAnisotropy;texture.needsUpdate=true;
   this.texture=texture;this.geometry=createNationalFlagGeometry(this.contract);
   this.material=new THREE.MeshStandardMaterial({map:texture,color:0xffffff,side:THREE.DoubleSide,roughness:.91,metalness:0,transparent:false,depthWrite:true});this.material.name='Verified PRC five-star flag, both cloth faces';installLandscapeLighting(this.material,this.landscape.lightingUniforms);
   this.mesh=new THREE.Mesh(this.geometry,this.material);this.mesh.name='Procedural wind flag with fixed full hoist';this.mesh.onAfterRender=()=>{this.drawnThisFrame=true;};
   const f=this.contract.flag,[dx,dz]=f.flyDirectionXZ;this.mesh.matrix.makeBasis(new THREE.Vector3(dx,0,dz),new THREE.Vector3(0,1,0),new THREE.Vector3(-dz,0,dx));this.mesh.matrix.setPosition(...f.hoistTopXYZ);this.mesh.matrixAutoUpdate=false;this.mesh.updateMatrixWorld(true);this.worldSphere.copy(this.geometry.boundingSphere).applyMatrix4(this.mesh.matrixWorld);this.scene.add(this.mesh);this.initialized=true;this.requestRender?.();return this;
  }catch(error){if(texture&&!this.texture)texture.dispose();this.fail(error);throw error;}finally{if(url)URL.revokeObjectURL(url);}
 }
 inView(){if(!this.mesh||!this.raw.vp?.length)return false;return this.frustum.setFromProjectionMatrix(this.vp.fromArray(this.raw.vp)).intersectsSphere(this.worldSphere);}
 wantsAnimation(){return this.initialized&&this.enabled&&!this.failed&&!this.disposed&&!this.landscape.disposed&&!this.raw.gl.isContextLost?.()&&this.inView();}
 update(timeMs,quality='light'){
  if(!this.wantsAnimation()||!Number.isFinite(timeMs))return false;
  if(this.startMs===null)this.startMs=timeMs;const interval=1000/(quality==='low'?20:30);if(timeMs-this.lastUpdateMs<interval-.5)return false;this.lastUpdateMs=timeMs;
  const f=this.contract.flag;writeNationalFlagPositions(this.geometry.attributes.position.array,{...NATIONAL_FLAG_GRID,width:f.width,height:f.height,time:(timeMs-this.startMs)/1000});this.geometry.attributes.position.needsUpdate=true;
  // Recompute deformed normals, including both cloth faces via DoubleSide.
  this.geometry.computeVertexNormals();this.stats.updates++;return true;
 }
 restoreFallback(){if(this.suppressedFallback){this.raw.setLayerHidden(this.contract.staticFlagLayer,this.fallbackWasHidden);this.suppressedFallback=false;}}
 render(){
  if(this.landscape.disposed||this.raw.gl.isContextLost?.()){this.fail(Error('Shared flag renderer is unavailable; static flag restored.'));return false;}
  if(!this.wantsAnimation()){if(!this.enabled||this.failed||this.disposed)this.restoreFallback();return false;}
  const raw=this.raw;let renderer;
  try{
   if(!this.ready)for(let i=0;i<8&&raw.gl.getError()!==raw.gl.NO_ERROR;i++);
   renderer=this.landscape.ensureRenderer();renderer.resetState();renderer.setViewport(0,0,raw.canvas.width,raw.canvas.height);syncLandscapeCamera(this.camera,raw);this.landscape.syncLighting(renderer,raw);this.drawnThisFrame=false;renderer.render(this.scene,this.camera);
   if(!this.ready&&raw.gl.getError()!==raw.gl.NO_ERROR)throw Error('National flag first GPU draw failed.');
   this.stats.drawCalls=renderer.info.render.calls;
   if(this.drawnThisFrame&&!this.ready){this.ready=true;this.raw.setLayerHidden(this.contract.staticFlagLayer,true);this.suppressedFallback=true;try{this.onReady?.(this.stats);}catch(error){console.warn('Flag ready callback failed',error);}this.requestRender?.();}
   return this.drawnThisFrame;
  }catch(error){this.fail(error);return false;}finally{try{renderer?.resetState();this.landscape.restoreRawState(raw);}catch(error){this.fail(error);}}
 }
 setEnabled(enabled){this.enabled=!!enabled;if(!this.enabled)this.restoreFallback();else if(this.ready&&!this.failed){this.raw.setLayerHidden(this.contract.staticFlagLayer,true);this.suppressedFallback=true;}this.requestRender?.();}
 fail(error){if(this.failed||this.disposed)return;this.failed=true;this.ready=false;this.restoreFallback();try{this.onError?.(error);}catch(callbackError){console.warn('Flag error callback failed',callbackError);}this.requestRender?.();}
 dispose(){if(this.disposed)return;this.disposed=true;this.enabled=false;this.restoreFallback();this.mesh?.removeFromParent();this.geometry?.dispose();this.material?.dispose();this.texture?.dispose();this.initialized=false;}
}
const attempts=new WeakMap();
export function loadNationalFlagOnce(raw,landscape,{contractURL,baseURL,nav=null,onBaseReady=null,onReady=null,onError=null,requestRender=null,fetchImpl=fetch}={}){
 if(attempts.has(raw))return attempts.get(raw);
 const attempt=(async()=>{
  const controller=new AbortController(),timeout=setTimeout(()=>controller.abort(),45000);
  try{
  const response=await fetchImpl(contractURL,{signal:controller.signal});if(!response.ok)throw Error(`National flag contract unavailable (${response.status}).`);const contract=validateNationalFlagContract(await response.json()),obstacles=nav?nationalFlagObstacles(contract):[];
  const buffer=await readVerifiedAsset(baseURL,contract.sourceGLBBytes,contract.sourceGLBSHA256,{fetchImpl,signal:controller.signal});const base=installNationalFlagBase(raw,buffer,contract);if(nav&&obstacles.length)nav.obstacles=[...nav.obstacles,...obstacles];onBaseReady?.({...base,addedObstacles:obstacles.length});requestRender?.();
  if(!landscape)throw Error('Shared landscape unavailable; verified static national flag retained.');
  const flag=new NationalFlagOverlay(raw,landscape,contract,{onReady,onError,requestRender});try{return await flag.load({fetchImpl,signal:controller.signal});}catch(error){flag.dispose();throw error;}
  }finally{clearTimeout(timeout);}
 })();attempts.set(raw,attempt);return attempt;
}
