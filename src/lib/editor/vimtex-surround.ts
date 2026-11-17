/**
 * VimTeX-style surround helpers for `ds*` / `cs*` / `ts*` (pure string offsets).
 * Delimiter pairs follow vimtex's default `delim_math` / `env_math` lists.
 */

export type Span = { from: number; to: number; text: string };

export type DelimPair = {
  open: Span;
  close: Span;
  /** Opening token without modifiers, e.g. `(` or `\langle`. */
  name: string;
  /** Leading modifier on the open side, e.g. `\left` / `\bigl`, else ''. */
  openMod: string;
  closeMod: string;
};

export type EnvPair = {
  open: Span;
  close: Span;
  name: string;
  /** `$` / `$$` / `\(` / `\[` / `begin`. */
  kind: 'dollar' | 'ddollar' | 'paren' | 'bracket' | 'begin';
};

export type CmdSpan = {
  nameSpan: Span;
  /** Full command name including leading `\`, e.g. `\textbf`. */
  name: string;
  /** Single mandatory `{...}` argument braces, if exactly one. */
  argOpen?: Span;
  argClose?: Span;
};

const MATH_DELIMS: Array<[string, string]> = [
  ['(', ')'],
  ['[', ']'],
  ['\\{', '\\}'],
  ['\\langle', '\\rangle'],
  ['\\lbrace', '\\rbrace'],
  ['\\lvert', '\\rvert'],
  ['\\lVert', '\\rVert'],
  ['\\lfloor', '\\rfloor'],
  ['\\lceil', '\\rceil'],
  ['\\ulcorner', '\\urcorner']
];

const MODS: Array<[string, string]> = [
  ['\\left', '\\right'],
  ['\\bigl', '\\bigr'],
  ['\\Bigl', '\\Bigr'],
  ['\\biggl', '\\biggr'],
  ['\\Biggl', '\\Biggr'],
  ['\\big', '\\big'],
  ['\\Big', '\\Big'],
  ['\\bigg', '\\bigg'],
  ['\\Bigg', '\\Bigg']
];

/** Map a typed target (as in vimtex's change prompt) to an open/close pair. */
export function resolveDelimTarget(raw: string): { open: string; close: string } | null {
  const t = raw.trim();
  if (!t) return { open: '', close: '' };
  if (t === '{' || t === '}') return { open: '{', close: '}' };
  for (const [o, c] of MATH_DELIMS) {
    if (t === o || t === c) return { open: o, close: c };
  }
  // Bare braces typed without backslash
  if (t === '\\{' || t === '\\}') return { open: '\\{', close: '\\}' };
  // Identity fallback (rare): same token both sides
  return { open: t, close: t };
}

function isCmdChar(ch: string): boolean {
  return /[A-Za-z@*]/.test(ch);
}

/** Skip a `%` line comment from `i` (inclusive) to EOL newline. */
function skipComment(text: string, i: number): number {
  if (text[i] !== '%' || (i > 0 && text[i - 1] === '\\')) return i;
  while (i < text.length && text[i] !== '\n') i++;
  return i;
}

function matchAt(text: string, i: number, token: string): boolean {
  return text.startsWith(token, i);
}

type Tok = { kind: 'open' | 'close'; from: number; to: number; name: string; mod: string };

function modBefore(text: string, i: number, side: 'open' | 'close'): { mod: string; from: number } {
  // optional whitespace then a modifier ending just before i
  let j = i;
  while (j > 0 && /\s/.test(text[j - 1])) j--;
  for (const pair of MODS) {
    const mod = side === 'open' ? pair[0] : pair[1];
    if (j >= mod.length && text.slice(j - mod.length, j) === mod) {
      const start = j - mod.length;
      // escaped `\\left` is not a modifier
      if (start > 0 && text[start - 1] === '\\') continue;
      return { mod, from: start };
    }
  }
  return { mod: '', from: i };
}

function scanTokens(text: string): Tok[] {
  const out: Tok[] = [];
  for (let i = 0; i < text.length; ) {
    const next = skipComment(text, i);
    if (next !== i) {
      i = next;
      continue;
    }
    if (text[i] === '\\' && i + 1 < text.length && text[i + 1] === '\\') {
      i += 2;
      continue;
    }

    let hit = false;
    for (const [open, close] of MATH_DELIMS) {
      if (matchAt(text, i, open)) {
        // `[` after `\\` is linebreak, not a delim
        if (open === '[' && i > 0 && text[i - 1] === '\\') break;
        const { mod, from } = modBefore(text, i, 'open');
        out.push({ kind: 'open', from, to: i + open.length, name: open, mod });
        i += open.length;
        hit = true;
        break;
      }
      if (matchAt(text, i, close)) {
        if (close === ']' && i > 0 && text[i - 1] === '\\') break;
        const { mod, from } = modBefore(text, i, 'close');
        out.push({ kind: 'close', from, to: i + close.length, name: close, mod });
        i += close.length;
        hit = true;
        break;
      }
    }
    if (hit) continue;
    i++;
  }
  return out;
}

function corrClose(openName: string): string | null {
  for (const [o, c] of MATH_DELIMS) if (o === openName) return c;
  return null;
}

function corrMod(openMod: string, which: 'close'): string {
  if (!openMod) return '';
  for (const [o, c] of MODS) if (o === openMod) return which === 'close' ? c : o;
  return openMod;
}

/** Innermost delimiter pair that surrounds `pos` (or the pair under the cursor). */
export function findSurroundingDelim(text: string, pos: number): DelimPair | null {
  const toks = scanTokens(text);
  type Frame = { tok: Tok; closeName: string };
  const stack: Frame[] = [];
  let best: DelimPair | null = null;

  for (const tok of toks) {
    if (tok.kind === 'open') {
      const closeName = corrClose(tok.name);
      if (!closeName) continue;
      stack.push({ tok, closeName });
      continue;
    }
    // close
    let idx = -1;
    for (let i = stack.length - 1; i >= 0; i--) {
      if (stack[i].closeName === tok.name) {
        idx = i;
        break;
      }
    }
    if (idx < 0) continue;
    const frame = stack[idx];
    stack.length = idx;
    const open = frame.tok;
    const pair: DelimPair = {
      open: { from: open.from, to: open.to, text: text.slice(open.from, open.to) },
      close: { from: tok.from, to: tok.to, text: text.slice(tok.from, tok.to) },
      name: open.name,
      openMod: open.mod,
      closeMod: tok.mod || corrMod(open.mod, 'close')
    };
    const covers =
      (open.from <= pos && pos <= tok.to) ||
      (pos >= open.from && pos <= open.to) ||
      (pos >= tok.from && pos <= tok.to);
    if (covers) best = pair;
  }
  return best;
}

function findMathEnvPair(text: string, pos: number): EnvPair | null {
  type Cand = EnvPair & { score: number };
  const cands: Cand[] = [];

  const push = (open: Span, close: Span, name: string, kind: EnvPair['kind']) => {
    if (open.from <= pos && pos <= close.to) {
      cands.push({ open, close, name, kind, score: close.to - open.from });
    }
  };

  // $...$ and $$...$$
  for (let i = 0; i < text.length; ) {
    const n = skipComment(text, i);
    if (n !== i) {
      i = n;
      continue;
    }
    if (text[i] === '$') {
      const dbl = text[i + 1] === '$';
      const openLen = dbl ? 2 : 1;
      const openFrom = i;
      i += openLen;
      while (i < text.length) {
        const n2 = skipComment(text, i);
        if (n2 !== i) {
          i = n2;
          continue;
        }
        if (text[i] === '$') {
          const closeLen = dbl && text[i + 1] === '$' ? 2 : dbl ? 0 : 1;
          if (!closeLen) {
            i++;
            continue;
          }
          if (dbl && closeLen !== 2) {
            i++;
            continue;
          }
          push(
            { from: openFrom, to: openFrom + openLen, text: text.slice(openFrom, openFrom + openLen) },
            { from: i, to: i + closeLen, text: text.slice(i, i + closeLen) },
            dbl ? '$$' : '$',
            dbl ? 'ddollar' : 'dollar'
          );
          i += closeLen;
          break;
        }
        if (text[i] === '\\') {
          i += 2;
          continue;
        }
        i++;
      }
      continue;
    }
    if (matchAt(text, i, '\\(')) {
      const openFrom = i;
      i += 2;
      while (i < text.length) {
        if (matchAt(text, i, '\\)')) {
          push(
            { from: openFrom, to: openFrom + 2, text: '\\(' },
            { from: i, to: i + 2, text: '\\)' },
            '\\(',
            'paren'
          );
          i += 2;
          break;
        }
        i++;
      }
      continue;
    }
    if (matchAt(text, i, '\\[')) {
      const openFrom = i;
      i += 2;
      while (i < text.length) {
        if (matchAt(text, i, '\\]')) {
          push(
            { from: openFrom, to: openFrom + 2, text: '\\[' },
            { from: i, to: i + 2, text: '\\]' },
            '\\[',
            'bracket'
          );
          i += 2;
          break;
        }
        i++;
      }
      continue;
    }
    i++;
  }

  // \begin{math-like}...\end{...}
  const beginRe = /\\begin\s*\{([A-Za-z*][A-Za-z0-9*]*)\}/g;
  let m: RegExpExecArray | null;
  while ((m = beginRe.exec(text))) {
    const name = m[1];
    const openFrom = m.index;
    const openTo = m.index + m[0].length;
    let depth = 1;
    let j = openTo;
    const nestBegin = new RegExp(`\\\\begin\\s*\\{${escapeRe(name)}\\}`, 'g');
    const nestEnd = new RegExp(`\\\\end\\s*\\{${escapeRe(name)}\\}`, 'g');
    while (depth > 0 && j < text.length) {
      nestBegin.lastIndex = j;
      nestEnd.lastIndex = j;
      const b = nestBegin.exec(text);
      const e = nestEnd.exec(text);
      if (!e) break;
      if (b && b.index < e.index) {
        depth++;
        j = b.index + b[0].length;
      } else {
        depth--;
        if (depth === 0) {
          push(
            { from: openFrom, to: openTo, text: text.slice(openFrom, openTo) },
            { from: e.index, to: e.index + e[0].length, text: e[0] },
            name,
            'begin'
          );
        }
        j = e.index + e[0].length;
      }
    }
  }

  if (!cands.length) return null;
  cands.sort((a, b) => a.score - b.score);
  return cands[0];
}

function escapeRe(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

export function findSurroundingMathEnv(text: string, pos: number): EnvPair | null {
  return findMathEnvPair(text, pos);
}

/** Nested `{...}` around `pos` (skips `\{` / `\}`). */
export function findSurroundingBrace(text: string, pos: number): { open: Span; close: Span } | null {
  type Cand = { open: Span; close: Span; score: number };
  const cands: Cand[] = [];
  const stack: number[] = [];
  for (let i = 0; i < text.length; ) {
    const n = skipComment(text, i);
    if (n !== i) {
      i = n;
      continue;
    }
    if (text[i] === '\\') {
      i += 2;
      continue;
    }
    if (text[i] === '{') {
      stack.push(i);
      i++;
      continue;
    }
    if (text[i] === '}' && stack.length) {
      const openFrom = stack.pop()!;
      if (openFrom <= pos && pos <= i + 1) {
        cands.push({
          open: { from: openFrom, to: openFrom + 1, text: '{' },
          close: { from: i, to: i + 1, text: '}' },
          score: i + 1 - openFrom
        });
      }
      i++;
      continue;
    }
    i++;
  }
  if (!cands.length) return null;
  cands.sort((a, b) => a.score - b.score);
  return cands[0];
}

export type TextObjectRange = { from: number; to: number };

/** `ae` / `ie` — around / inside environment. */
export function envTextObject(text: string, pos: number, inner: boolean): TextObjectRange | null {
  const env = findSurroundingEnv(text, pos);
  if (!env) return null;
  if (inner) {
    if (env.open.to >= env.close.from) return null;
    return { from: env.open.to, to: env.close.from };
  }
  return { from: env.open.from, to: env.close.to };
}

/** `ad` / `id` — around / inside math delimiter (incl. `\left...\right`). */
export function delimTextObject(text: string, pos: number, inner: boolean): TextObjectRange | null {
  const pair = findSurroundingDelim(text, pos);
  if (!pair) return null;
  if (inner) {
    if (pair.open.to >= pair.close.from) return null;
    return { from: pair.open.to, to: pair.close.from };
  }
  return { from: pair.open.from, to: pair.close.to };
}

/** `ab` / `ib` — around / inside `(...)` / `[...]` (incl. `\left`, else any delim). */
export function parenTextObject(text: string, pos: number, inner: boolean): TextObjectRange | null {
  const pair = findSurroundingDelim(text, pos);
  if (!pair) return null;
  if (inner) {
    if (pair.open.to >= pair.close.from) return null;
    return { from: pair.open.to, to: pair.close.from };
  }
  return { from: pair.open.from, to: pair.close.to };
}

/** `aB` / `iB` — around / inside `{...}`. */
export function braceTextObject(text: string, pos: number, inner: boolean): TextObjectRange | null {
  const brace = findSurroundingBrace(text, pos);
  if (!brace) return null;
  if (inner) {
    if (brace.open.to >= brace.close.from) return null;
    return { from: brace.open.to, to: brace.close.from };
  }
  return { from: brace.open.from, to: brace.close.to };
}

/**
 * Closing token for the nearest unclosed env / math / brace / delim before `pos`
 * (insert-mode `]]`, excluding top-level `document`).
 */
export function closeTokenBefore(text: string, pos: number): string | null {
  type Open = { close: string; from: number };
  const opens: Open[] = [];

  const pushBegin = (from: number, name: string) => {
    if (name === 'document') return;
    opens.push({ from, close: `\\end{${name}}` });
  };

  for (let i = 0; i < pos; ) {
    const n = skipComment(text, i);
    if (n !== i) {
      i = Math.min(n, pos);
      continue;
    }
    if (matchAt(text, i, '\\begin')) {
      const m = text.slice(i).match(/^\\begin\s*\{([A-Za-z*][A-Za-z0-9*]*)\}/);
      if (m) {
        pushBegin(i, m[1]);
        i += m[0].length;
        continue;
      }
    }
    if (matchAt(text, i, '\\end')) {
      const m = text.slice(i).match(/^\\end\s*\{([A-Za-z*][A-Za-z0-9*]*)\}/);
      if (m) {
        const close = `\\end{${m[1]}}`;
        for (let k = opens.length - 1; k >= 0; k--) {
          if (opens[k].close === close) {
            opens.splice(k, 1);
            break;
          }
        }
        i += m[0].length;
        continue;
      }
    }
    if (matchAt(text, i, '\\(')) {
      opens.push({ from: i, close: '\\)' });
      i += 2;
      continue;
    }
    if (matchAt(text, i, '\\)')) {
      for (let k = opens.length - 1; k >= 0; k--) {
        if (opens[k].close === '\\)') {
          opens.splice(k, 1);
          break;
        }
      }
      i += 2;
      continue;
    }
    if (matchAt(text, i, '\\[')) {
      opens.push({ from: i, close: '\\]' });
      i += 2;
      continue;
    }
    if (matchAt(text, i, '\\]')) {
      for (let k = opens.length - 1; k >= 0; k--) {
        if (opens[k].close === '\\]') {
          opens.splice(k, 1);
          break;
        }
      }
      i += 2;
      continue;
    }
    if (text[i] === '\\') {
      i += 2;
      continue;
    }
    // plain braces
    if (text[i] === '{') {
      opens.push({ from: i, close: '}' });
      i++;
      continue;
    }
    if (text[i] === '}') {
      for (let k = opens.length - 1; k >= 0; k--) {
        if (opens[k].close === '}') {
          opens.splice(k, 1);
          break;
        }
      }
      i++;
      continue;
    }
    // ( ) [ ] with optional \left/\right already partially handled via mods in surround;
    // for close we track simple pairs
    if (text[i] === '(') {
      opens.push({ from: i, close: ')' });
      i++;
      continue;
    }
    if (text[i] === ')') {
      for (let k = opens.length - 1; k >= 0; k--) {
        if (opens[k].close === ')') {
          opens.splice(k, 1);
          break;
        }
      }
      i++;
      continue;
    }
    if (text[i] === '[') {
      opens.push({ from: i, close: ']' });
      i++;
      continue;
    }
    if (text[i] === ']') {
      for (let k = opens.length - 1; k >= 0; k--) {
        if (opens[k].close === ']') {
          opens.splice(k, 1);
          break;
        }
      }
      i++;
      continue;
    }
    i++;
  }

  if (!opens.length) return null;
  return opens[opens.length - 1].close;
}

export function findSurroundingEnv(text: string, pos: number): EnvPair | null {
  const beginRe = /\\begin\s*\{([A-Za-z*][A-Za-z0-9*]*)\}/g;
  type Cand = EnvPair & { score: number };
  const cands: Cand[] = [];
  let m: RegExpExecArray | null;
  while ((m = beginRe.exec(text))) {
    const name = m[1];
    if (name === 'document') continue;
    const openFrom = m.index;
    const openTo = m.index + m[0].length;
    let depth = 1;
    let j = openTo;
    const nestBegin = new RegExp(`\\\\begin\\s*\\{${escapeRe(name)}\\}`, 'g');
    const nestEnd = new RegExp(`\\\\end\\s*\\{${escapeRe(name)}\\}`, 'g');
    while (depth > 0 && j < text.length) {
      nestBegin.lastIndex = j;
      nestEnd.lastIndex = j;
      const b = nestBegin.exec(text);
      const e = nestEnd.exec(text);
      if (!e) break;
      if (b && b.index < e.index) {
        depth++;
        j = b.index + b[0].length;
      } else {
        depth--;
        if (depth === 0 && openFrom <= pos && pos <= e.index + e[0].length) {
          cands.push({
            open: { from: openFrom, to: openTo, text: text.slice(openFrom, openTo) },
            close: { from: e.index, to: e.index + e[0].length, text: e[0] },
            name,
            kind: 'begin',
            score: e.index + e[0].length - openFrom
          });
        }
        j = e.index + e[0].length;
      }
    }
  }
  if (!cands.length) return null;
  cands.sort((a, b) => a.score - b.score);
  return cands[0];
}

/** Command under / around cursor: `\name` plus optional single `{...}` argument. */
export function findSurroundingCmd(text: string, pos: number): CmdSpan | null {
  // Walk left to a backslash command
  let i = Math.min(pos, text.length);
  if (i > 0 && text[i - 1] === '\\') i--;
  // If inside a name, move to its start
  while (i > 0 && isCmdChar(text[i]!)) i--;
  if (text[i] !== '\\') {
    // search backward for nearest \cmd that still covers pos via its arg
    let best: CmdSpan | null = null;
    for (let k = i; k >= 0; k--) {
      if (text[k] !== '\\') continue;
      if (k > 0 && text[k - 1] === '\\') continue;
      const cmd = readCmdAt(text, k);
      if (!cmd) continue;
      const end = cmd.argClose?.to ?? cmd.nameSpan.to;
      if (cmd.nameSpan.from <= pos && pos <= end) best = cmd;
      if (cmd.nameSpan.from < pos - 200) break;
    }
    return best;
  }
  return readCmdAt(text, i);
}

function readCmdAt(text: string, from: number): CmdSpan | null {
  if (text[from] !== '\\') return null;
  let j = from + 1;
  if (j >= text.length) return null;
  if (!/[A-Za-z]/.test(text[j]!)) {
    // single-char command like `\#`
    j++;
  } else {
    while (j < text.length && isCmdChar(text[j]!)) j++;
  }
  const name = text.slice(from, j);
  const nameSpan: Span = { from, to: j, text: name };
  // skip spaces then one {...}
  let k = j;
  while (k < text.length && /[ \t]/.test(text[k]!)) k++;
  if (text[k] !== '{') return { nameSpan, name };
  const argOpen: Span = { from: k, to: k + 1, text: '{' };
  let depth = 1;
  k++;
  while (k < text.length && depth > 0) {
    if (text[k] === '\\') {
      k += 2;
      continue;
    }
    if (text[k] === '{') depth++;
    else if (text[k] === '}') depth--;
    k++;
  }
  if (depth !== 0) return { nameSpan, name };
  const argClose: Span = { from: k - 1, to: k, text: '}' };
  return { nameSpan, name, argOpen, argClose };
}

export type Change = { from: number; to: number; insert: string };

/** Delete open+close spans (close first so offsets stay valid). */
export function deletePairChanges(open: Span, close: Span): Change[] {
  return [
    { from: close.from, to: close.to, insert: '' },
    { from: open.from, to: open.to, insert: '' }
  ];
}

export function replacePairChanges(open: Span, close: Span, newOpen: string, newClose: string): Change[] {
  return [
    { from: close.from, to: close.to, insert: newClose },
    { from: open.from, to: open.to, insert: newOpen }
  ];
}

export function deleteDelimChanges(pair: DelimPair): Change[] {
  return deletePairChanges(pair.open, pair.close);
}

export function changeDelimChanges(pair: DelimPair, target: string): Change[] | null {
  const resolved = resolveDelimTarget(target);
  if (!resolved) return null;
  const { open, close } = resolved;
  if (!open && !close) return deleteDelimChanges(pair);
  const normOpen = normalizeModDelim(pair.openMod, open);
  const normClose = normalizeModDelim(pair.closeMod || corrMod(pair.openMod, 'close'), close);
  return replacePairChanges(pair.open, pair.close, normOpen, normClose);
}

function normalizeModDelim(mod: string, delim: string): string {
  if (!delim) return '';
  if (!mod) return delim;
  // \left( / \right) — no space before simple delims; space before \commands
  if (delim.startsWith('\\')) return `${mod} ${delim}`;
  return `${mod}${delim}`;
}

/** Default vimtex toggle list: bare ↔ `\left`/`\right`. */
const TOGGLE_MODS: Array<[string, string]> = [
  ['', ''],
  ['\\left', '\\right']
];

export function toggleDelimModChanges(pair: DelimPair, reverse = false): Change[] {
  const list = TOGGLE_MODS;
  const n = list.length;
  let idx = list.findIndex(([om]) => om === pair.openMod);
  if (idx < 0) idx = pair.openMod ? 1 : 0;
  const next = ((idx + (reverse ? -1 : 1)) % n + n) % n;
  const [om, cm] = list[next];
  const closeName = corrClose(pair.name) || '';
  return replacePairChanges(
    pair.open,
    pair.close,
    normalizeModDelim(om, pair.name),
    normalizeModDelim(cm, closeName)
  );
}

export function deleteCmdChanges(cmd: CmdSpan): Change[] {
  if (cmd.argOpen && cmd.argClose) {
    return [
      { from: cmd.argClose.from, to: cmd.argClose.to, insert: '' },
      { from: cmd.nameSpan.from, to: cmd.argOpen.to, insert: '' }
    ];
  }
  return [{ from: cmd.nameSpan.from, to: cmd.nameSpan.to, insert: '' }];
}

export function changeCmdChanges(cmd: CmdSpan, newName: string): Change[] | null {
  const name = newName.trim().replace(/^\\/, '');
  if (!name) return null;
  return [{ from: cmd.nameSpan.from, to: cmd.nameSpan.to, insert: '\\' + name }];
}

export function toggleCmdStarChanges(cmd: CmdSpan): Change[] | null {
  const raw = cmd.name.slice(1); // without \
  if (!raw) return null;
  const next = raw.endsWith('*') ? raw.slice(0, -1) : raw + '*';
  return [{ from: cmd.nameSpan.from, to: cmd.nameSpan.to, insert: '\\' + next }];
}

export function deleteEnvChanges(env: EnvPair): Change[] {
  return deletePairChanges(env.open, env.close);
}

export function changeEnvChanges(env: EnvPair, newName: string): Change[] | null {
  const n = newName.trim();
  if (!n) return null;
  const special: Record<string, [string, string]> = {
    $: ['$', '$'],
    $$: ['$$', '$$'],
    '\\(': ['\\(', '\\)'],
    '\\[': ['\\[', '\\]'],
    '(': ['\\(', '\\)'],
    '[': ['\\[', '\\]']
  };
  if (special[n]) {
    const [o, c] = special[n];
    return replacePairChanges(env.open, env.close, o, c);
  }
  if (env.kind === 'begin') {
    return replacePairChanges(env.open, env.close, `\\begin{${n}}`, `\\end{${n}}`);
  }
  return replacePairChanges(env.open, env.close, `\\begin{${n}}`, `\\end{${n}}`);
}

export function toggleEnvStarChanges(env: EnvPair): Change[] | null {
  if (env.kind !== 'begin') return null;
  const n = env.name.endsWith('*') ? env.name.slice(0, -1) : env.name + '*';
  return replacePairChanges(env.open, env.close, `\\begin{${n}}`, `\\end{${n}}`);
}

export function toggleMathEnvChanges(env: EnvPair): Change[] | null {
  // $ ↔ \[ \]  (vimtex default map)
  if (env.kind === 'dollar') {
    return replacePairChanges(env.open, env.close, '\\[', '\\]');
  }
  if (env.kind === 'bracket' || env.kind === 'ddollar') {
    return replacePairChanges(env.open, env.close, '$', '$');
  }
  if (env.kind === 'paren') {
    return replacePairChanges(env.open, env.close, '\\[', '\\]');
  }
  if (env.kind === 'begin') {
    return replacePairChanges(env.open, env.close, '$', '$');
  }
  return null;
}

/** Apply changes to a string (for tests). Later offsets must be applied from end to start. */
export function applyChanges(text: string, changes: Change[]): string {
  const sorted = [...changes].sort((a, b) => b.from - a.from);
  let out = text;
  for (const ch of sorted) {
    out = out.slice(0, ch.from) + ch.insert + out.slice(ch.to);
  }
  return out;
}
