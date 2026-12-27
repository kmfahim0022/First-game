import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

export const WORKSPACE_ROOT = path.resolve(__dirname, '..', '..');

export const FORBIDDEN_3D_EXTENSIONS = ['.glb', '.gltf', '.fbx', '.obj', '.stl'];
export const FORBIDDEN_LOADER_PATTERNS = [
  /\bGLTFLoader\b/i,
  /\bFBXLoader\b/i,
  /\bOBJLoader\b/i,
  /\bSTLLoader\b/i,
  /\bDRACOLoader\b/i,
  /\.glb(['"`\s]|$)/i,
  /\.gltf(['"`\s]|$)/i,
  /\.fbx(['"`\s]|$)/i,
  /\.obj(['"`\s]|$)/i,
  /\.stl(['"`\s]|$)/i,
];

/**
 * Confinement check ensuring every path stays strictly inside WORKSPACE_ROOT.
 */
export function resolveSafeWorkspacePath(relativeOrAbsPath, allowedSubdir = '') {
  if (!relativeOrAbsPath || typeof relativeOrAbsPath !== 'string') {
    throw new Error('Invalid file path provided.');
  }
  const baseDir = allowedSubdir
    ? path.resolve(WORKSPACE_ROOT, allowedSubdir)
    : WORKSPACE_ROOT;
  const resolved = path.resolve(baseDir, relativeOrAbsPath);
  const rel = path.relative(baseDir, resolved);
  if (rel.startsWith('..') || path.isAbsolute(rel)) {
    throw new Error(`Path traversal rejected: "${relativeOrAbsPath}" escapes "${baseDir}".`);
  }
  return resolved;
}

/**
 * Scans code or asset specs for forbidden external 3D file imports.
 */
export function checkProceduralCompliance(sourceText, label = 'input') {
  const violations = [];
  for (const pattern of FORBIDDEN_LOADER_PATTERNS) {
    if (pattern.test(sourceText)) {
      violations.push(`Forbidden external 3D asset reference matched (${pattern.source}) in ${label}`);
    }
  }
  return {
    compliant: violations.length === 0,
    violations,
    policy: '100% procedural Three.js BufferGeometry required; GLB/GLTF/FBX/OBJ/STL prohibited.',
  };
}

/**
 * Confirmation gate before any destructive write (overwrite) or delete.
 */
export function guardDestructiveOperation({
  action,
  targetPath,
  confirmDestructive = false,
  previewSummary = '',
}) {
  const exists = fs.existsSync(targetPath);
  const isDestructive = action === 'delete' || (action === 'write' && exists);

  if (isDestructive && confirmDestructive !== true) {
    return {
      allowed: false,
      requiresConfirmation: true,
      action,
      targetPath: path.relative(WORKSPACE_ROOT, targetPath),
      reason:
        action === 'delete'
          ? 'Deleting a workspace file is destructive and requires explicit confirmDestructive: true.'
          : 'Target file already exists; overwriting requires explicit confirmDestructive: true.',
      previewSummary,
    };
  }

  return {
    allowed: true,
    requiresConfirmation: false,
    action,
    targetPath: path.relative(WORKSPACE_ROOT, targetPath),
  };
}
