/** SWUThesis template (TeXbrain-oriented branch). */
export const SWUTHESIS_GITHUB_CLONE_URL = 'https://github.com/vanabel/SWUThesis.git';

/** Default branch for browser clone / GitHub zip downloads in TeXbrain. */
export const SWUTHESIS_DEFAULT_BRANCH = 'online-texbrain';

/**
 * `examples/swusetup-*.tex` are setup snippets (“勿单独编译”).
 * A compilable sample also needs the class, GB/T 7714 style, cover figures, listing sources, and a main document.
 */
const SWUTHESIS_EXAMPLE_ROOT_FILES = new Set([
  'swuthesis.cls',
  'gb7714-2025.bbx',
  'gb7714-2025.cbx',
  'swuthesis-main.tex',
  'swuthesis-graduate-main.tex',
  'swuthesis-postdoc-main.tex'
]);

export function isSwuthesisGithubUrl(url: string): boolean {
  const cleaned = url.trim().replace(/\.git\s*$/i, '').replace(/\/+$/, '');
  const m = cleaned.match(/github\.com\/([^/]+)\/([^/#?]+)/i);
  return !!m && m[2].toLowerCase() === 'swuthesis';
}

/** Keep paths required to compile the SWUThesis sample when the user asks for examples only. */
export function isSwuthesisExampleBundlePath(repoRelativePath: string): boolean {
  const p = repoRelativePath.replace(/\\/g, '/').replace(/^\/+/, '');
  if (!p || p.endsWith('/')) return false;
  if (p.startsWith('examples/') || p.startsWith('figures/') || p.startsWith('codes/')) return true;
  return SWUTHESIS_EXAMPLE_ROOT_FILES.has(p);
}
