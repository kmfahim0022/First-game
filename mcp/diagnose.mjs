import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const WORKSPACE_ROOT = path.resolve(__dirname, '..');
const SETTINGS_PATH = path.join(WORKSPACE_ROOT, '.gemini', 'settings.json');
const OUTPUT_PATH = path.join(WORKSPACE_ROOT, 'public', 'mcp-diagnostics.json');

function expandEnv(value) {
  if (typeof value !== 'string') return value;
  return value.replace(/\$\{([A-Z0-9_]+)\}/gi, (_, key) => process.env[key] ?? '');
}

async function probeStdioServer(name, cfg, smokeCall = null) {
  const startedAt = Date.now();
  const timeoutMs = Number(cfg.timeout || 25000);

  return new Promise((resolve) => {
    const env = { ...process.env };
    if (cfg.env) {
      for (const [k, v] of Object.entries(cfg.env)) {
        env[k] = expandEnv(v);
      }
    }

    const child = spawn(cfg.command, cfg.args || [], {
      cwd: cfg.cwd ? path.resolve(WORKSPACE_ROOT, cfg.cwd) : WORKSPACE_ROOT,
      env,
      stdio: ['pipe', 'pipe', 'pipe'],
    });

    let stdoutBuf = '';
    let stderrBuf = '';
    let settled = false;
    let listSent = false;
    let smokeSent = false;
    let serverInfo = null;
    let tools = [];
    let smokeResult = null;

    const finish = (payload) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      try {
        child.kill('SIGTERM');
        setTimeout(() => {
          try {
            child.kill('SIGKILL');
          } catch {}
        }, 300).unref();
      } catch {}
      resolve({
        name,
        transport: 'stdio',
        command: `${cfg.command} ${(cfg.args || []).join(' ')}`.trim(),
        description: cfg.description || '',
        latencyMs: Date.now() - startedAt,
        ...payload,
      });
    };

    const timer = setTimeout(() => {
      finish({
        status: 'timeout',
        error: `Timed out after ${timeoutMs}ms. ${stderrBuf.slice(0, 300)}`.trim(),
        tools,
      });
    }, timeoutMs);

    child.on('error', (err) => {
      finish({ status: 'error', error: err.message, tools: [] });
    });

    child.stderr.on('data', (chunk) => {
      stderrBuf += chunk.toString();
    });

    child.stdout.on('data', (chunk) => {
      stdoutBuf += chunk.toString();
      const lines = stdoutBuf.split('\n');
      stdoutBuf = lines.pop() ?? '';

      for (const line of lines) {
        const trimmed = line.trim();
        if (!trimmed) continue;
        let msg;
        try {
          msg = JSON.parse(trimmed);
        } catch {
          continue;
        }

        if (msg.id === 1 && !listSent) {
          listSent = true;
          serverInfo = msg.result?.serverInfo || null;
          child.stdin.write(
            JSON.stringify({ jsonrpc: '2.0', method: 'notifications/initialized' }) +
              '\n' +
              JSON.stringify({ jsonrpc: '2.0', id: 2, method: 'tools/list', params: {} }) +
              '\n'
          );
        } else if (msg.id === 2) {
          tools = (msg.result?.tools || []).map((t) => ({
            name: t.name,
            description: t.description || '',
          }));
          if (smokeCall && !smokeSent) {
            smokeSent = true;
            child.stdin.write(
              JSON.stringify({
                jsonrpc: '2.0',
                id: 3,
                method: 'tools/call',
                params: smokeCall,
              }) + '\n'
            );
          } else {
            finish({ status: 'connected', serverInfo, toolCount: tools.length, tools });
          }
        } else if (msg.id === 3) {
          smokeResult = msg.result?.content?.[0]?.text ?? JSON.stringify(msg.error || {});
          finish({
            status: 'connected',
            serverInfo,
            toolCount: tools.length,
            tools,
            smokeTest: { tool: smokeCall.name, ok: !msg.error, outputPreview: smokeResult.slice(0, 320) },
          });
        }
      }
    });

    child.stdin.write(
      JSON.stringify({
        jsonrpc: '2.0',
        id: 1,
        method: 'initialize',
        params: {
          protocolVersion: '2024-11-05',
          capabilities: {},
          clientInfo: { name: 'parallax-mcp-diagnostics', version: '1.0.0' },
        },
      }) + '\n'
    );
  });
}

function parseJsonOrSse(rawText) {
  const trimmed = rawText.trim();
  if (trimmed.startsWith('{')) {
    return JSON.parse(trimmed);
  }
  const dataLines = trimmed
    .split('\n')
    .filter((l) => l.startsWith('data:'))
    .map((l) => l.slice(5).trim())
    .filter(Boolean);
  for (let i = dataLines.length - 1; i >= 0; i--) {
    try {
      return JSON.parse(dataLines[i]);
    } catch {}
  }
  throw new Error('Unable to parse HTTP/SSE MCP response');
}

async function probeHttpServer(name, cfg) {
  const startedAt = Date.now();
  const timeoutMs = Number(cfg.timeout || 15000);
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);

  try {
    const headers = {
      'Content-Type': 'application/json',
      Accept: 'application/json, text/event-stream',
    };
    if (cfg.headers) {
      for (const [k, v] of Object.entries(cfg.headers)) {
        const expanded = expandEnv(v);
        if (expanded && !expanded.endsWith('Bearer')) headers[k] = expanded;
      }
    }

    const initRes = await fetch(cfg.httpUrl, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        jsonrpc: '2.0',
        id: 1,
        method: 'initialize',
        params: {
          protocolVersion: '2024-11-05',
          capabilities: {},
          clientInfo: { name: 'parallax-mcp-diagnostics', version: '1.0.0' },
        },
      }),
      signal: ctrl.signal,
    });
    const initPayload = parseJsonOrSse(await initRes.text());
    const sessionId = initRes.headers.get('mcp-session-id');
    if (sessionId) headers['mcp-session-id'] = sessionId;

    const listRes = await fetch(cfg.httpUrl, {
      method: 'POST',
      headers,
      body: JSON.stringify({ jsonrpc: '2.0', id: 2, method: 'tools/list', params: {} }),
      signal: ctrl.signal,
    });
    const listPayload = parseJsonOrSse(await listRes.text());
    const tools = (listPayload.result?.tools || []).map((t) => ({
      name: t.name,
      description: t.description || '',
    }));

    clearTimeout(timer);
    return {
      name,
      transport: 'http',
      endpoint: cfg.httpUrl,
      description: cfg.description || '',
      latencyMs: Date.now() - startedAt,
      status: 'connected',
      serverInfo: initPayload.result?.serverInfo || null,
      toolCount: tools.length,
      tools,
    };
  } catch (err) {
    clearTimeout(timer);
    return {
      name,
      transport: 'http',
      endpoint: cfg.httpUrl,
      description: cfg.description || '',
      latencyMs: Date.now() - startedAt,
      status: 'error',
      error: err instanceof Error ? err.message : String(err),
      toolCount: 0,
      tools: [],
    };
  }
}

const SMOKE_CALLS = {
  'parallax-three-docs': {
    name: 'search_three_api',
    arguments: { query: 'RoomEnvironment', scope: 'examples', limit: 5 },
  },
  'parallax-procedural-geometry': {
    name: 'generate_procedural_geometry',
    arguments: { preset: 'hyperbolic_portal_arch', params: { radius: 3.2, tubularSegments: 32 } },
  },
  'parallax-glsl-shader': {
    name: 'validate_glsl_shader',
    arguments: {
      stage: 'fragment',
      threeShaderMaterial: true,
      source: 'varying vec2 vUv; void main() { gl_FragColor = vec4(vUv, 0.5, 1.0); }',
    },
  },
  'parallax-scene-inspector': {
    name: 'audit_parallax_compliance',
    arguments: {},
  },
};

async function main() {
  const settings = JSON.parse(fs.readFileSync(SETTINGS_PATH, 'utf8'));
  const entries = Object.entries(settings.mcpServers || {});

  const results = await Promise.all(
    entries.map(([name, cfg]) => {
      if (cfg.httpUrl) return probeHttpServer(name, cfg);
      return probeStdioServer(name, cfg, SMOKE_CALLS[name] || null);
    })
  );

  const totalTools = results.reduce((sum, r) => sum + (r.toolCount || 0), 0);
  const connectedCount = results.filter((r) => r.status === 'connected').length;

  const report = {
    generatedAt: new Date().toISOString(),
    configPath: '.gemini/settings.json',
    summary: {
      serversTotal: results.length,
      serversConnected: connectedCount,
      totalTools,
      proceduralPolicy: '100% Three.js BufferGeometry (GLB/GLTF/FBX/OBJ/STL prohibited)',
    },
    servers: results,
  };

  fs.mkdirSync(path.dirname(OUTPUT_PATH), { recursive: true });
  fs.writeFileSync(OUTPUT_PATH, JSON.stringify(report, null, 2), 'utf8');

  console.log('\nPARALLAX Multi-MCP Diagnostics');
  console.log('==============================');
  for (const srv of results) {
    console.log(
      `[${srv.status.toUpperCase()}] ${srv.name} (${srv.transport}) — ${srv.toolCount} tools (${srv.latencyMs}ms)`
    );
    if (srv.error) console.log(`   error: ${srv.error}`);
  }
  console.log(`Total connected: ${connectedCount}/${results.length} · Total tools: ${totalTools}`);
  console.log(`Saved report to public/mcp-diagnostics.json\n`);
  process.exit(connectedCount === results.length ? 0 : 1);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
