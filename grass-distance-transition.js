/** r26: complementary, depth-writing MASK, anchored to final world XZ.
 * No alpha blending, geometry flattening, moving noise or extra render loop.
 * Reuses vCampusPosition from the mandatory shared landscape-lighting hook.
 * No additional vec3 varying; near retains its existing legacy-fade float.
 * Pairing is enabled only after BOTH independent layers are ready and active.
 */
export const GRASS_DISTANCE_TRANSITION=Object.freeze({schemaVersion:1,coverageStartM:2.5,coverageEndM:10.5,normalStartM:.75,normalEndM:8.5,warpCellM:2,warpAmplitudeM:.85,maskCellM:.035,hashModulus:2039,hashSeed:19,mode:'complementary-world-ordered-MASK',normalMode:'near-source-normal-map-to-world-up',farRoughness:.93,castShadow:false,transparent:false,depthWrite:true});
const fract=x=>x-Math.floor(x),mod=(x,n)=>x-Math.floor(x/n)*n,smooth=(a,b,x)=>{const t=Math.max(0,Math.min(1,(x-a)/(b-a)));return t*t*(3-2*t);};
export function grassWorldHash(x,z){x=mod(x,2039);z=mod(z,2039);const n=mod(x*73+z*151+19,2039);return mod(n*n+n*31,2039)/2039;}
export function grassTransitionSample(worldXZ,eyeXZ){const o=GRASS_DISTANCE_TRANSITION,x=worldXZ[0],z=worldXZ[1],qx=x/o.warpCellM,qz=z/o.warpCellM,ix=Math.floor(qx),iz=Math.floor(qz),u=smooth(0,1,fract(qx)),v=smooth(0,1,fract(qz)),a=grassWorldHash(ix,iz)*(1-u)+grassWorldHash(ix+1,iz)*u,b=grassWorldHash(ix,iz+1)*(1-u)+grassWorldHash(ix+1,iz+1)*u,warp=((a*(1-v)+b*v)*2-1)*o.warpAmplitudeM,distanceM=Math.hypot(x-eyeXZ[0],z-eyeXZ[1])+warp,cx=Math.floor(x/o.maskCellM),cz=Math.floor(z/o.maskCellM),b2=(x,y)=>2*x+3*y-4*x*y,bayer=4*b2(mod(cx,2),mod(cz,2))+b2(mod(Math.floor(cx/2),2),mod(Math.floor(cz/2),2)),threshold=fract((bayer+.5)/16+grassWorldHash(Math.floor(cx/4),Math.floor(cz/4))),nearWeight=1-smooth(o.coverageStartM,o.coverageEndM,distanceM);return{distanceM,warp,threshold,nearWeight,nearKeep:threshold<nearWeight,farKeep:threshold>=nearWeight,normalUpWeight:smooth(o.normalStartM,o.normalEndM,distanceM)};}
export function installGrassDistanceTransition(material,{THREE,role,cameraUniform,rootLocal,legacyBand}={}){
 if(!['near','far'].includes(role)||!material.isMeshStandardMaterial)throw Error('Grass transition requires a near/far standard material.');
 if(material.transparent||!material.depthWrite||material.alphaTest<=0)throw Error('Grass transition requires opaque depth-writing MASK.');
 const o=GRASS_DISTANCE_TRANSITION,previous=material.onBeforeCompile,key=material.customProgramCacheKey(),state={role,paired:{value:0},camera:cameraUniform??{value:new THREE.Vector3()}};
 material.grassDistanceTransition=state;
 material.onBeforeCompile=function(shader,renderer){
  previous.call(this,shader,renderer);Object.assign(shader.uniforms,{uGrassPair:state.paired,uGrassEye:state.camera});
  shader.fragmentShader=`uniform vec3 uGrassEye; uniform float uGrassPair;
   float grassHash(vec2 p){p=mod(p,2039.0);float n=mod(p.x*73.0+p.y*151.0+19.0,2039.0);return mod(n*n+n*31.0,2039.0)/2039.0;}
   float grassB2(vec2 p){return 2.0*p.x+3.0*p.y-4.0*p.x*p.y;}
   float grassThreshold(vec2 p){vec2 c=floor(p/${o.maskCellM});float b=4.0*grassB2(mod(c,2.0))+grassB2(mod(floor(c/2.0),2.0));return fract((b+0.5)/16.0+grassHash(floor(c/4.0)));}
   float grassDistance(vec2 p){vec2 q=p/${o.warpCellM.toFixed(1)},i=floor(q),f=fract(q);f=f*f*(3.0-2.0*f);float n=mix(mix(grassHash(i),grassHash(i+vec2(1.0,0.0)),f.x),mix(grassHash(i+vec2(0.0,1.0)),grassHash(i+vec2(1.0,1.0)),f.x),f.y);return length(p-uGrassEye.xz)+(n*2.0-1.0)*${o.warpAmplitudeM};}
  `+shader.fragmentShader;
  let mask=`#include <alphatest_fragment>
   float grassD=grassDistance(vCampusPosition.xz);
   if(uGrassPair>0.5){float grassNear=1.0-smoothstep(${o.coverageStartM},${o.coverageEndM},grassD);float grassH=grassThreshold(vCampusPosition.xz);if(${role==='near'?'grassH>=grassNear':'grassH<grassNear'})discard;}`;
  if(role==='near'){
   Object.assign(shader.uniforms,{uGrassRootLocal:{value:rootLocal},uGrassLegacyFade:{value:new THREE.Vector2(legacyBand.fadeStartM,legacyBand.radiusM)},uGrassBaseCutoff:{value:material.alphaTest}});
   shader.vertexShader='uniform vec3 uGrassRootLocal; uniform vec3 uGrassEye; uniform vec2 uGrassLegacyFade; varying float vGrassLegacyFade;\n'+shader.vertexShader;
   shader.vertexShader=shader.vertexShader.replace('#include <begin_vertex>',`#include <begin_vertex>
    vec4 grassRoot=vec4(uGrassRootLocal,1.0);
    #ifdef USE_INSTANCING
     grassRoot=instanceMatrix*grassRoot;
    #endif
    float grassRootDistance=length((modelMatrix*grassRoot).xz-uGrassEye.xz);
    vGrassLegacyFade=1.0-smoothstep(uGrassLegacyFade.x,uGrassLegacyFade.y,grassRootDistance);`);
   shader.fragmentShader='varying float vGrassLegacyFade; uniform float uGrassBaseCutoff;\n'+shader.fragmentShader;
   mask+='\nelse if(diffuseColor.a<mix(1.001,uGrassBaseCutoff,clamp(vGrassLegacyFade,0.0,1.0)))discard;';
   shader.fragmentShader=shader.fragmentShader.replace('#include <roughnessmap_fragment>',`#include <roughnessmap_fragment>\n    if(uGrassPair>0.5)roughnessFactor=mix(roughnessFactor,${o.farRoughness},smoothstep(${o.normalStartM},${o.normalEndM},grassD));`);
   shader.fragmentShader=shader.fragmentShader.replace('#include <normal_fragment_maps>',`#include <normal_fragment_maps>
    if(uGrassPair>0.5){vec3 grassUp=normalize((viewMatrix*vec4(0.0,1.0,0.0,0.0)).xyz);float grassNormalMix=smoothstep(${o.normalStartM},${o.normalEndM},grassD);vec3 grassMixedNormal=mix(normal,grassUp,grassNormalMix);float grassNormalLength2=dot(grassMixedNormal,grassMixedNormal);normal=grassNormalLength2>0.000001?grassMixedNormal*inversesqrt(grassNormalLength2):grassUp;}`);
  }
  shader.fragmentShader=shader.fragmentShader.replace('#include <alphatest_fragment>',mask);
 };
 material.customProgramCacheKey=()=>key+'|grass-world-complement-r26-'+role;material.needsUpdate=true;return material;
}
export function setPreparedGrassPair(prepared,enabled,eye){for(const material of prepared?.materialSet??[]){const s=material.grassDistanceTransition;if(s){s.paired.value=enabled?1:0;if(eye)s.camera.value.fromArray(eye);}}}
