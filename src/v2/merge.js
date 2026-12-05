// Draw-call reduction: fold many small rigid meshes into a few. Plain coloured parts share one vertex-coloured material, so a whole
// vehicle or market stall becomes a single draw. Only use it on parts that never move relative to `parent`.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const shared = new Map(); // vertex-coloured materials, one per (roughness, metalness, side)
const paintable = (m) => m.isMeshStandardMaterial && !m.map && !m.transparent && !m.vertexColors && m.emissive.getHex() === 0 && m.emissiveIntensity === 1;

/** meshes: rigid Mesh objects; parent: where the result is added (their transforms are baked relative to it); cell: optional spatial bucket size in metres. */
export function compactMeshes(meshes, parent, cell = 0) {
  parent.updateWorldMatrix(true, false); const inv = parent.matrixWorld.clone().invert(), buckets = new Map(), rel = new THREE.Matrix4(), p = new THREE.Vector3();
  for (const o of meshes) {
    if (!o.isMesh || o.isInstancedMesh || Array.isArray(o.material)) continue;
    o.updateWorldMatrix(true, false); rel.multiplyMatrices(inv, o.matrixWorld);
    const g = o.geometry.index ? o.geometry.toNonIndexed() : o.geometry.clone(); for (const k of Object.keys(g.attributes)) if (k !== 'position' && k !== 'normal') g.deleteAttribute(k);
    if (!g.attributes.normal) g.computeVertexNormals(); g.applyMatrix4(rel);
    const m = o.material, paint = paintable(m); let mat = m, key = m.uuid;
    if (paint) {
      const mk = `${m.roughness}|${m.metalness}|${m.side}`; if (!shared.has(mk)) shared.set(mk, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: m.roughness, metalness: m.metalness, side: m.side }));
      mat = shared.get(mk); key = mk; const n = g.attributes.position.count, col = new Float32Array(n * 3); for (let i = 0; i < n; i++) col.set([m.color.r, m.color.g, m.color.b], i * 3); g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    }
    if (cell) { p.setFromMatrixPosition(rel); key += `|${Math.floor(p.x / cell)},${Math.floor(p.z / cell)}`; }
    let b = buckets.get(key); if (!b) buckets.set(key, (b = { mat, parts: [], src: [], cast: false })); b.parts.push(g); b.src.push(o); b.cast ||= o.castShadow;
  }
  const out = [];
  for (const b of buckets.values()) {
    const geo = mergeGeometries(b.parts); if (!geo) continue; // leave the originals if the parts can't be merged
    const mesh = new THREE.Mesh(geo, b.mat); mesh.castShadow = b.cast; mesh.receiveShadow = true; geo.computeBoundingSphere(); parent.add(mesh); out.push(mesh); for (const s of b.src) s.removeFromParent();
  }
  return out;
}
