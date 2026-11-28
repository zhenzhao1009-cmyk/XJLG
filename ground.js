// Sample only low, already-rendered model surfaces. These are display elevations,
// not surveyed terrain, real-world routes, or a stair/navigation mesh.
export function createGroundSampler(renderer){
 const physicalFallbackLayers=new Set(['ground24-texture-fallback-asphalt','ground24-texture-fallback-grass']);
 const cell=24,grid=new Map(),global=[],triangles=[];
 for(const mesh of renderer.meshes){if(mesh.count===0||(renderer.hiddenLayers.has(mesh.layer)&&!physicalFallbackLayers.has(mesh.layer))||['illustrative-lotus-season','illustrative-flowerground'].includes(mesh.layer)||mesh.water||['avatar','landscaping','residential','academic','unverified','road-marking'].includes(mesh.category))continue;const p=mesh.fitPositions,idx=mesh.indexData;if(!p)continue;const count=idx?idx.length:p.length/3;
  for(let k=0;k<count;k+=3){const a=(idx?idx[k]:k)*3,b=(idx?idx[k+1]:k+1)*3,c=(idx?idx[k+2]:k+2)*3;const ax=p[a],ay=p[a+1],az=p[a+2],bx=p[b],by=p[b+1],bz=p[b+2],cx=p[c],cy=p[c+1],cz=p[c+2];if(Math.max(ay,by,cy)>1.35||Math.min(ay,by,cy)<-.15)continue;const den=(bz-cz)*(ax-cx)+(cx-bx)*(az-cz);if(Math.abs(den)<.00001)continue;const minX=Math.min(ax,bx,cx),maxX=Math.max(ax,bx,cx),minZ=Math.min(az,bz,cz),maxZ=Math.max(az,bz,cz);const t=[ax,az,bx,bz,cx,cz,ay,by,cy,den,minX,maxX,minZ,maxZ];triangles.push(t);const x0=Math.floor(minX/cell),x1=Math.floor(maxX/cell),z0=Math.floor(minZ/cell),z1=Math.floor(maxZ/cell);if((x1-x0+1)*(z1-z0+1)>200){global.push(t);continue;}for(let x=x0;x<=x1;x++)for(let z=z0;z<=z1;z++){const key=x+':'+z;if(!grid.has(key))grid.set(key,[]);grid.get(key).push(t);}
  }
 }
 const sample=(x,z,fallback=0)=>{let y=-Infinity;const candidates=global.concat(grid.get(Math.floor(x/cell)+':'+Math.floor(z/cell))||[]);for(const t of candidates){if(x<t[10]-.001||x>t[11]+.001||z<t[12]-.001||z>t[13]+.001)continue;const u=((t[3]-t[5])*(x-t[4])+(t[4]-t[2])*(z-t[5]))/t[9],v=((t[5]-t[1])*(x-t[4])+(t[0]-t[4])*(z-t[5]))/t[9],w=1-u-v;if(u>=-.0001&&v>=-.0001&&w>=-.0001)y=Math.max(y,u*t[6]+v*t[7]+w*t[8]);}return Number.isFinite(y)?y:fallback;};sample.stats={triangles:triangles.length,cells:grid.size,global:global.length};return sample;
}
