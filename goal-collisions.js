// Use the source's actual 3D sloping rear net. Restrict its projection to a
// standing visitor's vertical band so the open mouth is not sealed by roof
// space above the person's head. The bicycle uses the same conservative band.
export function obstaclesFromGoalContract(contract,personHeightM=1.85){
 if(contract?.schema!=='xjit-open-mouth-goal-collision-v1'||!Array.isArray(contract.goals))throw Error('Unsupported goal collision contract');
 const obstacles=[];
 function add(id,ring,height){
  if(ring.length<3)return;
  ring=ring.map(p=>[...p]);ring.push([...ring[0]]);
  obstacles.push({id,collisionGroup:'stadium-goals',height,polygons:[[ring]],bounds:[Math.min(...ring.map(p=>p[0])),Math.min(...ring.map(p=>p[1])),Math.max(...ring.map(p=>p[0])),Math.max(...ring.map(p=>p[1]))]});
 }
 function clipY(points,y,below){
  const out=[];for(let i=0;i<points.length;i++){
   const a=points[i],b=points[(i+1)%points.length],ina=below?a[1]<=y:a[1]>=y,inb=below?b[1]<=y:b[1]>=y;
   if(ina)out.push(a);if(ina!==inb){const t=(y-a[1])/(b[1]-a[1]);out.push(a.map((n,k)=>n+(b[k]-n)*t));}
  }return out;
 }
 for(const goal of contract.goals){
  if(goal.frontMouthOpen!==true||goal.netPanels?.length!==3||goal.frontPosts?.length!==2)throw Error('Goal must have an open mouth, three nets and two posts');
  const feet=goal.frontMouthCenterWorldXYZ[1],top=feet+personHeightM;
  for(const post of goal.frontPosts){
   const [x,z]=post.horizontalCenterWorldXZ,r=post.radiusM/Math.cos(Math.PI/16);
   add(post.id,Array.from({length:16},(_,i)=>[x+Math.cos(i*Math.PI/8)*r,z+Math.sin(i*Math.PI/8)*r]),post.verticalExtentWorldY[1]);
  }
  for(const panel of goal.netPanels){
   const vertices=panel.verticesWorldXYZ;
   if(vertices.some(p=>p.length!==3||p.some(n=>!Number.isFinite(n))))throw Error('Non-finite goal net panel');
   const points=clipY(clipY(vertices,feet,false),top,true);if(!points.length)continue;
   if(panel.name==='back'){
    // Source back is a planar convex quadrilateral; clipped XZ remains convex.
    add(`${goal.goalId}-back-net`,points.map(p=>[p[0],p[2]]),Math.max(...vertices.map(p=>p[1])));
   }else{
    let a=points[0],b=points[0],best=0;for(const x of points)for(const z of points){const d=(x[0]-z[0])**2+(x[2]-z[2])**2;if(d>best){best=d;a=x;b=z;}}
    const length=Math.sqrt(best);if(length<.001)throw Error('Degenerate side net');
    const radius=Math.max(.03,(panel.thicknessM||.014)/2),dx=(b[0]-a[0])/length*radius,dz=(b[2]-a[2])/length*radius;
    add(`${goal.goalId}-${panel.name}-net`,[[a[0]-dx-dz,a[2]-dz+dx],[b[0]+dx-dz,b[2]+dz+dx],[b[0]+dx+dz,b[2]+dz-dx],[a[0]-dx+dz,a[2]-dz-dx]],Math.max(...vertices.map(p=>p[1])));
   }
  }
 }
 return obstacles;
}
export function installGoalContract(nav,contract){
 const obstacles=obstaclesFromGoalContract(contract);
 nav.obstacles=[...(nav.obstacles||[]).filter(o=>o.collisionGroup!=='stadium-goals'),...obstacles];
 return obstacles;
}
