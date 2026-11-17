import { get } from 'svelte/store';
import { base } from '$app/paths';
import { unzipSync } from 'fflate';
import {
  openFileTab,
  activeFile,
  markFileSaved,
  markAllFilesSaved,
  projectTree,
  projectName,
  projectHandle,
  entryPoint,
  pendingTexFiles,
  files,
  closeFileTab
} from './store';
import { openLocalFile, saveLocalFile, saveLocalFileAs, openDirectory, readDirectoryTree, readFileFromHandle } from '../fs/local-fs';
import { openFileFallback, saveFileFallback } from '../fs/fallback-fs';
import {
  collectFilesForProjectExport,
  buildProjectZip,
  suggestedProjectZipName,
  downloadZipBytes,
  writeProjectToDirectory
} from '../fs/project-export';
import {
  pickDownloadDirectory,
  clearDownloadDirectory,
  ensureDownloadDirPermission,
  downloadDirName
} from '../fs/download-dir';
import { addToast } from '../stores/app';
import { initFs as gitInitFs, cloneRepo, readAllFilesFromGit, checkAndLoadGit, syncFilesToGit } from '../git/load-engine';
import { downloadGithubSubfolderAsMaps, extractSubfolderFromUnzipped, parseGithubRepoUrl } from '../git/github-zip';
import { isSwuthesisExampleBundlePath, isSwuthesisGithubUrl } from '../constants/swuthesis-repo';
import { pickDefaultTexEntry } from './entry-tex';
import { gitCorsProxy } from '../git/store';
import { locale } from '../i18n/locale';
import { editorUi, expandEditorTemplate } from '../i18n/editor-ui';
import type { TreeEntry } from './types';

function supportsFileSystemAccess(): boolean {
  return 'showOpenFilePicker' in window;
}

function ui() {
  return editorUi[get(locale)];
}

const DEFAULT_TEX = `\\documentclass{article}

\\title{Untitled Document}
\\author{Author}
\\date{\\today}

\\begin{document}
\\maketitle

\\section{Introduction}
Hello, world!

\\end{document}
`;

export async function handleNewProject() {
  if (!supportsFileSystemAccess()) {
    addToast('This feature requires Chrome or Edge (File System Access API).', 'error');
    return;
  }
  try {
    const dirHandle = await (window as any).showDirectoryPicker({ mode: 'readwrite' });
    const name = prompt('Project name:', 'my-document');
    if (!name) return;

    const projectDir = await dirHandle.getDirectoryHandle(name, { create: true });
    const mainFile = await projectDir.getFileHandle('main.tex', { create: true });
    const writable = await mainFile.createWritable();
    await writable.write(DEFAULT_TEX);
    await writable.close();

    const tree = await readTreeFromHandle(projectDir);
    projectTree.set(tree);
    projectName.set(name);
    projectHandle.set(projectDir);
    entryPoint.set('main.tex');
    await handleOpenFileFromTree(mainFile, 'main.tex');
    addToast(`Created project: ${name}`, 'success', 2000);
  } catch (e: any) {
    if (e.name !== 'AbortError') {
      addToast(`Failed to create project: ${e.message}`, 'error');
    }
  }
}

export type CloneProjectOptions = {
  /** If set (e.g. `examples`), only that top-level folder is fetched via GitHub zip (no full git clone). */
  onlySubpath?: string;
  /** Git branch or tag for `git clone`, or for GitHub zip when `onlySubpath` is set. Leave empty for default. */
  ref?: string;
  /**
   * SWUThesis `examples/` is not a document. Also fetch the class, bibliography style,
   * cover figures, listing sources, and the main `.tex` files so the sample can compile.
   */
  swuthesisExampleBundle?: boolean;
};

async function finalizeProjectFromGitImport(
  projectDir: FileSystemDirectoryHandle,
  name: string,
  successMessage: string
): Promise<void> {
  const gitFiles = await readAllFilesFromGit();
  for (const [path, content] of gitFiles) {
    const parts = path.split('/');
    const fileName = parts.pop()!;
    let currentDir = projectDir;
    for (const part of parts) {
      currentDir = await currentDir.getDirectoryHandle(part, { create: true });
    }
    const fileHandle = await currentDir.getFileHandle(fileName, { create: true });
    const writable = await fileHandle.createWritable();
    if (content instanceof Uint8Array) {
      const bytes = new Uint8Array(content.byteLength);
      bytes.set(content);
      await writable.write(bytes);
    } else {
      await writable.write(content);
    }
    await writable.close();
  }

  const tree = await readTreeFromHandle(projectDir);
  projectTree.set(tree);
  projectName.set(name);
  projectHandle.set(projectDir);

  await checkAndLoadGit();

  const picked = pickDefaultTexEntry(collectTexPaths(tree));
  if (picked) {
    entryPoint.set(picked);
    const entry = findFileByPath(tree, picked);
    if (entry?.handle) {
      await handleOpenFileFromTree(entry.handle, entry.path);
    }
  }

  addToast(successMessage, 'success', 2500);
}

export async function cloneProject(url: string, name: string, options?: CloneProjectOptions): Promise<void> {
  if (!supportsFileSystemAccess()) {
    throw new Error('This feature requires Chrome or Edge (File System Access API).');
  }

  const onlySubpath = options?.onlySubpath?.replace(/^\/+|\/+$/g, '');
  const ref = options?.ref?.trim().replace(/^refs\/heads\//i, '') || undefined;
  const swuthesisExampleBundle = Boolean(options?.swuthesisExampleBundle && isSwuthesisGithubUrl(url));
  if (onlySubpath && !parseGithubRepoUrl(url)) {
    addToast('Folder-only download works for github.com repository URLs.', 'error');
    return;
  }

  const dirHandle = await (window as any).showDirectoryPicker({ mode: 'readwrite' });
  const projectDir = await dirHandle.getDirectoryHandle(name, { create: true });

  if (swuthesisExampleBundle) {
    addToast('Downloading compilable SWUThesis example…', 'info', 4000);
  } else if (onlySubpath) {
    addToast(`Downloading ${onlySubpath}/ from GitHub…`, 'info', 4000);
  } else {
    addToast('Cloning repository...', 'info', 3000);
  }

  await gitInitFs(name);

  if (onlySubpath) {
    const gh = parseGithubRepoUrl(url)!;
    const { textFiles, binaryFiles } = await downloadGithubSubfolderAsMaps(
      gh,
      onlySubpath,
      get(gitCorsProxy),
      ref,
      swuthesisExampleBundle ? isSwuthesisExampleBundlePath : undefined
    );
    const merged = new Map<string, string | Uint8Array>(textFiles);
    for (const [path, bytes] of binaryFiles) merged.set(path, bytes);
    await syncFilesToGit(merged);
  } else {
    await cloneRepo(url, ref);
  }

  await finalizeProjectFromGitImport(
    projectDir,
    name,
    swuthesisExampleBundle
      ? `Downloaded compilable SWUThesis example into ${name}`
      : onlySubpath
        ? `Downloaded ${onlySubpath}/ into ${name}`
        : `Cloned: ${name}`
  );
}

/**
 * Load `examples/bibtex-metapost-english-chinese` from the same-origin static zip (built at compile time).
 * Works on public static hosts without GitHub or CORS proxies.
 */
export async function loadBundledBibtexExample(name: string): Promise<void> {
  if (!supportsFileSystemAccess()) {
    throw new Error('This feature requires Chrome or Edge (File System Access API).');
  }

  const dirHandle = await (window as any).showDirectoryPicker({ mode: 'readwrite' });
  const projectDir = await dirHandle.getDirectoryHandle(name, { create: true });

  addToast('Loading built-in BibTeX example…', 'info', 3000);
  await gitInitFs(name);

  const zipPath = `${base}/bundled-bibtex-example.zip`.replace(/\/+/g, '/');
  const zipUrl = zipPath.startsWith('http') ? zipPath : new URL(zipPath, location.origin).href;
  const res = await fetch(zipUrl);
  if (!res.ok) {
    throw new Error(
      `Bundled example not found (${res.status}). Run a production build so static/bundled-bibtex-example.zip is generated.`
    );
  }
  const buf = await res.arrayBuffer();
  const unzipped = unzipSync(new Uint8Array(buf));
  const textFiles = extractSubfolderFromUnzipped(unzipped, 'examples');
  if (textFiles.size === 0) {
    throw new Error('Bundled archive contained no files under examples/.');
  }
  await syncFilesToGit(textFiles);

  await finalizeProjectFromGitImport(projectDir, name, `Loaded built-in example into ${name}`);
}

export async function handleOpenFile() {
  try {
    if (supportsFileSystemAccess()) {
      const result = await openLocalFile();
      if (result) {
        openFileTab(result.name, result.content, result.handle);
      }
    } else {
      const result = await openFileFallback();
      if (result) {
        openFileTab(result.name, result.content, null);
      }
    }
  } catch (e: any) {
    if (e.name !== 'AbortError') {
      addToast(`Failed to open file: ${e.message}`, 'error');
    }
  }
}

export async function handleOpenDirectory() {
  if (!supportsFileSystemAccess()) {
    addToast('This feature requires Chrome or Edge (File System Access API).', 'error');
    return;
  }
  try {
    const result = await openDirectory();
    if (result) {
      projectTree.set(result.tree);
      projectName.set(result.name);
      projectHandle.set(result.dirHandle);
      addToast(`Opened project: ${result.name}`, 'success', 2000);

      const texPaths = collectTexPaths(result.tree);
      const picked = pickDefaultTexEntry(texPaths);
      if (picked) {
        entryPoint.set(picked);
        if (texPaths.length === 1) {
          const entry = findFileByPath(result.tree, picked);
          if (entry?.handle) {
            await handleOpenFileFromTree(entry.handle, entry.path);
          }
        }
      }
    }
  } catch (e: any) {
    if (e.name !== 'AbortError') {
      addToast(`Failed to open directory: ${e.message}`, 'error');
    }
  }
}

export async function selectEntryPoint(path: string) {
  entryPoint.set(path);
  pendingTexFiles.set([]);

  const tree = get(projectTree);
  const entry = findFileByPath(tree, path);
  if (entry?.handle) {
    await handleOpenFileFromTree(entry.handle, entry.path);
  }
}

export async function handleOpenFileFromTree(handle: FileSystemFileHandle, path: string) {
  try {
    const content = await readFileFromHandle(handle);
    openFileTab(handle.name, content, handle, path);
  } catch (e: any) {
    addToast(`Failed to read file: ${e.message}`, 'error');
  }
}

export async function handleNewFileInProject(parentPath: string, parentDirHandle: FileSystemDirectoryHandle | null) {
  const name = prompt('File name:', 'new-file.tex');
  if (!name) return;

  const handle = get(projectHandle);
  const dirHandle = parentDirHandle || handle;
  if (!dirHandle) {
    addToast('No project open. Open a folder first.', 'error');
    return;
  }

  try {
    const fileHandle = await dirHandle.getFileHandle(name, { create: true });
    const writable = await fileHandle.createWritable();
    await writable.write('');
    await writable.close();

    await refreshProjectTree();

    const filePath = parentPath ? `${parentPath}/${name}` : name;
    await handleOpenFileFromTree(fileHandle, filePath);
    addToast(`Created ${name}`, 'success', 1500);
  } catch (e: any) {
    addToast(`Failed to create file: ${e.message}`, 'error');
  }
}

export async function handleDeleteFileInProject(entry: TreeEntry) {
  if (!confirm(`Delete "${entry.name}"?`)) return;

  const handle = get(projectHandle);
  if (!handle) return;

  try {
    const parts = entry.path.split('/');
    const fileName = parts.pop()!;
    let dirHandle: FileSystemDirectoryHandle = handle;
    for (const part of parts) {
      dirHandle = await dirHandle.getDirectoryHandle(part);
    }

    if (entry.type === 'directory') {
      await dirHandle.removeEntry(fileName, { recursive: true });
    } else {
      await dirHandle.removeEntry(fileName);
    }

    closeTabIfOpen(entry.path);
    await refreshProjectTree();
    addToast(`Deleted ${entry.name}`, 'success', 1500);
  } catch (e: any) {
    addToast(`Failed to delete: ${e.message}`, 'error');
  }
}

export async function handleRenameFileInProject(entry: TreeEntry) {
  const newName = prompt('New name:', entry.name);
  if (!newName || newName === entry.name) return;

  const handle = get(projectHandle);
  if (!handle) return;

  try {
    const parts = entry.path.split('/');
    const oldName = parts.pop()!;
    let dirHandle: FileSystemDirectoryHandle = handle;
    for (const part of parts) {
      dirHandle = await dirHandle.getDirectoryHandle(part);
    }

    if (entry.type === 'file') {
      const oldHandle = await dirHandle.getFileHandle(oldName);
      const file = await oldHandle.getFile();
      const content = await file.arrayBuffer();

      const newHandle = await dirHandle.getFileHandle(newName, { create: true });
      const writable = await newHandle.createWritable();
      await writable.write(content);
      await writable.close();

      await dirHandle.removeEntry(oldName);

      const newPath = parts.length > 0 ? `${parts.join('/')}/${newName}` : newName;
      const openFile = get(files).find(f => f.path === entry.path);
      if (openFile) {
        files.update(fs => fs.map(f =>
          f.id === openFile.id ? { ...f, name: newName, path: newPath, handle: newHandle } : f
        ));
      }
    }

    await refreshProjectTree();
    addToast(`Renamed to ${newName}`, 'success', 1500);
  } catch (e: any) {
    addToast(`Failed to rename: ${e.message}`, 'error');
  }
}

/** Save whole project as ZIP download, or extract into the configured download directory. */
async function exportProjectWithoutFolder(opts?: { forceZipDownload?: boolean }): Promise<void> {
  const { textFiles, binaryFiles } = collectFilesForProjectExport();
  if (textFiles.size === 0 && binaryFiles.size === 0) {
    addToast(ui().toastProjectExportEmpty, 'warning');
    return;
  }

  const forceZip = opts?.forceZipDownload === true;
  if (!forceZip) {
    const dir = await ensureDownloadDirPermission();
    if (dir) {
      const count = await writeProjectToDirectory(dir, textFiles, binaryFiles);
      markAllFilesSaved();
      addToast(
        expandEditorTemplate(ui().toastProjectExtracted, {
          n: count,
          dir: get(downloadDirName) || dir.name
        }),
        'success',
        2500
      );
      return;
    }
  }

  const zip = buildProjectZip(textFiles, binaryFiles);
  const zipName = suggestedProjectZipName();

  if (forceZip && supportsFileSystemAccess() && 'showSaveFilePicker' in window) {
    try {
      const handle = await (window as any).showSaveFilePicker({
        suggestedName: zipName,
        types: [
          {
            description: 'ZIP archive',
            accept: { 'application/zip': ['.zip'] }
          }
        ]
      });
      const writable = await handle.createWritable();
      await writable.write(new Blob([new Uint8Array(zip)]));
      await writable.close();
      markAllFilesSaved();
      addToast(expandEditorTemplate(ui().toastProjectZipSaved, { name: handle.name || zipName }), 'success', 2000);
      return;
    } catch (e: any) {
      if (e?.name === 'AbortError') return;
      // Fall through to anchor download.
    }
  }

  downloadZipBytes(zip, zipName);
  markAllFilesSaved();
  addToast(expandEditorTemplate(ui().toastProjectZipDownloaded, { name: zipName }), 'success', 2000);
}

export async function handlePickDownloadDirectory() {
  try {
    const handle = await pickDownloadDirectory();
    if (handle) {
      addToast(
        expandEditorTemplate(ui().toastDownloadDirSet, { name: handle.name }),
        'success',
        2000
      );
    }
  } catch (e: any) {
    if (e?.name !== 'AbortError') {
      addToast(expandEditorTemplate(ui().toastDownloadDirFailed, { msg: e?.message || ui().unknownError }), 'error');
    }
  }
}

export async function handleClearDownloadDirectory() {
  await clearDownloadDirectory();
  addToast(ui().toastDownloadDirCleared, 'info', 1500);
}

export async function handleSaveFile() {
  const file = get(activeFile);
  if (!file) return;

  try {
    // Host / local folder: keep writing the active file to disk.
    if (get(projectHandle)) {
      if (file.handle) {
        await saveLocalFile(file.handle, file.content);
        markFileSaved(file.id);
        addToast(ui().toastFileSaved, 'success', 1500);
      } else if (supportsFileSystemAccess()) {
        const handle = await saveLocalFileAs(file.content, file.name);
        if (handle) {
          markFileSaved(file.id);
          addToast(ui().toastFileSaved, 'success', 1500);
        }
      } else {
        saveFileFallback(file.content, file.name);
        markFileSaved(file.id);
        addToast(ui().toastFileDownloaded, 'success', 1500);
      }
      return;
    }

    // Guest / no project folder: export the whole project (ZIP or extract to download dir).
    await exportProjectWithoutFolder();
  } catch (e: any) {
    if (e.name !== 'AbortError') {
      addToast(expandEditorTemplate(ui().toastSaveFailed, { msg: e.message }), 'error');
    }
  }
}

export async function handleSaveFileAs() {
  const file = get(activeFile);
  if (!file) return;

  try {
    if (get(projectHandle)) {
      if (supportsFileSystemAccess()) {
        const handle = await saveLocalFileAs(file.content, file.name);
        if (handle) {
          markFileSaved(file.id);
          addToast(ui().toastFileSaved, 'success', 1500);
        }
      } else {
        saveFileFallback(file.content, file.name);
        markFileSaved(file.id);
        addToast(ui().toastFileDownloaded, 'success', 1500);
      }
      return;
    }

    // No folder: always produce a project ZIP (picker when available).
    await exportProjectWithoutFolder({ forceZipDownload: true });
  } catch (e: any) {
    if (e.name !== 'AbortError') {
      addToast(expandEditorTemplate(ui().toastSaveFailed, { msg: e.message }), 'error');
    }
  }
}

export function handleDroppedFiles(dataTransfer: DataTransfer) {
  const items = Array.from(dataTransfer.files);
  for (const file of items) {
    if (file.name.endsWith('.tex') || file.name.endsWith('.bib') || file.name.endsWith('.sty') || file.name.endsWith('.cls') || file.name.endsWith('.txt') || file.name.endsWith('.drawio')) {
      const reader = new FileReader();
      reader.onload = () => {
        if (typeof reader.result === 'string') {
          openFileTab(file.name, reader.result, null);
        }
      };
      reader.readAsText(file);
    }
  }
}

function collectTexPaths(tree: TreeEntry[]): string[] {
  const paths: string[] = [];
  for (const entry of tree) {
    if (entry.type === 'file' && entry.name.endsWith('.tex')) {
      paths.push(entry.path);
    }
    if (entry.type === 'directory') {
      paths.push(...collectTexPaths(entry.children));
    }
  }
  return paths;
}

function findFileByPath(tree: TreeEntry[], path: string): TreeEntry | null {
  for (const entry of tree) {
    if (entry.type === 'file' && entry.path === path) return entry;
    if (entry.type === 'directory') {
      const found = findFileByPath(entry.children, path);
      if (found) return found;
    }
  }
  return null;
}

function closeTabIfOpen(path: string) {
  const openFile = get(files).find(f => f.path === path);
  if (openFile) {
    closeFileTab(openFile.id);
  }
}

export async function moveFileInProject(sourcePath: string, targetDirPath: string): Promise<void> {
  const handle = get(projectHandle);
  if (!handle) return;

  try {
    // resolve source parent dir + file name
    const srcParts = sourcePath.split('/');
    const fileName = srcParts.pop()!;
    let srcDir: FileSystemDirectoryHandle = handle;
    for (const part of srcParts) {
      srcDir = await srcDir.getDirectoryHandle(part);
    }

    // resolve target dir
    let destDir: FileSystemDirectoryHandle = handle;
    if (targetDirPath) {
      for (const part of targetDirPath.split('/')) {
        destDir = await destDir.getDirectoryHandle(part);
      }
    }

    const srcHandle = await srcDir.getFileHandle(fileName);
    const file = await srcHandle.getFile();
    const content = await file.arrayBuffer();

    const destHandle = await destDir.getFileHandle(fileName, { create: true });
    const writable = await destHandle.createWritable();
    await writable.write(content);
    await writable.close();

    await srcDir.removeEntry(fileName);

    const newPath = targetDirPath ? `${targetDirPath}/${fileName}` : fileName;
    files.update(fs => fs.map(f =>
      f.path === sourcePath ? { ...f, path: newPath, handle: destHandle } : f
    ));

    await refreshProjectTree();
    addToast(`Moved ${fileName}`, 'success', 1500);
  } catch (e: any) {
    addToast(`Failed to move file: ${e.message}`, 'error');
  }
}

export async function refreshProjectTree() {
  const handle = get(projectHandle);
  if (!handle) return;
  const tree = await readTreeFromHandle(handle);
  projectTree.set(tree);
}

function readTreeFromHandle(dirHandle: FileSystemDirectoryHandle): Promise<TreeEntry[]> {
  return readDirectoryTree(dirHandle, '');
}
