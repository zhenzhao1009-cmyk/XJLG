// Optional local shrub hulls. Apply only after a successful visible patch draw.
// World XZ rings are already campus-rotated; never re-rotate or close a parcel.
export const SHRUB_COLLISION_GROUP='local-shrubs-ground39';
export function shrubObstaclesFromContract(contract,expectedSHA){
 if(contract?.schemaVersion!==1||contract.revision!=='ground39-local-shrubs'||contract.sourceGLBSHA256!==expectedSHA||!Array.isArray(contract.obstacles)||contract.obstacles.length!==30)throw Error('Shrub navigation contract mismatch.');
 const ids=new Set();
 return contract.obstacles.map(source=>{
  if(!/^ground39-shrub-\d+$/.test(source.id)||ids.has(source.id)||!Number.isFinite(source.minY)||!Number.isFinite(source.maxY)||source.maxY<=source.minY||!Array.isArray(source.polygons)||source.polygons.length!==1)throw Error('Invalid shrub obstacle.');
  ids.add(source.id);let minX=Infinity,minZ=Infinity,maxX=-Infinity,maxZ=-Infinity;
  const polygons=source.polygons.map(polygon=>{
   if(!Array.isArray(polygon)||!polygon.length)throw Error('Shrub polygon has no rings.');
   return polygon.map(ring=>{
    if(!Array.isArray(ring)||ring.length<4||ring.some(p=>!Array.isArray(p)||p.length!==2||!p.every(Number.isFinite)))throw Error('Invalid shrub hull ring.');
    const result=ring.map(([x,z])=>{minX=Math.min(minX,x);minZ=Math.min(minZ,z);maxX=Math.max(maxX,x);maxZ=Math.max(maxZ,z);return[x,z];});
    const a=result[0],b=result.at(-1);if(a[0]!==b[0]||a[1]!==b[1])result.push([...a]);
    if(Math.abs(result.reduce((area,p,i)=>{const q=result[(i+1)%result.length];return area+p[0]*q[1]-q[0]*p[1];},0))<1e-8)throw Error('Degenerate shrub hull.');return result;
   });
  });
  return {...source,polygons,bounds:[minX,minZ,maxX,maxZ],height:source.maxY,collisionGroup:SHRUB_COLLISION_GROUP};
 });
}
export function replaceShrubObstacles(nav,obstacles){
 if(!nav||!Array.isArray(nav.obstacles)||!Array.isArray(obstacles)||obstacles.some(o=>o.collisionGroup!==SHRUB_COLLISION_GROUP))throw Error('Invalid shrub obstacle update.');
 nav.obstacles=[...nav.obstacles.filter(o=>o.collisionGroup!==SHRUB_COLLISION_GROUP),...obstacles];return obstacles.length;
}
export function removeShrubObstacles(nav){return replaceShrubObstacles(nav,[]);}
