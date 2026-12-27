import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { z } from 'zod';
import { WORKSPACE_ROOT, resolveSafeWorkspacePath } from '../lib/safety.mjs';

const require = createRequire(import.meta.url);
const glslx = require('glslx');

const THREE_SHADERS_DIR = path.join(WORKSPACE_ROOT, 'node_modules', 'three', 'src', 'renderers', 'shaders');

function prepareForGlslx(source, stage, threeMaterialPrelude) {
  let clean = source
    .replace(/#include\s+<[^>]+>/g, '// [three include omitted for standalone check]')
    .replace(/^\s*#version\s+300\s+es\s*/gm, '')
    .replace(/^\s*precision\s+(lowp|mediump|highp)\s+float\s*;\s*/gm, '')
    .replace(/^\s*precision\s+(lowp|mediump|highp)\s+int\s*;\s*/gm, '')
    .replace(/\bin\s+(vec[234]|float|mat[234]|int)\b/g, stage === 'vertex' ? 'attribute $1' : 'varying $1')
    .replace(/\bout\s+vec4\s+([a-zA-Z_][a-zA-Z0-9_]*)\s*;/g, '// out $1');

  const prelude = threeMaterialPrelude
    ? stage === 'vertex'
      ? `
uniform mat4 modelMatrix;
uniform mat4 modelViewMatrix;
uniform mat4 projectionMatrix;
uniform mat4 viewMatrix;
uniform mat3 normalMatrix;
uniform vec3 cameraPosition;
attribute vec3 position;
attribute vec3 normal;
attribute vec2 uv;
`
      : `
uniform mat4 viewMatrix;
uniform vec3 cameraPosition;
vec4 _parallaxFragColor;
`
    : '';

  if (threeMaterialPrelude && stage === 'fragment') {
    clean = clean.replace(/\bgl_FragColor\b/g, '_parallaxFragColor');
  }

  // Mark main() as export so glslx preserves and type-checks it completely
  clean = clean.replace(/\bvoid\s+main\s*\(/, 'export void main(');
  return `${prelude}\n${clean}`;
}

const SHADER_TEMPLATES = {
  reality_fold_grid: {
    description: 'Procedural Reality-Fold grid shader with pulse wave distortion and Fresnel edge highlight.',
    vertexShader: `
uniform float uTime;
uniform float uFoldStrength;
varying vec2 vUv;
varying vec3 vWorldPos;
varying vec3 vNormalView;

void main() {
  vUv = uv;
  vec3 displaced = position;
  float wave = sin(position.y * 2.2 - uTime * 2.4) * uFoldStrength;
  displaced.x += wave * 0.25;
  displaced.z += cos(position.x * 2.0 + uTime * 1.8) * uFoldStrength * 0.18;
  vec4 worldPosition = modelMatrix * vec4(displaced, 1.0);
  vWorldPos = worldPosition.xyz;
  vNormalView = normalize(normalMatrix * normal);
  gl_Position = projectionMatrix * viewMatrix * worldPosition;
}`,
    fragmentShader: `
uniform float uTime;
uniform vec3 uPrimaryColor;
uniform vec3 uAccentColor;
varying vec2 vUv;
varying vec3 vWorldPos;
varying vec3 vNormalView;

void main() {
  vec2 grid = abs(fract(vUv * 12.0 - 0.5) - 0.5) / 0.06;
  float line = 1.0 - min(min(grid.x, grid.y), 1.0);
  float pulse = 0.5 + 0.5 * sin(vWorldPos.y * 1.8 - uTime * 3.0);
  float fresnel = pow(1.0 - abs(vNormalView.z), 2.0);
  vec3 col = mix(uPrimaryColor, uAccentColor, clamp(line * 0.75 + fresnel * 0.65 + pulse * 0.2, 0.0, 1.0));
  gl_FragColor = vec4(col, 0.94);
}`,
  },
  wet_asphalt_ripple: {
    description: 'Procedural wet-road specular and rain-ring ripple shader without external texture bitmaps.',
    vertexShader: `
varying vec2 vUv;
varying vec3 vWorldPos;
void main() {
  vUv = uv;
  vec4 wp = modelMatrix * vec4(position, 1.0);
  vWorldPos = wp.xyz;
  gl_Position = projectionMatrix * viewMatrix * wp;
}`,
    fragmentShader: `
uniform float uTime;
uniform vec3 uBaseColor;
varying vec2 vUv;
varying vec3 vWorldPos;

void main() {
  vec2 cell = fract(vWorldPos.xz * 0.85) - 0.5;
  float d = length(cell);
  float ring = sin((d - fract(uTime * 0.9)) * 28.0) * exp(-d * 6.0);
  float sheen = clamp(0.18 + ring * 0.14, 0.0, 1.0);
  vec3 col = uBaseColor + vec3(0.12, 0.22, 0.28) * sheen;
  gl_FragColor = vec4(col, 1.0);
}`,
  },
};

const server = new McpServer({
  name: 'parallax-glsl-shader',
  version: '1.0.0',
});

server.tool(
  'validate_glsl_shader',
  'Compile and type-check a GLSL vertex or fragment shader using the glslx compiler.',
  {
    source: z.string().min(1).describe('GLSL shader source code'),
    stage: z.enum(['vertex', 'fragment']),
    threeShaderMaterial: z.boolean().default(true).describe('Inject standard Three.js ShaderMaterial built-in attributes/uniforms before type checking'),
  },
  async ({ source, stage, threeShaderMaterial }) => {
    const wrapped = prepareForGlslx(source, stage, threeShaderMaterial);
    const compiled = glslx.compile(wrapped, {
      prettyPrint: true,
      disableRewriting: false,
      renaming: 'none',
    });

    const valid = !compiled.log || !/\berror:\s/i.test(compiled.log);
    return {
      content: [
        {
          type: 'text',
          text: JSON.stringify(
            {
              valid,
              stage,
              compiler: 'glslx',
              diagnostics: compiled.log ? compiled.log.trim() : 'No errors or warnings.',
              hasMain: /\bvoid\s+main\s*\(/.test(source),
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
  'inspect_three_shader_chunk',
  'Inspect real Three.js ShaderChunk or ShaderLib GLSL files directly from installed node_modules/three.',
  {
    chunkName: z.string().min(1).describe('Chunk filename without or with .glsl.js, e.g. fog_fragment, normal_vertex'),
  },
  async ({ chunkName }) => {
    const normalized = chunkName.endsWith('.glsl.js') ? chunkName : `${chunkName}.glsl.js`;
    const file = resolveSafeWorkspacePath(path.join('ShaderChunk', normalized), path.relative(WORKSPACE_ROOT, THREE_SHADERS_DIR));
    if (!fs.existsSync(file)) {
      const available = fs
        .readdirSync(path.join(THREE_SHADERS_DIR, 'ShaderChunk'))
        .filter((f) => f.toLowerCase().includes(chunkName.toLowerCase()))
        .slice(0, 20);
      return {
        isError: true,
        content: [{ type: 'text', text: JSON.stringify({ error: `Chunk not found: ${normalized}`, suggestions: available }, null, 2) }],
      };
    }
    const content = fs.readFileSync(file, 'utf8');
    return {
      content: [{ type: 'text', text: content }],
    };
  }
);

server.tool(
  'generate_procedural_shader',
  'Generate a glslx-verified procedural Three.js ShaderMaterial template (vertex + fragment).',
  {
    template: z.enum(['reality_fold_grid', 'wet_asphalt_ripple']),
  },
  async ({ template }) => {
    const tpl = SHADER_TEMPLATES[template];
    const vCheck = glslx.compile(prepareForGlslx(tpl.vertexShader, 'vertex', true), { renaming: 'none' });
    const fCheck = glslx.compile(prepareForGlslx(tpl.fragmentShader, 'fragment', true), { renaming: 'none' });

    return {
      content: [
        {
          type: 'text',
          text: JSON.stringify(
            {
              template,
              description: tpl.description,
              verifiedByGlslx: !vCheck.log && !fCheck.log,
              vertexShader: tpl.vertexShader.trim(),
              fragmentShader: tpl.fragmentShader.trim(),
            },
            null,
            2
          ),
        },
      ],
    };
  }
);

const transport = new StdioServerTransport();
await server.connect(transport);
