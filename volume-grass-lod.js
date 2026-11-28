/** Dense fixed-world grass roots, selected by the ACTUAL shared camera frustum.
 * All source LODs retain all 18 leaves and the same footprint/root. Only curve
 * tessellation changes. No nearest-N root dropping or camera-relative reseed.
 */
import {inspectVolumeGrassSource,createVolumeGrassField,installVolumeGrassCutoff} from './volume-grass-core.js?v=20261015-r26-grassblend';
const xyz=p=>(Array.isArray(p)||ArrayBuffer.isView(p))&&p.length===3&&[...p].every(Number.isFinite);
const matrix16=m=>(Array.isArray(m)||ArrayBuffer.isView(m))&&m.length===16&&[...m].every(Number.isFinite);
const smooth=t=>{t=Math.max(0,Math.min(1,t));return t*t*(3-2*t);};
const mats=m=>Array.isArray(m)?m:[m];
export const VOLUME_GRASS_OPTIONS=Object.freeze({radiusM:12,thresholdsM:Object.freeze([3,6]),lightThresholdsM:Object.freeze([2.2,5]),highThresholdsM:Object.freeze([3,6]),hysteresisM:.12,cellM:.2,fadeStartM:11.2,frustumGuardM:.4,lightTriangleBudget:350000,highTriangleBudget:600000,hardTriangleBudget:900000,instanceCap:12288,budgetRestoreRatio:.8,budgetRestoreDelayMs:400});
/** Disjoint source cells are contained in an R+sqrt(2)*c disk. */
export function maximumDiskCellInstances(radiusM,cellM){return Math.min((Math.ceil(2*radiusM/cellM)+1)**2,Math.ceil(Math.PI*(radiusM/cellM+Math.SQRT2)**2));}
export function volumeGrassLODPolicy(families,options={}){
 const o={...VOLUME_GRASS_OPTIONS,...options},triangleBudget=o.triangleBudget??o.lightTriangleBudget,maximumTriangleBudget=o.hardTriangleBudget,count=families[0]?.lods?.length;
 if(![o.radiusM,o.cellM,triangleBudget,o.lightTriangleBudget,o.highTriangleBudget,maximumTriangleBudget,o.instanceCap].every(v=>Number.isFinite(v)&&v>0)||o.radiusM>16||o.cellM<.12||maximumTriangleBudget>1000000||Math.max(triangleBudget,o.lightTriangleBudget,o.highTriangleBudget)>maximumTriangleBudget||o.instanceCap>32768||!Number.isInteger(o.instanceCap)||!Number.isFinite(o.hysteresisM)||o.hysteresisM<0||o.hysteresisM>.5||!Number.isFinite(o.frustumGuardM)||o.frustumGuardM<0||o.frustumGuardM>1||o.fadeStartM<0||o.fadeStartM>=o.radiusM)throw Error('Invalid dense view-grass policy.');
 if(!count||families.some(f=>f.lods.length!==count||f.lods.some(l=>l.leaves!==18))||o.thresholdsM.length!==count-1||o.thresholdsM.some((r,i)=>!Number.isFinite(r)||r<=0||r+o.hysteresisM>=o.radiusM||(i&&r<=o.thresholdsM[i-1]+o.hysteresisM*2)))throw Error('Every full-footprint LOD must retain all 18 leaves and ordered camera-distance tiers.');
 const costs=families.map(f=>f.lods.map(l=>l.triangles));if(costs.some(c=>c.some((v,i)=>!Number.isInteger(v)||v<=0||(i&&v>c[i-1]))))throw Error('Full-footprint LOD costs must be positive and non-increasing.');
 const boundInstances=maximumDiskCellInstances(o.radiusM,o.cellM),minimumCoverageCost=Math.max(...costs.map(c=>c.at(-1))),minimumCoverageTriangleBound=boundInstances*minimumCoverageCost;
 if(boundInstances>o.instanceCap||minimumCoverageTriangleBound>maximumTriangleBudget)throw Error('The complete fixed root field at its cheapest FULL-18-leaf LOD exceeds the explicit HARD cap; reject instead of dropping visible roots.');
 for(const tiers of [o.lightThresholdsM,o.highThresholdsM])if(!Array.isArray(tiers)||tiers.length!==count-1||tiers.some((r,i)=>!Number.isFinite(r)||r<=0||r+o.hysteresisM>=o.radiusM||(i&&r<=tiers[i-1]+o.hysteresisM*2)))throw Error('Invalid light/high camera-distance tiers.');
 if(!Number.isFinite(o.budgetRestoreRatio)||o.budgetRestoreRatio<=0||o.budgetRestoreRatio>=1||!Number.isFinite(o.budgetRestoreDelayMs)||o.budgetRestoreDelayMs<0)throw Error('Invalid geometry-budget hysteresis.');
 const boundaryClearanceM=o.boundaryClearanceM??.08,groundY=o.groundY??.068,maxCachedCells=o.maxCachedCells??16384;
 if(!Number.isFinite(boundaryClearanceM)||boundaryClearanceM<0||!Number.isFinite(groundY)||!Number.isInteger(maxCachedCells)||maxCachedCells<1||maxCachedCells>100000)throw Error('Invalid shared field contract.');
 return{...o,triangleBudget,maximumTriangleBudget,fixedTriangleBudget:options.triangleBudget,thresholdsM:[...o.thresholdsM],densityPerM2:1/o.cellM**2,boundInstances,minimumCoverageCost,minimumCoverageTriangleBound,boundaryClearanceM,groundY,maxCachedCells,bands:[{id:'full-footprint-world-roots',index:0,radiusM:o.radiusM,cellM:o.cellM,seed:o.seed??173,allowed:families}]};
}
export function volumeGrassFrustum(matrix){
 if(!matrix16(matrix))throw Error('Dense grass requires the actual finite 16-value view-projection matrix.');const m=matrix,planes=[];
 for(const [axis,sign]of [[0,1],[0,-1],[1,1],[1,-1],[2,1],[2,-1]]){const p=[m[3]+sign*m[axis],m[7]+sign*m[4+axis],m[11]+sign*m[8+axis],m[15]+sign*m[12+axis]],n=Math.hypot(p[0],p[1],p[2]);if(n<1e-12)throw Error('Degenerate grass camera frustum.');planes.push(p.map(v=>v/n));}return planes;
}
export function volumeGrassSphereVisible(center,radius,planes,guard=0){return planes.every(p=>p[0]*center[0]+p[1]*center[1]+p[2]*center[2]+p[3]>=-radius-guard);}
/** Cell-level culling avoids hashing/allocating the camera's entire back disk.
 * It is conservative for the complete maximum-height/full-footprint family.
 */
export function visibleVolumeGrassCandidates(field,eye,families,policy,planes){
 const p=field.worldToSite(eye),band=policy.bands[0],halfDiagonal=policy.cellM/Math.SQRT2,maxHeight=Math.max(...families.map(f=>f.heightM)),maxRadius=Math.max(...families.map(f=>f.radiusM)),cellSphere=halfDiagonal+Math.hypot(maxRadius,maxHeight/2),out=[];let inspectedCells=0,frustumCells=0;
 for(let z=Math.floor((p[1]-policy.radiusM)/policy.cellM);z<=Math.floor((p[1]+policy.radiusM)/policy.cellM);z++)for(let x=Math.floor((p[0]-policy.radiusM)/policy.cellM);x<=Math.floor((p[0]+policy.radiusM)/policy.cellM);x++){
  const site=[(x+.5)*policy.cellM,(z+.5)*policy.cellM];if(Math.hypot(site[0]-p[0],site[1]-p[1])>policy.radiusM+halfDiagonal)continue;inspectedCells++;const world=field.siteToWorld(site);world[1]+=maxHeight/2;if(!volumeGrassSphereVisible(world,cellSphere,planes,policy.frustumGuardM))continue;frustumCells++;const point=field.cell(band,x,z);if(point)out.push(point);
 }return{candidates:out,inspectedCells,frustumCells};
}
export function chooseVolumeGrassLOD(distanceM,previous,policy){
 const last=policy.thresholdsM.length;if(!Number.isInteger(previous)||previous<0||previous>last){const index=policy.thresholdsM.findIndex(r=>distanceM<=r);return index<0?last:index;}
 let level=previous;while(level<last&&distanceM>policy.thresholdsM[level]+policy.hysteresisM)level++;while(level>0&&distanceM<policy.thresholdsM[level-1]-policy.hysteresisM)level--;return level;
}
/** Geometry quality is the only budget valve. Whole-root coverage never changes
 * with budget pressure. Upgrade recovery needs 20% headroom for 400ms, using the
 * existing render calls' clock; no timer/RAF is installed here.
 */
export function volumeGrassBudgetBias(costs,policy,state,nowMs){
 if(costs.at(-1)>policy.hardTriangleBudget)throw Error('Minimum full-18-leaf visible coverage exceeded its proved HARD budget.');
 let required=0;while(required<costs.length-1&&costs[required]>policy.triangleBudget)required++;
 let bias=Math.min(state.bias??0,costs.length-1);if(required>bias){bias=required;state.restoreSince=null;}else if(bias>0&&costs[bias-1]<=policy.triangleBudget*policy.budgetRestoreRatio){state.restoreSince??=nowMs;if(nowMs-state.restoreSince>=policy.budgetRestoreDelayMs){bias--;state.restoreSince=null;}}else state.restoreSince=null;
 state.bias=bias;return bias;
}
export function selectVolumeGrassLOD(candidates,eye,families,policy,previousLODs,planes,budgetState,nowMs){
 if(!xyz(eye))throw Error('Dense grass requires actual camera eye XYZ.');const selected=[],nextLODs=new Map(),levelCount=families[0].lods.length,costs=Array(levelCount).fill(0);let viewRejected=0;
 for(const placement of candidates){const p=placement.worldPositionXYZ,family=families[placement.variant],distanceM=Math.hypot(p[0]-eye[0],p[2]-eye[2]);if(distanceM>=policy.radiusM)continue;
  if(!volumeGrassSphereVisible([p[0],p[1]+family.heightM/2,p[2]],Math.hypot(family.radiusM,family.heightM/2),planes,policy.frustumGuardM)){viewRejected++;continue;}
  const requestedLOD=chooseVolumeGrassLOD(distanceM,previousLODs.get(placement.id),policy),fade=1-smooth((distanceM-policy.fadeStartM)/(policy.radiusM-policy.fadeStartM));nextLODs.set(placement.id,requestedLOD);selected.push({placement,requestedLOD,distanceM,fade});for(let bias=0;bias<levelCount;bias++)costs[bias]+=family.lods[Math.min(levelCount-1,requestedLOD+bias)].triangles;
 }
 if(selected.length>policy.boundInstances||selected.length>policy.instanceCap)throw Error('Dense grass exceeded the proved stable-root count.');const budgetBias=volumeGrassBudgetBias(costs,policy,budgetState,nowMs),lodStats=Array.from({length:levelCount},(_,lod)=>({lod,instances:0,triangles:0}));
 for(const q of selected){q.lod=Math.min(levelCount-1,q.requestedLOD+budgetBias);const source=families[q.placement.variant].lods[q.lod];q.sourceIndex=source.index;lodStats[q.lod].instances++;lodStats[q.lod].triangles+=source.triangles;}
 return{selected,triangles:costs[budgetBias],lodStats,nextLODs,budgetBias,costsByBias:costs,viewRejected,effectiveRadiusM:policy.radiusM,candidatesWithinRadius:selected.length};
}
export function createVolumeGrassLODPrepared({THREE,gltf,contract,families:inputFamilies,options={}}){
 if(!Array.isArray(inputFamilies)||!inputFamilies.length||new Set(inputFamilies.map(f=>f.id)).size!==inputFamilies.length)throw Error('Explicit unique whole-leaf families are required.');
 const flattened=[];for(let familyIndex=0;familyIndex<inputFamilies.length;familyIndex++){const f=inputFamilies[familyIndex];if(!f.id||!xyz(f.anchor)||!xyz(f.displayOffset)||!Array.isArray(f.lods)||!f.lods.length)throw Error('Every family needs an explicit common anchor/display offset and LODs.');const anchorWorldXYZ=f.anchor.map((v,i)=>v+f.displayOffset[i]);
  f.lods.forEach((lod,lodIndex)=>flattened.push({...lod,id:f.id+':lod'+lodIndex,nodeNames:lod.nodeNames??[lod.nodeName],familyIndex,lodIndex,anchorWorldXYZ,dimensionToleranceM:options.dimensionToleranceM??.00001,textureDimensions:options.textureDimensions??{map:[2048,2048],normalMap:[2048,2048],roughnessMap:[2048,2048]}}));
 }
 const sources=inspectVolumeGrassSource(THREE,gltf,flattened,options.maxAttributes??8),families=inputFamilies.map((f,index)=>{const lods=sources.filter(s=>s.familyIndex===index);return{...f,index,weight:f.weight??1,lods,radiusM:Math.max(...lods.map(l=>l.radiusM)),heightM:Math.max(...lods.map(l=>l.heightM))};});
 const policy=volumeGrassLODPolicy(families,options),field=createVolumeGrassField(contract,families,policy),root=new THREE.Group();root.name='Shared-root curved whole-leaf grass LOD';
 const records=[],batches=[],geometrySet=new Set(),materialSet=new Set(),textureSet=new Set(),footUniform={value:new THREE.Vector3()},batchMap=new Map(),fadeBand={fadeStartM:policy.fadeStartM,radiusM:policy.radiusM};
 gltf.scene.traverse(o=>{if(o.isMesh){geometrySet.add(o.geometry);for(const m of mats(o.material)){materialSet.add(m);for(const t of Object.values(m))if(t?.isTexture)textureSet.add(t);}}});
 for(const source of sources){const group=[];for(const part of source.parts){const materials=mats(part.src.material).map(m=>{const clone=m.clone();clone.onBeforeCompile=m.onBeforeCompile;clone.customProgramCacheKey=m.customProgramCacheKey;installVolumeGrassCutoff(clone,{THREE,rootLocal:part.rootLocal,band:fadeBand,footUniform});materialSet.add(clone);return clone;}),material=Array.isArray(part.src.material)?materials:materials[0],object=new THREE.InstancedMesh(part.src.geometry,material,policy.boundInstances);
   object.name=source.id+':primitive'+group.length;object.count=0;object.visible=false;object.matrixAutoUpdate=false;object.castShadow=false;object.receiveShadow=false;object.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
   const record={name:object.name,prototypeId:source.id,geometry:part.src.geometry,material,matrix:part.sourceMatrix.clone(),sphere:part.sphere,data:{category:options.category||'landscape',layer:options.layer||'illustrative-grass-flower-season',sourceLayer:options.sourceLayer||'illustrative-flowerground'},sourceVisible:true,nearOnly:true,maxDistance:policy.radiusM,visible:false};
   const batch={object,members:[record],selection:null,sourceMatrix:part.sourceMatrix,variant:source.index,sourceIndex:source.index,family:source.familyIndex,lod:source.lodIndex,grassCount:0,triangleCost:part.triangleCost,drawCalls:part.drawCalls};root.add(object);records.push(record);batches.push(batch);group.push(batch);
  }batchMap.set(source.index,group);
 }
 const placementMatrix=new THREE.Matrix4(),matrix=new THREE.Matrix4();let previousLODs=new Map(),lastKey=null,lastSelection=null,budgetState={bias:0,restoreSince:null},lastStats={instances:0,triangles:0,drawCalls:0,effectiveRadiusM:policy.radiusM};
 function update(foot,enabled=true,viewState){
  if(!xyz(foot))throw Error('Dense grass needs finite player foot XYZ.');const view=viewState??options.getViewState?.()??{},eye=xyz(view.eye)?view.eye:foot,active=!!enabled&&view.lowPower!==true&&view.quality!=='low'&&view.seasonEnabled!==false&&matrix16(view.viewProjection),nowMs=Number.isFinite(view.nowMs)?view.nowMs:(globalThis.performance?.now()??Date.now());
  const activeBudget=policy.fixedTriangleBudget??(view.quality==='high'?policy.highTriangleBudget:policy.lightTriangleBudget),activeThresholds=view.quality==='high'?policy.highThresholdsM:policy.lightThresholdsM,selectionPolicy={...policy,thresholdsM:activeThresholds,triangleBudget:activeBudget};
  const key=JSON.stringify([active,activeBudget,eye,active?view.viewProjection:null]);footUniform.value.fromArray(eye);
  if(key!==lastKey||budgetState.restoreSince!==null){
   let choice,candidateStats={inspectedCells:0,frustumCells:0};
   if(active){const planes=volumeGrassFrustum(view.viewProjection),visible=visibleVolumeGrassCandidates(field,eye,families,policy,planes);candidateStats={inspectedCells:visible.inspectedCells,frustumCells:visible.frustumCells};choice=selectVolumeGrassLOD(visible.candidates,eye,families,selectionPolicy,previousLODs,planes,budgetState,nowMs);}
   else{choice={selected:[],triangles:0,lodStats:[],nextLODs:new Map(),budgetBias:0,costsByBias:[],effectiveRadiusM:policy.radiusM};budgetState={bias:0,restoreSince:null};}
   previousLODs=choice.nextLODs;
   for(const batch of batches){batch.grassCount=0;const source=sources[batch.sourceIndex];batch.object.boundingSphere=new THREE.Sphere(new THREE.Vector3(eye[0],policy.groundY+source.heightM/2,eye[2]),Math.hypot(policy.radiusM+source.radiusM,source.heightM/2));}
   for(const q of choice.selected){const point=q.placement.worldPositionXYZ,yaw=q.placement.yawYRadians,c=Math.cos(yaw),s=Math.sin(yaw);placementMatrix.set(c,0,s,point[0],0,1,0,point[1],-s,0,c,point[2],0,0,0,1);for(const batch of batchMap.get(q.sourceIndex)){matrix.copy(placementMatrix).multiply(batch.sourceMatrix);batch.object.setMatrixAt(batch.grassCount++,matrix);}}
   for(const batch of batches)if(batch.grassCount)batch.object.instanceMatrix.needsUpdate=true;
   lastSelection=choice;lastStats={instances:choice.selected.length,triangles:choice.triangles,drawCalls:batches.reduce((n,b)=>n+(b.grassCount?b.drawCalls:0),0),effectiveRadiusM:policy.radiusM,lodStats:choice.lodStats,budgetBias:choice.budgetBias,costsByBias:choice.costsByBias,densityPerM2:policy.densityPerM2,cellM:policy.cellM,cameraXYZ:[...eye],sourceScalePreserved:true,allLODsRetain18Leaves:true,triangleBudget:activeBudget,quality:view.quality??'light',thresholdsM:[...activeThresholds],hardTriangleBudget:policy.hardTriangleBudget,exceedsSoftBudget:choice.triangles>activeBudget,minimumCoverageTriangleBound:policy.minimumCoverageTriangleBound,boundInstances:policy.boundInstances,...candidateStats};lastKey=key;
  }
  for(const batch of batches){batch.object.count=batch.grassCount;batch.object.visible=active&&batch.grassCount>0;batch.members[0].visible=batch.object.visible;batch.selection=batch.object.visible?'0':'';}root.visible=active;return{...lastStats};
 }
 return{root,records,batches,geometrySet,materialSet,textureSet,field,policy,sources,families,update,getStats:()=>({...lastStats}),getSelection:()=>lastSelection,
  stats:{sourcePrototypes:sources.length,sourceMeshes:sources.reduce((n,s)=>n+s.parts.length,0),renderObjects:batches.length,instancedBatches:batches.length,geometryCount:geometrySet.size,materials:materialSet.size,textures:textureSet.size,sourceTriangles:sources.reduce((n,s)=>n+s.triangles,0),maxInstances:policy.boundInstances,maxTriangles:policy.maximumTriangleBudget,requestedRadiusM:policy.radiusM,maxVertexAttributes:Math.max(...sources.flatMap(s=>s.parts.map(p=>p.attributes))),sourceScalePreserved:true,oneLODPerRoot:true,allLODsRetain18Leaves:true,cameraVisibleRoots:true}};
}
