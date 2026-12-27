import * as THREE from 'three';
import * as BufferGeometryUtils from 'three/examples/jsm/utils/BufferGeometryUtils.js';

export interface CustomGeometryData {
  positions: number[];
  normals?: number[];
  uvs: number[];
  indices: number[];
  computeTangents?: boolean;
}

function safeComputeTangents(geom: THREE.BufferGeometry): void {
  if (
    geom.index &&
    geom.attributes.position &&
    geom.attributes.normal &&
    geom.attributes.uv
  ) {
    geom.computeTangents();
  }
}

/**
 * Builds an indexed BufferGeometry from raw vertex arrays, computing normals & tangents.
 */
export function createCustomBufferGeometry(data: CustomGeometryData): THREE.BufferGeometry {
  const geom = new THREE.BufferGeometry();
  geom.setAttribute('position', new THREE.Float32BufferAttribute(data.positions, 3));
  geom.setAttribute('uv', new THREE.Float32BufferAttribute(data.uvs, 2));
  geom.setIndex(data.indices);

  if (data.normals && data.normals.length === data.positions.length) {
    geom.setAttribute('normal', new THREE.Float32BufferAttribute(data.normals, 3));
  } else {
    geom.computeVertexNormals();
  }

  if (data.computeTangents) {
    safeComputeTangents(geom);
  }
  geom.computeBoundingBox();
  geom.computeBoundingSphere();
  return geom;
}

/**
 * Creates a rounded, beveled structural block via ExtrudeGeometry centered at origin.
 */
export function createBeveledBox(
  width: number,
  height: number,
  depth: number,
  bevel = 0.04,
  bevelSegments = 2
): THREE.BufferGeometry {
  const hw = Math.max(0.01, width * 0.5 - bevel);
  const hh = Math.max(0.01, height * 0.5 - bevel);

  const shape = new THREE.Shape();
  shape.moveTo(-hw, -hh);
  shape.lineTo(hw, -hh);
  shape.lineTo(hw, hh);
  shape.lineTo(-hw, hh);
  shape.closePath();

  const extrudeDepth = Math.max(0.01, depth - bevel * 2);
  const geom = new THREE.ExtrudeGeometry(shape, {
    depth: extrudeDepth,
    bevelEnabled: bevel > 0,
    bevelThickness: bevel,
    bevelSize: bevel,
    bevelSegments,
    steps: 1,
  });

  geom.center();
  geom.computeVertexNormals();
  return geom;
}

/**
 * Creates a smooth organic LatheGeometry from [radius, y] profile pairs.
 */
export function createLatheProfile(
  profile: Array<[number, number]>,
  segments = 24,
  computeTangents = false
): THREE.BufferGeometry {
  const pts = profile.map(([r, y]) => new THREE.Vector2(Math.max(0, r), y));
  const geom = new THREE.LatheGeometry(pts, segments);
  geom.computeVertexNormals();
  if (computeTangents) {
    safeComputeTangents(geom);
  }
  return geom;
}

/**
 * Deforms a subdivided mesh along a deterministic mathematical callback for sculpted surfaces.
 */
export function deformGeometry(
  geometry: THREE.BufferGeometry,
  deformer: (x: number, y: number, z: number, nx: number, ny: number, nz: number) => [number, number, number]
): THREE.BufferGeometry {
  const pos = geometry.attributes.position;
  const norm = geometry.attributes.normal;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const nx = norm ? norm.getX(i) : 0;
    const ny = norm ? norm.getY(i) : 1;
    const nz = norm ? norm.getZ(i) : 0;
    const [dx, dy, dz] = deformer(x, y, z, nx, ny, nz);
    pos.setXYZ(i, dx, dy, dz);
  }
  pos.needsUpdate = true;
  geometry.computeVertexNormals();
  geometry.computeBoundingBox();
  geometry.computeBoundingSphere();
  return geometry;
}

/**
 * Creates a lofted tube or curved structural arch along 3D control points.
 */
export function createTubeFromPoints(
  points: THREE.Vector3[],
  radius = 0.05,
  tubularSegments = 20,
  radialSegments = 8,
  closed = false
): THREE.BufferGeometry {
  const curve = new THREE.CatmullRomCurve3(points, closed);
  const geom = new THREE.TubeGeometry(curve, tubularSegments, radius, radialSegments, closed);
  geom.computeVertexNormals();
  return geom;
}

/**
 * Safely merges multiple BufferGeometries, normalizing attributes to position/normal/uv.
 */
export function mergeStaticGeometries(geometries: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const normalized: THREE.BufferGeometry[] = [];
  for (const g of geometries) {
    const clone = g.index ? g.toNonIndexed() : g.clone();
    // Strip mismatched optional attributes like tangent/color before merging
    for (const key of Object.keys(clone.attributes)) {
      if (key !== 'position' && key !== 'normal' && key !== 'uv') {
        clone.deleteAttribute(key);
      }
    }
    if (!clone.attributes.normal) {
      clone.computeVertexNormals();
    }
    if (!clone.attributes.uv) {
      const count = clone.attributes.position.count;
      clone.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(count * 2), 2));
    }
    normalized.push(clone);
  }
  const merged = BufferGeometryUtils.mergeGeometries(normalized, false);
  for (const n of normalized) {
    n.dispose();
  }
  if (!merged) {
    return new THREE.BoxGeometry(0.1, 0.1, 0.1);
  }
  merged.computeBoundingBox();
  merged.computeBoundingSphere();
  return merged;
}
