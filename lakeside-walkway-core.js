// Optional exact-feature transactions. This module never guesses a shoreline,
// widens an obstacle hole, or changes unrelated renderer/vegetation layers.
export const meshFeatureId=mesh=>mesh.featureId??mesh.extras?.featureId;
export function uniqueIDs(ids,label,{empty=false}={}){
 if(!Array.isArray(ids)||(!empty&&!ids.length)||ids.some(id=>typeof id!=='string'||!id)||new Set(ids).size!==ids.length)throw Error(`${label}: invalid exact feature IDs`);
 return ids;
}
export function validatePrimitiveCounts(meshes,ids,counts,label){
 uniqueIDs(ids,label,{empty:true});
 for(const id of ids)if(!Number.isInteger(counts?.[id])||counts[id]<1||meshes.filter(mesh=>meshFeatureId(mesh)===id).length!==counts[id])throw Error(`${label}: primitive count mismatch for ${id}`);
}
export async function readVerifiedAsset(url,asset,fetchImpl=fetch){
 if(typeof url!=='string'||!url||!Number.isInteger(asset?.bytes)||asset.bytes<=0||!/^[a-f0-9]{64}$/.test(asset?.sha256||''))throw Error('Verified asset identity is missing');
 const response=await fetchImpl(url);if(!response.ok)throw Error(`Lakeside asset unavailable (${response.status})`);
 const buffer=await response.arrayBuffer();if(buffer.byteLength!==asset.bytes)throw Error('Lakeside asset byte count mismatch');
 const digest=await globalThis.crypto.subtle.digest('SHA-256',buffer),sha256=Array.from(new Uint8Array(digest),v=>v.toString(16).padStart(2,'0')).join('');
 if(sha256!==asset.sha256)throw Error('Lakeside asset checksum mismatch');
 return buffer;
}
export function appendExactGeometry(renderer,buffer,{addedFeatureIds,expectedAddedPrimitiveCounts,hideCoreFeatureIds,expectedCorePrimitiveCounts,walkSurfaceFeatureIds=[]}){
 const addedIDs=uniqueIDs(addedFeatureIds,'New geometry'),oldIDs=uniqueIDs(hideCoreFeatureIds,'Replaced geometry',{empty:true}),walkIDs=uniqueIDs(walkSurfaceFeatureIds,'Walking surfaces',{empty:true});
 if(addedIDs.some(id=>oldIDs.includes(id))||walkIDs.some(id=>!addedIDs.includes(id)))throw Error('Lakeside geometry feature sets overlap or are incomplete');
 validatePrimitiveCounts(renderer.meshes,oldIDs,expectedCorePrimitiveCounts,'Replaced geometry');
 if(renderer.meshes.some(mesh=>addedIDs.includes(meshFeatureId(mesh))))throw Error('Lakeside geometry is already present');
 const before=renderer.meshes.slice(),camera=renderer.camera,walkCamera=renderer.walkCamera;
 const old=before.filter(mesh=>oldIDs.includes(meshFeatureId(mesh))),oldCounts=old.map(mesh=>mesh.count);
 const keys=['bounds','triangles','span','shadowAnchor','shadowCenter','shadowRange','lightVP','shadowDirty'];
 const saved=Object.fromEntries(keys.map(key=>[key,renderer[key]])),ids=renderer.ids.slice(),idIndex=new Map(renderer.idIndex),hiddenLayers=new Set(renderer.hiddenLayers),buildingBounds=new Map([...renderer.buildingBounds].map(([id,b])=>[id,{min:[...b.min],max:[...b.max]}]));
 let added=[],rolledBack=false;
 const rollback=()=>{
  if(rolledBack)return;rolledBack=true;
  for(const mesh of added)for(const key of ['positions','normals','index'])if(mesh[key])renderer.gl.deleteBuffer(mesh[key]);
  renderer.meshes.splice(0,renderer.meshes.length,...before);old.forEach((mesh,i)=>{mesh.count=oldCounts[i];});
  renderer.ids=ids;renderer.idIndex=idIndex;renderer.hiddenLayers=hiddenLayers;renderer.buildingBounds=buildingBounds;Object.assign(renderer,saved);renderer.camera=camera;renderer.walkCamera=walkCamera;
 };
 try{
  if(renderer.gl.getError)for(let i=0;i<8&&renderer.gl.getError()!==renderer.gl.NO_ERROR;i++);
  const stats=renderer.parse(buffer,{append:true});
  if(renderer.gl.getError&&renderer.gl.getError()!==renderer.gl.NO_ERROR)throw Error('Lakeside raw geometry GPU upload failed');
  added=renderer.meshes.slice(before.length);
  if(added.some(mesh=>!addedIDs.includes(meshFeatureId(mesh))))throw Error('Unexpected lakeside feature in raw geometry');
  validatePrimitiveCounts(added,addedIDs,expectedAddedPrimitiveCounts,'New geometry');
  old.forEach(mesh=>{mesh.count=0;});renderer.camera=camera;renderer.walkCamera=walkCamera;renderer.setupLight();renderer.shadowDirty=true;
  return {stats,added,old,physicalMeshes:added.filter(mesh=>walkIDs.includes(meshFeatureId(mesh))),rollback};
 }catch(error){added=renderer.meshes.slice(before.length);rollback();throw error;}
 finally{renderer.camera=camera;renderer.walkCamera=walkCamera;}
}

// Hide only named records from an earlier combined ground patch. A ground
// patch arriving after this transaction is covered on the next sync as well.
export function createExactPBRExclusions(overlay,featureIds){
 const ids=new Set(uniqueIDs(featureIds,'Old PBR exclusions',{empty:true})),excluded=new Set();let active=true;
 if(!ids.size)return {sync(){},restore(){},get count(){return 0;}};
 // Do not change sourceVisible: the existing combined ground patch uses that
 // flag to decide whether its whole raw grass/asphalt fallback stays hidden.
 // Changing it would resurrect unrelated coplanar surfaces across campus.
 const apply=()=>{
  if(!active||!overlay)return;
  for(const layer of overlay.layers.values()){
   let changed=false;
   for(const record of layer.prepared?.records||[])if(ids.has(record.data.featureId)){excluded.add(record);record.visible=false;changed=true;}
   if(!changed)continue;
   for(const batch of layer.prepared.batches||[]){
    if(!batch.object.isInstancedMesh){batch.object.visible=batch.members[0].visible;continue;}
    const indices=[];for(let i=0;i<batch.members.length;i++)if(batch.members[i].visible)indices.push(i);
    const selection=indices.join(',');if(selection!==batch.selection){indices.forEach((index,slot)=>batch.object.setMatrixAt(slot,batch.members[index].matrix));batch.object.count=indices.length;batch.object.instanceMatrix.needsUpdate=true;batch.selection=selection;}batch.object.visible=indices.length>0;
   }
  }
 };
 const baseUpdate=overlay?.update,update=function(...args){const result=baseUpdate?.apply(this,args);apply();return result;};
 if(overlay)overlay.update=update;
 return {
  sync:apply,
  restore(){active=false;if(overlay?.update===update)overlay.update=baseUpdate;overlay?.update?.();excluded.clear();},
  get count(){return excluded.size;}
 };
}

// The existing overlay verifies a main-colour pass and its first GPU upload.
// Track each feature's exact batches separately: a distant/culled replacement,
// unrelated layer or shadow pass cannot hide that feature's raw fallback.
export function createExactPBRHandoff(renderer,overlay,layer,mappings,{onChange=()=>{}}={}){
 if(!Array.isArray(mappings)||!mappings.length||!layer?.prepared)throw Error('Lakeside PBR replacement mapping is missing');
 const allPBR=new Set(),allRaw=new Set(),groups=[];
 for(const mapping of mappings){
  const pbrIDs=uniqueIDs(mapping.pbrFeatureIds,'PBR features'),rawIDs=uniqueIDs(mapping.rawFeatureIds,'PBR raw fallbacks');
  if(pbrIDs.some(id=>allPBR.has(id))||rawIDs.some(id=>allRaw.has(id)))throw Error('Duplicate PBR replacement mapping');
  pbrIDs.forEach(id=>allPBR.add(id));rawIDs.forEach(id=>allRaw.add(id));
  const records=layer.prepared.records.filter(record=>pbrIDs.includes(record.data.featureId));
  if(pbrIDs.some(id=>!records.some(record=>record.data.featureId===id))||records.some(record=>record.nearOnly))throw Error('PBR replacement is absent or distance-limited');
  const raw=renderer.meshes.filter(mesh=>rawIDs.includes(meshFeatureId(mesh)));
  if(rawIDs.some(id=>!raw.some(mesh=>meshFeatureId(mesh)===id)))throw Error('PBR raw fallback is missing');
  groups.push({raw,records,required:new Set(layer.prepared.batches.filter(batch=>batch.members.some(record=>records.includes(record))).map(batch=>batch.object)),drawn:new Set(),hidden:false});
 }
 if(layer.prepared.records.some(record=>!allPBR.has(record.data.featureId)))throw Error('Unmapped geometry in lakeside PBR layer');
 const hooks=[];
 for(const{object}of layer.prepared.batches){const previous=object.onAfterRender;const hook=function(...args){previous?.apply(this,args);for(const group of groups)if(group.required.has(object))group.drawn.add(object);};object.onAfterRender=hook;hooks.push({object,previous,hook});}
 const suppressed=new Set(),baseDraw=renderer.drawMesh;
 const drawMesh=function(mesh,program){if(program===this.main&&suppressed.has(mesh))return;return baseDraw.call(this,mesh,program);};renderer.drawMesh=drawMesh;
 let disposed=false;
 const restore=()=>{let changed=false;for(const group of groups)if(group.hidden){group.raw.forEach(mesh=>suppressed.delete(mesh));group.hidden=false;changed=true;}if(changed){renderer.shadowDirty=true;onChange();}return changed;};
 return {
  beginFrame(){if(!overlay.enabled||!layer.enabled||layer.state==='failed'||renderer.gl.isContextLost?.())restore();for(const group of groups)group.drawn.clear();},
  finalizeFrame(){if(disposed)return false;
   if(!overlay.enabled||!layer.enabled||layer.state==='failed'||!layer.ready||renderer.gl.isContextLost?.())return restore();
   let changed=false;
   for(const group of groups){
    const visible=group.records.every(record=>record.visible&&record.sourceVisible);
    if(group.hidden&&!visible){group.raw.forEach(mesh=>suppressed.delete(mesh));group.hidden=false;changed=true;}
    if(!group.hidden&&visible&&group.drawn.size===group.required.size){group.raw.forEach(mesh=>suppressed.add(mesh));group.hidden=true;changed=true;}
   }
   if(changed){renderer.shadowDirty=true;onChange();}return changed;
  },
  dispose(){if(disposed)return;disposed=true;restore();if(renderer.drawMesh===drawMesh)renderer.drawMesh=baseDraw;for(const{object,previous,hook}of hooks)if(object.onAfterRender===hook)object.onAfterRender=previous;},
  get hiddenFeatureCount(){return groups.filter(group=>group.hidden).reduce((n,group)=>n+group.raw.length,0);}
 };
}

// Compare actual triangles, not only bounding boxes or feature names. PBR is
// allowed a different index/vertex ordering, but no transform or vertical lift.
function triangleKeys(positions,index){
 const result=[],count=index?index.length:positions.length/3;
 for(let i=0;i<count;i+=3){const vertices=[];for(let j=0;j<3;j++){const k=(index?index[i+j]:i+j)*3;vertices.push([positions[k],positions[k+1],positions[k+2]].map(v=>{if(!Number.isFinite(v))throw Error('Nonfinite walkway vertex');return Math.round(v*1e5);}).join(','));}result.push(vertices.sort().join('|'));}
 return result.sort();
}
export function assertPBRGeometryMatches(renderer,layer,mappings){
 for(const mapping of mappings){
  const raw=renderer.meshes.filter(mesh=>mapping.rawFeatureIds.includes(meshFeatureId(mesh))),pbr=layer.prepared.records.filter(record=>mapping.pbrFeatureIds.includes(record.data.featureId));
  const rawTriangles=raw.flatMap(mesh=>triangleKeys(mesh.fitPositions,mesh.indexData)).sort(),pbrTriangles=[];
  for(const record of pbr){const matrix=record.matrix?.elements;if(!matrix||matrix.length!==16||matrix.some((v,i)=>Math.abs(v-([0,5,10,15].includes(i)?1:0))>1e-10))throw Error('Lakeside PBR must use baked identity world coordinates');const geometry=record.geometry,attribute=geometry?.attributes?.position;if(!attribute||attribute.itemSize!==3||attribute.isInterleavedBufferAttribute)throw Error('Lakeside PBR position layout is unsupported');pbrTriangles.push(...triangleKeys(attribute.array,geometry.index?.array));}
  pbrTriangles.sort();if(rawTriangles.length!==pbrTriangles.length||rawTriangles.some((key,i)=>key!==pbrTriangles[i]))throw Error('Lakeside PBR and physical raw triangles do not coincide');
 }
 return true;
}

// A new optional participant gets one retry without it if the shared PBR pass
// fails. Existing tree/grass first-draw guards must not absorb a walkway error
// and disable accepted scenery. Genuine context loss remains global.
export function isolateLakesideDrawFailure(overlay,layer){
 const baseRender=overlay.render,baseFail=overlay.failLayer;let trial=false;
 const render=function(...args){trial=!!(this.enabled&&layer.enabled&&layer.state!=='failed'&&layer.prepared);try{return baseRender.apply(this,args);}finally{trial=false;}};
 const fail=function(target,error){
  if(trial&&!this.raw.gl.isContextLost?.()){
   if(target!==layer)return;
   const flags=['fullViewGrassFirstDrawTrial','volumeGrassFirstDrawTrial','shrubFirstDrawTrial','bermudaFirstDrawTrial','mapleRenderTrial'],saved=flags.map(key=>this[key]);
   try{for(const key of flags)this[key]=false;return baseFail.call(this,target,error);}finally{flags.forEach((key,i)=>{this[key]=saved[i];});}
  }
  return baseFail.call(this,target,error);
 };
 overlay.render=render;overlay.failLayer=fail;
 return {dispose(){if(overlay.render===render)overlay.render=baseRender;if(overlay.failLayer===fail)overlay.failLayer=baseFail;}};
}
