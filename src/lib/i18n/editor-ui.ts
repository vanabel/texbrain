import type { AppLocale } from './locale';

/** Replace `{key}` placeholders in a template string. */
export function expandEditorTemplate(template: string, vars: Record<string, string | number>): string {
  let out = template;
  for (const [k, v] of Object.entries(vars)) {
    out = out.split(`{${k}}`).join(String(v));
  }
  return out;
}

export type EditorUi = {
  // Command palette
  cmdNewProject: string;
  cmdOpenFolder: string;
  cmdOpenFile: string;
  cmdSaveCompile: string;
  cmdSaveAs: string;
  /** Pick a folder used to auto-extract project ZIP saves (no project folder open). */
  cmdSetDownloadDir: string;
  cmdClearDownloadDir: string;
  cmdCompile: string;
  cmdToggleSidebar: string;
  cmdTogglePreview: string;
  cmdToggleEditor: string;
  cmdInsertSnippet: string;
  cmdShowPreview: string;
  cmdShowLog: string;
  cmdProjectSearch: string;
  cmdToggleGit: string;
  cmdToggleCollab: string;
  cmdToggleTheme: string;
  cmdToggleVim: string;
  cmdToggleFullscreen: string;
  cmdToggleSplit: string;
  palettePlaceholder: string;
  paletteNoResults: string;

  // Top bar
  openFolder: string;
  openFile: string;
  save: string;
  /** Top-bar: choose download/extract folder when no project folder is open. */
  setDownloadDir: string;
  /** Top-bar label when a download directory is already set. Use {name}. */
  downloadDirSet: string;
  clearDownloadDir: string;
  ttSetDownloadDir: string;
  ttDownloadDirSet: string;
  compile: string;
  compiling: string;
  /** Compile button label while BusyTeX WASM/runtime is loading before TeX runs */
  compilingBusyTex: string;
  /** Compile log line when starting BusyTeX warmup */
  busyTexWarmupLog: string;
  engine: string;
  compileMode: string;
  optActiveTab: string;
  optEntryPoint: string;
  entryLabel: string;
  targetLabel: string;
  /** When entry path equals compile target, single label (no duplicate path). */
  statusEntryTargetMerged: string;
  entryTooltip: string;
  targetTooltip: string;
  git: string;
  collab: string;
  collabTooltip: string;
  github: string;
  ttOpenFileShortcut: string;
  ttSaveShortcut: string;
  ttCompileShortcut: string;
  ttGitShortcut: string;
  ttEngine: string;
  ttEngineBehavior: string;
  ttCompileMode: string;

  unsavedTooltip: string;
  savedTooltip: string;

  // Toolbar
  ttSidebar: string;
  ttBold: string;
  ttItalic: string;
  ttUnderline: string;
  ttSnippets: string;
  snippetsLabel: string;
  ttCommandPalette: string;
  ttVim: string;
  ttVimOff: string;
  ttVimOn: string;
  ttSnippetRemap: string;
  ttPreview: string;
  ttFullscreen: string;
  ttSplitVertical: string;
  ttSplitHorizontal: string;
  ttEditorOnly: string;

  // Sidebar
  sidebarTabFiles: string;
  sidebarTabOutline: string;
  sidebarTabReferences: string;
  refsCitations: string;
  refsLabels: string;
  refsEquations: string;
  refsNoProject: string;
  refsNoBib: string;
  refsNoLabels: string;
  refsNoEquations: string;
  refsFilterCitations: string;
  refsFilterLabels: string;
  refsFilterEquations: string;
  tocNoFile: string;
  tocNotTex: string;
  tocEmpty: string;
  tocExpand: string;
  tocCollapse: string;

  // Preview pane
  tabPreview: string;
  tabErrors: string;
  tabWarnings: string;
  tabLog: string;
  tabSteps: string;
  savePdf: string;
  ttSavePdf: string;
  copyLog: string;
  ttCopyLog: string;
  downloadBbl: string;
  ttDownloadBbl: string;
  noErrors: string;
  noWarnings: string;
  noLogYet: string;
  noStepsYet: string;
  linePrefix: string;
  firstFatal: string;
  pdfStaleBadge: string;
  pdfStaleTitle: string;
  diagnosticStatic: string;
  diagnosticCompiler: string;
  searchTitle: string;
  searchPlaceholder: string;
  searchReplacePlaceholder: string;
  searchRun: string;
  searchCaseSensitive: string;
  searchRegex: string;
  searchShowReplace: string;
  searchApplySelected: string;
  searchSelectAll: string;
  searchSelectNone: string;
  searchNoResults: string;
  searchHint: string;
  /** Use {n} */
  searchApplied: string;
  /** Use {n} — replacements written to disk */
  searchAppliedDisk: string;
  /** Use {n} — files that failed to write */
  searchWritePartial: string;
  logStructuredHeading: string;
  logRawHeading: string;
  toastSynctexNoMatch: string;
  toastSynctexNoTabMatch: string;
  toastSynctexUnavailable: string;
  pdfZoomFitPage: string;
  pdfZoomFitWidth: string;
  pdfZoomActual: string;
  pdfZoomIn: string;
  pdfZoomOut: string;
  ttPdfZoomFitPage: string;
  ttPdfZoomFitWidth: string;
  ttPdfZoomActual: string;
  ttPdfZoomIn: string;
  ttPdfZoomOut: string;

  // Welcome / clone
  welcomeTitle: string;
  welcomeDesc: string;
  newProject: string;
  welcomeOpenFolder: string;
  cloneRepository: string;
  builtInBibtex: string;
  ttBuiltInBibtex: string;
  cloneTitle: string;
  cloneDesc: string;
  labelRepoUrl: string;
  clonePresetExamples: string;
  clonePresetSwuthesis: string;
  clonePresetElegantbook: string;
  labelCloneBranch: string;
  cloneBranchPlaceholder: string;
  labelProjectName: string;
  cloneExamplesOnly: string;
  cloneExamplesOnlySwuthesis: string;
  cloning: string;
  chooseLocationClone: string;
  back: string;
  cloneHint: string;
  cloneHintSwuthesisExample: string;
  promptFolderName: string;

  // Toasts & errors
  toastClose: string;
  toastHistoryShort: string;
  toastHistoryTitle: string;
  toastHistoryClear: string;
  toastHistoryEmpty: string;
  toastExportNoFile: string;
  toastExportNoProject: string;
  toastExported: string;
  toastExportFailed: string;
  toastFileSaved: string;
  toastFileDownloaded: string;
  toastSaveFailed: string;
  toastProjectExportEmpty: string;
  /** Use {n} {dir} */
  toastProjectExtracted: string;
  /** Use {name} */
  toastProjectZipDownloaded: string;
  /** Use {name} */
  toastProjectZipSaved: string;
  /** Use {name} */
  toastDownloadDirSet: string;
  toastDownloadDirCleared: string;
  /** Use {msg} */
  toastDownloadDirFailed: string;
  toastCollabStarted: string;
  toastCollabJoined: string;
  toastCloneCors: string;
  toastCloneFailed: string;
  /** Shown when a Vite chunk fails to load after deploy (stale tab). */
  toastCompileChunkStale: string;
  /** Use {file} {main} */
  toastSwuthesisSetupRedirect: string;
  toastCopyLogSuccess: string;
  toastCopyLogFailed: string;

  // Status bar
  statusCompiling: string;
  statusReady: string;
  statusError: string;
  statusIdle: string;
  statusChars: string;
  statusWords: string;
  statusUtf8: string;
  statusLatex: string;
  statusCredit: string;
  /** Use {line} and {col} */
  statusLineCol: string;
  /** Status bar: PDF inverse (shown when SyncTeX is available). */
  statusBarSynctexPdfToSource: string;
  /** Status bar: editor forward jump to PDF (double-click). */
  statusBarSynctexEditorToPdf: string;
  /** Status bar: references panel click / modifier-click. */
  statusBarRefsClick: string;
  /** Tooltip for references status bar line. */
  ttStatusBarRefs: string;
  /** Status bar: native title for the SyncTeX hint strip. */
  ttStatusBarSynctex: string;

  // Collaboration panel
  collabPanelTitle: string;
  /** How-it-works title + ordered steps at the top of the collab panel. */
  collabFlowTitle: string;
  collabFlowSteps: string[];
  collabClose: string;
  yourName: string;
  namePlaceholder: string;
  connected: string;
  connecting: string;
  shareCode: string;
  accessPin: string;
  copyShareCode: string;
  copyAccessPin: string;
  copyJoinLink: string;
  shareQrLabel: string;
  shareQrShow: string;
  shareQrHide: string;
  shareHintEncrypt: string;
  collaborators: string;
  waitingPeers: string;
  /** Shown when WebRTC links exist but awareness names have not arrived yet. */
  peersLinkedSyncing: string;
  leaveSession: string;
  chatTitle: string;
  chatEmpty: string;
  chatPlaceholder: string;
  chatSend: string;
  chatCopy: string;
  chatCopied: string;
  chatCopyFailed: string;
  chatSessionOnly: string;
  startSession: string;
  starting: string;
  startCollab: string;
  startHintEncrypt: string;
  or: string;
  joinSession: string;
  labelShareCode: string;
  pasteCodePlaceholder: string;
  joinPinLabel: string;
  joinPinPlaceholder: string;
  joining: string;
  joinBtn: string;
  toastNameFirst: string;
  toastPasteCode: string;
  toastInvalidCode: string;
  toastCreateFailed: string;
  toastJoinFailed: string;
  toastCollabWaitingHostFiles: string;
  toastCollabNoHostFiles: string;
  toastLeftSession: string;
  toastCodeCopied: string;
  toastPinCopied: string;
  toastJoinLinkCopied: string;
  unknownError: string;
};

export const editorUi: Record<AppLocale, EditorUi> = {
  en: {
    cmdNewProject: 'New Project',
    cmdOpenFolder: 'Open Folder',
    cmdOpenFile: 'Open File',
    cmdSaveCompile: 'Save + Compile',
    cmdSaveAs: 'Save As...',
    cmdSetDownloadDir: 'Set download directory…',
    cmdClearDownloadDir: 'Clear download directory',
    cmdCompile: 'Compile',
    cmdToggleSidebar: 'Toggle Sidebar',
    cmdTogglePreview: 'Toggle Preview',
    cmdToggleEditor: 'Toggle Source Editor',
    cmdInsertSnippet: 'Insert Snippet',
    cmdShowPreview: 'Show Preview',
    cmdShowLog: 'Show Log',
    cmdProjectSearch: 'Search in Project…',
    cmdToggleGit: 'Toggle Git Panel',
    cmdToggleCollab: 'Toggle Collaboration Panel',
    cmdToggleTheme: 'Toggle Light / Dark',
    cmdToggleVim: 'Toggle Vim mode',
    cmdToggleFullscreen: 'Toggle fullscreen',
    cmdToggleSplit: 'Toggle side-by-side / stacked layout',
    palettePlaceholder: 'Type a command...',
    paletteNoResults: 'No matching commands',

    openFolder: 'Open Folder',
    openFile: 'Open File',
    save: 'Save',
    setDownloadDir: 'Download dir',
    downloadDirSet: 'Dir: {name}',
    clearDownloadDir: 'Clear',
    ttSetDownloadDir:
      'Choose a folder to auto-extract the project on Save (when no project folder is open). Without a folder, Save downloads a ZIP.',
    ttDownloadDirSet:
      'Download directory: {name}. Save writes/extracts the whole project here. Click to change.',
    compile: 'Compile',
    compiling: 'Compiling...',
    compilingBusyTex: 'Loading BusyTeX…',
    busyTexWarmupLog:
      '[BusyTeX] Loading runtime (WASM / data). First visit or empty cache can take several minutes on a slow network.',
    engine: 'Engine',
    compileMode: 'Compile',
    optActiveTab: 'Active Tab',
    optEntryPoint: 'Entry Point',
    entryLabel: 'Entry:',
    targetLabel: 'Target:',
    statusEntryTargetMerged: 'Entry / target:',
    entryTooltip: 'Project entry file used by Entry Point mode, and as fallback for Active Tab mode.',
    targetTooltip: 'Last resolved compile target',
    git: 'Git',
    collab: 'Collab',
    collabTooltip: 'Collaboration — start or join a session; copy share code when hosting',
    github: 'GitHub',
    ttOpenFileShortcut: 'Open File (Ctrl+O)',
    ttSaveShortcut: 'Save (Ctrl+S)',
    ttCompileShortcut: 'Compile (Ctrl+Enter)',
    ttGitShortcut: 'Git (Ctrl+G)',
    ttEngine: 'Compilation engine',
    ttEngineBehavior:
      'SwiftLaTeX (pdfLaTeX) uses TeXLive cache (first run slower, later runs faster). BusyTeX (XeLaTeX/BibTeX pipeline) does not use TeXbrain TeXLive warmup.',
    ttCompileMode: 'Main file selection mode',

    unsavedTooltip: 'Unsaved changes',
    savedTooltip: 'Saved',

    ttSidebar: 'Toggle Sidebar (Ctrl+B)',
    ttBold: 'Bold',
    ttItalic: 'Italic',
    ttUnderline: 'Underline',
    ttSnippets: 'Insert Snippet (Ctrl+/)',
    snippetsLabel: 'Snippets',
    ttCommandPalette: 'Command palette (⌘K)',
    ttVim: 'Vim mode',
    ttVimOff:
      'Vim mode is off. Snippet fields: Ctrl+J next, Ctrl+K previous. Command palette: ⌘K.',
    ttVimOn:
      'Vim mode is on. Ctrl+J and Ctrl+K do not clash with Vim defaults, so they still move snippet fields. Escape closes the completion menu, then Vim leaves insert mode. Enter accepts a completion; in normal mode it stays with Vim. Arrow keys move the menu selection while it is open.',
    ttSnippetRemap: 'Snippet jumps moved to {next} / {prev} because those keys clash with Vim.',
    ttPreview: 'Toggle Preview (Ctrl+P)',
    ttFullscreen: 'Fullscreen (Ctrl+Shift+Enter)',
    ttSplitVertical: 'Stack editor and preview',
    ttSplitHorizontal: 'Place editor and preview side by side',
    ttEditorOnly: 'Toggle source editor — PDF only (Ctrl+Shift+P)',

    sidebarTabFiles: 'Files',
    sidebarTabOutline: 'Outline',
    sidebarTabReferences: 'Refs',
    refsCitations: 'Citations',
    refsLabels: 'Labels',
    refsEquations: 'Equations',
    refsNoProject: 'Open a project to list references',
    refsNoBib: 'No keys in .bib or .bbl yet',
    refsNoLabels: 'No \\label{…} found yet',
    refsNoEquations: 'No numbered equations found',
    refsFilterCitations: 'Filter citation keys…',
    refsFilterLabels: 'Filter labels…',
    refsFilterEquations: 'Filter by number or label…',
    tocNoFile: 'Open a file to see its outline',
    tocNotTex: 'Outline is available for .tex files only',
    tocEmpty: 'No \\section, \\chapter, etc. in this file',
    tocExpand: 'Expand section',
    tocCollapse: 'Collapse section',

    tabPreview: 'Preview',
    tabErrors: 'Errors',
    tabWarnings: 'Warnings',
    tabLog: 'Log',
    tabSteps: 'Steps',
    savePdf: 'Save PDF',
    ttSavePdf: 'Save PDF',
    copyLog: 'Copy Log',
    ttCopyLog: 'Copy compilation log',
    downloadBbl: 'Download BBL',
    ttDownloadBbl: 'Download BBL',
    noErrors: 'No errors',
    noWarnings: 'No warnings',
    noLogYet: 'No compilation log yet',
    noStepsYet: 'No compile steps yet',
    linePrefix: 'line',
    firstFatal: 'First error',
    pdfStaleBadge: 'stale',
    pdfStaleTitle: 'PDF may be out of date — recompile to refresh',
    diagnosticStatic: 'static',
    diagnosticCompiler: 'compiler',
    searchTitle: 'Search in project',
    searchPlaceholder: 'Find in .tex / .bib / …',
    searchReplacePlaceholder: 'Replace with…',
    searchRun: 'Search',
    searchCaseSensitive: 'Case sensitive',
    searchRegex: 'Regex',
    searchShowReplace: 'Replace',
    searchApplySelected: 'Apply selected',
    searchSelectAll: 'Select all',
    searchSelectNone: 'Select none',
    searchNoResults: 'No matches',
    searchHint: 'Enter a query and press Search (or Enter)',
    searchApplied: 'Applied {n} replacement(s)',
    searchAppliedDisk: 'Applied {n} replacement(s) and saved to disk',
    searchWritePartial: '{n} file(s) could not be written to disk',
    logStructuredHeading: 'Diagnostics',
    logRawHeading: 'Raw log',
    toastSynctexNoMatch: 'SyncTeX: no source region near this click',
    toastSynctexNoTabMatch:
      'SyncTeX: found a source path in synctex, but no .tex file in this project matches it (re-open the project folder and recompile)',
    toastSynctexUnavailable: 'SyncTeX: compile with SyncTeX enabled (e.g. BusyTeX XeLaTeX)',
    pdfZoomFitPage: 'Page',
    pdfZoomFitWidth: 'Width',
    pdfZoomActual: '100%',
    pdfZoomIn: '+',
    pdfZoomOut: '−',
    ttPdfZoomFitPage: 'Fit page in window',
    ttPdfZoomFitWidth: 'Fit page width',
    ttPdfZoomActual: 'Actual size (100%)',
    ttPdfZoomIn: 'Zoom in',
    ttPdfZoomOut: 'Zoom out',

    welcomeTitle: 'Welcome to TeXbrain',
    welcomeDesc: 'Open a project folder or create a new one to get started',
    newProject: 'New Project',
    welcomeOpenFolder: 'Open Folder',
    cloneRepository: 'Clone Repository',
    builtInBibtex: 'Built-in BibTeX + MetaPost example',
    ttBuiltInBibtex:
      'Same-origin zip bundled at build time — works on any static host without GitHub or CORS',
    cloneTitle: 'Clone Repository',
    cloneDesc: 'Clone a Git repository and open it as a project',
    labelRepoUrl: 'Repository URL',
    clonePresetExamples: 'Use official TeXbrain repo (BibTeX + MetaPost EN/ZH example)',
    clonePresetSwuthesis: 'Use SWUThesis (branch online-texbrain)',
    clonePresetElegantbook: 'Use texbrain-elegantbook (ElegantBook CN + BusyTeX fonts)',
    labelCloneBranch: 'Branch or tag (optional)',
    cloneBranchPlaceholder: 'e.g. main, online-texbrain — leave empty for default',
    labelProjectName: 'Project Name',
    cloneExamplesOnly: 'Only download examples/ (GitHub zip, smaller — no git history)',
    cloneExamplesOnlySwuthesis:
      'Download a compilable example only (main documents, class, cover figures, and codes — no manual PDF or .dtx)',
    cloning: 'Cloning...',
    chooseLocationClone: 'Choose Location & Clone',
    back: 'Back',
    cloneHint:
      "You'll pick a folder where the project will be saved. Full git clone uses the CORS proxy in Git > Remote; set Branch to clone a non-default branch. examples/-only downloads GitHub's zip for that branch via the same proxy.",
    cloneHintSwuthesisExample:
      'examples/swusetup-*.tex are setup snippets and cannot be compiled alone. This option also downloads the main documents, swuthesis.cls, gb7714-2025, figures/, and codes/, then opens swuthesis-main.tex.',
    promptFolderName: 'Project folder name:',

    toastExportNoFile: 'Export: no active file',
    toastExportNoProject: 'Export: no project handle',
    toastExported: 'Exported {name}',
    toastExportFailed: 'Export failed: {msg}',
    toastFileSaved: 'File saved',
    toastFileDownloaded: 'File downloaded',
    toastSaveFailed: 'Failed to save: {msg}',
    toastProjectExportEmpty: 'No project files to export',
    toastProjectExtracted: 'Saved {n} file(s) to {dir}',
    toastProjectZipDownloaded: 'Project downloaded as {name}',
    toastProjectZipSaved: 'Project ZIP saved as {name}',
    toastDownloadDirSet: 'Download directory set: {name}',
    toastDownloadDirCleared: 'Download directory cleared',
    toastDownloadDirFailed: 'Could not set download directory: {msg}',
    toastClose: 'Close',
    toastHistoryShort: 'Notices',
    toastHistoryTitle: 'Recent notices',
    toastHistoryClear: 'Clear',
    toastHistoryEmpty: 'No notices yet in this session.',
    toastCollabStarted: 'Collaboration session started!',
    toastCollabJoined: 'Joined collaboration session!',
    toastCloneCors:
      'Network/CORS blocked. On localhost use pnpm dev or pnpm preview (zip uses a built-in proxy). On a static host, set Git → Remote CORS proxy to https://cors.isomorphic-git.org or use full git clone.',
    toastCloneFailed: 'Clone failed: {msg}',
    toastCompileChunkStale:
      'Compile assets are out of date (site was updated). Hard-refresh the page (⌘⇧R / Ctrl+Shift+R), then compile again.',
    toastSwuthesisSetupRedirect:
      '{file} is a setup snippet, not a standalone document. Compiling {main} instead.',
    toastCopyLogSuccess: 'Compilation log copied',
    toastCopyLogFailed: 'Copy failed: {msg}',

    statusCompiling: 'Compiling',
    statusReady: 'Ready',
    statusError: 'Error',
    statusIdle: 'Idle',
    statusChars: 'chars',
    statusWords: 'words',
    statusUtf8: 'UTF-8',
    statusLatex: 'LaTeX',
    statusCredit: 'made with',
    statusLineCol: 'Ln {line}, Col {col}',
    statusBarSynctexPdfToSource: 'PDF: Ctrl/⌘+click → source',
    statusBarSynctexEditorToPdf: 'Editor: double-click → PDF',
    statusBarRefsClick: 'Refs: click → jump · Ctrl/⌘+click → insert',
    ttStatusBarSynctex:
      'Forward: double-click the editor pane to scroll the PDF preview (uses SyncTeX when the last compile produced it). Inverse: hold Ctrl (Windows/Linux) or ⌘ (macOS) and click the rendered page in the preview.',
    ttStatusBarRefs:
      'In the sidebar References list: click a citation key or equation number to jump to its source line. Hold Ctrl (Windows/Linux) or ⌘ (macOS) and click to insert \\cite{key} or \\eq{number} at the editor cursor.',

    collabPanelTitle: 'Collaboration',
    collabFlowTitle: 'How it works',
    collabFlowSteps: [
      'Host: open the project → Start Collaboration → share ID / PIN or join link.',
      'Guest: no local folder needed — host files open as tabs and sync live.',
      'PDF: click Compile (host first; guest can compile locally if host is silent).',
      'Keep work: Save downloads a project ZIP (or auto-extracts if you set a download directory); Git Commit + Push if the host uses Git.'
    ],
    collabClose: 'Close',
    yourName: 'Your Name',
    namePlaceholder: 'Enter your name',
    connected: 'Connected',
    connecting: 'Connecting...',
    shareCode: 'Session ID',
    accessPin: 'Access PIN',
    copyShareCode: 'Copy session ID',
    copyAccessPin: 'Copy access PIN',
    copyJoinLink: 'Copy join link',
    shareQrLabel: 'Scan to join',
    shareQrShow: 'Show QR',
    shareQrHide: 'Hide QR',
    shareHintEncrypt: 'Share the ID and PIN (case-sensitive), or the join link. The PIN encrypts the session.',
    collaborators: 'Collaborators',
    waitingPeers: 'Waiting for others… (no peer link yet — check ID/PIN or network)',
    peersLinkedSyncing:
      'Linked to {n} peer(s). Source can sync even if names are still catching up.',
    leaveSession: 'Leave Session',
    chatTitle: 'Chat',
    chatEmpty: 'No messages yet. Lines sent here sync to everyone in this session, including people who join later.',
    chatPlaceholder: 'Message… (Enter to send, Shift+Enter for a new line)',
    chatSend: 'Send',
    chatCopy: 'Copy',
    chatCopied: 'Chat transcript copied',
    chatCopyFailed: 'Could not copy the transcript',
    chatSessionOnly: 'Kept for this session only. Copy it if you want to keep it after everyone leaves.',
    startSession: 'Start a Session',
    starting: 'Starting...',
    startCollab: 'Start Collaboration',
    startHintEncrypt: 'You will get a 5-character ID and a 6-character PIN (letters + digits).',
    or: 'or',
    joinSession: 'Join a Session',
    labelShareCode: 'Session ID',
    pasteCodePlaceholder: 'e.g. Ab3k9',
    joinPinLabel: 'Access PIN',
    joinPinPlaceholder: 'e.g. xY7nQ2',
    joining: 'Joining...',
    joinBtn: 'Join Session',
    toastNameFirst: 'Please enter your name first',
    toastPasteCode: 'Enter the 5-character ID and 6-character PIN',
    toastInvalidCode: 'Invalid session ID or access PIN',
    toastCreateFailed: 'Failed to create room: {msg}',
    toastJoinFailed: 'Failed to join room: {msg}',
    toastCollabWaitingHostFiles: 'Joined — waiting for the host project to sync…',
    toastCollabNoHostFiles:
      'Connected, but no host files yet. Ask the host to keep the session open with the project loaded.',
    toastLeftSession: 'Left collaboration session',
    toastCodeCopied: 'Session ID copied!',
    toastPinCopied: 'Access PIN copied!',
    toastJoinLinkCopied: 'Join link copied — paste it in chat',
    unknownError: 'Unknown error'
  },
  zh: {
    cmdNewProject: '新建工程',
    cmdOpenFolder: '打开文件夹',
    cmdOpenFile: '打开文件',
    cmdSaveCompile: '保存并编译',
    cmdSaveAs: '另存为…',
    cmdSetDownloadDir: '设置下载目录…',
    cmdClearDownloadDir: '清除下载目录',
    cmdCompile: '编译',
    cmdToggleSidebar: '切换侧栏',
    cmdTogglePreview: '切换预览',
    cmdToggleEditor: '切换源码编辑区',
    cmdInsertSnippet: '插入片段',
    cmdShowPreview: '显示 PDF 预览',
    cmdShowLog: '显示编译日志',
    cmdProjectSearch: '在工程中搜索…',
    cmdToggleGit: '切换 Git 面板',
    cmdToggleCollab: '切换协作面板',
    cmdToggleTheme: '切换浅色 / 深色',
    cmdToggleVim: '切换 Vim 模式',
    cmdToggleFullscreen: '切换全屏',
    cmdToggleSplit: '切换左右 / 上下排列',
    palettePlaceholder: '输入命令…',
    paletteNoResults: '没有匹配的命令',

    openFolder: '打开文件夹',
    openFile: '打开文件',
    save: '保存',
    setDownloadDir: '下载目录',
    downloadDirSet: '目录：{name}',
    clearDownloadDir: '清除',
    ttSetDownloadDir:
      '选择文件夹后，无工程文件夹时点保存会自动解压整项目到该目录；未设置则下载 ZIP。',
    ttDownloadDirSet: '当前下载目录：{name}。保存时会将整项目写入/解压到此。点击可更换。',
    compile: '编译',
    compiling: '编译中…',
    compilingBusyTex: 'BusyTeX 加载中…',
    busyTexWarmupLog:
      '[BusyTeX] 正在加载运行时（WASM / 数据包）。首次访问或浏览器无缓存时，弱网下可能需数分钟。',
    engine: '引擎',
    compileMode: '编译',
    optActiveTab: '当前标签',
    optEntryPoint: '入口文件',
    entryLabel: '入口：',
    targetLabel: '目标：',
    statusEntryTargetMerged: '入口/目标：',
    entryTooltip: '在「入口文件」模式下使用的工程主文件；在「当前标签」模式下也可作为回退。',
    targetTooltip: '最近一次解析得到的编译目标',
    git: 'Git',
    collab: '协作',
    collabTooltip: '协作：创建或加入会话；主持时可复制分享码',
    github: 'GitHub',
    ttOpenFileShortcut: '打开文件 (Ctrl+O)',
    ttSaveShortcut: '保存 (Ctrl+S)',
    ttCompileShortcut: '编译 (Ctrl+Enter)',
    ttGitShortcut: 'Git (Ctrl+G)',
    ttEngine: '编译引擎',
    ttEngineBehavior:
      'SwiftLaTeX（pdfLaTeX）会使用 TeXLive 缓存（首次较慢，后续更快）；BusyTeX（XeLaTeX/BibTeX 流水线）不走 TeXbrain 的 TeXLive 预热路径。',
    ttCompileMode: '主文件选择方式',

    unsavedTooltip: '未保存的更改',
    savedTooltip: '已保存',

    ttSidebar: '切换侧栏 (Ctrl+B)',
    ttBold: '粗体',
    ttItalic: '斜体',
    ttUnderline: '下划线',
    ttSnippets: '插入片段 (Ctrl+/)',
    snippetsLabel: '片段',
    ttCommandPalette: '命令面板 (⌘K)',
    ttVim: 'Vim 模式',
    ttVimOff: 'Vim 模式已关闭。片段字段：Ctrl+J 向后，Ctrl+K 向前。命令面板是 ⌘K。',
    ttVimOn:
      'Vim 模式已打开。Ctrl+J / Ctrl+K 与 Vim 默认键不冲突，仍用于跳片段字段。Esc 先关闭补全菜单，再交给 Vim 退出插入模式。Enter 在补全菜单里接受候选项，普通模式交给 Vim。方向键在菜单打开时移动选择。',
    ttSnippetRemap: '片段跳转改为 {next} / {prev}，因为原快捷键与 Vim 冲突。',
    ttPreview: '切换预览 (Ctrl+P)',
    ttFullscreen: '全屏 (Ctrl+Shift+Enter)',
    ttSplitVertical: '上下排列代码和预览',
    ttSplitHorizontal: '左右排列代码和预览',
    ttEditorOnly: '切换源码编辑区，仅显示 PDF (Ctrl+Shift+P)',

    sidebarTabFiles: '文件',
    sidebarTabOutline: '大纲',
    sidebarTabReferences: '引用',
    refsCitations: '文献',
    refsLabels: '标签',
    refsEquations: '公式',
    refsNoProject: '打开工程后可查看引用列表',
    refsNoBib: '尚未在 .bib 或 .bbl 中发现文献键',
    refsNoLabels: '尚未发现 \\label{…}',
    refsNoEquations: '未找到带编号的公式',
    refsFilterCitations: '筛选文献键…',
    refsFilterLabels: '筛选标签…',
    refsFilterEquations: '按编号或 label 筛选…',
    tocNoFile: '打开文件后可查看大纲',
    tocNotTex: '大纲仅适用于 .tex 文件',
    tocEmpty: '当前文件中没有 \\section、\\chapter 等标题',
    tocExpand: '展开子章节',
    tocCollapse: '折叠子章节',

    tabPreview: '预览',
    tabErrors: '错误',
    tabWarnings: '警告',
    tabLog: '日志',
    tabSteps: '步骤',
    savePdf: '保存 PDF',
    ttSavePdf: '保存 PDF',
    copyLog: '复制日志',
    ttCopyLog: '复制编译日志',
    downloadBbl: '下载 BBL',
    ttDownloadBbl: '下载 BBL',
    noErrors: '无错误',
    noWarnings: '无警告',
    noLogYet: '尚无编译日志',
    noStepsYet: '尚无编译步骤',
    linePrefix: '行',
    firstFatal: '首个错误',
    pdfStaleBadge: '过期',
    pdfStaleTitle: 'PDF 可能已过期 — 请重新编译',
    diagnosticStatic: '静态',
    diagnosticCompiler: '编译器',
    searchTitle: '在工程中搜索',
    searchPlaceholder: '在 .tex / .bib / … 中查找',
    searchReplacePlaceholder: '替换为…',
    searchRun: '搜索',
    searchCaseSensitive: '区分大小写',
    searchRegex: '正则',
    searchShowReplace: '替换',
    searchApplySelected: '应用所选',
    searchSelectAll: '全选',
    searchSelectNone: '全不选',
    searchNoResults: '无匹配',
    searchHint: '输入关键词后点搜索（或按 Enter）',
    searchApplied: '已应用 {n} 处替换',
    searchAppliedDisk: '已应用 {n} 处替换并写入磁盘',
    searchWritePartial: '{n} 个文件未能写入磁盘',
    logStructuredHeading: '诊断',
    logRawHeading: '原始日志',
    toastSynctexNoMatch: 'SyncTeX：该点击附近没有可识别的源码区域',
    toastSynctexNoTabMatch:
      'SyncTeX：synctex 中有源文件路径，但当前工程里没有能与之匹配的 .tex（请重新打开项目文件夹并重新编译）',
    toastSynctexUnavailable: 'SyncTeX：请使用会生成 .synctex.gz 的方式编译（如 BusyTeX XeLaTeX）',
    pdfZoomFitPage: '整页',
    pdfZoomFitWidth: '宽度',
    pdfZoomActual: '100%',
    pdfZoomIn: '+',
    pdfZoomOut: '−',
    ttPdfZoomFitPage: '适应窗口（整页可见）',
    ttPdfZoomFitWidth: '适应宽度',
    ttPdfZoomActual: '实际大小 (100%)',
    ttPdfZoomIn: '放大',
    ttPdfZoomOut: '缩小',

    welcomeTitle: '欢迎使用 TeXbrain',
    welcomeDesc: '打开工程文件夹或新建工程以开始',
    newProject: '新建工程',
    welcomeOpenFolder: '打开文件夹',
    cloneRepository: '克隆仓库',
    builtInBibtex: '内置 BibTeX + MetaPost 示例',
    ttBuiltInBibtex: '构建时打包的同源 zip，任意静态站可用，无需 GitHub 或 CORS',
    cloneTitle: '克隆仓库',
    cloneDesc: '克隆 Git 仓库并作为工程打开',
    labelRepoUrl: '仓库地址',
    clonePresetExamples: '使用官方 TeXbrain 仓库（中英 BibTeX + MetaPost 示例）',
    clonePresetSwuthesis: '使用 SWUThesis（分支 online-texbrain）',
    clonePresetElegantbook: '使用 texbrain-elegantbook（ElegantBook 中文 + BusyTeX 字体）',
    labelCloneBranch: '分支或标签（可选）',
    cloneBranchPlaceholder: '如 main、online-texbrain — 留空则使用默认分支',
    labelProjectName: '工程名称',
    cloneExamplesOnly: '仅下载 examples/（GitHub zip，体积更小，无 git 历史）',
    cloneExamplesOnlySwuthesis:
      '仅下载可编译示例（主文档、类文件、封面图与代码；不含手册 PDF 与 dtx）',
    cloning: '克隆中…',
    chooseLocationClone: '选择位置并克隆',
    back: '返回',
    cloneHint:
      '请选择保存工程的文件夹。完整 git 克隆使用 Git → 远程 中的 CORS 代理；填写「分支」可克隆非默认分支。仅下载 examples/ 时，会按所选分支下载对应 GitHub zip。',
    cloneHintSwuthesisExample:
      'examples/swusetup-*.tex 只是封面信息片段，不能单独编译。勾选后会一并下载主文档、swuthesis.cls、gb7714-2025、figures/ 与 codes/，并打开 swuthesis-main.tex。',
    promptFolderName: '工程文件夹名称：',

    toastExportNoFile: '导出失败：没有活动文件',
    toastExportNoProject: '导出失败：没有工程句柄',
    toastExported: '已导出 {name}',
    toastExportFailed: '导出失败：{msg}',
    toastFileSaved: '文件已保存',
    toastFileDownloaded: '文件已下载',
    toastSaveFailed: '保存失败：{msg}',
    toastProjectExportEmpty: '没有可导出的工程文件',
    toastProjectExtracted: '已将 {n} 个文件保存到 {dir}',
    toastProjectZipDownloaded: '工程已下载为 {name}',
    toastProjectZipSaved: '工程 ZIP 已保存为 {name}',
    toastDownloadDirSet: '已设置下载目录：{name}',
    toastDownloadDirCleared: '已清除下载目录',
    toastDownloadDirFailed: '无法设置下载目录：{msg}',
    toastClose: '关闭',
    toastHistoryShort: '通知',
    toastHistoryTitle: '最近通知',
    toastHistoryClear: '清空',
    toastHistoryEmpty: '本会话还没有通知。',
    toastCollabStarted: '协作已开始！',
    toastCollabJoined: '已加入协作会话！',
    toastCloneCors:
      '网络/CORS 被拦截。本地请使用 pnpm dev 或 pnpm preview（zip 走内置代理）。静态部署请在 Git → 远程 设置 CORS 代理为 https://cors.isomorphic-git.org 或使用完整 git 克隆。',
    toastCloneFailed: '克隆失败：{msg}',
    toastCompileChunkStale:
      '编译资源已过期（站点刚更新）。请硬刷新页面（⌘⇧R / Ctrl+Shift+R）后再编译。',
    toastSwuthesisSetupRedirect: '{file} 只是配置片段，不能单独编译。已改为编译 {main}。',
    toastCopyLogSuccess: '已复制编译日志',
    toastCopyLogFailed: '复制失败：{msg}',

    statusCompiling: '编译中',
    statusReady: '就绪',
    statusError: '错误',
    statusIdle: '空闲',
    statusChars: '字符',
    statusWords: '词',
    statusUtf8: 'UTF-8',
    statusLatex: 'LaTeX',
    statusCredit: '用',
    statusLineCol: '第 {line} 行，第 {col} 列',
    statusBarSynctexPdfToSource: 'PDF：Ctrl/⌘+单击 → 源码',
    statusBarSynctexEditorToPdf: '编辑器：双击 → PDF',
    statusBarRefsClick: '引用：单击跳转 · Ctrl/⌘+单击插入',
    ttStatusBarSynctex:
      '正向：在编辑器区域双击可将 PDF 预览滚动到对应位置（最近一次编译若生成 SyncTeX 则优先精确跳转）。反向：在预览 PDF 上按住 Ctrl（Mac 为 ⌘）并单击。',
    ttStatusBarRefs:
      '侧栏「引用」列表：单击文献键或公式编号可跳转到源码行；按住 Ctrl（Windows/Linux）或 Mac 上的 ⌘ 并单击，可在编辑器光标处插入 \\cite{键名} 或 \\eq{编号}。',

    collabPanelTitle: '协作',
    collabFlowTitle: '流程说明',
    collabFlowSteps: [
      '主机：打开工程 → 开始协作 → 分享识别码/验证码或加入链接。',
      '访客：不必打开本地文件夹；加入后自动出现主机文件标签，源码实时共编。',
      'PDF：需点「编译」（优先主机；主机无响应时访客可本地编译）。',
      '保存成果：保存会下载整项目 ZIP（若已设置下载目录则自动解压）；主机用 Git 时可 Commit + Push。'
    ],
    collabClose: '关闭',
    yourName: '显示名称',
    namePlaceholder: '输入你的名字',
    connected: '已连接',
    connecting: '连接中…',
    shareCode: '识别码',
    accessPin: '验证码',
    copyShareCode: '复制识别码',
    copyAccessPin: '复制验证码',
    copyJoinLink: '复制加入链接',
    shareQrLabel: '扫码加入',
    shareQrShow: '显示二维码',
    shareQrHide: '收起二维码',
    shareHintEncrypt: '告知识别码与验证码（区分大小写），或发送加入链接。验证码用于加密。',
    collaborators: '协作者',
    waitingPeers: '等待加入…（尚未与对方建立连接，请核对识别码/验证码或网络）',
    peersLinkedSyncing: '已与 {n} 端连通。名称可能稍晚出现，源码一般已可实时共编。',
    leaveSession: '离开会话',
    chatTitle: '聊天',
    chatEmpty: '还没有消息。这里的发言会同步给本次会话中的所有人，后加入的人也能看到已有记录。',
    chatPlaceholder: '输入消息…（Enter 发送，Shift+Enter 换行）',
    chatSend: '发送',
    chatCopy: '复制记录',
    chatCopied: '已复制聊天记录',
    chatCopyFailed: '复制聊天记录失败',
    chatSessionOnly: '只保留在本次会话中。若要在大家离开后还看得到，请先复制。',
    startSession: '开始会话',
    starting: '正在开始…',
    startCollab: '开始协作',
    startHintEncrypt: '将生成 5 位识别码和 6 位验证码（数字 + 大小写字母）。',
    or: '或',
    joinSession: '加入会话',
    labelShareCode: '识别码',
    pasteCodePlaceholder: '如 Ab3k9',
    joinPinLabel: '验证码',
    joinPinPlaceholder: '如 xY7nQ2',
    joining: '加入中…',
    joinBtn: '加入会话',
    toastNameFirst: '请先填写显示名称',
    toastPasteCode: '请填写 5 位识别码和 6 位验证码',
    toastInvalidCode: '识别码或验证码无效',
    toastCreateFailed: '创建房间失败：{msg}',
    toastJoinFailed: '加入房间失败：{msg}',
    toastCollabWaitingHostFiles: '已加入，正在等待主机工程同步…',
    toastCollabNoHostFiles: '已连通，但尚未收到主机文件。请确认主机保持会话且已打开工程。',
    toastLeftSession: '已离开协作会话',
    toastCodeCopied: '已复制识别码！',
    toastPinCopied: '已复制验证码！',
    toastJoinLinkCopied: '已复制加入链接，可直接发到聊天',
    unknownError: '未知错误'
  }
};
