/** Small optional patch on the existing shared landscape pass. */
import {BermudaNearGroundcoverOverlay} from './bermuda-near-overlay.js?v=20261015-g38-r21-neargrass';
import {shrubObstaclesFromContract,replaceShrubObstacles,removeShrubObstacles} from './shrub-collisions.js?v=20261015-g39-r22-localshrubs';
const ID='shrubs',FALLBACK='photo-estimated-low-shrubs';
export class LocalShrubOverlay extends BermudaNearGroundcoverOverlay {
 async loadShrubLayer({url,collisionURL,expectedGeometrySHA,nav}={}){
  if(this.shrubNavigation||this.layers.has(ID))throw Error('Local shrubs are already registered.');
  if(!nav||!Array.isArray(nav.obstacles))throw Error('Local shrubs need the existing navigation.');
  const response=await fetch(collisionURL);if(!response.ok)throw Error('Local shrub navigation request failed ('+response.status+').');
  const contract=await response.json(),obstacles=shrubObstaclesFromContract(contract,expectedGeometrySHA);
  this.shrubNavigation={nav,obstacles,selection:''};
  try{
   const layer=await this.loadLayer({id:ID,url,fallbackLayers:[FALLBACK]});
   const records=layer.prepared?.records||[],ids=new Set(records.map(r=>r.data.featureId));
   if(records.length!==30||ids.size!==30||obstacles.some(o=>!ids.has(o.featureId))||records.filter(r=>r.data.replacesCoreLayer===FALLBACK).length!==6)throw Error('Local shrub geometry/contract identities mismatch.');
   return layer;
  }catch(error){if(this.layers.has(ID))this.removeLayer(ID);else this.clearShrubNavigation();throw error;}
 }
 syncFallbacks(){
  super.syncFallbacks();const state=this.shrubNavigation;if(!state)return;
  const layer=this.layers.get(ID),enabled=this.enabled&&!this.disposed&&layer?.enabled&&layer.ready&&layer.state!=='failed';
  const visible=new Set(enabled?(layer.prepared?.records||[]).filter(r=>r.sourceVisible&&r.data.defaultVisible!==false&&!this.raw.hidden?.has(r.data.category||'other')&&!this.raw.hiddenLayers?.has(r.data.layer)&&!(r.data.sourceLayer&&this.raw.hiddenLayers?.has(r.data.sourceLayer))).map(r=>r.data.featureId):[]);
  const selected=state.obstacles.filter(o=>visible.has(o.featureId)),key=selected.map(o=>o.id).join('|');
  if(key!==state.selection){replaceShrubObstacles(state.nav,selected);state.selection=key;}
 }
 render(raw=this.raw){
  this.shrubFirstDrawTrial=false;
  if(!this.disposed&&!raw.gl.isContextLost?.()){
   this.update(raw);const layer=this.layers.get(ID);this.shrubFirstDrawTrial=!!(layer&&!layer.ready&&layer.state!=='failed'&&layer.prepared?.root.visible&&layer.prepared.records.some(r=>r.visible));
  }
  try{return super.render(raw);}finally{this.shrubFirstDrawTrial=false;}
 }
 failLayer(layer,error){if(this.shrubFirstDrawTrial&&layer.id!==ID&&layer.state!=='failed')return;super.failLayer(layer,error);}
 clearShrubNavigation(){if(this.shrubNavigation){removeShrubObstacles(this.shrubNavigation.nav);this.shrubNavigation=null;}}
 removeLayer(id){const result=super.removeLayer(id);if(id===ID)this.clearShrubNavigation();return result;}
 dispose(){this.clearShrubNavigation();super.dispose();}
}
