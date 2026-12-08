<script lang="ts">
  import { toasts, toastHistory, toastHistoryOpen, clearToastHistory } from '$lib/stores/app';
  import { locale } from '$lib/i18n/locale';
  import { editorUi } from '$lib/i18n/editor-ui';

  $: E = editorUi[$locale];

  const typeColors: Record<string, string> = {
    info: 'var(--accent)',
    success: 'var(--success)',
    warning: 'var(--warning)',
    error: 'var(--error)'
  };

  function formatTime(at: number): string {
    try {
      return new Date(at).toLocaleTimeString($locale === 'zh-CN' ? 'zh-CN' : 'en-US', {
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit'
      });
    } catch {
      return '';
    }
  }
</script>

<div class="toast-root">
  {#if $toasts.length > 0}
    <div class="toast-container" aria-live="polite">
      {#each $toasts as toast (toast.id)}
        <div class="toast" style="border-left-color: {typeColors[toast.type]}">
          <span>{toast.message}</span>
          <button
            class="close-btn"
            on:click={() => toasts.update((t) => t.filter((x) => x.id !== toast.id))}
            aria-label={E.toastClose}
          >&#xd7;</button>
        </div>
      {/each}
    </div>
  {/if}

  {#if $toastHistory.length > 0}
    <button
      type="button"
      class="history-toggle"
      class:open={$toastHistoryOpen}
      on:click={() => toastHistoryOpen.update((v) => !v)}
      title={E.toastHistoryTitle}
      aria-expanded={$toastHistoryOpen}
    >
      {E.toastHistoryShort}
      <span class="count">{$toastHistory.length}</span>
    </button>
  {/if}

  {#if $toastHistoryOpen}
    <div class="history-panel" role="dialog" aria-label={E.toastHistoryTitle}>
      <div class="history-head">
        <strong>{E.toastHistoryTitle}</strong>
        <div class="history-actions">
          <button type="button" class="linkish" on:click={() => clearToastHistory()}>
            {E.toastHistoryClear}
          </button>
          <button
            type="button"
            class="close-btn"
            on:click={() => toastHistoryOpen.set(false)}
            aria-label={E.toastClose}
          >&#xd7;</button>
        </div>
      </div>
      <ul class="history-list">
        {#each [...$toastHistory].reverse() as item (item.id + ':' + item.at)}
          <li style="border-left-color: {typeColors[item.type]}">
            <time>{formatTime(item.at)}</time>
            <span class="type">{item.type}</span>
            <span class="msg">{item.message}</span>
          </li>
        {/each}
      </ul>
    </div>
  {/if}
</div>

<style>
  .toast-root {
    position: fixed;
    top: 52px;
    right: 12px;
    z-index: 9999;
    display: flex;
    flex-direction: column;
    align-items: flex-end;
    gap: 6px;
    max-width: min(360px, calc(100vw - 24px));
    pointer-events: none;
  }

  .toast-container {
    display: flex;
    flex-direction: column;
    gap: 4px;
    width: 100%;
  }

  .toast {
    pointer-events: auto;
    display: flex;
    align-items: center;
    gap: 10px;
    padding: 8px 12px;
    background: var(--bg-elevated);
    border: 1px solid var(--border);
    border-left: 2px solid var(--accent);
    color: var(--text-primary);
    font-size: 12px;
    animation: slide-in-right 150ms ease;
    min-width: 180px;
  }

  .toast span {
    flex: 1;
  }

  .close-btn {
    flex-shrink: 0;
    width: 18px;
    height: 18px;
    display: flex;
    align-items: center;
    justify-content: center;
    color: var(--text-muted);
    font-size: 14px;
    line-height: 1;
    pointer-events: auto;
  }

  .close-btn:hover {
    background: var(--bg-hover);
    color: var(--text-primary);
  }

  .history-toggle {
    pointer-events: auto;
    display: inline-flex;
    align-items: center;
    gap: 6px;
    padding: 4px 10px;
    font-size: 11px;
    color: var(--text-secondary);
    background: var(--bg-elevated);
    border: 1px solid var(--border);
    border-radius: 4px;
  }

  .history-toggle:hover,
  .history-toggle.open {
    color: var(--text-primary);
    border-color: var(--accent);
  }

  .history-toggle .count {
    min-width: 1.25em;
    padding: 0 4px;
    border-radius: 3px;
    background: var(--bg-hover);
    font-variant-numeric: tabular-nums;
  }

  .history-panel {
    pointer-events: auto;
    width: 100%;
    max-height: min(420px, 55vh);
    display: flex;
    flex-direction: column;
    background: var(--bg-elevated);
    border: 1px solid var(--border);
    box-shadow: 0 8px 24px color-mix(in srgb, var(--bg-base) 55%, transparent);
  }

  .history-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    padding: 8px 10px;
    border-bottom: 1px solid var(--border);
    font-size: 12px;
  }

  .history-actions {
    display: flex;
    align-items: center;
    gap: 8px;
  }

  .linkish {
    font-size: 11px;
    color: var(--accent);
    background: none;
    border: none;
    padding: 0;
    cursor: pointer;
  }

  .linkish:hover {
    text-decoration: underline;
  }

  .history-list {
    list-style: none;
    margin: 0;
    padding: 4px 0;
    overflow: auto;
    font-size: 11px;
  }

  .history-list li {
    display: grid;
    grid-template-columns: auto auto 1fr;
    gap: 6px 8px;
    align-items: start;
    padding: 6px 10px;
    border-left: 2px solid var(--accent);
    border-bottom: 1px solid var(--border);
  }

  .history-list li:last-child {
    border-bottom: none;
  }

  .history-list time {
    color: var(--text-muted);
    font-variant-numeric: tabular-nums;
    white-space: nowrap;
  }

  .history-list .type {
    color: var(--text-secondary);
    text-transform: uppercase;
    font-size: 10px;
    letter-spacing: 0.02em;
  }

  .history-list .msg {
    color: var(--text-primary);
    word-break: break-word;
  }
</style>
