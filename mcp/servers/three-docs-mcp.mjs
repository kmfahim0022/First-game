import fs from 'node:fs';
import path from 'node:path';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { z } from 'zod';
import { WORKSPACE_ROOT, resolveSafeWorkspacePath } from '../lib/safety.mjs';

const THREE_ROOT = path.join(WORKSPACE_ROOT, 'node_modules', 'three');

function walkFiles(dir, maxFiles = 600, filterExt = ['.js', '.ts', '.glsl', '.md']) {
  const results = [];
  if (!fs.existsSync(dir)) return results;

  function visit(current) {
    if (results.length >= maxFiles) return;
    const entries = fs.readdirSync(current, { withFileTypes: true });
    for (const entry of entries) {
      if (results.length >= maxFiles) break;
      const full = path.join(current, entry.name);
      if (entry.isDirectory()) {
        visit(full);
      } else if (filterExt.some((ext) => entry.name.endsWith(ext))) {
        results.push(full);
      }
    }
  }
  visit(dir);
  return results;
}

const server = new McpServer({
  name: 'parallax-three-docs',
  version: '1.0.0',
});

server.tool(
  'search_three_api',
  'Search the locally installed Three.js source tree (src/ & examples/jsm/) for classes, geometries, shaders, or controls.',
  {
    query: z.string().min(1).describe('Case-insensitive search term, e.g. BufferGeometry, RoomEnvironment, OrbitControls, ShaderChunk'),
    scope: z.enum(['all', 'src', 'examples']).default('all'),
    limit: z.number().int().min(1).max(50).default(20),
  },
  async ({ query, scope, limit }) => {
    const q = query.toLowerCase();
    const dirs = [];
    if (scope === 'all' || scope === 'src') dirs.push(path.join(THREE_ROOT, 'src'));
    if (scope === 'all' || scope === 'examples') dirs.push(path.join(THREE_ROOT, 'examples', 'jsm'));

    const matches = [];
    for (const d of dirs) {
      for (const file of walkFiles(d, 1000, ['.js', '.glsl'])) {
        const rel = path.relative(THREE_ROOT, file);
        if (rel.toLowerCase().includes(q)) {
          matches.push(rel);
          if (matches.length >= limit) break;
        }
      }
      if (matches.length >= limit) break;
    }

    const pkgPath = path.join(THREE_ROOT, 'package.json');
    const threeVersion = fs.existsSync(pkgPath)
      ? JSON.parse(fs.readFileSync(pkgPath, 'utf8')).version
      : 'unknown';

    return {
      content: [
        {
          type: 'text',
          text: JSON.stringify({ threeVersion, query, scope, count: matches.length, matches }, null, 2),
        },
      ],
    };
  }
);

server.tool(
  'read_three_source',
  'Read lines from a verified file inside node_modules/three (e.g. examples/jsm/environments/RoomEnvironment.js).',
  {
    relativePath: z.string().min(1).describe('Path relative to node_modules/three'),
    startLine: z.number().int().min(1).default(1),
    lineCount: z.number().int().min(1).max(200).default(80),
  },
  async ({ relativePath, startLine, lineCount }) => {
    const target = resolveSafeWorkspacePath(relativePath, path.join('node_modules', 'three'));
    if (!fs.existsSync(target)) {
      return {
        isError: true,
        content: [{ type: 'text', text: `Three.js reference file not found: ${relativePath}` }],
      };
    }
    const lines = fs.readFileSync(target, 'utf8').split('\n');
    const slice = lines.slice(startLine - 1, startLine - 1 + lineCount);
    return {
      content: [
        {
          type: 'text',
          text: JSON.stringify(
            {
              file: relativePath,
              startLine,
              totalLines: lines.length,
              snippet: slice.join('\n'),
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
  'list_three_examples',
  'List Three.js JSM example modules by category (controls, environments, geometries, postprocessing, shaders, utils).',
  {
    category: z.string().default('').describe('Optional subfolder inside examples/jsm, e.g. geometries, environments, shaders'),
    limit: z.number().int().min(1).max(100).default(40),
  },
  async ({ category, limit }) => {
    const base = path.join(THREE_ROOT, 'examples', 'jsm');
    const target = category ? resolveSafeWorkspacePath(category, path.join('node_modules', 'three', 'examples', 'jsm')) : base;
    const files = walkFiles(target, limit, ['.js']).map((f) => path.relative(base, f));
    return {
      content: [{ type: 'text', text: JSON.stringify({ category: category || 'all', count: files.length, files }, null, 2) }],
    };
  }
);

server.tool(
  'list_parallax_architecture',
  'List existing PARALLAX procedural modeling, shader, world, and gameplay TypeScript modules for reference without modifying them.',
  {
    folder: z.enum(['src', 'src/modeling', 'src/world', 'src/parallax', 'src/core', 'src/vehicles', 'src/characters']).default('src'),
  },
  async ({ folder }) => {
    const dir = resolveSafeWorkspacePath(folder);
    const files = walkFiles(dir, 300, ['.ts', '.tsx']).map((f) => path.relative(WORKSPACE_ROOT, f));
    return {
      content: [{ type: 'text', text: JSON.stringify({ folder, count: files.length, files }, null, 2) }],
    };
  }
);

const transport = new StdioServerTransport();
await server.connect(transport);
