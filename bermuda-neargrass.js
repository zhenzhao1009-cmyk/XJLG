/** Review-only Bermuda near detail. Dependency injected; no imports/fetch/RAF/GL.
 * Source meshes, image bytes, normals, UVs and MASK=.4 are never rewritten.
 * Source 50E is illustrative planting, not verified campus botany.
 */
export const BERMUDA_VARIANTS=Object.freeze([
 {name:'grass_bermuda_01_small_a',triangles:12,weight:.425},
 {name:'grass_bermuda_01_small_b',triangles:12,weight:.425},
 {name:'grass_bermuda_01_medium_b',triangles:8,weight:.10},
 {name:'grass_bermuda_01_medium_e',triangles:24,weight:.05}
]);
export const BERMUDA_LIMITS=Object.freeze({
 desktop:Object.freeze({radiusM:5.5,instanceCap:8192,triangleBudget:100000}),
 mobile:Object.freeze({radiusM:4,instanceCap:4096,triangleBudget:50000}),
 maxEyeDistanceM:15,fadeWidthM:1.05,minimumFade:.08,forwardOffsetM:0,
 groundY:.060,groundClearanceM:.008,boundaryClearanceM:.16,
 candidatesPerM2:288,cellM:1,maxCachedCells:225
});
const finiteXYZ=p=>(Array.isArray(p)||ArrayBuffer.isView(p))&&p.length===3&&[...p].every(Number.isFinite);
const smooth=t=>{t=Math.max(0,Math.min(1,t));return t*t*(3-2*t);};
const clamp=(n,lo,hi,fallback)=>Number.isFinite(n)?Math.min(hi,Math.max(lo,n)):fallback;
export function bermudaHash(x,z,n=0){let h=Math.imul(x^0x9e3779b9,374761393)^Math.imul(z^0x85ebca6b,668265263)^Math.imul(n+1,1442695041);h=Math.imul(h^(h>>>13),1274126177);return((h^(h>>>16))>>>0)/4294967296;}
function inside(p,ring){let yes=false;for(let i=0,j=ring.length-1;i<ring.length;j=i++){const a=ring[i],b=ring[j];if((a[1]>p[1])!==(b[1]>p[1])&&p[0]<(b[0]-a[0])*(p[1]-a[1])/(b[1]-a[1])+a[0])yes=!yes;}return yes;}
function segmentDistance2(p,a,b){const x=b[0]-a[0],y=b[1]-a[1],d=x*x+y*y,t=d?Math.max(0,Math.min(1,((p[0]-a[0])*x+(p[1]-a[1])*y)/d)):0;return(p[0]-a[0]-x*t)**2+(p[1]-a[1]-y*t)**2;}
export function safeBermudaPoint(p,rings,clearance=BERMUDA_LIMITS.boundaryClearanceM){
 if(!rings?.length||!inside(p,rings[0])||rings.slice(1).some(r=>inside(p,r)))return false;
 for(const ring of rings)for(let i=0;i<ring.length;i++)if(segmentDistance2(p,ring[i],ring[(i+1)%ring.length])<clearance**2)return false;
 return true;
}
function checkBoundary(contract){
 const cs=contract?.coordinateSystem,rings=contract?.sourceBoundarySiteXY?.coordinates;
 if(contract?.sourceHandle!=='50E'||contract.sourceBoundarySiteXY?.type!=='Polygon'||!rings?.length||contract.knownMappedPathsCleared!==true||cs?.gltfUp!=='Y'||cs.units!=='meters'||!Number.isFinite(cs.siteRotationDegrees))throw Error('Bermuda requires the checked source-50E metre/Y-up planting boundary.');
 for(const ring of rings)if(ring.length<4||ring.some(p=>p.length!==2||!p.every(Number.isFinite)))throw Error('Invalid 50E boundary ring.');
 return rings;
}
/** Stable world-anchored scatter; generate only nearby 1m tiles, never 2M roots.
 * Pure random candidates have no rows or camera-relative reseeding. A broad
 * smooth density modulation leaves lush contiguous turf, not isolated tufts.
 * Each root is deterministic across tile eviction/re-entry and mobile profiles.
 */
export function createBermudaField(contract){
 const rings=checkBoundary(contract),a=contract.coordinateSystem.siteRotationDegrees*Math.PI/180,c=Math.cos(a),s=Math.sin(a),cache=new Map();
 const siteToWorld=([x,y])=>[x*c-y*s,BERMUDA_LIMITS.groundY+BERMUDA_LIMITS.groundClearanceM,-(x*s+y*c)];
 const worldToSite=p=>[c*p[0]-s*p[2],-s*p[0]-c*p[2]];
 function cell(ix,iz){
  const key=ix+':'+iz;if(cache.has(key)){const points=cache.get(key);cache.delete(key);cache.set(key,points);return points;}
  const points=[];
  for(let n=0;n<BERMUDA_LIMITS.candidatesPerM2;n++){
   const x=ix+bermudaHash(ix,iz,n*7),z=iz+bermudaHash(ix,iz,n*7+1);
   // 207–288 candidates/m² before the 50E boundary inset; no sparse islands.
   const density=.86+.14*Math.sin(x*.71+Math.sin(z*.43))*Math.cos(z*.59);
   if(bermudaHash(ix,iz,n*7+2)>density||!safeBermudaPoint([x,z],rings))continue;
   const q=bermudaHash(ix,iz,n*7+3),variant=q<.425?0:q<.85?1:q<.95?2:3;
   points.push({id:'bermuda:'+ix+':'+iz+':'+n,sitePositionXY:[x,z],worldPositionXYZ:siteToWorld([x,z]),variant,yawYRadians:bermudaHash(ix,iz,n*7+4)*Math.PI*2});
  }
  cache.set(key,points);while(cache.size>BERMUDA_LIMITS.maxCachedCells)cache.delete(cache.keys().next().value);return points;
 }
 function nearby(position,radius){const p=worldToSite(position),out=[];for(let z=Math.floor(p[1]-radius);z<=Math.floor(p[1]+radius);z++)for(let x=Math.floor(p[0]-radius);x<=Math.floor(p[0]+radius);x++)out.push(...cell(x,z));return out;}
 return{cell,nearby,siteToWorld,worldToSite,cache,rings,clear:()=>cache.clear()};
}
export function bermudaPolicy(options={}){
 const mobile=options.mobile??true,hard=BERMUDA_LIMITS[mobile?'mobile':'desktop'];
 return{mobile,radiusM:clamp(options.radiusM,0,hard.radiusM,hard.radiusM),instanceCap:Math.floor(clamp(options.instanceCap,0,hard.instanceCap,hard.instanceCap)),triangleBudget:Math.floor(clamp(options.triangleBudget,0,hard.triangleBudget,hard.triangleBudget)),maxEyeDistanceM:BERMUDA_LIMITS.maxEyeDistanceM,fadeWidthM:BERMUDA_LIMITS.fadeWidthM,forwardOffsetM:BERMUDA_LIMITS.forwardOffsetM};
}
/** Exact nearest-prefix budget, including a soft edge at the actual capacity
 * cutoff. Source shape is full size inside that transition; no density holes.
 */
export function bermudaSelectionCenter(footXYZ,eyeXYZ,offsetM=BERMUDA_LIMITS.forwardOffsetM){
 const x=footXYZ[0]-eyeXYZ[0],z=footXYZ[2]-eyeXYZ[2],length=Math.hypot(x,z);return length>1e-6?[footXYZ[0]+x/length*offsetM,footXYZ[1],footXYZ[2]+z/length*offsetM]:[...footXYZ];
}
export function selectBermuda(candidates,footXYZ,policy,viewEyeXYZ=footXYZ){
 if(!finiteXYZ(footXYZ)||!finiteXYZ(viewEyeXYZ))throw Error('Bermuda needs finite foot and eye XYZ.');
 const center=bermudaSelectionCenter(footXYZ,viewEyeXYZ,policy.forwardOffsetM),binScale=64,bins=Array.from({length:Math.ceil(policy.radiusM*binScale)+1},()=>[]);let candidatesWithinRadius=0;
 for(const placement of candidates){const p=placement.worldPositionXYZ,dx=p[0]-center[0],dy=p[1]-center[1],dz=p[2]-center[2],d2=dx*dx+dy*dy+dz*dz;
  if(d2>=policy.radiusM*policy.radiusM)continue;
  const ex=p[0]-viewEyeXYZ[0],ey=p[1]-viewEyeXYZ[1],ez=p[2]-viewEyeXYZ[2],ed2=ex*ex+ey*ey+ez*ez;if(ed2>=policy.maxEyeDistanceM*policy.maxEyeDistanceM)continue;
  const d=Math.sqrt(d2),q={placement,distanceM:d,eyeDistanceM:Math.sqrt(ed2)};bins[Math.floor(d*binScale)].push(q);candidatesWithinRadius++;
 }
 // A radial histogram keeps selection O(N), except the single 1/64m bucket
 // crossing a budget boundary. Sorting that bucket gives the same exact
 // nearest-prefix set/cutoff without sorting every 12–24K nearby candidate.
 const chosen=[];let triangles=0,effectiveRadiusM=policy.radiusM,stopped=false;
 for(const bin of bins){let cost=0;for(const q of bin)cost+=BERMUDA_VARIANTS[q.placement.variant].triangles;
  if(chosen.length+bin.length<=policy.instanceCap&&triangles+cost<=policy.triangleBudget){chosen.push(...bin);triangles+=cost;continue;}
  bin.sort((a,b)=>a.distanceM-b.distanceM||(a.placement.id<b.placement.id?-1:a.placement.id>b.placement.id?1:0));
  for(const q of bin){const cost=BERMUDA_VARIANTS[q.placement.variant].triangles;if(chosen.length>=policy.instanceCap||triangles+cost>policy.triangleBudget){effectiveRadiusM=q.distanceM;stopped=true;break;}chosen.push(q);triangles+=cost;}
  if(stopped)break;
 }
 const selected=[];triangles=0;
 for(const q of chosen){q.fade=(1-smooth((q.distanceM-(effectiveRadiusM-policy.fadeWidthM))/policy.fadeWidthM))*(1-smooth((q.eyeDistanceM-(policy.maxEyeDistanceM-2))/2));
  if(q.fade>BERMUDA_LIMITS.minimumFade){selected.push(q);triangles+=BERMUDA_VARIANTS[q.placement.variant].triangles;}}
 return{selected,triangles,effectiveRadiusM,selectionCenterXYZ:center,candidatesWithinRadius};
}
function inspectSource(THREE,gltf,maxAttributes){
 if(!gltf?.scene||gltf.animations?.length||gltf.parser?.json?.skins?.length)throw Error('Bermuda must be static.');
 const names=new Map(BERMUDA_VARIANTS.map((p,i)=>[p.name,i])),parts=new Map();gltf.scene.updateMatrixWorld(true);
 gltf.scene.traverse(src=>{
  if(src.isSkinnedMesh||src.isInstancedMesh||src.isBone||src.morphTargetInfluences?.length)throw Error('Bermuda only supports original static meshes.');
  if(!src.isMesh)return;
  let variant,visible=true;for(let o=src;o;o=o.parent){visible=visible&&o.visible;if(names.has(o.name)){const v=names.get(o.name);if(variant!==undefined&&variant!==v)throw Error('Conflicting Bermuda hierarchy.');variant=v;}}
  if(variant===undefined||!visible||parts.has(variant))throw Error('Unexpected Bermuda source mesh: '+src.name);
  const g=src.geometry,m=src.material,p=g?.attributes.position;
  if(!p||!g.attributes.normal||!g.attributes.uv||Object.keys(g.attributes).length+4>maxAttributes||g.drawRange.start!==0||g.drawRange.count!==Infinity||g.groups.length)throw Error('Cannot preserve original Bermuda geometry on this device.');
  if((g.index?.count??p.count)/3!==BERMUDA_VARIANTS[variant].triangles)throw Error('Bermuda triangle contract mismatch.');
  if(!m?.isMeshStandardMaterial||Array.isArray(m)||m.transparent||m.opacity!==1||!m.depthTest||!m.depthWrite||m.alphaTest!==.4||m.alphaHash||m.side!==THREE.DoubleSide||m.alphaMap||m.color.r!==1||m.color.g!==1||m.color.b!==1||!m.map||!m.normalMap||!m.roughnessMap)throw Error('Bermuda requires unmodified original PBR MASK=.4/double-sided material.');
  for(const map of [m.map,m.normalMap,m.roughnessMap])if(map.image?.width!==2048||map.image?.height!==2048||map.minFilter!==THREE.LinearMipmapLinearFilter||map.magFilter!==THREE.LinearFilter||map.premultiplyAlpha||!map.generateMipmaps)throw Error('Bermuda requires the official full 2K maps and authored trilinear mip sampling.');
  if(!src.matrixWorld.elements.every(Number.isFinite)||src.matrixWorld.determinant()<=0)throw Error('Invalid Bermuda authored transform.');
  const box=new THREE.Box3().setFromBufferAttribute(p),worldBox=box.clone().applyMatrix4(src.matrixWorld),anchor=new THREE.Vector3((worldBox.min.x+worldBox.max.x)/2,worldBox.min.y,(worldBox.min.z+worldBox.max.z)/2);
  // Remove the author's catalogue display offsets only through the instance
  // transform. Never bake/recenter source positions or enlarge a source mesh.
  const sourceMatrix=new THREE.Matrix4().makeTranslation(-anchor.x,-anchor.y,-anchor.z).multiply(src.matrixWorld),sphere=new THREE.Sphere();box.getBoundingSphere(sphere);
  const height=worldBox.max.y-worldBox.min.y,radius=Math.hypot((worldBox.max.x-worldBox.min.x)/2,(worldBox.max.z-worldBox.min.z)/2);
  if(height>.09||height<.03||radius>.06)throw Error('Unexpected Bermuda true scale.');
  parts.set(variant,{src,sourceMatrix,sphere,height,radius,anchor:anchor.toArray()});
 });
 if(parts.size!==4)throw Error('The four approved Bermuda variants are required.');return parts;
}
export function createBermudaPrepared({THREE,gltf,contract,options={}}){
 const field=createBermudaField(contract),policy=bermudaPolicy(options),sources=inspectSource(THREE,gltf,options.maxAttributes??8),root=new THREE.Group();root.name='Bermuda original-scale near turf';
 const records=[],batches=[],geometrySet=new Set(),materialSet=new Set(),textureSet=new Set();
 for(let variant=0;variant<4;variant++){
  const part=sources.get(variant),{src,sphere}=part,object=new THREE.InstancedMesh(src.geometry,src.material,policy.instanceCap);
  object.name=BERMUDA_VARIANTS[variant].name+'-near';object.count=0;object.visible=false;object.castShadow=false;object.receiveShadow=false;object.matrixAutoUpdate=false;object.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  const record={name:object.name,prototypeId:BERMUDA_VARIANTS[variant].name,geometry:src.geometry,material:src.material,matrix:part.sourceMatrix.clone(),sphere,
   data:{category:options.category||'landscape',layer:options.layer||'illustrative-grass-flower-season',sourceLayer:options.sourceLayer||'illustrative-flowerground'},sourceVisible:true,nearOnly:true,maxDistance:policy.radiusM,visible:false};
  const batch={object,members:[record],selection:null,sourceMatrix:part.sourceMatrix,variant,grassCount:0,triangleCost:BERMUDA_VARIANTS[variant].triangles,drawCalls:1};
  root.add(object);records.push(record);batches.push(batch);geometrySet.add(src.geometry);materialSet.add(src.material);for(const value of Object.values(src.material))if(value?.isTexture)textureSet.add(value);
 }
 const matrix=new THREE.Matrix4();let lastKey=null,lastStats={instances:0,triangles:0,drawCalls:0,candidatesWithinRadius:0,effectiveRadiusM:policy.radiusM},lastChoice=null;
 function update(footXYZ,enabled=true,viewState){
  if(!finiteXYZ(footXYZ))throw Error('Bermuda needs finite player foot XYZ.');
  const view=viewState??options.getViewState?.()??{},eye=finiteXYZ(view.eye)?view.eye:footXYZ;
  // The default foot-centred disk is unchanged by looking around. Ignore eye
  // movement while the whole disk is safely inside the 13m eye-fade start.
  const eyeMatters=policy.forwardOffsetM!==0||Math.hypot(eye[0]-footXYZ[0],eye[1]-footXYZ[1],eye[2]-footXYZ[2])+policy.radiusM>policy.maxEyeDistanceM-2;
  const key=JSON.stringify([enabled,footXYZ,eyeMatters?eye:null]);
  if(key!==lastKey){
   const choice=enabled?selectBermuda(field.nearby(bermudaSelectionCenter(footXYZ,eye,policy.forwardOffsetM),policy.radiusM),footXYZ,policy,eye):{selected:[],triangles:0,candidatesWithinRadius:0,effectiveRadiusM:policy.radiusM};
   for(const b of batches){b.grassCount=0;const center=choice.selectionCenterXYZ||footXYZ;b.object.boundingSphere=new THREE.Sphere(new THREE.Vector3(center[0],BERMUDA_LIMITS.groundY+BERMUDA_LIMITS.groundClearanceM+.045,center[2]),choice.effectiveRadiusM+.11);}
   for(const q of choice.selected){const b=batches[q.placement.variant],p=q.placement.worldPositionXYZ,yaw=q.placement.yawYRadians,f=q.fade,c=Math.cos(yaw)*f,s=Math.sin(yaw)*f;
    matrix.set(c,0,s,p[0],0,f,0,p[1],-s,0,c,p[2],0,0,0,1).multiply(b.sourceMatrix);b.object.setMatrixAt(b.grassCount++,matrix);}
   for(const b of batches)if(b.grassCount)b.object.instanceMatrix.needsUpdate=true;
   lastStats={instances:choice.selected.length,triangles:choice.triangles,drawCalls:batches.filter(b=>b.grassCount).length,candidatesWithinRadius:choice.candidatesWithinRadius,effectiveRadiusM:choice.effectiveRadiusM,selectionCenterXYZ:choice.selectionCenterXYZ,radiusM:policy.radiusM,eyeLimitM:policy.maxEyeDistanceM,mobile:policy.mobile};lastChoice=choice;lastKey=key;
  }
  for(const b of batches){b.object.count=b.grassCount;b.object.visible=enabled&&b.grassCount>0;b.members[0].visible=b.object.visible;b.selection=b.object.visible?'0':'';}
  root.visible=enabled;return{...lastStats};
 }
 return{root,records,batches,geometrySet,materialSet,textureSet,update,getStats:()=>({...lastStats}),policy,field,sources,getSelection:()=>lastChoice,
  stats:{sourcePrototypes:4,sourceMeshes:4,renderObjects:4,instancedBatches:4,geometryCount:4,materials:materialSet.size,textures:textureSet.size,sourceVertices:[...geometrySet].reduce((n,g)=>n+g.attributes.position.count,0),sourceTriangles:56,maxInstances:policy.instanceCap,maxTriangles:policy.triangleBudget,generatedOnDemand:true}};
}
/** Call before the existing overlay's validateResources / lighting installation.
 * The original opaque full-leaf layer and its r19 selection remain intact.
 * The normal overlay releasePrepared owns the merged resource sets once.
 */
export function combineBermudaWithGroundcover(base,bermuda){
 if(!base?.update||!bermuda?.update||base.bermuda)throw Error('Combine one Bermuda layer with one near-groundcover prepared layer.');
 base.root.add(bermuda.root);let stats={};
 const result={...base,records:[...base.records,...bermuda.records],batches:[...base.batches,...bermuda.batches],
  geometrySet:new Set([...base.geometrySet,...bermuda.geometrySet]),materialSet:new Set([...base.materialSet,...bermuda.materialSet]),textureSet:new Set([...base.textureSet,...bermuda.textureSet]),
  policy:{...base.policy,radiusM:Math.max(base.policy.radiusM,bermuda.policy.radiusM)},bermuda,
  update:(foot,enabled=true,view)=>{const a=base.update(foot,enabled),b=bermuda.update(foot,enabled,view);stats={...a,instances:a.instances+b.instances,triangles:a.triangles+b.triangles,drawCalls:a.drawCalls+b.drawCalls,nearLeafInstances:a.instances,nearLeafTriangles:a.triangles,bermudaInstances:b.instances,bermudaTriangles:b.triangles,bermudaEffectiveRadiusM:b.effectiveRadiusM,bermudaDrawCalls:b.drawCalls};return{...stats};},getStats:()=>({...stats})};
 result.stats={...base.stats,renderObjects:result.batches.length,instancedBatches:result.batches.length,geometryCount:result.geometrySet.size,materials:result.materialSet.size,textures:result.textureSet.size,maxInstances:base.stats.maxInstances+bermuda.stats.maxInstances,maxTriangles:base.stats.maxTriangles+bermuda.stats.maxTriangles};return result;
}
