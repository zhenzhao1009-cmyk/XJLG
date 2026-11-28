import {setPreparedGrassPair} from './grass-distance-transition.js?v=20261015-r26-grassblend';
/** Optional full-frustum cover on the existing r24 shared Three renderer. */
import {createFullViewGrassPrepared} from './fullview-grass-core.js?v=20261015-r26-grassblend';
const abortError=()=>Object.assign(Error('Full-view grass load was cancelled.'),{name:'AbortError'});
export function withFullViewGrassOverlay(BaseOverlay,{THREE,readGroundcoverBytes,installLandscapeLighting}){
 if(!BaseOverlay||!THREE||!readGroundcoverBytes||!installLandscapeLighting)throw Error('Full-view grass needs the existing shared landscape dependencies.');
 return class FullViewGrassOverlay extends BaseOverlay{
  async loadFullViewGrassLayer({id='fullviewgrass',url,expectedBytes,expectedSHA256,contract,proxyContract,signal,onProgress=null,options={}}={}){
   if(this.disposed)throw Error('Landscape overlay was disposed.');
   if(!id||this.layers.has(id)||[...this.layers.values()].some(l=>l.fullViewGrass&&l.state!=='failed'))throw Error('Only one full-view cover field may be active.');
   if(typeof url!=='string'||!url||!contract||!Array.isArray(proxyContract?.variants))throw Error('Full-view grass requires its approved URL, exact 50E boundary and proxy contract.');
   const controller=new AbortController(),relayAbort=()=>controller.abort();signal?.addEventListener('abort',relayAbort,{once:true});if(signal?.aborted)controller.abort();
   const layer={id,url,grass:true,fullViewGrass:true,controller,onProgress,enabled:true,state:'loading',ready:false,nearOnly:false,maxDistance:Infinity,fallbackLayers:[],replaceLayerIds:[],prepared:null,error:null,reported:false,fullViewOptions:options};
   this.layers.set(id,layer);let progress={loaded:0,total:expectedBytes||null},gltf,prepared;
   const report=(phase,detail)=>{progress={...progress,...detail};try{onProgress?.({id,phase,resource:'full-view-grass',...progress});}catch(error){console.error('CAMPUS_FULLVIEW_GRASS_CALLBACK_ERROR',error);}};layer.reportProgress=report;
   const current=()=>{if(controller.signal.aborted||this.disposed||this.layers.get(id)!==layer)throw abortError();};
   try{
    if(!this.angle)throw Error('Full-view grass instancing is unavailable on this device.');
    const bytes=await readGroundcoverBytes(url,{signal:controller.signal,fetchImpl:this.grassFetch,expectedBytes,expectedSHA256,onProgress:p=>report('download',p)});current();report('parse');
    gltf=await this.grassParse(bytes,new URL(url,globalThis.location?.href||'http://localhost/').href);current();
    prepared=createFullViewGrassPrepared({THREE,gltf,contract,variants:proxyContract.variants,options:{...options,maxAttributes:this.maxAttributes,getViewState:()=>({eye:this.raw.eye,viewProjection:this.raw.vp,...options.getViewState?.()})}});
    report('validate');this.validateResources(prepared);current();for(const material of prepared.materialSet)installLandscapeLighting(material,this.lightingUniforms);
    for(const {object}of prepared.batches)object.onAfterRender=()=>{layer.drawnThisFrame=true;};
    layer.prepared=prepared;layer.state='loaded';this.scene.add(prepared.root);report('loaded');current();return layer;
   }catch(error){controller.abort();if(!layer.resourcesReleased){if(prepared)this.releasePrepared(prepared);else if((gltf||error.gltf)?.scene)this.releaseSource((gltf||error.gltf).scene);layer.resourcesReleased=true;}layer.prepared=null;if(this.layers.get(id)===layer)this.failLayer(layer,error);throw error;
   }finally{signal?.removeEventListener('abort',relayAbort);}
  }
  update(raw=this.raw){
   // The inherited near-grass updater intentionally needs a walk camera. This
   // far layer is camera-only and must also work in aerial/orbit mode.
   const far=[];for(const layer of this.layers.values())if(layer.fullViewGrass&&layer.prepared){far.push([layer,layer.prepared]);layer.prepared=null;}
   try{super.update(raw);}finally{for(const[layer,prepared]of far)layer.prepared=prepared;}
   for(const[layer,prepared]of far)try{const active=this.enabled&&!this.disposed&&layer.enabled&&layer.state!=='failed'&&!raw.gl.isContextLost?.()&&this.grassVisible(layer);layer.instanceStats=prepared.update(raw.eye||[0,0,0],active,{eye:raw.eye,viewProjection:raw.vp,...layer.fullViewOptions?.getViewState?.()});}catch(error){this.failLayer(layer,error);}
   // Do not carve the far field until near detail has completed a successful
   // draw and is actually active; aerial/low/failed/disabled paths retain cover.
   const near=[...this.layers.values()].find(l=>l.volumeGrass),proxy=far[0]?.[0];
   const paired=!!(near?.ready&&proxy?.ready&&near.state!=='failed'&&proxy.state!=='failed'&&near.prepared?.root.visible&&proxy.prepared?.root.visible);
   setPreparedGrassPair(near?.prepared,paired,raw.eye);
   for(const[layer,prepared]of far)setPreparedGrassPair(prepared,paired,raw.eye);
   this.syncFallbacks();return this;
  }
  grassVisible(layer){if(layer.fullViewGrass){const view=layer.fullViewOptions?.getViewState?.()??{};if(view.lowPower===true||view.quality==='low'||view.seasonEnabled===false)return false;}return super.grassVisible(layer);}
  syncFallbacks(){super.syncFallbacks();for(const layer of this.layers.values())if(layer.fullViewGrass&&layer.ready&&!layer.progressReadyReported){layer.progressReadyReported=true;layer.reportProgress?.('ready');}}
  render(raw=this.raw){
   this.fullViewGrassFirstDrawTrial=false;if(!this.disposed&&!raw.gl.isContextLost?.()){this.update(raw);this.fullViewGrassFirstDrawTrial=[...this.layers.values()].some(l=>l.fullViewGrass&&!l.ready&&l.state!=='failed'&&l.prepared?.root.visible&&l.prepared.records.some(r=>r.visible));}
   try{return super.render(raw);}finally{this.fullViewGrassFirstDrawTrial=false;}
  }
  failLayer(layer,error){
   if(this.fullViewGrassFirstDrawTrial&&!this.raw.gl.isContextLost?.()){
    if(!layer.fullViewGrass&&layer.state!=='failed')return;
    // A failed first optional far draw cannot disable r24 near grass, trees,
    // shrubs, water or navigation. A real context loss still uses base policy.
    const names=['volumeGrassFirstDrawTrial','shrubFirstDrawTrial','bermudaFirstDrawTrial','mapleRenderTrial'],saved=names.map(k=>this[k]);
    try{for(const k of names)this[k]=false;return super.failLayer(layer,error);}finally{names.forEach((k,i)=>this[k]=saved[i]);}
   }
   return super.failLayer(layer,error);
  }
 };
}
