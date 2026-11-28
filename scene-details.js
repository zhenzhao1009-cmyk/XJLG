/* Static, lossless glTF PBR detail pass for CampusView.
 * Draw after raw.render() and before the avatar. It shares raw's context/depth;
 * it never clears, resizes the canvas, changes the source geometry or downsizes
 * a texture. Readiness means a successful draw, not merely a successful fetch.
 */
import * as THREE from './vendor/three.module.js?v=20261015-g22-r4';
import {GLTFLoader} from './vendor/GLTFLoader.js?v=20261015-g22-r4';

const materialsOf = object => Array.isArray(object.material) ? object.material : [object.material];
const finiteMatrix = matrix => matrix.elements.every(Number.isFinite);
const powerOfTwo = n => n > 0 && (n & (n - 1)) === 0;
const now = () => globalThis.performance?.now() ?? Date.now();
// This adapter deliberately targets the bundled r160 implementation. The raw
// renderer owns its packed-depth texture; Three must never upload/delete it.
export const LANDSCAPE_THREE_REVISION = '160';
export function installLandscapeLighting(material, uniforms) {
 if (!material.isMeshStandardMaterial) throw Error('Landscape lighting requires glTF metallic-roughness PBR materials.');
 const previous = material.onBeforeCompile, key = material.customProgramCacheKey();
 material.onBeforeCompile = function(shader, renderer) {
  previous.call(this, shader, renderer);
  Object.assign(shader.uniforms, uniforms);
  shader.vertexShader = 'uniform mat4 uCampusVP;\nvarying vec3 vCampusPosition;\nvarying vec3 vCampusNormal;\n' + shader.vertexShader;
  shader.vertexShader = shader.vertexShader.replace('#include <project_vertex>', `#include <project_vertex>
   vec4 campusPosition = vec4(transformed, 1.0);
   #ifdef USE_INSTANCING
    campusPosition = instanceMatrix * campusPosition;
   #endif
   vCampusPosition = (modelMatrix * campusPosition).xyz;
   // Match raw's single Float32 VP multiplication for shared depth.
   gl_Position = uCampusVP * vec4(vCampusPosition, 1.0);
   vCampusNormal = inverseTransformDirection(transformedNormal, viewMatrix);`);
  shader.fragmentShader = `
   varying vec3 vCampusPosition; varying vec3 vCampusNormal;
   uniform sampler2D uCampusShadow; uniform mat4 uCampusLightVP;
   uniform vec3 uCampusSun; uniform float uCampusShadows;
   uniform float uCampusShadowTexel; uniform float uCampusShadowBias;
   uniform vec4 uCampusActor; uniform float uCampusContact; uniform float uCampusFog;
   float campusShadow() {
    vec4 lightPosition = uCampusLightVP * vec4(vCampusPosition, 1.0);
    vec3 p = lightPosition.xyz / lightPosition.w * 0.5 + 0.5;
    if (uCampusShadows < 0.5 || p.x <= 0.0 || p.x >= 1.0 || p.y <= 0.0 || p.y >= 1.0 || p.z <= 0.0 || p.z >= 1.0) return 1.0;
    float diffuse = max(dot(normalize(vCampusNormal), uCampusSun), 0.0);
    float bias = uCampusShadowBias * (1.0 + 2.0 * (1.0 - diffuse));
    float shade = 0.0;
    for (int x = -1; x <= 1; x++) for (int y = -1; y <= 1; y++) {
     vec4 packedDepth = texture2D(uCampusShadow, p.xy + vec2(float(x), float(y)) * uCampusShadowTexel);
     float depth = dot(packedDepth, vec4(1.0/16777216.0, 1.0/65536.0, 1.0/256.0, 1.0));
     shade += p.z - bias <= depth ? 1.0 : 0.12;
    }
    return shade / 9.0;
   }
  ` + shader.fragmentShader;
  const lights = THREE.ShaderChunk.lights_fragment_begin.replace(
   'getDirectionalLightInfo( directionalLight, directLight );',
   `getDirectionalLightInfo( directionalLight, directLight );
    if (dot(directLight.direction, normalize((viewMatrix * vec4(uCampusSun, 0.0)).xyz)) > 0.9999) directLight.color *= campusShadow();`);
  shader.fragmentShader = shader.fragmentShader.replace('#include <lights_fragment_begin>', lights);
  shader.fragmentShader = shader.fragmentShader.replace('#include <opaque_fragment>', `
   if (uCampusContact > 0.5 && normalize(vCampusNormal).y > 0.65 && abs(vCampusPosition.y - uCampusActor.z) < 0.95) {
    vec2 d = vCampusPosition.xz - uCampusActor.xy;
    vec2 sd = normalize(-uCampusSun.xz);
    float along = dot(d, sd), across = dot(d, vec2(sd.y, -sd.x));
    float q = pow((along - 0.43)/(1.1 + uCampusActor.w * 0.4), 2.0) + pow(across/(0.46 + uCampusActor.w * 0.28), 2.0);
    outgoingLight *= 1.0 - 0.34 * (1.0 - smoothstep(0.05, 1.0, q));
   }
   #include <opaque_fragment>`);
  shader.fragmentShader = shader.fragmentShader.replace('#include <colorspace_fragment>', `#include <colorspace_fragment>
   gl_FragColor.rgb = mix(gl_FragColor.rgb, vec3(0.73, 0.79, 0.84), smoothstep(420.0, 1650.0, length(vViewPosition)) * uCampusFog * 0.55);`);
 };
 material.customProgramCacheKey = () => key + '|campus-static-lighting-r160-v2';
 material.needsUpdate = true;
 return material;
}

// Use the *actual* projection-view product, including the aerial renderer's
// dynamic near/far planes. Rebuilding a nominal perspective camera loses depth
// agreement. Retain P = VP * cameraWorld for view/light vectors and culling;
// the material hook uses raw VP directly for clip positions, avoiding a second
// Float32 factorization path when sharing depth with the raw renderer.
export function syncLandscapeCamera(camera, raw) {
 if (!raw?.vp || raw.vp.length !== 16 || !raw.eye || raw.eye.length !== 3 ||
     ![...raw.vp, ...raw.eye].every(Number.isFinite)) throw Error('Landscape camera is not ready.');
 camera.matrixAutoUpdate = false;
 camera.matrixWorldAutoUpdate = false;
 camera.position.fromArray(raw.eye);
 camera.matrix.makeTranslation(...raw.eye);
 camera.matrixWorld.copy(camera.matrix);
 camera.matrixWorldInverse.copy(camera.matrixWorld).invert();
 camera.projectionMatrix.fromArray(raw.vp).multiply(camera.matrixWorld);
 camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert();
 return camera;
}

// The frozen flower asset uses RGB PNGs with no transparency, despite BLEND
// metadata. Inspect cached encoded bytes once; never read a 2K canvas back or
// infer opacity from a material name alone. Unknown/transparent PNGs stay BLEND.
export function isVerifiedOpaqueRGBPNG(buffer, width = 2048, height = 2048) {
 try {
  const bytes = buffer instanceof ArrayBuffer ? new Uint8Array(buffer) :
   ArrayBuffer.isView(buffer) ? new Uint8Array(buffer.buffer, buffer.byteOffset, buffer.byteLength) : null;
  if (!bytes || bytes.length < 45 || ![137,80,78,71,13,10,26,10].every((v,i) => bytes[i] === v)) return false;
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let offset = 8, header = false, data = false;
  while (offset + 12 <= bytes.length) {
   const length = view.getUint32(offset), end = offset + 12 + length;
   if (end > bytes.length) return false;
   const type = String.fromCharCode(...bytes.subarray(offset + 4, offset + 8));
   if (!header && type !== 'IHDR') return false;
   if (type === 'IHDR') {
    if (header || offset !== 8 || length !== 13 || view.getUint32(offset + 8) !== width ||
        view.getUint32(offset + 12) !== height || bytes[offset + 16] !== 8 || bytes[offset + 17] !== 2 ||
        bytes[offset + 18] !== 0 || bytes[offset + 19] !== 0 || bytes[offset + 20] !== 0) return false;
    header = true;
   } else if (type === 'tRNS' || type === 'acTL') return false;
   else if (type === 'IDAT') data = data || length > 0;
   else if (type === 'IEND') return header && data && length === 0 && end === bytes.length;
   offset = end;
  }
 } catch (_) { /* A failed proof leaves the authored transparency untouched. */ }
 return false;
}

export async function normalizeVerifiedOpaqueFlora(gltf, prepared, layerId) {
 if (layerId !== 'flowers') return [];
 const parser = gltf?.parser, json = parser?.json;
 if (!json || !parser.associations || !prepared?.materialSet || !prepared?.records) return [];
 const known = new Map([
  ['celandine_01', 'celandine_01_diff_2k'],
  ['grass_medium_01', 'grass_medium_01_diff_2k']
 ]);
 const changed = [];
 for (const material of prepared.materialSet) {
  try {
   const index = parser.associations.get(material)?.materials, source = json.materials?.[index];
   if (!Number.isInteger(index) || !known.has(source?.name) || material.name !== source.name ||
       source.alphaMode !== 'BLEND' || source.doubleSided !== true || source.extensions ||
       material.type !== 'MeshStandardMaterial' || !material.transparent || material.depthWrite !== false ||
       material.side !== THREE.DoubleSide || material.opacity !== 1 || material.vertexColors ||
       material.alphaMap || material.alphaTest !== 0 || material.alphaHash || material.transmission > 0) continue;
   const pbr = source.pbrMetallicRoughness, reference = pbr?.baseColorTexture;
   if ((pbr?.baseColorFactor && pbr.baseColorFactor[3] !== 1) || pbr?.extensions || reference?.extensions ||
       !Number.isInteger(reference?.index) || !material.map ||
       parser.associations.get(material.map)?.textures !== reference.index) continue;
   const texture = json.textures?.[reference.index], image = json.images?.[texture?.source];
   const view = json.bufferViews?.[image?.bufferView], buffer = json.buffers?.[view?.buffer];
   if (texture?.extensions || image?.extensions || image?.mimeType !== 'image/png' ||
       image.name !== known.get(source.name) || image.uri !== undefined || !Number.isInteger(image.bufferView) ||
       !buffer || buffer.uri !== undefined || material.map.image?.width !== 2048 || material.map.image?.height !== 2048) continue;
   const records = prepared.records.filter(record => materialsOf(record).includes(material));
   if (!records.length || records.some(record => record.geometry.attributes.color || record.geometry.morphAttributes?.color) ||
       json.meshes?.some(mesh => mesh.primitives?.some(primitive => primitive.material === index &&
        (primitive.attributes?.COLOR_0 !== undefined || primitive.extensions)))) continue;
   const encoded = await parser.getDependency('bufferView', image.bufferView);
   if (!isVerifiedOpaqueRGBPNG(encoded)) continue;
   material.transparent = false;
   material.depthWrite = true;
   material.needsUpdate = true;
   changed.push(material.name);
  } catch (_) { /* No alpha proof means no material change. */ }
 }
 return changed;
}

// Exposed for reproducible CPU QA. All attributes, indices, texture references,
// alpha modes, sidedness, and source transforms are retained unchanged.
export function prepareStaticLandscape(gltf, options = {}) {
 if (!gltf?.scene) throw Error('Landscape glTF has no scene.');
 if (gltf.animations?.length || gltf.parser?.json?.skins?.length) throw Error('Landscape patches must be static, without animation or skins.');
 const root = new THREE.Group();
 root.name = 'Static landscape: ' + (options.id || 'layer');
 const source = gltf.scene;
 source.updateMatrixWorld(true);
 const records = [], batches = [], bins = new Map();
 const geometrySet = new Set(), materialSet = new Set(), textureSet = new Set();
 const maxAttributes = options.maxAttributes ?? 8;
 let vertices = 0, triangles = 0;
 function visit(object, inherited = {}, ancestorVisible = true) {
  const data = {...inherited, ...object.userData};
  const visible = ancestorVisible && object.visible;
  if (object.isSkinnedMesh || object.isBone || object.morphTargetInfluences?.length || object.isInstancedMesh) {
   throw Error('Landscape patches require ordinary static meshes; skinning, morphs and pre-instancing are unsupported.');
  }
  if (object.isMesh) {
   const geometry = object.geometry, materials = materialsOf(object);
   if (!geometry?.attributes.position || !finiteMatrix(object.matrixWorld)) throw Error('Invalid landscape geometry or transform.');
   if (materials.some(m => !m)) throw Error('Landscape mesh has a missing material.');
   geometry.computeBoundingSphere();
   const sphere = geometry.boundingSphere.clone().applyMatrix4(object.matrixWorld);
   if (!Number.isFinite(sphere.radius) || !sphere.center.toArray().every(Number.isFinite)) throw Error('Invalid landscape bounds.');
   const matrix = object.matrixWorld.clone();
   const record = {name:object.name, geometry, material:object.material, matrix, sphere, data, sourceVisible:visible,
    nearOnly:options.nearOnly === true || data.nearOnly === true || data.landscapeLOD === 'near',
    maxDistance:Number.isFinite(data.maxDistance) ? Math.max(0, data.maxDistance) : (options.maxDistance ?? 90), visible:false};
   records.push(record);
   geometrySet.add(geometry);
   for (const material of materials) {
    materialSet.add(material);
    for (const value of Object.values(material)) if (value?.isTexture) textureSet.add(value);
   }
   vertices += geometry.attributes.position.count;
   triangles += (geometry.index?.count ?? geometry.attributes.position.count) / 3;
   // Preserve transparent sorting: glTF BLEND objects remain separate. Negative
   // scale and excess attribute counts also use ordinary Mesh draw calls.
   const instancingSafe = options.instancing === true && materials.every(m => !m.transparent) &&
    matrix.determinant() > 0 && Object.keys(geometry.attributes).length + 4 <= maxAttributes;
   if (instancingSafe) {
    const key = [geometry.uuid, ...materials.map(m => m.uuid), data.layer || '', data.category || '',
     Math.floor(sphere.center.x / 32), Math.floor(sphere.center.z / 32)].join('|');
    if (!bins.has(key)) bins.set(key, []);
    bins.get(key).push(record);
   } else bins.set(Symbol(), [record]);
  } else if (object.isLine || object.isPoints || object.isLight || object.isCamera) {
   throw Error('Landscape patches must contain static triangle meshes only.');
  }
  for (const child of object.children) visit(child, data, visible);
 }
 visit(source);
 if (!records.length) throw Error('Landscape patch contains no meshes.');
 for (const members of bins.values()) {
  const first = members[0];
  let object;
  if (members.length > 1) {
   object = new THREE.InstancedMesh(first.geometry, first.material, members.length);
   object.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
   members.forEach((record, i) => object.setMatrixAt(i, record.matrix));
   object.instanceMatrix.needsUpdate = true;
   // The compacted instance list can change. The fixed union sphere stays a
   // conservative bound, avoiding stale bounding spheres and lost instances.
   object.boundingSphere = members.reduce((s, record) => s.union(record.sphere), new THREE.Sphere());
  } else {
   object = new THREE.Mesh(first.geometry, first.material);
   object.matrix.copy(first.matrix);
  }
  object.name = first.name;
  object.matrixAutoUpdate = false;
  object.frustumCulled = true;
  root.add(object);
  batches.push({object, members, selection:null});
 }
 root.updateMatrixWorld(true);
 return {root, records, batches, geometrySet, materialSet, textureSet,
  stats:{sourceMeshes:records.length, renderObjects:batches.length, instancedBatches:batches.filter(b => b.object.isInstancedMesh).length,
   geometryCount:geometrySet.size, materials:materialSet.size, textures:textureSet.size, sourceVertices:vertices, sourceTriangles:triangles}};
}

export class LandscapeOverlay {
 constructor(raw, {onReady = null, onError = null} = {}) {
  if (!raw?.gl || !raw.canvas) throw Error('LandscapeOverlay requires the existing campus renderer.');
  this.raw = raw; this.onReady = onReady; this.onError = onError;
  this.scene = new THREE.Scene(); this.camera = new THREE.PerspectiveCamera();
  this.layers = new Map(); this.enabled = true; this.disposed = false; this.renderer = null;
  this.fallbacks = new Map(); this.stats = {drawCalls:0, triangles:0, cpuMs:0};
  this.shadowTexture = new THREE.Texture();
  this.shadowTexture.name = 'Borrowed raw packed shadow depth (never owned)';
  this.shadowTexture.isRenderTargetTexture = true;
  this.shadowTexture.generateMipmaps = false;
  this.shadowTexture.minFilter = this.shadowTexture.magFilter = THREE.NearestFilter;
  this.lightingUniforms = {
   uCampusVP:{value:new THREE.Matrix4()},
   uCampusShadow:{value:this.shadowTexture}, uCampusLightVP:{value:new THREE.Matrix4()},
   uCampusSun:{value:new THREE.Vector3()}, uCampusShadows:{value:0},
   uCampusShadowTexel:{value:1/1024}, uCampusShadowBias:{value:.00012},
   uCampusActor:{value:new THREE.Vector4(0,0,-100,0)}, uCampusContact:{value:0}, uCampusFog:{value:0}
  };
  this.angle = raw.gl.getExtension('ANGLE_instanced_arrays');
  this.maxAttributes = raw.gl.getParameter(raw.gl.MAX_VERTEX_ATTRIBS) || 8;
  this.maxTextureSize = raw.gl.getParameter(raw.gl.MAX_TEXTURE_SIZE) || 0;
  const anisotropy = raw.gl.getExtension('EXT_texture_filter_anisotropic') ||
   raw.gl.getExtension('MOZ_EXT_texture_filter_anisotropic') || raw.gl.getExtension('WEBKIT_EXT_texture_filter_anisotropic');
  this.textureAnisotropy = anisotropy ? Math.min(4, raw.gl.getParameter(anisotropy.MAX_TEXTURE_MAX_ANISOTROPY_EXT) || 1) : 1;
  this.hasUintIndices = !!raw.gl.getExtension('OES_element_index_uint');
  this.hasDerivatives = !!raw.gl.getExtension('OES_standard_derivatives');
  this.scene.add(new THREE.HemisphereLight(0xf0f6ed, 0x697161, 1.2));
  this.sun = new THREE.DirectionalLight(0xfff3df, 2.2); this.scene.add(this.sun);
  const fill = new THREE.DirectionalLight(0xddeaf8, .35); fill.position.set(8,5,-10); this.scene.add(fill);
  this.setSunDirection(raw.light || [-.58,.82,.46]);
 }
 setSunDirection(direction) {
  const values = direction?.isVector3 ? direction.toArray() : direction;
  if (!values || values.length !== 3 || !values.every(Number.isFinite) || Math.hypot(...values) === 0) throw Error('Invalid landscape sun direction.');
  this.sun.position.fromArray(values).normalize().multiplyScalar(100);
  return this;
 }
 async loadLayer({id, url, fallbackLayers = [], nearOnly = false, maxDistance = 90} = {}) {
  if (this.disposed) throw Error('Landscape overlay was disposed.');
  if (!id || typeof url !== 'string' || !url) throw Error('A landscape layer needs an id and verified URL.');
  if (this.layers.has(id)) throw Error('Landscape layer already exists: ' + id);
  if (!Array.isArray(fallbackLayers) || fallbackLayers.some(name => typeof name !== 'string' || !name)) throw Error('Invalid fallback layer names.');
  if (!Number.isFinite(maxDistance) || maxDistance <= 0) throw Error('Invalid landscape detail distance.');
  // A global fallback layer cannot be suppressed just around individual plants.
  if (nearOnly && fallbackLayers.length) throw Error('Near-only details must not replace an entire core fallback layer.');
  const layer = {id, url, fallbackLayers:[...new Set(fallbackLayers)], enabled:true, state:'loading', ready:false,
   nearOnly:!!nearOnly, maxDistance, error:null, prepared:null, reported:false};
  this.layers.set(id, layer);
  const errors = [];
  const manager = new THREE.LoadingManager(); manager.onError = url => errors.push(url);
  let gltf, preparedReleasedDuringLoad = false;
  try {
   gltf = await new GLTFLoader(manager).loadAsync(url);
   if (this.disposed || this.layers.get(id) !== layer) throw Error('Landscape load was cancelled.');
   if (errors.length) throw Error('Landscape resource failed to load: ' + errors.join(', '));
   // GLTFLoader can otherwise recover a failed image as a null map. Do not hide
   // the core fallback if any authored PBR map did not really load.
   const expected = gltf.parser?.json?.materials || [];
   for (let i = 0; i < expected.length; i++) {
    const material = await gltf.parser.getDependency('material', i), source = expected[i];
    const required = [[source.pbrMetallicRoughness?.baseColorTexture,'map'],[source.normalTexture,'normalMap'],
     [source.pbrMetallicRoughness?.metallicRoughnessTexture,'roughnessMap'],
     [source.pbrMetallicRoughness?.metallicRoughnessTexture,'metalnessMap'],[source.occlusionTexture,'aoMap'],[source.emissiveTexture,'emissiveMap']];
    for (const [reference, slot] of required) if (reference && !material[slot]) throw Error('Landscape material map is missing: ' + slot);
   }
   layer.prepared = prepareStaticLandscape(gltf, {id, nearOnly, maxDistance:layer.maxDistance, instancing:!!this.angle, maxAttributes:this.maxAttributes});
   this.validateResources(layer.prepared);
   // Run after batching so this correction cannot alter instance grouping.
   layer.alphaNormalizedMaterials = await normalizeVerifiedOpaqueFlora(gltf, layer.prepared, id);
   if (this.disposed || this.layers.get(id) !== layer) {
    // removeLayer/dispose already released this prepared resource set.
    preparedReleasedDuringLoad = true;
    throw Error('Landscape load was cancelled.');
   }
   for (const name of layer.fallbackLayers) {
    const replacements = layer.prepared.records.filter(record => record.data.replacesCoreLayer === name);
    if (!replacements.length || replacements.some(record => record.nearOnly)) throw Error('A complete, non-distance-limited replacement is required for core layer: ' + name);
   }
   for (const material of layer.prepared.materialSet) installLandscapeLighting(material, this.lightingUniforms);
   for (const {object} of layer.prepared.batches) object.onAfterRender = () => {layer.drawnThisFrame = true;};
   this.scene.add(layer.prepared.root); layer.state = 'loaded';
   return layer;
  } catch (error) {
   if (!preparedReleasedDuringLoad) {
    if (layer.prepared) this.releasePrepared(layer.prepared);
    else if (gltf?.scene) this.releaseSource(gltf.scene);
   }
   layer.prepared = null; this.failLayer(layer, error); throw error;
  }
 }
 validateResources(prepared) {
  for (const geometry of prepared.geometrySet) if (geometry.index?.array instanceof Uint32Array && !this.hasUintIndices) throw Error('This device cannot preserve the landscape 32-bit indices.');
  for (const material of prepared.materialSet) if (material.normalMap && !this.hasDerivatives && !prepared.records.every(r => !!r.geometry.attributes.tangent)) throw Error('This device cannot preserve the authored normal maps.');
  for (const texture of prepared.textureSet) {
   const image = texture.image;
   if (!image || !image.width || !image.height) throw Error('Landscape texture did not decode.');
   if (image.width > this.maxTextureSize || image.height > this.maxTextureSize) throw Error('Landscape texture exceeds this device limit; source quality was retained.');
   const requiresPOT = texture.wrapS !== THREE.ClampToEdgeWrapping || texture.wrapT !== THREE.ClampToEdgeWrapping ||
    ![THREE.NearestFilter, THREE.LinearFilter].includes(texture.minFilter);
   if (requiresPOT && (!powerOfTwo(image.width) || !powerOfTwo(image.height))) throw Error('This WebGL1 device would resize an authored landscape texture.');
   // Improve grazing-angle sampling without changing source maps or mip filters.
   if (texture.anisotropy !== this.textureAnisotropy) {
    texture.anisotropy = this.textureAnisotropy; texture.needsUpdate = true;
   }
  }
 }
 ensureRenderer() {
  if (this.renderer) return this.renderer;
  if (THREE.REVISION !== LANDSCAPE_THREE_REVISION) throw Error('The shared landscape shadow adapter requires Three r160.');
  const r = new THREE.WebGLRenderer({canvas:this.raw.canvas, context:this.raw.gl, antialias:true, alpha:false});
  r.autoClear = false; r.autoClearColor = false; r.autoClearDepth = false; r.autoClearStencil = false;
  r.outputColorSpace = THREE.SRGBColorSpace; r.toneMapping = THREE.ACESFilmicToneMapping; r.toneMappingExposure = 1.05;
  r.shadowMap.enabled = false;
  r.debug.checkShaderErrors = true;
  r.debug.onShaderError = (gl, program, vertex, fragment) => {
   throw Error('Landscape shader failed: ' + [gl.getProgramInfoLog(program),gl.getShaderInfoLog(vertex),gl.getShaderInfoLog(fragment)].filter(Boolean).join('\n'));
  };
  this.renderer = r;
  return r;
 }
 syncLighting(renderer, raw) {
  const uniforms = this.lightingUniforms, target = raw.shadowTarget;
  uniforms.uCampusVP.value.fromArray(raw.vp);
  // isRenderTargetTexture bypasses uploadTexture in r160. No __webglInit,
  // needsUpdate, render target owner, or disposal listener is ever installed.
  renderer.properties.get(this.shadowTexture).__webglTexture = target?.texture;
  const shadowReady = !!(target?.texture && raw.lightVP?.length === 16 && raw.meshes?.length && raw.shadowsEnabled !== false);
  uniforms.uCampusShadows.value = shadowReady ? 1 : 0;
  if (raw.lightVP?.length === 16) uniforms.uCampusLightVP.value.fromArray(raw.lightVP);
  if (target?.w > 0) uniforms.uCampusShadowTexel.value = 1 / target.w;
  uniforms.uCampusShadowBias.value = raw.walkCamera ? .000075 : .00012;
  uniforms.uCampusSun.value.copy(this.sun.position).normalize();
  uniforms.uCampusActor.value.fromArray(raw.actor || [0,0,-100,0]);
  uniforms.uCampusContact.value = raw.walkCamera && raw.actor ? 1 : 0;
  uniforms.uCampusFog.value = raw.fogStrength ?? (raw.walkCamera ? 1 : 0);
 }
 setEnabled(enabled) {this.enabled = !!enabled; this.syncFallbacks(); return this;}
 setLayerEnabled(id, enabled) {
  const layer = this.layers.get(id); if (!layer) return false;
  layer.enabled = !!enabled; this.syncFallbacks(); return true;
 }
 setLayerDistance(id, metres) {
  if (!Number.isFinite(metres) || metres <= 0) throw Error('Invalid landscape detail distance.');
  const layer = this.layers.get(id); if (!layer) return false;
  layer.maxDistance = metres;
  for (const record of layer.prepared?.records || []) record.maxDistance = metres;
  this.update(); return true;
 }
 // Call before raw.render() if layer/category toggles changed this frame.
 // render() also calls this, so a normal continuous loop needs no extra hook.
 update(raw = this.raw) {
  if (raw !== this.raw) throw Error('LandscapeOverlay cannot move between WebGL contexts.');
  const eye = raw.eye, walking = !!raw.walkCamera;
  const eyeVector = eye ? new THREE.Vector3().fromArray(eye) : null;
  for (const layer of this.layers.values()) {
   if (!layer.prepared) continue;
   const active = this.enabled && layer.enabled && layer.state !== 'failed';
   layer.prepared.root.visible = active;
   for (const record of layer.prepared.records) {
    const data = record.data;
    record.visible = active && record.sourceVisible && data.defaultVisible !== false &&
     !raw.hidden?.has(data.category || 'other') && !raw.hiddenLayers?.has(data.layer) &&
     !(data.sourceLayer && raw.hiddenLayers?.has(data.sourceLayer)) &&
     (!record.nearOnly || (walking && eyeVector && record.sphere.center.distanceTo(eyeVector) - record.sphere.radius <= record.maxDistance));
   }
   for (const batch of layer.prepared.batches) {
    if (!batch.object.isInstancedMesh) {batch.object.visible = batch.members[0].visible; continue;}
    const indices = []; for (let i = 0; i < batch.members.length; i++) if (batch.members[i].visible) indices.push(i);
    const selection = indices.join(',');
    if (selection !== batch.selection) {
     indices.forEach((index, slot) => batch.object.setMatrixAt(slot, batch.members[index].matrix));
     batch.object.count = indices.length; batch.object.instanceMatrix.needsUpdate = true; batch.selection = selection;
    }
    batch.object.visible = indices.length > 0;
   }
  }
  this.syncFallbacks(); return this;
 }
 syncFallbacks() {
  const desired = new Set();
  for (const layer of this.layers.values()) if (this.enabled && layer.enabled && layer.ready && layer.state !== 'failed') {
   for (const name of layer.fallbackLayers) {
    const matching = layer.prepared?.records.filter(r => r.data.replacesCoreLayer === name);
    if (matching?.length && matching.every(r => r.sourceVisible && r.data.defaultVisible !== false &&
     !this.raw.hidden?.has(r.data.category || 'other') && !this.raw.hiddenLayers?.has(r.data.layer) &&
     !(r.data.sourceLayer && this.raw.hiddenLayers?.has(r.data.sourceLayer)))) desired.add(name);
   }
  }
  for (const name of desired) if (!this.fallbacks.has(name)) {
   this.fallbacks.set(name, this.raw.hiddenLayers?.has(name) || false);
   this.raw.setLayerHidden(name, true);
  }
  for (const [name, wasHidden] of this.fallbacks) if (!desired.has(name)) {
   this.raw.setLayerHidden(name, wasHidden); this.fallbacks.delete(name);
  }
 }
 render(raw = this.raw) {
  if (this.disposed) return false;
  if (raw.gl.isContextLost?.()) {
   for (const layer of this.layers.values()) if (layer.ready) this.failLayer(layer, Error('Landscape WebGL context was lost.'));
   return false;
  }
  this.update(raw);
  const drawing = [...this.layers.values()].filter(layer => layer.prepared?.root.visible && layer.prepared.records.some(r => r.visible));
  if (!drawing.length) {this.stats.drawCalls = 0; this.stats.triangles = 0; return false;}
  const started = now(); let r;
  try {
   const initializing = drawing.some(layer => !layer.ready);
   // Do not attribute a raw pass's stale GL error to this upload. Only the
   // first draw/texture upload is checked, avoiding a per-frame GPU sync.
   if (initializing) for (let i = 0; i < 8 && raw.gl.getError() !== raw.gl.NO_ERROR; i++);
   syncLandscapeCamera(this.camera, raw);
   r = this.ensureRenderer();
   r.resetState(); r.setViewport(0, 0, raw.canvas.width, raw.canvas.height);
   this.syncLighting(r, raw);
   for (const layer of drawing) layer.drawnThisFrame = false;
   r.render(this.scene, this.camera);
   if (initializing) {
    const error = raw.gl.getError();
    if (error !== raw.gl.NO_ERROR) throw Error('Landscape GPU upload/draw failed (WebGL error ' + error + ').');
   }
   this.stats = {drawCalls:r.info.render.calls, triangles:r.info.render.triangles, cpuMs:now()-started};
   for (const layer of drawing) if (!layer.ready && layer.drawnThisFrame) {
    layer.ready = true; layer.state = 'ready';
    try {this.onReady?.({id:layer.id, ...layer.prepared.stats});} catch (error) {console.error('CAMPUS_LANDSCAPE_CALLBACK_ERROR', error);}
   }
   this.syncFallbacks();
   if (raw.canvas.dataset) {
    raw.canvas.dataset.landscapeDrawCalls = String(this.stats.drawCalls);
    raw.canvas.dataset.landscapeTriangles = String(this.stats.triangles);
   }
   return true;
  } catch (error) {
   for (const layer of drawing) this.failLayer(layer, error);
   return false;
  } finally {
   // resetState only resets GL state, never the framebuffer. Explicitly clear
   // all instancing divisors on the default VAO: raw has no instanced draws.
   try {r?.resetState();} finally {this.restoreRawState(raw);}
  }
 }
 restoreRawState(raw) {
  const gl = raw.gl;
  raw.vaoExtension?.bindVertexArrayOES(null);
  if (gl.bindVertexArray) gl.bindVertexArray(null);
  for (let i = 0; i < this.maxAttributes; i++) {
   this.angle?.vertexAttribDivisorANGLE(i, 0); gl.disableVertexAttribArray(i);
  }
  gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.viewport(0,0,raw.canvas.width,raw.canvas.height);
  gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LEQUAL); gl.depthMask(true); gl.colorMask(true,true,true,true);
  gl.disable(gl.BLEND); gl.disable(gl.CULL_FACE); gl.disable(gl.SCISSOR_TEST); gl.disable(gl.STENCIL_TEST);
  gl.disable(gl.POLYGON_OFFSET_FILL); gl.disable(gl.SAMPLE_ALPHA_TO_COVERAGE);
  gl.cullFace(gl.BACK); gl.frontFace(gl.CCW); gl.activeTexture(gl.TEXTURE0);
  gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false); gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4);
  gl.disable(gl.DITHER);
 }
 failLayer(layer, error) {
  layer.error = error; layer.ready = false; layer.state = 'failed';
  if (layer.prepared) layer.prepared.root.visible = false;
  this.syncFallbacks();
  if (!layer.reported && !this.disposed) {
   layer.reported = true;
   try {this.onError?.({id:layer.id, error});} catch (callbackError) {console.error('CAMPUS_LANDSCAPE_CALLBACK_ERROR', callbackError);}
  }
 }
 releaseSource(root) {
  const geometries = new Set(), materials = new Set(), textures = new Set();
  root.traverse(object => {if (!object.isMesh) return; geometries.add(object.geometry); for (const material of materialsOf(object)) if (material) {materials.add(material); for (const value of Object.values(material)) if (value?.isTexture) textures.add(value);}});
  this.releasePrepared({root, geometrySet:geometries, materialSet:materials, textureSet:textures, batches:[]});
 }
 releasePrepared(prepared) {
  prepared.root.removeFromParent();
  for (const batch of prepared.batches) if (batch.object.isInstancedMesh) batch.object.dispose();
  for (const geometry of prepared.geometrySet) geometry.dispose();
  for (const material of prepared.materialSet) material.dispose();
  for (const texture of prepared.textureSet) texture.dispose();
 }
 removeLayer(id) {
  const layer = this.layers.get(id); if (!layer) return false;
  this.layers.delete(id); this.syncFallbacks();
  if (layer.prepared) this.releasePrepared(layer.prepared);
  return true;
 }
 dispose() {
  if (this.disposed) return;
  this.enabled = false; this.disposed = true; this.syncFallbacks();
  for (const layer of this.layers.values()) if (layer.prepared) this.releasePrepared(layer.prepared);
  this.layers.clear();
  // Dispose only this renderer's caches. Never forceContextLoss on shared GL.
  this.renderer?.properties.remove(this.shadowTexture);
  this.renderer?.dispose(); this.renderer = null; this.restoreRawState(this.raw);
 }
}
