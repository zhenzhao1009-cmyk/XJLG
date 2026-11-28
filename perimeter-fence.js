import {createGroundSampler} from './ground.js?v=20261015-g36-r16-stadium';
const attempts=new WeakMap(),fid=m=>m.featureId??m.extras?.featureId;
export const PERIMETER_NAMESPACE='perimeter-fence';
const LEGACY='xjit-legacy-perimeter-stroke',EPS=.001;
const digest=async buffer=>Array.from(new Uint8Array(await globalThis.crypto.subtle.digest('SHA-256',buffer)),v=>v.toString(16).padStart(2,'0')).join('');
function polygons(input){
 if(!Array.isArray(input)||!input.length)throw Error('Perimeter polygons are missing');
 return input.map(p=>{if(!Array.isArray(p)||!p.length)throw Error('Perimeter rings are missing');return p.map(r=>{
  if(!Array.isArray(r)||r.length<4||r.some(v=>!Array.isArray(v)||v.length!==2||!v.every(Number.isFinite))||r[0].some((v,i)=>v!==r.at(-1)[i])||Math.abs(r.slice(1).reduce((a,v,i)=>a+r[i][0]*v[1]-v[0]*r[i][1],0))<1e-8)throw Error('Perimeter polygon is invalid');
  return r.map(v=>[...v]);
 });});
}
export function validatePerimeterNavigation(source){
 if(source?.schemaVersion!=='xjit.perimeter.navigation.v1'||source.namespace!==PERIMETER_NAMESPACE||source.obstacles?.length!==27)throw Error('Perimeter navigation mapping is invalid');
 const boundary=polygons(source.navigationBoundary),seen=new Set();
 const obstacles=source.obstacles.map(o=>{
  if(!/^perimeter-fence-\d{3}$/.test(o.id)||seen.has(o.id)||!(o.height>0))throw Error('Perimeter obstacle namespace is invalid');seen.add(o.id);
  const shape=polygons(o.polygons),points=shape.flat(2),bounds=[Math.min(...points.map(p=>p[0])),Math.min(...points.map(p=>p[1])),Math.max(...points.map(p=>p[0])),Math.max(...points.map(p=>p[1]))];
  if(o.bounds?.length!==4||bounds.some((v,i)=>!Number.isFinite(o.bounds[i])||Math.abs(v-o.bounds[i])>EPS))throw Error('Perimeter obstacle bounds are invalid');
  return {...o,polygons:shape,bounds,collisionGroup:PERIMETER_NAMESPACE};
 });
 if(source.gates?.length!==2||!['south-main','east-main'].every(id=>source.gates.some(g=>g.id===id&&g.widthM>2)))throw Error('Perimeter gates are missing');
 return {boundary,obstacles};
}
// Existing raw renderer exposes material, decoded counts and world bounds.
// Match all of them uniquely; do not hide a material, terrain layer or node class.
export function findLegacyPerimeterStroke(renderer,contract){
 const c=contract?.retireOldStroke;
 if(c?.nodeIndex!==0||c.meshIndex!==0||c.nodeName!=='Boundary line'||c.meshName!=='Boundary line mesh'||c.primitiveCount!==1||c.materialName!=='Limestone'||c.positionAccessorCount!==504||c.indexAccessorCount!==756||contract.hideCoreFeatureIds?.length!==1||contract.hideCoreFeatureIds[0]!==LEGACY||contract.expectedCorePrimitiveCounts?.[LEGACY]!==1)throw Error('Legacy perimeter exact signature is missing');
 const matches=renderer.meshes.filter(m=>!fid(m)&&m.name===c.materialName&&m.count===c.indexAccessorCount&&m.fitPositions?.length===c.positionAccessorCount*3&&m.indexData?.length===c.indexAccessorCount&&['min','max'].every(k=>m.bounds?.[k]?.length===3&&m.bounds[k].every((v,i)=>Math.abs(v-c.worldBounds?.[k]?.[i])<=EPS)));
 if(matches.length!==1)throw Error('Legacy perimeter stroke did not match uniquely');return matches[0];
}
// All state changes, ground refresh and navigation replacement share one sync
// transaction. Failed network/parse/GPU allocation never opens missing terrain.
export function installPerimeter(renderer,nav,buffer,contract,navigation,{onRollback}={}){
 const next=validatePerimeterNavigation(navigation),original=findLegacyPerimeterStroke(renderer,contract),addedIDs=contract.addedFeatureIds;
 if(!Array.isArray(nav?.obstacles)||nav.obstacles.some(o=>o.collisionGroup===PERIMETER_NAMESPACE)||buffer.byteLength!==contract.geometry?.bytes||contract.geometry.textures!==0||addedIDs?.length!==9||new Set(addedIDs).size!==9||addedIDs.some(id=>!id.startsWith('xjit-perimeter-')&&id!=='xjit-campus-visible-perimeter-fence')||renderer.meshes.some(m=>addedIDs.includes(fid(m))))throw Error('Perimeter installation contract is invalid or already installed');
 const before=renderer.meshes.slice(),camera=renderer.camera,walkCamera=renderer.walkCamera,originalCount=original.count,originalFeature=original.featureId,originalExtras=original.extras;
 const keys=['bounds','triangles','span','shadowAnchor','shadowCenter','shadowRange','lightVP','shadowDirty'],state=Object.fromEntries(keys.map(k=>[k,renderer[k]]));
 const ids=renderer.ids.slice(),idIndex=new Map(renderer.idIndex),hiddenLayers=new Set(renderer.hiddenLayers),buildingBounds=new Map([...renderer.buildingBounds].map(([id,b])=>[id,{min:[...b.min],max:[...b.max]}]));
 const oldBoundary=nav.boundary,oldNavigationBoundary=nav.navigationBoundary,oldObstacles=nav.obstacles,oldPerimeter=nav.perimeterFence;
 let added=[],committed=false,active=true;
 const restoreNavigation=()=>{nav.boundary=oldBoundary;nav.navigationBoundary=oldNavigationBoundary;nav.obstacles=nav.obstacles.filter(o=>o.collisionGroup!==PERIMETER_NAMESPACE);if(oldPerimeter===undefined)delete nav.perimeterFence;else nav.perimeterFence=oldPerimeter;};
 const restoreStroke=()=>{original.count=originalCount;original.featureId=originalFeature;original.extras=originalExtras;};
 try{
  renderer.parse(buffer,{append:true});added=renderer.meshes.slice(before.length);
  if(added.length!==10||added.some(m=>!addedIDs.includes(fid(m))||!m.positions||!m.normals||m.count<=0||(m.indexData&&!m.index)||renderer.hiddenLayers.has(m.layer))||addedIDs.some(id=>added.filter(m=>fid(m)===id).length!==contract.expectedAddedPrimitiveCounts?.[id])||contract.walkSurfaceFeatureIds?.length!==8||contract.walkSurfaceFeatureIds.some(id=>!added.some(m=>fid(m)===id&&m.category==='road'))||renderer.gl.isContextLost?.()||(renderer.gl.getError&&renderer.gl.getError()!==0))throw Error('Perimeter geometry/GPU validation failed');
  original.featureId=LEGACY;original.extras={...original.extras,featureId:LEGACY};original.count=0;
  renderer.camera=camera;renderer.walkCamera=walkCamera;renderer.setupLight();renderer.shadowDirty=true;
  const groundSampler=createGroundSampler(renderer);
  // Every promised route must have actual decoded low terrain, not fallback Y=0.
  if(contract.navigationQA?.routes?.length!==7)throw Error('Perimeter source routes are missing');
  for(const route of contract.navigationQA.routes){const points=route.worldXZ;for(let j=1;j<points.length;j++){const a=points[j-1],b=points[j],steps=Math.ceil(Math.hypot(b[0]-a[0],b[1]-a[1])/2);for(let i=0;i<=steps;i++)if(!Number.isFinite(groundSampler(a[0]+(b[0]-a[0])*i/steps,a[1]+(b[1]-a[1])*i/steps,NaN)))throw Error('Perimeter route is missing rendered ground');}}
  nav.boundary=next.boundary;nav.navigationBoundary=next.boundary;nav.obstacles=[...oldObstacles,...next.obstacles];nav.perimeterFence={namespace:PERIMETER_NAMESPACE,geometrySHA256:contract.geometry.sha256,gates:navigation.gates};committed=true;
  const baseDraw=renderer.drawMesh,addedSet=new Set(added);
  const rollback=error=>{
   if(!active)return;active=false;
   // Do not roll back other optional layers added after this transaction.
   added.forEach(m=>{m.count=0;});restoreStroke();restoreNavigation();renderer.shadowDirty=true;
   if(renderer.drawMesh===guardedDraw)renderer.drawMesh=baseDraw;
   try{onRollback?.(error,createGroundSampler(renderer));}catch(callbackError){console.warn('Perimeter rollback callback failed',callbackError);}
  };
  function guardedDraw(mesh,program){
   if(!addedSet.has(mesh))return baseDraw.call(this,mesh,program);
   if(!active||mesh.count===0)return;
   try{if(this.gl.isContextLost?.())throw Error('Perimeter WebGL context lost');const result=baseDraw.call(this,mesh,program);if(this.gl.getError&&this.gl.getError()!==0)throw Error('Perimeter draw failed');return result;}catch(error){rollback(error);}
  }
  renderer.drawMesh=guardedDraw;
  return {addedPrimitives:added.length,perimeterObstacles:next.obstacles.length,retiredPrimitives:1,geometrySHA256:contract.geometry.sha256,groundSampler,rollback};
 }catch(error){
  for(const m of renderer.meshes.slice(before.length))for(const k of ['positions','normals','index'])if(m[k])renderer.gl.deleteBuffer(m[k]);
  renderer.meshes.splice(0,renderer.meshes.length,...before);restoreStroke();if(committed){restoreNavigation();nav.obstacles=oldObstacles;}
  renderer.ids=ids;renderer.idIndex=idIndex;renderer.hiddenLayers=hiddenLayers;renderer.buildingBounds=buildingBounds;Object.assign(renderer,state);throw error;
 }finally{renderer.camera=camera;renderer.walkCamera=walkCamera;}
}
export function loadPerimeterOnce(renderer,url,{nav,contract,navigationURL,expectedGeometrySHA,expectedNavigationSHA,fetchImpl=fetch,onRollback}={}){
 if(attempts.has(renderer))return attempts.get(renderer);
 const attempt=(async()=>{
  if(contract?.geometry?.sha256!==expectedGeometrySHA||contract?.navigationAsset?.sha256!==expectedNavigationSHA||![expectedGeometrySHA,expectedNavigationSHA].every(s=>/^[a-f0-9]{64}$/.test(s||'')))throw Error('Perimeter verified asset mapping is unavailable');
  const read=async(url,spec)=>{const response=await fetchImpl(url);if(!response.ok)throw Error(`Perimeter asset unavailable (${response.status})`);const buffer=await response.arrayBuffer();if(buffer.byteLength!==spec.bytes||await digest(buffer)!==spec.sha256)throw Error('Perimeter asset checksum mismatch');return buffer;};
  const [buffer,navBytes]=await Promise.all([read(url,contract.geometry),read(navigationURL,contract.navigationAsset)]);
  return installPerimeter(renderer,nav,buffer,contract,JSON.parse(new TextDecoder().decode(navBytes)),{onRollback});
 })();attempts.set(renderer,attempt);return attempt;
}
