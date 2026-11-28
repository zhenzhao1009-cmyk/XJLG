import {appendExactGeometry,meshFeatureId} from './lakeside-walkway-core.js?v=20261015-r32-lakeside-walkway';

// Only this bridge's mesh objects may be removed after an asynchronous GPU
// failure. A full renderer snapshot would erase later-arriving campus layers.
export function appendBridgeGeometry(renderer,buffer,contract){
 const previousIDs=new Set(renderer.ids),previousLayers=new Set(renderer.hiddenLayers);
 const oldCounts=new Map(renderer.meshes.filter(mesh=>contract.hideCoreFeatureIds.includes(meshFeatureId(mesh))).map(mesh=>[mesh,mesh.count]));
 const tx=appendExactGeometry(renderer,buffer,contract),added=new Set(tx.added);
 let active=true;
 return {...tx,rollback(){
  if(!active)return;active=false;
  for(const mesh of tx.added){mesh.count=0;for(const key of ['positions','normals','index'])if(mesh[key])renderer.gl.deleteBuffer(mesh[key]);}
  renderer.meshes=renderer.meshes.filter(mesh=>!added.has(mesh));
  for(const[mesh,count]of oldCounts)if(renderer.meshes.includes(mesh))mesh.count=count;
  const touchedIDs=new Set(tx.added.map(mesh=>mesh.id).filter(Boolean));
  for(const id of touchedIDs){const remaining=renderer.meshes.filter(mesh=>mesh.id===id&&mesh.bounds);if(remaining.length){renderer.buildingBounds.set(id,{min:[0,1,2].map(i=>Math.min(...remaining.map(mesh=>mesh.bounds.min[i]))),max:[0,1,2].map(i=>Math.max(...remaining.map(mesh=>mesh.bounds.max[i])))});}else renderer.buildingBounds.delete(id);}
  renderer.ids=renderer.ids.filter(id=>previousIDs.has(id)||!touchedIDs.has(id)||renderer.meshes.some(mesh=>mesh.id===id));renderer.idIndex=new Map(renderer.ids.map((id,index)=>[id,index]).filter(([id])=>id));
  for(const mesh of tx.added)if(!previousLayers.has(mesh.layer)&&!renderer.meshes.some(other=>other.layer===mesh.layer))renderer.hiddenLayers.delete(mesh.layer);
  if(Number.isFinite(renderer.triangles))renderer.triangles-=tx.added.reduce((sum,mesh)=>sum+(mesh.indexData?.length??mesh.fitPositions.length/3)/3,0);
  renderer.setupLight();renderer.shadowDirty=true;
 }};
}

// Contain errors from only the new optional raw meshes. Never stop the shared
// frame loop or treat an unrelated campus draw as a bridge failure.
export function guardBridgeRawDraw(renderer,meshes,onFailure){
 const guarded=new Set(meshes),tested=new Set(),base=renderer.drawMesh;let active=true,failed=false;
 const draw=function(mesh,program){
  if(!active||!guarded.has(mesh))return base.call(this,mesh,program);
  if(failed)return;
  try{
   const trial=program===this.main&&!tested.has(mesh);
   if(trial&&this.gl.getError)for(let i=0;i<8&&this.gl.getError()!==(this.gl.NO_ERROR??0);i++);
   const result=base.call(this,mesh,program);
   if(trial){if(this.gl.getError&&this.gl.getError()!==(this.gl.NO_ERROR??0))throw Error('Wooden bridge raw GPU draw failed');tested.add(mesh);}
   return result;
  }catch(error){failed=true;for(const item of guarded)item.count=0;queueMicrotask(()=>onFailure(error));}
 };
 renderer.drawMesh=draw;
 return {dispose(){active=false;if(renderer.drawMesh===draw)renderer.drawMesh=base;}};
}

// The earlier shoreline already wraps failLayer. Calling that wrapper for a
// different optional layer would silently discard the failure. Mark this exact
// layer failed directly, then let its owner roll back only the bridge. The next
// clean frame can still diagnose any failure in an established scenery layer.
export function isolateBridgeDrawFailure(overlay,layer){
 const baseRender=overlay.render,baseFail=overlay.failLayer;let trial=false,active=true;
 const mark=error=>{layer.error=error;layer.ready=false;layer.state='failed';if(layer.prepared?.root)layer.prepared.root.visible=false;overlay.syncFallbacks?.();};
 const render=function(...args){
  trial=!!(active&&this.enabled&&layer.enabled&&layer.state!=='failed'&&layer.prepared);
  try{return baseRender.apply(this,args);}catch(error){if(trial&&!this.raw.gl.isContextLost?.()){mark(error);return false;}throw error;}finally{trial=false;}
 };
 const fail=function(target,error){
  if(trial&&!this.raw.gl.isContextLost?.()){if(target===layer)mark(error);return;}
  return baseFail.call(this,target,error);
 };
 overlay.render=render;overlay.failLayer=fail;
 return {dispose(){active=false;if(overlay.render===render)overlay.render=baseRender;if(overlay.failLayer===fail)overlay.failLayer=baseFail;}};
}
