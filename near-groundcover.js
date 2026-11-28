/** Optional authored groundcover on the existing landscape render pass.
 * No new renderer, shaders, GL state or animation loop. Load failures retain flowers.
 */
import * as THREE from './vendor/three.module.js?v=20261015-g22-r4';
import {GLTFLoader} from './vendor/GLTFLoader.js?v=20261015-g22-r4';
import {LandscapeOverlay,installLandscapeLighting} from './scene-details.js?v=20261015-g24-r8e-flora';
import {createGrassPrepared} from './instanced-grass-core.js?v=20261015-g33-r19-leaf-steady';

const abortError=()=>Object.assign(new Error('Groundcover load was cancelled.'),{name:'AbortError'});
const checkAbort=signal=>{if(signal?.aborted)throw abortError();};
const validXYZ=v=>v?.length===3 && [...v].every(Number.isFinite);
export function playerFootWorldXYZ(raw) {
 // Campus raw.actor is packed for contact shadows: [worldX,worldZ,footY,riding].
 const a=raw?.actor,p=a?.length>=3?[a[0],a[2],a[1]]:null;
 return validXYZ(p)?p:null;
}
export async function readGroundcoverBytes(url,{signal,onProgress,fetchImpl=globalThis.fetch,expectedBytes,expectedSHA256}={}) {
 checkAbort(signal);
 const response=await fetchImpl(url,{signal});
 if(!response.ok)throw Error('Groundcover request failed ('+response.status+'): '+url);
 const header=Number(response.headers?.get('content-length')),total=Number.isFinite(expectedBytes)&&expectedBytes>0?expectedBytes:header>0?header:null;
 let bytes;
 if(response.body?.getReader) {
  const reader=response.body.getReader(),parts=[];let loaded=0;
  try {while(true){checkAbort(signal);const {done,value}=await reader.read();checkAbort(signal);if(done)break;parts.push(value);loaded+=value.byteLength;onProgress?.({loaded,total});}}
  catch(error){try{await reader.cancel();}catch{}throw error;}
  finally{reader.releaseLock?.();}
  bytes=new Uint8Array(loaded);let offset=0;for(const part of parts){bytes.set(part,offset);offset+=part.byteLength;}
 } else bytes=new Uint8Array(await response.arrayBuffer());
 checkAbort(signal);onProgress?.({loaded:bytes.byteLength,total});
 if(expectedBytes!==undefined && bytes.byteLength!==expectedBytes)throw Error('Groundcover byte length mismatch: '+url);
 if(expectedSHA256) {
  if(!/^[a-f\d]{64}$/i.test(expectedSHA256))throw Error('Invalid groundcover SHA-256.');
  if(!globalThis.crypto?.subtle)throw Error('Groundcover integrity verification is unavailable.');
  const hash=await crypto.subtle.digest('SHA-256',bytes),actual=[...new Uint8Array(hash)].map(x=>x.toString(16).padStart(2,'0')).join('');
  if(actual!==expectedSHA256.toLowerCase())throw Error('Groundcover SHA-256 mismatch: '+url);
 }
 checkAbort(signal);return bytes;
}
async function parseGroundcover(bytes,url) {
 const manager=new THREE.LoadingManager(),errors=[];manager.onError=resource=>errors.push(resource);
 const gltf=await new GLTFLoader(manager).parseAsync(bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength),new URL('.',url).href);
 if(errors.length){const error=Error('Groundcover material resource failed: '+errors.join(', '));error.gltf=gltf;throw error;}
 return gltf;
}
async function validateMaterialMaps(gltf) {
 const expected=gltf.parser?.json?.materials||[],actual=new Set();
 gltf.scene.traverse(object=>{if(object.isMesh)for(const material of Array.isArray(object.material)?object.material:[object.material])actual.add(material);});
 // GLTFLoader may clone materials for vertex colors/flat shading. Validate the
 // actual primitive materials, as well as the parser's dependency originals.
 for(let i=0;i<expected.length;i++)actual.add(await gltf.parser.getDependency('material',i));
 for(const material of actual) {
  const index=gltf.parser?.associations?.get(material)?.materials,source=expected[index];
  if(!source)continue;
  const required=[[source.pbrMetallicRoughness?.baseColorTexture,'map'],[source.normalTexture,'normalMap'],[source.pbrMetallicRoughness?.metallicRoughnessTexture,'roughnessMap'],[source.pbrMetallicRoughness?.metallicRoughnessTexture,'metalnessMap'],[source.occlusionTexture,'aoMap'],[source.emissiveTexture,'emissiveMap']];
  for(const [ref,slot]of required)if(ref&&!material[slot])throw Error('Groundcover material map is missing: '+slot);
 }
}

export class NearGroundcoverOverlay extends LandscapeOverlay {
 constructor(raw,options={}) {
  super(raw,options);this.grassReplacements=new Map();
  this.grassFetch=options.fetchImpl||globalThis.fetch;
  this.grassParse=options.parseGLTF||parseGroundcover;
 }
 async loadGrassLayer({id='near-groundcover',url,placementsURL,replaceLayerId='flowers',signal,onProgress=null,expectedGLBBytes,expectedGLBSHA256,expectedPlacementsBytes,expectedPlacementsSHA256,options={}}={}) {
  if(this.disposed)throw Error('Landscape overlay was disposed.');
  if(!id || this.layers.has(id) || [...this.layers.values()].some(l=>l.grass&&l.state!=='failed'))throw Error('Only one groundcover contract may own the global cluster budget.');
  if(typeof url!=='string'||!url||typeof placementsURL!=='string'||!placementsURL)throw Error('Groundcover needs prototype and placement URLs.');
  if(replaceLayerId===id)throw Error('Groundcover cannot replace itself.');
  const controller=new AbortController(),relayAbort=()=>controller.abort();
  signal?.addEventListener('abort',relayAbort,{once:true});if(signal?.aborted)controller.abort();
  const layer={id,url,placementsURL,grass:true,replaceLayerId,controller,onProgress,enabled:true,state:'loading',ready:false,nearOnly:true,maxDistance:8,fallbackLayers:[],prepared:null,error:null,reported:false};
  this.layers.set(id,layer);
  const progress={prototypes:{loaded:0,total:expectedGLBBytes||null},placements:{loaded:0,total:expectedPlacementsBytes||null}};
  const report=(phase,resource,detail)=>{
   if(resource)progress[resource]={...progress[resource],...detail};
   const values=Object.values(progress),total=values.every(p=>p.total!==null)?values.reduce((n,p)=>n+p.total,0):null;
   try{onProgress?.({id,phase,resource,loaded:values.reduce((n,p)=>n+p.loaded,0),total,resources:structuredClone(progress)});}catch(error){console.error('CAMPUS_GROUNDCOVER_CALLBACK_ERROR',error);}
  };
  layer.reportProgress=report;
  const current=()=>{checkAbort(controller.signal);if(this.disposed||this.layers.get(id)!==layer)throw abortError();};
  let gltf,prepared;
  try {
   if(!this.angle)throw Error('Groundcover instancing is unavailable on this device.');
   const [bytes,json]=await Promise.all([
    readGroundcoverBytes(url,{signal:controller.signal,fetchImpl:this.grassFetch,expectedBytes:expectedGLBBytes,expectedSHA256:expectedGLBSHA256,onProgress:p=>report('download','prototypes',p)}),
    readGroundcoverBytes(placementsURL,{signal:controller.signal,fetchImpl:this.grassFetch,expectedBytes:expectedPlacementsBytes,expectedSHA256:expectedPlacementsSHA256,onProgress:p=>report('download','placements',p)})
   ]);
   current();report('parse');const contract=JSON.parse(new TextDecoder().decode(json));layer.placementContract=contract;
   const baseURL=new URL(url,globalThis.location?.href||'http://localhost/').href;
   gltf=await this.grassParse(bytes,baseURL);current();await validateMaterialMaps(gltf);current();report('validate');
   prepared=createGrassPrepared({THREE,gltf,contract,options:{...options,maxAttributes:this.maxAttributes}});
   this.validateResources(prepared);current();
   for(const material of prepared.materialSet)installLandscapeLighting(material,this.lightingUniforms);
   for(const {object}of prepared.batches)object.onAfterRender=()=>{layer.drawnThisFrame=true;};
   layer.prepared=prepared;layer.maxDistance=prepared.policy.radiusM;layer.state='loaded';this.scene.add(prepared.root);
   report('loaded');current();return layer;
  } catch(error) {
   controller.abort();
   if(!layer.resourcesReleased) {
    if(prepared)this.releasePrepared(prepared);
    else if((gltf||error.gltf)?.scene)this.releaseSource((gltf||error.gltf).scene);
    layer.resourcesReleased=true;
   }
   layer.prepared=null;
   if(this.layers.get(id)===layer)this.failLayer(layer,error);
   throw error;
  } finally {signal?.removeEventListener('abort',relayAbort);}
 }
 update(raw=this.raw) {
  // Static LandscapeOverlay.update owns only static matrices. Keep its tested
  // visibility/fallback behavior, but never let it write a prototype over slot 0.
  const dynamic=[];
  for(const layer of this.layers.values())if(layer.grass&&layer.prepared){dynamic.push([layer,layer.prepared]);layer.prepared=null;}
  try{super.update(raw);}finally{for(const [layer,prepared]of dynamic)layer.prepared=prepared;}
  const foot=playerFootWorldXYZ(raw);
  for(const [layer,prepared]of dynamic) {
   const active=!!(this.enabled&&layer.enabled&&layer.state!=='failed'&&raw.walkCamera&&foot&&this.grassVisible(layer));
   layer.instanceStats=prepared.update(foot||[0,0,0],active);
  }
  this.syncFallbacks();return this;
 }
 grassVisible(layer) {
  const data=layer.prepared?.records[0]?.data || layer.visibilityData || {category:'landscape',layer:'illustrative-grass-flower-season',sourceLayer:'illustrative-flowerground'};
  layer.visibilityData=data;
  return !this.raw.hidden?.has(data.category)&&!this.raw.hiddenLayers?.has(data.layer)&&!this.raw.hiddenLayers?.has(data.sourceLayer);
 }
 syncFallbacks() {
  const desired=new Set();
  for(const layer of this.layers.values())if(layer.grass&&layer.replaceLayerId&&this.enabled&&!this.disposed&&layer.enabled&&layer.ready&&layer.state!=='failed'&&this.grassVisible(layer)) {
   desired.add(layer.replaceLayerId);
   if(!layer.progressReadyReported){layer.progressReadyReported=true;layer.reportProgress?.('ready');}
  }
  if(this.grassReplacements) {
   for(const [id,saved]of this.grassReplacements)if(!desired.has(id)||this.layers.get(id)!==saved.layer){saved.layer.enabled=saved.enabled;this.grassReplacements.delete(id);}
   for(const id of desired) {
    const target=this.layers.get(id);if(!target)continue;
    if(!this.grassReplacements.has(id))this.grassReplacements.set(id,{layer:target,enabled:target.enabled});
    target.enabled=false;
   }
  }
  super.syncFallbacks();
 }
 render(raw=this.raw) {
  // If the optional candidate's first draw fails, the shared base pass marks
  // every participant failed. Preserve its old flower target for a clean retry
  // next frame without the candidate. Real context loss still follows the base.
  this.grassTrialFallbacks=new Set();
  if(!this.disposed&&!raw.gl.isContextLost?.()) {
   this.update(raw);
   for(const layer of this.layers.values())if(layer.grass&&layer.prepared?.root.visible&&layer.prepared.records.some(r=>r.visible)&&!layer.ready&&layer.state!=='failed'&&layer.replaceLayerId)this.grassTrialFallbacks.add(layer.replaceLayerId);
  }
  try{return super.render(raw);}finally{this.grassTrialFallbacks=null;}
 }
 failLayer(layer,error) {
  if(!layer.grass&&this.grassTrialFallbacks?.has(layer.id)&&layer.state!=='failed')return;
  super.failLayer(layer,error);
 }
 setLayerEnabled(id,enabled) {
  const saved=this.grassReplacements?.get(id);
  if(saved){saved.enabled=!!enabled;this.syncFallbacks();return true;}
  return super.setLayerEnabled(id,enabled);
 }
 setLayerDistance(id,metres) {
  if(this.layers.get(id)?.grass)throw Error('Groundcover distance comes from its bounded placement contract.');
  return super.setLayerDistance(id,metres);
 }
 removeLayer(id) {
  const layer=this.layers.get(id);if(layer?.grass){layer.controller.abort();if(layer.prepared)layer.resourcesReleased=true;}
  return super.removeLayer(id);
 }
 dispose() {
  for(const layer of this.layers.values())if(layer.grass){layer.controller.abort();if(layer.prepared)layer.resourcesReleased=true;}
  super.dispose();
 }
}
