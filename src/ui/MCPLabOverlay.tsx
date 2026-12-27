import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowLeft, Box, CheckCircle2, AlertTriangle, Code2, RefreshCw, Search, Layers } from 'lucide-react';
import {
  ProceduralTestScene,
  TestScenePreset,
  TestSceneTelemetry,
  VALIDATED_REALITY_FRAGMENT_SHADER,
  VALIDATED_REALITY_VERTEX_SHADER,
} from '../mcp/ProceduralTestScene';

interface DiagnosticsTool {
  name: string;
  description: string;
}

interface DiagnosticsServer {
  name: string;
  transport: string;
  command?: string;
  endpoint?: string;
  description: string;
  latencyMs: number;
  status: string;
  error?: string;
  toolCount: number;
  tools: DiagnosticsTool[];
  smokeTest?: {
    tool: string;
    ok: boolean;
    outputPreview: string;
  };
}

interface DiagnosticsReport {
  generatedAt: string;
  configPath: string;
  summary: {
    serversTotal: number;
    serversConnected: number;
    totalTools: number;
    proceduralPolicy: string;
  };
  servers: DiagnosticsServer[];
}

type LabTab = 'diagnostics' | 'inventory' | 'shader';

interface MCPLabOverlayProps {
  onExit: () => void;
}

export const MCPLabOverlay: React.FC<MCPLabOverlayProps> = ({ onExit }) => {
  const viewportRef = useRef<HTMLDivElement | null>(null);
  const sceneRef = useRef<ProceduralTestScene | null>(null);

  const [tab, setTab] = useState<LabTab>('diagnostics');
  const [report, setReport] = useState<DiagnosticsReport | null>(null);
  const [loadingReport, setLoadingReport] = useState(true);
  const [reportError, setReportError] = useState<string | null>(null);
  const [searchTerm, setSearchTerm] = useState('');
  const [serverFilter, setServerFilter] = useState<string>('all');

  const [preset, setPreset] = useState<TestScenePreset>('all');
  const [foldStrength, setFoldStrength] = useState(0.35);
  const [wireframe, setWireframe] = useState(false);
  const [showBounds, setShowBounds] = useState(false);
  const [autoRotate, setAutoRotate] = useState(true);
  const [telemetry, setTelemetry] = useState<TestSceneTelemetry | null>(null);

  const fetchDiagnostics = async () => {
    setLoadingReport(true);
    setReportError(null);
    try {
      const res = await fetch(`/mcp-diagnostics.json?ts=${Date.now()}`);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = (await res.json()) as DiagnosticsReport;
      setReport(data);
    } catch (err) {
      setReportError(err instanceof Error ? err.message : 'Unable to load diagnostics report');
    } finally {
      setLoadingReport(false);
    }
  };

  useEffect(() => {
    void fetchDiagnostics();
  }, []);

  useEffect(() => {
    const container = viewportRef.current;
    if (!container) return;
    const testScene = new ProceduralTestScene(container, (nextTelemetry) => {
      setTelemetry(nextTelemetry);
    });
    sceneRef.current = testScene;
    return () => {
      testScene.dispose();
      sceneRef.current = null;
    };
  }, []);

  const filteredTools = useMemo(() => {
    if (!report) return [];
    const q = searchTerm.trim().toLowerCase();
    const list: Array<{ server: string; transport: string; name: string; description: string }> = [];
    for (const srv of report.servers) {
      if (serverFilter !== 'all' && srv.name !== serverFilter) continue;
      for (const t of srv.tools || []) {
        if (!q || t.name.toLowerCase().includes(q) || t.description.toLowerCase().includes(q)) {
          list.push({ server: srv.name, transport: srv.transport, name: t.name, description: t.description });
        }
      }
    }
    return list;
  }, [report, searchTerm, serverFilter]);

  return (
    <div className="fixed inset-0 z-50 flex flex-col lg:flex-row bg-slate-950 text-slate-100">
      {/* Left/Top: Working Procedural 3D Test Scene Viewport */}
      <div className="relative flex-1 min-h-[42vh] lg:min-h-screen overflow-hidden">
        <div ref={viewportRef} className="w-full h-full" />

        {/* Clean Top Overlay Bar */}
        <div className="absolute top-4 left-4 right-4 z-10 flex flex-wrap items-center justify-between gap-3 pointer-events-none">
          <div className="pointer-events-auto flex items-center gap-3">
            <button
              type="button"
              onClick={onExit}
              className="flex items-center gap-2 px-3.5 py-2 rounded-lg bg-slate-900/90 border border-white/15 text-slate-100 text-sm font-medium hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0"
            >
              <ArrowLeft className="w-4 h-4 text-cyan-400" />
              <span>Return to PARALLAX</span>
            </button>
            <div className="hidden sm:block text-xs text-slate-300 bg-slate-950/80 px-3 py-2 rounded-lg border border-white/10">
              Procedural Test Scene · Zero External 3D Files
            </div>
          </div>

          {telemetry && (
            <div className="pointer-events-auto flex items-center gap-3 px-3.5 py-2 rounded-lg bg-slate-950/85 border border-white/10 text-xs font-mono-tabular text-slate-200">
              <span>{telemetry.webglVersion}</span>
              <span aria-hidden="true">·</span>
              <span>{telemetry.triangles.toLocaleString()} tris</span>
              <span aria-hidden="true">·</span>
              <span>{telemetry.drawCalls} calls</span>
              <span aria-hidden="true">·</span>
              <span>{telemetry.vertexCount.toLocaleString()} verts</span>
            </div>
          )}
        </div>

        {/* Bottom-Left Scene Controls Strip */}
        <div className="absolute bottom-4 left-4 right-4 z-10 flex flex-wrap items-center justify-between gap-3 pointer-events-none">
          <div className="pointer-events-auto flex flex-wrap items-center gap-1.5 p-1.5 rounded-lg bg-slate-950/85 border border-white/10">
            {(
              [
                { id: 'all', label: 'Full Assembly' },
                { id: 'hyperbolic_portal_arch', label: 'Portal Arch' },
                { id: 'folded_monolith_pillar', label: 'Monoliths' },
                { id: 'procedural_road_deck', label: 'Road Deck' },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => {
                  setPreset(opt.id);
                  sceneRef.current?.buildPreset(opt.id);
                }}
                className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                  preset === opt.id
                    ? 'bg-cyan-500 text-slate-950 font-semibold'
                    : 'text-slate-300 hover:bg-slate-800'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          <div className="pointer-events-auto flex flex-wrap items-center gap-2 px-3 py-2 rounded-lg bg-slate-950/85 border border-white/10 text-xs">
            <label className="flex items-center gap-2 text-slate-300">
              <span>Fold</span>
              <input
                type="range"
                min={0}
                max={1.2}
                step={0.05}
                value={foldStrength}
                onChange={(e) => {
                  const val = parseFloat(e.target.value);
                  setFoldStrength(val);
                  sceneRef.current?.setFoldStrength(val);
                }}
                className="w-20 accent-cyan-400"
              />
            </label>
            <button
              type="button"
              onClick={() => {
                const next = !wireframe;
                setWireframe(next);
                sceneRef.current?.setWireframe(next);
              }}
              className={`px-2.5 py-1 rounded border text-xs whitespace-nowrap shrink-0 ${
                wireframe ? 'border-cyan-400 text-cyan-300 bg-cyan-500/10' : 'border-white/15 text-slate-300'
              }`}
            >
              Wireframe
            </button>
            <button
              type="button"
              onClick={() => {
                const next = !showBounds;
                setShowBounds(next);
                sceneRef.current?.setShowBounds(next);
              }}
              className={`px-2.5 py-1 rounded border text-xs whitespace-nowrap shrink-0 ${
                showBounds ? 'border-cyan-400 text-cyan-300 bg-cyan-500/10' : 'border-white/15 text-slate-300'
              }`}
            >
              Bounds
            </button>
            <button
              type="button"
              onClick={() => {
                const next = !autoRotate;
                setAutoRotate(next);
                sceneRef.current?.setAutoRotate(next);
              }}
              className={`px-2.5 py-1 rounded border text-xs whitespace-nowrap shrink-0 ${
                autoRotate ? 'border-cyan-400 text-cyan-300 bg-cyan-500/10' : 'border-white/15 text-slate-300'
              }`}
            >
              Orbit
            </button>
          </div>
        </div>
      </div>

      {/* Right/Bottom: Multi-MCP Diagnostics & Unified Tool Inventory */}
      <aside className="w-full lg:w-[460px] xl:w-[510px] h-[58vh] lg:h-screen flex flex-col border-t lg:border-t-0 lg:border-l border-white/10 bg-slate-900">
        <div className="p-4 border-b border-white/10 flex items-center justify-between gap-3">
          <div>
            <h1 className="font-display font-bold text-lg text-slate-100">Multi-MCP 3D Environment</h1>
            <p className="text-xs text-slate-400 mt-0.5">
              Gemini CLI · {report ? `${report.summary.serversConnected}/${report.summary.serversTotal} verified · ${report.summary.totalTools} tools` : 'Loading report'}
            </p>
          </div>
          <button
            type="button"
            onClick={() => void fetchDiagnostics()}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-white/15 bg-slate-800 hover:bg-slate-700 text-xs font-medium whitespace-nowrap shrink-0"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            <span>Refresh</span>
          </button>
        </div>

        {/* Segmented Control Tabs */}
        <div className="px-4 pt-3 pb-2 border-b border-white/10 flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => setTab('diagnostics')}
            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium whitespace-nowrap shrink-0 ${
              tab === 'diagnostics' ? 'bg-slate-100 text-slate-950' : 'text-slate-300 hover:bg-slate-800'
            }`}
          >
            <Layers className="w-3.5 h-3.5" />
            <span>Diagnostics</span>
          </button>
          <button
            type="button"
            onClick={() => setTab('inventory')}
            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium whitespace-nowrap shrink-0 ${
              tab === 'inventory' ? 'bg-slate-100 text-slate-950' : 'text-slate-300 hover:bg-slate-800'
            }`}
          >
            <Box className="w-3.5 h-3.5" />
            <span>Tool Inventory</span>
          </button>
          <button
            type="button"
            onClick={() => setTab('shader')}
            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium whitespace-nowrap shrink-0 ${
              tab === 'shader' ? 'bg-slate-100 text-slate-950' : 'text-slate-300 hover:bg-slate-800'
            }`}
          >
            <Code2 className="w-3.5 h-3.5" />
            <span>GLSL Shader</span>
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-4 space-y-3">
          {tab === 'diagnostics' && (
            <>
              {loadingReport && <div className="text-xs text-slate-400">Loading MCP connection report...</div>}
              {reportError && (
                <div className="p-3 rounded-lg border border-amber-500/30 bg-amber-500/10 text-xs text-amber-200">
                  Run <code className="font-mono-tabular">npm run mcp:diagnose</code> to regenerate diagnostics ({reportError}).
                </div>
              )}
              {report?.servers.map((srv) => (
                <div key={srv.name} className="p-3.5 rounded-lg border border-white/10 bg-slate-950/60 space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <div className="font-medium text-sm text-slate-100 truncate">{srv.name}</div>
                    <div className="flex items-center gap-1.5 text-xs font-mono-tabular shrink-0">
                      {srv.status === 'connected' ? (
                        <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" />
                      ) : (
                        <AlertTriangle className="w-3.5 h-3.5 text-amber-400" />
                      )}
                      <span className={srv.status === 'connected' ? 'text-emerald-300' : 'text-amber-300'}>
                        {srv.status}
                      </span>
                    </div>
                  </div>
                  <div className="text-xs text-slate-400 flex items-center gap-2 font-mono-tabular">
                    <span>{srv.transport}</span>
                    <span aria-hidden="true">·</span>
                    <span>{srv.toolCount} tools</span>
                    <span aria-hidden="true">·</span>
                    <span>{srv.latencyMs}ms</span>
                  </div>
                  <p className="text-xs text-slate-300 leading-relaxed">{srv.description}</p>
                  {srv.smokeTest && (
                    <div className="text-[11px] font-mono-tabular text-cyan-300 bg-slate-900 px-2.5 py-1.5 rounded border border-white/5">
                      Verified {srv.smokeTest.tool}: {srv.smokeTest.ok ? 'PASS' : 'FAIL'}
                    </div>
                  )}
                  {srv.error && <div className="text-xs text-amber-300">{srv.error}</div>}
                </div>
              ))}
            </>
          )}

          {tab === 'inventory' && (
            <>
              <div className="flex flex-col sm:flex-row gap-2">
                <div className="relative flex-1">
                  <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={searchTerm}
                    onChange={(e) => setSearchTerm(e.target.value)}
                    placeholder="Filter tools by name..."
                    className="w-full pl-8 pr-3 py-1.5 rounded-lg bg-slate-950 border border-white/15 text-xs text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-cyan-400"
                  />
                </div>
                <select
                  value={serverFilter}
                  onChange={(e) => setServerFilter(e.target.value)}
                  className="px-2.5 py-1.5 rounded-lg bg-slate-950 border border-white/15 text-xs text-slate-200 focus:outline-none focus:border-cyan-400"
                >
                  <option value="all">All servers</option>
                  {report?.servers.map((s) => (
                    <option key={s.name} value={s.name}>
                      {s.name} ({s.toolCount})
                    </option>
                  ))}
                </select>
              </div>
              <div className="text-xs text-slate-400 font-mono-tabular">
                Showing {filteredTools.length} verified tools
              </div>
              <div className="space-y-2">
                {filteredTools.map((tool) => (
                  <div
                    key={`${tool.server}-${tool.name}`}
                    className="p-2.5 rounded-lg border border-white/10 bg-slate-950/60"
                  >
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <span className="font-mono-tabular font-semibold text-cyan-300 truncate">{tool.name}</span>
                      <span className="text-slate-400 shrink-0">{tool.server}</span>
                    </div>
                    {tool.description && (
                      <p className="text-[11px] text-slate-300 mt-1 leading-snug">{tool.description}</p>
                    )}
                  </div>
                ))}
              </div>
            </>
          )}

          {tab === 'shader' && (
            <div className="space-y-3">
              <div className="text-xs text-slate-300">
                Active procedural GLSL shaders compiled and validated with <code className="font-mono-tabular text-cyan-300">glslx</code>:
              </div>
              <div>
                <div className="text-xs font-medium text-slate-200 mb-1">Vertex Shader (reality_fold_grid)</div>
                <pre className="p-3 rounded-lg bg-slate-950 border border-white/10 text-[11px] font-mono-tabular text-slate-300 overflow-x-auto leading-relaxed">
                  {VALIDATED_REALITY_VERTEX_SHADER}
                </pre>
              </div>
              <div>
                <div className="text-xs font-medium text-slate-200 mb-1">Fragment Shader (reality_fold_grid)</div>
                <pre className="p-3 rounded-lg bg-slate-950 border border-white/10 text-[11px] font-mono-tabular text-slate-300 overflow-x-auto leading-relaxed">
                  {VALIDATED_REALITY_FRAGMENT_SHADER}
                </pre>
              </div>
            </div>
          )}
        </div>
      </aside>
    </div>
  );
};
