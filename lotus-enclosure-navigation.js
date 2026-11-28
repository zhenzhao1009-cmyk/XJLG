import {blocked,inPolygon,nearPolygon,segmentDistance} from './navigation.js?v=20261015-g22-r4';

// Coordinates come only from the model contract. No source-site rotation,
// guessed fence rectangle, or generic exterior-ground fallback is permitted.
export const LOTUS_ENCLOSURE_GROUP='ground43-separate-parcels-open-paths';
const REQUIRED_SOURCE_HANDLES=['35FB','35FE','3611','50E'];
const EPS=.015, finitePair=p=>Array.isArray(p)&&p.length===2&&p.every(Number.isFinite);
const same=(a,b)=>a[0]===b[0]&&a[1]===b[1];
function checkedPolygons(input,label){
 if(!Array.isArray(input)||!input.length)throw Error(`${label}: missing polygons`);
 return input.map(polygon=>{
  if(!Array.isArray(polygon)||!polygon.length)throw Error(`${label}: missing rings`);
  return polygon.map(ring=>{
   if(!Array.isArray(ring)||ring.length<4||ring.some(p=>!finitePair(p))||!same(ring[0],ring.at(-1)))throw Error(`${label}: rings must be finite and explicitly closed`);
   if(Math.abs(ring.slice(1).reduce((area,p,i)=>area+ring[i][0]*p[1]-p[0]*ring[i][1],0))<1e-7)throw Error(`${label}: degenerate ring`);
   return ring.map(p=>[...p]);
  });
 });
}
function boundsOf(polygons){const points=polygons.flat(2);return[Math.min(...points.map(p=>p[0])),Math.min(...points.map(p=>p[1])),Math.max(...points.map(p=>p[0])),Math.max(...points.map(p=>p[1]))];}
export function validateLotusNavigationContract(contract){
 if(contract?.schemaVersion!==1||contract.revision!==LOTUS_ENCLOSURE_GROUP||!Array.isArray(contract.obstacles)||contract.obstacles.length!==4)throw Error('Lotus separated-boundary navigation contract mismatch');
 const seen=new Set(),obstacles=contract.obstacles.map(source=>{
  const polygons=checkedPolygons(source.polygons,'Source enclosure');
  if(typeof source.id!=='string'||!REQUIRED_SOURCE_HANDLES.includes(source.sourceHandle)||seen.has(source.sourceHandle)||polygons.length!==1||polygons[0].length!==1||!Number.isFinite(source.height)||source.height<=0)throw Error('Each pond and lawn requires its own source polygon');
  seen.add(source.sourceHandle);
  const bounds=boundsOf(polygons);
  if(!Array.isArray(source.bounds)||source.bounds.length!==4||!source.bounds.every(Number.isFinite)||bounds.some((v,i)=>Math.abs(v-source.bounds[i])>1e-5))throw Error('Enclosure bounds do not match its polygon');
  return {...source,polygons,bounds,collisionGroup:LOTUS_ENCLOSURE_GROUP};
 });
 const roads=(contract.safeRoadPolygons||[]).map(road=>{
  if(typeof road.id!=='string'||typeof road.sourceFeatureId!=='string')throw Error('Safe road source is missing');
  return {...road,polygons:checkedPolygons(road.polygons,'Safe road')};
 });
 const requiredRoads=['xjit-axis-north-west','xjit-axis-north-east','source-gap-grass-northpool','source-gap-north-middle','source-gap-middle-south'];
 if(new Set(roads.map(road=>road.sourceFeatureId)).size!==roads.length||requiredRoads.some(id=>!roads.some(road=>road.sourceFeatureId===id)))throw Error('Both side roads and all three internal source paths are required');
 const safePoints=(contract.safeRoadPoints||[]).map(point=>{
  if(!Array.isArray(point.position)||point.position.length!==3||!point.position.every(Number.isFinite)||!roads.some(road=>road.sourceFeatureId===point.sourceFeatureId))throw Error('Invalid source-road safe point');
  return {...point,position:[...point.position]};
 });
 return {revision:contract.revision,sourceGLBSHA256:contract.sourceGLBSHA256,obstacles,roads,safePoints};
}
export function installLotusEnclosure(nav,contract){
 const state=validateLotusNavigationContract(contract);
 if(!nav||!Array.isArray(nav.obstacles))throw Error('Campus navigation must be initialized first');
 const replaced=new Set(['ground42-restricted-lotus-lawn',...(contract.replaceObstacleIds||[])]);
 nav.obstacles=[...nav.obstacles.filter(o=>o.collisionGroup!==LOTUS_ENCLOSURE_GROUP&&o.collisionGroup!=='ground42b-lotus-lawn-enclosure'&&!replaced.has(o.id)),...state.obstacles];
 nav.lotusEnclosure=state;
 return state;
}
export function inLotusEnclosure(x,z,nav,radius=.5){
 if(!Number.isFinite(x)||!Number.isFinite(z))return false;
 return (nav?.lotusEnclosure?.obstacles||[]).some(o=>x>=o.bounds[0]-radius&&z>=o.bounds[1]-radius&&x<=o.bounds[2]+radius&&z<=o.bounds[3]+radius&&o.polygons.some(p=>nearPolygon(x,z,p,radius)));
}
// A full body disk, not just a centre or a handful of angular samples. This
// deliberately requires one source polygon to contain it (conservative at
// road joins); it cannot put a rider's edge into water, grass, or outside campus.
export function diskInPolygon(x,z,polygon,radius){
 return inPolygon(x,z,polygon)&&polygon.every(ring=>ring.slice(1).every((b,i)=>segmentDistance(x,z,ring[i],b)>=radius));
}
export function isLegalLotusRoadPosition(x,z,nav,radius=.6){
 const state=nav?.lotusEnclosure;
 return !!state&&Number.isFinite(radius)&&radius>=0&&!blocked(x,z,nav,radius)&&(!nav.boundary?.length||nav.boundary.some(p=>diskInPolygon(x,z,p,radius)))&&state.roads.some(road=>road.polygons.some(p=>diskInPolygon(x,z,p,radius)));
}
function project(x,z,a,b){const dx=b[0]-a[0],dz=b[1]-a[1],l=dx*dx+dz*dz,t=l?Math.max(0,Math.min(1,((x-a[0])*dx+(z-a[1])*dz)/l)):0;return[a[0]+t*dx,a[1]+t*dz];}
function offsetCandidates(x,z,ring,radius){
 const out=[],lines=[];
 for(let i=1;i<ring.length;i++){
  const a=ring[i-1],b=ring[i],dx=b[0]-a[0],dz=b[1]-a[1],length=Math.hypot(dx,dz);if(length<1e-8)continue;
  const n=[-dz/length*radius,dx/length*radius];
  for(const sign of [-1,1]){
   const start=[a[0]+n[0]*sign,a[1]+n[1]*sign],end=[b[0]+n[0]*sign,b[1]+n[1]*sign];out.push(project(x,z,start,end),start,end);lines.push({a:start,b:end,index:i,sign});
  }
  // Concave vertices produce a circular erosion arc. Its closest point to
  // the requested destination is along the vertex-to-destination direction.
  const distance=Math.hypot(x-a[0],z-a[1]);if(distance>0)out.push([a[0]+(x-a[0])/distance*radius,a[1]+(z-a[1])/distance*radius]);
 }
 // Convex erosion corners are intersections of adjacent offset edge lines.
 for(const line of lines)for(const next of lines){
  if(line.sign!==next.sign||next.index!==(line.index%(ring.length-1))+1)continue;
  const a=line.a,b=line.b,c=next.a,d=next.b,ux=b[0]-a[0],uz=b[1]-a[1],vx=d[0]-c[0],vz=d[1]-c[1],den=ux*vz-uz*vx;if(Math.abs(den)<1e-10)continue;
  const t=((c[0]-a[0])*vz-(c[1]-a[1])*vx)/den;out.push([a[0]+t*ux,a[1]+t*uz]);
 }
 return out;
}
export function nearestLegalLotusRoad(position,nav,radius=.6){
 if(!Array.isArray(position)||position.length!==3||!position.every(Number.isFinite)||!Number.isFinite(radius)||radius<0||!nav?.lotusEnclosure)return null;
 const [x,y,z]=position,state=nav.lotusEnclosure,candidates=[[x,z]];
 for(const road of state.roads)for(const polygon of road.polygons)for(const ring of polygon)candidates.push(...offsetCandidates(x,z,ring,radius+EPS));
 for(const point of state.safePoints)candidates.push([point.position[0],point.position[2]]);
 let best=null,bestDistance=Infinity;
 for(const point of candidates){const distance=Math.hypot(point[0]-x,point[1]-z);if(distance>=bestDistance||!isLegalLotusRoadPosition(point[0],point[1],nav,radius))continue;best=point;bestDistance=distance;}
 return best?{position:[best[0],y,best[1]],distance:bestDistance,redirected:bestDistance>1e-6,reason:'lotus-enclosure'}:null;
}
// Only this enclosure is redirected. Existing water/building/campus-boundary
// rejections retain their original semantics at all unrelated destinations.
export function resolveLotusDestination(position,nav,radius=.6){
 if(!Array.isArray(position)||position.length!==3||!position.every(Number.isFinite))return null;
 if(inLotusEnclosure(position[0],position[2],nav,radius))return nearestLegalLotusRoad(position,nav,radius);
 return blocked(position[0],position[2],nav,radius)?null:{position:[...position],redirected:false,distance:0};
}
export function relocateLotusLandmarks(nav,radius=1.3){
 let changed=0;
 for(const place of nav.landmarks||[]){
  if(!place.position||!inLotusEnclosure(place.position[0],place.position[2],nav,radius))continue;
  const resolved=nearestLegalLotusRoad(place.position,nav,radius);if(!resolved)throw Error(`No safe source-road viewpoint for ${place.id}`);
  place.position=resolved.position;place.selectionNote='Source-road viewpoint; separate pond and lawn boundaries remain restricted, and intervening source paths remain open.';changed++;
 }
 return changed;
}
