/** Mixin retains the release owner's complete r22 overlay inheritance chain.
 * Dependencies are injected to guarantee the application uses exactly the
 * existing Three module, scene-details adapter and shared render pass.
 */
import {createVolumeGrassPrepared} from './volume-grass-core.js?v=20261015-r26-grassblend';
import {createVolumeGrassLODPrepared} from './volume-grass-lod.js?v=20261015-r26-grassblend';
const abortError=()=>Object.assign(Error('Volume grass load was cancelled.'),{name:'AbortError'});
export function withVolumeGrassOverlay(BaseOverlay,{THREE,readGroundcoverBytes,installLandscapeLighting}){
 if(!BaseOverlay||!THREE||!readGroundcoverBytes||!installLandscapeLighting)throw Error('Volume-grass mixin needs the existing shared-overlay dependencies.');
 return class VolumeGrassOverlay extends BaseOverlay{
  async loadVolumeGrassLayer({id='volumegrass',url,expectedBytes,expectedSHA256,sourceLayerId='groundcover',replaceLayerId='neargrass',replaceLayerIds,contract,variants,families,signal,onProgress=null,options={}}={}){
   if(this.disposed)throw Error('Landscape overlay was disposed.');
   const replacementIds=[...new Set(replaceLayerIds??(replaceLayerId?[replaceLayerId]:[]))];
   if(replacementIds.some(target=>typeof target!=='string'||!target||target===id))throw Error('Invalid volume-grass replacement targets.');
   if(!id||this.layers.has(id)||[...this.layers.values()].some(l=>l.volumeGrass&&l.state!=='failed'))throw Error('Only one optional volume-grass layer may own its global budget.');
   if(typeof url!=='string'||!url)throw Error('Volume grass needs an approved GLB URL.');
   const sourceContract=contract??this.layers.get(sourceLayerId)?.placementContract;
   if(!sourceContract)throw Error('Volume grass requires the parsed source-50E placement contract.');
   const controller=new AbortController(),relayAbort=()=>controller.abort();signal?.addEventListener('abort',relayAbort,{once:true});if(signal?.aborted)controller.abort();
   const layer={id,url,grass:true,volumeGrass:true,replaceLayerId:replacementIds[0],replaceLayerIds:replacementIds,controller,onProgress,enabled:true,state:'loading',ready:false,nearOnly:true,maxDistance:12,fallbackLayers:[],prepared:null,error:null,reported:false,volumeOptions:options};
   this.layers.set(id,layer);let progress={loaded:0,total:expectedBytes||null},gltf,prepared;
   const report=(phase,detail)=>{progress={...progress,...detail};try{onProgress?.({id,phase,resource:'volume-grass',...progress});}catch(error){console.error('CAMPUS_VOLUME_GRASS_CALLBACK_ERROR',error);}};
   layer.reportProgress=report;
   const current=()=>{if(controller.signal.aborted||this.disposed||this.layers.get(id)!==layer)throw abortError();};
   try{
    if(!this.angle)throw Error('Volume-grass instancing is unavailable on this device.');
    const bytes=await readGroundcoverBytes(url,{signal:controller.signal,fetchImpl:this.grassFetch,expectedBytes,expectedSHA256,onProgress:p=>report('download',p)});
    current();report('parse');gltf=await this.grassParse(bytes,new URL(url,globalThis.location?.href||'http://localhost/').href);current();
    prepared=(families?createVolumeGrassLODPrepared:createVolumeGrassPrepared)({THREE,gltf,contract:sourceContract,variants,families,options:{...options,maxAttributes:this.maxAttributes,getViewState:()=>({eye:this.raw.walkCamera?.position||this.raw.eye,viewProjection:this.raw.vp,...options.getViewState?.()})}});
    report('validate');this.validateResources(prepared);current();
    for(const material of prepared.materialSet)installLandscapeLighting(material,this.lightingUniforms);
    for(const {object}of prepared.batches)object.onAfterRender=()=>{layer.drawnThisFrame=true;};
    layer.prepared=prepared;layer.maxDistance=prepared.policy.radiusM;layer.state='loaded';this.scene.add(prepared.root);report('loaded');current();return layer;
   }catch(error){
    controller.abort();if(!layer.resourcesReleased){if(prepared)this.releasePrepared(prepared);else if((gltf||error.gltf)?.scene)this.releaseSource((gltf||error.gltf).scene);layer.resourcesReleased=true;}layer.prepared=null;
    if(this.layers.get(id)===layer)this.failLayer(layer,error);throw error;
   }finally{signal?.removeEventListener('abort',relayAbort);}
  }
  grassVisible(layer){
   if(layer.volumeGrass){const view=layer.volumeOptions?.getViewState?.()??{};if(view.lowPower===true||view.quality==='low'||view.seasonEnabled===false)return false;}
   return super.grassVisible(layer);
  }
  syncFallbacks(){
   // Generalise the existing reversible grass replacement map to multiple
   // targets and transitive fallbacks, retaining the original setter semantics.
   // Original enabled snapshots remain the authority while a layer is masked.
   const saved=this.grassReplacements??new Map(),desired=new Set();
   const targets=layer=>layer.replaceLayerIds??(layer.replaceLayerId?[layer.replaceLayerId]:[]);
   const include=id=>{if(desired.has(id))return;desired.add(id);const target=this.layers.get(id);if(target)for(const child of targets(target))include(child);};
   for(const layer of this.layers.values())if(layer.grass&&this.enabled&&!this.disposed&&(saved.get(layer.id)?.enabled??layer.enabled)&&layer.ready&&layer.state!=='failed'&&this.grassVisible(layer)){
    for(const id of targets(layer))include(id);
   }
   for(const[id,snapshot]of saved)if(!desired.has(id)||this.layers.get(id)!==snapshot.layer){snapshot.layer.enabled=snapshot.enabled;saved.delete(id);}
   for(const id of desired){const target=this.layers.get(id);if(!target)continue;if(!saved.has(id))saved.set(id,{layer:target,enabled:target.enabled});target.enabled=false;}
   // Let all inherited landscape/shrub navigation fallbacks run, but prevent
   // the single-target near-groundcover implementation undoing this map.
   this.grassReplacements=null;
   try{super.syncFallbacks();}finally{this.grassReplacements=saved;}
   for(const layer of this.layers.values())if(layer.volumeGrass&&layer.ready&&!layer.progressReadyReported){layer.progressReadyReported=true;layer.reportProgress?.('ready');}
  }
  render(raw=this.raw){
   this.volumeGrassFirstDrawTrial=false;
   if(!this.disposed&&!raw.gl.isContextLost?.()){
    this.update(raw);this.volumeGrassFirstDrawTrial=[...this.layers.values()].some(l=>l.volumeGrass&&!l.ready&&l.state!=='failed'&&l.prepared?.root.visible&&l.prepared.records.some(r=>r.visible));
   }
   try{return super.render(raw);}finally{this.volumeGrassFirstDrawTrial=false;}
  }
  failLayer(layer,error){
   if(this.volumeGrassFirstDrawTrial&&!this.raw.gl.isContextLost?.()){
    if(!layer.volumeGrass&&layer.state!=='failed')return;
    // Simultaneous first loads must not mutually suppress each other's error.
    // Attribute this isolated trial to the newest optional layer, retry the
    // established shrub/navigation/leaf/Bermuda chain cleanly next frame.
    const shrub=this.shrubFirstDrawTrial,bermuda=this.bermudaFirstDrawTrial,maple=this.mapleRenderTrial;
    try{this.shrubFirstDrawTrial=false;this.bermudaFirstDrawTrial=false;this.mapleRenderTrial=false;return super.failLayer(layer,error);}finally{this.shrubFirstDrawTrial=shrub;this.bermudaFirstDrawTrial=bermuda;this.mapleRenderTrial=maple;}
   }
   return super.failLayer(layer,error);
  }
  releasePrepared(prepared){prepared.field?.clear();return super.releasePrepared(prepared);}
 };
}
