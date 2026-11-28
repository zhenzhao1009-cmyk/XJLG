// Model-authored polygons only. All exterior and interior rings survive intact.
// Install only after the corresponding verified raw geometry is available.
const pair=p=>Array.isArray(p)&&p.length===2&&p.every(Number.isFinite);
const xyz=p=>Array.isArray(p)&&p.length===3&&p.every(Number.isFinite);
const ids=(value,label)=>{if(!Array.isArray(value)||value.some(id=>typeof id!=='string'||!id)||new Set(value).size!==value.length)throw Error(`Invalid ${label}`);return value;};
export function checkedLakesidePolygons(input,label){
 if(!Array.isArray(input)||!input.length)throw Error(`${label}: polygons missing`);
 return input.map(polygon=>{
  if(!Array.isArray(polygon)||!polygon.length)throw Error(`${label}: rings missing`);
  return polygon.map(ring=>{
   if(!Array.isArray(ring)||ring.length<4||ring.some(p=>!pair(p))||ring[0][0]!==ring.at(-1)[0]||ring[0][1]!==ring.at(-1)[1])throw Error(`${label}: rings must be finite and closed`);
   const area=ring.slice(1).reduce((a,p,i)=>a+ring[i][0]*p[1]-p[0]*ring[i][1],0);
   if(Math.abs(area)<1e-8)throw Error(`${label}: degenerate ring`);
   return ring.map(p=>[...p]);
  });
 });
}
const boundsOf=polygons=>{const points=polygons.flat(2);return[Math.min(...points.map(p=>p[0])),Math.min(...points.map(p=>p[1])),Math.max(...points.map(p=>p[0])),Math.max(...points.map(p=>p[1]))];};
function checkedFeatures(input,label,namespace){
 if(!Array.isArray(input))throw Error(`${label}: feature list missing`);
 ids(input.map(item=>item.id),`${label} feature IDs`);
 return input.map(item=>{
  const polygons=checkedLakesidePolygons(item.polygons,label),bounds=boundsOf(polygons);
  if(item.bounds&&(!Array.isArray(item.bounds)||item.bounds.length!==4||item.bounds.some((v,i)=>!Number.isFinite(v)||Math.abs(v-bounds[i])>1e-4)))throw Error(`${label}: polygon bounds mismatch`);
  return {...item,polygons,bounds,collisionGroup:namespace};
 });
}
export function validateLakesideNavigation(source){
 if(source?.schemaVersion!==1||typeof source.namespace!=='string'||!source.namespace||typeof source.revision!=='string'||!source.revision)throw Error('Lakeside navigation identity is missing');
 const namespace=source.namespace,obstacles=checkedFeatures(source.obstacles||[],'Lakeside obstacles',namespace),crossings=checkedFeatures(source.walkableCrossings||[],'Lakeside crossings',namespace),roads=checkedFeatures(source.roads||[],'Lakeside roads',namespace);
 for(const o of obstacles)if(!Number.isFinite(o.height)||o.height<=0)throw Error('Lakeside obstacle height is missing');
 for(const crossing of crossings)if(crossing.heightFromGeometry!==true||typeof crossing.sourceFeatureId!=='string')throw Error('Lakeside crossings require their exact rendered height source');
 const narrowSections=checkedFeatures(source.narrowSections||[],'Narrow passages',namespace);
 const replaceObstacleIds=ids(source.replaceObstacleIds||[],'replaced obstacle IDs'),replaceCrossingIds=ids(source.replaceCrossingIds||[],'replaced crossing IDs');
 const testPaths=(source.testPaths||[]).map(path=>{
  if(typeof path.id!=='string')throw Error('Lakeside route witness ID is invalid');
  if(path.points){if(!Array.isArray(path.points)||path.points.length<2||path.points.some(p=>!xyz(p)))throw Error('Lakeside XYZ route witness is invalid');return {...path,points:path.points.map(p=>[...p])};}
  if(!Array.isArray(path.worldXZ)||path.worldXZ.length<2||path.worldXZ.some(p=>!pair(p)))throw Error('Lakeside world-XZ route witness is invalid');
  return {...path,worldXZ:path.worldXZ.map(p=>[...p])};
 });
 return {...source,obstacles,crossings,roads,narrowSections,replaceObstacleIds,replaceCrossingIds,testPaths};
}
export function installLakesideNavigation(nav,contract){
 const state=validateLakesideNavigation(contract);
 if(!nav||!Array.isArray(nav.obstacles)||!Array.isArray(nav.walkableCrossings))throw Error('Base campus navigation is not initialized');
 // Removing all of a namespace is safe only for a previously installed version
 // of this exact feature. Other model namespaces require explicit exact IDs.
 const old=nav.lakesideWalkway;
 const belongs=item=>item.collisionGroup===state.namespace||(old&&item.collisionGroup===old.namespace&&old.namespace===state.namespace);
 const remaining=nav.obstacles.filter(item=>!belongs(item)&&!state.replaceObstacleIds.includes(item.id));
 const crossings=nav.walkableCrossings.filter(item=>!belongs(item)&&!state.replaceCrossingIds.includes(item.id));
 if(state.obstacles.some(item=>remaining.some(existing=>existing.id===item.id))||state.crossings.some(item=>crossings.some(existing=>existing.id===item.id)))throw Error('Lakeside navigation IDs collide with an unrelated feature');
 const previous={obstacles:nav.obstacles,walkableCrossings:nav.walkableCrossings,lakesideWalkway:nav.lakesideWalkway};
 nav.obstacles=[...remaining,...state.obstacles];nav.walkableCrossings=[...crossings,...state.crossings];nav.lakesideWalkway=state;
 return {state,rollback(){Object.assign(nav,previous);}};
}
