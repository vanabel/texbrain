import { EditorState, Compartment, Prec, type Extension } from '@codemirror/state';
import { EditorView, lineNumbers, highlightActiveLine, highlightActiveLineGutter, drawSelection, dropCursor, rectangularSelection, crosshairCursor, keymap } from '@codemirror/view';
import { defaultKeymap as _defaultKeymap, history, historyKeymap, indentSelection, indentWithTab } from '@codemirror/commands';

// filter out Mod-/ (toggleComment), reserved for the snippet picker
const defaultKeymap = _defaultKeymap.filter(k => k.key !== 'Mod-/');

import { codeFolding, foldable, foldAll, foldEffect, foldGutter, foldKeymap, foldedRanges, bracketMatching, indentOnInput, unfoldAll, unfoldEffect } from '@codemirror/language';
import { acceptCompletion, clearSnippet, closeBrackets, closeBracketsKeymap, closeCompletion, nextSnippetField, prevSnippetField, selectedCompletion, snippet, snippetKeymap } from '@codemirror/autocomplete';
import { searchKeymap, highlightSelectionMatches } from '@codemirror/search';
import { bibAlignChanges, latexFolding, latexLanguage } from './latex-language';
import { jumpEnvironment, jumpParagraph, jumpSection, jumpSentence } from './vim-motions';
import { darkEditorTheme, lightEditorTheme, darkHighlight, lightHighlight } from './theme';
import { tabKeymap } from './keybindings';
import { hasMatchingEnd, latexAutocomplete } from './autocomplete';
import { latexLintGutter } from './latex-lint';
import { snippetFieldKeys } from './key-conflicts';
import { expandVimtexImap } from './vimtex-imaps';
import {
  braceTextObject,
  changeCmdChanges,
  changeDelimChanges,
  changeEnvChanges,
  closeTokenBefore,
  deleteCmdChanges,
  deleteDelimChanges,
  deleteEnvChanges,
  delimTextObject,
  envTextObject,
  findSurroundingCmd,
  findSurroundingDelim,
  findSurroundingEnv,
  findSurroundingMathEnv,
  parenTextObject,
  toggleCmdStarChanges,
  toggleDelimModChanges,
  toggleEnvStarChanges,
  toggleMathEnvChanges,
  type Change as SurroundChange,
  type TextObjectRange
} from './vimtex-surround';
import { CodeMirror, getCM, Vim, vim } from '@replit/codemirror-vim';

export interface EditorConfig {
  doc: string;
  parent: HTMLElement;
  dark: boolean;
  onUpdate?: (content: string) => void;
  // pass the result of yCollab(...) here to enable collaborative editing
  collab?: Extension;
  /** Extra CodeMirror extensions (e.g. Cmd/Ctrl+click reference follow). */
  extraExtensions?: Extension[];
  /** Vim normal/insert mode. Snippet keys move when they clash with Vim. */
  vimMode?: boolean;
}

const themeCompartment = new Compartment();
const behaviorCompartment = new Compartment();
/** Avoid reconfigure when `$preferences` updates but vimMode is unchanged (wipes `gv` state). */
const appliedVimMode = new WeakMap<EditorView, boolean>();

let vimSave: ((view: EditorView) => void) | null = null;

/** `:w` only runs if CodeMirror.commands.save is set; the stock adapter leaves it empty. */
export function setVimSaveHandler(handler: ((view: EditorView) => void) | null) {
  vimSave = handler;
}

CodeMirror.commands.save = (cm: { cm6?: EditorView }) => {
  if (cm?.cm6) vimSave?.(cm.cm6);
};

/** Vim `=` indents, then lines up `=` inside any BibTeX entry the motion touched. */
CodeMirror.commands.indentAuto = (cm: { cm6?: EditorView }) => {
  const view = cm?.cm6;
  if (!view) return;
  const selected = new Set<number>();
  for (const range of view.state.selection.ranges) {
    const doc = view.state.doc;
    const start = doc.lineAt(range.from).number;
    const end = doc.lineAt(range.to > range.from ? range.to - 1 : range.from).number;
    for (let n = start; n <= end; n++) selected.add(n);
  }
  indentSelection(view);
  const changes = bibAlignChanges(view.state.doc, selected);
  if (changes.length) view.dispatch({ changes });
};

type FoldRange = { from: number; to: number };

function foldRangeAtCursor(view: EditorView): FoldRange | null {
  const pos = view.state.selection.main.head;
  const cursorLine = view.state.doc.lineAt(pos);
  for (let n = cursorLine.number; n >= 1; n--) {
    const line = view.state.doc.line(n);
    const range = foldable(view.state, line.from, line.to);
    if (!range) continue;
    const startsHere = view.state.doc.lineAt(range.from).number === cursorLine.number;
    if (range.to > pos && (range.from <= pos || startsHere)) return range;
  }
  return null;
}

function foldedAtCursor(view: EditorView): FoldRange | null {
  const pos = view.state.selection.main.head;
  const cursorLine = view.state.doc.lineAt(pos);
  const hits: FoldRange[] = [];
  foldedRanges(view.state).between(0, view.state.doc.length, (from, to) => {
    if (to <= pos) return;
    const startsHere = view.state.doc.lineAt(from).number === cursorLine.number;
    if (from <= pos || startsHere) hits.push({ from, to });
  });
  let best: FoldRange | null = null;
  for (const range of hits) {
    if (!best || range.from > best.from) best = range;
  }
  return best;
}

function vimEditor(cm: { cm6?: EditorView }): EditorView | null {
  return cm.cm6 ?? null;
}

const foldFlag = globalThis as { __texbrainVimFolds?: boolean };
if (!foldFlag.__texbrainVimFolds) {
  foldFlag.__texbrainVimFolds = true;
  Vim.defineAction('texbrainToggleFold', (cm) => {
    const view = vimEditor(cm as { cm6?: EditorView });
    if (!view) return;
    const open = foldedAtCursor(view);
    if (open) view.dispatch({ effects: unfoldEffect.of(open) });
    else {
      const range = foldRangeAtCursor(view);
      if (range) view.dispatch({ effects: foldEffect.of(range) });
    }
  });
  Vim.defineAction('texbrainCloseFold', (cm) => {
    const view = vimEditor(cm as { cm6?: EditorView });
    const range = view && foldRangeAtCursor(view);
    if (view && range) view.dispatch({ effects: foldEffect.of(range) });
  });
  Vim.defineAction('texbrainOpenFold', (cm) => {
    const view = vimEditor(cm as { cm6?: EditorView });
    const open = view && foldedAtCursor(view);
    if (view && open) view.dispatch({ effects: unfoldEffect.of(open) });
  });
  Vim.defineAction('texbrainFoldAll', (cm) => {
    const view = vimEditor(cm as { cm6?: EditorView });
    if (view) foldAll(view);
  });
  Vim.defineAction('texbrainUnfoldAll', (cm) => {
    const view = vimEditor(cm as { cm6?: EditorView });
    if (view) unfoldAll(view);
  });
  Vim.mapCommand('za', 'action', 'texbrainToggleFold', {}, {});
  Vim.mapCommand('zc', 'action', 'texbrainCloseFold', {}, {});
  Vim.mapCommand('zo', 'action', 'texbrainOpenFold', {}, {});
  Vim.mapCommand('zM', 'action', 'texbrainFoldAll', {}, {});
  Vim.mapCommand('zR', 'action', 'texbrainUnfoldAll', {}, {});
}

type MotionCm = {
  getLine(row: number): string;
  firstLine(): number;
  lastLine(): number;
};

function motionLines(cm: MotionCm): string[] {
  const lines: string[] = [];
  for (let i = cm.firstLine(); i <= cm.lastLine(); i++) lines.push(cm.getLine(i) || '');
  return lines;
}

const motionFlag = globalThis as { __texbrainVimMotions?: boolean };
if (!motionFlag.__texbrainVimMotions) {
  motionFlag.__texbrainVimMotions = true;
  const here = (head: { line: number; ch: number }) => ({ line: head.line, ch: head.ch });
  const repeatOf = (args: { repeat?: number }) => args.repeat || 1;
  Vim.defineMotion('texbrainNextSection', (cm, head, args) =>
    jumpSection(motionLines(cm as MotionCm), here(head), true, false, repeatOf(args)));
  Vim.defineMotion('texbrainPrevSection', (cm, head, args) =>
    jumpSection(motionLines(cm as MotionCm), here(head), false, false, repeatOf(args)));
  Vim.defineMotion('texbrainNextSectionEnd', (cm, head, args) =>
    jumpSection(motionLines(cm as MotionCm), here(head), true, true, repeatOf(args)));
  Vim.defineMotion('texbrainPrevSectionEnd', (cm, head, args) =>
    jumpSection(motionLines(cm as MotionCm), here(head), false, true, repeatOf(args)));
  Vim.defineMotion('texbrainNextSentence', (cm, head, args) =>
    jumpSentence(motionLines(cm as MotionCm), here(head), true, repeatOf(args)));
  Vim.defineMotion('texbrainPrevSentence', (cm, head, args) =>
    jumpSentence(motionLines(cm as MotionCm), here(head), false, repeatOf(args)));
  Vim.defineMotion('texbrainNextParagraph', (cm, head, args) =>
    jumpParagraph(motionLines(cm as MotionCm), here(head), true, repeatOf(args)));
  Vim.defineMotion('texbrainPrevParagraph', (cm, head, args) =>
    jumpParagraph(motionLines(cm as MotionCm), here(head), false, repeatOf(args)));
  Vim.defineMotion('texbrainNextBegin', (cm, head, args) =>
    jumpEnvironment(motionLines(cm as MotionCm), here(head), true, true, repeatOf(args)));
  Vim.defineMotion('texbrainPrevBegin', (cm, head, args) =>
    jumpEnvironment(motionLines(cm as MotionCm), here(head), false, true, repeatOf(args)));
  Vim.defineMotion('texbrainNextEnd', (cm, head, args) =>
    jumpEnvironment(motionLines(cm as MotionCm), here(head), true, false, repeatOf(args)));
  Vim.defineMotion('texbrainPrevEnd', (cm, head, args) =>
    jumpEnvironment(motionLines(cm as MotionCm), here(head), false, false, repeatOf(args)));
  const jump = { toJumplist: true };
  Vim.mapCommand(']]', 'motion', 'texbrainNextSection', { ...jump, forward: true }, {});
  Vim.mapCommand('[[', 'motion', 'texbrainPrevSection', { ...jump, forward: false }, {});
  Vim.mapCommand('][', 'motion', 'texbrainNextSectionEnd', { ...jump, forward: true }, {});
  Vim.mapCommand('[]', 'motion', 'texbrainPrevSectionEnd', { ...jump, forward: false }, {});
  Vim.mapCommand(')', 'motion', 'texbrainNextSentence', { ...jump, forward: true }, {});
  Vim.mapCommand('(', 'motion', 'texbrainPrevSentence', { ...jump, forward: false }, {});
  Vim.mapCommand('}', 'motion', 'texbrainNextParagraph', { ...jump, forward: true }, {});
  Vim.mapCommand('{', 'motion', 'texbrainPrevParagraph', { ...jump, forward: false }, {});
  Vim.mapCommand(']m', 'motion', 'texbrainNextBegin', { ...jump, forward: true }, {});
  Vim.mapCommand('[m', 'motion', 'texbrainPrevBegin', { ...jump, forward: false }, {});
  Vim.mapCommand(']M', 'motion', 'texbrainNextEnd', { ...jump, forward: true }, {});
  Vim.mapCommand('[M', 'motion', 'texbrainPrevEnd', { ...jump, forward: false }, {});

  const posOf = (text: string, offset: number) => {
    const lines = text.split('\n');
    let left = offset;
    for (let line = 0; line < lines.length; line++) {
      const len = lines[line].length;
      if (left <= len) return { line, ch: left };
      left -= len + 1;
    }
    const last = Math.max(0, lines.length - 1);
    return { line: last, ch: (lines[last] || '').length };
  };

  const offsetAt = (text: string, line: number, ch: number) => {
    const lines = text.split('\n');
    let off = 0;
    for (let i = 0; i < line && i < lines.length; i++) off += lines[i].length + 1;
    return off + Math.min(ch, (lines[line] || '').length);
  };

  const textObjectMotion =
    (pick: (text: string, pos: number, inner: boolean) => TextObjectRange | null, inner: boolean) =>
    (
      cm: MotionCm & { getValue?: () => string },
      head: { line: number; ch: number }
    ): { line: number; ch: number } | [{ line: number; ch: number }, { line: number; ch: number }] => {
      const text = typeof cm.getValue === 'function' ? cm.getValue() : motionLines(cm).join('\n');
      const pos = offsetAt(text, head.line, head.ch);
      const range = pick(text, pos, inner);
      if (!range) return head;
      // Inclusive end: Vim text objects select through the last character.
      const end = Math.max(range.from, range.to - (range.to > range.from ? 1 : 0));
      return [posOf(text, range.from), posOf(text, end)];
    };

  Vim.defineMotion('texbrainAroundEnv', (cm, head) =>
    textObjectMotion(envTextObject, false)(cm as MotionCm & { getValue?: () => string }, head));
  Vim.defineMotion('texbrainInnerEnv', (cm, head) =>
    textObjectMotion(envTextObject, true)(cm as MotionCm & { getValue?: () => string }, head));
  Vim.defineMotion('texbrainAroundDelim', (cm, head) =>
    textObjectMotion(delimTextObject, false)(cm as MotionCm & { getValue?: () => string }, head));
  Vim.defineMotion('texbrainInnerDelim', (cm, head) =>
    textObjectMotion(delimTextObject, true)(cm as MotionCm & { getValue?: () => string }, head));
  Vim.defineMotion('texbrainAroundParen', (cm, head) =>
    textObjectMotion(parenTextObject, false)(cm as MotionCm & { getValue?: () => string }, head));
  Vim.defineMotion('texbrainInnerParen', (cm, head) =>
    textObjectMotion(parenTextObject, true)(cm as MotionCm & { getValue?: () => string }, head));
  Vim.defineMotion('texbrainAroundBrace', (cm, head) =>
    textObjectMotion(braceTextObject, false)(cm as MotionCm & { getValue?: () => string }, head));
  Vim.defineMotion('texbrainInnerBrace', (cm, head) =>
    textObjectMotion(braceTextObject, true)(cm as MotionCm & { getValue?: () => string }, head));

  // Prefer these over built-in `a<register>` / `i<register>` (e.g. `ab` → `()`).
  Vim.mapCommand('ae', 'motion', 'texbrainAroundEnv', {}, {});
  Vim.mapCommand('ie', 'motion', 'texbrainInnerEnv', {}, {});
  Vim.mapCommand('ad', 'motion', 'texbrainAroundDelim', {}, {});
  Vim.mapCommand('id', 'motion', 'texbrainInnerDelim', {}, {});
  Vim.mapCommand('ab', 'motion', 'texbrainAroundParen', {}, {});
  Vim.mapCommand('ib', 'motion', 'texbrainInnerParen', {}, {});
  Vim.mapCommand('aB', 'motion', 'texbrainAroundBrace', {}, {});
  Vim.mapCommand('iB', 'motion', 'texbrainInnerBrace', {}, {});
}

type VimCm = {
  cm6?: EditorView;
  getCursor(): { line: number; ch: number };
  getValue(): string;
  openDialog?: (
    template: string,
    callback: (value: string) => void,
    options?: { bottom?: boolean; value?: string }
  ) => void;
};

function absOffset(text: string, line: number, ch: number): number {
  const lines = text.split('\n');
  let off = 0;
  for (let i = 0; i < line && i < lines.length; i++) off += lines[i].length + 1;
  return off + Math.min(ch, (lines[line] || '').length);
}

function dispatchSurround(view: EditorView, changes: SurroundChange[]) {
  if (!changes.length) return;
  const sorted = [...changes].sort((a, b) => a.from - b.from);
  view.dispatch({ changes: sorted });
}

const surroundFlag = globalThis as { __texbrainVimSurround?: boolean };
if (!surroundFlag.__texbrainVimSurround) {
  surroundFlag.__texbrainVimSurround = true;

  const withView = (cm: unknown, fn: (view: EditorView, text: string, pos: number) => void) => {
    const view = vimEditor(cm as { cm6?: EditorView });
    if (!view || view.state.readOnly) return;
    const text = view.state.doc.toString();
    const cur = (cm as unknown as VimCm).getCursor();
    fn(view, text, absOffset(text, cur.line, cur.ch));
  };

  const promptChange = (cm: VimCm, label: string, apply: (value: string) => void) => {
    const run = (value: string) => {
      if (value != null) apply(value);
    };
    if (typeof cm.openDialog === 'function') {
      cm.openDialog(`${label} <input type="text"/>`, run, { bottom: true });
    } else {
      const value = window.prompt(label, '');
      if (value != null) run(value);
    }
  };

  Vim.defineAction('texbrainDsd', (cm) => {
    withView(cm, (view, text, pos) => {
      const pair = findSurroundingDelim(text, pos);
      if (pair) dispatchSurround(view, deleteDelimChanges(pair));
    });
  });
  Vim.defineAction('texbrainDsc', (cm) => {
    withView(cm, (view, text, pos) => {
      const cmd = findSurroundingCmd(text, pos);
      if (cmd) dispatchSurround(view, deleteCmdChanges(cmd));
    });
  });
  Vim.defineAction('texbrainDse', (cm) => {
    withView(cm, (view, text, pos) => {
      const env = findSurroundingEnv(text, pos);
      if (env) dispatchSurround(view, deleteEnvChanges(env));
    });
  });
  Vim.defineAction('texbrainDsDollar', (cm) => {
    withView(cm, (view, text, pos) => {
      const env = findSurroundingMathEnv(text, pos);
      if (env) dispatchSurround(view, deleteEnvChanges(env));
    });
  });

  Vim.defineAction('texbrainCsd', (cm) => {
    withView(cm, (view, text, pos) => {
      const pair = findSurroundingDelim(text, pos);
      if (!pair) return;
      promptChange(cm as unknown as VimCm, 'Change surrounding delimiter:', (value) => {
        const changes = changeDelimChanges(pair, value);
        if (changes) dispatchSurround(view, changes);
      });
    });
  });
  Vim.defineAction('texbrainCsc', (cm) => {
    withView(cm, (view, text, pos) => {
      const cmd = findSurroundingCmd(text, pos);
      if (!cmd) return;
      promptChange(cm as unknown as VimCm, 'Change surrounding command:', (value) => {
        const changes = changeCmdChanges(cmd, value);
        if (changes) dispatchSurround(view, changes);
      });
    });
  });
  Vim.defineAction('texbrainCse', (cm) => {
    withView(cm, (view, text, pos) => {
      const env = findSurroundingEnv(text, pos);
      if (!env) return;
      promptChange(cm as unknown as VimCm, 'Change surrounding environment:', (value) => {
        const changes = changeEnvChanges(env, value);
        if (changes) dispatchSurround(view, changes);
      });
    });
  });
  Vim.defineAction('texbrainCsDollar', (cm) => {
    withView(cm, (view, text, pos) => {
      const env = findSurroundingMathEnv(text, pos);
      if (!env) return;
      promptChange(cm as unknown as VimCm, 'Change surrounding math:', (value) => {
        const changes = changeEnvChanges(env, value);
        if (changes) dispatchSurround(view, changes);
      });
    });
  });

  Vim.defineAction('texbrainTsd', (cm) => {
    withView(cm, (view, text, pos) => {
      const pair = findSurroundingDelim(text, pos);
      if (pair) dispatchSurround(view, toggleDelimModChanges(pair, false));
    });
  });
  Vim.defineAction('texbrainTsD', (cm) => {
    withView(cm, (view, text, pos) => {
      const pair = findSurroundingDelim(text, pos);
      if (pair) dispatchSurround(view, toggleDelimModChanges(pair, true));
    });
  });
  Vim.defineAction('texbrainTsc', (cm) => {
    withView(cm, (view, text, pos) => {
      const cmd = findSurroundingCmd(text, pos);
      const changes = cmd && toggleCmdStarChanges(cmd);
      if (changes) dispatchSurround(view, changes);
    });
  });
  Vim.defineAction('texbrainTss', (cm) => {
    withView(cm, (view, text, pos) => {
      const env = findSurroundingEnv(text, pos);
      const changes = env && toggleEnvStarChanges(env);
      if (changes) dispatchSurround(view, changes);
    });
  });
  Vim.defineAction('texbrainTsDollar', (cm) => {
    withView(cm, (view, text, pos) => {
      const env = findSurroundingMathEnv(text, pos);
      const changes = env && toggleMathEnvChanges(env);
      if (changes) dispatchSurround(view, changes);
    });
  });

  const edit = { isEdit: true };
  Vim.mapCommand('dsd', 'action', 'texbrainDsd', {}, edit);
  Vim.mapCommand('dsc', 'action', 'texbrainDsc', {}, edit);
  Vim.mapCommand('dse', 'action', 'texbrainDse', {}, edit);
  Vim.mapCommand('ds$', 'action', 'texbrainDsDollar', {}, edit);
  Vim.mapCommand('csd', 'action', 'texbrainCsd', {}, edit);
  Vim.mapCommand('csc', 'action', 'texbrainCsc', {}, edit);
  Vim.mapCommand('cse', 'action', 'texbrainCse', {}, edit);
  Vim.mapCommand('cs$', 'action', 'texbrainCsDollar', {}, edit);
  Vim.mapCommand('tsd', 'action', 'texbrainTsd', {}, edit);
  Vim.mapCommand('tsD', 'action', 'texbrainTsD', {}, edit);
  Vim.mapCommand('tsc', 'action', 'texbrainTsc', {}, edit);
  Vim.mapCommand('tss', 'action', 'texbrainTss', {}, edit);
  Vim.mapCommand('ts$', 'action', 'texbrainTsDollar', {}, edit);

  /** Insert-mode `]]` — close the nearest open env / delim / brace (vimtex). */
  Vim.defineAction('texbrainDelimClose', (cm) => {
    withView(cm, (view, text, pos) => {
      const token = closeTokenBefore(text, pos);
      if (!token) return;
      view.dispatch({
        changes: { from: pos, to: pos, insert: token },
        selection: { anchor: pos + token.length }
      });
    });
  });
  Vim.mapCommand(']]', 'action', 'texbrainDelimClose', {}, { ...edit, context: 'insert' });
}

function vimInsertMode(view: EditorView): boolean | null {
  const cm = getCM(view);
  if (!cm?.state.vim) return null;
  return cm.state.vim.insertMode;
}

export function editorThemeExtensions(dark: boolean): Extension {
  return dark
    ? [darkEditorTheme, darkHighlight]
    : [lightEditorTheme, lightHighlight];
}

export function setEditorTheme(view: EditorView, dark: boolean) {
  view.dispatch({
    effects: themeCompartment.reconfigure(editorThemeExtensions(dark))
  });
}

const ENV_NAME = /^[A-Za-z*][A-Za-z0-9*]*$/;

/** Enter on `\begin{name}` (cursor may sit just before the auto-closed `}`) inserts `\end`. */
function expandBeginOnEnter(view: EditorView): boolean {
  if (view.state.readOnly || !view.state.selection.main.empty) return false;
  // Vim normal-mode Enter is `j^`. Only expand environments while typing.
  if (vimInsertMode(view) === false) return false;
  const head = view.state.selection.main.head;
  const line = view.state.doc.lineAt(head);
  const before = line.text.slice(0, head - line.from);
  const after = line.text.slice(head - line.from);
  if (!/^\s*\}?\s*$/.test(after)) return false;
  const match = before.match(/^(\s*)\\begin\{([A-Za-z*][A-Za-z0-9*]*)\}?\s*$/);
  if (!match || !ENV_NAME.test(match[2]) || hasMatchingEnd(view.state.doc, line.to, match[2])) return false;
  snippet('\\begin\\{' + match[2] + '\\}\n${}\n\\end\\{' + match[2] + '\\}')(
    view,
    null,
    line.from + match[1].length,
    line.to
  );
  return true;
}

function tabSnippetOrComplete(view: EditorView): boolean {
  if (acceptCompletion(view)) return true;
  if (nextSnippetField(view)) return true;
  const insert = vimInsertMode(view);
  if (insert === null) return false;
  if (insert) return indentWithTab.run?.(view) ?? false;
  return true;
}

function escapeSnippet(view: EditorView): boolean {
  if (closeCompletion(view)) return true;
  if (vimInsertMode(view) !== null) {
    clearSnippet(view);
    return false;
  }
  return clearSnippet(view);
}

function editorBehavior(vimMode: boolean): Extension {
  const fields = snippetFieldKeys(vimMode);
  return [
    vimMode ? vim({ status: true }) : [],
    Prec.high(keymap.of([
      { key: 'Enter', run: expandBeginOnEnter },
      { key: 'Tab', run: tabSnippetOrComplete },
      { key: 'Escape', run: escapeSnippet }
    ])),
    snippetKeymap.of([
      { key: 'Tab', run: tabSnippetOrComplete, shift: prevSnippetField },
      { key: fields.next, run: nextSnippetField },
      { key: fields.prev, run: prevSnippetField },
      { key: 'Escape', run: escapeSnippet }
    ]),
    vimMode ? [] : tabKeymap
  ];
}

export function setEditorBehavior(view: EditorView, vimMode: boolean) {
  if (appliedVimMode.get(view) === vimMode) return;
  appliedVimMode.set(view, vimMode);
  view.dispatch({
    effects: behaviorCompartment.reconfigure(editorBehavior(vimMode))
  });
}

/** Expand display math and environments so the cursor lands inside the pair. */
function autoCloseLatex(): Extension {
  return EditorView.inputHandler.of((view, from, to, text) => {
    if (from !== to || view.state.readOnly || text.length !== 1) return false;
    const doc = view.state.doc;
    if (expandVimtexImap(view, from, to, text)) return true;

    if (text === '[' || text === '(' || text === '$') {
      const prev = doc.sliceString(Math.max(0, from - 2), from);
      const escaped = prev.endsWith('\\\\');
      if (text === '[' && prev.endsWith('\\') && !escaped) {
        snippet('[\n${}\n\\]')(view, null, from, to);
        return true;
      }
      if (text === '(' && prev.endsWith('\\') && !escaped) {
        snippet('(${}\\)')(view, null, from, to);
        return true;
      }
      if (text === '$' && prev.endsWith('$') && !prev.endsWith('$$')) {
        snippet('$\n${}\n$$')(view, null, from, to);
        return true;
      }
      return false;
    }

    if (text === '}') {
      const before = doc.sliceString(Math.max(0, from - 120), from);
      const begun = before.match(/\\begin\{([A-Za-z*][A-Za-z0-9*]*)\s*$/);
      if (!begun || !ENV_NAME.test(begun[1])) return false;
      const selected = selectedCompletion(view.state);
      if (
        selected &&
        selected.label.startsWith(begun[1]) &&
        selected.label.length > begun[1].length &&
        acceptCompletion(view)
      ) {
        return true;
      }
      if (hasMatchingEnd(doc, to, begun[1])) return false;
      const end = doc.sliceString(to, to + 1) === '}' ? to + 1 : to;
      snippet('\\}\n${}\n\\end\\{' + begun[1] + '\\}')(view, null, from, end);
      return true;
    }

    if (text === '\n') {
      const line = doc.lineAt(from);
      if (from < line.to && line.text.slice(from - line.from).trim() !== '') return false;
      const match = line.text.match(/^(\s*)\\begin\{([A-Za-z*][A-Za-z0-9*]*)\}\s*$/);
      if (!match || !ENV_NAME.test(match[2]) || hasMatchingEnd(doc, line.to, match[2])) return false;
      snippet('\n${}\n\\end\\{' + match[2] + '\\}')(view, null, from, to);
      return true;
    }

    return false;
  });
}

export function createEditor(config: EditorConfig): EditorView {
  const updateListener = EditorView.updateListener.of((update) => {
    if (update.docChanged && config.onUpdate) {
      config.onUpdate(update.state.doc.toString());
    }
  });

  const extensions: Extension[] = [
    lineNumbers(),
    highlightActiveLineGutter(),
  ];

  // history only in solo mode; yCollab provides its own undo manager
  if (!config.collab) {
    extensions.push(history());
  }

  extensions.push(
    foldGutter(),
    codeFolding({ placeholderText: '====' }),
    drawSelection(),
    dropCursor(),
    EditorState.allowMultipleSelections.of(true),
    indentOnInput(),
    bracketMatching(),
    Prec.high(autoCloseLatex()),
    behaviorCompartment.of(editorBehavior(config.vimMode ?? false)),
    closeBrackets(),
    rectangularSelection(),
    crosshairCursor(),
    highlightActiveLine(),
    highlightSelectionMatches(),
    EditorView.lineWrapping,
    EditorState.tabSize.of(2),
  );

  // collab extension (yCollab) includes remote cursors and undo keybindings
  if (config.collab) {
    extensions.push(
      config.collab,
      keymap.of([
        ...closeBracketsKeymap,
        ...defaultKeymap,
        ...searchKeymap,
        ...foldKeymap
      ])
    );
  } else {
    extensions.push(
      keymap.of([
        ...closeBracketsKeymap,
        ...defaultKeymap,
        ...searchKeymap,
        ...historyKeymap,
        ...foldKeymap
      ])
    );
  }

  extensions.push(
    latexLanguage,
    latexFolding,
    themeCompartment.of(editorThemeExtensions(config.dark)),
    latexAutocomplete,
    latexLintGutter(),
    updateListener
  );

  if (config.extraExtensions?.length) {
    extensions.push(...config.extraExtensions);
  }

  const state = EditorState.create({
    doc: config.doc,
    extensions
  });

  const view = new EditorView({ state, parent: config.parent });
  appliedVimMode.set(view, config.vimMode ?? false);
  return view;
}

export function replaceEditorContent(view: EditorView, content: string) {
  view.dispatch({
    changes: { from: 0, to: view.state.doc.length, insert: content }
  });
}

export function insertAtCursor(view: EditorView, text: string) {
  const cursor = view.state.selection.main.head;
  const cursorPlaceholder = text.indexOf('|');

  if (cursorPlaceholder !== -1) {
    const before = text.slice(0, cursorPlaceholder);
    const after = text.slice(cursorPlaceholder + 1);
    view.dispatch({
      changes: { from: cursor, insert: before + after },
      selection: { anchor: cursor + before.length }
    });
  } else {
    view.dispatch({
      changes: { from: cursor, insert: text },
      selection: { anchor: cursor + text.length }
    });
  }
  view.focus();
}
