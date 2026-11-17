/**
 * Prefer a real thesis/document over `examples/swusetup-*.tex`.
 * Directories are listed before files, so a naive “first .tex” lands on those snippets.
 */
export function pickDefaultTexEntry(texPaths: string[]): string | null {
  if (texPaths.length === 0) return null;
  if (texPaths.length === 1) return texPaths[0];
  return [...texPaths].sort((a, b) => rankTexPath(b) - rankTexPath(a) || a.localeCompare(b))[0];
}

function rankTexPath(path: string): number {
  const norm = path.replace(/\\/g, '/').replace(/^\/+/, '');
  const base = norm.split('/').pop() || norm;
  const depth = norm.split('/').filter(Boolean).length - 1;
  let score = 0;
  if (base === 'swuthesis-main.tex') score += 300;
  else if (base === 'main.tex') score += 220;
  else if (/main\.tex$/i.test(base)) score += 140;
  if (depth === 0) score += 40;
  if (norm.startsWith('examples/')) score -= 100;
  if (/^swusetup-/i.test(base)) score -= 80;
  return score;
}

const SWUTHESIS_MAINS = [
  'swuthesis-main.tex',
  'swuthesis-graduate-main.tex',
  'swuthesis-postdoc-main.tex'
];

/**
 * `examples/swusetup-*.tex` has no `\\documentclass`. If a real main document is in the project, compile that.
 * Returns null when `mainFile` is already a standalone document, or no substitute exists.
 */
export function compilableMainForSwuthesisSetup(
  mainFile: string,
  projectFiles: Map<string, string>
): string | null {
  const norm = (p: string) => p.replace(/\\/g, '/').replace(/^\/+/, '');
  const mainNorm = norm(mainFile);
  const base = mainNorm.split('/').pop() || mainNorm;
  if (!/^swusetup-.*\.tex$/i.test(base)) return null;

  const entries = [...projectFiles.entries()].map(
    ([key, content]) => [norm(key), content, key] as const
  );
  for (const name of SWUTHESIS_MAINS) {
    const hit = entries.find(([key]) => key === name || key.endsWith(`/${name}`));
    if (hit && hit[0] !== mainNorm) return hit[2];
  }
  for (const [key, content, original] of entries) {
    if (!/\.tex$/i.test(key) || /swusetup-/i.test(key)) continue;
    if (/\\documentclass\b/.test(content)) return original;
  }
  return null;
}
