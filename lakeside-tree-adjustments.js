// Three explicitly approved illustrative-tree micro-adjustments. All inputs are
// final world XYZ. Preserve the original random height/yaw/species and all
// unrelated absolute ground38 offsets; never rerun tree generation at a new XZ.
import {updateNearLandscape} from './landscaping.js?v=20261015-r23b-alltrees';
const applied=new WeakMap();
const ids=[309,350,353],finite=p=>Array.isArray(p)&&p.length===3&&p.every(Number.isFinite),near=(a,b,t=.001)=>a.every((v,i)=>Math.abs(v-b[i])<t);
function recalc(mesh){const min=[Infinity,Infinity,Infinity],max=[-Infinity,-Infinity,-Infinity];for(let i=0;i<mesh.fitPositions.length;i+=3)for(let c=0;c<3;c++){min[c]=Math.min(min[c],mesh.fitPositions[i+c]);max[c]=Math.max(max[c],mesh.fitPositions[i+c]);}mesh.bounds={min,max};mesh.center=min.map((v,i)=>(v+max[i])/2);mesh.radius=Math.hypot(...max.map((v,i)=>(v-min[i])/2));}
function matchBlock(mesh,stride,point){const p=mesh.fitPositions,matches=[];if(p.length%(stride*3))throw Error('Tree primitive block layout changed');for(let start=0;start<p.length/3;start+=stride){let x=0,z=0;for(let i=start;i<start+stride;i++){x+=p[i*3];z+=p[i*3+2];}if(Math.hypot(x/stride-point[0],z/stride-point[2])<.001)matches.push(Array.from({length:stride},(_,i)=>start+i));}if(matches.length!==1)throw Error('Tree source block does not match its exact world center');return matches[0];}
export function syncMapleTreeAdjustments(prepared,adjustments,raw){
 if(!prepared)return false;const todo=[];
 for(const adjustment of adjustments){const slot=prepared.selected.findIndex(tree=>tree.index===adjustment.treeIndex),source=prepared.selected[slot],record=prepared.records.find(record=>record.tree.index===adjustment.treeIndex);if(!source||!record)throw Error('Affected Maple tree is missing');if(near(source.position,adjustment.positionXYZ,1e-9))continue;if(!near(source.position,adjustment.beforePositionXYZ,1e-7))throw Error('Maple baseline does not match the approved tree position');todo.push({adjustment,slot,source,record,delta:adjustment.positionXYZ.map((v,i)=>v-source.position[i])});}
 for(const{adjustment,slot,source,record,delta}of todo){const tree=Object.freeze({...source,position:Object.freeze([...adjustment.positionXYZ])});prepared.selected[slot]=tree;record.tree=tree;for(const key of ['min','max'])for(const[c,name]of ['x','y','z'].entries())record.worldBounds[key][name]+=delta[c];for(const matrix of record.instanceMatrices)for(let c=0;c<3;c++)matrix.elements[12+c]+=delta[c];}
 if(todo.length){for(const batch of prepared.batches)batch.selection=null;
  // Refresh the exposed update API twice with a different culling input. This
  // invalidates its camera cache without changing a camera, timer or source LOD.
  const eye=raw.walkCamera?.position||raw.eye||[0,0,0],walking=!!raw.walkCamera,active=prepared.root.visible;
  prepared.update(eye,active,{walking,viewProjection:null});prepared.update(eye,active,{walking,viewProjection:raw.vp});
 }
 return !!todo.length;
}
export function applyLakesideTreeAdjustments(renderer,landscapeMeshes,nav,contract,overlay){
 if(applied.has(renderer))return applied.get(renderer);
 const adjustments=contract?.adjustments;
 if(contract?.schemaVersion!==1||!Array.isArray(adjustments)||adjustments.length!==3||adjustments.some(a=>!ids.includes(a.treeIndex)||!finite(a.beforePositionXYZ)||!finite(a.positionXYZ)||a.positionVerified!==false||a.treeHeightUnchanged!==true||a.yawUnchanged!==true||Math.hypot(...a.positionXYZ.map((v,i)=>v-a.beforePositionXYZ[i]))>.201)||new Set(adjustments.map(a=>a.treeIndex)).size!==3)throw Error('Unapproved tree adjustment contract');
 if(!Array.isArray(landscapeMeshes?.trees)||landscapeMeshes.trees.length!==518)throw Error('Complete enhanced tree source is unavailable');
 const originalTrees=landscapeMeshes.trees,originalOffsets={...nav.landscapeTreeBaseOffsets},updates=new Map();
 const add=(mesh,vertices,delta)=>{if(!updates.has(mesh))updates.set(mesh,{before:mesh.fitPositions,after:mesh.fitPositions.slice()});const output=updates.get(mesh).after;for(const vertex of vertices)for(let c=0;c<3;c++)output[vertex*3+c]+=delta[c];};
 for(const adjustment of adjustments){const index=adjustment.treeIndex,tree=originalTrees[index],before=[tree?.position?.[0],tree?.baseY,tree?.position?.[1]];
  if(tree?.index!==index||!near(before,adjustment.beforePositionXYZ,1e-7)||nav.landscapeTreeBaseOffsets[index]!==tree.baseY)throw Error('Enhanced tree/absolute baseline mismatch');
  const delta=adjustment.positionXYZ.map((v,i)=>v-before[i]);let sourceCanopy=0,sourceTrunk=0,enhanced=0,contacts=0;
  for(const mesh of renderer.meshes.filter(mesh=>mesh.layer==='illustrative-landscaping')){
   const stride=mesh.name==='Bark'?24:/^Tree (dark|light)$/.test(mesh.name)?30:0;if(!stride)continue;
   try{const vertices=matchBlock(mesh,stride,before);add(mesh,vertices,delta);if(stride===24)sourceTrunk++;else sourceCanopy++;}catch(error){if(mesh.name==='Bark')throw error;}
  }
  if(sourceCanopy!==1||sourceTrunk!==1)throw Error('Exact low-power tree primitives are unavailable');
  for(const mesh of landscapeMeshes){const range=mesh.landscapeTreeRanges.find(range=>range.index===index);
   if(range){const vertices=new Set(mesh.landscapeOriginalIndices.slice(range.start,range.start+range.count));add(mesh,vertices,delta);enhanced++;}
   if(mesh.landscapeChunk===tree.chunk&&/^shadow(Core|Edge)$/.test(mesh.landscapeMaterial)){const stride=mesh.landscapeMaterial==='shadowCore'?9:16;add(mesh,matchBlock(mesh,stride,before),delta);contacts++;}
  }
  if(enhanced<2||contacts!==2)throw Error('Enhanced tree or contact-shadow ranges are incomplete');
 }
 const refreshed=originalTrees.map(tree=>{const adjustment=adjustments.find(a=>a.treeIndex===tree.index);if(!adjustment)return tree;const delta=adjustment.positionXYZ.map((v,i)=>v-adjustment.beforePositionXYZ[i]);return Object.freeze({...tree,position:Object.freeze([adjustment.positionXYZ[0],adjustment.positionXYZ[2]]),baseY:adjustment.positionXYZ[1],lobes:Object.freeze(tree.lobes.map(lobe=>Object.freeze({...lobe,center:Object.freeze(lobe.center.map((v,i)=>v+delta[i]))})))});});
 const upload=(mesh,positions)=>{renderer.gl.bindBuffer(renderer.gl.ARRAY_BUFFER,mesh.positions);renderer.gl.bufferData(renderer.gl.ARRAY_BUFFER,positions,renderer.gl.STATIC_DRAW);mesh.fitPositions=positions;recalc(mesh);};
 let changed=false;
 const rollback=()=>{for(const[mesh,state]of updates)upload(mesh,state.before);landscapeMeshes.trees=originalTrees;nav.landscapeTreeBaseOffsets=originalOffsets;updateNearLandscape(renderer,landscapeMeshes,[0,0,0],false);renderer.shadowDirty=true;};
 try{
  if(renderer.gl.getError)for(let i=0;i<8&&renderer.gl.getError()!==renderer.gl.NO_ERROR;i++);
  for(const[mesh,state]of updates)upload(mesh,state.after);
  if(renderer.gl.getError&&renderer.gl.getError()!==renderer.gl.NO_ERROR)throw Error('Tree micro-adjustment GPU upload failed');
  landscapeMeshes.trees=Object.freeze(refreshed);for(const adjustment of adjustments)nav.landscapeTreeBaseOffsets[adjustment.treeIndex]=adjustment.positionXYZ[1];
  updateNearLandscape(renderer,landscapeMeshes,[0,0,0],false);changed=true;renderer.shadowDirty=true;
 }catch(error){rollback();throw error;}
 const result={adjustments,changedMeshCount:updates.size,sync(){const prepared=overlay?.layers.get('maples')?.prepared;if(prepared)syncMapleTreeAdjustments(prepared,adjustments,renderer);},rollback(){if(!changed)return;changed=false;const reversed=adjustments.map(a=>({...a,beforePositionXYZ:a.positionXYZ,positionXYZ:a.beforePositionXYZ}));const prepared=overlay?.layers.get('maples')?.prepared;if(prepared)syncMapleTreeAdjustments(prepared,reversed,renderer);rollback();applied.delete(renderer);}};
 try{result.sync();}catch(error){result.rollback();throw error;}applied.set(renderer,result);return result;
}
