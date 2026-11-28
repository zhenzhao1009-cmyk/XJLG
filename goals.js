import {obstaclesFromGoalContract} from './goal-collisions.js?v=20261015-g31-r12-goals';
export const STADIUM_LEGACY_FEATURE_IDS=Object.freeze(["xjit-west-stadium-ground", "xjit-west-north_penalty_area_lines", "xjit-west-south_penalty_area_lines", "xjit-west-north_penalty_arc", "xjit-west-south_penalty_arc", "xjit-west-north_goal_area_lines", "xjit-west-south_goal_area_lines"]);
const NEW_SURFACE_IDS=Object.freeze(["xjit-west-stadium-track-retained-ground36", "xjit-west-stadium-turf-ground36", "xjit-west-stadium-playing-lines-ground36"]);
const attempts=new WeakMap();
// Call immediately after the core parse, before ANY optional overlays append.
// Hold the actual old mesh references: the new surfaces intentionally reuse IDs.
export function captureCoreStadiumSurfaces(renderer){
 return renderer.meshes.filter(m=>STADIUM_LEGACY_FEATURE_IDS.includes(m.featureId??m.extras?.featureId));
}
export function loadGoalsOnce(renderer,url,{nav,collisionURL,expectedGeometrySHA,coreSurfaces}={}){
 if(attempts.has(renderer))return attempts.get(renderer);
 const attempt=(async()=>{
  if(!nav||!collisionURL||!/^[a-f0-9]{64}$/.test(expectedGeometrySHA||''))throw Error('Stadium mapping unavailable');
  if(!Array.isArray(coreSurfaces)||!coreSurfaces.length||STADIUM_LEGACY_FEATURE_IDS.some(id=>!coreSurfaces.some(m=>(m.featureId??m.extras?.featureId)===id)))throw Error('Expected all seven original stadium feature groups');
  const [response,collisionResponse]=await Promise.all([fetch(url),fetch(collisionURL)]);
  if(!response.ok||!collisionResponse.ok)throw Error(`Stadium assets unavailable (${response.status}/${collisionResponse.status})`);
  const [buffer,contract]=await Promise.all([response.arrayBuffer(),collisionResponse.json()]);
  if(contract.geometrySHA256!==expectedGeometrySHA)throw Error('Stadium geometry/navigation versions do not match');
  const digest=await globalThis.crypto.subtle.digest('SHA-256',buffer);
  const actualSHA=Array.from(new Uint8Array(digest),v=>v.toString(16).padStart(2,'0')).join('');
  if(actualSHA!==expectedGeometrySHA)throw Error('Stadium geometry checksum does not match navigation');
  const obstacles=obstaclesFromGoalContract(contract);
  if(coreSurfaces.some(m=>!renderer.meshes.includes(m)))throw Error('Original stadium surfaces are no longer in the renderer');
  if(renderer.meshes.some(m=>NEW_SURFACE_IDS.includes(m.featureId??m.extras?.featureId))||(nav.obstacles||[]).some(o=>o.collisionGroup==='stadium-goals'))throw Error('Stadium geometry already installed; use a fresh page to replace it');
  // No await inside this transaction: other optional loaders cannot interleave.
  const beforeMeshes=renderer.meshes.slice(),counts=coreSurfaces.map(m=>m.count),camera=renderer.camera,walkCamera=renderer.walkCamera;
  const keys=['bounds','triangles','span','shadowAnchor','shadowCenter','shadowRange','lightVP','shadowDirty'];
  const state=Object.fromEntries(keys.map(key=>[key,renderer[key]]));
  const ids=renderer.ids.slice(),idIndex=new Map(renderer.idIndex),hiddenLayers=new Set(renderer.hiddenLayers);
  const buildingBounds=new Map([...renderer.buildingBounds].map(([id,b])=>[id,{min:[...b.min],max:[...b.max]}]));
  try{
   for(const mesh of coreSurfaces)mesh.count=0;
   const stats=renderer.parse(buffer,{append:true});
   const appended=renderer.meshes.slice(beforeMeshes.length);
   if(!appended.length||NEW_SURFACE_IDS.some(id=>!appended.some(m=>(m.featureId??m.extras?.featureId)===id&&m.count>0)))throw Error('Stadium overlay surfaces missing');
   renderer.camera=camera;renderer.walkCamera=walkCamera;renderer.setupLight();
   // Only replace goal collisions. r15 courts/fences and original navigation remain.
   nav.obstacles=[...(nav.obstacles||[]).filter(o=>o.collisionGroup!=='stadium-goals'),...obstacles];
   return {...stats,goalCollisionObstacles:obstacles.length,hiddenCoreStadiumSurfaces:coreSurfaces.length,geometrySHA256:actualSHA};
  }catch(error){
   for(const mesh of renderer.meshes.slice(beforeMeshes.length))for(const key of ['positions','normals','index'])if(mesh[key])renderer.gl.deleteBuffer(mesh[key]);
   renderer.meshes.splice(0,renderer.meshes.length,...beforeMeshes);
   coreSurfaces.forEach((mesh,i)=>{mesh.count=counts[i];});
   renderer.ids=ids;renderer.idIndex=idIndex;renderer.buildingBounds=buildingBounds;renderer.hiddenLayers=hiddenLayers;
   Object.assign(renderer,state);throw error;
  }finally{renderer.camera=camera;renderer.walkCamera=walkCamera;}
 })();
 attempts.set(renderer,attempt);return attempt;
}
