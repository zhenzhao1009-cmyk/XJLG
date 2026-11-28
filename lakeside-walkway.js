import {applyLakesideTreeAdjustments} from './lakeside-tree-adjustments.js?v=20261015-r32-lakeside-walkway';
import {readVerifiedAsset,appendExactGeometry,createExactPBRExclusions,createExactPBRHandoff,assertPBRGeometryMatches,isolateLakesideDrawFailure} from './lakeside-walkway-core.js?v=20261015-r32-lakeside-walkway';
import {validateLakesideNavigation,installLakesideNavigation} from './lakeside-walkway-navigation.js?v=20261015-r32-lakeside-walkway';
const attempts=new WeakMap();

// The caller supplies only frozen model contract paths. Geometry, collision,
// exact PBR exclusions and display height all switch as one synchronous unit.
export function loadLakesideWalkwayOnce(renderer,overlay,{contractURL,rawURL,pbrURL,nav,landscapeMeshes,onGeometryChange=()=>{},requestRender=()=>{},onReady=()=>{},onError=()=>{},fetchImpl=fetch}={}){
 if(attempts.has(renderer))return attempts.get(renderer);
 const promise=(async()=>{
  const response=await fetchImpl(contractURL);if(!response.ok)throw Error(`Lakeside contract unavailable (${response.status})`);
  const contract=await response.json();validateLakesideNavigation(contract.navigation);
  const raw=await readVerifiedAsset(rawURL,contract.rawAsset,fetchImpl);
  let geometry,navigation,exclusions,treeAdjustments;
  try{
   geometry=appendExactGeometry(renderer,raw,contract);
   if(contract.treeAdjustments)treeAdjustments=applyLakesideTreeAdjustments(renderer,landscapeMeshes,nav,contract.treeAdjustments,overlay);
   navigation=installLakesideNavigation(nav,contract.navigation);
   exclusions=createExactPBRExclusions(overlay,contract.hidePBRFeatureIds||[]);exclusions.sync();
   onGeometryChange();
  }catch(error){exclusions?.restore();navigation?.rollback();treeAdjustments?.rollback();geometry?.rollback();throw error;}
  let handoff=null,layer=null,isolation=null;
  const controller={contract,geometry,navigation,physicalMeshes:geometry.physicalMeshes,pbrPromise:null,
   beforeFrame(){treeAdjustments?.sync();exclusions.sync();handoff?.beginFrame();},
   afterFrame(){if(handoff?.finalizeFrame())requestRender();},
   get state(){return layer?.ready?'pbr-ready':layer?.state==='failed'?'raw-fallback':'raw-ready';},
   get hiddenColorPrimitives(){return handoff?.hiddenFeatureCount||0;}
  };
  onReady({phase:'raw',addedPrimitives:geometry.added.length,replacedPrimitives:geometry.old.length,walkSurfacePrimitives:geometry.physicalMeshes.length});requestRender();
  if(overlay&&pbrURL&&contract.pbrAsset)controller.pbrPromise=(async()=>{
   let objectURL;
   try{
    const bytes=await readVerifiedAsset(pbrURL,contract.pbrAsset,fetchImpl);
    objectURL=URL.createObjectURL(new Blob([bytes],{type:'model/gltf-binary'}));
    layer=await overlay.loadLayer({id:'lakeside-walkway',url:objectURL});
    assertPBRGeometryMatches(renderer,layer,contract.pbrMappings);
    isolation=isolateLakesideDrawFailure(overlay,layer);
    handoff=createExactPBRHandoff(renderer,overlay,layer,contract.pbrMappings,{onChange:()=>{onGeometryChange();queueMicrotask(requestRender);}});
    onReady({phase:'pbr-loaded',...layer.prepared.stats});requestRender();return layer;
   }catch(error){
    handoff?.dispose();isolation?.dispose();if(layer)overlay.failLayer(layer,error);
    onError(error,{phase:'pbr',rawRetained:true});requestRender();return null;
   }finally{if(objectURL)URL.revokeObjectURL(objectURL);}
  })();
  return controller;
 })();attempts.set(renderer,promise);return promise;
}
