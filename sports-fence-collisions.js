// Only the cut polylines are barriers. Never close a parcel/enclosure polygon:
// the source deliberately omits the five access openings from these segments.
export const SPORTS_FENCE_GROUP='west-sports-fences';
// Same conservative standing-height band as the independent football goals.
// Both walking and cycling consume the existing shared 2D navigation polygons.
export const SPORTS_PERSON_HEIGHT_M=1.85;
export function obstaclesFromSportsFenceContract(contract,{personHeightM=SPORTS_PERSON_HEIGHT_M}={}){
 const version=contract?.schema;
 if(!['xjit.west-sports-navigation.v1','xjit.west-sports-navigation.v2'].includes(version)||!Array.isArray(contract.fences)||!Array.isArray(contract.gates))throw Error('Unsupported sports fence navigation contract');
 const v2=version==='xjit.west-sports-navigation.v2',obstacles=[];
 if(!(personHeightM>0&&Number.isFinite(personHeightM)))throw Error('Invalid sports visitor height');
 const validPoint=p=>Array.isArray(p)&&p.length===2&&p.every(Number.isFinite);
 const validExtent=c=>Number.isFinite(c.minWorldY)&&Number.isFinite(c.maxWorldY)&&c.maxWorldY>c.minWorldY;
 const segmentRing=(a,b,radius)=>{
  const length=Math.hypot(b[0]-a[0],b[1]-a[1]);
  if(length<.001)throw Error('Degenerate sports fence or equipment segment');
  const dx=(b[0]-a[0])/length*radius,dz=(b[1]-a[1])/length*radius;
  // Square caps cover each post's nominal radius without joining gate ends.
  return [[a[0]-dx-dz,a[1]-dz+dx],[b[0]+dx-dz,b[1]+dz+dx],[b[0]+dx+dz,b[1]+dz-dx],[a[0]-dx+dz,a[1]-dz-dx]];
 };
 const add=(id,ring,height,extra={})=>{
  ring=ring.map(p=>[...p]);ring.push([...ring[0]]);
  obstacles.push({id,collisionGroup:SPORTS_FENCE_GROUP,height,polygons:[[ring]],bounds:[Math.min(...ring.map(p=>p[0])),Math.min(...ring.map(p=>p[1])),Math.max(...ring.map(p=>p[0])),Math.max(...ring.map(p=>p[1]))],...extra});
 };
 for(const fence of contract.fences){
  const radius=fence.barrierRadiusM??contract.segmentColliderRadiusM,height=v2?fence.maxWorldY:contract.fenceHeightEstimateM;
  if(!(height>0&&Number.isFinite(height))||(v2&&!validExtent(fence)))throw Error('Invalid sports fence height');
  if(!fence.id||!Array.isArray(fence.fencePolylinesWorldXZ)||!(radius>0&&Number.isFinite(radius)))throw Error('Invalid sports fence');
  for(const [lineIndex,line] of fence.fencePolylinesWorldXZ.entries()){
   if(!Array.isArray(line)||line.length<2||line.some(p=>!validPoint(p)))throw Error('Invalid sports fence points');
   for(let i=1;i<line.length;i++){
    add(`${fence.id}-segment-${lineIndex}-${i-1}`,segmentRing(line[i-1],line[i],radius),height);
   }
  }
 }
 if(v2){
  const feet=contract.walkingGroundYEstimateM,top=feet+personHeightM;
  if(!Number.isFinite(feet)||!Array.isArray(contract.equipmentColliders))throw Error('Invalid sports equipment body-height contract');
  const ids=new Set();
  for(const c of contract.equipmentColliders){
   if(!c.id||ids.has(c.id)||!validExtent(c))throw Error('Invalid sports equipment identity or height');ids.add(c.id);
   const radius=c.radiusM;
   // Validate even omitted overhead shapes, so a bad contract fails atomically.
   if(c.shape==='circle'){
    if(!validPoint(c.centerWorldXZ)||!(radius>0&&Number.isFinite(radius)))throw Error('Invalid sports equipment circle');
   }else if(c.shape==='segment'){
    if(!Array.isArray(c.polylineWorldXZ)||c.polylineWorldXZ.length<2||c.polylineWorldXZ.some(p=>!validPoint(p))||!(radius>0&&Number.isFinite(radius)))throw Error('Invalid sports equipment segment');
    if(c.endpointHeightsM!==undefined&&(!Array.isArray(c.endpointHeightsM)||c.endpointHeightsM.length!==c.polylineWorldXZ.length||c.endpointHeightsM.some(y=>!Number.isFinite(y))))throw Error('Invalid sports equipment endpoint heights');
    for(let i=1;i<c.polylineWorldXZ.length;i++)segmentRing(c.polylineWorldXZ[i-1],c.polylineWorldXZ[i],radius);
   }else if(c.shape==='polygon'){
    const ring=c.polygonWorldXZ;
    if(!Array.isArray(ring)||ring.length<3||ring.some(p=>!validPoint(p))||Math.abs(ring.reduce((area,p,i)=>{const q=ring[(i+1)%ring.length];return area+p[0]*q[1]-q[0]*p[1];},0))<1e-8)throw Error('Invalid sports equipment polygon');
   }else throw Error('Unsupported sports equipment shape');
   // Do not flatten baskets, backboards or support arms onto the ground.
   if(c.minWorldY>=top||c.maxWorldY<=feet)continue;
   const extra={equipmentId:c.id,equipmentRole:c.role,minWorldY:c.minWorldY,maxWorldY:c.maxWorldY};
   if(c.shape==='circle'){
    const [x,z]=c.centerWorldXZ,r=radius/Math.cos(Math.PI/16);
    add(c.id,Array.from({length:16},(_,i)=>[x+Math.cos(i*Math.PI/8)*r,z+Math.sin(i*Math.PI/8)*r]),c.maxWorldY,extra);
   }else if(c.shape==='polygon')add(c.id,c.polygonWorldXZ,c.maxWorldY,extra);
   else for(let i=1;i<c.polylineWorldXZ.length;i++){
    let a=c.polylineWorldXZ[i-1],b=c.polylineWorldXZ[i];
    // If a sloped brace ever enters the body band, project only its clipped
    // part. The frozen ground35 braces are entirely overhead and skipped above.
    if(c.endpointHeightsM){
     const y=c.endpointHeightsM[i-1],dy=c.endpointHeightsM[i]-y;
     if(Math.abs(dy)<1e-9){if(y+radius<=feet||y-radius>=top)continue;}
     else{
      const ts=[(feet-radius-y)/dy,(top+radius-y)/dy].sort((x,y)=>x-y),lo=Math.max(0,ts[0]),hi=Math.min(1,ts[1]);
      if(hi<=lo)continue;const start=a,end=b;
      a=start.map((n,k)=>n+(end[k]-n)*lo);b=start.map((n,k)=>n+(end[k]-n)*hi);
      if(Math.hypot(b[0]-a[0],b[1]-a[1])<.001)continue;
     }
    }
    add(c.polylineWorldXZ.length===2?c.id:`${c.id}-segment-${i-1}`,segmentRing(a,b,radius),c.maxWorldY,extra);
   }
  }
 }
 if(new Set(obstacles.map(o=>o.id)).size!==obstacles.length)throw Error('Duplicate sports obstacle identity');
 return obstacles;
}
