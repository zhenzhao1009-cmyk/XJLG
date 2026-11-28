// Road paint is drawn with the scene at the elevation of the supporting asphalt.
// The northeast access is installed by the optional perimeter transaction.
export const PERIMETER_MARKINGS_LAYER = 'road-markings-perimeter';
export async function loadRoadMarkingsOnce(renderer, url, { onReady, onError } = {}) {
  if (!renderer || typeof renderer.addMesh !== 'function') return null;
  let asset;
  try {
    const response = await fetch(url);
    if (!response.ok) throw new Error(`标线资产加载失败（HTTP ${response.status}）`);
    asset = await response.json();
    if (asset?.version !== 2 || !Array.isArray(asset.meshes) || !asset.meshes.length) throw new Error('标线资产版本不匹配');
  } catch (error) {
    onError?.(error);
    console.warn('Optional road markings unavailable; plain road surfaces retained', error);
    return null;
  }
  const json = {
    materials: asset.meshes.map((mesh) => ({
      name: mesh.name,
      pbrMetallicRoughness: { baseColorFactor: mesh.color },
    })),
  };
  const before = renderer.meshes.length;
  const added = [];
  let vertices = 0;
  try {
    for (const [index, mesh] of asset.meshes.entries()) {
      const count = mesh.positions.length / 3;
      if (!(count > 0 && count <= 65535 && Number.isInteger(count)) || !mesh.positions.every(Number.isFinite) ||
          !mesh.indices.length || mesh.indices.length % 3 || !mesh.indices.every(i => Number.isInteger(i) && i >= 0 && i < count) ||
          !['core', 'perimeter'].includes(mesh.surface)) throw new Error('标线网格数据无效');
      const positions = new Float32Array(mesh.positions);
      const indices = new Uint16Array(mesh.indices);
      const normals = new Float32Array(positions.length);
      for (let k = 1; k < normals.length; k += 3) normals[k] = 1;
      const layer = mesh.surface === 'perimeter' ? PERIMETER_MARKINGS_LAYER : 'road-markings';
      renderer.addMesh(positions, normals, indices, { material: index }, null,
        'road-marking', json, layer, `${layer}-${mesh.name}`);
      vertices += count;
    }
    added.push(...renderer.meshes.slice(before));
  } catch (error) {
    for (const mesh of renderer.meshes.splice(before)) {
      for (const buffer of [mesh.positions, mesh.normals, mesh.index]) {
        if (buffer) renderer.gl?.deleteBuffer?.(buffer);
      }
    }
    onError?.(error);
    console.warn('Optional road markings unavailable; plain road surfaces retained', error);
    return null;
  }
  if (Number.isFinite(renderer.triangles)) {
    renderer.triangles += added.reduce((sum, mesh) => sum + mesh.count / 3, 0);
  }
  const stats = { meshes: added.length, vertices };
  onReady?.(stats);
  return { meshes: added, asset, stats };
}
