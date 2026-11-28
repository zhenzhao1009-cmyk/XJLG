/* Procedural presentation trees. Individual positions remain illustrative, not
 * surveyed. Only the 518 existing metadata centers are used by trees.json.
 * No source GLB, site surfaces, building positions or collision data are changed.
 *
 * addLandscape(renderer, positions, options?) returns the new renderer meshes.
 * positions: native glTF metres, [X,Z]. Do not rotate them a second time.
 * options.quality: 'high' (default) or 'low'; choose before construction.
 * options.contactShadows: true (default) or false. These shallow alpha patches
 * sit on the original model's Y=0 terrain, and are naturally occluded by any
 * raised source surface. Their radius is less than the source's 3.6m setback.
 * options.baseHeightOffsets: optional tree-index keyed native Y-up deltas;
 * source [X,Z] centers, branch dimensions, and near-crown shapes stay unchanged.
 * options.groundHeight: optional checked (x,z,index) => Y callback. Return null
 * to suppress a patch where the complete patch is not safe on level ground.
 * Defaults are specific to the original source tree centers and terrain.
 *
 * Owner may hide the old 'illustrative-landscaping' layer after this succeeds.
 * Keeping it visible is the cheapest fallback if enhanced geometry is disabled.
 */
const TAU = Math.PI * 2;
const LAYER = 'enhanced-landscaping';
// The source's jittered boundary-edge centers are preserved, but a conservative
// 1.65m contact patch cannot be certified to stay inside terrain at these two.
const NO_DEFAULT_SHADOW = [[-3.179897465277975,458.48919589917955],[713.2741822902776,46.38168961480342]];
const PALETTE = {
  bark: [.125, .077, .039, 1],
  deep: [.105, .175, .068, 1],
  leaf: [.185, .285, .105, 1],
  light: [.295, .355, .130, 1],
  gold: [.420, .350, .112, 1],
  shadowCore: [.018, .029, .016, .085],
  shadowEdge: [.018, .029, .016, .027]
};
const norm = a => { const l = Math.hypot(...a) || 1; return a.map(v => v/l); };
const cross = (a,b) => [a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
const sub = (a,b) => a.map((v,i) => v-b[i]);
const mix = (a,b,t) => a+(b-a)*t;
function randomFor(x,z,i) {
  let seed = (Math.imul(Math.round(x*1000),73856093) ^ Math.imul(Math.round(z*1000),19349663) ^ Math.imul(i+1,83492791)) >>> 0;
  return () => { seed += 0x6D2B79F5; let t=seed; t=Math.imul(t^(t>>>15),t|1); t^=t+Math.imul(t^(t>>>7),t|61); return ((t^(t>>>14))>>>0)/4294967296; };
}
function append(batch, positions, normals, indices) {
  const offset=batch.positions.length/3;
  for (const v of positions) batch.positions.push(v);
  for (const v of normals) batch.normals.push(v);
  for (const i of indices) batch.indices.push(i+offset);
}

// Four overlapping ellipsoids make a softly lobed, asymmetric crown. A small
// trigonometric scallop avoids smooth balloons while keeping true smooth normals.
function crown(batch, center, radii, yaw, phase, segments, rings) {
  const positions=[],normals=[],indices=[],cy=Math.cos(yaw),sy=Math.sin(yaw);
  const rotate = ([x,y,z]) => [cy*x-sy*z,y,sy*x+cy*z];
  for(let j=0;j<=rings;j++) {
    const phi=j/rings*Math.PI,sp=Math.sin(phi),cp=Math.cos(phi);
    for(let k=0;k<=segments;k++) {
      const theta=k/segments*TAU,st=Math.sin(theta),ct=Math.cos(theta);
      const wave=.055*Math.sin(3*theta+phase)+.025*Math.cos(5*theta-phase);
      const waveTheta=.165*Math.cos(3*theta+phase)-.125*Math.sin(5*theta-phase);
      const f=1+wave*sp*sp, fTheta=waveTheta*sp*sp, fPhi=2*wave*sp*cp;
      const p=rotate([radii[0]*sp*ct*f,radii[1]*cp,radii[2]*sp*st*f]);
      positions.push(p[0]+center[0],p[1]+center[1],p[2]+center[2]);
      let n;
      if(j===0||j===rings) n=[0,cp>0?1:-1,0];
      else {
        const thetaT=[radii[0]*sp*(-st*f+ct*fTheta),0,radii[2]*sp*(ct*f+st*fTheta)];
        const phiT=[radii[0]*ct*(cp*f+sp*fPhi),-radii[1]*sp,radii[2]*st*(cp*f+sp*fPhi)];
        n=norm(rotate(cross(thetaT,phiT)));
      }
      normals.push(...n);
    }
  }
  for(let j=0;j<rings;j++) for(let k=0;k<segments;k++) {
    const a=j*(segments+1)+k,b=a+segments+1;
    if(j!==0) indices.push(a,a+1,b);
    if(j!==rings-1) indices.push(a+1,b+1,b);
  }
  append(batch,positions,normals,indices);
}

// Tapered cylinders have smoothed radial normals, rather than flat prism sides.
// End caps are buried inside the crown, branch junction or ground and omitted.
function branch(batch, start, end, r0, r1, segments) {
  const axis=norm(sub(end,start)),length=Math.hypot(...sub(end,start));
  const u=norm(cross(axis,Math.abs(axis[2])>.95?[1,0,0]:[0,0,1])),v=norm(cross(u,axis));
  const positions=[],normals=[],indices=[];
  for(let j=0;j<2;j++) for(let k=0;k<=segments;k++) {
    const a=k/segments*TAU,c=Math.cos(a),s=Math.sin(a),radius=j?r1:r0,p=j?end:start;
    const radial=u.map((q,i)=>q*c+v[i]*s);
    positions.push(...p.map((q,i)=>q+radial[i]*radius));
    normals.push(...norm(radial.map((q,i)=>q+axis[i]*(r0-r1)/length)));
  }
  for(let k=0;k<segments;k++) {
    const b=k+segments+1;
    indices.push(k,b,k+1,k+1,b,b+1);
  }
  append(batch,positions,normals,indices);
}

// Non-overlapping center and annulus avoid compounded alpha and Z fighting.
// Eight-sided patches are deliberately small and subdued; they never represent
// vegetation or paving, and can be hidden independently by contact-shadow.
function shadow(batch, x,z,y, inner,outer) {
  const positions=[],normals=[],indices=[],segments=8;
  if(inner===0) {
    positions.push(x,y,z); normals.push(0,1,0);
    for(let k=0;k<segments;k++) {const a=k/segments*TAU;positions.push(x+Math.cos(a)*outer,y,z+Math.sin(a)*outer);normals.push(0,1,0);}
    for(let k=0;k<segments;k++) indices.push(0,(k+1)%segments+1,k+1);
  } else {
    for(const r of [inner,outer]) for(let k=0;k<segments;k++) {const a=k/segments*TAU;positions.push(x+Math.cos(a)*r,y,z+Math.sin(a)*r);normals.push(0,1,0);}
    for(let k=0;k<segments;k++) {const a=k,b=(k+1)%segments;indices.push(a,b,a+segments,b,b+segments,a+segments);}
  }
  append(batch,positions,normals,indices);
}

export function addLandscape(renderer, positions, options={}) {
  if(!renderer || typeof renderer.addMesh!=='function' || !Array.isArray(renderer.meshes)) throw new TypeError('A CampusRenderer is required.');
  if(!Array.isArray(positions) || positions.some(p=>!Array.isArray(p)||p.length!==2||!p.every(Number.isFinite))) throw new TypeError('Tree centers must be finite native [X,Z] pairs.');
  const quality=options.quality==='low'?'low':'high',low=quality==='low',batches=new Map(),meshes=[];
  const stats={quality,treeCount:positions.length,triangles:0,vertices:0,drawCalls:0,contactShadows:0,maxCanopyRadius:0,minHeight:Infinity,maxHeight:0,sourceLayer:'illustrative-landscaping',layer:LAYER};
  const trees=[];
  if(!positions.length) {stats.minHeight=0; meshes.stats=Object.freeze(stats); meshes.trees=trees; return meshes;}
  const minX=Math.min(...positions.map(p=>p[0])),maxX=Math.max(...positions.map(p=>p[0]));
  const minZ=Math.min(...positions.map(p=>p[1])),maxZ=Math.max(...positions.map(p=>p[1]));
  const batchFor=(chunk,key)=> {
    const id=chunk+':'+key;
    if(!batches.has(id)) batches.set(id,{key,chunk,positions:[],normals:[],indices:[]});
    return batches.get(id);
  };
  positions.forEach(([x,z],index)=> {
    const treeRangeStarts=new Map([...batches.values()].map(batch=>[batch,batch.indices.length]));
    // ground25 contract offsets are Y-up deltas; native [X,Z] centers stay fixed.
    const baseY=options.baseHeightOffsets?.[index]??0;
    if(!Number.isFinite(baseY))throw new TypeError('Tree base offsets must be finite Y-up metres.');
    const random=randomFor(x,z,index),height=mix(5.4,7.95,random()),width=mix(1.9,2.78,random()),yaw=random()*TAU,phase=random()*TAU;
    const broad=random()>.57, radius=width*(broad?1:.82), warm=random()>.77;
    const chunk=Math.min(2,Math.floor((x-minX)/Math.max(1,maxX-minX)*3))+3*Math.min(1,Math.floor((z-minZ)/Math.max(1,maxZ-minZ)*2));
    const bark=batchFor(chunk,'bark'),cos=Math.cos(yaw),sin=Math.sin(yaw);
    const local=(dx,y,dz)=>[x+dx*cos-dz*sin,y+baseY,z+dx*sin+dz*cos];
    const trunkTop=local(.055*radius,height*.65,.018*radius);
    branch(bark,[x,baseY-.04,z],trunkTop,mix(.13,.19,random()),.075,low?5:6);
    const branchCount=low?2:(random()>.53?3:2);
    const branchEnds=[];
    for(let k=0;k<branchCount;k++) {
      const a=yaw+k*TAU/branchCount+.24,dy=height*(.50+.065*k),reach=radius*(.37+.09*(k%2));
      const end=[x+Math.cos(a)*reach,dy+baseY,z+Math.sin(a)*reach];
      branch(bark,local(.025*radius,height*(.30+.075*k),0),end,.09-k*.012,.030,low?4:5);
      branchEnds.push(end);
    }
    const mainColor=warm?'light':'leaf',edgeColor=warm?'gold':'light';
    const lobes=[
      {center:local(.04*radius,height*.70,0),scale:[radius*.74,height*.24,radius*(broad?.72:.62)],color:mainColor,segments:low?6:8,rings:low?3:4},
      {center:local(.39*radius,height*.59,.02*radius),scale:[radius*.55,height*.22,radius*.58],color:warm?'light':'deep',segments:low?6:8,rings:low?3:4},
      {center:local(-.32*radius,height*.63,-.07*radius),scale:[radius*.64,height*.23,radius*.61],color:edgeColor,segments:6,rings:low?3:4}
    ];
    if(!low) lobes.push({center:local(-.015*radius,height*.82,.01*radius),scale:[radius*.49,height*.18,radius*.48],color:mainColor,segments:6,rings:3});
    // Low quality retains the same full-height silhouette with three crowns.
    else {lobes[0].center[1]=baseY+height*.76;lobes[0].scale[1]=height*.24;}
    let canopyBound=0;
    for(const lobe of lobes) {
      const safeRadius=Math.hypot(lobe.center[0]-x,lobe.center[2]-z)+Math.max(lobe.scale[0],lobe.scale[2])*1.08;
      canopyBound=Math.max(canopyBound,safeRadius);
      if(safeRadius>3.4) throw new Error('Canopy safety envelope exceeded.');
      crown(batchFor(chunk,lobe.color),lobe.center,lobe.scale,yaw,phase,lobe.segments,lobe.rings);
    }
    stats.maxCanopyRadius=Math.max(stats.maxCanopyRadius,canopyBound);
    stats.minHeight=Math.min(stats.minHeight,height); stats.maxHeight=Math.max(stats.maxHeight,height);
    trees.push(Object.freeze({index,position:Object.freeze([x,z]),baseY,height,canopyRadius:canopyBound,branches:branchCount,chunk,
      lobes:Object.freeze(lobes.map(lobe=>Object.freeze({center:Object.freeze([...lobe.center]),scale:Object.freeze([...lobe.scale]),color:lobe.color,yaw,phase})))
    }));
    const ground=options.groundHeight?options.groundHeight(x,z,index):(NO_DEFAULT_SHADOW.some(p=>Math.hypot(p[0]-x,p[1]-z)<.001)?null:0);
    if(options.contactShadows!==false&&Number.isFinite(ground)&&Math.abs(ground)<1) {
      const r=Math.min(1.65,radius*.64),y=ground+baseY+.018;
      shadow(batchFor(chunk,'shadowCore'),x,z,y,0,r*.50);
      shadow(batchFor(chunk,'shadowEdge'),x,z,y,r*.50,r);
      stats.contactShadows++;
    }
    // Record exact contiguous primitive ranges; contact shadows remain unchanged.
    for(const batch of batches.values())if(!batch.key.startsWith('shadow')) {
      const start=treeRangeStarts.get(batch)||0,count=batch.indices.length-start;
      if(count)(batch.treeRanges||(batch.treeRanges=[])).push(Object.freeze({index,start,count}));
    }
  });
  for(const batch of batches.values()) {
    const count=batch.positions.length/3;
    if(count>65535) throw new Error('Landscape batch exceeds Uint16 vertex budget.');
    const p=new Float32Array(batch.positions),n=new Float32Array(batch.normals),indices=new Uint16Array(batch.indices);
    const isShadow=batch.key.startsWith('shadow'),color=PALETTE[batch.key];
    renderer.addMesh(p,n,indices,{material:0},null,isShadow?'contact-shadow':'landscaping',{
      materials:[{name:'Presentation trees · '+batch.key+' · sector '+batch.chunk,pbrMetallicRoughness:{baseColorFactor:color,roughnessFactor:.9},...(isShadow?{alphaMode:'BLEND'}:{})}]
    },LAYER);
    const mesh=renderer.meshes[renderer.meshes.length-1];
    mesh.landscapeChunk=batch.chunk; mesh.landscapeMaterial=batch.key;
    mesh.landscapeTreeRanges=Object.freeze(batch.treeRanges||[]);
    mesh.landscapeOriginalIndices=indices;mesh.landscapeOriginalIndexBuffer=mesh.index;
    meshes.push(mesh); stats.triangles+=indices.length/3; stats.vertices+=count;
  }
  stats.drawCalls=meshes.length;
  if(stats.triangles>120000 || stats.drawCalls>50) throw new Error('Landscape performance budget exceeded.');
  renderer.shadowDirty=true;
  meshes.stats=Object.freeze(stats); meshes.trees=Object.freeze(trees);
  return meshes;
}


const NEAR_STATES = new WeakMap();
const NEAR_LAYER = 'near-landscaping';
const NEAR_GRID = 40;
const NEAR_LIMIT = 18;
const NEAR_DISTANCE = 130;
// A 40m cell's farthest corner is 28.285m from its center. The guard band keeps
// every selected tree strictly within 130m even while walking inside a cached
// cell, without rebuilding buffers on every frame or every small step.
const NEAR_SELECTION_RADIUS = NEAR_DISTANCE - NEAR_GRID/Math.SQRT2 - .001;
const NEAR_SCALE = 1.008;

function disposeNearMeshes(renderer, meshes) {
  if(!meshes.length) return;
  const owned=new Set(meshes),deleted=new Set();
  // Preserve the renderer.meshes array identity and every non-owned mesh.
  for(let i=renderer.meshes.length-1;i>=0;i--) if(owned.has(renderer.meshes[i])) renderer.meshes.splice(i,1);
  for(const mesh of meshes) {
    for(const key of ['positions','normals','index']) {
      const buffer=mesh[key];
      if(buffer&&!deleted.has(buffer)) {
        if(typeof renderer.gl?.deleteBuffer==='function') renderer.gl.deleteBuffer(buffer);
        deleted.add(buffer);
      }
      mesh[key]=null;
    }
    mesh.fitPositions=null;
  }
  renderer.shadowDirty=true;
}

/** Add or refresh the smooth walking-distance crown overlay.
 * position is the character's [X,Y,Z] (or [X,Z]) in native model metres.
 * Calls in the same rounded 40m cell reuse the exact same meshes and buffers.
 * At most 18 existing source centers are selected. A conservative guard band
 * ensures none can move outside the 130m range during a cached cell traversal.
 * enabled=false disposes the overlay (for aerial view / low performance mode).
 * No source geometry, base landscape meshes, trunks, contacts or centers change.
 * Returns the current overlay mesh array; .stats includes selectedTreeIndices.
 */
export function updateNearLandscape(renderer, landscapeMeshes, position, enabled=true) {
  if(!renderer||typeof renderer.addMesh!=='function'||!Array.isArray(renderer.meshes)) throw new TypeError('A CampusRenderer is required.');
  if(!Array.isArray(landscapeMeshes)||!Array.isArray(landscapeMeshes.trees)) throw new TypeError('Pass the mesh array returned by addLandscape.');
  let state=NEAR_STATES.get(landscapeMeshes);
  if(state&&state.renderer!==renderer) {
    disposeNearMeshes(state.renderer,state.meshes);
    NEAR_STATES.delete(landscapeMeshes); state=null;
  }
  if(!enabled) {
    if(state) disposeNearMeshes(renderer,state.meshes);
    NEAR_STATES.delete(landscapeMeshes);
    const empty=[];
    empty.stats=Object.freeze({enabled:false,treeCount:0,triangles:0,vertices:0,drawCalls:0,selectedTreeIndices:Object.freeze([])});
    return empty;
  }
  const x=position?.[0],z=position?.[position.length===3?2:1];
  if(!Number.isFinite(x)||!Number.isFinite(z)) throw new TypeError('Character position must be finite native [X,Y,Z] or [X,Z].');
  const snapped=[Math.round(x/NEAR_GRID)*NEAR_GRID,Math.round(z/NEAR_GRID)*NEAR_GRID],key=snapped.join(',')+'|'+(TREE_VISIBILITY.get(landscapeMeshes)?.key||'');
  if(state?.key===key) return state.meshes;
  const selected=landscapeMeshes.trees
    .filter(tree=>!TREE_VISIBILITY.get(landscapeMeshes)?.hidden.has(tree.index)&&Math.hypot(tree.position[0]-snapped[0],tree.position[1]-snapped[1])<=NEAR_SELECTION_RADIUS)
    .map(tree=>({tree,distance:Math.hypot(tree.position[0]-x,tree.position[1]-z)}))
    .sort((a,b)=>a.distance-b.distance||a.tree.index-b.tree.index)
    .slice(0,NEAR_LIMIT);
  const batches=new Map();
  let maxCanopyRadius=0;
  for(const {tree} of selected) {
    for(const lobe of tree.lobes) {
      const scale=lobe.scale.map(v=>v*NEAR_SCALE);
      const bound=Math.hypot(lobe.center[0]-tree.position[0],lobe.center[2]-tree.position[1])+Math.max(scale[0],scale[2])*1.08;
      if(bound>3.4) throw new Error('Near-field canopy safety envelope exceeded.');
      maxCanopyRadius=Math.max(maxCanopyRadius,bound);
      if(!batches.has(lobe.color)) batches.set(lobe.color,{key:lobe.color,positions:[],normals:[],indices:[]});
      crown(batches.get(lobe.color),lobe.center,scale,lobe.yaw,lobe.phase,16,8);
    }
  }
  // Build and validate CPU geometry before replacing any live GPU resources.
  const geometry=[...batches.values()].map(batch=> {
    if(batch.positions.length/3>65535||batch.positions.some(v=>!Number.isFinite(v))||batch.normals.some(v=>!Number.isFinite(v))) throw new Error('Invalid near-field landscape geometry.');
    return {key:batch.key,positions:new Float32Array(batch.positions),normals:new Float32Array(batch.normals),indices:new Uint16Array(batch.indices)};
  });
  const triangles=geometry.reduce((sum,batch)=>sum+batch.indices.length/3,0);
  if(geometry.length>5||triangles>=45000) throw new Error('Near-field landscape performance budget exceeded.');
  const meshes=[];
  try {
    for(const batch of geometry) {
      renderer.addMesh(batch.positions,batch.normals,batch.indices,{material:0},null,'landscaping',{
        materials:[{name:'Near presentation crowns · '+batch.key,pbrMetallicRoughness:{baseColorFactor:PALETTE[batch.key],roughnessFactor:.9}}]
      },NEAR_LAYER);
      const mesh=renderer.meshes[renderer.meshes.length-1];
      mesh.landscapeMaterial=batch.key; mesh.nearLandscape=true;
      meshes.push(mesh);
    }
  } catch(error) {
    disposeNearMeshes(renderer,meshes);
    throw error;
  }
  if(state) disposeNearMeshes(renderer,state.meshes);
  meshes.stats=Object.freeze({enabled:true,treeCount:selected.length,triangles,vertices:geometry.reduce((sum,batch)=>sum+batch.positions.length/3,0),drawCalls:meshes.length,
    selectedTreeIndices:Object.freeze(selected.map(({tree})=>tree.index)),snappedCenter:Object.freeze(snapped),maxCanopyRadius,maxCenterDistanceAtBuild:Math.max(0,...selected.map(q=>q.distance)),distanceLimit:NEAR_DISTANCE,selectionRadius:NEAR_SELECTION_RADIUS,segments:16,rings:8,outwardScale:NEAR_SCALE,layer:NEAR_LAYER});
  NEAR_STATES.set(landscapeMeshes,{renderer,key,meshes});
  renderer.shadowDirty=true;
  return meshes;
}


// Optional existing-center external replacement. Never changes whole core layer visibility.
const TREE_VISIBILITY=new WeakMap(),EMPTY_TREE_INDICES=new Uint16Array(0);
/** Hide only these existing enhanced tree indices (max 518); [] restores all.
 * Preserves original index buffers, all vertex buffers, contacts and tree records.
 * GPU replacement buffers are staged before commit. Caller owns retry/reporting.
 * Near-crown buffers are invalidated immediately so no old crown survives a swap.
 */
export function setLandscapeTreeIndicesHidden(renderer,landscapeMeshes,indices=[]) {
  if(!renderer?.gl||!Array.isArray(landscapeMeshes?.trees)||landscapeMeshes.trees.length!==518)throw Error('Expected the complete 518-tree landscape.');
  if(!Array.isArray(indices)||indices.length>518||indices.some(i=>!Number.isInteger(i)||i<0||i>=518)||new Set(indices).size!==indices.length)throw Error('Expected at most 518 unique stable tree indices.');
  if(landscapeMeshes.some(m=>!m.landscapeOriginalIndices||!m.landscapeOriginalIndexBuffer||!Array.isArray(m.landscapeTreeRanges)))throw Error('Per-tree index ranges are unavailable; retain all source trees.');
  const hidden=new Set(indices),key=[...hidden].sort((a,b)=>a-b).join(','),previous=TREE_VISIBILITY.get(landscapeMeshes);
  if(key===(previous?.key||''))return false;
  // Common full-campus path: zero GPU allocations/uploads and no VAO binding.
  // The original index buffers stay valid; count=0 suppresses every old crown
  // and trunk. Contact shadows are independent and remain unchanged.
  if(hidden.size===518||hidden.size===0&&previous?.hidden.size===518){
    for(const mesh of landscapeMeshes)if(mesh.landscapeTreeRanges.length){const old=mesh.index;mesh.index=mesh.landscapeOriginalIndexBuffer;mesh.indexData=hidden.size?EMPTY_TREE_INDICES:mesh.landscapeOriginalIndices;mesh.count=mesh.indexData.length;if(old!==mesh.landscapeOriginalIndexBuffer)renderer.gl.deleteBuffer(old);}
    TREE_VISIBILITY.set(landscapeMeshes,{hidden,key});const near=NEAR_STATES.get(landscapeMeshes);if(near){disposeNearMeshes(renderer,near.meshes);NEAR_STATES.delete(landscapeMeshes);}renderer.shadowDirty=true;return true;
  }
  const gl=renderer.gl,staged=[],vao=renderer.vaoExtension||gl.getExtension?.('OES_vertex_array_object'),native=typeof gl.bindVertexArray==='function';
  const bindVAO=value=>{if(native)gl.bindVertexArray(value);else vao?.bindVertexArrayOES(value);};
  const previousVAO=native?gl.getParameter(gl.VERTEX_ARRAY_BINDING):vao?gl.getParameter(vao.VERTEX_ARRAY_BINDING_OES):null;
  // syncFallbacks can run inside the shared Three pass. Never mutate its VAO.
  bindVAO(null);const defaultIndex=gl.getParameter(gl.ELEMENT_ARRAY_BUFFER_BINDING);
  try {
    // Drain stale errors only on a rare selection change, before staging uploads.
    if(gl.getError)for(let i=0;i<8&&gl.getError()!==gl.NO_ERROR;i++);
    for(const mesh of landscapeMeshes) {
      if(!mesh.landscapeTreeRanges.length)continue;
      const before=mesh.landscapeTreeRanges.filter(r=>previous?.hidden.has(r.index)).map(r=>r.index).join(',');
      const after=mesh.landscapeTreeRanges.filter(r=>hidden.has(r.index)).map(r=>r.index).join(',');
      if(before===after)continue;
      if(!after){staged.push({mesh,index:mesh.landscapeOriginalIndexBuffer,data:mesh.landscapeOriginalIndices,owned:false});continue;}
      const ranges=mesh.landscapeTreeRanges.filter(r=>!hidden.has(r.index));
      const data=new mesh.landscapeOriginalIndices.constructor(ranges.reduce((n,r)=>n+r.count,0));
      let offset=0;for(const r of ranges){data.set(mesh.landscapeOriginalIndices.subarray(r.start,r.start+r.count),offset);offset+=r.count;}
      const index=gl.createBuffer();if(!index)throw Error('Cannot allocate per-tree fallback index buffer.');
      staged.push({mesh,index,data,owned:true});gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER,index);gl.bufferData(gl.ELEMENT_ARRAY_BUFFER,data,gl.STATIC_DRAW);
      if(gl.getError&&gl.getError()!==gl.NO_ERROR)throw Error('Per-tree fallback GPU upload failed.');
    }
  }catch(error){for(const s of staged)if(s.owned)gl.deleteBuffer(s.index);throw error;}
  finally{gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER,defaultIndex);bindVAO(previousVAO);}
  for(const s of staged){const old=s.mesh.index;s.mesh.index=s.index;s.mesh.indexData=s.data;s.mesh.count=s.data.length;if(old!==s.mesh.landscapeOriginalIndexBuffer)gl.deleteBuffer(old);}
  TREE_VISIBILITY.set(landscapeMeshes,{hidden,key});
  const near=NEAR_STATES.get(landscapeMeshes);if(near){disposeNearMeshes(renderer,near.meshes);NEAR_STATES.delete(landscapeMeshes);}
  renderer.shadowDirty=true;return true;
}
export function getLandscapeHiddenTreeIndices(landscapeMeshes){return [...(TREE_VISIBILITY.get(landscapeMeshes)?.hidden||[])].sort((a,b)=>a-b);}
