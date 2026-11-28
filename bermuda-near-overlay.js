/** Optional r21 add-on for the existing shared-context landscape overlay.
 * Release owner assigns cache queries; Three and base-overlay URLs must match
 * the existing application exactly, so only one Three renderer/module is used.
 */
import * as THREE from './vendor/three.module.js?v=20261015-g22-r4';
import {NearGroundcoverOverlay,readGroundcoverBytes} from './near-groundcover.js?v=20261015-g38-r21-neargrass';
import {installLandscapeLighting} from './scene-details.js?v=20261015-g24-r8e-flora';
import {createBermudaPrepared} from './bermuda-neargrass.js?v=20261015-g38-r21-neargrass';

const abortError=()=>Object.assign(Error('Bermuda load was cancelled.'),{name:'AbortError'});
export class BermudaNearGroundcoverOverlay extends NearGroundcoverOverlay {
 async loadBermudaLayer({id='neargrass',url,expectedBytes,expectedSHA256,sourceLayerId='groundcover',contract,signal,onProgress=null,options={}}={}){
  if(this.disposed)throw Error('Landscape overlay was disposed.');
  if(!id||this.layers.has(id)||[...this.layers.values()].some(l=>l.bermuda&&l.state!=='failed'))throw Error('Only one optional Bermuda layer may own the grass-card budget.');
  if(typeof url!=='string'||!url)throw Error('Bermuda needs its approved GLB URL.');
  const sourceContract=contract??this.layers.get(sourceLayerId)?.placementContract;
  if(!sourceContract)throw Error('Bermuda needs the already parsed source50E contract; retain layer.placementContract after parsing, or pass the small checked boundary contract.');
  const controller=new AbortController(),relayAbort=()=>controller.abort();signal?.addEventListener('abort',relayAbort,{once:true});if(signal?.aborted)controller.abort();
  const layer={id,url,grass:true,bermuda:true,controller,onProgress,enabled:true,state:'loading',ready:false,nearOnly:true,maxDistance:5.5,fallbackLayers:[],prepared:null,error:null,reported:false};
  this.layers.set(id,layer);let progress={loaded:0,total:expectedBytes||null},gltf,prepared;
  const report=(phase,detail)=>{progress={...progress,...detail};try{onProgress?.({id,phase,resource:'bermuda',...progress});}catch(error){console.error('CAMPUS_BERMUDA_CALLBACK_ERROR',error);}};
  layer.reportProgress=report;
  const current=()=>{if(controller.signal.aborted||this.disposed||this.layers.get(id)!==layer)throw abortError();};
  try{
   if(!this.angle)throw Error('Bermuda instancing is unavailable on this device.');
   const bytes=await readGroundcoverBytes(url,{signal:controller.signal,fetchImpl:this.grassFetch,expectedBytes,expectedSHA256,onProgress:p=>report('download',p)});
   current();report('parse');gltf=await this.grassParse(bytes,new URL(url,globalThis.location?.href||'http://localhost/').href);current();
   prepared=createBermudaPrepared({THREE,gltf,contract:sourceContract,options:{...options,maxAttributes:this.maxAttributes,getViewState:()=>({eye:this.raw.walkCamera?.position||this.raw.eye})}});
   report('validate');this.validateResources(prepared);current();
   for(const material of prepared.materialSet)installLandscapeLighting(material,this.lightingUniforms);
   for(const {object}of prepared.batches)object.onAfterRender=()=>{layer.drawnThisFrame=true;};
   layer.prepared=prepared;layer.maxDistance=prepared.policy.radiusM;layer.state='loaded';this.scene.add(prepared.root);report('loaded');current();return layer;
  }catch(error){
   controller.abort();if(!layer.resourcesReleased){if(prepared)this.releasePrepared(prepared);else if((gltf||error.gltf)?.scene)this.releaseSource((gltf||error.gltf).scene);layer.resourcesReleased=true;}layer.prepared=null;
   if(this.layers.get(id)===layer)this.failLayer(layer,error);throw error;
  }finally{signal?.removeEventListener('abort',relayAbort);}
 }
 syncFallbacks(){
  super.syncFallbacks();
  for(const layer of this.layers.values())if(layer.bermuda&&layer.ready&&!layer.progressReadyReported){layer.progressReadyReported=true;layer.reportProgress?.('ready');}
 }
 render(raw=this.raw){
  // The shared pass may initially fail while uploading this optional new map.
  // Keep all established layers for one clean retry without the new layer.
  // A real context loss is deliberately not isolated and follows the base code.
  this.bermudaFirstDrawTrial=false;
  if(!this.disposed&&!raw.gl.isContextLost?.()){
   this.update(raw);this.bermudaFirstDrawTrial=[...this.layers.values()].some(l=>l.bermuda&&!l.ready&&l.state!=='failed'&&l.prepared?.root.visible&&l.prepared.records.some(r=>r.visible));
  }
  try{return super.render(raw);}finally{this.bermudaFirstDrawTrial=false;}
 }
 failLayer(layer,error){
  if(this.bermudaFirstDrawTrial&&!this.raw.gl.isContextLost?.()&&!layer.bermuda&&layer.state!=='failed')return;
  super.failLayer(layer,error);
 }
 releasePrepared(prepared){prepared.field?.clear();prepared.bermuda?.field?.clear();super.releasePrepared(prepared);}
}
