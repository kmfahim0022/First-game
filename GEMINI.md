# PARALLAX Multi-MCP 3D Development Environment

## Core Rules
1. **Preserve Existing PARALLAX Code**: Never delete or break `src/core/`, `src/world/`, `src/modeling/`, `src/parallax/`, `src/vehicles/`, `src/characters/`, or gameplay/missions.
2. **100% Procedural Three.js Geometry**: Build all final game assets procedurally using Three.js `BufferGeometry`. Never import `.glb`, `.gltf`, `.fbx`, `.obj`, or `.stl` assets or use `GLTFLoader`/`FBXLoader`/`OBJLoader`/`STLLoader`. When using `three-live`, restrict usage to validation (`three_live_validate`), simulation (`three_live_sim`), rendering (`three_live_render`), and spatial measurement (`three_live_measure`).
3. **Destructive File Guard**: Always require explicit confirmation (`confirmDestructive: true`) before overwriting or deleting workspace files.
4. **Credential Safety**: Store `GEMINI_API_KEY` and optional tokens only in `.env` (gitignored) or shell environment variables—never hardcode keys into `.gemini/settings.json` or source files.

## Gemini CLI Setup (Android Termux / Cloud Shell / Local)
1. Trust this workspace so `.gemini/settings.json` local `stdio` servers are enabled:
   `gemini trust`
2. Verify live MCP connections and tools inside Gemini CLI:
   `/mcp`
3. Run standalone connection diagnostics & generate the unified tool inventory:
   `npm run mcp:diagnose`
