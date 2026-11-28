import {installGrassDistanceTransition} from './grass-distance-transition.js?v=20261015-r26-grassblend';
/** r25: fixed site tiles cover the complete checked 50E polygon. Camera frustum
 * alone controls far visibility. Edge geometry is clipped exactly (including
 * holes) before upload. No nearest-N, distance disc, BLEND or new loop. r26 adds world-fixed complementary MASK.
 */
import {validateVolumeGrassBoundary,volumeHash,inspectVolumeGrassSource} from './volume-grass-core.js?v=20261015-r26-grassblend';
import {volumeGrassFrustum} from './volume-grass-lod.js?v=20261015-r26-grassblend';
export const FULLVIEW_GRASS_OPTIONS=Object.freeze({tileM:2,groundY:.068,seed:691,maxTiles:4096,maxProxyTriangles:220000,maxBoundaryVertices:180000});
const xyz=p=>(Array.isArray(p)||ArrayBuffer.isView(p))&&p.length===3&&[...p].every(Number.isFinite);
const matrix16=m=>(Array.isArray(m)||ArrayBuffer.isView(m))&&m.length===16&&[...m].every(Number.isFinite);
const cross=(a,b,p)=>(b[0]-a[0])*(p[1]-a[1])-(b[1]-a[1])*(p[0]-a[0]);
const polygonArea=p=>Math.abs(p.reduce((n,a,i)=>{const b=p[(i+1)%p.length];return n+a[0]*b[1]-a[1]*b[0];},0))/2;
const materialList=m=>Array.isArray(m)?m:[m];
const DATA={category:'landscape',layer:'illustrative-grass-flower-season',sourceLayer:'illustrative-flowerground'};
function clipPolygon(input,triangle,getXY,lerp){let out=input;for(let e=0;e<3&&out.length;e++){const a=triangle[e],b=triangle[(e+1)%3],old=out;out=[];let prev=old.at(-1),dp=cross(a,b,getXY(prev));for(const cur of old){const dc=cross(a,b,getXY(cur)),pi=dp>=-1e-9,ci=dc>=-1e-9;if(pi!==ci){const t=dp/(dp-dc);out.push(lerp(prev,cur,t));}if(ci)out.push(cur);prev=cur;dp=dc;}}return out;}
const lerp2=(a,b,t)=>a.map((v,i)=>v+(b[i]-v)*t);
export function fullViewGrassBoxVisible(bounds,planes){return planes.every(p=>p[0]*(p[0]>=0?bounds.max[0]:bounds.min[0])+p[1]*(p[1]>=0?bounds.max[1]:bounds.min[1])+p[2]*(p[2]>=0?bounds.max[2]:bounds.min[2])+p[3]>=0);}
export function triangulateFullViewBoundary(THREE,contract){
 const rings=validateVolumeGrassBoundary(contract).map(r=>{const a=r.map(p=>p.slice());if(a.length>1&&a[0].every((v,i)=>v===a.at(-1)[i]))a.pop();return a;});
 const vectors=rings.map(r=>r.map(p=>new THREE.Vector2(...p))),all=rings.flat(),indices=THREE.ShapeUtils.triangulateShape(vectors[0],vectors.slice(1));
 const triangles=indices.map(ids=>{const t=ids.map(i=>all[i]);if(cross(t[0],t[1],t[2])<0)[t[1],t[2]]=[t[2],t[1]];return t;});
 const expected=polygonArea(rings[0])-rings.slice(1).reduce((n,r)=>n+polygonArea(r),0),actual=triangles.reduce((n,t)=>n+polygonArea(t),0);
 if(!triangles.length||Math.abs(actual-expected)>Math.max(1e-6,expected*1e-8))throw Error('The complete grass boundary, including holes, could not be triangulated.');
 return{rings,triangles,areaM2:actual};
}
export function createFullViewGrassTiles(THREE,contract,sources,options={}){
 const policy={...FULLVIEW_GRASS_OPTIONS,...options};
 if(policy.tileM!==2||!Number.isFinite(policy.groundY)||!Number.isInteger(policy.maxTiles)||policy.maxTiles<1||policy.maxTiles>10000||!Number.isInteger(policy.maxProxyTriangles)||policy.maxProxyTriangles>250000)throw Error('Invalid bounded full-view grass tile policy.');
 const boundary=triangulateFullViewBoundary(THREE,contract),angle=contract.coordinateSystem.siteRotationDegrees*Math.PI/180,c=Math.cos(angle),s=Math.sin(angle),size=policy.tileM;
 const siteToWorld=([x,y])=>[x*c-y*s,policy.groundY,-(x*s+y*c)],worldToSite=p=>[c*p[0]-s*p[2],-s*p[0]-c*p[2]],extent=boundary.rings[0].reduce((b,p)=>({min:[Math.min(b.min[0],p[0]),Math.min(b.min[1],p[1])],max:[Math.max(b.max[0],p[0]),Math.max(b.max[1],p[1])]}),{min:[Infinity,Infinity],max:[-Infinity,-Infinity]}),tiles=[];
 for(let iz=Math.floor(extent.min[1]/size);iz<Math.ceil(extent.max[1]/size);iz++)for(let ix=Math.floor(extent.min[0]/size);ix<Math.ceil(extent.max[0]/size);ix++){
  const x=ix*size,z=iz*size,rect=[[x,z],[x+size,z],[x+size,z+size],[x,z+size]],cutters=boundary.triangles.filter(t=>{const clipped=clipPolygon(rect,t,p=>p,lerp2);return clipped.length>=3&&polygonArea(clipped)>1e-10;});
  const area=cutters.reduce((n,t)=>n+polygonArea(clipPolygon(rect,t,p=>p,lerp2)),0);if(area<=1e-9)continue;
  const variant=Math.min(sources.length-1,Math.floor(volumeHash(ix,iz,policy.seed)*sources.length)),quarter=Math.floor(volumeHash(ix,iz,policy.seed+1)*4),yaw=angle+quarter*Math.PI/2,world=siteToWorld([x+size/2,z+size/2]),cy=Math.cos(yaw),sy=Math.sin(yaw),matrix=new THREE.Matrix4().set(cy,0,sy,world[0],0,1,0,world[1],-sy,0,cy,world[2],0,0,0,1),box=new THREE.Box3();
  for(const part of sources[variant].parts)box.union(part.localBox.clone().applyMatrix4(matrix.clone().multiply(part.sourceMatrix)));
  tiles.push({id:`grass-tile:${ix}:${iz}`,ix,iz,variant,quarter,matrix,bounds:{min:box.min.toArray(),max:box.max.toArray()},areaM2:area,interior:Math.abs(area-size*size)<1e-7,cutters});
 }
 if(tiles.length>policy.maxTiles)throw Error('Full-view grass tile count exceeds its explicit complete-field cap.');
 const sum=tiles.reduce((n,t)=>n+t.areaM2,0);if(Math.abs(sum-boundary.areaM2)>1e-5)throw Error('Full-view tile intersections do not cover the entire source boundary.');
 return{policy,boundary,tiles,siteToWorld,worldToSite,areaM2:sum,clear:()=>{tiles.length=0;}};
}
/** Every generated position and normal is in final world coordinates. UV stays
 * glTF-native. All intersections are computed in site coordinates and share
 * the same positive-Y world, so edge tiles cannot cross a road/hole/water edge.
 */
function clippedTilePart(THREE,tile,part,worldToSite){
 const g=part.src.geometry,position=g.attributes.position,normal=g.attributes.normal,uv=g.attributes.uv,index=g.index?.array??Array.from({length:position.count},(_,i)=>i),matrix=tile.matrix.clone().multiply(part.sourceMatrix),normalMatrix=new THREE.Matrix3().getNormalMatrix(matrix),vertices=[];
 for(let i=0;i<position.count;i++){const p=new THREE.Vector3().fromBufferAttribute(position,i).applyMatrix4(matrix),n=new THREE.Vector3().fromBufferAttribute(normal,i).applyMatrix3(normalMatrix).normalize();vertices.push({p:p.toArray(),n:n.toArray(),uv:[uv.getX(i),uv.getY(i)],site:worldToSite(p.toArray())});}
 const lerp=(a,b,t)=>({p:lerp2(a.p,b.p,t),n:lerp2(a.n,b.n,t),uv:lerp2(a.uv,b.uv,t),site:lerp2(a.site,b.site,t)}),out={position:[],normal:[],uv:[]};
 for(let i=0;i<index.length;i+=3){const triangle=[vertices[index[i]],vertices[index[i+1]],vertices[index[i+2]]];for(const cutter of tile.cutters){const clipped=clipPolygon(triangle,cutter,v=>v.site,lerp);for(let j=1;j+1<clipped.length;j++){const tri=[clipped[0],clipped[j],clipped[j+1]],a=tri[0].p,b=tri[1].p,c=tri[2].p,ab=b.map((v,k)=>v-a[k]),ac=c.map((v,k)=>v-a[k]),area2=Math.hypot(ab[1]*ac[2]-ab[2]*ac[1],ab[2]*ac[0]-ab[0]*ac[2],ab[0]*ac[1]-ab[1]*ac[0]);if(area2<1e-10)continue;for(const v of tri){const len=Math.hypot(...v.n)||1;out.position.push(...v.p);out.normal.push(...v.n.map(n=>n/len));out.uv.push(...v.uv);}}}}
 return out;
}
function arrayBytes(geometry){return Object.values(geometry.attributes).reduce((n,a)=>n+a.array.byteLength,0)+(geometry.index?.array.byteLength??0);}
export function createFullViewGrassPrepared({THREE,gltf,contract,variants,options={}}){
 const sources=inspectVolumeGrassSource(THREE,gltf,variants,options.maxAttributes??8);
 for(const source of sources){if(source.triangles>96||source.dimensionsM.some((d,i)=>Math.abs(d-[2,.2,2][i])>1e-5))throw Error('Full-view tiles must preserve their 2 m footprint, 20 cm height and low geometry cost.');for(const part of source.parts){if(Array.isArray(part.src.material)||Object.keys(part.src.geometry.attributes).some(k=>!['position','normal','uv'].includes(k)))throw Error('Clipped grass proxies require one material and position/normal/UV only.');for(const material of materialList(part.src.material)){if(!material.map||material.alphaTest<=0||material.side!==THREE.FrontSide)throw Error('Grass tile needs its baked single-sided MASK atlas with explicit reverse-face geometry.');if(material.map.minFilter!==THREE.LinearMipmapLinearFilter)throw Error('Grass tile atlas requires trilinear mipmapping.');}}}
 const field=createFullViewGrassTiles(THREE,contract,sources,options),root=new THREE.Group();root.name='Full-frustum fixed-world same-grass cover';
 const records=[],batches=[],geometrySet=new Set(),materialSet=new Set(),textureSet=new Set();
 gltf.scene.traverse(o=>{if(o.isMesh){geometrySet.add(o.geometry);for(const m of materialList(o.material)){materialSet.add(m);for(const t of Object.values(m))if(t?.isTexture)textureSet.add(t);}}});
 for(const material of materialSet)installGrassDistanceTransition(material,{THREE,role:'far'});
 const addBatch=(object,source,part,kind,members)=>{object.matrixAutoUpdate=false;object.castShadow=false;object.receiveShadow=false;object.visible=false;object.frustumCulled=false;object.name=`fullview:${source.id}:${kind}:${batches.length}`;root.add(object);const record={name:object.name,prototypeId:source.id,geometry:object.geometry,material:object.material,matrix:new THREE.Matrix4(),sphere:object.geometry.boundingSphere??new THREE.Sphere(),data:{...DATA},sourceVisible:true,nearOnly:false,maxDistance:Infinity,visible:false};records.push(record);const batch={object,members:[record],selection:null,kind,sourceIndex:source.index,sourceMatrix:part.sourceMatrix,tiles:members,triangleCost:part.triangleCost,drawCalls:1,grassCount:0};batches.push(batch);return batch;};
 let boundaryVertexCount=0,boundaryTriangles=0,fullTriangles=0;
 for(const source of sources){const tiles=field.tiles.filter(t=>t.variant===source.index),interior=tiles.filter(t=>t.interior),boundary=tiles.filter(t=>!t.interior);for(const part of source.parts){
  if(interior.length){const object=new THREE.InstancedMesh(part.src.geometry,part.src.material,interior.length);object.count=0;object.instanceMatrix.setUsage(THREE.DynamicDrawUsage);addBatch(object,source,part,'interior',interior);fullTriangles+=interior.length*part.triangleCost;}
  if(boundary.length){const arrays={position:[],normal:[],uv:[]},ranges=[];for(const tile of boundary){const start=arrays.position.length/3,clipped=clippedTilePart(THREE,tile,part,field.worldToSite);for(const key of Object.keys(arrays))for(const value of clipped[key])arrays[key].push(value);const count=arrays.position.length/3-start;if(count){ranges.push({tile,start,count});tile.clippedBounds??={min:[Infinity,Infinity,Infinity],max:[-Infinity,-Infinity,-Infinity]};for(let k=0;k<clipped.position.length;k+=3)for(let axis=0;axis<3;axis++){tile.clippedBounds.min[axis]=Math.min(tile.clippedBounds.min[axis],clipped.position[k+axis]);tile.clippedBounds.max[axis]=Math.max(tile.clippedBounds.max[axis],clipped.position[k+axis]);}}}
   const count=arrays.position.length/3;if(count){const geometry=new THREE.BufferGeometry();for(const[name,a]of Object.entries(arrays))geometry.setAttribute(name,new THREE.Float32BufferAttribute(a,name==='uv'?2:3));const Index=count<=65535?Uint16Array:Uint32Array,indices=new Index(count);for(let i=0;i<count;i++)indices[i]=i;geometry.setIndex(new THREE.BufferAttribute(indices,1));geometry.index.setUsage(THREE.DynamicDrawUsage);geometry.setDrawRange(0,0);geometry.computeBoundingSphere();geometrySet.add(geometry);const object=new THREE.Mesh(geometry,part.src.material),batch=addBatch(object,source,part,'boundary',ranges);batch.indexCapacity=count;boundaryVertexCount+=count;boundaryTriangles+=count/3;fullTriangles+=count/3;}
  }
 }}
 if(fullTriangles>field.policy.maxProxyTriangles||boundaryVertexCount>field.policy.maxBoundaryVertices)throw Error('Complete-field exact-clipped proxy exceeds its explicit hard geometry cap.');
 for(const tile of field.tiles)if(tile.clippedBounds)tile.bounds=tile.clippedBounds;
 const bounds={min:[Infinity,Infinity,Infinity],max:[-Infinity,-Infinity,-Infinity]};for(const tile of field.tiles)for(let i=0;i<3;i++){bounds.min[i]=Math.min(bounds.min[i],tile.bounds.min[i]);bounds.max[i]=Math.max(bounds.max[i],tile.bounds.max[i]);}
 const matrix=new THREE.Matrix4();let lastKey=null,lastStats={tiles:0,instances:0,triangles:0,drawCalls:0},lastSelection={tiles:[]};
 function update(foot,enabled=true,viewState){const view=viewState??options.getViewState?.()??{},eye=xyz(view.eye)?view.eye:foot,active=!!enabled&&view.lowPower!==true&&view.quality!=='low'&&view.seasonEnabled!==false&&xyz(eye)&&matrix16(view.viewProjection),key=JSON.stringify([active,view.quality??'light',active?view.viewProjection:null]);
  if(key!==lastKey){const planes=active?volumeGrassFrustum(view.viewProjection):[],selected=active?field.tiles.filter(t=>fullViewGrassBoxVisible(t.bounds,planes)):[],ids=new Set(selected.map(t=>t.id));let triangles=0,drawCalls=0,instances=0,boundaryDrawTriangles=0;
   for(const batch of batches){if(batch.kind==='interior'){let count=0;for(const tile of batch.tiles)if(ids.has(tile.id)){matrix.copy(tile.matrix).multiply(batch.sourceMatrix);batch.object.setMatrixAt(count++,matrix);}batch.grassCount=count;batch.object.count=count;if(count)batch.object.instanceMatrix.needsUpdate=true;instances+=count;triangles+=count*batch.triangleCost;}
    else{let count=0;const index=batch.object.geometry.index;for(const range of batch.tiles)if(ids.has(range.tile.id))for(let i=0;i<range.count;i++)index.array[count++]=range.start+i;batch.grassCount=count/3;batch.object.geometry.setDrawRange(0,count);if(count)index.needsUpdate=true;triangles+=count/3;boundaryDrawTriangles+=count/3;}
    if(batch.grassCount)drawCalls++;
   }
   lastSelection={tiles:selected};lastStats={tiles:selected.length,instances,triangles,drawCalls,boundaryTriangles:boundaryDrawTriangles,fullFieldTiles:field.tiles.length,fullFieldTriangles:fullTriangles,completeFieldAreaM2:field.areaM2,visibleCoveredAreaM2:selected.reduce((n,t)=>n+t.areaM2,0),tileM:field.policy.tileM,cameraXYZ:xyz(eye)?[...eye]:null,fullFrustumCoverage:true,distanceCutoffM:null,offscreenCulling:'actual-world-AABB',boundaryClipping:'exact-triangle-polygon-including-holes',noNearestN:true,quality:view.quality??'light'};lastKey=key;
  }
  for(const batch of batches){batch.object.visible=active&&batch.grassCount>0;batch.members[0].visible=batch.object.visible;batch.selection=batch.object.visible?'0':'';}root.visible=active;return{...lastStats};
 }
 const instanceBytes=batches.reduce((n,b)=>n+(b.object.isInstancedMesh?b.object.instanceMatrix.array.byteLength:0),0),geometryBytes=[...geometrySet].reduce((n,g)=>n+arrayBytes(g),0),textureBytes=[...textureSet].reduce((n,t)=>n+t.image.width*t.image.height*4*4/3,0);
 return{root,records,batches,geometrySet,materialSet,textureSet,field,policy:field.policy,sources,update,getStats:()=>({...lastStats}),getSelection:()=>lastSelection,
  stats:{sourcePrototypes:sources.length,sourceMeshes:sources.reduce((n,s)=>n+s.parts.length,0),renderObjects:batches.length,instancedBatches:batches.filter(b=>b.kind==='interior').length,geometryCount:geometrySet.size,materials:materialSet.size,textures:textureSet.size,fullFieldTiles:field.tiles.length,interiorTiles:field.tiles.filter(t=>t.interior).length,boundaryTiles:field.tiles.filter(t=>!t.interior).length,fullFieldTriangles:fullTriangles,boundaryTriangles,boundaryVertexCount,maxTriangles:field.policy.maxProxyTriangles,maxDrawCalls:batches.length,completeFieldAreaM2:field.areaM2,tileM:field.policy.tileM,grassHeightM:.2,distanceCutoffM:null,bounds,memory:{geometryBytes,instanceBytes,estimatedRGBA8TextureMipBytes:Math.ceil(textureBytes),estimatedTotalGPUBytes:Math.ceil(geometryBytes+instanceBytes+textureBytes)},sourceScalePreserved:true,fullFrustumCoverage:true,exactBoundaryClip:true}};
}
