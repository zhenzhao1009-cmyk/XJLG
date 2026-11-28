import {installGrassDistanceTransition} from './grass-distance-transition.js?v=20261015-r26-grassblend';
/** Independent source-scale volume-grass candidate. No imports, I/O, RAF or GL.
 * A variant is a named group of one or more original primitives. Full source
 * transforms survive; only its catalogue/display offset is removed. Geometry
 * buffers and map pixels are never rewritten. Band density is bounded BEFORE
 * selection, so a budget cannot silently collapse a requested 12m disk to 2m.
 */
export const VOLUME_GRASS_PROFILES=Object.freeze({
 desktop:Object.freeze({triangleBudget:220000,maxTriangleBudget:250000,instanceCap:768}),
 mobile:Object.freeze({triangleBudget:110000,maxTriangleBudget:250000,instanceCap:384})
});
const xyz=p=>(Array.isArray(p)||ArrayBuffer.isView(p))&&p.length===3&&[...p].every(Number.isFinite);
const smooth=t=>{t=Math.max(0,Math.min(1,t));return t*t*(3-2*t);};
const finitePositive=(v,label)=>{if(!Number.isFinite(v)||v<=0)throw Error('Invalid '+label);return v;};
export function volumeHash(x,z,n=0){let h=Math.imul(x^0x9e3779b9,374761393)^Math.imul(z^0x85ebca6b,668265263)^Math.imul(n+1,1442695041);h=Math.imul(h^(h>>>13),1274126177);return((h^(h>>>16))>>>0)/4294967296;}
function inside(p,ring){let yes=false;for(let i=0,j=ring.length-1;i<ring.length;j=i++){const a=ring[i],b=ring[j];if((a[1]>p[1])!==(b[1]>p[1])&&p[0]<(b[0]-a[0])*(p[1]-a[1])/(b[1]-a[1])+a[0])yes=!yes;}return yes;}
function segmentDistance2(p,a,b){const x=b[0]-a[0],y=b[1]-a[1],d=x*x+y*y,t=d?Math.max(0,Math.min(1,((p[0]-a[0])*x+(p[1]-a[1])*y)/d)):0;return(p[0]-a[0]-x*t)**2+(p[1]-a[1]-y*t)**2;}
export function safeVolumeGrassPoint(p,rings,fullRadiusM,boundaryClearanceM=.08){
 const clearance=fullRadiusM+boundaryClearanceM;
 if(!rings?.length||!inside(p,rings[0])||rings.slice(1).some(r=>inside(p,r)))return false;
 for(const ring of rings)for(let i=0;i<ring.length;i++)if(segmentDistance2(p,ring[i],ring[(i+1)%ring.length])<clearance*clearance)return false;
 return true;
}
export function validateVolumeGrassBoundary(contract){
 const cs=contract?.coordinateSystem,rings=contract?.sourceBoundarySiteXY?.coordinates;
 if(contract?.sourceHandle!=='50E'||contract.sourceBoundarySiteXY?.type!=='Polygon'||!rings?.length||contract.knownMappedPathsCleared!==true||cs?.gltfUp!=='Y'||cs.units!=='meters'||!Number.isFinite(cs.siteRotationDegrees))throw Error('Volume grass requires the checked source-50E metre/Y-up boundary.');
 for(const ring of rings)if(ring.length<4||ring.some(p=>p.length!==2||!p.every(Number.isFinite)))throw Error('Invalid source-50E boundary.');
 return rings;
}
function checkedVariants(variants){
 if(!Array.isArray(variants)||!variants.length)throw Error('Provide approved source variants.');
 const ids=new Set();return variants.map((v,index)=>{
  if(!v?.id||ids.has(v.id)||!Number.isInteger(v.triangles)||v.triangles<=0)throw Error('Invalid/duplicate volume-grass variant or triangle contract.');ids.add(v.id);
  if(!Array.isArray(v.nodeNames)||!v.nodeNames.length||v.nodeNames.some(n=>typeof n!=='string'||!n))throw Error('Each variant needs explicit nodeNames.');
  if(v.dimensionsM&&(!xyz(v.dimensionsM)||v.dimensionsM.some(d=>d<=0)))throw Error('Invalid authored dimensions.');
  return{...v,index,weight:finitePositive(v.weight??1,'variant weight')};
 });
}
/** A conservative square-grid upper bound, including ANY camera/foot phase.
 * One deterministically jittered sample is generated per cell. No later
 * nearest-N clipping is needed. Square count is intentionally conservative.
 */
export function maximumBandInstances(radiusM,cellM){return(Math.ceil(2*radiusM/cellM)+1)**2;}
export function planVolumeGrassBands(variants,options={}){
 const profile=VOLUME_GRASS_PROFILES[(options.mobile??true)?'mobile':'desktop'];
 const triangleBudget=Math.floor(options.triangleBudget??profile.triangleBudget),instanceCap=Math.floor(options.instanceCap??profile.instanceCap);
 const radiusM=finitePositive(options.radiusM??12,'requested radius'),nearRadiusM=finitePositive(options.nearRadiusM??4,'near radius');
 const templates=options.bandTemplates??[
  {id:'middle',radiusM,fadeStartM:radiusM*.8,budgetShare:.64,variantIds:options.middleVariantIds},
  {id:'near',radiusM:Math.min(nearRadiusM,radiusM),fadeStartM:Math.min(nearRadiusM,radiusM)*.7,budgetShare:.36,variantIds:options.nearVariantIds}
 ];
 return templates.map((b,index)=>{
  const allowed=variants.filter(v=>!b.variantIds||b.variantIds.includes(v.id));if(!allowed.length)throw Error('Band has no approved variants.');
  const maxCost=Math.max(...allowed.map(v=>v.triangles)),allowedCount=Math.min(Math.floor(triangleBudget*b.budgetShare/maxCost),Math.floor(instanceCap*b.budgetShare));
  const side=Math.floor(Math.sqrt(allowedCount));if(side<2)throw Error('Budget cannot support the requested full-scale volume-grass band.');
  // Slight epsilon makes the upper-bound ceil robust against rounding.
  const cellM=2*b.radiusM/(side-1-1e-7);
  return{...b,seed:b.seed??index+173,cellM,variantIds:allowed.map(v=>v.id)};
 });
}
export function volumeGrassPolicy(variants,options={}){
 const profile=VOLUME_GRASS_PROFILES[(options.mobile??true)?'mobile':'desktop'],triangleBudget=Math.floor(options.triangleBudget??profile.triangleBudget),instanceCap=Math.floor(options.instanceCap??profile.instanceCap);
 if(!Number.isFinite(triangleBudget)||!Number.isFinite(instanceCap)||triangleBudget<0||instanceCap<0||triangleBudget>profile.maxTriangleBudget||instanceCap>profile.instanceCap)throw Error('Volume-grass requested budget exceeds the candidate profile hard cap.');
 const bands=(options.bands??planVolumeGrassBands(variants,options)).map((b,index)=>{
  finitePositive(b.radiusM,'band radius');finitePositive(b.cellM,'band cell size');if(!Number.isFinite(b.fadeStartM)||b.fadeStartM<0||b.fadeStartM>=b.radiusM)throw Error('Each band needs a positive fade interval.');
  const allowed=variants.filter(v=>!b.variantIds||b.variantIds.includes(v.id));if(!allowed.length)throw Error('Band has no approved variants.');
  const maxInstances=maximumBandInstances(b.radiusM,b.cellM),maxTriangles=maxInstances*Math.max(...allowed.map(v=>v.triangles));
  return{...b,id:b.id||'band-'+index,index,seed:b.seed??index+173,allowed,maxInstances,maxTriangles};
 });
 if(new Set(bands.map(b=>b.id)).size!==bands.length||!bands.length)throw Error('Band ids must be unique.');
 const boundInstances=bands.reduce((n,b)=>n+b.maxInstances,0),boundTriangles=bands.reduce((n,b)=>n+b.maxTriangles,0);
 if(boundInstances>instanceCap||boundTriangles>triangleBudget)throw Error('Band density exceeds the global full-cluster budget; reduce world density explicitly, never truncate the visibility radius.');
 const boundaryClearanceM=options.boundaryClearanceM??.08,groundY=options.groundY??.068,maxCachedCells=options.maxCachedCells??4096;
 if(!Number.isInteger(maxCachedCells)||maxCachedCells<1||maxCachedCells>100000)throw Error('Invalid bounded field cache size.');
 if(!Number.isFinite(boundaryClearanceM)||boundaryClearanceM<0||!Number.isFinite(groundY))throw Error('Invalid ground/clearance contract.');
 return{mobile:options.mobile??true,bands,triangleBudget,instanceCap,boundInstances,boundTriangles,radiusM:Math.max(...bands.map(b=>b.radiusM)),boundaryClearanceM,groundY,maxCachedCells};
}
export function createVolumeGrassField(contract,variants,policy){
 const rings=validateVolumeGrassBoundary(contract),a=contract.coordinateSystem.siteRotationDegrees*Math.PI/180,c=Math.cos(a),s=Math.sin(a),cache=new Map();
 const siteToWorld=([x,y])=>[x*c-y*s,policy.groundY,-(x*s+y*c)];
 const worldToSite=p=>[c*p[0]-s*p[2],-s*p[0]-c*p[2]];
 for(const v of variants)if(!Number.isFinite(v.radiusM)||v.radiusM<=0)throw Error('Full source horizontal extent is required before scattering.');
 function cell(band,ix,iz){
  const key=band.id+':'+ix+':'+iz;if(cache.has(key)){const result=cache.get(key);cache.delete(key);cache.set(key,result);return result;}
  const x=(ix+.04+.92*volumeHash(ix,iz,band.seed))*band.cellM,z=(iz+.04+.92*volumeHash(ix,iz,band.seed+1))*band.cellM;
  const sum=band.allowed.reduce((n,v)=>n+v.weight,0);let rank=volumeHash(ix,iz,band.seed+2)*sum,variant=band.allowed.at(-1);
  for(const v of band.allowed){rank-=v.weight;if(rank<=0){variant=v;break;}}
  const result=safeVolumeGrassPoint([x,z],rings,variant.radiusM,policy.boundaryClearanceM)?{id:'volume:'+key,band:band.index,variant:variant.index,sitePositionXY:[x,z],worldPositionXYZ:siteToWorld([x,z]),yawYRadians:volumeHash(ix,iz,band.seed+3)*Math.PI*2}:null;
  cache.set(key,result);while(cache.size>policy.maxCachedCells)cache.delete(cache.keys().next().value);return result;
 }
 function nearby(foot){
  if(!xyz(foot))throw Error('Volume grass needs finite player foot XYZ.');
  const p=worldToSite(foot),result=[];
  for(const b of policy.bands)for(let z=Math.floor((p[1]-b.radiusM)/b.cellM);z<=Math.floor((p[1]+b.radiusM)/b.cellM);z++)for(let x=Math.floor((p[0]-b.radiusM)/b.cellM);x<=Math.floor((p[0]+b.radiusM)/b.cellM);x++){const point=cell(b,x,z);if(point)result.push(point);}
  return result;
 }
 return{rings,cache,cell,nearby,siteToWorld,worldToSite,clear:()=>cache.clear()};
}
export function selectVolumeGrass(candidates,footXYZ,variants,policy){
 if(!xyz(footXYZ))throw Error('Volume grass needs finite player foot XYZ.');
 const selected=[];let triangles=0;const bandStats=policy.bands.map(b=>({id:b.id,instances:0,triangles:0,radiusM:b.radiusM,cellM:b.cellM,densityPerM2:1/(b.cellM*b.cellM)}));
 for(const placement of candidates){const p=placement.worldPositionXYZ,b=policy.bands[placement.band],distanceM=Math.hypot(p[0]-footXYZ[0],p[2]-footXYZ[2]);if(distanceM>=b.radiusM)continue;
  const fade=1-smooth((distanceM-b.fadeStartM)/(b.radiusM-b.fadeStartM));
  // Alpha=1 pixels also disappear before leaving selection. No geometry scale.
  if(fade<=0)continue;
  const cost=variants[placement.variant].triangles;selected.push({placement,distanceM,fade});triangles+=cost;bandStats[b.index].instances++;bandStats[b.index].triangles+=cost;
 }
 if(selected.length>policy.instanceCap||triangles>policy.triangleBudget)throw Error('Volume-grass bound violated; candidate disabled rather than silently clipping its radius.');
 return{selected,triangles,bandStats,effectiveRadiusM:policy.radiusM,candidatesWithinRadius:selected.length};
}
function materialList(material){return Array.isArray(material)?material:[material];}
/** Inspect selected nodes only: a source catalogue may contain unused variants.
 * Descendant primitives can have different geometries, materials and authored
 * transforms. Their shared anchor comes from the UNION world bounding box.
 */
export function inspectVolumeGrassSource(THREE,gltf,inputVariants,maxAttributes=8){
 const variants=checkedVariants(inputVariants);if(!gltf?.scene||gltf.animations?.length)throw Error('Volume-grass variants must be static.');
 gltf.scene.updateMatrixWorld(true);const all=[];gltf.scene.traverse(o=>all.push(o));const owner=new Map(),result=[];
 for(const v of variants){
  const nodes=v.nodeNames.map(name=>{const matches=all.filter(o=>o.name===name);if(matches.length!==1)throw Error('Volume-grass node must resolve exactly once: '+name);return matches[0];});
  const primitives=new Set();for(const node of nodes)node.traverse(o=>{if(o.isMesh)primitives.add(o);});
  if(!primitives.size)throw Error('Volume-grass variant has no primitive: '+v.id);
  const box=new THREE.Box3(),parts=[];let triangles=0;
  for(const src of primitives){
   if(owner.has(src))throw Error('A primitive cannot belong to two volume-grass variants.');owner.set(src,v.id);
   for(let o=src;o;o=o.parent)if(!o.visible||o.isBone||o.isSkinnedMesh||o.isInstancedMesh||o.morphTargetInfluences?.length)throw Error('Only visible original static volume-grass primitives are supported.');
   const geometry=src.geometry,p=geometry?.attributes.position,attrs=Object.values(geometry?.attributes||{}).reduce((n,a)=>n+Math.ceil(a.itemSize/4),0);
   if(!p||!geometry.attributes.normal||!geometry.attributes.uv||attrs+4>maxAttributes||geometry.drawRange.start!==0||geometry.drawRange.count!==Infinity)throw Error('Cannot preserve full volume-grass attributes/draw range on this device.');
   if(!src.matrixWorld.elements.every(Number.isFinite)||src.matrixWorld.determinant()<=0)throw Error('Invalid authored volume-grass transform.');
   const count=geometry.index?.count??p.count;if(count%3)throw Error('Volume grass must contain complete triangles.');
   if(Array.isArray(src.material)){let end=0;for(const group of [...geometry.groups].sort((a,b)=>a.start-b.start)){if(group.start!==end||group.count%3||group.materialIndex<0||group.materialIndex>=src.material.length)throw Error('Grouped source primitives require complete, non-overlapping triangle groups.');end+=group.count;}if(end!==count)throw Error('Grouped source primitives require complete, non-overlapping triangle groups.');}
   for(const m of materialList(src.material)){
    if(!m?.isMeshStandardMaterial||m.transparent||m.opacity!==1||!m.depthTest||!m.depthWrite||m.alphaHash)throw Error('Preserve the approved opaque/MASK PBR source material.');
    const json=gltf.parser?.json?.materials?.[gltf.parser?.associations?.get(m)?.materials];
    for(const [ref,slot]of [[json?.pbrMetallicRoughness?.baseColorTexture,'map'],[json?.normalTexture,'normalMap'],[json?.pbrMetallicRoughness?.metallicRoughnessTexture,'roughnessMap'],[json?.occlusionTexture,'aoMap']])if(ref&&!m[slot])throw Error('Volume-grass source map failed to load: '+slot);
    for(const [slot,t]of Object.entries(m))if(t?.isTexture){if(!t.image?.width||!t.image?.height)throw Error('Volume-grass texture failed to decode.');const expected=v.textureDimensions?.[slot];if(expected&&(t.image.width!==expected[0]||t.image.height!==expected[1]))throw Error('Volume-grass texture dimensions differ from approval.');}
   }
   const localBox=new THREE.Box3().setFromBufferAttribute(p);box.union(localBox.clone().applyMatrix4(src.matrixWorld));triangles+=count/3;parts.push({src,localBox,attributes:attrs+4,triangleCost:count/3,drawCalls:Array.isArray(src.material)?geometry.groups.length:1});
  }
  if(triangles!==v.triangles)throw Error('Volume-grass full-variant triangle mismatch: '+v.id);
  const size=box.getSize(new THREE.Vector3()),anchor=xyz(v.anchorWorldXYZ)?new THREE.Vector3().fromArray(v.anchorWorldXYZ):new THREE.Vector3((box.min.x+box.max.x)/2,box.min.y,(box.min.z+box.max.z)/2);
  if(v.dimensionsM&&v.dimensionsM.some((d,i)=>Math.abs(d-size.toArray()[i])>(v.dimensionToleranceM??.001)))throw Error('Volume-grass original dimensions mismatch: '+v.id);
  const radiusM=Math.max(...[box.min.x,box.max.x].flatMap(x=>[box.min.z,box.max.z].map(z=>Math.hypot(x-anchor.x,z-anchor.z)))),recenter=new THREE.Matrix4().makeTranslation(-anchor.x,-anchor.y,-anchor.z);
  for(const part of parts){part.sourceMatrix=recenter.clone().multiply(part.src.matrixWorld);part.rootLocal=new THREE.Vector3().applyMatrix4(part.sourceMatrix.clone().invert());part.sphere=part.localBox.getBoundingSphere(new THREE.Sphere());}
  result.push({...v,parts,radiusM,heightM:size.y,dimensionsM:size.toArray(),anchorXYZ:anchor.toArray()});
 }
 return result;
}
/** Preserve the old cutoff only when the complementary far layer is unavailable. */
export function installVolumeGrassCutoff(material,{THREE,rootLocal,band,footUniform}){
 return installGrassDistanceTransition(material,{THREE,role:'near',cameraUniform:footUniform,rootLocal,legacyBand:band});
}
export function createVolumeGrassPrepared({THREE,gltf,contract,variants:inputVariants,options={}}){
 const sources=inspectVolumeGrassSource(THREE,gltf,inputVariants,options.maxAttributes??8),policy=volumeGrassPolicy(sources,options),field=createVolumeGrassField(contract,sources,policy);
 const root=new THREE.Group();root.name='Original-scale volume grass';const records=[],batches=[],geometrySet=new Set(),materialSet=new Set(),textureSet=new Set(),footUniform={value:new THREE.Vector3()},batchMap=new Map();
 // Release the source catalogue resources too, even when only a subset is used.
 gltf.scene.traverse(o=>{if(o.isMesh){geometrySet.add(o.geometry);for(const m of materialList(o.material)){materialSet.add(m);for(const t of Object.values(m))if(t?.isTexture)textureSet.add(t);}}});
 for(const band of policy.bands)for(const v of band.allowed){
  const group=[];for(const part of v.parts){
   const mats=materialList(part.src.material).map(source=>{const material=source.clone();material.onBeforeCompile=source.onBeforeCompile;material.customProgramCacheKey=source.customProgramCacheKey;installVolumeGrassCutoff(material,{THREE,rootLocal:part.rootLocal,band,footUniform});materialSet.add(material);return material;});
   const material=Array.isArray(part.src.material)?mats:mats[0],object=new THREE.InstancedMesh(part.src.geometry,material,band.maxInstances);object.name=v.id+':'+band.id+':'+group.length;object.count=0;object.visible=false;object.matrixAutoUpdate=false;object.castShadow=false;object.receiveShadow=false;object.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
   const record={name:object.name,prototypeId:v.id,geometry:part.src.geometry,material,matrix:part.sourceMatrix.clone(),sphere:part.sphere,data:{category:options.category||'landscape',layer:options.layer||'illustrative-grass-flower-season',sourceLayer:options.sourceLayer||'illustrative-flowerground'},sourceVisible:true,nearOnly:true,maxDistance:band.radiusM,visible:false};
   const batch={object,members:[record],selection:null,sourceMatrix:part.sourceMatrix,variant:v.index,band:band.index,grassCount:0,triangleCost:part.triangleCost,drawCalls:part.drawCalls};root.add(object);records.push(record);batches.push(batch);group.push(batch);
  }batchMap.set(band.index+':'+v.index,group);
 }
 const placementMatrix=new THREE.Matrix4(),matrix=new THREE.Matrix4();let lastKey=null,lastSelection=null,lastStats={instances:0,triangles:0,drawCalls:0,effectiveRadiusM:policy.radiusM};
 function update(footXYZ,enabled=true,viewState){
  if(!xyz(footXYZ))throw Error('Volume grass needs finite player foot XYZ.');const view=viewState??options.getViewState?.()??{};
  const active=!!enabled&&view.lowPower!==true&&view.quality!=='low'&&view.seasonEnabled!==false;footUniform.value.fromArray(footXYZ);
  const key=JSON.stringify([active,footXYZ]);if(key!==lastKey){
   const choice=active?selectVolumeGrass(field.nearby(footXYZ),footXYZ,sources,policy):{selected:[],triangles:0,bandStats:[],effectiveRadiusM:policy.radiusM,candidatesWithinRadius:0};
   for(const b of batches){b.grassCount=0;const v=sources[b.variant],radius=policy.bands[b.band].radiusM;b.object.boundingSphere=new THREE.Sphere(new THREE.Vector3(footXYZ[0],policy.groundY+v.heightM/2,footXYZ[2]),Math.hypot(radius+v.radiusM,v.heightM/2));}
   for(const q of choice.selected){const p=q.placement.worldPositionXYZ,yaw=q.placement.yawYRadians,c=Math.cos(yaw),s=Math.sin(yaw);placementMatrix.set(c,0,s,p[0],0,1,0,p[1],-s,0,c,p[2],0,0,0,1);
    for(const b of batchMap.get(q.placement.band+':'+q.placement.variant)){matrix.copy(placementMatrix).multiply(b.sourceMatrix);b.object.setMatrixAt(b.grassCount++,matrix);}}
   for(const b of batches)if(b.grassCount)b.object.instanceMatrix.needsUpdate=true;
   lastSelection=choice;lastStats={instances:choice.selected.length,triangles:choice.triangles,drawCalls:batches.reduce((n,b)=>n+(b.grassCount?b.drawCalls:0),0),effectiveRadiusM:policy.radiusM,bandStats:choice.bandStats,candidatesWithinRadius:choice.candidatesWithinRadius,sourceScalePreserved:true,boundTriangles:policy.boundTriangles,boundInstances:policy.boundInstances};lastKey=key;
  }
  for(const b of batches){b.object.count=b.grassCount;b.object.visible=active&&b.grassCount>0;b.members[0].visible=b.object.visible;b.selection=b.object.visible?'0':'';}root.visible=active;return{...lastStats};
 }
 return{root,records,batches,geometrySet,materialSet,textureSet,field,policy,sources,update,getStats:()=>({...lastStats}),getSelection:()=>lastSelection,
  stats:{sourcePrototypes:sources.length,sourceMeshes:sources.reduce((n,v)=>n+v.parts.length,0),renderObjects:batches.length,instancedBatches:batches.length,geometryCount:geometrySet.size,materials:materialSet.size,textures:textureSet.size,sourceTriangles:sources.reduce((n,v)=>n+v.triangles,0),maxInstances:policy.boundInstances,maxTriangles:policy.boundTriangles,requestedRadiusM:policy.radiusM,maxVertexAttributes:Math.max(...sources.flatMap(v=>v.parts.map(p=>p.attributes))),sourceScalePreserved:true}};
}
