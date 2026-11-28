/** Authored near-groundcover policy and dependency-injected instance batches.
 * No imports, fetches, renderer or frame loop. Source asset files are read only.
 */
export const GRASS_LIMITS = Object.freeze({radiusM:8, fadeStartM:6.5, clusters:30, triangles:150000});
const finiteArray = (v,n) => (Array.isArray(v) || ArrayBuffer.isView(v)) && v.length === n && [...v].every(Number.isFinite);
const bounded = (v,f,max) => Math.min(max,Math.max(0,Number.isFinite(v)?v:f));
export function grassPolicy(options = {}) {
 const radiusM=bounded(options.radiusM,GRASS_LIMITS.radiusM,GRASS_LIMITS.radiusM);
 return {radiusM,fadeStartM:bounded(options.fadeStartM,Math.min(GRASS_LIMITS.fadeStartM,Math.max(0,radiusM-1.5)),radiusM),
  instanceCap:Math.floor(bounded(options.instanceCap,GRASS_LIMITS.clusters,GRASS_LIMITS.clusters)),
  triangleBudget:Math.floor(bounded(options.triangleBudget,GRASS_LIMITS.triangles,GRASS_LIMITS.triangles))};
}
export function grassOptionsFromContract(contract, overrides = {}) {
 const p=contract?.renderPolicy || {};
 return grassPolicy({radiusM:p.nearRadiusM,instanceCap:p.maxVisibleInstances,triangleBudget:p.maxVisibleTriangles,fadeStartM:p.fadeStartM,...overrides});
}
export function grassRootFade(distanceM,radiusM=8,fadeStartM=6.5) {
 if (!Number.isFinite(distanceM) || distanceM>=radiusM || radiusM<=0) return 0;
 if (distanceM<=fadeStartM) return 1;
 const t=(distanceM-fadeStartM)/(radiusM-fadeStartM);return 1-t*t*(3-2*t);
}
export function validateGrassContract(contract) {
 if (contract?.schemaVersion!==1 || !Array.isArray(contract.prototypes) || !contract.prototypes.length || !Array.isArray(contract.placements)) throw Error('Unsupported groundcover contract.');
 if (contract.coordinateSystem?.gltfUp!=='Y' || contract.coordinateSystem?.worldMatrixLayout!=='column-major') throw Error('Groundcover needs authored Y-up, column-major matrices.');
 if (contract.placementCount!==undefined && contract.placementCount!==contract.placements.length) throw Error('Groundcover placement count mismatch.');
 const prototypes=new Map(),ids=new Set();
 for(const p of contract.prototypes) {
  if(typeof p.prototypeId!=='string' || !p.prototypeId || prototypes.has(p.prototypeId) || !Number.isInteger(p.triangles) || p.triangles<=0) throw Error('Invalid or duplicate groundcover prototype.');
  if(p.rootAnchorXYZ && !finiteArray(p.rootAnchorXYZ,3)) throw Error('Invalid prototype root anchor.');
  prototypes.set(p.prototypeId,p);
 }
 for(const p of contract.placements) {
  if(typeof p.id!=='string' || !p.id || ids.has(p.id) || !prototypes.has(p.prototypeId) || !finiteArray(p.worldPositionXYZ,3) || !finiteArray(p.worldMatrixColumnMajor,16)) throw Error('Invalid or duplicate groundcover placement.');
  ids.add(p.id);const m=p.worldMatrixColumnMajor;
  if(Math.abs(m[3])+Math.abs(m[7])+Math.abs(m[11])>1e-10 || m[15]!==1 || p.worldPositionXYZ.some((v,i)=>Math.abs(v-m[12+i])>1e-4)) throw Error('Groundcover placement origin/matrix mismatch.');
  if(Math.abs(m[1])+Math.abs(m[4])+Math.abs(m[6])+Math.abs(m[9])>1e-6 || m[5]<=0 || m[0]*m[10]-m[2]*m[8]<=0) throw Error('Groundcover placements need positive yaw/Y-up transforms.');
 }
 return prototypes;
}
export function selectNearestGrass(candidates,positionXYZ,trianglesById,options={}) {
 if(!finiteArray(positionXYZ,3)) throw Error('Groundcover player position must be finite XYZ.');
 const policy=grassPolicy(options),ordered=[],r2=policy.radiusM**2;
 for(const placement of candidates) {
  const v=placement.worldPositionXYZ,d2=(v[0]-positionXYZ[0])**2+(v[1]-positionXYZ[1])**2+(v[2]-positionXYZ[2])**2;
  if(d2<r2) ordered.push({placement,distanceM:Math.sqrt(d2)});
 }
 ordered.sort((a,b)=>a.distanceM-b.distanceM || (a.placement.id<b.placement.id?-1:a.placement.id>b.placement.id?1:0));
 const selected=[];let triangles=0;
 for(const item of ordered) {
  const cost=trianglesById.get(item.placement.prototypeId);
  if(!Number.isInteger(cost) || cost<=0) throw Error('Unknown groundcover prototype: '+item.placement.prototypeId);
  if(selected.length>=policy.instanceCap || triangles+cost>policy.triangleBudget) {
   // A capacity boundary is a visibility edge too. Grow/shrink around the fixed
   // authored root before entering/leaving the nearest-list; no full-size pop.
   const edge=Math.min(policy.radiusM,item.distanceM),start=Math.max(0,edge-1.35);
   for(const chosen of selected)chosen.fade=Math.min(chosen.fade,grassRootFade(chosen.distanceM,edge,start));
   break;
  }
  const fade=grassRootFade(item.distanceM,policy.radiusM,policy.fadeStartM);
  if(fade<=0)continue; // Never submit a singular zero-scale normal matrix.
  selected.push({...item,fade});triangles+=cost;
 }
 // Tiny roots approach the 5mm ground clearance. Do not submit nearly singular
 // geometry; this also removes the exact zero at a tied capacity boundary.
 const visible=selected.filter(q=>q.fade>.02);
 return {selected:visible,triangles:visible.reduce((n,q)=>n+trianglesById.get(q.placement.prototypeId),0),candidatesWithinRadius:ordered.length,...policy};
}
export function createGrassSpatialIndex(placements,cellSize=4) {
 if(!Number.isFinite(cellSize) || cellSize<=0) throw Error('Invalid groundcover index cell size.');
 const buckets=new Map(),key=(x,z)=>`${x}:${z}`;
 for(const p of placements) {const v=p.worldPositionXYZ,k=key(Math.floor(v[0]/cellSize),Math.floor(v[2]/cellSize));if(!buckets.has(k))buckets.set(k,[]);buckets.get(k).push(p);}
 return position=>{
  const result=[],r=GRASS_LIMITS.radiusM;
  for(let z=Math.floor((position[2]-r)/cellSize);z<=Math.floor((position[2]+r)/cellSize);z++)
   for(let x=Math.floor((position[0]-r)/cellSize);x<=Math.floor((position[0]+r)/cellSize);x++)result.push(...(buckets.get(key(x,z))||[]));
  return result;
 };
}
/** P * T(root) * uniformScale(fade) * T(-root) * authoredMeshWorld.
 * Exact authored transforms at full fade; the root stays fixed throughout fade.
 */
export function rootedGrassMatrix(THREE,target,placement,authoredMeshWorld,fade,root=[0,0,0]) {
 if(!Number.isFinite(fade) || fade<0 || fade>1) throw Error('Groundcover fade must be in [0,1].');
 target.fromArray(placement);const e=target.elements,s=1-fade;
 for(let row=0;row<3;row++)e[12+row]+=s*(e[row]*root[0]+e[4+row]*root[1]+e[8+row]*root[2]);
 for(let col=0;col<3;col++)for(let row=0;row<4;row++)e[col*4+row]*=fade;
 return target.multiply(authoredMeshWorld);
}
const materialsOf=src=>Array.isArray(src.material)?src.material:[src.material];
function inspectGeometry(THREE,src,maxAttributes) {
 const g=src.geometry,materials=materialsOf(src);
 if(!g?.attributes.position || !g.attributes.normal || !g.attributes.uv)throw Error('Authored position, normals and UVs are required.');
 if(Object.keys(g.attributes).length+4>maxAttributes)throw Error('Device cannot instance all authored attributes without quality loss.');
 if(g.drawRange.start!==0 || g.drawRange.count!==Infinity)throw Error('Partial prototype draw ranges are unsupported.');
 const count=g.index?.count??g.attributes.position.count,triangles=count/3;
 if(!Number.isInteger(triangles) || triangles<=0)throw Error('Invalid prototype triangle count.');
 for(const m of materials)if(!m?.isMeshStandardMaterial || m.transparent || m.opacity!==1 || !m.depthWrite || m.alphaTest!==0 || m.alphaHash)throw Error('Groundcover requires authored opaque PBR materials; alpha semantics are never coerced.');
 let drawCalls=1;
 if(Array.isArray(src.material)) {
  const groups=[...g.groups].sort((a,b)=>a.start-b.start);let end=0;
  for(const group of groups) {
   if(group.start!==end || !Number.isInteger(group.count) || group.count<=0 || group.count%3 || !Number.isInteger(group.materialIndex) || !materials[group.materialIndex])throw Error('Invalid or overlapping prototype material groups.');
   end+=group.count;
  }
  if(end!==count)throw Error('Prototype material groups must cover the geometry exactly once.');
  drawCalls=groups.length;
 }
 // Calculate private bounds without mutating the source geometry's caches.
 const sphere=new THREE.Sphere(),v=new THREE.Vector3(),box=new THREE.Box3().setFromBufferAttribute(g.attributes.position);
 box.getCenter(sphere.center);let r2=0;
 for(let i=0;i<g.attributes.position.count;i++)r2=Math.max(r2,sphere.center.distanceToSquared(v.fromBufferAttribute(g.attributes.position,i)));
 sphere.radius=Math.sqrt(r2);if(!Number.isFinite(sphere.radius))throw Error('Invalid prototype bounds.');
 return {src,triangles,drawCalls,sphere,materials};
}
export function createGrassPrepared({THREE,gltf,contract,options={}}) {
 const definitions=validateGrassContract(contract),policy=grassOptionsFromContract(contract,options);
 if(!gltf?.scene || gltf.animations?.length || gltf.parser?.json?.skins?.length)throw Error('Groundcover prototypes must be static.');
 const names=new Map([...definitions].map(([id,p])=>[p.meshName||id,id])),sources=new Map([...definitions].map(([id])=>[id,[]]));
 gltf.scene.updateMatrixWorld(true);
 gltf.scene.traverse(src=>{
  if(src.isSkinnedMesh || src.isInstancedMesh || src.isBone || src.morphTargetInfluences?.length)throw Error('Groundcover requires ordinary static prototypes.');
  if(!src.isMesh)return;
  let id=null,visible=true;
  for(let o=src;o;o=o.parent) {
   visible=visible&&o.visible;const declared=o.userData?.prototypeId||names.get(o.name);
   if(declared){if(!definitions.has(declared) || (id&&id!==declared))throw Error('Conflicting prototype hierarchy.');id=declared;}
  }
  if(!id || !visible || !finiteArray(src.matrixWorld.elements,16) || src.matrixWorld.determinant()<=0)throw Error('Unknown, hidden or invalid prototype mesh: '+src.name);
  sources.get(id).push(inspectGeometry(THREE,src,options.maxAttributes??8));
 });
 const trianglesById=new Map();
 for(const [id,parts]of sources) {
  const triangles=parts.reduce((n,p)=>n+p.triangles,0);
  if(!parts.length || triangles!==definitions.get(id).triangles)throw Error('Prototype triangle/draw contract mismatch: '+id);
  trianglesById.set(id,triangles);
 }
 // Allocation follows complete validation. The caller retains a rejected source.
 const root=new THREE.Group();root.name=contract.layerId||'Authored near groundcover';
 const records=[],batches=[],byId=new Map(),geometrySet=new Set(),materialSet=new Set(),textureSet=new Set();
 for(const [id,parts]of sources) {
  const cluster={definition:definitions.get(id),batches:[],count:0};byId.set(id,cluster);
  for(const [partIndex,part]of parts.entries()) {
   const {src,sphere,materials}=part,object=new THREE.InstancedMesh(src.geometry,src.material,GRASS_LIMITS.clusters);
   object.name=id+'-primitive-'+partIndex;object.count=0;object.visible=false;object.castShadow=false;object.receiveShadow=false;object.matrixAutoUpdate=false;object.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
   const record={name:src.name,prototypeId:id,geometry:src.geometry,material:src.material,matrix:src.matrixWorld.clone(),sphere,
    data:{category:options.category||'landscape',layer:options.layer||'illustrative-grass-flower-season',sourceLayer:options.sourceLayer||'illustrative-flowerground'},
    sourceVisible:true,nearOnly:true,maxDistance:policy.radiusM,visible:false};
   const batch={object,members:[record],selection:null,definition:cluster.definition,prototypeId:id,sourceMatrix:src.matrixWorld.clone(),triangleCost:part.triangles,drawCalls:part.drawCalls,grassCount:0};
   root.add(object);records.push(record);batches.push(batch);cluster.batches.push(batch);geometrySet.add(src.geometry);
   for(const material of materials){materialSet.add(material);for(const value of Object.values(material))if(value?.isTexture)textureSet.add(value);}
  }
 }
 const nearby=createGrassSpatialIndex(contract.placements),matrix=new THREE.Matrix4();
 let lastKey=null,lastStats={instances:0,triangles:0,drawCalls:0,candidatesWithinRadius:0,radiusM:policy.radiusM};
 function update(positionXYZ,enabled=true) {
  if(!finiteArray(positionXYZ,3))throw Error('Groundcover player position must be finite XYZ.');
  const key=JSON.stringify([enabled,positionXYZ]);
  if(key!==lastKey) {
   const choice=enabled?selectNearestGrass(nearby(positionXYZ),positionXYZ,trianglesById,policy):{selected:[],triangles:0,candidatesWithinRadius:0};
   for(const cluster of byId.values())cluster.count=0;
   for(const {placement,fade}of choice.selected) {
    const cluster=byId.get(placement.prototypeId),slot=cluster.count++;
    for(const batch of cluster.batches){rootedGrassMatrix(THREE,matrix,placement.worldMatrixColumnMajor,batch.sourceMatrix,fade,cluster.definition.rootAnchorXYZ);batch.object.setMatrixAt(slot,matrix);}
   }
   let drawCalls=0;
   for(const cluster of byId.values())for(const batch of cluster.batches) {
    batch.grassCount=cluster.count;batch.object.count=cluster.count;
    if(cluster.count){batch.object.instanceMatrix.needsUpdate=true;const bound=new THREE.Sphere().makeEmpty(),partSphere=batch.members[0].sphere.clone();
     for(let slot=0;slot<cluster.count;slot++){batch.object.getMatrixAt(slot,matrix);bound.union(partSphere.copy(batch.members[0].sphere).applyMatrix4(matrix));}
     batch.object.boundingSphere=bound;drawCalls+=batch.drawCalls;}
   }
   lastStats={instances:choice.selected.length,triangles:choice.triangles,drawCalls,candidatesWithinRadius:choice.candidatesWithinRadius,radiusM:policy.radiusM};lastKey=key;
  }
  for(const batch of batches){batch.object.count=batch.grassCount;batch.object.visible=enabled&&batch.grassCount>0;batch.members[0].visible=batch.object.visible;batch.selection=batch.object.visible?'0':'';}
  root.visible=enabled;return {...lastStats};
 }
 return {root,records,batches,geometrySet,materialSet,textureSet,update,getStats:()=>({...lastStats}),policy,
  stats:{sourcePrototypes:definitions.size,sourceMeshes:records.length,renderObjects:batches.length,instancedBatches:batches.length,geometryCount:geometrySet.size,materials:materialSet.size,textures:textureSet.size,
   sourceVertices:[...geometrySet].reduce((n,g)=>n+g.attributes.position.count,0),sourceTriangles:[...trianglesById.values()].reduce((a,b)=>a+b,0),placements:contract.placements.length,maxInstances:policy.instanceCap,maxTriangles:policy.triangleBudget}};
}
