import {readVerifiedAsset,createExactPBRExclusions,createExactPBRHandoff,assertPBRGeometryMatches} from './lakeside-walkway-core.js?v=20261015-r32-lakeside-walkway';
import {appendBridgeGeometry,guardBridgeRawDraw,isolateBridgeDrawFailure} from './wooden-bridge-core.js?v=20261015-r36e-wooden-bridge';
import {validateBridgeNavigation,installBridgeNavigation} from './wooden-bridge-navigation.js?v=20261015-r36e-wooden-bridge';
const attempts=new WeakMap();

// Both verified assets and their exact triangle match are required. Loading or
// rendering failure restores the whole previous bridge, shore paths and water
// collision, while independently arriving trees/fences remain untouched.
export function loadWoodenBridgeOnce(renderer,overlay,{contractURL,rawURL,pbrURL,nav,onGeometryChange=()=>{},requestRender=()=>{},onReady=()=>{},onError=()=>{},fetchImpl=fetch}={}){
 if(attempts.has(renderer))return attempts.get(renderer);
 const promise=(async()=>{
  if(!overlay)throw Error('Wooden bridge PBR overlay is unavailable');
  const response=await fetchImpl(contractURL);if(!response.ok)throw Error(`Bridge contract unavailable (${response.status})`);
  const contract=await response.json();validateBridgeNavigation(nav,contract.navigation);
  if(contract.navigation.walkableCrossings.some(item=>!contract.walkSurfaceFeatureIds?.includes(item.sourceFeatureId)))throw Error('Bridge crossing has no exact rendered walk surface');
  const [raw,pbr]=await Promise.all([readVerifiedAsset(rawURL,contract.rawAsset,fetchImpl),readVerifiedAsset(pbrURL,contract.pbrAsset,fetchImpl)]);
  let layer,geometry,navigation,exclusions,handoff,isolation,rawGuard,rolledBack=false,objectURL;
  const rollback=error=>{
   if(rolledBack)return;rolledBack=true;
   handoff?.dispose();rawGuard?.dispose();isolation?.dispose();
   if(layer){layer.enabled=false;layer.state='failed';layer.ready=false;if(layer.prepared?.root)layer.prepared.root.visible=false;}
   exclusions?.restore();navigation?.rollback();geometry?.rollback();
   onGeometryChange();onError(error,{phase:'rollback',oldBridgeRetained:true});requestRender();
  };
  try{
   objectURL=URL.createObjectURL(new Blob([pbr],{type:'model/gltf-binary'}));
   layer=await overlay.loadLayer({id:'wooden-bridge',url:objectURL});
   // No RAF or await between inserting exact geometry and the nav transaction.
   geometry=appendBridgeGeometry(renderer,raw,contract);
   assertPBRGeometryMatches(renderer,layer,contract.pbrMappings);
   navigation=installBridgeNavigation(nav,contract.navigation);
   exclusions=createExactPBRExclusions(overlay,contract.hidePBRFeatureIds||[]);exclusions.sync();
   isolation=isolateBridgeDrawFailure(overlay,layer);
   rawGuard=guardBridgeRawDraw(renderer,geometry.added,rollback);
   handoff=createExactPBRHandoff(renderer,overlay,layer,contract.pbrMappings,{onChange:()=>queueMicrotask(requestRender)});
   onGeometryChange();
   const controller={contract,geometry,navigation,physicalMeshes:geometry.physicalMeshes,rollback,
    beforeFrame(){if(rolledBack)return;try{if(layer.state==='failed'||renderer.gl.isContextLost?.()){rollback(layer.error||Error('Bridge PBR failed'));return;}exclusions.sync();handoff.beginFrame();}catch(error){rollback(error);}},
    afterFrame(){if(rolledBack)return;try{if(layer.state==='failed'){rollback(layer.error||Error('Bridge PBR failed'));return;}if(handoff.finalizeFrame())requestRender();}catch(error){rollback(error);}},
    get state(){return rolledBack?'retained-core-only':layer.ready?'pbr-ready':'awaiting-pbr-color';},
    get hiddenColorPrimitives(){return handoff?.hiddenFeatureCount||0;}
   };
   onReady({phase:'loaded',addedPrimitives:geometry.added.length,replacedPrimitives:geometry.old.length,walkSurfacePrimitives:geometry.physicalMeshes.length});requestRender();return controller;
  }catch(error){rollback(error);throw error;}
  finally{if(objectURL)URL.revokeObjectURL(objectURL);}
 })();attempts.set(renderer,promise);return promise;
}
