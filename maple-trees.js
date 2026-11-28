/** All-existing-center r23b add-on to LocalShrubOverlay. Shares its renderer,
 * context, scene lights and existing animation loop. Never changes all-tree
 * layer visibility. Cache queries must be assigned consistently by integrator.
 */
import * as THREE from './vendor/three.module.js?v=20261015-g22-r4';
import {LocalShrubOverlay} from './local-shrubs.js?v=20261015-g39-r22-localshrubs';
import {readGroundcoverBytes} from './near-groundcover.js?v=20261015-g38-r21-neargrass';
import {LandscapeOverlay,installLandscapeLighting} from './scene-details.js?v=20261015-g24-r8e-flora';
import {createMaplePrepared,MAPLE_INDICES} from './maple-tree-core.js?v=20261015-r23b-alltrees';
const ID='maples';
export const MAPLE_RESOURCE=Object.freeze({bytes:9535168,sha256:'529c0427b53ebffaabe9bae489f8b2b29f8128ebd783b782487524702902203e'});
const abortError=()=>Object.assign(Error('Maple load was cancelled.'),{name:'AbortError'});
export class MapleTreeOverlay extends LocalShrubOverlay {
 async loadMapleLayer({url,landscapeMeshes,nav,setTreeIndicesHidden,indices=MAPLE_INDICES,expectedBytes=MAPLE_RESOURCE.bytes,expectedSHA256=MAPLE_RESOURCE.sha256,signal,onProgress=null}={}) {
  if(this.disposed||this.layers.has(ID))throw Error('Maple layer is unavailable or already registered.');
  if(typeof setTreeIndicesHidden!=='function')throw Error('Maple requires the reviewed per-tree fallback adapter.');
  if(typeof url!=='string'||!url)throw Error('Maple needs its approved single merged GLB URL.');
  const controller=new AbortController(),relay=()=>controller.abort();signal?.addEventListener('abort',relay,{once:true});if(signal?.aborted)controller.abort();
  const layer={id:ID,url,maple:true,controller,enabled:true,state:'loading',ready:false,nearOnly:false,fallbackLayers:[],prepared:null,error:null,reported:false,indices,landscapeMeshes,setTreeIndicesHidden,hiddenKey:''};
  this.layers.set(ID,layer);let gltf,prepared;
  const current=()=>{if(controller.signal.aborted||this.disposed||this.layers.get(ID)!==layer)throw abortError();};
  const report=phase=>{try{onProgress?.({id:ID,phase});}catch(e){console.error('CAMPUS_MAPLE_CALLBACK_ERROR',e);}};layer.reportProgress=report;
  try{
   if(!this.angle)throw Error('Maple instancing is unavailable.');
   const bytes=await readGroundcoverBytes(url,{signal:controller.signal,fetchImpl:this.grassFetch,expectedBytes,expectedSHA256,onProgress:p=>{try{onProgress?.({id:ID,phase:'download',...p});}catch(e){console.error('CAMPUS_MAPLE_CALLBACK_ERROR',e);}}});current();report('parse');
   gltf=await this.grassParse(bytes,new URL(url,globalThis.location?.href||'http://localhost/').href);current();
   prepared=createMaplePrepared({THREE,gltf,landscapeMeshes,nav,indices,maxAttributes:this.maxAttributes});this.validateResources(prepared);current();
   for(const material of prepared.materialSet)installLandscapeLighting(material,this.lightingUniforms);
   for(const {object}of prepared.batches)object.onAfterRender=()=>{layer.drawnThisFrame=true;};
   layer.prepared=prepared;layer.state='loaded';this.scene.add(prepared.root);report('loaded');return layer;
  }catch(error){controller.abort();if(!layer.resourcesReleased){if(prepared)this.releasePrepared(prepared);else if((gltf||error.gltf)?.scene)this.releaseSource((gltf||error.gltf).scene);layer.resourcesReleased=true;}layer.prepared=null;if(this.layers.get(ID)===layer)this.failLayer(layer,error);throw error;}
  finally{signal?.removeEventListener('abort',relay);}
 }
 mapleVisible(raw=this.raw) {return !raw.hidden?.has('landscaping')&&!raw.hiddenLayers?.has('enhanced-landscaping')&&!raw.hiddenLayers?.has('maple-trees');}
 update(raw=this.raw) {
  const layer=this.layers.get(ID),prepared=layer?.prepared;this.mapleUpdating=true;if(prepared)layer.prepared=null;
  try{super.update(raw);}finally{if(prepared)layer.prepared=prepared;this.mapleUpdating=false;}
  if(prepared)try{const active=this.enabled&&!this.disposed&&layer.enabled&&layer.state!=='failed'&&!raw.gl.isContextLost?.()&&this.mapleVisible(raw);layer.instanceStats=prepared.update(raw.walkCamera?.position||raw.eye,active,{walking:!!raw.walkCamera,viewProjection:raw.vp});}catch(error){this.failLayer(layer,error);}
  this.syncFallbacks();return this;
 }
 syncFallbacks() {
  super.syncFallbacks();if(this.mapleUpdating||this.mapleSyncing)return;
  const layer=this.layers.get(ID);if(!layer)return;
  if(layer.ready&&layer.state==='ready'&&!layer.progressReadyReported){layer.progressReadyReported=true;layer.reportProgress?.('ready');}
  const desired=this.enabled&&!this.disposed&&layer.enabled&&layer.ready&&layer.state!=='failed'&&this.mapleVisible()&&!this.raw.gl.isContextLost?.()?layer.prepared?.selectedIndices||[]:[],key=desired.length?layer.prepared.selectionKey:'';
  if(key===layer.hiddenKey)return;this.mapleSyncing=true;
  try{layer.setTreeIndicesHidden(this.raw,layer.landscapeMeshes,desired);layer.hiddenKey=key;}
  catch(error){try{layer.setTreeIndicesHidden(this.raw,layer.landscapeMeshes,[]);layer.hiddenKey='';}catch(restoreError){console.error('CAMPUS_MAPLE_SOURCE_RESTORE_ERROR',restoreError);}this.failLayer(layer,error);}
  finally{this.mapleSyncing=false;}
 }
 render(raw=this.raw) {
  this.mapleRenderTrial=false;
  if(!this.disposed&&!raw.gl.isContextLost?.()){this.update(raw);const layer=this.layers.get(ID);this.mapleRenderTrial=!!(layer?.prepared?.root.visible&&layer.state!=='failed'&&layer.prepared.records.some(r=>r.visible));}
  try{return super.render(raw);}finally{this.mapleRenderTrial=false;}
 }
 failLayer(layer,error) {
  // A shared-pass exception gets one clean retry without the new participant.
  // Established sky/water/grass/shrubs survive; genuine context loss is global.
  if(this.mapleRenderTrial&&!this.raw.gl.isContextLost?.()&&!layer.maple&&layer.state!=='failed')return;
  if(layer.maple)LandscapeOverlay.prototype.failLayer.call(this,layer,error);else super.failLayer(layer,error);
 }
 setLayerDistance(id,metres){if(id===ID)throw Error('Maple distance is fixed by its bounded LOD policy.');return super.setLayerDistance(id,metres);}
 removeLayer(id) {const layer=this.layers.get(id);if(layer?.maple){layer.controller.abort();layer.enabled=false;this.syncFallbacks();if(layer.prepared)layer.resourcesReleased=true;}return super.removeLayer(id);}
 dispose(){const layer=this.layers.get(ID);if(layer){layer.controller.abort();layer.enabled=false;this.syncFallbacks();if(layer.prepared)layer.resourcesReleased=true;}super.dispose();}
}
