<script lang="ts">
  import { onMount, tick } from 'svelte';
  import { base } from '$app/paths';
  import { browser } from '$app/environment';
  import { get } from 'svelte/store';
  import { sidebarOpen, sidebarPanel, previewOpen, editorOpen, snippetPickerOpen, commandPaletteOpen, projectSearchOpen, compileStatus, compileLog, compileErrors, staticDiagnostics, pdfStale, previewTab, addToast } from '$lib/stores/app';
  import { files, activeFile, activeFileId, updateFileContent, projectHandle, projectTree, entryPoint, openFileTab } from '$lib/project/store';
  import {
    handleOpenFile,
    handleSaveFile,
    handleSaveFileAs,
    handleDroppedFiles,
    handleOpenDirectory,
    handleNewProject,
    cloneProject,
    loadBundledBibtexExample,
    refreshProjectTree,
    handlePickDownloadDirectory,
    handleClearDownloadDirectory
  } from '$lib/project/manager';
  import { downloadDirHandle, downloadDirName, loadDownloadDirFromIdb } from '$lib/fs/download-dir';
  import { insertAtCursor, createEditor, replaceEditorContent, setEditorTheme, setEditorBehavior, setVimSaveHandler } from '$lib/editor/setup';
  import { snippetFieldKeys } from '$lib/editor/key-conflicts';
  import { preferences } from '$lib/stores/preferences';
  import { insertCitationKey, insertEquationNumber, insertLabelRef } from '$lib/editor/citation-insert';
  import {
    getMergedProjectTextMap,
    getProjectTexPaths,
    recomputeProjectSourcesNow,
    scheduleRecomputeProjectSources,
    setDiskBibFiles,
    setDiskTexFiles
  } from '$lib/editor/project-sources';
  import { referenceFollowExtension } from '$lib/editor/reference-follow';
  import { applyEditorDiagnostics } from '$lib/editor/latex-lint';
  import {
    findReferenceDefinition,
    resolveProjectRelativePath,
    type ReferenceLink
  } from '$lib/tex/reference-links';
  import { parseCompileLog, firstFatalError } from '$lib/compiler/parse-log';
  import { loadDiskBibFiles } from '$lib/project/bib-file-map';
  import { loadDiskTexFiles } from '$lib/project/tex-file-map';
  import { EditorView } from '@codemirror/view';
  import { EditorSelection } from '@codemirror/state';
  import type { Snippet as SnippetDef } from '$lib/snippets/index';
  import type { CompileEngine } from '$lib/compiler/busytex-bibtex';
  import { resolveCompileMainFile, type CompileMainMode } from '$lib/compiler/compile-main';
  import { compilableMainForSwuthesisSetup } from '$lib/project/entry-tex';
  import { compileRootDirOf, sliceProjectToCompileRoot } from '$lib/compiler/compile-root';
  import { yCollab } from 'y-codemirror.next';
  import { collabActive, collabPanelOpen, collabPeers, collabConnected, collabRoom, pendingJoin, collabUserName } from '$lib/collab/store';
  import { createRoom, joinRoom, leaveRoom, getYTextWithUndo, getAwareness, setCurrentFile, getSharedFileList, getSharedEntryPoint, getSharedHostCurrentFile, getRemotePeerCurrentFiles, waitForSharedFileList, observeSharedFileList, isHost, requestCompile, setCompileStatus, setCompileResult, observeCompileState, readCompileState, collectFilesFromYjs, collectBinariesFromYjs, readJoinFromSearch, clearJoinParamsFromUrl } from '$lib/collab/provider';
  import { gitPanelOpen, gitEnabled, gitChangeCount, getEffectiveGitCorsProxy } from '$lib/git/store';
  import {
    initFs as gitInitFs, initRepo as gitInitRepo, syncFilesToGit,
    writeFileToGit, checkAndLoadGit, refreshGitState,
    readAllFilesFromGit, stageAll as gitStageAll, commit as gitCommit
  } from '$lib/git/load-engine';

  import Logo from '$lib/ui/Logo.svelte';
  import LanguageSwitch from '$lib/ui/LanguageSwitch.svelte';
  import ThemeToggle from '$lib/ui/ThemeToggle.svelte';
  import { theme, toggleTheme } from '$lib/stores/theme';
  import { locale } from '$lib/i18n/locale';
  import { editorUi, expandEditorTemplate } from '$lib/i18n/editor-ui';
  import TabBar from '$lib/ui/TabBar.svelte';
  import Sidebar from '$lib/ui/Sidebar.svelte';
  import StatusBar from '$lib/ui/StatusBar.svelte';
  import Resizer from '$lib/ui/Resizer.svelte';
  import CommandPalette from '$lib/ui/CommandPalette.svelte';
  import SnippetPicker from '$lib/ui/SnippetPicker.svelte';
  import EntryPointPicker from '$lib/ui/EntryPointPicker.svelte';
  import ProjectSearchPanel from '$lib/ui/ProjectSearchPanel.svelte';
  import type PdfViewerComponent from '$lib/ui/PdfViewer.svelte';
  import type DrawioEditorComponent from '$lib/ui/DrawioEditor.svelte';
  import { TEXBRAIN_GITHUB_CLONE_URL } from '$lib/constants/texbrain-repo';
  import {
    SWUTHESIS_DEFAULT_BRANCH,
    SWUTHESIS_GITHUB_CLONE_URL,
    isSwuthesisGithubUrl
  } from '$lib/constants/swuthesis-repo';
  import {
    TEXBRAIN_ELEGANTBOOK_DEFAULT_PROJECT_NAME,
    TEXBRAIN_ELEGANTBOOK_GITHUB_CLONE_URL
  } from '$lib/constants/elegantbook-repo';
  import { readTextAtProjectPath, writeTextAtProjectPath } from '$lib/fs/project-path';
  import type { PdfSyncObject } from '$lib/synctex/parse-synctex';
  import {
    parseSynctexFromBytes,
    synctexForward,
    synctexInverse,
    refineSynctexLine,
    columnOnSourceLine,
    resolveSynctexProjectPath
  } from '$lib/synctex/query';

  let editorView: EditorView | null = null;
  setVimSaveHandler((view) => {
    const file = get(activeFile);
    if (!file) return;
    updateFileContent(file.id, view.state.doc.toString());
    void handleSaveFile();
  });
  let pdfData: Uint8Array | undefined = undefined;
  let bblFile: { path: string; content: string } | undefined = undefined;
  let pdfViewer: PdfViewerComponent | undefined;
  let compiling = false;
  /** True while BusyTeX worker/WASM is loading before actual TeX run (compile button shows dedicated label). */
  let busytexWarming = false;
  let compileStuckTimer = 0;
  let compileSteps: string[] = [];
  $: E = editorUi[$locale];

  function uiMsg() {
    return editorUi[get(locale)];
  }

  let compileEngine: CompileEngine = 'xelatex';
  let compileMainMode: CompileMainMode = 'active-tab';
  let showEngineHelp = false;
  let enginePickerEl: HTMLElement | null = null;
  let currentCompileTarget = '';
  let pdfPageCount = 1;
  /** Parsed SyncTeX for the last successful local compile (inverse / forward). */
  let synctexModel: PdfSyncObject | undefined;
  /** Paths / root from the last compile (synctex Input: paths are compile-root-relative). */
  let lastCompileRootDir = '';
  let lastCompileMainFile = '';
  let lastCompileTexPaths: string[] = [];

  /**
   * PDF → TeX 只在「这次 PDF 对应的文档」里匹配：
   * 编译主文件由「入口文件 / 当前标签页」决定，逆搜索也只回到那棵文件树。
   */
  function texPathsForSynctexMatch(): string[] {
    const set = new Set<string>();
    const add = (p: string | undefined) => {
      const n = (p || '').trim().replace(/\\/g, '/');
      if (n && /\.(tex|ltx)$/i.test(n)) set.add(n);
    };
    for (const p of lastCompileTexPaths) add(p);
    add(lastCompileMainFile);
    add(currentCompileTarget);
    if (set.size) return [...set];
    // 尚未成功编译过时，才退回整个工程
    for (const p of getProjectTexPaths()) add(p);
    for (const t of get(files)) {
      if (/\.(tex|ltx)$/i.test(t.name)) add(t.path || t.name);
    }
    return [...set];
  }
  $: synctexStatusLine = pdfData
    ? synctexModel
      ? `${E.statusBarSynctexPdfToSource} · ${E.statusBarSynctexEditorToPdf}`
      : E.statusBarSynctexEditorToPdf
    : '';
  $: synctexStatusTitle = E.ttStatusBarSynctex;
  $: refsStatusLine =
    $sidebarOpen && $sidebarPanel === 'references' ? E.statusBarRefsClick : '';
  $: refsStatusTitle = E.ttStatusBarRefs;

  $: displayErrors = [
    ...$compileErrors.filter((e) => e.type === 'error'),
    ...$staticDiagnostics.filter((d) => d.type === 'error')
  ];
  $: displayWarnings = [
    ...$compileErrors.filter((e) => e.type === 'warning'),
    ...$staticDiagnostics.filter((d) => d.type === 'warning')
  ];
  $: firstFatal = firstFatalError($compileErrors);
  $: structuredLogItems = [
    ...displayErrors.map((d) => ({
      ...d,
      kind: 'error' as const,
      source: 'source' in d ? d.source : ('compiler' as const)
    })),
    ...displayWarnings.map((d) => ({
      ...d,
      kind: 'warning' as const,
      source: 'source' in d ? d.source : ('compiler' as const)
    }))
  ];

  function isSameDiag(
    a: { message?: string; line?: number; file?: string } | null | undefined,
    b: { message?: string; line?: number; file?: string } | null | undefined
  ): boolean {
    if (!a || !b) return false;
    return (
      a.message === b.message &&
      a.line === b.line &&
      (a.file || '') === (b.file || '')
    );
  }

  $: if (editorView) {
    const path = $activeFile?.path || $activeFile?.name || null;
    applyEditorDiagnostics(editorView, path, $staticDiagnostics, $compileErrors);
  }
  let drawioEditor: DrawioEditorComponent | undefined;
  let pdfViewerLoaded = false;
  let gitPanelLoaded = false;
  let collabPanelLoaded = false;

  function isDrawioFile(name: string): boolean {
    return name.toLowerCase().endsWith('.drawio');
  }

  $: activeIsDrawio = $activeFile ? isDrawioFile($activeFile.name) : false;

  async function handleDrawioSave(xml: string) {
    if (!$activeFile) return;
    updateFileContent($activeFile.id, xml);
    await handleSaveFile();
  }

  async function handleDrawioExport(data: string, format: string) {
    if (!$activeFile) { addToast(uiMsg().toastExportNoFile, 'error'); return; }
    const handle = get(projectHandle);
    if (!handle) { addToast(uiMsg().toastExportNoProject, 'error'); return; }

    const baseName = $activeFile.name.replace(/\.drawio$/i, '');
    const ext = format === 'svg' ? '.svg' : '.png';
    const exportName = baseName + ext;

    try {
      const parts = $activeFile.path.split('/');
      parts.pop();
      let dirHandle: FileSystemDirectoryHandle = handle;
      for (const part of parts) {
        if (part) dirHandle = await dirHandle.getDirectoryHandle(part);
      }

      const fileHandle = await dirHandle.getFileHandle(exportName, { create: true });
      const writable = await fileHandle.createWritable();

      if (format === 'png') {
        const raw = data;
        const base64 = raw.includes(',') ? raw.split(',')[1] : raw;
        const binary = atob(base64);
        const bytes = new Uint8Array(binary.length);
        for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
        await writable.write(bytes);
      } else {
        await writable.write(data);
      }
      await writable.close();
      addToast(expandEditorTemplate(uiMsg().toastExported, { name: exportName }), 'success', 1500);
    } catch (err: any) {
      addToast(expandEditorTemplate(uiMsg().toastExportFailed, { msg: err.message }), 'error');
    }
  }

  // multi-file document structure for synctex-like scrolling
  let includeOrder: { path: string; lines: number }[] = [];
  let totalDocLines = 0;

  let cursorLine = 1;
  let cursorCol = 1;
  let charCount = 0;
  let wordCount = 0;

  let editorWidth = 50;
  let windowWidth = 1200;
  let editorAreaEl: HTMLDivElement | null = null;
  /** Side-by-side editor and PDF need about this much workspace width; narrower stacks them. */
  const STACK_BELOW = 900;
  const SIDEBAR_W = 240;
  let lastActiveFileId: string | null = null;
  let editorContainer: HTMLDivElement | null = null;

  let showCloneForm = false;
  let cloneUrl = '';
  let cloneName = '';
  /** Git branch or tag; empty = remote default. Used for full clone and GitHub zip (examples/). */
  let cloneBranch = '';
  let cloning = false;
  /** When true, GitHub URLs fetch only `examples/` via zip (not a full git clone). */
  let cloneExamplesOnly = false;
  let loadingBundledExample = false;

  $: isMobile = windowWidth < 900;
  $: workspaceWidth = Math.max(0, windowWidth - ($sidebarOpen && !isMobile ? SIDEBAR_W : 0));
  $: stackLayout = $preferences.splitVertical ?? workspaceWidth < STACK_BELOW;
  $: splitLayout = $previewOpen && $editorOpen;
  $: editorPaneStyle = splitLayout ? `flex:0 0 ${editorWidth}%` : '';
  $: previewPaneStyle = splitLayout ? `flex:0 0 ${100 - editorWidth}%` : '';
  $: alignChrome = splitLayout && !stackLayout;

  $: if (editorView) {
    $previewOpen;
    $editorOpen;
    isMobile;
    stackLayout;
    void tick().then(() => editorView?.requestMeasure());
  }

  function togglePreview() {
    if (!get(editorOpen) && get(previewOpen)) {
      editorOpen.set(true);
      previewOpen.set(false);
      return;
    }
    previewOpen.update((v) => !v);
    if (!get(previewOpen)) editorOpen.set(true);
  }

  function toggleEditorPane() {
    if (!get(editorOpen) && get(previewOpen)) {
      editorOpen.set(true);
      return;
    }
    editorOpen.set(false);
    previewOpen.set(true);
  }

  function followReferenceLink(link: ReferenceLink, _view: EditorView) {
    void (async () => {
      if (link.kind === 'url') {
        try {
          window.open(link.key, '_blank', 'noopener,noreferrer');
        } catch {
          /* ignore */
        }
        return;
      }

      const map = getMergedProjectTextMap();
      const af = get(activeFile);
      const origin = (af?.path || af?.name || '').replace(/\\/g, '/');

      if (link.kind === 'file' || link.kind === 'asset') {
        const prefer =
          link.kind === 'file'
            ? ['.tex', '.ltx']
            : ['.png', '.jpg', '.jpeg', '.pdf', '.eps', '.svg'];
        const resolved =
          resolveProjectRelativePath(origin, link.key, map.keys(), {
            preferExtensions: prefer
          }) ||
          resolveProjectRelativePath(origin, link.key, getProjectTexPaths(), {
            preferExtensions: prefer
          });
        if (resolved) {
          await gotoEditorLocation(resolved, 1);
        } else {
          addToast(`Not found: ${link.key}`, 'info', 2000);
        }
        return;
      }

      const kind = link.kind === 'cite' ? 'cite' : 'label';
      for (const [path, source] of map) {
        if (kind === 'cite' && !/\.(bib|bbl)$/i.test(path)) continue;
        if (kind === 'label' && !/\.(tex|ltx)$/i.test(path)) continue;
        const def = findReferenceDefinition(source, link.key, kind);
        if (def) {
          await gotoEditorLocation(path, def.line);
          return;
        }
      }
      addToast(`Definition not found: ${link.key}`, 'info', 2000);
    })();
  }

  function editorExtraExtensions() {
    return [referenceFollowExtension(followReferenceLink)];
  }

  function buildEditor() {
    if (!editorContainer) return;
    editorView?.destroy();
    editorView = null;

    const file = get(activeFile);
    if (!file) return;

    const isCollab = get(collabActive);

    try {
      if (isCollab) {
        const data = getYTextWithUndo(file.path);
        const awareness = getAwareness();
        if (data && awareness) {
          const content = data.ytext.toString();
          updateFileContent(file.id, content);

          editorView = createEditor({
            doc: content,
            parent: editorContainer,
            dark: get(theme) !== 'light',
            onUpdate: handleEditorUpdate,
            collab: yCollab(data.ytext, awareness, { undoManager: data.undoManager }),
            extraExtensions: editorExtraExtensions(),
            vimMode: get(preferences).vimMode
          });
          setCurrentFile(file.path);
        }
      } else {
        editorView = createEditor({
          doc: file.content,
          parent: editorContainer,
          dark: get(theme) !== 'light',
          onUpdate: handleEditorUpdate,
          extraExtensions: editorExtraExtensions(),
          vimMode: get(preferences).vimMode
        });
      }
    } catch (err) {
      console.error('editor build:', err);
    }

    lastActiveFileId = file.id;
  }

  // svelte action: creates codemirror when the element enters the dom
  function initEditor(node: HTMLDivElement) {
    editorContainer = node;
    buildEditor();

    function captureSnippetShortcut(e: KeyboardEvent) {
      if ((e.ctrlKey || e.metaKey) && e.key === '/') {
        e.preventDefault();
        e.stopPropagation();
        snippetPickerOpen.update(v => !v);
      }
    }
    node.addEventListener('keydown', captureSnippetShortcut, true);

    return {
      destroy() {
        node.removeEventListener('keydown', captureSnippetShortcut, true);
        editorView?.destroy();
        editorView = null;
        editorContainer = null;
        lastActiveFileId = null;
      }
    };
  }

  // rebuild editor when active file changes (skip drawio files)
  $: if ($activeFile && $activeFile.id !== lastActiveFileId && editorContainer && !isDrawioFile($activeFile.name)) {
    if (get(collabActive)) {
      buildEditor();
    } else if (editorView) {
      lastActiveFileId = $activeFile.id;
      replaceEditorContent(editorView, $activeFile.content);
    }
  }

  async function collectProjectFiles(): Promise<{
    projectFiles: Map<string, string>;
    binaryFiles: Map<string, ArrayBuffer>;
  }> {
    const projectFiles = new Map<string, string>();
    const binaryFiles = new Map<string, ArrayBuffer>();
    const handle = get(projectHandle);

    if (handle) {
      await readDirRecursive(handle, '', projectFiles, binaryFiles);
    }

    // override with open tab contents (may have unsaved edits), skip non-tex files
    for (const tab of get(files)) {
      if (tab.content && !tab.name.toLowerCase().endsWith('.drawio')) {
        projectFiles.set(tab.path, tab.content);
      }
    }

    const af = get(activeFile);
    if (projectFiles.size === 0 && af) {
      projectFiles.set(af.path || af.name, af.content);
    }

    return { projectFiles, binaryFiles };
  }

  // build a flattened include map for multi-file fraction calculation
  function updateIncludeMap(projectFiles: Map<string, string>, entryPointPath: string) {
    const epContent = projectFiles.get(entryPointPath);
    if (!epContent) { includeOrder = []; totalDocLines = 0; return; }

    const docStart = epContent.indexOf('\\begin{document}');
    const contentPart = docStart >= 0 ? epContent.substring(docStart) : epContent;

    includeOrder = [];
    const visited = new Set<string>();
    const re = /\\(?:input|include)\{([^}]+)\}/g;
    let m;
    while ((m = re.exec(contentPart)) !== null) {
      let name = m[1];
      if (!name.endsWith('.tex')) name += '.tex';
      collectLeafFiles(name, projectFiles, visited);
    }
    totalDocLines = includeOrder.reduce((s, f) => s + f.lines, 0);
  }

  function collectLeafFiles(filePath: string, projectFiles: Map<string, string>, visited: Set<string>) {
    if (visited.has(filePath)) return;
    visited.add(filePath);

    const content = projectFiles.get(filePath);
    if (!content) { includeOrder.push({ path: filePath, lines: 100 }); return; }

    const re = /\\(?:input|include)\{([^}]+)\}/g;
    let m;
    let hasIncludes = false;
    while ((m = re.exec(content)) !== null) {
      hasIncludes = true;
      let name = m[1];
      if (!name.endsWith('.tex')) name += '.tex';
      collectLeafFiles(name, projectFiles, visited);
    }

    if (!hasIncludes) {
      includeOrder.push({ path: filePath, lines: content.split('\n').length });
    }
  }

  // map cursor position to a fraction of the overall document (0-1) for pdf scrolling
  function computeDocumentFraction(): number {
    if (!editorView) return 0.5;

    const pos = editorView.state.selection.main.head;
    const line = editorView.state.doc.lineAt(pos);
    const localFraction = line.number / Math.max(1, editorView.state.doc.lines);

    if (includeOrder.length === 0 || totalDocLines === 0) return localFraction;

    const af = get(activeFile);
    if (!af) return localFraction;
    const afPath = af.path || af.name;

    const afName = afPath.replace(/^.*[\\/]/, '');
    const idx = includeOrder.findIndex(inc => {
      const incName = inc.path.replace(/^.*[\\/]/, '');
      return incName === afName || inc.path === afPath;
    });
    if (idx === -1) return localFraction;

    let cumLines = 0;
    for (let i = 0; i < idx; i++) cumLines += includeOrder[i].lines;
    cumLines += Math.round(localFraction * includeOrder[idx].lines);
    return cumLines / totalDocLines;
  }

  async function doCompile(opts?: { forceLocal?: boolean }) {
    const af = get(activeFile);
    if (!af) return;

    // safety valve: force-reset if stuck for >2min (BusyTeX first download can exceed 30s)
    if (compiling) {
      if (compileStuckTimer && Date.now() - compileStuckTimer > 120_000) {
        compiling = false;
        compileStuckTimer = 0;
      } else {
        return;
      }
    }

    const isCollabMode = get(collabActive);
    const forceLocal = opts?.forceLocal === true;

    // non-host in collab: ask host first; fall back to local if alone / host silent
    // (BusyTeX cold start often exceeds 15s — old timeout falsely reported "host did not respond")
    if (isCollabMode && !isHost() && !forceLocal) {
      const peers = get(collabPeers);
      if (peers.length === 0) {
        compileLog.set([`[${ts()}] no collab host online — compiling locally...`]);
      } else {
        compiling = true;
        compileStuckTimer = Date.now();
        compileStatus.set('compiling');
        compileLog.set([`[${ts()}] requesting compilation from host...`]);
        requestCompile();

        const waitMs = 120_000;
        setTimeout(() => {
          if (compiling && get(collabActive) && !isHost()) {
            compiling = false;
            compileStuckTimer = 0;
            compileLog.set([
              `[${ts()}] host did not respond within ${waitMs / 1000}s — compiling locally...`
            ]);
            void doCompile({ forceLocal: true });
          }
        }, waitMs);
        return;
      }
    }

    let latexEngineMod: typeof import('$lib/compiler/latex-engine') | null = null;

    try {
      compiling = true;
      compileStuckTimer = Date.now();
      compileStatus.set('compiling');
      compileLog.set([`[${ts()}] collecting project...`]);

      if (isCollabMode) {
        setCompileStatus('compiling');
      }

      let projectFiles: Map<string, string>;
      let binaryFiles = new Map<string, ArrayBuffer>();

      if (isCollabMode) {
        // Yjs is authoritative during collab: text + binary deps (images, fonts, …)
        projectFiles = collectFilesFromYjs();
        binaryFiles = collectBinariesFromYjs();
      } else {
        const collected = await collectProjectFiles();
        projectFiles = collected.projectFiles;
        binaryFiles = collected.binaryFiles;
      }

      // Ensure the active tex tab is always present with latest unsaved content.
      const activePathKey = (af.path || af.name).trim();
      if (activePathKey.toLowerCase().endsWith('.tex')) {
        projectFiles.set(activePathKey, af.content);
      }

      let mainFile = resolveCompileMainFile(
        compileMainMode,
        get(entryPoint),
        af.path,
        af.name,
        projectFiles
      );
      const setupRedirect = compilableMainForSwuthesisSetup(mainFile, projectFiles);
      if (setupRedirect && setupRedirect !== mainFile) {
        addToast(
          expandEditorTemplate(uiMsg().toastSwuthesisSetupRedirect, {
            file: mainFile,
            main: setupRedirect
          }),
          'info',
          7000
        );
        mainFile = setupRedirect;
      }
      compileSteps = [
        `[collect] files=${projectFiles.size}, binary=${binaryFiles.size}`,
        `[target] ${mainFile}`,
        `[engine] ${compileEngine}`
      ];
      currentCompileTarget = mainFile;
      lastCompileMainFile = mainFile;
      lastCompileRootDir = compileRootDirOf(mainFile);
      // 只记录本次主文件（入口 / 当前标签）树下的 .tex，不要混入工程里其它文档
      const slicedForSynctex = sliceProjectToCompileRoot(mainFile, projectFiles, binaryFiles);
      const rootPrefix = lastCompileRootDir ? `${lastCompileRootDir}/` : '';
      lastCompileTexPaths = [
        ...new Set(
          [...slicedForSynctex.files.keys()]
            .filter((p) => /\.(tex|ltx)$/i.test(p))
            .map((p) => {
              const rel = p.replace(/\\/g, '/').replace(/^\/+/, '');
              return rootPrefix ? `${rootPrefix}${rel}` : rel;
            })
        )
      ];
      if (mainFile) lastCompileTexPaths = [...new Set([...lastCompileTexPaths, mainFile.replace(/\\/g, '/')])];
      compileLog.set([`[${ts()}] compiling ${mainFile}...`]);

      const [latexMod, busytexMod] = await Promise.all([
        import('$lib/compiler/latex-engine'),
        import('$lib/compiler/busytex-bibtex')
      ]);
      latexEngineMod = latexMod;
      const { compileLaTeX, getTexliveCacheState, setTexliveProgressReporter, setCtanFetchProgressReporter } =
        latexMod;
      const { busytexAssetsAvailable, needsBusyTexForProject, warmupBusyTexForProject } = busytexMod;

      if (compileEngine === 'xelatex') {
        compileLog.update(log => [
          ...log,
          `[${ts()}] [BusyTeX] XeLaTeX pipeline enabled (if browser cache is empty, BusyTeX runtime data may download).`
        ]);
      } else {
        const cacheState = await getTexliveCacheState();
        if (cacheState === 'cold') {
          compileLog.update(log => [
            ...log,
            `[${ts()}] [TeXLive cache] first-time cache build detected for pdfLaTeX; initial download may take longer, later runs should be faster.`
          ]);
        } else if (cacheState === 'warm') {
          compileLog.update(log => [
            ...log,
            `[${ts()}] [TeXLive cache] local cache hit detected for pdfLaTeX.`
          ]);
        } else {
          compileLog.update(log => [
            ...log,
            `[${ts()}] [TeXLive cache] cache state unknown; browser storage might be restricted (e.g. incognito mode).`
          ]);
        }
      }

      if (await busytexAssetsAvailable()) {
        if (needsBusyTexForProject(compileEngine, projectFiles)) {
          busytexWarming = true;
          try {
            compileLog.update(log => [...log, `[${ts()}] ${E.busyTexWarmupLog}`]);
            await warmupBusyTexForProject(compileEngine, projectFiles);
          } finally {
            busytexWarming = false;
          }
        }
      }

      updateIncludeMap(projectFiles, mainFile);

      setTexliveProgressReporter((message: string) => {
        compileLog.update(log => [...log, `[${ts()}] ${message}`]);
      });
      setCtanFetchProgressReporter((message: string) => {
        compileLog.update(log => [...log, `[${ts()}] ${message}`]);
      });
      const result = await Promise.race([
        compileLaTeX(mainFile, projectFiles, binaryFiles, compileEngine, {
          corsProxy: getEffectiveGitCorsProxy()
        }),
        new Promise<never>((_, reject) =>
          setTimeout(() => reject(new Error('compilation timed out after 600s')), 600_000)
        )
      ]);

      const { errors: parsedErrors, cleanedLines } = parseCompileLog(
        result.log || '',
        mainFile
      );
      const parsedSteps = extractCompileSteps(result.log || '');
      compileSteps = parsedSteps.length > 0
        ? parsedSteps
        : [...compileSteps, `[result] exit ${result.status}`];
      compileErrors.set(parsedErrors);

      if (result.status === 0 && result.pdf) {
        const pageMatch = result.log?.match(/\((\d+)\s+pages?,/);
        if (pageMatch) {
          pdfPageCount = parseInt(pageMatch[1], 10);
          pdfViewer?.setPageCount(pdfPageCount);
        }

        let stx = result.synctex;
        if (stx instanceof ArrayBuffer) stx = new Uint8Array(stx);
        synctexModel = stx instanceof Uint8Array && stx.byteLength ? parseSynctexFromBytes(stx) : undefined;

        pdfViewer?.clearPendingScrollTargets();
        let synBox: ReturnType<typeof synctexForward> = null;
        if (synctexModel && editorView) {
          const af = get(activeFile);
          const texPath = ((af?.path || af?.name || '') as string).trim();
          if (texPath.toLowerCase().endsWith('.tex')) {
            const ln = editorView.state.doc.lineAt(editorView.state.selection.main.head).number;
            synBox = synctexForward(synctexModel, texPath, ln, pdfPageCount);
          }
        }
        if (synBox) pdfViewer?.setSynctexScrollTarget(synBox);
        else {
          let compileContext = '';
          if (editorView) {
            const state = editorView.state;
            const pos = state.selection.main.head;
            const line = state.doc.lineAt(pos);
            const startLine = Math.max(1, line.number - 1);
            const endLine = Math.min(state.doc.lines, line.number + 1);
            for (let i = startLine; i <= endLine; i++) {
              compileContext += state.doc.line(i).text + ' ';
            }
            compileContext = compileContext.trim();
          }
          pdfViewer?.setScrollTarget(computeDocumentFraction(), compileContext);
        }

        pdfData = new Uint8Array(result.pdf);
        pdfStale.set(false);
        bblFile = await resolveBblAfterCompile(result.bbl, mainFile);
        await persistBblToProject(bblFile);
        compileStatus.set('success');
        const ctanSuccessNote = (result.log || '')
          .split('\n')
          .filter((l) => /\[TeXbrain\] CTAN auto-fetch:/i.test(l));
        compileLog.set([
          `[${ts()}] compilation successful (${pdfPageCount} pages)`,
          ...ctanSuccessNote,
          ...cleanedLines
        ]);

        previewTab.set(parsedErrors.some((e) => e.type === 'error') ? 'log' : 'preview');

        if (isCollabMode) {
          setCompileResult({ status: 'success', pdf: pdfData, log: cleanedLines, errors: parsedErrors, pageCount: pdfPageCount });
        }
      } else {
        // Keep last successful PDF; mark stale so the user knows it is outdated.
        if (pdfData) pdfStale.set(true);
        synctexModel = undefined;
        bblFile = undefined;
        compileStatus.set('error');
        const ctanNoteLines = (result.log || '')
          .split('\n')
          .filter((l) => /\[TeXbrain\] CTAN auto-fetch:|\[CTAN\]/i.test(l));
        compileLog.set([
          `[${ts()}] compilation failed (status ${result.status})`,
          ...ctanNoteLines,
          ...cleanedLines
        ]);
        previewTab.set('log');

        if (isCollabMode) {
          setCompileResult({ status: 'error', pdf: pdfData ?? null, log: cleanedLines, errors: parsedErrors, pageCount: pdfPageCount });
        }
      }
    } catch (err: any) {
      if (pdfData) pdfStale.set(true);
      synctexModel = undefined;
      bblFile = undefined;
      compileStatus.set('error');
      const errMsg = err?.message || String(err);
      compileLog.update((log) => [...log, `[error] ${errMsg}`]);
      compileSteps = [...compileSteps, `[exception] ${errMsg}`];
      // After NAS/deploy, open tabs may still reference replaced Vite chunks.
      if (
        /dynamically imported module/i.test(errMsg) ||
        (/Failed to fetch/i.test(errMsg) && /_app\/immutable\//i.test(errMsg))
      ) {
        addToast(uiMsg().toastCompileChunkStale, 'warning', 15000);
        compileLog.update((log) => [
          ...log,
          `[${ts()}] tip: hard-refresh (⌘⇧R / Ctrl+Shift+R) then compile again`
        ]);
      }

      if (isCollabMode) {
        setCompileResult({
          status: 'error',
          pdf: pdfData ?? null,
          log: [`[error] ${errMsg}`],
          errors: [{ type: 'error', message: errMsg }],
          pageCount: 0
        });
      }
    } finally {
      latexEngineMod?.setTexliveProgressReporter(null);
      latexEngineMod?.setCtanFetchProgressReporter(null);
      busytexWarming = false;
      compiling = false;
      compileStuckTimer = 0;
    }
  }

  function compilePreview() { doCompile(); }

  function ts() { return new Date().toLocaleTimeString(); }

  function extractCompileSteps(rawLog: string): string[] {
    const steps: string[] = [];
    if (!rawLog) return steps;

    const stepHeaderRe = /^\[([^\]]+)\]\s+exit\s+(-?\d+)\s*$/gm;
    for (const match of rawLog.matchAll(stepHeaderRe)) {
      steps.push(`[${match[1]}] exit ${match[2]}`);
    }
    if (steps.length > 0) return steps;

    const lines = rawLog.split('\n');
    let pendingCmd: string | null = null;
    for (const line of lines) {
      const trimmed = line.trim();
      if (trimmed.startsWith('$ ')) {
        pendingCmd = trimmed.slice(2).trim();
        continue;
      }
      const exitMatch = trimmed.match(/^EXITCODE:\s*(-?\d+)/);
      if (exitMatch && pendingCmd) {
        steps.push(`[${pendingCmd}] exit ${exitMatch[1]}`);
        pendingCmd = null;
      }
    }
    return steps;
  }

  function isStepFailure(step: string): boolean {
    const m = step.match(/\bexit\s+(-?\d+)\b/i);
    if (m) return parseInt(m[1], 10) !== 0;
    return /error|failed|exception/i.test(step);
  }

  function jumpToDiagnostic(err: {
    line?: number;
    file?: string;
  }) {
    if (!err.line) return;
    const file = err.file?.replace(/^\.\//, '');
    if (file) {
      const pool = getProjectTexPaths();
      const match =
        pool.find((p) => p === file || p.endsWith('/' + file) || p.split('/').pop() === file.split('/').pop()) ||
        get(files).find((f) => (f.path || f.name) === file || (f.path || f.name).endsWith('/' + file))
          ?.path;
      if (match) {
        void gotoEditorLocation(match, err.line);
        return;
      }
    }
    gotoEditorLine(err.line);
  }

  async function saveAndCompile() {
    await handleSaveFile();
    doCompile();
  }

  async function readDirRecursive(
    dirHandle: FileSystemDirectoryHandle,
    prefix: string,
    fileMap: Map<string, string>,
    binaryMap?: Map<string, ArrayBuffer>
  ): Promise<void> {
    const textExts = new Set([
      'tex', 'sty', 'cls', 'bib', 'bbl', 'blg', 'bst', 'def', 'cfg', 'fd',
      'dtx', 'ins', 'ltx', 'txt', 'bbx', 'cbx', 'lbx',
      // lstinputlisting / minted 等常引用的源码（此前未收录会导致 MEMFS 中缺文件）
      // 覆盖 swuthesis 类附录常见示例：Matlab(.m)、R(.R)、C++、Python、Wolfram(.wl)/Mathematica(.nb) 等
      'm',
      'r',
      'cpp',
      'cxx',
      'cc',
      'c',
      'h',
      'hpp',
      'java',
      'py',
      'sh',
      'sql',
      'lua',
      'pl',
      'rs',
      'go',
      'wl',
      'wls',
      'nb',
      'ipynb'
    ]);
    const binaryExts = new Set([
      'png', 'jpg', 'jpeg', 'pdf', 'eps', 'mps', 'svg', 'gif', 'bmp', 'webp', 'tif', 'tiff',
      'ps', 'pz', 'gz', 'mp', 'meta',
      'tfm', 'pfb', 'vf', 'map', 'enc', 'otf', 'ttf', 'woff', 'woff2'
    ]);
    /** Skip huge archives that are not compile deps. */
    const skipExts = new Set(['zip', 'tar', '7z', 'rar', 'iso', 'dmg', 'exe', 'dll', 'so', 'dylib']);
    const maxBinaryBytes = 20 * 1024 * 1024;
    for await (const entry of (dirHandle as any).values()) {
      const path = prefix ? `${prefix}/${entry.name}` : entry.name;
      if (entry.kind === 'file') {
        const ext = entry.name.split('.').pop()?.toLowerCase() || '';
        if (textExts.has(ext)) {
          try {
            const file = await entry.getFile();
            const content = await file.text();
            fileMap.set(path, content);
          } catch {}
        } else if (binaryMap && !skipExts.has(ext) && (binaryExts.has(ext) || ext !== '')) {
          try {
            const file = await entry.getFile();
            if (file.size > maxBinaryBytes) continue;
            const data = await file.arrayBuffer();
            binaryMap.set(path, data);
          } catch {}
        }
      } else if (entry.kind === 'directory') {
        if (!entry.name.startsWith('.') && entry.name !== 'node_modules' && entry.name !== '__pycache__') {
          await readDirRecursive(entry, path, fileMap, binaryMap);
        }
      }
    }
  }

  function handleEditorUpdate(content: string) {
    if (!$activeFile) return;
    updateFileContent($activeFile.id, content);
    scheduleRecomputeProjectSources();
    if (pdfData && !$pdfStale) pdfStale.set(true);
    if (editorView) {
      const pos = editorView.state.selection.main.head;
      const line = editorView.state.doc.lineAt(pos);
      cursorLine = line.number;
      cursorCol = pos - line.from + 1;
      charCount = editorView.state.doc.length;
      const text = editorView.state.doc.toString();
      wordCount = text.trim() ? text.trim().split(/\s+/).length : 0;
    }
    scheduleSyncToGit();
  }

  // double-click in editor jumps pdf to approximate cursor position
  function handleEditorDblClick() {
    if (!editorView || !pdfData) return;
    if (synctexModel) {
      const af = get(activeFile);
      const texPath = ((af?.path || af?.name || '') as string).trim();
      if (texPath.toLowerCase().endsWith('.tex')) {
        const ln = editorView.state.doc.lineAt(editorView.state.selection.main.head).number;
        const box = synctexForward(synctexModel, texPath, ln, pdfPageCount);
        if (box) {
          pdfViewer?.scrollToSynctexPdfBox(box);
          return;
        }
      }
    }
    const state = editorView.state;
    const pos = state.selection.main.head;
    const line = state.doc.lineAt(pos);
    const startLine = Math.max(1, line.number - 1);
    const endLine = Math.min(state.doc.lines, line.number + 1);
    let context = '';
    for (let i = startLine; i <= endLine; i++) {
      context += state.doc.line(i).text + ' ';
    }
    const fraction = computeDocumentFraction();
    pdfViewer?.scrollToSourceText(context.trim(), fraction);
  }

  async function texContentAtPath(filePath: string): Promise<string | null> {
    const tab = get(files).find((f) => (f.path || f.name) === filePath);
    if (tab?.content != null) return tab.content;
    const handle = get(projectHandle);
    if (handle) return (await readTextAtProjectPath(handle, filePath)) ?? null;
    return null;
  }

  async function handleSynctexPdfNavigate(e: {
    page: number;
    xPt: number;
    yFromBottomPt: number;
    pageWidthPt: number;
    pageHeightPt: number;
    pdfTextBefore?: string;
    pdfTextAfter?: string;
  }) {
    if (!synctexModel) {
      addToast(uiMsg().toastSynctexUnavailable, 'info', 2200);
      return;
    }
    const inv = synctexInverse(synctexModel, e.page, e.xPt, e.yFromBottomPt);
    if (!inv) {
      addToast(uiMsg().toastSynctexNoMatch, 'info', 2000);
      return;
    }
    // 主文件 = 上次编译时按「入口文件 / 当前标签页」选中的那份；PDF 对应该文档
    const compileMain = lastCompileMainFile || currentCompileTarget;
    const pathPool = texPathsForSynctexMatch();
    let openPath = resolveSynctexProjectPath(inv.synctexPath, pathPool, {
      compileRootDir: lastCompileRootDir,
      compileMainFile: compileMain
    });
    if (!openPath && compileMain) openPath = compileMain;
    if (!openPath) {
      addToast(uiMsg().toastSynctexNoTabMatch, 'info', 2800);
      return;
    }
    let line = inv.line;
    if (!inv.confident && (e.pdfTextBefore || e.pdfTextAfter)) {
      const doc = await texContentAtPath(openPath);
      if (doc) {
        line = refineSynctexLine(doc, line, e.pdfTextBefore ?? '', e.pdfTextAfter ?? '');
      }
    }
    await gotoEditorLocation(openPath, line, {
      columnRatio: inv.columnRatio,
      pdfBefore: e.pdfTextBefore,
      pdfAfter: e.pdfTextAfter
    });
    previewTab.set('preview');
  }

  function handleSnippetInsert(snippet: SnippetDef) {
    if (editorView) insertAtCursor(editorView, snippet.code);
  }

  function gotoEditorLine(
    line: number,
    caret?: { columnRatio: number; pdfBefore?: string; pdfAfter?: string }
  ) {
    if (!editorView) return;
    const ln = Math.max(1, Math.min(line, editorView.state.doc.lines));
    const lineObj = editorView.state.doc.line(ln);
    let pos = lineObj.from;
    if (caret && lineObj.length > 0) {
      const offset = columnOnSourceLine(
        lineObj.text,
        caret.pdfBefore ?? '',
        caret.pdfAfter ?? '',
        caret.columnRatio
      );
      pos = lineObj.from + Math.max(0, Math.min(lineObj.length, offset));
    }
    editorView.dispatch({
      selection: EditorSelection.single(pos),
      effects: EditorView.scrollIntoView(pos, { y: 'start', yMargin: 0 })
    });
    editorView.focus();
  }

  function handleInsertCitation(key: string) {
    if (editorView) insertCitationKey(editorView, key);
  }

  function handleInsertEquation(number: string) {
    if (editorView) insertEquationNumber(editorView, number);
  }

  function handleInsertLabel(key: string) {
    if (editorView) insertLabelRef(editorView, key);
  }

  function handleSearchContentApplied(path: string, content: string) {
    if (pdfData) pdfStale.set(true);
    const af = get(activeFile);
    if (af && (af.path || af.name) === path && editorView) {
      replaceEditorContent(editorView, content);
    }
    scheduleRecomputeProjectSources();
    scheduleSyncToGit();
  }

  let projectDiskKey = '';
  let lastRefsTabSig = '';

  $: {
    const key = $projectHandle?.name ?? '';
    if (key !== projectDiskKey) {
      projectDiskKey = key;
      void refreshProjectDiskSources($projectHandle);
    }
  }

  $: {
    const sig = $files.map((f) => `${f.id}:${f.path}`).join('|');
    if (sig !== lastRefsTabSig) {
      lastRefsTabSig = sig;
      scheduleRecomputeProjectSources(150);
    }
  }

  $: $entryPoint, recomputeProjectSourcesNow();

  async function refreshProjectDiskSources(handle: FileSystemDirectoryHandle | null) {
    const [tex, bib] = await Promise.all([loadDiskTexFiles(handle), loadDiskBibFiles(handle)]);
    setDiskTexFiles(tex);
    setDiskBibFiles(bib);
    recomputeProjectSourcesNow();
  }

  async function gotoEditorLocation(
    filePath: string,
    line: number,
    caret?: { columnRatio: number; pdfBefore?: string; pdfAfter?: string }
  ) {
    const prevId = get(activeFile)?.id;
    const existing = get(files).find((f) => (f.path || f.name) === filePath);
    if (existing) {
      activeFileId.set(existing.id);
    } else {
      const handle = get(projectHandle);
      if (handle) {
        const text = await readTextAtProjectPath(handle, filePath);
        if (text != null) {
          const name = filePath.split('/').pop() || filePath;
          openFileTab(name, text, null, filePath);
        }
      }
    }
    await tick();
    if (get(activeFile)?.id !== prevId) {
      await tick();
      editorView?.requestMeasure();
    }
    gotoEditorLine(line, caret);
  }

  let resizing = false;

  function handleResizeStart() { resizing = true; }
  function handleResizeEnd() { resizing = false; }

  function handleResizeDelta(delta: number) {
    const rect = editorAreaEl?.getBoundingClientRect();
    const span = stackLayout ? rect?.height : rect?.width;
    if (!span) return;
    editorWidth = Math.max(25, Math.min(75, editorWidth + (delta / span) * 100));
  }

  function savePdf() {
    if (!pdfData) return;
    const blob = new Blob([new Uint8Array(pdfData)], { type: 'application/pdf' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    const ep = get(entryPoint);
    const baseName = ep ? ep.replace(/^.*[\\/]/, '').replace(/\.tex$/, '') : 'document';
    a.href = url;
    a.download = baseName + '.pdf';
    a.click();
    URL.revokeObjectURL(url);
  }

  async function copyCompileLog() {
    const text = get(compileLog).join('\n');
    if (!text.trim()) return;
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(text);
      } else {
        const ta = document.createElement('textarea');
        ta.value = text;
        ta.style.position = 'fixed';
        ta.style.opacity = '0';
        document.body.appendChild(ta);
        ta.focus();
        ta.select();
        document.execCommand('copy');
        document.body.removeChild(ta);
      }
      addToast(uiMsg().toastCopyLogSuccess, 'success', 1200);
    } catch (err: any) {
      addToast(expandEditorTemplate(uiMsg().toastCopyLogFailed, { msg: err?.message || String(err) }), 'error');
    }
  }

  async function saveBbl() {
    const downloadableBbl = await getDownloadableBbl();
    if (!downloadableBbl?.content) return;
    const blob = new Blob([downloadableBbl.content], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    const fileName = downloadableBbl.path.replace(/^.*[\\/]/, '') || 'main.bbl';
    a.href = url;
    a.download = fileName;
    a.click();
    URL.revokeObjectURL(url);
  }

  async function getDownloadableBbl(): Promise<{ path: string; content: string } | undefined> {
    if (bblFile?.content) return bblFile;

    const openTabs = get(files);
    const fromTabs = openTabs.find(
      tab => tab.name.toLowerCase().endsWith('.bbl') && !!tab.content
    );
    if (fromTabs) {
      return {
        path: fromTabs.path || fromTabs.name,
        content: fromTabs.content
      };
    }

    const entry = findBblEntry(get(projectTree));
    const handle = entry?.handle as FileSystemFileHandle | undefined;
    if (handle) {
      try {
        const file = await handle.getFile();
        const content = await file.text();
        if (content) return { path: entry!.path, content };
      } catch {}
    }

    return undefined;
  }

  function hasDownloadableBbl(): boolean {
    if (bblFile?.content) return true;
    if (get(files).some(tab => tab.name.toLowerCase().endsWith('.bbl') && !!tab.content)) return true;
    return !!findBblEntry(get(projectTree));
  }

  function findBblEntry(entries: any[]): any | null {
    for (const entry of entries) {
      if (entry.type === 'file' && String(entry.name).toLowerCase().endsWith('.bbl')) return entry;
      if (entry.type === 'directory' && entry.children?.length) {
        const found = findBblEntry(entry.children);
        if (found) return found;
      }
    }
    return null;
  }

  async function resolveBblAfterCompile(
    compiledBbl: { path: string; content: string } | undefined,
    mainFile: string
  ): Promise<{ path: string; content: string } | undefined> {
    if (compiledBbl?.content) return compiledBbl;
    const handle = get(projectHandle);
    if (!handle) return undefined;

    const norm = (p: string) => p.replace(/\\/g, '/');
    const mainNorm = norm(mainFile);
    const slash = mainNorm.lastIndexOf('/');
    const mainDir = slash >= 0 ? mainNorm.slice(0, slash) : '';
    const mainStem = mainNorm.slice(slash + 1).replace(/\.tex$/i, '');
    const relBbl = mainDir ? `${mainDir}/${mainStem}.bbl` : `${mainStem}.bbl`;

    const nested = await readTextAtProjectPath(handle, relBbl);
    if (nested) return { path: relBbl, content: nested };

    const candidates = [`${mainStem}.bbl`, 'main.bbl'];
    for (const name of candidates) {
      try {
        const fh = await handle.getFileHandle(name);
        const f = await fh.getFile();
        const content = await f.text();
        if (content) return { path: name, content };
      } catch {}
    }

    const entry = findBblEntry(get(projectTree));
    const treeHandle = entry?.handle as FileSystemFileHandle | undefined;
    if (treeHandle) {
      try {
        const f = await treeHandle.getFile();
        const content = await f.text();
        if (content) return { path: entry.path, content };
      } catch {}
    }
    return undefined;
  }

  async function persistBblToProject(bbl?: { path: string; content: string }) {
    if (!bbl?.content) return;
    const handle = get(projectHandle);
    if (!handle) return;

    try {
      const relPath = bbl.path.replace(/\\/g, '/');
      await writeTextAtProjectPath(handle, relPath, bbl.content);

      const existing = get(files).find(f => (f.path || f.name) === relPath);
      if (existing) {
        updateFileContent(existing.id, bbl.content);
        recomputeProjectSourcesNow();
      }
      await refreshProjectTree();
    } catch (e) {
      console.warn('failed to persist bbl:', e);
    }
  }

  $: commands = [
    { id: 'newproject', label: E.cmdNewProject, shortcut: '', action: handleNewProject, category: 'file' },
    { id: 'opendir', label: E.cmdOpenFolder, shortcut: '', action: handleOpenDirectory, category: 'file' },
    { id: 'open', label: E.cmdOpenFile, shortcut: 'Ctrl+O', action: handleOpenFile, category: 'file' },
    { id: 'save', label: E.cmdSaveCompile, shortcut: 'Ctrl+S', action: saveAndCompile, category: 'file' },
    { id: 'saveas', label: E.cmdSaveAs, shortcut: 'Ctrl+Shift+S', action: handleSaveFileAs, category: 'file' },
    ...(!$projectHandle
      ? [
          {
            id: 'setdownloaddir',
            label: E.cmdSetDownloadDir,
            shortcut: '',
            action: () => void handlePickDownloadDirectory(),
            category: 'file'
          },
          ...($downloadDirHandle
            ? [
                {
                  id: 'cleardownloaddir',
                  label: E.cmdClearDownloadDir,
                  shortcut: '',
                  action: () => void handleClearDownloadDirectory(),
                  category: 'file'
                }
              ]
            : [])
        ]
      : []),
    { id: 'compile', label: E.cmdCompile, shortcut: 'Ctrl+Enter', action: compilePreview, category: 'compile' },
    { id: 'sidebar', label: E.cmdToggleSidebar, shortcut: 'Ctrl+B', action: () => sidebarOpen.update(v => !v), category: 'view' },
    { id: 'togglepreview', label: E.cmdTogglePreview, shortcut: 'Ctrl+P', action: togglePreview, category: 'view' },
    { id: 'toggleeditor', label: E.cmdToggleEditor, shortcut: 'Ctrl+Shift+P', action: toggleEditorPane, category: 'view' },
    { id: 'snippet', label: E.cmdInsertSnippet, shortcut: 'Ctrl+/', action: () => snippetPickerOpen.set(true), category: 'edit' },
    { id: 'preview', label: E.cmdShowPreview, shortcut: '', action: () => previewTab.set('preview'), category: 'view' },
    { id: 'log', label: E.cmdShowLog, shortcut: '', action: () => previewTab.set('log'), category: 'view' },
    { id: 'search', label: E.cmdProjectSearch, shortcut: 'Ctrl+Shift+F', action: () => projectSearchOpen.set(true), category: 'edit' },
    { id: 'git', label: E.cmdToggleGit, shortcut: 'Ctrl+G', action: () => gitPanelOpen.update(v => !v), category: 'view' },
    { id: 'collab', label: E.cmdToggleCollab, shortcut: '', action: () => collabPanelOpen.update(v => !v), category: 'view' },
    { id: 'theme', label: E.cmdToggleTheme, shortcut: '', action: toggleTheme, category: 'view' },
    { id: 'vim', label: E.cmdToggleVim, shortcut: '', action: toggleVimMode, category: 'edit' },
    { id: 'fullscreen', label: E.cmdToggleFullscreen, shortcut: 'Ctrl+Shift+Enter', action: toggleFullscreen, category: 'view' },
    { id: 'splitaxis', label: E.cmdToggleSplit, shortcut: '', action: toggleSplitAxis, category: 'view' },
  ];

  function toggleVimMode() {
    preferences.update((prefs) => ({ ...prefs, vimMode: !prefs.vimMode }));
  }

  function toggleSplitAxis() {
    preferences.update((prefs) => ({ ...prefs, splitVertical: !stackLayout }));
  }

  let isFullscreen = false;

  function syncFullscreen() {
    isFullscreen = document.fullscreenElement != null;
  }

  async function toggleFullscreen() {
    try {
      if (document.fullscreenElement) await document.exitFullscreen();
      else await document.documentElement.requestFullscreen();
    } catch {
      /* browser denied fullscreen */
    }
  }

  $: if (editorView) setEditorBehavior(editorView, $preferences.vimMode);

  $: vimToggleTitle = (() => {
    const fields = snippetFieldKeys($preferences.vimMode);
    const base = $preferences.vimMode ? E.ttVimOn : E.ttVimOff;
    if (!fields.remapped) return base;
    return `${base} ${expandEditorTemplate(E.ttSnippetRemap, { next: fields.next, prev: fields.prev })}`;
  })();

  /** Ctrl chords Vim binds, while the editor is focused. Cmd shortcuts stay available. */
  function vimOwnsCtrl(e: KeyboardEvent): boolean {
    if (!e.ctrlKey || e.metaKey || e.altKey || e.shiftKey) return false;
    if (!get(preferences).vimMode || !editorView?.hasFocus) return false;
    return e.key === 'o' || e.key === 'b' || e.key === 'p';
  }

  function handleGlobalKeydown(e: KeyboardEvent) {
    const mod = e.ctrlKey || e.metaKey;
    if (vimOwnsCtrl(e)) return;
    if (e.metaKey && !e.ctrlKey && !e.altKey && !e.shiftKey && e.key.toLowerCase() === 'k') {
      e.preventDefault();
      commandPaletteOpen.update(v => !v);
    }
    else if (mod && e.key === 's' && !e.shiftKey) { e.preventDefault(); saveAndCompile(); }
    else if (mod && e.key === 's' && e.shiftKey) { e.preventDefault(); handleSaveFileAs(); }
    else if (mod && e.key === 'o') { e.preventDefault(); handleOpenFile(); }
    else if (mod && e.shiftKey && e.key === 'Enter') { e.preventDefault(); void toggleFullscreen(); }
    else if (mod && e.key === 'Enter') { e.preventDefault(); compilePreview(); }
    else if (mod && e.key === 'b') { e.preventDefault(); sidebarOpen.update(v => !v); }
    else if (mod && e.key === '/') { e.preventDefault(); snippetPickerOpen.update(v => !v); }
    else if (mod && e.key === 'g') { e.preventDefault(); if (get(projectHandle)) gitPanelOpen.update(v => !v); }
    else if (mod && e.key === 'f' && e.shiftKey) { e.preventDefault(); projectSearchOpen.set(true); }
    else if (mod && e.key === 'p' && e.shiftKey) { e.preventDefault(); toggleEditorPane(); }
    else if (mod && e.key === 'p') { e.preventDefault(); togglePreview(); }
    else if (e.key === 'Escape') {
      commandPaletteOpen.set(false);
      snippetPickerOpen.set(false);
      projectSearchOpen.set(false);
      showEngineHelp = false;
    }
  }

  function handleGlobalPointerDown(e: PointerEvent) {
    if (!showEngineHelp) return;
    const target = e.target as Node | null;
    if (enginePickerEl && target && !enginePickerEl.contains(target)) {
      showEngineHelp = false;
    }
  }

  function handleDragOver(e: DragEvent) { e.preventDefault(); if (e.dataTransfer) e.dataTransfer.dropEffect = 'copy'; }
  function handleDrop(e: DragEvent) { e.preventDefault(); if (e.dataTransfer) handleDroppedFiles(e.dataTransfer); }

  async function handleCreateCollabRoom() {
    let projectFiles = new Map<string, string>();
    let binaryFiles = new Map<string, ArrayBuffer>();
    try {
      const collected = await collectProjectFiles();
      projectFiles = collected.projectFiles;
      binaryFiles = collected.binaryFiles;
    } catch (err) {
      console.warn('collectProjectFiles failed, using open tabs only:', err);
      for (const tab of get(files)) {
        if (tab.content) projectFiles.set(tab.path, tab.content);
      }
    }

    const ep = get(entryPoint);
    await createRoom(projectFiles, binaryFiles, ep);
    const af = get(activeFile);
    if (af?.path) setCurrentFile(af.path);
    addToast(uiMsg().toastCollabStarted, 'success');
    buildEditor();
  }

  let stopSharedFileObserve: (() => void) | null = null;

  /** Prefer host's open file, then entry point, then first .tex — never “last file in list” (.bib). */
  function preferCollabFocusPath(fileList: string[]): string | null {
    if (fileList.length === 0) return null;
    const hostFile = getSharedHostCurrentFile();
    if (hostFile && fileList.includes(hostFile)) return hostFile;
    const remoteTex = getRemotePeerCurrentFiles().find(
      (p) => fileList.includes(p) && /\.(tex|ltx)$/i.test(p)
    );
    if (remoteTex) return remoteTex;
    const remoteAny = getRemotePeerCurrentFiles().find((p) => fileList.includes(p));
    if (remoteAny) return remoteAny;
    const ep = getSharedEntryPoint();
    if (ep && fileList.includes(ep)) return ep;
    const tex = fileList.find((p) => /\.(tex|ltx)$/i.test(p));
    if (tex) return tex;
    return fileList[0] ?? null;
  }

  /**
   * Mirror host project tabs into the guest UI.
   * - Never activate every path (that left guests stuck on the last .bib).
   * - `focus: true` on first join → host's current .tex / entry point.
   * - Later list updates only add tabs; keep the guest's active file.
   */
  function applySharedProjectToTabs(fileList: string[], opts?: { focus?: boolean }) {
    const ep = getSharedEntryPoint();
    const prevActivePath = get(activeFile)?.path ?? null;
    const prevActiveId = get(activeFileId);
    console.info('[texbrain:collab] ui:apply-tabs', {
      count: fileList.length,
      paths: fileList,
      entryPoint: ep,
      hostCurrentFile: getSharedHostCurrentFile(),
      focus: !!opts?.focus
    });
    for (const path of fileList) {
      const data = getYTextWithUndo(path);
      if (!data) {
        console.info('[texbrain:collab] ui:skip-tab-no-ytext', { path });
        continue;
      }
      const content = data.ytext.toString();
      const name = path.split('/').pop() || path;
      openFileTab(name, content, null, path, false);
    }
    if (ep) entryPoint.set(ep);

    const activeStillValid = !!(prevActivePath && fileList.includes(prevActivePath));
    const shouldFocus = opts?.focus === true || !activeStillValid;
    if (shouldFocus) {
      const target = preferCollabFocusPath(fileList);
      if (target) {
        const tab = get(files).find((f) => f.path === target);
        if (tab) {
          activeFileId.set(tab.id);
          console.info('[texbrain:collab] ui:focus-tab', { path: target });
        }
      }
    }

    const focusedChanged = get(activeFileId) !== prevActiveId;
    if (fileList.length > 0 && (opts?.focus || focusedChanged || !editorView)) {
      buildEditor();
    }
  }

  async function handleJoinCollabRoom(shareCode: string, accessPin: string) {
    console.info('[texbrain:collab] ui:join-start', { shareCode });
    await joinRoom(shareCode, accessPin);

    addToast(uiMsg().toastCollabWaitingHostFiles, 'info');
    const fileList = await waitForSharedFileList(30000);
    applySharedProjectToTabs(fileList, { focus: true });

    stopSharedFileObserve?.();
    stopSharedFileObserve = observeSharedFileList((paths) => {
      applySharedProjectToTabs(paths, { focus: false });
    });

    if (fileList.length === 0) {
      addToast(uiMsg().toastCollabNoHostFiles, 'warning');
    } else {
      addToast(uiMsg().toastCollabJoined, 'success');
    }
  }

  function handleLeaveCollab() {
    stopSharedFileObserve?.();
    stopSharedFileObserve = null;
    compiling = false;
    compileStuckTimer = 0;
    buildEditor();
  }

  async function handleGitInit() {
    let projectFiles = new Map<string, string>();
    try {
      const collected = await collectProjectFiles();
      projectFiles = collected.projectFiles;
    } catch {
      for (const tab of get(files)) {
        if (tab.content) projectFiles.set(tab.path, tab.content);
      }
    }

    const handle = get(projectHandle);
    const projectId = handle?.name || 'default';
    await gitInitFs(projectId);

    await syncFilesToGit(projectFiles);
    await gitInitRepo();
    await gitStageAll();
    await gitCommit('initial commit');
    await refreshGitState();
  }

  async function handleGitBranchSwitch() {
    const gitFiles = await readAllFilesFromGit();
    const currentFiles = get(files);

    for (const tab of currentFiles) {
      const newContent = gitFiles.get(tab.path);
      if (newContent !== undefined && typeof newContent === 'string') {
        updateFileContent(tab.id, newContent);
      }
    }

    buildEditor();
  }

  function handleShowCloneForm() {
    showCloneForm = true;
    cloneUrl = '';
    cloneName = '';
    cloneBranch = '';
    cloneExamplesOnly = false;
  }

  function handleCancelClone() {
    showCloneForm = false;
    cloneUrl = '';
    cloneName = '';
    cloneBranch = '';
    cloneExamplesOnly = false;
  }

  function onCloneUrlInput() {
    if (!cloneUrl.trim()) { cloneName = ''; return; }
    const parts = cloneUrl.replace(/\.git$/, '').split('/');
    const derived = parts[parts.length - 1] || '';
    cloneName = derived;
  }

  /** Prefill clone form with the official TeXbrain repo (includes examples/bibtex-metapost-english-chinese). */
  function fillTexbrainCloneForExamples() {
    cloneUrl = TEXBRAIN_GITHUB_CLONE_URL;
    cloneName = 'texbrain-examples';
    cloneBranch = '';
    cloneExamplesOnly = true;
  }

  function fillSwuthesisClone() {
    cloneUrl = SWUTHESIS_GITHUB_CLONE_URL;
    cloneName = 'SWUThesis';
    cloneBranch = SWUTHESIS_DEFAULT_BRANCH;
    cloneExamplesOnly = false;
  }

  function fillElegantbookClone() {
    cloneUrl = TEXBRAIN_ELEGANTBOOK_GITHUB_CLONE_URL;
    cloneName = TEXBRAIN_ELEGANTBOOK_DEFAULT_PROJECT_NAME;
    cloneBranch = '';
    cloneExamplesOnly = false;
  }

  async function handleLoadBundledBibtexExample() {
    const name = prompt(uiMsg().promptFolderName, 'bibtex-metapost-english-chinese');
    if (!name?.trim()) return;
    loadingBundledExample = true;
    try {
      await loadBundledBibtexExample(name.trim());
      buildEditor();
    } catch (err: any) {
      if (err.name !== 'AbortError') {
        addToast(err?.message || String(err), 'error');
      }
    } finally {
      loadingBundledExample = false;
    }
  }

  async function handleClone() {
    const url = cloneUrl.trim();
    const name = cloneName.trim();
    if (!url || !name) return;
    cloning = true;
    try {
      const ref = cloneBranch.trim();
      await cloneProject(url, name, {
        onlySubpath: cloneExamplesOnly ? 'examples' : undefined,
        ref: ref || undefined,
        swuthesisExampleBundle: cloneExamplesOnly && isSwuthesisGithubUrl(url)
      });
      showCloneForm = false;
      cloneUrl = '';
      cloneName = '';
      cloneBranch = '';
      cloneExamplesOnly = false;
      buildEditor();
    } catch (err: any) {
      if (err.name !== 'AbortError') {
        const msg = err?.message || String(err);
        if (msg.includes('CORS') || msg.includes('Failed to fetch')) {
          addToast(uiMsg().toastCloneCors, 'error', 9000);
        } else {
          addToast(expandEditorTemplate(uiMsg().toastCloneFailed, { msg }), 'error');
        }
      }
    } finally {
      cloning = false;
    }
  }

  // sync editor content to lightning-fs for git operations
  async function syncEditorToGit() {
    if (!get(gitEnabled)) return;
    for (const tab of get(files)) {
      if (tab.content) {
        await writeFileToGit(tab.path, tab.content);
      }
    }
    await refreshGitState();
  }

  let gitSyncTimer: ReturnType<typeof setTimeout> | null = null;
  function scheduleSyncToGit() {
    if (!get(gitEnabled)) return;
    if (gitSyncTimer) clearTimeout(gitSyncTimer);
    gitSyncTimer = setTimeout(() => syncEditorToGit(), 1000);
  }

  // observe collab compile state for host/peer coordination
  let unobserveCompile: (() => void) | null = null;

  function setupCollabCompileObserver() {
    unobserveCompile?.();
    unobserveCompile = null;
    if (!get(collabActive)) return;

    unobserveCompile = observeCompileState((key, value) => {
      const room = get(collabRoom);

      if (key === 'requestedAt' && room?.isHost && !compiling) {
        doCompile();
        return;
      }

      if (!room?.isHost) {
        if (key === 'status' && value === 'compiling') {
          compiling = true;
          compileStatus.set('compiling');
          compileLog.set([`[${ts()}] host is compiling...`]);
        }

        if (key === 'compiledAt') {
          try {
            const snap = readCompileState();
            const log: string[] = JSON.parse(snap.log);
            const errors: any[] = JSON.parse(snap.errors);

            if (snap.status === 'success' && snap.pdf) {
              synctexModel = undefined;
              pdfData = new Uint8Array(snap.pdf);
              pdfStale.set(false);
              pdfPageCount = snap.pageCount;
              pdfViewer?.setPageCount(pdfPageCount);
              compileStatus.set('success');
              compileLog.set([`[${ts()}] compilation successful (${pdfPageCount} pages)`, ...log]);
              const parsedSteps = extractCompileSteps(log.join('\n'));
              compileSteps = parsedSteps.length > 0 ? parsedSteps : ['[remote] host compilation succeeded'];
              compileErrors.set(errors);
              const hasError = errors.some((e) => e?.type === 'error');
              previewTab.set(hasError ? 'log' : 'preview');
            } else {
              compileStatus.set('error');
              compileLog.set([`[${ts()}] compilation failed`, ...log]);
              const parsedSteps = extractCompileSteps(log.join('\n'));
              compileSteps = parsedSteps.length > 0 ? parsedSteps : ['[remote] host compilation failed'];
              compileErrors.set(errors);
              previewTab.set('log');
            }
          } catch (err) {
            console.error('failed to read compile result:', err);
          } finally {
            compiling = false;
            compileStuckTimer = 0;
          }
        }
      }
    });
  }

  $: if (browser && $collabActive) {
    setupCollabCompileObserver();
  } else if (browser) {
    unobserveCompile?.();
    unobserveCompile = null;
  }

  // detect git repo when project handle changes
  let lastGitProjectHandle: FileSystemDirectoryHandle | null = null;
  $: if (browser && $projectHandle && $projectHandle !== lastGitProjectHandle) {
    lastGitProjectHandle = $projectHandle;
    (async () => {
      try {
        await gitInitFs($projectHandle.name);
        let projectFiles = new Map<string, string>();
        try {
          const collected = await collectProjectFiles();
          projectFiles = collected.projectFiles;
        } catch {
          for (const tab of get(files)) {
            if (tab.content) projectFiles.set(tab.path, tab.content);
          }
        }
        await syncFilesToGit(projectFiles);
        await checkAndLoadGit();
      } catch (err) {
        console.error('git init check:', err);
      }
    })();
  }

  $: if ($previewOpen || pdfData) pdfViewerLoaded = true;
  $: if ($gitPanelOpen) gitPanelLoaded = true;
  $: if ($collabPanelOpen) collabPanelLoaded = true;

  onMount(() => {
    void loadDownloadDirFromIdb();
    const savedEngine = localStorage.getItem('texbrain.compile.engine');
    if (savedEngine === 'pdflatex' || savedEngine === 'xelatex') {
      compileEngine = savedEngine;
    }
    const savedMainMode = localStorage.getItem('texbrain.compile.mainMode');
    if (savedMainMode === 'active-tab' || savedMainMode === 'entry-point') {
      compileMainMode = savedMainMode;
    }
    const join = readJoinFromSearch(window.location.search);
    if (join && !get(collabActive)) {
      pendingJoin.set(join);
      collabPanelOpen.set(true);
      clearJoinParamsFromUrl();
      // Deep link: auto-join so the guest does not stop at an empty welcome screen.
      void (async () => {
        try {
          if (!get(collabUserName)?.trim()) {
            collabUserName.set('Guest-' + Math.random().toString(36).slice(2, 6));
          }
          await handleJoinCollabRoom(join.shareCode, join.accessPin);
          pendingJoin.set(null);
        } catch (err: unknown) {
          const msg = err instanceof Error ? err.message : String(err);
          addToast(expandEditorTemplate(uiMsg().toastJoinFailed, { msg }), 'error');
        }
      })();
    }
    if (compileEngine === 'xelatex') {
      void import('$lib/compiler/busytex-bibtex').then((m) =>
        m.warmupBusyTexForProject('xelatex', new Map())
      );
    }
    function onBeforeUnload(e: BeforeUnloadEvent) {
      if ($files.some(f => f.dirty)) { e.preventDefault(); e.returnValue = ''; }
    }
    window.addEventListener('beforeunload', onBeforeUnload);
    document.addEventListener('fullscreenchange', syncFullscreen);
    syncFullscreen();

    return () => {
      unobserveCompile?.();
      if (gitSyncTimer) clearTimeout(gitSyncTimer);
      window.removeEventListener('beforeunload', onBeforeUnload);
      document.removeEventListener('fullscreenchange', syncFullscreen);
    };
  });

  $: if (browser) {
    localStorage.setItem('texbrain.compile.engine', compileEngine);
    localStorage.setItem('texbrain.compile.mainMode', compileMainMode);
  }

  $: if (editorView) setEditorTheme(editorView, $theme !== 'light');
</script>

<svelte:head>
  <title>{$activeFile ? `${$activeFile.name}${$activeFile.dirty ? ' *' : ''} | TeXbrain` : 'TeXbrain Editor'}</title>
</svelte:head>

<svelte:window
  on:keydown={handleGlobalKeydown}
  on:pointerdown={handleGlobalPointerDown}
  bind:innerWidth={windowWidth}
/>

<!-- svelte-ignore a11y_no_static_element_interactions -->
<div class="editor-app" on:dragover={handleDragOver} on:drop={handleDrop} role="application">
  <header class="topbar">
    <div class="topbar-left">
      <a href="{base}/" class="logo">
        <span class="logo-icon"><Logo size={24} /></span>
        <span class="logo-text">TeXbrain</span>
      </a>
      {#if $activeFile}
        <div class="file-info">
          <span class="filename">{$activeFile.name}</span>
          {#if $activeFile.dirty}
            <span class="save-dot unsaved" title={E.unsavedTooltip}></span>
          {:else}
            <span class="save-dot saved" title={E.savedTooltip}></span>
          {/if}
        </div>
      {/if}
    </div>
    <div class="topbar-actions">
      <div class="topbar-group">
        <button class="action-btn" on:click={handleOpenDirectory} title={E.openFolder}>
          <svg width="16" height="16" viewBox="0 0 16 16" fill="none"><path d="M2 13V3a1 1 0 011-1h4l2 2h4a1 1 0 011 1v8a1 1 0 01-1 1H3a1 1 0 01-1-1z" stroke="currentColor" stroke-width="1.3"/></svg>
          <span>{E.openFolder}</span>
        </button>
        <button class="action-btn" on:click={handleOpenFile} title={E.ttOpenFileShortcut}>
          <svg width="16" height="16" viewBox="0 0 16 16" fill="none"><path d="M4 1h5l4 4v9a1 1 0 01-1 1H4a1 1 0 01-1-1V2a1 1 0 011-1z" stroke="currentColor" stroke-width="1.3"/><path d="M9 1v4h4" stroke="currentColor" stroke-width="1.3"/></svg>
          <span>{E.openFile}</span>
        </button>
        <button class="action-btn" on:click={handleSaveFile} title={E.ttSaveShortcut} disabled={!$activeFile}>
          <svg width="16" height="16" viewBox="0 0 16 16" fill="none"><path d="M12.5 14H3.5a1 1 0 01-1-1V3a1 1 0 011-1h7l3 3v8a1 1 0 01-1 1z" stroke="currentColor" stroke-width="1.3"/><path d="M11.5 14v-4h-7v4" stroke="currentColor" stroke-width="1.3"/><path d="M5.5 2v3h4" stroke="currentColor" stroke-width="1.3"/></svg>
          <span>{E.save}</span>
        </button>
        {#if !$projectHandle}
          <button
            class="action-btn"
            class:download-dir-active={!!$downloadDirHandle}
            on:click={() => void handlePickDownloadDirectory()}
            title={$downloadDirHandle
              ? expandEditorTemplate(E.ttDownloadDirSet, { name: $downloadDirName || $downloadDirHandle.name })
              : E.ttSetDownloadDir}
          >
            <svg width="16" height="16" viewBox="0 0 16 16" fill="none"><path d="M2 13V5a1 1 0 011-1h3l1.5 1.5H13a1 1 0 011 1V13a1 1 0 01-1 1H3a1 1 0 01-1-1z" stroke="currentColor" stroke-width="1.3"/><path d="M8 7v5M5.5 9.5L8 12l2.5-2.5" stroke="currentColor" stroke-width="1.3" stroke-linecap="round" stroke-linejoin="round"/></svg>
            <span>
              {$downloadDirHandle
                ? expandEditorTemplate(E.downloadDirSet, { name: $downloadDirName || $downloadDirHandle.name })
                : E.setDownloadDir}
            </span>
          </button>
          {#if $downloadDirHandle}
            <button class="action-btn" on:click={() => void handleClearDownloadDirectory()} title={E.cmdClearDownloadDir}>
              <span>{E.clearDownloadDir}</span>
            </button>
          {/if}
        {/if}
      </div>
      <div class="separator"></div>
      <div class="topbar-group">
        <button class="action-btn accent" on:click={compilePreview} title={E.ttCompileShortcut} disabled={!$activeFile || compiling}>
          {#if compiling}
            <svg width="16" height="16" viewBox="0 0 16 16" fill="none"><circle cx="8" cy="8" r="6" stroke="currentColor" stroke-width="1.3" stroke-dasharray="8 4" class="spin"/></svg>
          {:else}
            <svg width="16" height="16" viewBox="0 0 16 16" fill="none"><path d="M5 3l8 5-8 5V3z" fill="currentColor"/></svg>
          {/if}
          <span>{compiling ? (busytexWarming ? E.compilingBusyTex : E.compiling) : E.compile}</span>
        </button>
        <label class="engine-picker" title={`${E.ttEngine} — ${E.ttEngineBehavior}`} bind:this={enginePickerEl}>
          <span>{E.engine}</span>
          <select bind:value={compileEngine} disabled={compiling}>
            <option value="xelatex">XeLaTeX</option>
            <option value="pdflatex">pdfLaTeX</option>
          </select>
          <button
            type="button"
            class="engine-help-btn"
            title={E.ttEngineBehavior}
            aria-label={E.ttEngineBehavior}
            on:click={() => (showEngineHelp = !showEngineHelp)}
          >?</button>
          {#if showEngineHelp}
            <div class="engine-help-pop">{E.ttEngineBehavior}</div>
          {/if}
        </label>
        <label class="engine-picker" title={E.ttCompileMode}>
          <span>{E.compileMode}</span>
          <select bind:value={compileMainMode} disabled={compiling}>
            <option value="active-tab">{E.optActiveTab}</option>
            <option value="entry-point">{E.optEntryPoint}</option>
          </select>
        </label>
      </div>
      <div class="separator"></div>
      <div class="topbar-group">
        <button class="action-btn" class:git-active={$gitEnabled} on:click={() => gitPanelOpen.update(v => !v)} title={E.ttGitShortcut} disabled={!$projectHandle}>
          <svg width="16" height="16" viewBox="0 0 16 16" fill="none"><path d="M15 5.5a3.5 3.5 0 01-5.55 2.83L6.83 11H5v1.5H3.5V14H1v-2.5l5.17-5.17A3.5 3.5 0 1115 5.5zm-2 0a1.5 1.5 0 10-3 0 1.5 1.5 0 003 0z" fill="currentColor"/></svg>
          <span>{E.git}</span>
          {#if $gitChangeCount > 0}<span class="git-change-badge">{$gitChangeCount}</span>{/if}
        </button>
        <button
          class="action-btn"
          class:collab-active={$collabPanelOpen || $collabActive}
          on:click={() => collabPanelOpen.update((v) => !v)}
          title={E.collabTooltip}
        >
          <svg width="16" height="16" viewBox="0 0 16 16" fill="none"><circle cx="6" cy="6" r="2.5" stroke="currentColor" stroke-width="1.2"/><path d="M1 13c0-2.2 2.2-4 5-4s5 1.8 5 4" stroke="currentColor" stroke-width="1.2" stroke-linecap="round"/><circle cx="11.5" cy="5" r="2" stroke="currentColor" stroke-width="1.1"/><path d="M14.5 12c0-1.7-1.3-3-3-3" stroke="currentColor" stroke-width="1.1" stroke-linecap="round"/></svg>
          <span>{E.collab}</span>
        </button>
      </div>
      <div class="separator"></div>
      <div class="topbar-group">
        <button class="action-btn" on:click={() => commandPaletteOpen.set(true)} title={E.ttCommandPalette}>
          <svg width="16" height="16" viewBox="0 0 16 16" fill="none"><circle cx="7" cy="7" r="4.5" stroke="currentColor" stroke-width="1.2"/><path d="M10.5 10.5L14 14" stroke="currentColor" stroke-width="1.2" stroke-linecap="round"/></svg>
          <kbd>⌘K</kbd>
        </button>
        <button
          class="action-btn"
          class:collab-active={isFullscreen}
          on:click={toggleFullscreen}
          title={E.ttFullscreen}
          aria-pressed={isFullscreen}
        >
          {#if isFullscreen}
            <svg width="16" height="16" viewBox="0 0 16 16" fill="none"><path d="M6 2.5H2.5V6M10 2.5h3.5V6M6 13.5H2.5V10M10 13.5h3.5V10" stroke="currentColor" stroke-width="1.3" stroke-linecap="round" stroke-linejoin="round"/></svg>
          {:else}
            <svg width="16" height="16" viewBox="0 0 16 16" fill="none"><path d="M2.5 6V2.5H6M10 2.5h3.5V6M2.5 10v3.5H6M10 13.5h3.5V10" stroke="currentColor" stroke-width="1.3" stroke-linecap="round" stroke-linejoin="round"/></svg>
          {/if}
        </button>
        <button
          class="action-btn"
          on:click={toggleSplitAxis}
          title={stackLayout ? E.ttSplitHorizontal : E.ttSplitVertical}
          aria-label={stackLayout ? E.ttSplitHorizontal : E.ttSplitVertical}
        >
          {#if stackLayout}
            <svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden="true"><rect x="1.5" y="2.5" width="5.5" height="11" rx="0.8" stroke="currentColor" stroke-width="1.3"/><rect x="9" y="2.5" width="5.5" height="11" rx="0.8" stroke="currentColor" stroke-width="1.3"/></svg>
          {:else}
            <svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden="true"><rect x="1.5" y="1.5" width="13" height="5.5" rx="0.8" stroke="currentColor" stroke-width="1.3"/><rect x="1.5" y="9" width="13" height="5.5" rx="0.8" stroke="currentColor" stroke-width="1.3"/></svg>
          {/if}
        </button>
        <ThemeToggle />
        <LanguageSwitch />
        <a href="https://github.com/vanabel/texbrain" target="_blank" rel="noopener" class="action-btn" title={E.github}>
          <svg width="16" height="16" viewBox="0 0 16 16" fill="currentColor"><path d="M8 0C3.58 0 0 3.58 0 8c0 3.54 2.29 6.53 5.47 7.59.4.07.55-.17.55-.38 0-.19-.01-.82-.01-1.49-2.01.37-2.53-.49-2.69-.94-.09-.23-.48-.94-.82-1.13-.28-.15-.68-.52-.01-.53.63-.01 1.08.58 1.23.82.72 1.21 1.87.87 2.33.66.07-.52.28-.87.51-1.07-1.78-.2-3.64-.89-3.64-3.95 0-.87.31-1.59.82-2.15-.08-.2-.36-1.02.08-2.12 0 0 .67-.21 2.2.82.64-.18 1.32-.27 2-.27.68 0 1.36.09 2 .27 1.53-1.04 2.2-.82 2.2-.82.44 1.1.16 1.92.08 2.12.51.56.82 1.27.82 2.15 0 3.07-1.87 3.75-3.65 3.95.29.25.54.73.54 1.48 0 1.07-.01 1.93-.01 2.2 0 .21.15.46.55.38A8.01 8.01 0 0016 8c0-4.42-3.58-8-8-8z"/></svg>
        </a>
      </div>
    </div>
  </header>

  <div class="main-area">
    {#if $sidebarOpen && !isMobile}
      <aside class="sidebar">
        <Sidebar
          onTocNavigate={gotoEditorLocation}
          onInsertCitation={handleInsertCitation}
          onInsertEquation={handleInsertEquation}
          onInsertLabel={handleInsertLabel}
        />
      </aside>
    {/if}

    <div class="workspace">
      <div class="editor-chrome" class:aligned={alignChrome}>
        <div class="chrome-side chrome-editor" style={alignChrome ? editorPaneStyle : ''}>
        <div class="toolbar-group">
          {#if !$sidebarOpen || isMobile}
            <button class="tool-btn edge-toggle" class:active={$sidebarOpen} on:click={() => sidebarOpen.update(v => !v)} title={E.ttSidebar} aria-label={E.ttSidebar}>
              <svg width="16" height="16" viewBox="0 0 16 16" fill="none"><rect x="1.5" y="2.5" width="13" height="11" rx="1" stroke="currentColor" stroke-width="1.2"/><path d="M5.5 2.5v11" stroke="currentColor" stroke-width="1.2"/></svg>
            </button>
            <div class="tool-sep"></div>
          {/if}
          <button class="tool-btn" on:click={() => { if (editorView) insertAtCursor(editorView, '\\textbf{|}') }} title={E.ttBold}><strong>B</strong></button>
          <button class="tool-btn" on:click={() => { if (editorView) insertAtCursor(editorView, '\\textit{|}') }} title={E.ttItalic}><em>I</em></button>
          <button class="tool-btn" on:click={() => { if (editorView) insertAtCursor(editorView, '\\underline{|}') }} title={E.ttUnderline}><span style="text-decoration:underline">U</span></button>
          <div class="tool-sep"></div>
          <button class="tool-btn" on:click={() => snippetPickerOpen.set(true)} title={E.ttSnippets}>
            <svg width="16" height="16" viewBox="0 0 16 16" fill="none"><path d="M5.5 4L2 8l3.5 4M10.5 4L14 8l-3.5 4" stroke="currentColor" stroke-width="1.3" stroke-linecap="round" stroke-linejoin="round"/></svg>
            <span>{E.snippetsLabel}</span>
          </button>
          <button
            class="tool-btn"
            class:active={$preferences.vimMode}
            on:click={toggleVimMode}
            title={vimToggleTitle}
            aria-pressed={$preferences.vimMode}
          >{E.ttVim}</button>
        </div>
        <TabBar />
        </div>
        {#if alignChrome}
          <div class="chrome-split" aria-hidden="true"></div>
        {/if}
        {#if $activeFile && $previewOpen}
          <div class="chrome-side chrome-preview" style={alignChrome ? previewPaneStyle : ''}>
          <div class="toolbar-group preview-header">
            <button class="preview-tab" class:active={$previewTab === 'preview'} on:click={() => previewTab.set('preview')}>
              {E.tabPreview}
              {#if $pdfStale && pdfData}
                <span class="stale-badge" title={E.pdfStaleTitle}>{E.pdfStaleBadge}</span>
              {/if}
            </button>
            <button class="preview-tab" class:active={$previewTab === 'log'} on:click={() => previewTab.set('log')}>
              {E.tabLog}
              {#if displayErrors.length > 0}
                <span class="error-badge has-errors">{displayErrors.length}</span>
              {:else if displayWarnings.length > 0}
                <span class="error-badge">{displayWarnings.length}</span>
              {/if}
            </button>
            <button class="preview-tab" class:active={$previewTab === 'steps'} on:click={() => previewTab.set('steps')}>{E.tabSteps}</button>
            <div class="preview-zoom"></div>
            {#if pdfData}
              <button class="preview-tab save-pdf" on:click={savePdf} title={E.ttSavePdf}>
                <svg width="14" height="14" viewBox="0 0 16 16" fill="none"><path d="M8 2v8M4 7l4 4 4-4" stroke="currentColor" stroke-width="1.3" stroke-linecap="round" stroke-linejoin="round"/><path d="M2 12v2h12v-2" stroke="currentColor" stroke-width="1.3" stroke-linecap="round" stroke-linejoin="round"/></svg>
                <span style="font-size:11px;margin-left:3px">{E.savePdf}</span>
              </button>
            {/if}
            {#if hasDownloadableBbl()}
              <button class="preview-tab save-pdf" on:click={saveBbl} title={E.ttDownloadBbl}>
                <svg width="14" height="14" viewBox="0 0 16 16" fill="none"><path d="M8 2v8M4 7l4 4 4-4" stroke="currentColor" stroke-width="1.3" stroke-linecap="round" stroke-linejoin="round"/><path d="M2 12v2h12v-2" stroke="currentColor" stroke-width="1.3" stroke-linecap="round" stroke-linejoin="round"/></svg>
                <span style="font-size:11px;margin-left:3px">{E.downloadBbl}</span>
              </button>
            {/if}
          </div>
          <div class="chrome-spacer"></div>
          <button class="tool-btn edge-toggle" class:active={$previewOpen} on:click={togglePreview} title={E.ttPreview} aria-label={E.ttPreview}>
            <svg width="16" height="16" viewBox="0 0 16 16" fill="none"><rect x="1.5" y="2.5" width="13" height="11" rx="1" stroke="currentColor" stroke-width="1.2"/><path d="M10.5 2.5v11" stroke="currentColor" stroke-width="1.2"/></svg>
          </button>
          </div>
        {:else}
          <button class="tool-btn edge-toggle preview-edge" class:active={$previewOpen} on:click={togglePreview} title={E.ttPreview} aria-label={E.ttPreview}>
            <svg width="16" height="16" viewBox="0 0 16 16" fill="none"><rect x="1.5" y="2.5" width="13" height="11" rx="1" stroke="currentColor" stroke-width="1.2"/><path d="M10.5 2.5v11" stroke="currentColor" stroke-width="1.2"/></svg>
          </button>
        {/if}
      </div>
      <div class="editor-area" class:stacked={splitLayout && stackLayout} bind:this={editorAreaEl}>
        {#if $activeFile && activeIsDrawio && $editorOpen}
          <div class="editor-pane" style={editorPaneStyle}>
            {#await import('$lib/ui/DrawioEditor.svelte') then { default: DrawioEditor }}
              <DrawioEditor
                bind:this={drawioEditor}
                content={$activeFile.content}
                fileName={$activeFile.name}
                fileId={$activeFile.id}
                onSave={handleDrawioSave}
                onExported={handleDrawioExport}
              />
            {/await}
          </div>
        {:else if $activeFile && $editorOpen}
          <!-- svelte-ignore a11y_no_static_element_interactions -->
          <div class="editor-pane" style={editorPaneStyle} on:dblclick={handleEditorDblClick}>
            <div class="cm-wrapper" use:initEditor></div>
          </div>
        {/if}

        {#if $activeFile && $previewOpen}
          {#if splitLayout}
            <Resizer axis={stackLayout ? 'y' : 'x'} on:resize={(e) => handleResizeDelta(e.detail.delta)} on:resizestart={handleResizeStart} on:resizeend={handleResizeEnd} />
          {/if}
          <div class="preview-pane" class:preview-full={!splitLayout} style={previewPaneStyle}>
            {#if $previewTab === 'preview'}
              <div class="preview-content" class:is-stale={$pdfStale && !!pdfData}>
                {#if $pdfStale && pdfData}
                  <div class="stale-banner" title={E.pdfStaleTitle}>{E.pdfStaleTitle}</div>
                {/if}
                {#if pdfViewerLoaded}
                  {#await import('$lib/ui/PdfViewer.svelte') then { default: PdfViewer }}
                    <PdfViewer bind:this={pdfViewer} {pdfData} synctexPdfNavigate={handleSynctexPdfNavigate} />
                  {/await}
                {/if}
              </div>
            {:else if $previewTab === 'log'}
              <div class="log-structured">
                {#if structuredLogItems.length > 0}
                  <div class="log-section-head">{E.logStructuredHeading}</div>
                  {#if firstFatal}
                    <button
                      type="button"
                      class="error-item is-error first-fatal"
                      on:click={() => jumpToDiagnostic(firstFatal)}
                    >
                      <span class="error-type-badge err-badge">!</span>
                      <div class="error-text">
                        <span class="fatal-label">{E.firstFatal}</span>
                        <span class="error-msg">{firstFatal.message}</span>
                        {#if firstFatal.context}
                          <div class="error-context">{firstFatal.context}</div>
                        {/if}
                      </div>
                      <span class="error-line">
                        {#if firstFatal.file}{firstFatal.file}:{/if}{#if firstFatal.line}{E.linePrefix} {firstFatal.line}{/if}
                      </span>
                    </button>
                  {/if}
                  {#each structuredLogItems.filter((d) => !isSameDiag(d, firstFatal)) as item, i (`log-${item.kind}-${i}-${item.message}-${item.line ?? ''}`)}
                    <button
                      type="button"
                      class="error-item"
                      class:is-error={item.kind === 'error'}
                      class:is-warning={item.kind === 'warning'}
                      class:clickable={!!item.line}
                      on:click={() => jumpToDiagnostic(item)}
                    >
                      <span class="error-type-badge" class:err-badge={item.kind === 'error'} class:warn-badge={item.kind === 'warning'}>
                        {item.kind === 'error' ? 'E' : 'W'}
                      </span>
                      <div class="error-text">
                        <div class="error-lead">
                          {#if item.source === 'latex'}
                            <span class="diag-source">{E.diagnosticStatic}</span>
                          {:else if item.source === 'compiler' || !item.source}
                            <span class="diag-source">{E.diagnosticCompiler}</span>
                          {/if}
                          <span class="error-msg">{item.message}</span>
                        </div>
                        {#if item.context}
                          <div class="error-context">{item.context}</div>
                        {/if}
                      </div>
                      <span class="error-line">
                        {#if item.file}{item.file} {/if}{#if item.line}{E.linePrefix} {item.line}{/if}
                      </span>
                    </button>
                  {/each}
                {/if}
                <div class="log-section-head">
                  <span>{E.logRawHeading}</span>
                  {#if $compileLog.length > 0}
                    <button type="button" class="log-copy" on:click={copyCompileLog} title={E.ttCopyLog}>
                      <svg width="14" height="14" viewBox="0 0 16 16" fill="none"><rect x="5" y="3" width="8" height="10" rx="1" stroke="currentColor" stroke-width="1.2"/><rect x="3" y="5" width="8" height="10" rx="1" stroke="currentColor" stroke-width="1.2"/></svg>
                      <span>{E.copyLog}</span>
                    </button>
                  {/if}
                </div>
                <div class="log-content log-raw">
                  {#each $compileLog as entry}
                    <div class="log-entry" class:error={entry.includes('[Error]') || entry.includes('!')} class:success={entry.includes('successful')}>{entry}</div>
                  {/each}
                  {#if $compileLog.length === 0 && structuredLogItems.length === 0}
                    <div class="preview-empty"><p>{E.noLogYet}</p></div>
                  {/if}
                </div>
              </div>
            {:else}
              <div class="log-content">
                {#each compileSteps as step}
                  <div class="log-entry" class:error={isStepFailure(step)} class:success={!isStepFailure(step)}>{step}</div>
                {/each}
                {#if compileSteps.length === 0}
                  <div class="preview-empty"><p>{E.noStepsYet}</p></div>
                {/if}
              </div>
            {/if}
          </div>
        {/if}

        {#if resizing}
          <div class="resize-overlay" class:row={stackLayout}></div>
        {/if}

        {#if !$activeFile}
          <div class="welcome-state">
            <div class="welcome-content">
              {#if showCloneForm}
                <div class="welcome-icon"><Logo size={44} /></div>
                <h2 class="welcome-title">{E.cloneTitle}</h2>
                <p class="welcome-desc">{E.cloneDesc}</p>
                <div class="clone-form">
                  <div class="clone-field">
                    <label for="clone-url">{E.labelRepoUrl}</label>
                    <input id="clone-url" type="text" bind:value={cloneUrl} on:input={onCloneUrlInput} placeholder="https://github.com/user/repo" class="clone-input" />
                    <div class="clone-preset-list">
                      <button type="button" class="clone-preset-btn" on:click={fillTexbrainCloneForExamples}>{E.clonePresetExamples}</button>
                      <button type="button" class="clone-preset-btn" on:click={fillSwuthesisClone}>{E.clonePresetSwuthesis}</button>
                      <button type="button" class="clone-preset-btn" on:click={fillElegantbookClone}>{E.clonePresetElegantbook}</button>
                    </div>
                  </div>
                  <div class="clone-field">
                    <label for="clone-branch">{E.labelCloneBranch}</label>
                    <input
                      id="clone-branch"
                      type="text"
                      bind:value={cloneBranch}
                      placeholder={E.cloneBranchPlaceholder}
                      class="clone-input"
                    />
                  </div>
                  <div class="clone-field">
                    <label for="clone-name">{E.labelProjectName}</label>
                    <input id="clone-name" type="text" bind:value={cloneName} placeholder="my-project" class="clone-input" />
                  </div>
                  <label class="clone-checkbox-row">
                    <input type="checkbox" bind:checked={cloneExamplesOnly} />
                    <span>{isSwuthesisGithubUrl(cloneUrl) ? E.cloneExamplesOnlySwuthesis : E.cloneExamplesOnly}</span>
                  </label>
                  <div class="clone-actions">
                    <button class="welcome-btn primary" on:click={handleClone} disabled={cloning || !cloneUrl.trim() || !cloneName.trim()}>
                      {#if cloning}
                        <svg width="16" height="16" viewBox="0 0 16 16" fill="none"><circle cx="8" cy="8" r="6" stroke="currentColor" stroke-width="1.3" stroke-dasharray="8 4" class="spin"/></svg>
                        {E.cloning}
                      {:else}
                        <svg width="16" height="16" viewBox="0 0 16 16" fill="none"><path d="M8 12V3M4 7l4-4 4 4" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/></svg>
                        {E.chooseLocationClone}
                      {/if}
                    </button>
                    <button class="welcome-btn secondary" on:click={handleCancelClone} disabled={cloning}>{E.back}</button>
                  </div>
                  <p class="clone-hint">{isSwuthesisGithubUrl(cloneUrl) && cloneExamplesOnly ? E.cloneHintSwuthesisExample : E.cloneHint}</p>
                </div>
              {:else}
                <div class="welcome-icon"><Logo size={44} /></div>
                <h2 class="welcome-title">{E.welcomeTitle}</h2>
                <p class="welcome-desc">{E.welcomeDesc}</p>
                <div class="welcome-actions">
                  <button class="welcome-btn primary" on:click={handleNewProject}>
                    <svg width="16" height="16" viewBox="0 0 16 16" fill="none"><path d="M8 3v10M3 8h10" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/></svg>
                    {E.newProject}
                  </button>
                  <button class="welcome-btn secondary" on:click={handleOpenDirectory}>
                    <svg width="16" height="16" viewBox="0 0 16 16" fill="none"><path d="M2 13V3a1 1 0 011-1h4l2 2h4a1 1 0 011 1v8a1 1 0 01-1 1H3a1 1 0 01-1-1z" stroke="currentColor" stroke-width="1.3"/></svg>
                    {E.welcomeOpenFolder}
                  </button>
                  <button class="welcome-btn secondary" on:click={handleShowCloneForm}>
                    <svg width="16" height="16" viewBox="0 0 16 16" fill="none"><path d="M15 5.5a3.5 3.5 0 01-5.55 2.83L6.83 11H5v1.5H3.5V14H1v-2.5l5.17-5.17A3.5 3.5 0 1115 5.5zm-2 0a1.5 1.5 0 10-3 0 1.5 1.5 0 003 0z" fill="currentColor"/></svg>
                    {E.cloneRepository}
                  </button>
                  <button class="welcome-btn secondary" on:click={handleLoadBundledBibtexExample} disabled={loadingBundledExample} title={E.ttBuiltInBibtex}>
                    {#if loadingBundledExample}
                      <svg width="16" height="16" viewBox="0 0 16 16" fill="none"><circle cx="8" cy="8" r="6" stroke="currentColor" stroke-width="1.3" stroke-dasharray="8 4" class="spin"/></svg>
                    {:else}
                      <svg width="16" height="16" viewBox="0 0 16 16" fill="none"><path d="M3 14V3a1 1 0 011-1h5l2 2h3a1 1 0 011 1v9a1 1 0 01-1 1H4a1 1 0 01-1-1z" stroke="currentColor" stroke-width="1.2"/><path d="M5 6h6M5 9h4" stroke="currentColor" stroke-width="1.2" stroke-linecap="round"/></svg>
                    {/if}
                    {E.builtInBibtex}
                  </button>
                </div>
              {/if}
            </div>
          </div>
        {/if}
      </div>
    </div>
  </div>

  <StatusBar
    {cursorLine}
    {cursorCol}
    {charCount}
    {wordCount}
    entryPath={$entryPoint ?? ''}
    compileTarget={currentCompileTarget}
    synctexLine={synctexStatusLine}
    synctexTitle={synctexStatusTitle}
    refsLine={refsStatusLine}
    refsTitle={refsStatusTitle}
  />

  <CommandPalette {commands} />
  <SnippetPicker onInsert={handleSnippetInsert} />
  <ProjectSearchPanel
    onNavigate={gotoEditorLocation}
    onContentApplied={handleSearchContentApplied}
  />
  <EntryPointPicker />
  {#if gitPanelLoaded}
    {#await import('$lib/ui/GitPanel.svelte') then { default: GitPanel }}
      <GitPanel onBranchSwitch={handleGitBranchSwitch} onInitRepo={handleGitInit} />
    {/await}
  {/if}
  {#if collabPanelLoaded}
    {#await import('$lib/ui/CollabPanel.svelte') then { default: CollabPanel }}
      <CollabPanel
        onCreateRoom={handleCreateCollabRoom}
        onJoinRoom={handleJoinCollabRoom}
        onLeaveRoom={handleLeaveCollab}
      />
    {/await}
  {/if}
</div>

<style>
  .editor-app { height: 100vh; display: flex; flex-direction: column; background: var(--bg-deep); overflow: hidden; }

  .topbar { height: var(--topbar-h); background: var(--bg-surface); border-bottom: 1px solid var(--border); display: flex; align-items: center; justify-content: space-between; padding: 0 10px; flex-shrink: 0; gap: 10px; flex-wrap: nowrap; overflow-x: auto; }
  .topbar-left { display: flex; align-items: center; gap: 12px; min-width: 0; }
  .logo { display: flex; align-items: center; gap: 6px; text-decoration: none; flex-shrink: 0; }
  .logo-icon { display: flex; align-items: center; color: var(--accent); }
  .logo-text { font-family: var(--font-brand); font-style: italic; font-size: 16px; color: var(--text-primary); }
  .file-info { display: flex; align-items: center; gap: 5px; min-width: 0; }
  .filename { font-size: 12px; color: var(--text-secondary); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; font-family: var(--font-editor); }
  .save-dot { width: 6px; height: 6px; border-radius: 50%; flex-shrink: 0; }
  .save-dot.saved { background: var(--success); }
  .save-dot.unsaved { background: var(--accent); }

  .topbar-actions { display: flex; align-items: center; gap: 0; flex-shrink: 0; flex-wrap: nowrap; }
  .topbar-group { display: flex; align-items: center; gap: 2px; flex-shrink: 0; }
  .action-btn { display: flex; align-items: center; gap: 5px; padding: 5px 10px; font-size: 11.5px; font-weight: 500; color: var(--text-muted); white-space: nowrap; flex-shrink: 0; }
  .action-btn:hover:not(:disabled) { background: var(--bg-hover); color: var(--text-primary); }
  .action-btn:disabled { opacity: 0.35; cursor: default; }
  .action-btn.accent { background: var(--accent); color: #111; }
  .action-btn.accent:hover:not(:disabled) { background: var(--accent-hover); color: #111; }
  .action-btn span { display: none; }
  @media (min-width: 768px) { .action-btn span { display: inline; } }
  .engine-picker { display: inline-flex; align-items: center; gap: 6px; font-size: 10px; color: var(--text-muted); margin-left: 6px; white-space: nowrap; flex-shrink: 0; }
  .engine-picker { position: relative; }
  .engine-picker select {
    background: var(--bg-hover);
    color: var(--text-primary);
    border: 1px solid var(--border);
    font-size: 11px;
    padding: 2px 6px;
    height: 24px;
  }
  .engine-picker select:disabled { opacity: 0.6; }
  .engine-help-btn {
    width: 16px;
    height: 16px;
    border-radius: 50%;
    border: 1px solid var(--border);
    color: var(--text-muted);
    background: var(--bg-elevated);
    font-size: 10px;
    line-height: 1;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    padding: 0;
  }
  .engine-help-btn:hover { color: var(--text-primary); border-color: var(--accent); }
  .engine-help-pop {
    position: absolute;
    top: 28px;
    right: 0;
    width: 280px;
    padding: 8px 10px;
    background: var(--bg-elevated);
    border: 1px solid var(--border);
    color: var(--text-secondary);
    font-size: 11px;
    line-height: 1.45;
    z-index: 20;
    box-shadow: 0 6px 18px rgba(0, 0, 0, 0.28);
  }
  .separator { width: 1px; height: 16px; background: var(--border); margin: 0 8px; flex-shrink: 0; }

  .editor-chrome { height: 32px; background: var(--bg-surface); border-bottom: 1px solid var(--border); display: flex; align-items: center; padding: 0; flex-shrink: 0; gap: 2px; min-width: 0; flex-wrap: nowrap; overflow-x: auto; }
  .editor-chrome.aligned { gap: 0; overflow: hidden; }
  .chrome-side { display: flex; align-items: center; min-width: 0; height: 100%; }
  .chrome-editor { flex: 1; overflow: hidden; }
  .editor-chrome.aligned .chrome-editor,
  .editor-chrome.aligned .chrome-preview { flex: 0 0 auto; overflow-x: auto; }
  .chrome-preview { flex: 0 0 auto; margin-left: auto; }
  .editor-chrome.aligned .chrome-preview { margin-left: 0; }
  .chrome-split { width: 3px; align-self: stretch; flex-shrink: 0; background: var(--border); }
  .chrome-spacer { flex: 1; min-width: 8px; }
  .preview-edge { margin-left: auto; }
  .toolbar-group:first-child { padding-left: 4px; }
  .toolbar-group:first-child:has(.edge-toggle) { padding-left: 0; }
  .editor-chrome :global(.tab-bar) { flex: 1; min-width: 0; height: 100%; background: transparent; border-bottom: none; }
  .toolbar-group { display: flex; align-items: center; gap: 1px; flex-shrink: 0; flex-wrap: nowrap; }
  .tool-btn { display: flex; align-items: center; gap: 3px; padding: 4px 7px; color: var(--text-muted); font-size: 11.5px; white-space: nowrap; flex-shrink: 0; }
  .edge-toggle { align-self: stretch; width: 32px; height: auto; justify-content: center; padding: 0; border-left: 1px solid var(--border); border-radius: 0; }
  .toolbar-group:first-child .edge-toggle { border-left: none; border-right: 1px solid var(--border); }
  .tool-btn:hover { background: var(--bg-hover); color: var(--text-primary); }
  .tool-btn.active { background: var(--accent-dim); color: var(--accent); }
  .tool-sep { width: 1px; height: 14px; background: var(--border); margin: 0 3px; }

  .main-area { flex: 1; display: flex; overflow: hidden; min-height: 0; }
  .sidebar { width: var(--sidebar-w); background: var(--bg-surface); border-right: 1px solid var(--border); display: flex; flex-direction: column; overflow-y: auto; flex-shrink: 0; }
  .workspace { flex: 1; display: flex; flex-direction: column; min-width: 0; overflow: hidden; }
  .editor-area { flex: 1; display: flex; overflow: hidden; min-height: 0; position: relative; background: var(--bg-deep); }
  .editor-area.stacked { flex-direction: column; }
  .editor-area.stacked .editor-pane,
  .editor-area.stacked .preview-pane { min-width: 0; min-height: 0; width: 100%; max-width: 100%; }
  .editor-pane { flex: 1; display: flex; flex-direction: column; min-width: 0; overflow: hidden; }
  .preview-pane.preview-full { flex: 1; min-width: 0; width: auto; }
  .resize-overlay { position: absolute; inset: 0; z-index: 10; cursor: col-resize; }
  .resize-overlay.row { cursor: row-resize; }
  .cm-wrapper { flex: 1; overflow: hidden; }
  .cm-wrapper :global(.cm-editor) { height: 100%; }
  .cm-wrapper :global(.cm-scroller) {
    scrollbar-width: none;
    -ms-overflow-style: none;
  }
  .cm-wrapper :global(.cm-scroller)::-webkit-scrollbar {
    width: 0;
    height: 0;
    display: none;
  }

  .preview-pane { display: flex; flex-direction: column; flex: 1; min-width: 280px; overflow: hidden; background: var(--bg-elevated); }
  .editor-chrome .preview-header { height: 100%; border-bottom: none; padding: 0; overflow: visible; }
  .preview-zoom { display: flex; align-items: center; flex-shrink: 0; min-width: 0; }
  .preview-zoom:empty { display: none; }
  .preview-tab { padding: 5px 12px; font-size: 11px; font-weight: 500; color: var(--text-muted); white-space: nowrap; flex-shrink: 0; }
  .preview-tab:hover { color: var(--text-secondary); }
  .preview-tab.active { color: var(--text-primary); background: var(--bg-hover); }
  .preview-content { flex: 1; overflow: hidden; display: flex; }

  .log-content { flex: 1; min-height: 0; overflow-y: auto; padding: 8px; font-family: var(--font-editor); font-size: 11px; -webkit-overflow-scrolling: touch; }
  .log-structured {
    flex: 1;
    min-height: 0;
    width: 100%;
    overflow-x: hidden;
    overflow-y: auto;
    -webkit-overflow-scrolling: touch;
    overscroll-behavior: contain;
  }
  .log-section-head {
    flex-shrink: 0;
    display: flex;
    align-items: center;
    gap: 10px;
    padding: 8px 10px 4px;
    font-size: 10px;
    font-weight: 600;
    letter-spacing: 0.06em;
    text-transform: uppercase;
    color: var(--text-muted);
    border-bottom: 1px solid var(--border);
  }
  .log-copy {
    display: inline-flex;
    align-items: center;
    gap: 4px;
    margin-left: auto;
    padding: 2px 6px;
    font-size: 11px;
    font-weight: 500;
    letter-spacing: 0;
    text-transform: none;
    color: var(--text-secondary);
  }
  .log-copy:hover { color: var(--text-primary); background: var(--bg-hover); }
  /* Natural height inside .log-structured so diagnostics + raw share one scrollport. */
  .log-structured .log-raw {
    overflow: visible;
  }
  .log-structured .preview-empty {
    min-height: 120px;
    height: auto;
  }
  .log-entry { padding: 2px 6px; color: var(--text-secondary); margin-bottom: 1px; white-space: pre-wrap; word-break: break-all; }
  .log-entry.error { color: var(--error); }
  .log-entry.success { color: var(--success); }

  .welcome-state { flex: 1; display: flex; align-items: center; justify-content: center; overflow-y: auto; padding: 32px 20px; }
  .welcome-content { text-align: center; max-width: 560px; }
  .welcome-icon { margin: 0 auto 16px; display: flex; align-items: center; justify-content: center; color: var(--accent); }
  .welcome-title { font-size: 20px; font-weight: 600; color: var(--text-primary); margin-bottom: 6px; }
  .welcome-desc { color: var(--text-secondary); font-size: 13px; margin-bottom: 24px; }
  .welcome-actions { display: flex; align-items: center; justify-content: center; gap: 8px; margin-bottom: 24px; flex-wrap: wrap; }
  .welcome-btn { display: flex; align-items: center; gap: 6px; padding: 8px 16px; font-size: 13px; font-weight: 500; }
  .welcome-btn.primary { background: var(--accent); color: #111; }
  .welcome-btn.primary:hover { background: var(--accent-hover); }
  .welcome-btn.secondary { background: var(--bg-surface); color: var(--text-secondary); border: 1px solid var(--border); }
  .welcome-btn.secondary:hover { background: var(--bg-hover); color: var(--text-primary); }

  .clone-form { width: 100%; max-width: 380px; display: flex; flex-direction: column; gap: 10px; text-align: left; }
  .clone-field { display: flex; flex-direction: column; gap: 3px; }
  .clone-field label { font-size: 11px; font-weight: 500; color: var(--text-secondary); font-family: var(--font-editor); }
  .clone-input { width: 100%; padding: 7px 10px; font-size: 12.5px; font-family: var(--font-editor); background: var(--bg-elevated); color: var(--text-primary); border: 1px solid var(--border); outline: none; }
  .clone-input:focus { border-color: var(--accent); }
  .clone-preset-list {
    display: flex;
    flex-direction: column;
    align-items: flex-start;
    gap: 2px;
    margin-top: 2px;
  }
  .clone-preset-btn {
    align-self: flex-start;
    margin-top: 0;
    padding: 0;
    font-size: 11px;
    color: var(--accent);
    background: transparent;
    border: none;
    cursor: pointer;
    text-decoration: underline;
    font-family: inherit;
  }
  .clone-preset-btn:hover { color: var(--accent-hover); }
  .clone-checkbox-row {
    display: flex;
    align-items: flex-start;
    gap: 8px;
    font-size: 11.5px;
    color: var(--text-secondary);
    line-height: 1.45;
    cursor: pointer;
    user-select: none;
  }
  .clone-checkbox-row input { margin-top: 2px; flex-shrink: 0; }
  .clone-actions { display: flex; gap: 6px; margin-top: 4px; }
  .clone-actions .welcome-btn { flex: 1; justify-content: center; }
  .clone-hint { font-size: 10.5px; color: var(--text-muted); line-height: 1.5; text-align: center; margin-top: 4px; }
  .save-pdf { display: inline-flex; align-items: center; gap: 2px; flex-shrink: 0; white-space: nowrap; }

  .error-badge {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    min-width: 14px;
    height: 14px;
    padding: 0 3px;
    margin-left: 3px;
    font-size: 9px;
    font-weight: 700;
    font-family: var(--font-editor);
    background: var(--warning);
    color: #000;
  }
  .error-badge.has-errors {
    background: var(--error);
    color: white;
  }

  .error-item {
    display: grid;
    grid-template-columns: auto minmax(0, 1fr);
    column-gap: 6px;
    row-gap: 2px;
    align-items: start;
    padding: 6px 8px;
    margin-bottom: 2px;
    font-size: 11.5px;
    font-family: var(--font-editor);
    line-height: 1.5;
    width: 100%;
    text-align: left;
    background: transparent;
    border: none;
    color: inherit;
    cursor: default;
  }
  .error-item.clickable,
  .error-item.first-fatal {
    cursor: pointer;
  }
  .error-item.clickable:hover,
  .error-item.first-fatal:hover {
    filter: brightness(1.08);
  }
  .error-item.is-error { background: rgba(224, 108, 117, 0.06); }
  .error-item.is-warning { background: rgba(229, 192, 123, 0.06); }
  .error-item.first-fatal {
    background: rgba(224, 108, 117, 0.14);
    border-bottom: 2px solid rgba(224, 108, 117, 0.35);
    margin-bottom: 6px;
  }
  .fatal-label {
    display: block;
    font-size: 10px;
    font-weight: 700;
    letter-spacing: 0.04em;
    text-transform: uppercase;
    color: var(--error, #e06c75);
    margin-bottom: 2px;
  }
  .error-lead {
    display: flex;
    align-items: flex-start;
    gap: 6px;
    min-width: 0;
  }
  .diag-source {
    flex-shrink: 0;
    font-size: 9px;
    line-height: 1.6;
    text-transform: uppercase;
    letter-spacing: 0.05em;
    color: var(--text-muted);
    border: 1px solid var(--border);
    border-radius: 3px;
    padding: 0 4px;
  }
  .stale-badge {
    margin-left: 4px;
    font-size: 9px;
    text-transform: uppercase;
    letter-spacing: 0.04em;
    padding: 1px 5px;
    border-radius: 3px;
    background: rgba(229, 192, 123, 0.25);
    color: var(--warning, #e5c07b);
  }
  .stale-banner {
    flex-shrink: 0;
    padding: 6px 10px;
    font-size: 11px;
    background: rgba(229, 192, 123, 0.15);
    color: var(--warning, #e5c07b);
    border-bottom: 1px solid var(--border);
  }
  .preview-content.is-stale {
    display: flex;
    flex-direction: column;
  }
  .error-type-badge {
    grid-row: 1;
    width: 16px;
    height: 16px;
    display: flex;
    align-items: center;
    justify-content: center;
    font-size: 9px;
    font-weight: 700;
  }
  .err-badge { background: var(--error); color: white; }
  .warn-badge { background: var(--warning); color: #000; }
  .error-text {
    grid-column: 2;
    min-width: 0;
    display: flex;
    flex-direction: column;
    gap: 3px;
  }
  .error-msg { min-width: 0; color: var(--text-primary); white-space: normal; overflow-wrap: anywhere; word-break: break-word; }
  .error-context {
    font-family: ui-monospace, monospace;
    font-size: 10.5px;
    color: var(--text-muted);
    overflow-wrap: anywhere;
    word-break: break-word;
    white-space: pre-wrap;
  }
  /* Below the message so long TeX Live paths cannot shrink the text column. */
  .error-line {
    grid-column: 2;
    justify-self: start;
    max-width: 100%;
    font-size: 10px;
    color: var(--text-muted);
    padding: 0 4px;
    background: var(--bg-hover);
    overflow-wrap: anywhere;
    word-break: break-all;
  }
  .preview-empty { display: flex; align-items: center; justify-content: center; height: 100%; color: var(--text-muted); font-size: 12px; }

  @media (max-width: 600px) { .logo-text { display: none; } }

  .action-btn.git-active { color: var(--accent); }
  .action-btn.git-active:hover { color: var(--accent); }
  .action-btn.download-dir-active { color: var(--accent); }
  .action-btn.download-dir-active:hover { color: var(--accent); }
  .git-change-badge {
    font-size: 9px;
    font-weight: 700;
    font-family: var(--font-editor);
    background: var(--accent);
    color: #111;
    padding: 0 4px;
    min-width: 14px;
    text-align: center;
    line-height: 14px;
    flex-shrink: 0;
  }

  .action-btn.collab-active { color: var(--accent); }
  .action-btn.collab-active:hover { color: var(--accent); }

  :global(.spin) { animation: spin 1s linear infinite; transform-origin: center; }
  @keyframes spin { to { transform: rotate(360deg); } }
</style>
