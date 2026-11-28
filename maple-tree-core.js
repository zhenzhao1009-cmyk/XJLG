/** Authored Maple visual substitutes at all 518 existing centers. No renderer or loop. */
export const MAPLE_INDICES=Object.freeze(Array.from({length:518},(_,index)=>index));
export const MAPLE_POLICY=Object.freeze({sourceTreeCount:518,maxTrees:518,maxLOD0:71,nearM:55,nearExitM:70,visibleNearM:45,visibleFarM:85,minTransitionMs:1500,hardFarM:100,teleportResetM:25,sourceHeightM:10.289794921875,maxDrawCalls:4,maxTriangles:807494,sourceTriangles:Object.freeze([4750,1052]),maxTextures:6});
const finiteXYZ=a=>Array.isArray(a)&&a.length===3&&a.every(Number.isFinite);
export function validateMapleSelection({landscapeMeshes,nav,indices=MAPLE_INDICES}={}) {
 const trees=landscapeMeshes?.trees;
 if(!Array.isArray(trees)||trees.length!==518)throw Error('Maple requires all 518 existing enhanced tree records.');
 if(!nav?.landscapeTreeBaseOffsets)throw Error('Maple requires current navigation baseline tree offsets.');
 if(!Array.isArray(indices)||!indices.length||indices.length>518||new Set(indices).size!==indices.length||indices.some(i=>!Number.isInteger(i)||!MAPLE_INDICES.includes(i)))throw Error('Maple selection must be a unique subset of the 518 existing stable indices.');
 return indices.map(index=>{
  const tree=trees[index],offset=nav.landscapeTreeBaseOffsets[index];
  if(tree?.index!==index||!Array.isArray(tree.position)||tree.position.length!==2||!tree.position.every(Number.isFinite)||!Number.isFinite(tree.height)||tree.height<=0||tree.height>12||!Number.isFinite(tree.baseY)||!Number.isFinite(offset)||Math.abs(tree.baseY-offset)>1e-8)throw Error('Maple source tree height/center/baseline mismatch at index '+index);
  // Do not add the old native .2m baseline again. This replaces enhanced trees,
  // whose existing footing is tree.baseY, already derived from the current map.
  return Object.freeze({index,position:Object.freeze([tree.position[0],tree.baseY,tree.position[1]]),height:tree.height,scale:tree.height/MAPLE_POLICY.sourceHeightM,yaw:tree.lobes?.[0]?.yaw||0});
 });
}
export function chooseMapleLOD(records,eye,active,previous=new Map(),{walking=true,nowMs=0,isVisible=()=>false}={}) {
 if(!active||!finiteXYZ(eye))return [];
 // Fixed tree identities: no nearest-N selection or camera-driven reseeding.
 return records.map(tree=>{
  const distance=Math.hypot(tree.position[0]-eye[0],tree.position[1]+tree.height*.5-eye[1],tree.position[2]-eye[2]);
  const visible=isVisible(tree),prior=previous.get(tree.index);let lod=walking?(prior?.lod??(distance<=62.5?0:2)):2;
  if(!walking||distance>MAPLE_POLICY.hardFarM)lod=2;
  else if(prior&&nowMs-prior.changedAt>=MAPLE_POLICY.minTransitionMs){
   if(lod===0&&distance>=(visible?MAPLE_POLICY.visibleFarM:MAPLE_POLICY.nearExitM))lod=2;
   else if(lod===2&&distance<=(visible?MAPLE_POLICY.visibleNearM:MAPLE_POLICY.nearM))lod=0;
  }
  const changedAt=prior?.lod===lod?prior.changedAt:nowMs;previous.set(tree.index,{lod,changedAt});
  return {tree,distance,lod,visible};
 });
}
export function createMaplePrepared({THREE,gltf,landscapeMeshes,nav,indices=MAPLE_INDICES,maxAttributes=8}={}) {
 const selected=validateMapleSelection({landscapeMeshes,nav,indices});
 if(maxAttributes<7)throw Error('Maple instancing needs seven active vertex attributes.');
 const scene=gltf?.scene;if(!scene?.traverse)throw Error('Maple GLB scene is unavailable.');
 scene.updateMatrixWorld(true);
 const prototypes=new Map([[0,[]],[2,[]]]),geometrySet=new Set(),materialSet=new Set(),textureSet=new Set();
 const roots=[0,2].map(lod=>{
  const group=scene.getObjectByName('Maple_LOD'+lod);if(!group)throw Error('Missing authored Maple_LOD'+lod+' group.');
  const bounds=new THREE.Box3().setFromObject(group),height=bounds.max.y-bounds.min.y;
  if(Math.abs(bounds.min.y)>.0001||Math.abs(height-MAPLE_POLICY.sourceHeightM)>.005)throw Error('Maple shared foot/height contract changed. Do not recenter LOD crowns.');
  let triangles=0;
  group.traverse(object=>{
   if(!object.isMesh)return;
   if(object.isSkinnedMesh||Array.isArray(object.material)||Object.keys(object.geometry.morphAttributes||{}).length)throw Error('Unsupported Maple primitive.');
   const geometry=object.geometry,material=object.material,position=geometry.attributes.position;
   if(!position||!geometry.attributes.normal||!geometry.attributes.uv||!material?.map||!material?.normalMap||!material?.roughnessMap||!material?.metalnessMap||!material?.aoMap)throw Error('Authored Maple geometry or PBR maps are missing.');
   if([...['map','normalMap','roughnessMap','metalnessMap','aoMap']].some(slot=>material[slot].channel!==0))throw Error('Maple active UV channel contract changed.');
   if(material.transparent||material.name.includes('Cluster')&&Math.abs(material.alphaTest-.4)>1e-7)throw Error('Expected approved opaque bark / MASK .4 foliage.');
   for(const attribute of Object.values(geometry.attributes))for(const value of attribute.array)if(!Number.isFinite(value))throw Error('Non-finite Maple geometry.');
   if(geometry.index)for(const index of geometry.index.array)if(index>=position.count)throw Error('Maple primitive index exceeds vertex range.');
   const count=geometry.index?.count||position.count;if(count%3)throw Error('Non-triangular Maple primitive.');triangles+=count/3;
   geometry.computeBoundingBox();geometry.computeBoundingSphere();geometrySet.add(geometry);materialSet.add(material);
   for(const value of Object.values(material))if(value?.isTexture)textureSet.add(value);
   prototypes.get(lod).push({geometry,material,sourceMatrix:object.matrixWorld.clone(),triangles:count/3});
  });
  if(prototypes.get(lod).length!==2||triangles!==MAPLE_POLICY.sourceTriangles[lod===0?0:1])throw Error('Maple authored LOD primitive/triangle count changed.');
  return group;
 });
 if(materialSet.size!==2||textureSet.size!==6)throw Error('Maple LODs must share exactly two materials and six textures.');
 for(const texture of textureSet)if(texture.image?.width!==1024||texture.image?.height!==1024)throw Error('Maple mirror 1K texture contract changed.');
 const root=new THREE.Group();root.name='Complete existing-center Maple replacement';root.visible=false;
 const sourceBounds=new THREE.Box3();for(const group of roots)sourceBounds.union(new THREE.Box3().setFromObject(group));
 const batches=[],records=selected.map(tree=>({tree,geometry:prototypes.get(0)[0].geometry,sourceVisible:true,visible:false,data:{category:'landscaping',layer:'maple-trees',sourceLayer:'enhanced-landscaping',treeIndex:tree.index}}));
 const placement=new THREE.Matrix4(),matrix=new THREE.Matrix4(),rotation=new THREE.Quaternion(),axis=new THREE.Vector3(0,1,0),scale=new THREE.Vector3(),position=new THREE.Vector3();
 for(const lod of [0,2])for(const prototype of prototypes.get(lod)) {
  const object=new THREE.InstancedMesh(prototype.geometry,prototype.material,selected.length);object.name='Maple LOD'+lod+' '+prototype.material.name;object.count=0;object.visible=false;object.frustumCulled=false;object.instanceMatrix.setUsage(THREE.DynamicDrawUsage);root.add(object);
  // Four compact batches, not per-tree draw calls. CPU distance/category gates
  // precede the exact source transform; no second ground/axis correction.
  batches.push({object,lod,prototype,members:records,selection:''});
 }
 // Conservative actual world AABB of the union of both authored LOD bounds.
 // Each box includes the common source transform, original yaw, uniform height
 // scale and absolute baseline offset. Never cull by center or fixed radius.
 const byIndex=new Map();for(const record of records){const tree=record.tree;position.fromArray(tree.position);rotation.setFromAxisAngle(axis,tree.yaw);scale.setScalar(tree.scale);placement.compose(position,rotation,scale);record.worldBounds=sourceBounds.clone().applyMatrix4(placement);record.instanceMatrices=batches.map(batch=>new THREE.Matrix4().multiplyMatrices(placement,batch.prototype.sourceMatrix));byIndex.set(tree.index,record);}
 const selectedIndices=Object.freeze(selected.map(tree=>tree.index).sort((a,b)=>a-b)),selectionKey=selectedIndices.join(',');
 const previous=new Map();let activeIndices=[],stats={sourceTrees:518,selectedTreeCount:selected.length,sourceMeshes:4,renderObjects:4,instancedBatches:4,textures:6,materials:2,geometryTriangles:5802,drawCalls:0,triangles:0,lod0:0,lod2:0};
 const frustum=new THREE.Frustum(),vp=new THREE.Matrix4();let wasWalking=null,lastEye=null,cache=null;
 function update(eye,active,{walking=true,viewProjection=null,nowMs=globalThis.performance?.now?.()||0}={}) {
  const hasVP=viewProjection?.length===16&&[...viewProjection].every(Number.isFinite);
  // Inherited shared-pass wrappers may call update several times in one frame.
  // Reuse the result for an identical camera, but allow cooldown expiry at 10Hz.
  if(cache&&cache.active===active&&cache.walking===walking&&cache.hasVP===hasVP&&nowMs-cache.time<100&&eye?.every((v,i)=>v===cache.eye[i])&&(!hasVP||viewProjection.every((v,i)=>v===cache.vp[i])))return stats;
  if(wasWalking!==walking||walking&&lastEye&&finiteXYZ(eye)&&Math.hypot(...eye.map((v,i)=>v-lastEye[i]))>MAPLE_POLICY.teleportResetM)previous.clear();
  wasWalking=walking;if(finiteXYZ(eye))lastEye=[...eye];
  if(hasVP)frustum.setFromProjectionMatrix(vp.fromArray(viewProjection));
  const isVisible=tree=>!hasVP||frustum.intersectsBox(byIndex.get(tree.index).worldBounds);
  const allChosen=chooseMapleLOD(selected,eye,active,previous,{walking,nowMs,isVisible});
  const chosen=allChosen.filter(x=>x.visible),allNear=allChosen.filter(x=>x.lod===0).length;
  if(allNear>MAPLE_POLICY.maxLOD0)throw Error('Maple certified 100m near-density bound exceeded.');
  activeIndices=chosen.map(x=>x.tree.index);const ids=new Set(activeIndices);for(const r of records)r.visible=ids.has(r.tree.index);
  for(let batchIndex=0;batchIndex<batches.length;batchIndex++){const batch=batches[batchIndex],items=chosen.filter(x=>x.lod===batch.lod),key=items.map(x=>x.tree.index).join(',');if(key!==batch.selection){items.forEach(({tree},slot)=>batch.object.setMatrixAt(slot,byIndex.get(tree.index).instanceMatrices[batchIndex]));batch.object.count=items.length;batch.object.instanceMatrix.needsUpdate=true;batch.selection=key;}batch.object.visible=items.length>0;}
  const lod0=chosen.filter(x=>x.lod===0).length,lod2=chosen.length-lod0,triangles=lod0*4750+lod2*1052,drawCalls=(lod0?2:0)+(lod2?2:0);
  if(lod0>MAPLE_POLICY.maxLOD0||chosen.length>518||triangles>MAPLE_POLICY.maxTriangles||drawCalls>4)throw Error('Maple hard render budget exceeded.');
  root.visible=chosen.length>0;stats={...stats,lod0,lod2,triangles,drawCalls,visibleTreeCount:chosen.length,culledTreeCount:active?selected.length-chosen.length:0,nearStateCount:allNear,activeIndices:[...activeIndices]};cache={active,walking,hasVP,time:nowMs,eye:eye?[...eye]:[],vp:hasVP?[...viewProjection]:[]};return stats;
 }
 return {root,records,batches,geometrySet,materialSet,textureSet,selected,selectedIndices,selectionKey,policy:MAPLE_POLICY,get activeIndices(){return activeIndices;},get stats(){return stats;},update};
}
