const attempts=new WeakMap(),pendingDraws=new WeakMap();
const featureId=mesh=>mesh.featureId??mesh.extras?.featureId;

// The small navigation contract is mandatory and is installed separately.
// This optional visual transaction never disables the no-entry rule on error.
export function loadLotusFenceOnce(renderer,url,{contract,expectedGeometrySHA,requiredDrawFeatureIds,fetchImpl=fetch}={}){
 if(attempts.has(renderer))return attempts.get(renderer);
 const attempt=(async()=>{
  if(typeof url!=='string'||!url||!contract||contract.sourceGLBSHA256!==expectedGeometrySHA||!/^[a-f0-9]{64}$/.test(expectedGeometrySHA||''))throw Error('Lotus fence geometry mapping is unavailable');
  const hiddenIDs=contract.hideCoreFeatureIds,addedIDs=contract.addedFeatureIds,counts=contract.expectedCorePrimitiveCounts;
  const optionalIDs=contract.optionalRemoveIfPresent||[],addedCounts=contract.expectedAddedPrimitiveCounts||contract.newMeshPrimitiveCounts;
  if(!Array.isArray(optionalIDs)||new Set(optionalIDs).size!==optionalIDs.length||optionalIDs.some(id=>hiddenIDs?.includes(id)||addedIDs?.includes(id)))throw Error('Optional legacy fence IDs are invalid');
  const drawIDs=requiredDrawFeatureIds||addedIDs;
  if(!Array.isArray(drawIDs)||!drawIDs.length||new Set(drawIDs).size!==drawIDs.length||drawIDs.some(id=>!addedIDs?.includes(id)))throw Error('Equivalent replacement draw IDs are unavailable');
  if(!Array.isArray(hiddenIDs)||new Set(hiddenIDs).size!==hiddenIDs.length||!Array.isArray(addedIDs)||!addedIDs.length||new Set(addedIDs).size!==addedIDs.length||hiddenIDs.some(id=>addedIDs.includes(id)||!Number.isInteger(counts?.[id])||counts[id]<1))throw Error('Lotus fence exact replacement IDs are unavailable');
  for(const id of contract.retainCoreFeatureIds||[]){
   if(hiddenIDs.includes(id)||renderer.meshes.filter(mesh=>featureId(mesh)===id).length!==contract.retainedCorePrimitiveCounts?.[id])throw Error('Retained internal lotus rail does not match the model contract');
  }
  const original=renderer.meshes.filter(mesh=>hiddenIDs.includes(featureId(mesh))||optionalIDs.includes(featureId(mesh)));
  if(hiddenIDs.some(id=>original.filter(mesh=>featureId(mesh)===id).length!==counts[id]))throw Error('Original lotus fence primitive count does not match the model contract');
  if(renderer.meshes.some(mesh=>addedIDs.includes(featureId(mesh))))throw Error('Lotus enclosure geometry is already present');
  const response=await fetchImpl(url);if(!response.ok)throw Error(`Lotus fence asset unavailable (${response.status})`);
  const buffer=await response.arrayBuffer();if(buffer.byteLength!==contract.sourceGLBBytes)throw Error('Lotus fence byte count does not match the contract');
  const digest=await globalThis.crypto.subtle.digest('SHA-256',buffer),actualSHA=Array.from(new Uint8Array(digest),v=>v.toString(16).padStart(2,'0')).join('');
  if(actualSHA!==expectedGeometrySHA)throw Error('Lotus fence geometry checksum does not match its contract');
  if(original.some(mesh=>!renderer.meshes.includes(mesh)))throw Error('Original lotus fence was replaced during loading');
  const before=renderer.meshes.slice(),oldCounts=original.map(mesh=>mesh.count),camera=renderer.camera,walkCamera=renderer.walkCamera;
  const keys=['bounds','triangles','span','shadowAnchor','shadowCenter','shadowRange','lightVP','shadowDirty'];
  const state=Object.fromEntries(keys.map(key=>[key,renderer[key]])),ids=renderer.ids.slice(),idIndex=new Map(renderer.idIndex),hiddenLayers=new Set(renderer.hiddenLayers);
  const buildingBounds=new Map([...renderer.buildingBounds].map(([id,b])=>[id,{min:[...b.min],max:[...b.max]}]));
  try{
   const stats=renderer.parse(buffer,{append:true}),added=renderer.meshes.slice(before.length);
   if(!added.length||added.some(mesh=>!addedIDs.includes(featureId(mesh)))||addedIDs.some(id=>added.filter(mesh=>featureId(mesh)===id).length!==addedCounts?.[id]))throw Error('Lotus fence overlay features do not match the contract');
   // Keep the old north-pool protection until both equivalent north-pool
   // post and chain primitives complete the main colour pass.
   renderer.camera=camera;renderer.walkCamera=walkCamera;renderer.setupLight();renderer.shadowDirty=true;
   const pending={original,required:new Set(added.filter(mesh=>drawIDs.includes(featureId(mesh)))),drawn:new Set(),baseDrawMesh:renderer.drawMesh};
   pending.drawMesh=function(mesh,program){
    const result=pending.baseDrawMesh.call(this,mesh,program);
    if(program===this.main&&pending.required.has(mesh)&&mesh.count>0&&!this.gl.isContextLost?.())pending.drawn.add(mesh);
    return result;
   };
   renderer.drawMesh=pending.drawMesh;pendingDraws.set(renderer,pending);
   return {...stats,addedFencePrimitives:added.length,hiddenFencePrimitives:original.length,geometrySHA256:actualSHA};
  }catch(error){
   for(const mesh of renderer.meshes.slice(before.length))for(const key of ['positions','normals','index'])if(mesh[key])renderer.gl.deleteBuffer(mesh[key]);
   renderer.meshes.splice(0,renderer.meshes.length,...before);original.forEach((mesh,i)=>{mesh.count=oldCounts[i];});
   renderer.ids=ids;renderer.idIndex=idIndex;renderer.hiddenLayers=hiddenLayers;renderer.buildingBounds=buildingBounds;Object.assign(renderer,state);throw error;
  }finally{renderer.camera=camera;renderer.walkCamera=walkCamera;}
 })();
 attempts.set(renderer,attempt);return attempt;
}

// Called after the raw renderer completes a frame. Commit only once every
// required replacement primitive has completed a colour draw; offscreen, paving,
// unrelated parcels and shadow-only passes cannot remove the existing protection.
export function finalizeLotusFenceDraw(renderer){
 const pending=pendingDraws.get(renderer);if(!pending||pending.drawn.size!==pending.required.size||renderer.gl.isContextLost?.())return false;
 pending.original.forEach(mesh=>{mesh.count=0;});if(renderer.drawMesh===pending.drawMesh)renderer.drawMesh=pending.baseDrawMesh;pendingDraws.delete(renderer);renderer.shadowDirty=true;return true;
}
