import { writable } from 'svelte/store';

export const sidebarOpen = writable(true);
export const sidebarPanel = writable<'files' | 'outline' | 'references'>('files');
export const previewOpen = writable(true);
/** When false with preview open, only the PDF pane is shown (editor hidden). */
export const editorOpen = writable(true);
export const snippetPickerOpen = writable(false);
export const commandPaletteOpen = writable(false);
export const projectSearchOpen = writable(false);
export const previewTab = writable<'preview' | 'log' | 'steps'>('preview');
export const compileStatus = writable<'idle' | 'compiling' | 'success' | 'error'>('idle');
export const compileLog = writable<string[]>([]);
export const compileErrors = writable<
  Array<{ type: 'error' | 'warning'; message: string; line?: number; file?: string; context?: string }>
>([]);
/** Static project diagnostics (duplicate labels, undefined cite/ref). */
export const staticDiagnostics = writable<
  Array<{
    type: 'error' | 'warning';
    message: string;
    line?: number;
    file?: string;
    /** Character offsets in the file (for editor underlines). */
    from?: number;
    to?: number;
    context?: string;
    source?: 'compiler' | 'latex';
  }>
>([]);
/** True when the shown PDF may not match current sources. */
export const pdfStale = writable(false);
export type ToastType = 'info' | 'success' | 'warning' | 'error';

export type ToastItem = { id: string; message: string; type: ToastType };

/** Dismissed/active toast log for diagnosis (newest last). */
export type ToastHistoryItem = ToastItem & { at: number };

const TOAST_HISTORY_MAX = 80;

export const toasts = writable<ToastItem[]>([]);
export const toastHistory = writable<ToastHistoryItem[]>([]);
export const toastHistoryOpen = writable(false);

let toastId = 0;
export function addToast(message: string, type: ToastType = 'info', duration?: number) {
  const id = String(++toastId);
  const item: ToastItem = { id, message, type };
  toasts.update((t) => [...t, item]);
  toastHistory.update((h) => {
    const next = [...h, { ...item, at: Date.now() }];
    return next.length > TOAST_HISTORY_MAX ? next.slice(-TOAST_HISTORY_MAX) : next;
  });
  // Warnings/errors linger longer by default so they can be read; 0 = stay until closed.
  const ms =
    duration !== undefined ? duration : type === 'error' || type === 'warning' ? 12000 : 3000;
  if (ms > 0) {
    setTimeout(() => {
      toasts.update((t) => t.filter((toast) => toast.id !== id));
    }, ms);
  }
  return id;
}

export function clearToastHistory() {
  toastHistory.set([]);
}
