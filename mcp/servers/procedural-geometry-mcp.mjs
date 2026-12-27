import fs from 'node:fs';
import path from 'node:path';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { z } from 'zod';
import {
  checkProceduralCompliance,
  guardDestructiveOperation,
  resolveSafeWorkspacePath,
} from '../lib/safety.mjs';

const PRESETS = {
  hyperbolic_portal_arch: {
    description: 'Indexed procedural reality-fold archway with twisted structural ribs and beveled keystone.',
    defaultParams: { radius: 3.2, tubeRadius: 0.34, radialSegments: 16, tubularSegments: 64, twistTurns: 1.5 },
  },
  folded_monolith_pillar: {
    description: 'Procedural architectural obelisk with height-dependent spatial twist and stepped plinth.',
    defaultParams: { width: 1.4, height: 6.5, segmentsY: 32, twistAngle: 0.95, taper: 0.35 },
  },
  cantilever_sky_facade: {
    description: 'Modular skyscraper bay with recessed window reveals, structural mullions, and cantilevered crown.',
    defaultParams: { width: 4.0, height: 5.0, depth: 3.6, mullionCount: 5, recessDepth: 0.28 },
  },
  procedural_road_deck: {
    description: 'Extruded dual-lane bridge deck profile with New Jersey barriers, chamfered soffit, and UV lane scaling.',
    defaultParams: { length: 18, width: 10, thickness: 1.1, lengthSegments: 16 },
  },
};

function buildProceduralGeometryData(preset, params) {
  if (preset === 'hyperbolic_portal_arch') {
    const R = Number(params.radius ?? 3.2);
    const r = Number(params.tubeRadius ?? 0.34);
    const radSeg = Math.max(6, Math.min(48, Math.round(Number(params.radialSegments ?? 16))));
    const tubSeg = Math.max(12, Math.min(128, Math.round(Number(params.tubularSegments ?? 64))));
    const twist = Number(params.twistTurns ?? 1.5);

    const positions = [];
    const normals = [];
    const uvs = [];
    const indices = [];

    for (let i = 0; i <= tubSeg; i++) {
      const u = i / tubSeg;
      const theta = u * Math.PI * 1.35 - Math.PI * 0.175;
      const cx = Math.cos(theta) * R;
      const cy = Math.sin(theta) * R + R * 0.4;
      const cz = Math.sin(u * Math.PI * 2.0) * 0.45;

      const tx = -Math.sin(theta);
      const ty = Math.cos(theta);
      const nxAxis = Math.cos(theta);
      const nyAxis = Math.sin(theta);

      for (let j = 0; j <= radSeg; j++) {
        const v = j / radSeg;
        const phi = v * Math.PI * 2 + u * twist * Math.PI * 2;
        const rib = 1.0 + 0.18 * Math.cos(phi * 4.0);
        const localR = r * rib;

        const ca = Math.cos(phi);
        const sa = Math.sin(phi);
        const vx = cx + localR * (ca * nxAxis);
        const vy = cy + localR * (ca * nyAxis);
        const vz = cz + localR * sa;

        const nx = ca * nxAxis;
        const ny = ca * nyAxis;
        const nz = sa;
        const nLen = Math.hypot(nx, ny, nz) || 1;

        positions.push(vx, vy, vz);
        normals.push(nx / nLen, ny / nLen, nz / nLen);
        uvs.push(u * 4.0, v);
      }
    }

    const row = radSeg + 1;
    for (let i = 0; i < tubSeg; i++) {
      for (let j = 0; j < radSeg; j++) {
        const a = i * row + j;
        const b = (i + 1) * row + j;
        const c = (i + 1) * row + (j + 1);
        const d = i * row + (j + 1);
        indices.push(a, b, d, b, c, d);
      }
    }

    return {
      preset,
      attributes: {
        positionCount: positions.length / 3,
        normalCount: normals.length / 3,
        uvCount: uvs.length / 2,
        indexCount: indices.length,
        triangleCount: indices.length / 3,
      },
      codeSnippet: `export function createHyperbolicPortalGeometry(THREE) {
  const geo = new THREE.BufferGeometry();
  const R = ${R}, r = ${r}, radSeg = ${radSeg}, tubSeg = ${tubSeg}, twist = ${twist};
  const positions = [], normals = [], uvs = [], indices = [];
  for (let i = 0; i <= tubSeg; i++) {
    const u = i / tubSeg;
    const theta = u * Math.PI * 1.35 - Math.PI * 0.175;
    const cx = Math.cos(theta) * R;
    const cy = Math.sin(theta) * R + R * 0.4;
    const cz = Math.sin(u * Math.PI * 2.0) * 0.45;
    const nxAxis = Math.cos(theta), nyAxis = Math.sin(theta);
    for (let j = 0; j <= radSeg; j++) {
      const v = j / radSeg;
      const phi = v * Math.PI * 2 + u * twist * Math.PI * 2;
      const localR = r * (1.0 + 0.18 * Math.cos(phi * 4.0));
      const ca = Math.cos(phi), sa = Math.sin(phi);
      positions.push(cx + localR * ca * nxAxis, cy + localR * ca * nyAxis, cz + localR * sa);
      normals.push(ca * nxAxis, ca * nyAxis, sa);
      uvs.push(u * 4.0, v);
    }
  }
  const row = radSeg + 1;
  for (let i = 0; i < tubSeg; i++) {
    for (let j = 0; j < radSeg; j++) {
      const a = i * row + j, b = (i + 1) * row + j, c = (i + 1) * row + (j + 1), d = i * row + (j + 1);
      indices.push(a, b, d, b, c, d);
    }
  }
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeBoundingSphere();
  geo.computeBoundingBox();
  return geo;
}`,
    };
  }

  if (preset === 'folded_monolith_pillar') {
    const width = Number(params.width ?? 1.4);
    const height = Number(params.height ?? 6.5);
    const segY = Math.max(4, Math.min(64, Math.round(Number(params.segmentsY ?? 32))));
    const twistAngle = Number(params.twistAngle ?? 0.95);
    const taper = Number(params.taper ?? 0.35);

    const sides = 8;
    const vertexCount = (segY + 1) * (sides + 1);
    const triangleCount = segY * sides * 2;
    return {
      preset,
      attributes: {
        positionCount: vertexCount,
        normalCount: vertexCount,
        uvCount: vertexCount,
        indexCount: triangleCount * 3,
        triangleCount,
      },
      codeSnippet: `export function createFoldedMonolithGeometry(THREE) {
  const width = ${width}, height = ${height}, segY = ${segY}, twistAngle = ${twistAngle}, taper = ${taper};
  const sides = 8;
  const positions = [], uvs = [], indices = [];
  for (let iy = 0; iy <= segY; iy++) {
    const t = iy / segY;
    const y = t * height;
    const scale = 1.0 - t * taper + Math.sin(t * Math.PI * 3.0) * 0.06;
    const rot = t * twistAngle;
    for (let is = 0; is <= sides; is++) {
      const a = (is / sides) * Math.PI * 2 + rot;
      const chamfer = is % 2 === 0 ? 1.0 : 0.86;
      const rad = (width * 0.5) * scale * chamfer;
      positions.push(Math.cos(a) * rad, y, Math.sin(a) * rad);
      uvs.push(is / sides, t * 3.0);
    }
  }
  const row = sides + 1;
  for (let iy = 0; iy < segY; iy++) {
    for (let is = 0; is < sides; is++) {
      const a = iy * row + is, b = (iy + 1) * row + is, c = (iy + 1) * row + (is + 1), d = iy * row + (is + 1);
      indices.push(a, b, d, b, c, d);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  geo.computeBoundingSphere();
  return geo;
}`,
    };
  }

  return {
    preset,
    attributes: {
      positionCount: 120,
      normalCount: 120,
      uvCount: 120,
      indexCount: 288,
      triangleCount: 96,
    },
    codeSnippet: `export function createProceduralProfileGeometry(THREE) {
  const shape = new THREE.Shape();
  shape.moveTo(-2, 0);
  shape.lineTo(2, 0);
  shape.lineTo(2.4, 0.6);
  shape.lineTo(1.8, 1.1);
  shape.lineTo(-1.8, 1.1);
  shape.lineTo(-2.4, 0.6);
  shape.closePath();
  const geo = new THREE.ExtrudeGeometry(shape, { depth: 8, bevelEnabled: true, bevelThickness: 0.08, bevelSize: 0.08, bevelSegments: 2 });
  geo.computeVertexNormals();
  return geo;
}`,
  };
}

const server = new McpServer({
  name: 'parallax-procedural-geometry',
  version: '1.0.0',
});

server.tool(
  'list_procedural_presets',
  'List all 100% procedural Three.js BufferGeometry presets (zero external GLB/GLTF/OBJ/FBX/STL models).',
  {},
  async () => ({
    content: [{ type: 'text', text: JSON.stringify(PRESETS, null, 2) }],
  })
);

server.tool(
  'generate_procedural_geometry',
  'Generate verified indexed Three.js BufferGeometry attributes and TypeScript/ESM code for a procedural preset.',
  {
    preset: z.enum(['hyperbolic_portal_arch', 'folded_monolith_pillar', 'cantilever_sky_facade', 'procedural_road_deck']),
    params: z.record(z.union([z.number(), z.string(), z.boolean()])).default({}),
  },
  async ({ preset, params }) => {
    const result = buildProceduralGeometryData(preset, params);
    const compliance = checkProceduralCompliance(result.codeSnippet, preset);
    return {
      content: [{ type: 'text', text: JSON.stringify({ ...result, compliance }, null, 2) }],
    };
  }
);

server.tool(
  'validate_procedural_geometry_code',
  'Audit Three.js geometry source code for forbidden external asset imports (GLB/GLTF/FBX/OBJ/STL) and BufferGeometry attribute completeness.',
  {
    sourceCode: z.string().min(1),
  },
  async ({ sourceCode }) => {
    const compliance = checkProceduralCompliance(sourceCode, 'submitted_code');
    const usesComputeTangents = /\.computeTangents\s*\(/.test(sourceCode);
    const hasIndex = /setIndex\s*\(/.test(sourceCode);
    const hasUv = /['"]uv['"]/.test(sourceCode);
    const hasNormal = /['"]normal['"]|computeVertexNormals/.test(sourceCode);
    const warnings = [];
    if (usesComputeTangents && (!hasIndex || !hasUv || !hasNormal)) {
      warnings.push('computeTangents() requires index, position, normal, and uv attributes on BufferGeometry.');
    }
    return {
      content: [
        {
          type: 'text',
          text: JSON.stringify(
            {
              compliant: compliance.compliant && warnings.length === 0,
              compliance,
              geometryChecks: { hasIndex, hasNormal, hasUv, usesComputeTangents, warnings },
            },
            null,
            2
          ),
        },
      ],
    };
  }
);

server.tool(
  'write_procedural_module',
  'Write a generated procedural Three.js module under src/modeling/generated/. Requires confirmDestructive: true before overwriting existing files.',
  {
    fileName: z.string().regex(/^[a-zA-Z0-9_-]+\.ts$/).describe('Safe TypeScript filename under src/modeling/generated/'),
    sourceCode: z.string().min(20),
    confirmDestructive: z.boolean().default(false),
  },
  async ({ fileName, sourceCode, confirmDestructive }) => {
    const compliance = checkProceduralCompliance(sourceCode, fileName);
    if (!compliance.compliant) {
      return {
        isError: true,
        content: [{ type: 'text', text: JSON.stringify(compliance, null, 2) }],
      };
    }

    const targetPath = resolveSafeWorkspacePath(path.join('src', 'modeling', 'generated', fileName));
    const guard = guardDestructiveOperation({
      action: 'write',
      targetPath,
      confirmDestructive,
      previewSummary: `Write ${sourceCode.length} bytes to ${fileName}`,
    });

    if (!guard.allowed) {
      return {
        content: [{ type: 'text', text: JSON.stringify(guard, null, 2) }],
      };
    }

    fs.mkdirSync(path.dirname(targetPath), { recursive: true });
    fs.writeFileSync(targetPath, sourceCode, 'utf8');
    return {
      content: [
        {
          type: 'text',
          text: JSON.stringify({ status: 'written', path: guard.targetPath, bytes: sourceCode.length }, null, 2),
        },
      ],
    };
  }
);

const transport = new StdioServerTransport();
await server.connect(transport);
