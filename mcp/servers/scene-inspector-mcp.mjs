import fs from 'node:fs';
import path from 'node:path';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { z } from 'zod';
import {
  WORKSPACE_ROOT,
  checkProceduralCompliance,
  guardDestructiveOperation,
  resolveSafeWorkspacePath,
} from '../lib/safety.mjs';

function scanSourceFiles(dir) {
  const out = [];
  if (!fs.existsSync(dir)) return out;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      out.push(...scanSourceFiles(full));
    } else if (entry.name.endsWith('.ts') || entry.name.endsWith('.tsx')) {
      out.push(full);
    }
  }
  return out;
}

const DEFAULT_TEST_SCENE_SPEC = {
  sceneId: 'parallax-mcp-test-scene',
  renderer: {
    antialias: true,
    toneMapping: 'ACESFilmicToneMapping',
    shadows: 'PCFSoftShadowMap',
    environment: 'RoomEnvironment (procedural PMREM)',
  },
  meshes: [
    { name: 'HyperbolicPortalArch', generator: 'hyperbolic_portal_arch', proceduralOnly: true },
    { name: 'FoldedMonolithLeft', generator: 'folded_monolith_pillar', proceduralOnly: true },
    { name: 'FoldedMonolithRight', generator: 'folded_monolith_pillar', proceduralOnly: true },
    { name: 'TriplanarTestFloor', generator: 'procedural_grid_plane', proceduralOnly: true },
  ],
  shaders: ['reality_fold_grid', 'wet_asphalt_ripple'],
};

const server = new McpServer({
  name: 'parallax-scene-inspector',
  version: '1.0.0',
});

server.tool(
  'audit_parallax_compliance',
  'Scan PARALLAX src/ files to verify 100% procedural Three.js compliance (zero GLB/GLTF/FBX/OBJ/STL imports) and intact core game modules.',
  {},
  async () => {
    const srcFiles = scanSourceFiles(path.join(WORKSPACE_ROOT, 'src'));
    const violations = [];
    for (const file of srcFiles) {
      const content = fs.readFileSync(file, 'utf8');
      const rel = path.relative(WORKSPACE_ROOT, file);
      const res = checkProceduralCompliance(content, rel);
      if (!res.compliant) {
        violations.push({ file: rel, issues: res.violations });
      }
    }

    const coreModules = [
      'src/core/Game.ts',
      'src/world/CityBlueprint.ts',
      'src/world/CityChunkStreamer.ts',
      'src/world/MetropolitanRoadBuilder.ts',
      'src/modeling/MetroArchitecture.ts',
      'src/world/LivingCitySystem.ts',
    ].map((rel) => ({
      file: rel,
      preserved: fs.existsSync(path.join(WORKSPACE_ROOT, rel)),
    }));

    return {
      content: [
        {
          type: 'text',
          text: JSON.stringify(
            {
              scannedFiles: srcFiles.length,
              proceduralCompliant: violations.length === 0,
              violations,
              coreModulesPreserved: coreModules.every((m) => m.preserved),
              coreModules,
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
  'inspect_test_scene_spec',
  'Inspect the active procedural MCP Test Scene specification, preset overrides (if saved), and rendering budget.',
  {},
  async () => {
    const customPath = path.join(WORKSPACE_ROOT, 'mcp', 'test-scene-preset.json');
    const activeSpec = fs.existsSync(customPath)
      ? JSON.parse(fs.readFileSync(customPath, 'utf8'))
      : DEFAULT_TEST_SCENE_SPEC;

    return {
      content: [
        {
          type: 'text',
          text: JSON.stringify(
            {
              source: fs.existsSync(customPath) ? 'mcp/test-scene-preset.json' : 'default',
              spec: activeSpec,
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
  'save_test_scene_preset',
  'Save or reset mcp/test-scene-preset.json. Requires confirmDestructive: true when overwriting or resetting an existing preset.',
  {
    action: z.enum(['save', 'reset']).default('save'),
    foldStrength: z.number().min(0).max(2.5).default(0.45),
    wireframe: z.boolean().default(false),
    confirmDestructive: z.boolean().default(false),
  },
  async ({ action, foldStrength, wireframe, confirmDestructive }) => {
    const targetPath = resolveSafeWorkspacePath(path.join('mcp', 'test-scene-preset.json'));
    if (action === 'reset') {
      const guard = guardDestructiveOperation({
        action: 'delete',
        targetPath,
        confirmDestructive,
        previewSummary: 'Delete mcp/test-scene-preset.json to restore defaults',
      });
      if (!guard.allowed) {
        return { content: [{ type: 'text', text: JSON.stringify(guard, null, 2) }] };
      }
      if (fs.existsSync(targetPath)) fs.unlinkSync(targetPath);
      return { content: [{ type: 'text', text: JSON.stringify({ status: 'reset', path: guard.targetPath }, null, 2) }] };
    }

    const payload = {
      ...DEFAULT_TEST_SCENE_SPEC,
      foldStrength,
      wireframe,
      updatedAt: new Date().toISOString(),
    };
    const guard = guardDestructiveOperation({
      action: 'write',
      targetPath,
      confirmDestructive,
      previewSummary: `Overwrite mcp/test-scene-preset.json (foldStrength=${foldStrength}, wireframe=${wireframe})`,
    });
    if (!guard.allowed) {
      return { content: [{ type: 'text', text: JSON.stringify(guard, null, 2) }] };
    }
    fs.writeFileSync(targetPath, JSON.stringify(payload, null, 2), 'utf8');
    return { content: [{ type: 'text', text: JSON.stringify({ status: 'saved', path: guard.targetPath, payload }, null, 2) }] };
  }
);

const transport = new StdioServerTransport();
await server.connect(transport);
