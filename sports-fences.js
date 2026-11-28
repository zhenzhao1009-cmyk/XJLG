import {obstaclesFromSportsFenceContract,SPORTS_FENCE_GROUP} from './sports-fence-collisions.js?v=20261015-g35-r15-courts';
export const SPORTS_SOURCE_FEATURE_IDS=Object.freeze(['xjit-west-badminton_zone','xjit-west-basketball_zone']);
const attempts=new WeakMap();
// Call immediately after the core parse, before ANY optional overlays append.
// Hold the actual old mesh references: the new surfaces intentionally reuse IDs.
export function captureCoreSportsSurfaces(renderer){
 return renderer.meshes.filter(m=>SPORTS_SOURCE_FEATURE_IDS.includes(m.featureId??m.extras?.featureId));
}
export function loadSportsFencesOnce(renderer,url,{nav,collisionURL,expectedGeometrySHA,coreSurfaces}={}){
 if(attempts.has(renderer))return attempts.get(renderer);
 const attempt=(async()=>{
  if(!nav||!collisionURL||!/^[a-f0-9]{64}$/.test(expectedGeometrySHA||''))throw Error('Sports fence mapping unavailable');
  if(!Array.isArray(coreSurfaces)||coreSurfaces.length!==2||SPORTS_SOURCE_FEATURE_IDS.some(id=>coreSurfaces.filter(m=>(m.featureId??m.extras?.featureId)===id).length!==1))throw Error('Expected the two original core sports parcel surfaces');
  const [response,collisionResponse]=await Promise.all([fetch(url),fetch(collisionURL)]);
  if(!response.ok||!collisionResponse.ok)throw Error(`Sports fence assets unavailable (${response.status}/${collisionResponse.status})`);
  const [buffer,contract]=await Promise.all([response.arrayBuffer(),collisionResponse.json()]);
  if(contract.sourceGLBSHA256!==expectedGeometrySHA)throw Error('Sports fence geometry/navigation versions do not match');
  const digest=await globalThis.crypto.subtle.digest('SHA-256',buffer);
  const actualSHA=Array.from(new Uint8Array(digest),v=>v.toString(16).padStart(2,'0')).join('');
  if(actualSHA!==expectedGeometrySHA)throw Error('Sports fence geometry checksum does not match navigation');
  const obstacles=obstaclesFromSportsFenceContract(contract);
  if(coreSurfaces.some(m=>!renderer.meshes.includes(m)))throw Error('Original sports surfaces are no longer in the renderer');
  if(renderer.meshes.some(m=>!coreSurfaces.includes(m)&&SPORTS_SOURCE_FEATURE_IDS.includes(m.featureId??m.extras?.featureId)))throw Error('Sports geometry already installed; use a fresh page to replace it');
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
   if(!appended.length||SPORTS_SOURCE_FEATURE_IDS.some(id=>appended.filter(m=>(m.featureId??m.extras?.featureId)===id).length!==1))throw Error('Sports overlay surfaces missing or duplicated');
   renderer.camera=camera;renderer.walkCamera=walkCamera;renderer.setupLight();
   const equipment=obstacles.filter(o=>o.equipmentId),installedEquipment=new Set(equipment.map(o=>o.equipmentId));
   // Replace only this sports collision group. Keep every other obstacle object
   // unchanged, including all 30 collision pieces of r12's six football goals.
   nav.obstacles=[...(nav.obstacles||[]).filter(o=>o.collisionGroup!==SPORTS_FENCE_GROUP),...obstacles];
   return {...stats,sportsFenceObstacles:obstacles.length-equipment.length,sportsEquipmentObstacles:equipment.length,sportsCollisionObstacles:obstacles.length,sportsEquipmentSkipped:(contract.equipmentColliders||[]).length-installedEquipment.size,hiddenCoreSportsSurfaces:coreSurfaces.length,geometrySHA256:actualSHA};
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
