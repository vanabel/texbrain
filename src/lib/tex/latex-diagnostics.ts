import { CITE_ALT, REF_ALT } from './cite-commands';
import { withoutComments, lineAtOffset } from './comments';
import { resolveInputPath } from './resolve-input';

export type LatexDiagnostic = {
  path: string;
  line: number;
  from: number;
  to: number;
  message: string;
  severity: 'error' | 'warning';
  source: 'latex';
};

type Occurrence = { path: string; key: string; from: number; to: number; line: number };
type TexFile = { path: string; source: string };

const INPUT_INCLUDE_RE = /\\(?:input|include)\s*\{([^}]+)\}/g;

function macroKeys(path: string, source: string, expression: RegExp): Occurrence[] {
  const clean = withoutComments(source);
  const occurrences: Occurrence[] = [];
  expression.lastIndex = 0;
  for (const match of clean.matchAll(expression)) {
    const argument = match[1] || '';
    const argumentOffset = match.index! + match[0].lastIndexOf(argument);
    for (const keyMatch of argument.matchAll(/[^,\s]+/g)) {
      const key = keyMatch[0];
      const from = argumentOffset + keyMatch.index!;
      occurrences.push({
        path,
        key,
        from,
        to: from + key.length,
        line: lineAtOffset(source, from)
      });
    }
  }
  return occurrences;
}

function hasDocumentClass(source: string): boolean {
  return /\\documentclass\b/.test(withoutComments(source));
}

/** Files that LaTeX would see when compiling `root` (root + recursive \\input/\\include). */
export function collectCompileClosure(
  rootPath: string,
  projectFiles: Map<string, string>
): string[] {
  if (!projectFiles.has(rootPath)) return [];
  const visited = new Set<string>();
  const stack = [rootPath];
  while (stack.length > 0) {
    const path = stack.pop()!;
    if (visited.has(path)) continue;
    visited.add(path);
    const source = projectFiles.get(path);
    if (!source) continue;
    INPUT_INCLUDE_RE.lastIndex = 0;
    for (const match of withoutComments(source).matchAll(INPUT_INCLUDE_RE)) {
      const child = resolveInputPath(match[1], path, projectFiles);
      if (child && !visited.has(child)) stack.push(child);
    }
  }
  return [...visited];
}

function diagnoseUnit(files: TexFile[], bibliographyKeys: Set<string>): LatexDiagnostic[] {
  const labels: Occurrence[] = [];
  const references: Occurrence[] = [];
  const citations: Occurrence[] = [];

  for (const file of files) {
    if (!/\.(tex|ltx)$/i.test(file.path)) continue;
    labels.push(...macroKeys(file.path, file.source, /\\label\s*\{([^{}]+)\}/g));
    references.push(
      ...macroKeys(
        file.path,
        file.source,
        new RegExp(
          `\\\\(?:${REF_ALT})\\*?\\s*(?:\\[[^\\]]*\\]\\s*)?\\{([^{}]+)\\}`,
          'g'
        )
      )
    );
    citations.push(
      ...macroKeys(
        file.path,
        file.source,
        new RegExp(
          `\\\\(?:${CITE_ALT})\\*?\\s*(?:\\[[^\\]]*\\]\\s*){0,2}\\{([^{}]+)\\}`,
          'g'
        )
      )
    );
  }

  const labelCounts = new Map<string, number>();
  for (const label of labels) {
    labelCounts.set(label.key, (labelCounts.get(label.key) || 0) + 1);
  }
  const labelKeys = new Set(labels.map((l) => l.key));

  const diagnostic = (item: Occurrence, message: string): LatexDiagnostic => ({
    path: item.path,
    line: item.line,
    from: item.from,
    to: item.to,
    message,
    severity: 'warning',
    source: 'latex'
  });

  return [
    ...labels
      .filter((label) => (labelCounts.get(label.key) || 0) > 1)
      .map((label) => diagnostic(label, `Duplicate label: ${label.key}`)),
    ...references
      .filter((reference) => !labelKeys.has(reference.key))
      .map((reference) => diagnostic(reference, `Undefined reference: ${reference.key}`)),
    ...(bibliographyKeys.size > 0
      ? citations
          .filter((citation) => citation.key !== '*' && !bibliographyKeys.has(citation.key))
          .map((citation) => diagnostic(citation, `Undefined citation: ${citation.key}`))
      : [])
  ];
}

/**
 * Static label/ref/cite checks.
 * Duplicate labels and undefined refs are scoped per compile tree
 * (`\\documentclass` root + recursive `\\input`/`\\include`), so sibling mains
 * like `swuthesis-main.tex` and `swuthesis-graduate-main.tex` do not collide.
 */
export function latexDiagnostics(
  files: Iterable<{ path: string; source: string }>
): LatexDiagnostic[] {
  const projectFiles = new Map<string, string>();
  const bibliographyKeys = new Set<string>();

  for (const file of files) {
    projectFiles.set(file.path, file.source);
    if (/\.bib$/i.test(file.path)) {
      for (const match of withoutComments(file.source).matchAll(/@[a-z]+\s*[{(]\s*([^,\s]+)/gi)) {
        bibliographyKeys.add(match[1]);
      }
      continue;
    }
    if (/\.bbl$/i.test(file.path)) {
      for (const match of withoutComments(file.source).matchAll(
        /\\bibitem(?:\[[^\]]*\])?\{([^}]+)\}/g
      )) {
        bibliographyKeys.add(match[1].trim());
      }
    }
  }

  const texPaths = [...projectFiles.keys()].filter((p) => /\.(tex|ltx)$/i.test(p));
  const roots = texPaths
    .filter((p) => hasDocumentClass(projectFiles.get(p) || ''))
    .sort((a, b) => a.localeCompare(b));

  const covered = new Set<string>();
  const out: LatexDiagnostic[] = [];

  for (const root of roots) {
    const closure = collectCompileClosure(root, projectFiles);
    for (const path of closure) covered.add(path);
    const unit = closure
      .map((path) => ({ path, source: projectFiles.get(path) || '' }))
      .filter((f) => f.source.length > 0);
    out.push(...diagnoseUnit(unit, bibliographyKeys));
  }

  // Orphan snippets (no \\documentclass, not pulled in by any main): check each file alone.
  for (const path of texPaths) {
    if (covered.has(path)) continue;
    const source = projectFiles.get(path) || '';
    if (!source) continue;
    out.push(...diagnoseUnit([{ path, source }], bibliographyKeys));
  }

  const seen = new Set<string>();
  return out
    .filter((d) => {
      const key = `${d.path}\0${d.from}\0${d.to}\0${d.message}`;
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    })
    .sort(
      (left, right) =>
        left.path.localeCompare(right.path) || left.from - right.from
    );
}
