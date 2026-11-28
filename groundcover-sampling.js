import * as THREE from './vendor/three.module.js?v=20261015-g22-r4';
/** Distance-prefiltering for the one authored 50E leaf ground albedo.
 * Uses the original image and its ordinary mip chain. No pixel/geometry edits.
 * Applied only to the exact opaque 50E albedo; leaves/roads/water are excluded.
 */
export const LEAF_GROUND_NAME='50E authored low green leaf cover ground33';
export const LEAF_MAP_SAMPLE='texture2D( map, vMapUv )';
export const LEAF_MAP_PREFILTER='texture2D( map, vMapUv, 0.5 * smoothstep( 10.0, 45.0, length( vViewPosition ) ) )';
export function leafGroundMipBias(distanceM) {
 const x=Math.max(0,Math.min(1,(distanceM-5)/27));
 return 0.8*x*x*(3-2*x);
}
export function installLeafGroundPrefilter(material, mapChunk=THREE.ShaderChunk.map_fragment) {
 if(material?.name!==LEAF_GROUND_NAME || !material.isMeshStandardMaterial || !material.map ||
    material.transparent || material.alphaTest>0 || material.opacity!==1 || material.normalMap ||
    material.metalness!==0 || material.roughness<.8) return false;
 if(typeof mapChunk!=='string'||!mapChunk.includes(LEAF_MAP_SAMPLE)) throw Error('Unexpected Three map fragment; leaf filter not installed.');
 if(material.userData.campusLeafPrefilter) return true;
 const previous=material.onBeforeCompile, key=material.customProgramCacheKey();
 material.onBeforeCompile=function(shader,renderer) {
  previous.call(this,shader,renderer);
  if(!shader.fragmentShader.includes('#include <map_fragment>')) throw Error('Leaf material map shader hook is unavailable.');
  shader.fragmentShader=shader.fragmentShader.replace('#include <map_fragment>',mapChunk.replace(LEAF_MAP_SAMPLE,LEAF_MAP_PREFILTER));
 };
 material.customProgramCacheKey=()=>key+'|leaf-ground-prefilter-v1';
 material.userData.campusLeafPrefilter=true;
 material.needsUpdate=true;
 return true;
}
