/**
 * Client half of the dsh-filemgr bundle.
 *
 * Registers one `main` page under the sidebar panel id `workspace-file-manager`
 * and its `sidebar.panellist` entry. The page resolves the selected Workspace or
 * Session directory through its authenticated Host route on every load, lists
 * folders, edits text files, creates files/folders, renames, and deletes entries.
 */
window.__ModuleLoader__.load({
  id: 'dsh-filemgr',
  factory(require) {
    const React = require('react')
    const h = React.createElement
    const { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } = React

    const NS = 'workspaceFileManager'
    const PANEL_ID = 'workspace-file-manager'
    const API_ROUTE = '/workspace-file-manager/api'
    const DOWNLOAD_ROUTE = '/workspace-file-manager/download'
    const STORAGE_KEY = 'dsh.workspace-file-manager.selection.v1'
    const DRAFT_PREFIX = 'dsh.workspace-file-manager.draft.v1:'
    const PLUGIN_VERSION = '1.0.11'

    const CSS = [
      '.wfm-page,.wfm-overlay,.wfm-modal-backdrop{--wfm-bg:var(--dsw-alias-bg-base);--wfm-panel:var(--dsw-alias-bg-layer-1);--wfm-panel2:var(--dsw-alias-bg-layer-2);--wfm-border:var(--dsw-alias-border-l1);--wfm-border-2:var(--dsw-alias-border-l2);--wfm-text:var(--dsw-alias-label-primary);--wfm-muted:var(--dsw-alias-label-secondary);--wfm-accent:#2563eb;--wfm-accent-d:#1d4ed8;--wfm-ok:var(--dsw-alias-state-success-primary);--wfm-err:var(--dsw-alias-state-error-primary);--wfm-warn:var(--dsw-alias-state-warn-primary);--wfm-line:color-mix(in srgb,var(--dsw-alias-border-l1) 75%,transparent);--wfm-hint:color-mix(in srgb,var(--dsw-alias-brand-primary) 9%,transparent);--wfm-grid:color-mix(in srgb,var(--dsw-alias-brand-primary) 6%,transparent);--wfm-mono:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace}',
      'body[data-ds-dark-theme] .wfm-page,body[data-ds-dark-theme] .wfm-overlay,body[data-ds-dark-theme] .wfm-modal-backdrop{--wfm-accent:#5b9dff;--wfm-accent-d:#7aa8ff}',
      '.wfm-page{position:relative;display:flex;flex-direction:column;width:100%;height:100%;min-height:0;background-color:var(--wfm-bg);background-image:linear-gradient(var(--wfm-grid) 1px,transparent 1px),linear-gradient(90deg,var(--wfm-grid) 1px,transparent 1px);background-size:22px 22px;color:var(--wfm-text);font-size:13px;line-height:1.5}',
      '.wfm-header{display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:12px 16px;padding:14px 18px;border-bottom:1px solid var(--wfm-border);box-sizing:border-box;background:var(--wfm-panel)}',
      '.wfm-heading{display:flex;align-items:center;gap:12px;min-width:0}',
      '.wfm-heading-text{min-width:0}',
      '.wfm-brand{position:relative;display:inline-flex;align-items:center;justify-content:center;flex:none;width:34px;height:34px;padding:0;border:0;background:transparent;cursor:pointer;color:inherit}',
      '.wfm-brand::before{content:"";position:absolute;width:16px;height:16px;border:2px solid var(--wfm-accent);background:color-mix(in srgb,var(--wfm-accent) 14%,transparent);transform:rotate(45deg)}',
      '.wfm-brand::after{content:"";position:absolute;width:6px;height:6px;background:var(--wfm-accent);transform:rotate(45deg)}',
      '.wfm-brand:hover::before{border-color:var(--wfm-accent-d);background:color-mix(in srgb,var(--wfm-accent) 24%,transparent)}',
      '.wfm-brand:hover::after{transform:rotate(45deg) scale(1.15)}',
      '.wfm-heading h1{margin:0;font-size:18px;font-weight:600;line-height:26px;letter-spacing:.2px}',
      '.wfm-sub{margin:2px 0 0;color:var(--wfm-muted);font-size:12px}',
      '.wfm-picker{display:flex;flex-direction:column;gap:4px;min-width:0;flex:1 1 auto}',
      '.wfm-root{max-width:360px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-family:var(--wfm-mono);font-size:11px;color:var(--wfm-muted)}',
      '.wfm-toasts{position:absolute;top:10px;left:50%;transform:translateX(-50%);z-index:40;display:flex;flex-direction:column;align-items:center;gap:6px;max-width:min(360px,42%);pointer-events:none}',
      '.wfm-toast{pointer-events:auto;display:flex;align-items:center;gap:9px;box-sizing:border-box;max-width:100%;padding:9px 12px;border:1px solid var(--wfm-border-2);border-radius:0;background:var(--wfm-panel);color:var(--wfm-text);font-size:12.5px;line-height:1.5;box-shadow:0 8px 24px color-mix(in srgb,var(--wfm-text) 14%,transparent);animation:wfm-toast-in .18s ease-out;word-break:break-word}',
      '.wfm-toast-success{border-color:color-mix(in srgb,var(--wfm-ok) 55%,var(--wfm-border-2));background:color-mix(in srgb,var(--wfm-ok) 10%,var(--wfm-panel))}',
      '.wfm-toast-error{border-color:color-mix(in srgb,var(--wfm-err) 55%,var(--wfm-border-2));background:color-mix(in srgb,var(--wfm-err) 10%,var(--wfm-panel))}',
      '.wfm-toast-icon{display:inline-flex;align-items:center;justify-content:center;flex:none;width:20px;height:20px;border-radius:0;background:color-mix(in srgb,var(--wfm-ok) 16%,transparent);color:var(--wfm-ok)}',
      '.wfm-toast-error .wfm-toast-icon{background:color-mix(in srgb,var(--wfm-err) 16%,transparent);color:var(--wfm-err)}',
      '.wfm-toast-text{flex:1;min-width:0}',
      '.wfm-toast-close{flex:none;display:inline-flex;align-items:center;justify-content:center;width:22px;height:22px;padding:0;border:0;border-radius:0;background:transparent;color:var(--wfm-muted);font:inherit;line-height:1;cursor:pointer}',
      '.wfm-toast-close:hover{background:var(--wfm-hint);color:var(--wfm-accent)}',
      '.wfm-main{flex:1;min-height:0;display:flex;gap:14px;padding:14px 16px 16px}',
      '.wfm-browser{display:flex;flex-direction:column;flex:1 1 46%;min-width:0;min-height:0;border:1px solid var(--wfm-border-2);border-radius:0;background:var(--wfm-panel);box-shadow:none;overflow:hidden}',
      '.wfm-editor{display:flex;flex-direction:column;flex:1 1 54%;min-width:0;min-height:0;border:1px solid var(--wfm-border-2);border-radius:0;background:var(--wfm-panel);box-shadow:none;overflow:hidden}',
      '.wfm-toolbar{display:flex;flex-wrap:nowrap;align-items:center;gap:6px;padding:8px;border-bottom:1px solid var(--wfm-border);border-radius:0;background:var(--wfm-panel2)}',
      '.wfm-crumbs{display:flex;align-items:center;gap:0;flex:1 1 auto;min-width:0;overflow:hidden;font-family:var(--wfm-mono);font-size:12px}',
      '.wfm-toolbar-actions{flex:none;display:flex;align-items:center;gap:4px}',
      '.wfm-crumb{max-width:180px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;padding:4px 7px;border:0;border-radius:0;background:transparent;color:var(--wfm-muted);font:inherit;cursor:pointer}',
      '.wfm-crumb:hover{background:var(--wfm-hint);color:var(--wfm-accent)}',
      '.wfm-crumb-sep{flex:none;color:var(--wfm-muted)}',
      '.wfm-btn{display:inline-flex;align-items:center;justify-content:center;gap:5px;height:30px;padding:0 10px;border:1px solid var(--wfm-border-2);border-radius:0;background:var(--wfm-panel);color:var(--wfm-text);font:inherit;font-size:12px;font-weight:500;white-space:nowrap;cursor:pointer;transition:border-color .12s ease,color .12s ease,background .12s ease,transform .12s ease,box-shadow .12s ease}',
      '.wfm-btn:hover:not(:disabled){border-color:var(--wfm-accent);color:var(--wfm-accent);transform:translateY(-1px);box-shadow:0 2px 8px color-mix(in srgb,var(--wfm-accent) 22%,transparent)}',
      '.wfm-btn:active:not(:disabled){transform:translateY(0)}',
      '.wfm-btn:disabled{opacity:.45;cursor:not-allowed}',
      '.wfm-btn-primary{border-color:var(--wfm-accent);background:var(--wfm-accent);color:var(--dsw-alias-bg-base);font-weight:600}',
      '.wfm-btn-primary:hover:not(:disabled){border-color:var(--wfm-accent-d);background:var(--wfm-accent-d);color:var(--dsw-alias-bg-base);box-shadow:0 4px 12px color-mix(in srgb,var(--wfm-accent) 35%,transparent)}',
      '.wfm-btn-danger{border-color:color-mix(in srgb,var(--wfm-err) 45%,var(--wfm-border-2));background:var(--wfm-panel);color:var(--wfm-err);font-weight:500}',
      '.wfm-btn-danger:hover:not(:disabled){border-color:var(--wfm-err);background:var(--wfm-panel);color:var(--wfm-err);box-shadow:0 2px 8px color-mix(in srgb,var(--wfm-err) 24%,transparent)}',
      '.wfm-list{flex:1;min-height:0;overflow:auto;padding:0;scrollbar-width:thin;scrollbar-color:var(--wfm-border-2) transparent}',
      '.wfm-row{display:flex;align-items:center;gap:2px;border-bottom:1px solid var(--wfm-line);border-radius:0;transition:background .12s ease}',
      '.wfm-row:hover{background:var(--wfm-hint)}',
      '.wfm-row-active{background:var(--wfm-hint);box-shadow:inset 3px 0 0 var(--wfm-accent)}',
      '.wfm-row-main{flex:1;min-width:0;display:flex;align-items:center;gap:10px;height:38px;padding:0 10px;border:0;border-radius:0;background:transparent;color:inherit;font:inherit;text-align:left;cursor:pointer}',
      '.wfm-row-main[aria-disabled="true"]{opacity:.5;cursor:default}',
      '.wfm-row-icon{display:inline-flex;align-items:center;justify-content:center;flex:none;width:26px;height:26px;border:1px solid color-mix(in srgb,var(--wfm-ok) 35%,var(--wfm-border));border-radius:0;background:color-mix(in srgb,var(--wfm-ok) 10%,transparent);color:var(--wfm-ok)}',
      '.wfm-row-icon-folder{border-color:color-mix(in srgb,var(--wfm-accent) 38%,var(--wfm-border));background:color-mix(in srgb,var(--wfm-accent) 12%,transparent);color:var(--wfm-accent)}',
      '.wfm-row-icon-archive{border-color:color-mix(in srgb,var(--wfm-warn) 42%,var(--wfm-border));background:color-mix(in srgb,var(--wfm-warn) 14%,transparent);color:var(--wfm-warn)}',
      '.wfm-row-name{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}',
      '.wfm-row-size{flex:none;color:var(--wfm-muted);font-family:var(--wfm-mono);font-size:11px;font-variant-numeric:tabular-nums}',
      '.wfm-row-actions{flex:none;display:flex;justify-content:flex-end;gap:0;width:116px;padding-right:4px;box-sizing:border-box;opacity:0;transition:opacity .12s ease}',
      '.wfm-row:hover .wfm-row-actions,.wfm-row:focus-within .wfm-row-actions{opacity:1}',
      '.wfm-icon-btn{display:inline-flex;align-items:center;justify-content:center;width:28px;height:28px;padding:0;border:1px solid transparent;border-radius:0;background:transparent;color:var(--wfm-muted);font:inherit;font-size:15px;line-height:1;cursor:pointer;transition:border-color .12s ease,color .12s ease,background .12s ease}',
      '.wfm-icon-btn:hover:not(:disabled){border-color:color-mix(in srgb,var(--wfm-accent) 45%,var(--wfm-border));background:var(--wfm-hint);color:var(--wfm-accent)}',
      '.wfm-icon-btn:disabled{opacity:.35;cursor:not-allowed}',
      '.wfm-empty{display:flex;flex-direction:column;align-items:center;justify-content:center;gap:10px;height:100%;min-height:120px;padding:24px;box-sizing:border-box;color:var(--wfm-muted);text-align:center;font-size:12px}',
      '.wfm-empty-icon{display:inline-flex;align-items:center;justify-content:center;width:52px;height:52px;border:1px solid color-mix(in srgb,var(--wfm-accent) 35%,var(--wfm-border));border-radius:0;background:var(--wfm-hint);color:var(--wfm-accent);box-shadow:none}',
      '.wfm-editor-head{display:flex;align-items:center;gap:8px;min-height:46px;box-sizing:border-box;padding:8px 12px;border-bottom:1px solid var(--wfm-border);border-radius:0;background:var(--wfm-panel2)}',
      '.wfm-editor-path{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-family:var(--wfm-mono);font-size:12px}',
      '.wfm-editor-meta{flex:none;color:var(--wfm-muted);font-family:var(--wfm-mono);font-size:11px}',
      '.wfm-editor-dirty{color:var(--wfm-warn);font-weight:600}',
      '.wfm-archive{display:flex;flex-direction:column;min-height:0;flex:1}',
      '.wfm-archive-meta{display:flex;flex-wrap:wrap;gap:6px;padding:8px 12px;border-bottom:1px solid var(--wfm-border);border-radius:0;background:var(--wfm-panel2);color:var(--wfm-muted);font-family:var(--wfm-mono);font-size:11px}',
      '.wfm-archive-meta span{padding:2px 9px;border:1px solid var(--wfm-border);border-radius:0;background:var(--wfm-panel)}',
      '.wfm-archive-list{flex:1;min-height:0;overflow:auto;padding:0;scrollbar-width:thin;scrollbar-color:var(--wfm-border-2) transparent}',
      '.wfm-image{flex:1;min-height:0;display:flex;align-items:center;justify-content:center;padding:12px;overflow:auto;background:var(--wfm-panel)}',
      '.wfm-image img{max-width:100%;max-height:100%;object-fit:contain;display:block;image-orientation:from-image}',
      '.wfm-archive-row{display:flex;align-items:center;gap:8px;min-height:34px;padding:0 12px;border-bottom:1px solid var(--wfm-line);border-radius:0}',
      '.wfm-archive-row:hover{background:var(--wfm-hint)}',
      '.wfm-archive-name{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-family:var(--wfm-mono);font-size:12px}',
      '.wfm-archive-tag{flex:none;padding:1px 7px;border:1px solid var(--wfm-border-2);border-radius:0;color:var(--wfm-muted);font-family:var(--wfm-mono);font-size:10px}',
      '.wfm-archive-tag-warn{border-color:var(--wfm-warn);color:var(--wfm-warn);background:color-mix(in srgb,var(--wfm-warn) 10%,transparent)}',
      '.wfm-code{position:relative;flex:1;min-height:0;overflow:hidden;background:var(--wfm-panel)}',
      '.wfm-code-hl,.wfm-code-input{position:absolute;inset:0;margin:0;padding:14px 16px;border:0;box-sizing:border-box;font-family:var(--wfm-mono);font-size:12.5px;line-height:1.65;tab-size:2;white-space:pre;overflow:auto}',
      '.wfm-code-hl{pointer-events:none;overflow:hidden;color:var(--wfm-text);background:transparent;scrollbar-width:none}',
      '.wfm-code-input{width:100%;height:100%;resize:none;outline:none;background:transparent;color:transparent;caret-color:var(--wfm-text);appearance:none;-webkit-appearance:none;border-radius:0;scrollbar-width:thin;scrollbar-color:var(--wfm-border-2) transparent}',
      '.wfm-code-input::selection{background:color-mix(in srgb,var(--wfm-accent) 24%,transparent);color:transparent}',
      '.wfm-tok-com{color:var(--wfm-muted);font-style:italic}',
      '.wfm-tok-str{color:var(--wfm-ok)}',
      '.wfm-tok-key{color:var(--wfm-accent);font-weight:500}',
      '.wfm-tok-num{color:var(--wfm-warn)}',
      '.wfm-tok-fn{color:color-mix(in srgb,var(--wfm-accent) 55%,var(--wfm-ok))}',
      '.wfm-tok-tag{color:var(--wfm-accent)}',
      '.wfm-tok-attr{color:var(--wfm-warn)}',
      '.wfm-tok-punc{color:var(--wfm-muted)}',
      '.wfm-tok-var{color:color-mix(in srgb,var(--wfm-accent) 45%,var(--wfm-ok))}',
      '.wfm-tok-head{color:var(--wfm-accent);font-weight:600}',
      '.wfm-tok-link{color:var(--wfm-ok);text-decoration:underline}',
      '.wfm-modal-backdrop{position:fixed;inset:0;z-index:1000;display:flex;align-items:center;justify-content:center;padding:20px;background:color-mix(in srgb,var(--wfm-bg) 72%,transparent)}',
      '.wfm-modal{width:min(420px,100%);max-width:100%;max-height:calc(100vh - 40px);overflow:auto;box-sizing:border-box;padding:20px;border:1px solid var(--wfm-border-2);border-radius:0;background:var(--wfm-panel);color:var(--wfm-text);box-shadow:0 18px 50px color-mix(in srgb,var(--wfm-text) 22%,transparent)}',
      '.wfm-modal:focus{outline:none}',
      '.wfm-dialog-head{display:flex;align-items:center;gap:11px;margin-bottom:14px}',
      '.wfm-dialog-heading{min-width:0}',
      '.wfm-dialog-heading h2{margin:0;font-size:16px;font-weight:600;line-height:23px}',
      '.wfm-dialog-badge{display:inline-flex;align-items:center;justify-content:center;flex:none;width:34px;height:34px;border:1px solid color-mix(in srgb,var(--wfm-accent) 55%,var(--wfm-border-2));border-radius:0;background:var(--wfm-hint);color:var(--wfm-accent);box-shadow:none}',
      '.wfm-dialog-badge-danger{border-color:color-mix(in srgb,var(--wfm-err) 60%,var(--wfm-border-2));background:color-mix(in srgb,var(--wfm-err) 9%,transparent);color:var(--wfm-err)}',
      '.wfm-dialog-badge-warn{border-color:color-mix(in srgb,var(--wfm-warn) 60%,var(--wfm-border-2));background:color-mix(in srgb,var(--wfm-warn) 11%,transparent);color:var(--wfm-warn)}',
      '.wfm-dialog-text{margin:0 0 14px;padding:9px 11px;border:1px solid color-mix(in srgb,var(--wfm-accent) 30%,var(--wfm-border));border-radius:0;background:var(--wfm-hint);color:var(--wfm-text);font-size:12px;line-height:1.6;word-break:break-word}',
      '.wfm-prompt-target{font-weight:700;color:var(--wfm-accent)}',
      '.wfm-field-label{display:block;margin-bottom:6px;color:var(--wfm-muted);font-family:var(--wfm-mono);font-size:11px;font-weight:600;letter-spacing:.06em;text-transform:uppercase}',
      '.wfm-input{width:100%;box-sizing:border-box;height:40px;padding:0 12px;border:1px solid var(--wfm-border-2);border-radius:0;background:var(--wfm-panel);color:var(--wfm-text);font:inherit;font-size:13.5px;outline:none;box-shadow:none;appearance:none;-webkit-appearance:none;transition:border-color .12s ease,box-shadow .12s ease}',
      '.wfm-input:focus{border-color:var(--wfm-accent);box-shadow:0 0 0 2px color-mix(in srgb,var(--wfm-accent) 18%,transparent)}',
      '.wfm-input::placeholder{color:var(--wfm-muted);opacity:.7}',
      '.wfm-check{display:flex;align-items:center;gap:8px;margin:2px 0 12px;padding:9px 11px;border:1px solid var(--wfm-border);border-radius:0;background:var(--wfm-panel2);color:var(--wfm-text);font-size:12px;cursor:pointer}',
      '.wfm-check[aria-disabled="true"]{opacity:.5;cursor:not-allowed}',
      '.wfm-checkbox{display:inline-flex;align-items:center;justify-content:center;flex:none;width:18px;height:18px;border:1px solid var(--wfm-border-2);border-radius:0;background:var(--wfm-panel);color:var(--wfm-accent);transition:background .12s ease,border-color .12s ease;box-sizing:border-box}',
      '.wfm-checkbox-on{border-color:var(--wfm-accent);background:var(--wfm-accent);color:var(--dsw-alias-bg-base)}',
      '.wfm-pick-all{display:flex;align-items:center;justify-content:space-between;gap:10px;margin:0 0 8px;color:var(--wfm-muted);font-size:12px}',
      '.wfm-pick-all-btn{border:1px solid transparent;border-radius:0;padding:2px 7px;background:transparent;color:var(--wfm-accent);font:inherit;font-size:12px;cursor:pointer}',
      '.wfm-pick-all-btn:hover{border-color:var(--wfm-accent);background:var(--wfm-hint)}',
      '.wfm-pick-list{display:flex;flex-direction:column;gap:0;max-height:220px;overflow:auto;margin:0 0 12px;padding:0;border:1px solid var(--wfm-border-2);border-radius:0;background:var(--wfm-panel);scrollbar-width:thin;scrollbar-color:var(--wfm-border-2) transparent}',
      '.wfm-pick-row{display:flex;align-items:center;gap:9px;padding:6px 8px;border-bottom:1px solid var(--wfm-line);border-radius:0;cursor:pointer;font-size:12.5px;color:var(--wfm-text)}',
      '.wfm-pick-row:last-child{border-bottom:0}',
      '.wfm-pick-row:hover{background:var(--wfm-hint)}',
      '.wfm-pick-row[aria-checked="true"]{background:var(--wfm-hint);box-shadow:inset 3px 0 0 var(--wfm-accent)}',
      '.wfm-pick-name{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}',
      '.wfm-modal-actions{display:flex;justify-content:flex-end;gap:10px;margin-top:18px}',
      '.wfm-modal-actions .wfm-btn{height:34px;padding:0 16px;border-radius:0;font-size:13px}',
      '.wfm-modal-actions .wfm-btn:not(.wfm-btn-primary):not(.wfm-btn-danger){background:var(--wfm-panel)}',
      '.wfm-modal-error{margin:8px 0 0;color:var(--wfm-err);font-size:12px}',
      '.wfm-about{display:flex;flex-direction:column;gap:14px}',
      '.wfm-about-head{display:flex;align-items:center;gap:12px}',
      '.wfm-about-mark{position:relative;display:inline-flex;align-items:center;justify-content:center;flex:none;width:34px;height:34px;pointer-events:none}',
      '.wfm-about-mark::before{content:"";position:absolute;width:16px;height:16px;border:2px solid var(--wfm-accent);background:color-mix(in srgb,var(--wfm-accent) 14%,transparent);transform:rotate(45deg)}',
      '.wfm-about-mark::after{content:"";position:absolute;width:6px;height:6px;background:var(--wfm-accent);transform:rotate(45deg)}',
      '.wfm-about-name{display:block;font-size:15px;font-weight:600;line-height:22px}',
      '.wfm-about-version{display:block;margin-top:2px;color:var(--wfm-muted);font-family:var(--wfm-mono);font-size:11px}',
      '.wfm-about-desc{margin:0;color:var(--wfm-muted);font-size:12.5px;line-height:1.65}',
      '.wfm-spin{animation:wfm-rotate .7s linear infinite}',
      '@keyframes wfm-rotate{to{transform:rotate(360deg)}}',
      '@keyframes wfm-toast-in{from{opacity:0;transform:translateY(-6px)}to{opacity:1;transform:none}}',
      '.wfm-head-side{display:flex;align-items:flex-start;gap:8px;min-width:0;max-width:100%;flex:0 1 360px}',
      '.wfm-dropdown{position:relative;min-width:0;width:100%;max-width:360px}',
      '.wfm-dropdown-trigger{display:flex;align-items:center;gap:8px;width:100%;height:34px;padding:0 10px;border:1px solid var(--wfm-border-2);border-radius:0;background:var(--wfm-panel);color:var(--wfm-text);font:inherit;font-size:13px;cursor:pointer;box-sizing:border-box;text-align:left;transition:border-color .12s ease,box-shadow .12s ease}',
      '.wfm-dropdown-trigger:hover:not(:disabled){border-color:var(--wfm-accent)}',
      '.wfm-dropdown-trigger:focus-visible{border-color:var(--wfm-accent);box-shadow:0 0 0 2px color-mix(in srgb,var(--wfm-accent) 18%,transparent)}',
      '.wfm-dropdown-trigger:disabled{opacity:.5;cursor:not-allowed}',
      '.wfm-dropdown-value{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}',
      '.wfm-dropdown-chevron{flex:none;color:var(--wfm-muted);transition:transform .15s ease}',
      '.wfm-dropdown-chevron-open{transform:rotate(180deg)}',
      '.wfm-dropdown-menu{position:absolute;top:calc(100% + 5px);left:0;right:0;min-width:180px;max-height:260px;overflow:auto;padding:0;border:1px solid var(--wfm-border-2);border-radius:0;background:var(--wfm-panel);box-shadow:0 12px 32px color-mix(in srgb,var(--wfm-text) 18%,transparent);z-index:30;box-sizing:border-box;scrollbar-width:thin;scrollbar-color:var(--wfm-border-2) transparent}',
      '.wfm-dropdown-option{display:flex;align-items:center;gap:7px;width:100%;min-height:32px;padding:0 10px;border:0;border-bottom:1px solid var(--wfm-line);border-radius:0;background:transparent;color:var(--wfm-text);font:inherit;font-size:12.5px;text-align:left;cursor:pointer}',
      '.wfm-dropdown-option:last-child{border-bottom:0}',
      '.wfm-dropdown-option[data-active="true"]{background:var(--wfm-panel2)}',
      '.wfm-dropdown-option[aria-selected="true"]{color:var(--wfm-accent);font-weight:600}',
      '.wfm-dropdown-check{flex:none;width:16px;display:inline-flex;align-items:center;justify-content:center;color:var(--wfm-accent)}',
      '.wfm-dropdown-option-label{min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}',
      '.wfm-close-btn{flex:none;width:32px;height:32px;font-size:18px;border:1px solid var(--wfm-border-2);border-radius:0;color:var(--wfm-muted)}',
      '.wfm-overlay{position:fixed;inset:0;z-index:900;display:flex;align-items:center;justify-content:center;padding:20px;box-sizing:border-box;pointer-events:auto;background:color-mix(in srgb,var(--wfm-bg) 72%,transparent)}',
      '.wfm-panel{display:flex;flex-direction:column;box-sizing:border-box;width:min(1120px,100%);height:min(780px,100%);max-width:100%;max-height:100%;min-height:260px;border:1px solid var(--wfm-border-2);border-radius:0;background:var(--wfm-panel);color:var(--wfm-text);box-shadow:0 24px 64px color-mix(in srgb,var(--wfm-text) 24%,transparent);overflow:hidden;outline:none}',
      '.wfm-panel:focus{outline:none}',
      '.wfm-btn:focus-visible,.wfm-icon-btn:focus-visible,.wfm-brand:focus-visible,.wfm-toast-close:focus-visible,.wfm-pick-all-btn:focus-visible,.wfm-pick-row:focus-visible,.wfm-crumb:focus-visible,.wfm-row-main:focus-visible,.wfm-check:focus-visible,.wfm-dropdown-trigger:focus-visible,.wfm-dropdown-option:focus-visible{outline:2px solid var(--wfm-accent);outline-offset:2px}',
      '.wfm-editor:focus-within{border-color:var(--wfm-accent)}',
      '@media (hover:none){.wfm-row-actions{opacity:1;width:auto}.wfm-row-main{height:42px}.wfm-icon-btn{width:34px;height:34px}}',
      '@media (max-width:820px){.wfm-overlay{padding:0;background:var(--wfm-bg)}.wfm-panel{width:100%;height:100%;height:100dvh;max-width:none;max-height:none;min-height:0;border:0;padding-top:env(safe-area-inset-top);padding-right:env(safe-area-inset-right);padding-bottom:env(safe-area-inset-bottom);padding-left:env(safe-area-inset-left)}.wfm-header{padding:10px 12px;gap:8px}.wfm-heading{flex:1 1 auto;gap:10px}.wfm-heading h1{font-size:16px;line-height:22px}.wfm-sub{display:none}.wfm-head-side{flex:1 1 100%;max-width:none;gap:6px;align-items:center}.wfm-picker{flex:1 1 auto}.wfm-dropdown{max-width:none}.wfm-root{max-width:100%}.wfm-close-btn{width:34px;height:34px}.wfm-main{flex-direction:column;gap:8px;padding:8px;overflow:hidden}.wfm-browser{flex:0 0 40%;min-height:0}.wfm-editor{flex:1 1 0;min-height:0}.wfm-toolbar{flex-wrap:wrap;padding:6px;gap:4px}.wfm-crumbs{min-height:30px}.wfm-crumb{max-width:140px;padding:4px 6px}.wfm-toolbar-actions{margin-left:auto}.wfm-editor-head{flex-wrap:wrap;min-height:0;padding:6px 8px;gap:4px 6px}.wfm-editor-head .wfm-editor-meta:not(.wfm-editor-dirty){display:none}.wfm-editor-path{flex:1 1 120px;font-size:11px}.wfm-btn{height:30px;padding:0 8px}.wfm-code-hl,.wfm-code-input{padding:10px 12px;font-size:16px;line-height:1.5}.wfm-toasts{top:8px;max-width:calc(100% - 20px)}.wfm-dropdown-menu{max-height:50dvh}.wfm-modal-backdrop{padding:12px}.wfm-modal{width:100%;max-height:calc(100dvh - 24px);padding:16px}.wfm-input{font-size:16px}.wfm-modal-actions .wfm-btn{height:40px}.wfm-pick-list{max-height:180px}.wfm-pick-row{min-height:38px}.wfm-check{padding:8px 10px}}',
      '@media (max-width:820px){.wfm-main-collapsed .wfm-browser{flex:1 1 auto}.wfm-preview-collapsed{flex:none;display:flex;align-items:center;justify-content:space-between;gap:8px;min-height:44px;padding:6px 8px;box-sizing:border-box;border:1px solid var(--wfm-border-2);background:var(--wfm-panel)}.wfm-preview-collapsed-label{min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;color:var(--wfm-muted);font-size:12px}}',
      '@media (max-width:520px){.wfm-header{padding:8px 10px;gap:6px}.wfm-heading{gap:8px}.wfm-root{display:none}.wfm-main{padding:6px;gap:6px}.wfm-browser{flex-basis:38%}.wfm-toolbar-actions{gap:2px}.wfm-crumb{max-width:100px}.wfm-editor-path{flex-basis:90px}.wfm-row-actions .wfm-icon-btn{width:32px;height:32px}.wfm-row-main{height:40px;padding:0 8px;gap:8px}.wfm-row-icon{width:24px;height:24px}.wfm-row-name{font-size:12.5px}.wfm-row-actions{width:auto}.wfm-toasts{top:6px}}',
      '@media (max-height:480px) and (max-width:820px){.wfm-heading{display:none}.wfm-header{padding:6px 8px}.wfm-head-side{flex:1 1 100%}.wfm-main{padding:6px;gap:6px}.wfm-browser{flex-basis:34%}}',
    ].join('\n')

    const ZH = {
      panel: '文件管理器',
      title: '文件管理器',
      about: '关于',
      aboutName: 'dsh-filemgr · DSH 文件管理器',
      aboutVersion: '版本 {version}',
      aboutDescription: '在 DSH 侧栏打开浮动文件管理器，浏览、编辑和管理当前工作区文件。',
      subtitle: '浏览、编辑和管理当前工作区文件。',
      workspace: '工作区',
      resolving: '正在解析工作区路径…',
      pathUnavailable: '路径暂不可用',
      loadingWorkspaces: '正在读取工作区…',
      refresh: '刷新',
      newFile: '新建文件',
      newFolder: '新建文件夹',
      up: '上一级',
      root: '工作区',
      empty: '这个文件夹是空的',
      loading: '正在读取文件夹…',
      selectFile: '从左侧选择文件来查看和编辑，或新建一个文件。',
      noWorkspace: '还没有可管理的工作区。',
      rename: '重命名',
      delete: '删除',
      save: '保存',
      saving: '保存中…',
      saved: '已保存',
      download: '下载',
      downloaded: '已开始下载',
      downloadHint: '下载磁盘上的当前文件',
      dshPreview: 'DSH 预览',
      archive: '压缩包',
      extract: '解压',
      extracting: '解压中…',
      extractTo: '解压到文件夹',
      extractTitle: '解压压缩包',
      extractPrompt: '将 “{name}” 解压到同一目录下的文件夹：',
      extracted: '已解压到 {dest}',
      extractedSkipped: '已解压到 {dest}（跳过 {n} 个特殊条目）',
      archiveEmpty: '这个压缩包是空的',
      archiveEntries: '{n} 个条目',
      archiveTotal: '原始大小 {size}',
      archiveEncrypted: '已加密',
      archiveUnsafe: '路径不安全',
      archiveUnsupportedEntry: '特殊条目',
      compress: '压缩为 ZIP',
      compressFolder: '压缩当前文件夹',
      compressSelected: '压缩所选文件/文件夹…',
      compressTitle: '压缩所选文件或文件夹',
      compressConfirm: '压缩',
      compressSelectHint: '选择要包含在压缩包里的文件或文件夹：',
      compressName: '压缩包名称',
      compressCount: '已选 {n} 项',
      selectAll: '全选',
      clearAll: '清空',
      compressing: '压缩中…',
      archiveCreated: '已创建压缩包 {path}',
      archiveViewerLabel: '压缩包内容',
      name: '名称',
      namePlaceholder: '输入名称',
      create: '创建',
      cancel: '取消',
      confirmDelete: '确定删除',
      deleteFilePrompt: '要删除文件 “{name}” 吗？此操作不可撤销。',
      deleteDirPrompt: '要删除文件夹 “{name}” 吗？此操作不可撤销。',
      deleteRecursive: '同时删除文件夹里的所有内容',
      renamed: '已重命名',
      created: '已创建',
      deleted: '已删除',
      fileLoading: '正在读取文件…',
      unsaved: '有未保存的更改',
      networkError: '无法连接到 Host：{message}',
      requestFailed: '请求失败（{status}）',
      dismiss: '关闭提示',
      close: '关闭',
      editorLabel: '文件内容',
      browserLabel: '文件列表',
      noFile: '未选择文件',
      preview: '预览',
      collapsePreview: '收起预览',
      expandPreview: '展开预览',
      unsupportedEntry: '此条目不是普通文件或文件夹',
      unsupportedShort: '不支持',
      folderLabel: '文件夹',
      fileLabel: '文件',
      dirMissing: '该文件夹已不存在，已返回工作区根目录',
      rootChanged: '工作区路径已变化，已关闭原来的文件',
      draftRestored: '已恢复上次未保存的草稿',
      discardTitle: '放弃未保存的更改',
      discardPrompt: '文件 “{path}” 有未保存的更改。继续将放弃这些更改。',
      discardConfirm: '放弃更改',
      retry: '重试',
      errAlreadyExists: '同名文件或文件夹已存在。',
      errDirectoryNotEmpty: '文件夹不是空的，请勾选“同时删除文件夹里的所有内容”。',
      errNotFound: '找不到该文件或文件夹。',
      errNotDirectory: '这不是一个文件夹。',
      errNotFile: '这不是一个普通文件。',
      errTooLarge: '文件超过 2 MiB，无法在这里编辑。',
      errNotText: '这不是 UTF-8 文本文件。',
      errReadOnly: '当前沙箱模式是只读的，不能修改文件。',
      errOutside: '路径超出了工作区范围。',
      errBadPath: '路径必须是工作区内的相对路径，且不能包含 “..”。',
      errBadName: '名称不合法。',
      errNameEmpty: '名称不能为空。',
      errInvalidName: '名称不能包含 “/”、“\\”，也不能是 “.” 或 “..”。',
      errPermission: '没有权限执行该操作。',
      errUnsupportedFs: '此文件系统不支持新建或删除文件夹。',
      errUnsupportedEntry: '只能重命名或删除普通文件和文件夹。',
      errArchiveUnsupported: '不支持这种压缩包格式（支持 ZIP、TAR、TAR.GZ、TGZ）。',
      errArchiveCorrupt: '压缩包已损坏或无法读取。',
      errArchiveTooLarge: '压缩包内容过大，超出处理限制。',
      errArchiveEncrypted: '压缩包已加密，无法解压。',
      errArchiveUnsafePath: '压缩包中包含不安全的路径，已拒绝解压。',
      errArchiveUnsupportedEntry: '压缩包中包含不支持的特殊条目。',
      errStale: '文件已在磁盘上发生变化，请重新打开后再保存。',
      errImage: '无法预览这张图片。',
      errSelectItems: '请至少选择一个文件或文件夹。',
      errUnknown: '操作失败：{message}',
    }

    const EN = {
      panel: 'File manager',
      title: 'File manager',
      about: 'About',
      aboutName: 'dsh-filemgr · DSH file manager',
      aboutVersion: 'Version {version}',
      aboutDescription: 'Opens a floating file manager from the DSH sidebar to browse, edit, and manage workspace files.',
      subtitle: 'Browse, edit, and manage files in the selected workspace.',
      workspace: 'Workspace',
      resolving: 'Resolving workspace path…',
      pathUnavailable: 'Path unavailable',
      loadingWorkspaces: 'Loading workspaces…',
      refresh: 'Refresh',
      newFile: 'New file',
      newFolder: 'New folder',
      up: 'Up one level',
      root: 'Workspace',
      empty: 'This folder is empty',
      loading: 'Reading folder…',
      selectFile: 'Choose a file on the left to view and edit, or create a new file.',
      noWorkspace: 'No workspace is available yet.',
      rename: 'Rename',
      delete: 'Delete',
      save: 'Save',
      saving: 'Saving…',
      saved: 'Saved',
      download: 'Download',
      downloaded: 'Download started',
      downloadHint: 'Download the current file from disk',
      dshPreview: 'Preview in DSH',
      archive: 'Archive',
      extract: 'Extract',
      extracting: 'Extracting…',
      extractTo: 'Extract to folder',
      extractTitle: 'Extract archive',
      extractPrompt: 'Extract “{name}” into a folder beside it:',
      extracted: 'Extracted to {dest}',
      extractedSkipped: 'Extracted to {dest} ({n} special entries skipped)',
      archiveEmpty: 'This archive is empty',
      archiveEntries: '{n} entries',
      archiveTotal: 'Original size {size}',
      archiveEncrypted: 'Encrypted',
      archiveUnsafe: 'Unsafe path',
      archiveUnsupportedEntry: 'Special entry',
      compress: 'Compress to ZIP',
      compressFolder: 'Compress current folder',
      compressSelected: 'Compress selected…',
      compressTitle: 'Compress selected items',
      compressConfirm: 'Compress',
      compressSelectHint: 'Choose the files or folders to include in the archive:',
      compressName: 'Archive name',
      compressCount: '{n} selected',
      selectAll: 'Select all',
      clearAll: 'Clear',
      compressing: 'Compressing…',
      archiveCreated: 'Archive created: {path}',
      archiveViewerLabel: 'Archive contents',
      name: 'Name',
      namePlaceholder: 'Enter a name',
      create: 'Create',
      cancel: 'Cancel',
      confirmDelete: 'Delete',
      deleteFilePrompt: 'Delete the file “{name}”? This cannot be undone.',
      deleteDirPrompt: 'Delete the folder “{name}”? This cannot be undone.',
      deleteRecursive: 'Also delete everything inside the folder',
      renamed: 'Renamed',
      created: 'Created',
      deleted: 'Deleted',
      fileLoading: 'Reading file…',
      unsaved: 'Unsaved changes',
      networkError: 'Could not reach the Host: {message}',
      requestFailed: 'Request failed ({status})',
      dismiss: 'Dismiss',
      close: 'Close',
      editorLabel: 'File content',
      browserLabel: 'File list',
      noFile: 'No file selected',
      preview: 'Preview',
      collapsePreview: 'Collapse preview',
      expandPreview: 'Expand preview',
      unsupportedEntry: 'This entry is neither a regular file nor a folder',
      unsupportedShort: 'Unsupported',
      folderLabel: 'Folder',
      fileLabel: 'File',
      dirMissing: 'That folder no longer exists; returned to the workspace root',
      rootChanged: 'The workspace path changed; the previous file was closed',
      draftRestored: 'Restored the unsaved draft from last time',
      discardTitle: 'Discard unsaved changes',
      discardPrompt: 'The file “{path}” has unsaved changes. Continue to discard them.',
      discardConfirm: 'Discard changes',
      retry: 'Retry',
      errAlreadyExists: 'A file or folder with that name already exists.',
      errDirectoryNotEmpty: 'The folder is not empty. Select “Also delete everything inside the folder”.',
      errNotFound: 'That file or folder was not found.',
      errNotDirectory: 'That is not a folder.',
      errNotFile: 'That is not a regular file.',
      errTooLarge: 'The file is larger than 2 MiB and cannot be edited here.',
      errNotText: 'That is not a UTF-8 text file.',
      errReadOnly: 'The sandbox mode is read-only, so changes are not allowed.',
      errOutside: 'The path leaves the workspace.',
      errBadPath: 'Paths must be relative to the workspace root and must not contain “..”.',
      errBadName: 'Invalid name.',
      errNameEmpty: 'Name must not be empty.',
      errInvalidName: 'The name cannot contain “/” or “\\”, and cannot be “.” or “..”.',
      errPermission: 'Permission denied for this operation.',
      errUnsupportedFs: 'This filesystem does not support creating or deleting folders.',
      errUnsupportedEntry: 'Only regular files and folders can be renamed or deleted.',
      errArchiveUnsupported: 'This archive format is not supported (ZIP, TAR, TAR.GZ, TGZ).',
      errArchiveCorrupt: 'The archive is damaged or cannot be read.',
      errArchiveTooLarge: 'The archive content is larger than the handling limit.',
      errArchiveEncrypted: 'The archive is encrypted and cannot be extracted.',
      errArchiveUnsafePath: 'The archive contains an unsafe path; extraction was refused.',
      errArchiveUnsupportedEntry: 'The archive contains an unsupported special entry.',
      errStale: 'The file changed on disk. Reopen it before saving.',
      errImage: 'This image could not be previewed.',
      errSelectItems: 'Select at least one file or folder.',
      errUnknown: 'Operation failed: {message}',
    }

    function baseName(path) {
      if (typeof path !== 'string') return ''
      const stripped = path.replace(/[\\/]+$/, '')
      if (stripped === '') return path
      const index = Math.max(stripped.lastIndexOf('/'), stripped.lastIndexOf('\\'))
      return index === -1 ? stripped : stripped.slice(index + 1)
    }

    function baseNameRel(rel) {
      if (typeof rel !== 'string') return ''
      const index = rel.lastIndexOf('/')
      return index === -1 ? rel : rel.slice(index + 1)
    }

    function joinRel(dir, name) {
      return dir === '' ? name : dir + '/' + name
    }

    function parentOf(rel) {
      const index = rel.lastIndexOf('/')
      return index === -1 ? '' : rel.slice(0, index)
    }

    function isArchiveName(name) {
      if (typeof name !== 'string') return false
      const lower = name.toLowerCase()
      return lower.endsWith('.zip') || lower.endsWith('.tar')
        || lower.endsWith('.tar.gz') || lower.endsWith('.tgz')
    }

    function isImageName(name) {
      if (typeof name !== 'string') return false
      const lower = name.toLowerCase()
      const dot = lower.lastIndexOf('.')
      if (dot === -1) return false
      return ['png', 'jpg', 'jpeg', 'jfif', 'gif', 'webp', 'bmp', 'avif', 'ico']
        .includes(lower.slice(dot + 1))
    }

    function stripArchiveExtension(name) {
      if (typeof name !== 'string') return 'extracted'
      const lower = name.toLowerCase()
      if (lower.endsWith('.tar.gz')) return name.slice(0, -7) || 'extracted'
      if (lower.endsWith('.tgz')) return name.slice(0, -4) || 'extracted'
      if (lower.endsWith('.zip')) return name.slice(0, -4) || 'extracted'
      if (lower.endsWith('.tar')) return name.slice(0, -4) || 'extracted'
      return name + '-extracted'
    }

    function formatSize(bytes) {
      if (typeof bytes !== 'number' || !isFinite(bytes) || bytes < 0) return ''
      if (bytes < 1024) return bytes + ' B'
      const units = ['KB', 'MB', 'GB']
      let value = bytes
      let unit = 'B'
      for (const next of units) {
        if (value < 1024) break
        value = value / 1024
        unit = next
      }
      const rounded = value >= 100 ? Math.round(value) : Math.round(value * 10) / 10
      return rounded + ' ' + unit
    }

    const HIGHLIGHT_LIMIT = 200000

    const JS_TOKEN_RE = /(\/\/[^\n]*|\/\*[\s\S]*?\*\/)|(`(?:\\[\s\S]|[^`\\])*`|'(?:\\.|[^'\\\n])*'|"(?:\\.|[^"\\\n])*")|(\b(?:const|let|var|function|return|if|else|for|while|do|class|extends|new|import|export|from|as|async|await|try|catch|finally|throw|typeof|instanceof|this|super|in|of|break|continue|switch|case|default|delete|void|yield|static|true|false|null|undefined|interface|type|enum|implements|public|private|protected|readonly)\b)|(\b\d+(?:\.\d+)?(?:[eE][+-]?\d+)?\b)|([A-Za-z_$][\w$]*(?=\s*\())|([{}()\[\];,.:?+\-*\/%=<>!&|~^]+)/g

    const PY_TOKEN_RE = /(#[^\n]*)|("""[\s\S]*?"""|'''[\s\S]*?'''|"(?:\\.|[^"\\\n])*"|'(?:\\.|[^'\\\n])*')|(\b(?:def|class|return|if|elif|else|for|while|in|not|and|or|import|from|as|try|except|finally|raise|with|lambda|yield|pass|break|continue|global|nonlocal|async|await|True|False|None|is|assert|del)\b)|(\b\d+(?:\.\d+)?\b)|([A-Za-z_]\w*(?=\s*\())|([{}()\[\];,.:?+\-*\/%=<>!&|~^@]+)/g

    const CSS_TOKEN_RE = /(\/\*[\s\S]*?\*\/)|("(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*')|(@[A-Za-z-]+)|(#[0-9a-fA-F]{3,8}\b)|(\b\d+(?:\.\d+)?(?:px|em|rem|%|vh|vw|s|ms|deg|fr)?\b)|([A-Za-z-]+(?=\s*:))|([{}();:,])/g

    const SH_TOKEN_RE = /(#[^\n]*)|("(?:\\.|[^"\\])*"|'[^']*')|(\b(?:if|then|else|elif|fi|for|in|do|done|while|case|esac|function|export|local|return|exit|echo|cd|source|set|unset|readonly)\b)|(\b\d+\b)|(\$[A-Za-z_]\w*|\$\{[^}]+\})|([|&;<>()]+)/g

    function languageForPath(path) {
      const lower = typeof path === 'string' ? path.toLowerCase() : ''
      const dot = lower.lastIndexOf('.')
      const extension = dot === -1 ? '' : lower.slice(dot + 1)
      if (extension === 'html' || extension === 'htm' || extension === 'xhtml' || extension === 'xml'
        || extension === 'svg' || extension === 'vue') return 'html'
      if (extension === 'css' || extension === 'scss' || extension === 'less') return 'css'
      if (extension === 'js' || extension === 'mjs' || extension === 'cjs' || extension === 'jsx'
        || extension === 'ts' || extension === 'tsx' || extension === 'json') return 'js'
      if (extension === 'py') return 'python'
      if (extension === 'md' || extension === 'markdown') return 'markdown'
      if (extension === 'sh' || extension === 'bash' || extension === 'zsh' || extension === 'shell') return 'shell'
      return 'plain'
    }

    function tokenizeRegex(text, pattern, classes) {
      const out = []
      const regex = new RegExp(pattern.source, pattern.flags)
      let last = 0
      let match
      while ((match = regex.exec(text)) !== null) {
        if (match[0].length === 0) {
          regex.lastIndex += 1
          continue
        }
        if (match.index > last) out.push([text.slice(last, match.index), null])
        let kind = null
        for (let index = 1; index < match.length; index += 1) {
          if (match[index] !== undefined) {
            kind = classes[index - 1] || null
            break
          }
        }
        out.push([match[0], kind])
        last = match.index + match[0].length
      }
      if (last < text.length) out.push([text.slice(last), null])
      return out
    }

    function highlightHtml(text) {
      const out = []
      const tagPattern = /<!--[\s\S]*?-->|<!DOCTYPE[^>]*>|<\/?[A-Za-z][^>]*>/gi
      let last = 0
      let match
      while ((match = tagPattern.exec(text)) !== null) {
        if (match.index > last) out.push([text.slice(last, match.index), null])
        const token = match[0]
        if (token.startsWith('<!--')) {
          out.push([token, 'com'])
        } else if (/^<!DOCTYPE/i.test(token)) {
          out.push([token, 'key'])
        } else {
          const parts = /^(<\/?)([A-Za-z][\w:-]*)([\s\S]*?)(\/?>)$/.exec(token)
          if (!parts) {
            out.push([token, 'tag'])
          } else {
            out.push([parts[1], 'punc'])
            out.push([parts[2], 'tag'])
            const attributeText = parts[3]
            const attributePattern = /("(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*')|([A-Za-z_:@][\w:.-]*)(\s*=\s*)?/g
            let attributeLast = 0
            let attributeMatch
            while ((attributeMatch = attributePattern.exec(attributeText)) !== null) {
              if (attributeMatch.index > attributeLast) {
                out.push([attributeText.slice(attributeLast, attributeMatch.index), null])
              }
              if (attributeMatch[1]) {
                out.push([attributeMatch[1], 'str'])
              } else if (attributeMatch[2]) {
                out.push([attributeMatch[2], 'attr'])
                if (attributeMatch[3]) out.push([attributeMatch[3], 'punc'])
              }
              attributeLast = attributeMatch.index + attributeMatch[0].length
            }
            if (attributeLast < attributeText.length) {
              out.push([attributeText.slice(attributeLast), null])
            }
            out.push([parts[4], 'punc'])
          }
        }
        last = match.index + token.length
      }
      if (last < text.length) out.push([text.slice(last), null])
      return out
    }

    function highlightMarkdown(text) {
      const out = []
      const lines = text.split('\n')
      let inFence = false
      for (let index = 0; index < lines.length; index += 1) {
        const line = lines[index]
        const newline = index < lines.length - 1 ? '\n' : ''
        if (/^\s*(```|~~~)/.test(line)) {
          inFence = !inFence
          out.push([line + newline, 'com'])
          continue
        }
        if (inFence) {
          out.push([line + newline, 'com'])
          continue
        }
        if (/^\s{0,3}#{1,6}\s/.test(line)) {
          out.push([line, 'head'])
          if (newline) out.push([newline, null])
          continue
        }
        if (/^\s*>/.test(line)) {
          out.push([line, 'com'])
          if (newline) out.push([newline, null])
          continue
        }
        const inlinePattern = /(`[^`\n]*`)|(\*\*[^*\n]+\*\*)|(\[[^\]\n]*\]\([^)\n]*\))/g
        let inlineLast = 0
        let inlineMatch
        while ((inlineMatch = inlinePattern.exec(line)) !== null) {
          if (inlineMatch.index > inlineLast) out.push([line.slice(inlineLast, inlineMatch.index), null])
          out.push([inlineMatch[0], inlineMatch[1] ? 'str' : inlineMatch[2] ? 'key' : 'link'])
          inlineLast = inlineMatch.index + inlineMatch[0].length
        }
        if (inlineLast < line.length) out.push([line.slice(inlineLast), null])
        if (newline) out.push([newline, null])
      }
      return out
    }

    function highlightCode(text, path) {
      if (typeof text !== 'string' || text === '') return []
      const language = languageForPath(path)
      if (language === 'plain' || text.length > HIGHLIGHT_LIMIT) return [text]
      let tokens
      if (language === 'html') tokens = highlightHtml(text)
      else if (language === 'markdown') tokens = highlightMarkdown(text)
      else if (language === 'css') {
        tokens = tokenizeRegex(text, CSS_TOKEN_RE, ['com', 'str', 'key', 'num', 'num', 'attr', 'punc'])
      } else if (language === 'python') {
        tokens = tokenizeRegex(text, PY_TOKEN_RE, ['com', 'str', 'key', 'num', 'fn', 'punc'])
      } else if (language === 'shell') {
        tokens = tokenizeRegex(text, SH_TOKEN_RE, ['com', 'str', 'key', 'num', 'var', 'punc'])
      } else {
        tokens = tokenizeRegex(text, JS_TOKEN_RE, ['com', 'str', 'key', 'num', 'fn', 'punc'])
      }
      return tokens.map(([value, kind], index) => (
        kind ? h('span', { key: index, className: 'wfm-tok-' + kind }, value) : value
      ))
    }

    function rememberKey(key) {
      try {
        window.localStorage.setItem(STORAGE_KEY, key)
      } catch {
        // Browser storage may be unavailable; the selection still works in memory.
      }
    }

    function initialKey() {
      try {
        return window.localStorage.getItem(STORAGE_KEY) || ''
      } catch {
        return ''
      }
    }

    function draftKey(selectionKey, root, path) {
      return DRAFT_PREFIX + selectionKey + '|' + root + '|' + path
    }

    function readDraft(key) {
      try {
        return window.sessionStorage.getItem(key)
      } catch {
        return null
      }
    }

    function clearDraft(key) {
      try {
        window.sessionStorage.removeItem(key)
      } catch {
        // Storage may be unavailable; drafts are best-effort.
      }
    }

    function clearDraftTree(selectionKey, root, target) {
      const prefix = draftKey(selectionKey, root, target)
      try {
        const keys = []
        for (let index = 0; index < window.sessionStorage.length; index += 1) {
          const key = window.sessionStorage.key(index)
          if (key !== null && (key === prefix || key.startsWith(prefix + '/'))) keys.push(key)
        }
        for (const key of keys) window.sessionStorage.removeItem(key)
      } catch {
        // Storage may be unavailable; drafts are best-effort.
      }
    }

    function persistDraftNow(draft) {
      if (!draft || !draft.dirty) return
      try {
        window.sessionStorage.setItem(draft.key, draft.content)
      } catch {
        // Storage may be unavailable; drafts are best-effort.
      }
    }

    function toFailure(error) {
      return {
        code: error && typeof error.code === 'string' ? error.code : '',
        message: error instanceof Error ? error.message : String(error),
      }
    }

    function isAbortError(error) {
      return Boolean(error) && (error.code === 'aborted' || error.name === 'AbortError')
    }

    function localizeError(t, failure) {
      const code = failure && typeof failure.code === 'string' ? failure.code : ''
      switch (code) {
        case 'already-exists':
        case 'FS_ALREADY_EXISTS':
          return t('errAlreadyExists')
        case 'FS_STALE_VERSION':
          return t('errStale')
        case 'image-load-failed':
          return t('errImage')
        case 'directory-not-empty':
          return t('errDirectoryNotEmpty')
        case 'not-found':
        case 'FS_NOT_FOUND':
          return t('errNotFound')
        case 'not-directory':
        case 'FS_NOT_DIRECTORY':
          return t('errNotDirectory')
        case 'not-a-file':
        case 'not-regular-file':
        case 'FS_NOT_REGULAR_FILE':
          return t('errNotFile')
        case 'too-large':
        case 'FS_TOO_LARGE':
          return t('errTooLarge')
        case 'not-text':
        case 'FS_NOT_TEXT':
          return t('errNotText')
        case 'sandbox-read-only':
        case 'FS_SANDBOX_DENIED':
          return t('errReadOnly')
        case 'outside-workspace':
          return t('errOutside')
        case 'bad-path':
          return t('errBadPath')
        case 'bad-name':
          return t('errBadName')
        case 'permission-denied':
        case 'FS_PERMISSION_DENIED':
          return t('errPermission')
        case 'unsupported-filesystem':
          return t('errUnsupportedFs')
        case 'unsupported-entry':
          return t('errUnsupportedEntry')
        case 'archive-unsupported':
          return t('errArchiveUnsupported')
        case 'archive-corrupt':
          return t('errArchiveCorrupt')
        case 'archive-too-large':
          return t('errArchiveTooLarge')
        case 'archive-encrypted':
          return t('errArchiveEncrypted')
        case 'archive-unsafe-path':
          return t('errArchiveUnsafePath')
        case 'archive-unsupported-entry':
          return t('errArchiveUnsupportedEntry')
        case 'network-error':
          return (failure && failure.message) || t('errUnknown', { message: '' })
        default:
          return t('errUnknown', { message: failure && failure.message ? failure.message : '' })
      }
    }

    function svgProps(size, spinning) {
      return {
        width: size,
        height: size,
        viewBox: '0 0 24 24',
        fill: 'none',
        stroke: 'currentColor',
        strokeWidth: 1.6,
        strokeLinecap: 'round',
        strokeLinejoin: 'round',
        'aria-hidden': 'true',
        focusable: 'false',
        className: spinning ? 'wfm-spin' : undefined,
        style: { display: 'block', flex: 'none' },
      }
    }

    function GlyphFolder({ size = 15 } = {}) {
      return h('svg', svgProps(size, false),
        h('path', { d: 'M3.5 7.2a1.7 1.7 0 0 1 1.7-1.7h4l1.8 2h7.8a1.7 1.7 0 0 1 1.7 1.7v8a1.7 1.7 0 0 1-1.7 1.7H5.2a1.7 1.7 0 0 1-1.7-1.7Z' }),
      )
    }

    function GlyphFile({ size = 15 } = {}) {
      return h('svg', svgProps(size, false),
        h('path', { d: 'M6.5 3.5h7l4 4v13h-11Z' }),
        h('path', { d: 'M13.5 3.5v4h4' }),
      )
    }

    function GlyphRefresh({ size = 14, spinning = false } = {}) {
      return h('svg', svgProps(size, spinning),
        h('path', { d: 'M19 12a7 7 0 1 1-2.05-4.95' }),
        h('path', { d: 'M19 5v4h-4' }),
      )
    }

    function GlyphPlus({ size = 14 } = {}) {
      return h('svg', svgProps(size, false),
        h('path', { d: 'M12 5v14M5 12h14' }),
      )
    }

    function GlyphFolderPlus({ size = 14 } = {}) {
      return h('svg', svgProps(size, false),
        h('path', { d: 'M3.5 7.2a1.7 1.7 0 0 1 1.7-1.7h4l1.8 2h7.8a1.7 1.7 0 0 1 1.7 1.7v8a1.7 1.7 0 0 1-1.7 1.7H5.2a1.7 1.7 0 0 1-1.7-1.7Z' }),
        h('path', { d: 'M12 11.4v5.2M9.4 14h5.2' }),
      )
    }

    function GlyphPencil({ size = 14 } = {}) {
      return h('svg', svgProps(size, false),
        h('path', { d: 'M4.5 19.5l1-4L16 5l3 3L8.5 18.5Z' }),
        h('path', { d: 'M13.5 7.5l3 3' }),
      )
    }

    function GlyphTrash({ size = 14 } = {}) {
      return h('svg', svgProps(size, false),
        h('path', { d: 'M5.5 7.5h13M9.5 7.5V5h5v2.5M7.5 7.5l.8 11h7.4l.8-11' }),
        h('path', { d: 'M10.5 11v4.5M13.5 11v4.5' }),
      )
    }

    function GlyphUp({ size = 14 } = {}) {
      return h('svg', svgProps(size, false),
        h('path', { d: 'M12 19V5M6 11l6-6 6 6' }),
      )
    }

    function GlyphSave({ size = 14 } = {}) {
      return h('svg', svgProps(size, false),
        h('path', { d: 'M5 5h11l3 3v11H5Z' }),
        h('path', { d: 'M8 5v5h7V5M8 19v-6h8v6' }),
      )
    }

    function GlyphDownload({ size = 14 } = {}) {
      return h('svg', svgProps(size, false),
        h('path', { d: 'M12 4v11M7.5 10.5L12 15l4.5-4.5' }),
        h('path', { d: 'M5 19.5h14' }),
      )
    }

    function GlyphArchive({ size = 14, spinning = false } = {}) {
      return h('svg', svgProps(size, spinning),
        h('path', { d: 'M4 7.5l1.6-3h12.8l1.6 3v11.5H4Z' }),
        h('path', { d: 'M4 7.5h16' }),
        h('path', { d: 'M10 11.5h4v2h-4Z' }),
      )
    }

    function GlyphChevron({ size = 14, open = false } = {}) {
      return h('svg', {
        ...svgProps(size, false),
        className: 'wfm-dropdown-chevron' + (open ? ' wfm-dropdown-chevron-open' : ''),
      }, h('path', { d: 'M6 9l6 6 6-6' }))
    }

    function GlyphCheck({ size = 12 } = {}) {
      return h('svg', svgProps(size, false),
        h('path', { d: 'M5 12.5l4.5 4.5L19 7' }),
      )
    }

    function GlyphAlert({ size = 12 } = {}) {
      return h('svg', svgProps(size, false),
        h('path', { d: 'M12 7v6M12 16.5v.1' }),
      )
    }

    function GlyphClose({ size = 14 } = {}) {
      return h('svg', svgProps(size, false),
        h('path', { d: 'M6 6l12 12M18 6L6 18' }),
      )
    }

    function GlyphInfo({ size = 14 } = {}) {
      return h('svg', svgProps(size, false),
        h('circle', { cx: 12, cy: 12, r: 9 }),
        h('path', { d: 'M12 11v5M12 7.5v.1' }),
      )
    }

    function WorkspaceDropdown({ options, selectedKey, disabled, t, onSelect }) {
      const [open, setOpen] = useState(false)
      const [activeIndex, setActiveIndex] = useState(0)
      const rootRef = useRef(null)
      const triggerRef = useRef(null)
      const optionRefs = useRef([])
      const selectedIndex = Math.max(0, options.findIndex((option) => option.key === selectedKey))
      const selected = options.find((option) => option.key === selectedKey) || null

      useEffect(() => {
        if (!open) return undefined
        const closeOnOutside = (event) => {
          if (rootRef.current && !rootRef.current.contains(event.target)) setOpen(false)
        }
        document.addEventListener('mousedown', closeOnOutside)
        return () => document.removeEventListener('mousedown', closeOnOutside)
      }, [open])

      useEffect(() => {
        if (!open) return
        const target = optionRefs.current[activeIndex]
        if (target && typeof target.focus === 'function') target.focus()
      }, [open, activeIndex])

      const openMenu = () => {
        if (disabled || options.length === 0) return
        setActiveIndex(selectedIndex)
        setOpen(true)
      }

      const selectIndex = (index) => {
        const option = options[index]
        setOpen(false)
        if (triggerRef.current && typeof triggerRef.current.focus === 'function') triggerRef.current.focus()
        if (option) onSelect(option.key)
      }

      const onTriggerKeyDown = (event) => {
        if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
          event.preventDefault()
          if (open) {
            setActiveIndex((index) => {
              const next = event.key === 'ArrowDown' ? index + 1 : index - 1
              return (next + options.length) % options.length
            })
          } else {
            openMenu()
          }
        } else if (event.key === 'Escape' && open) {
          event.preventDefault()
          setOpen(false)
        }
      }

      const onMenuKeyDown = (event) => {
        if (event.key === 'Escape') {
          event.preventDefault()
          event.stopPropagation()
          setOpen(false)
          if (triggerRef.current) triggerRef.current.focus()
        } else if (event.key === 'Tab') {
          setOpen(false)
        } else if (event.key === 'ArrowDown') {
          event.preventDefault()
          setActiveIndex((index) => (index + 1) % options.length)
        } else if (event.key === 'ArrowUp') {
          event.preventDefault()
          setActiveIndex((index) => (index - 1 + options.length) % options.length)
        } else if (event.key === 'Home') {
          event.preventDefault()
          setActiveIndex(0)
        } else if (event.key === 'End') {
          event.preventDefault()
          setActiveIndex(options.length - 1)
        } else if (event.key === 'Enter' || event.key === ' ') {
          event.preventDefault()
          selectIndex(activeIndex)
        }
      }

      return h('div', { ref: rootRef, className: 'wfm-dropdown' },
        h('button', {
          ref: triggerRef,
          type: 'button',
          className: 'wfm-dropdown-trigger',
          disabled,
          'aria-haspopup': 'listbox',
          'aria-expanded': open ? 'true' : 'false',
          'aria-label': t('workspace'),
          onClick: () => { if (open) setOpen(false); else openMenu() },
          onKeyDown: onTriggerKeyDown,
        },
          h('span', { className: 'wfm-dropdown-value' }, selected ? selected.label : t('noWorkspace')),
          h(GlyphChevron, { size: 14, open }),
        ),
        open ? h('div', {
          className: 'wfm-dropdown-menu',
          role: 'listbox',
          'aria-label': t('workspace'),
          onKeyDown: onMenuKeyDown,
        }, options.map((option, index) => h('button', {
          key: option.key,
          ref: (element) => { optionRefs.current[index] = element },
          type: 'button',
          className: 'wfm-dropdown-option',
          role: 'option',
          'aria-selected': option.key === selectedKey ? 'true' : 'false',
          'data-active': index === activeIndex ? 'true' : 'false',
          tabIndex: index === activeIndex ? 0 : -1,
          onMouseEnter: () => setActiveIndex(index),
          onClick: () => selectIndex(index),
        },
          h('span', { className: 'wfm-dropdown-check' },
            option.key === selectedKey ? h(GlyphCheck, { size: 12 }) : null),
          h('span', { className: 'wfm-dropdown-option-label' }, option.label),
        ))) : null,
      )
    }

    function EntryDialog({ dialog, busy, errorText, t, Portal, onCancel, onSubmit }) {
      const isDelete = dialog.kind === 'delete'
      const isDiscard = dialog.kind === 'discard'
      const isCompress = dialog.kind === 'compress'
      const isAbout = dialog.kind === 'about'
      const isConfirm = isDelete || isDiscard
      const [name, setName] = useState(
        dialog.kind === 'rename' || dialog.kind === 'extract'
          ? (dialog.name || '')
          : dialog.kind === 'compress' ? (dialog.defaultName || 'archive.zip') : '',
      )
      const [recursive, setRecursive] = useState(false)
      const [selected, setSelected] = useState(() => new Set())
      const [localError, setLocalError] = useState(null)
      const inputRef = useRef(null)
      const cancelRef = useRef(null)
      const dialogRef = useRef(null)
      const previousFocusRef = useRef(null)
      const busyRef = useRef(busy)
      const cancelRefFn = useRef(onCancel)
      busyRef.current = busy
      cancelRefFn.current = onCancel

      const title = isDiscard
        ? t('discardTitle')
        : isDelete
          ? t('delete')
          : isAbout
            ? t('about')
          : isCompress
            ? t('compressTitle')
          : dialog.kind === 'extract'
            ? t('extractTitle')
            : dialog.kind === 'rename'
              ? t('rename')
              : dialog.kind === 'new-folder'
                ? t('newFolder')
                : t('newFile')
      const submitLabel = isDiscard
        ? t('discardConfirm')
        : isDelete
          ? t('confirmDelete')
          : isCompress
            ? t('compressConfirm')
          : dialog.kind === 'extract'
            ? t('extract')
            : dialog.kind === 'rename'
              ? t('save')
              : t('create')
      const promptText = isDiscard
        ? t('discardPrompt', { path: dialog.path || '' })
        : isDelete
          ? t(dialog.isDirectory ? 'deleteDirPrompt' : 'deleteFilePrompt', { name: dialog.name || '' })
          : dialog.kind === 'extract'
            ? t('extractPrompt', { name: dialog.archiveName || dialog.path || '' })
            : null
      const shownError = localError || errorText
      const dialogKind = dialog.kind
      const compressEntries = isCompress && Array.isArray(dialog.entries) ? dialog.entries : []
      const allSelected = compressEntries.length > 0 && selected.size === compressEntries.length
      let DialogIcon = GlyphPlus
      let badgeTone = ''
      if (dialogKind === 'new-folder') {
        DialogIcon = GlyphFolderPlus
      } else if (dialogKind === 'about') {
        DialogIcon = GlyphInfo
      } else if (dialogKind === 'compress') {
        DialogIcon = GlyphArchive
      } else if (dialogKind === 'rename') {
        DialogIcon = GlyphPencil
      } else if (dialogKind === 'extract') {
        DialogIcon = GlyphArchive
      } else if (dialogKind === 'delete') {
        DialogIcon = GlyphTrash
        badgeTone = ' wfm-dialog-badge-danger'
      } else if (dialogKind === 'discard') {
        DialogIcon = GlyphFile
        badgeTone = ' wfm-dialog-badge-warn'
      }
      const dialogHead = h('div', { className: 'wfm-dialog-head' },
        h('span', { className: 'wfm-dialog-badge' + badgeTone },
          h(DialogIcon, { size: 18 })),
        h('div', { className: 'wfm-dialog-heading' },
          h('h2', { id: 'wfm-dialog-title' }, title),
        ),
      )
      const promptTarget = isDiscard
        ? (dialog.path || '')
        : isDelete
          ? (dialog.name || '')
          : dialog.kind === 'extract' ? (dialog.archiveName || dialog.path || '') : ''
      let promptContent = promptText
      if (promptText !== null && promptTarget) {
        const targetIndex = promptText.indexOf(promptTarget)
        if (targetIndex !== -1) {
          promptContent = [
            promptText.slice(0, targetIndex),
            h('strong', { key: 'prompt-target', className: 'wfm-prompt-target' }, promptTarget),
            promptText.slice(targetIndex + promptTarget.length),
          ]
        }
      }
      const promptNode = promptText !== null
        ? h('p', { id: 'wfm-dialog-prompt', className: 'wfm-dialog-text' }, promptContent)
        : null
      const describedBy = [
        promptText !== null ? 'wfm-dialog-prompt' : null,
        shownError !== null && shownError !== undefined ? 'wfm-dialog-error' : null,
      ].filter(Boolean).join(' ') || undefined

      useLayoutEffect(() => {
        previousFocusRef.current = document.activeElement
        const initial = inputRef.current || cancelRef.current || dialogRef.current
        if (initial && typeof initial.focus === 'function') initial.focus()
        const root = dialogRef.current
        const onKeyDown = (event) => {
          if (event.defaultPrevented) return
          if (event.key === 'Escape' && !event.shiftKey) {
            event.preventDefault()
            if (!event.repeat && !busyRef.current) cancelRefFn.current()
            return
          }
          if (event.key !== 'Tab' || !root) return
          const focusable = Array.from(root.querySelectorAll(
            'button:not(:disabled), input:not(:disabled), textarea:not(:disabled), select:not(:disabled), a[href], [tabindex="0"]',
          )).filter((element) => element.closest('[hidden], [inert]') === null)
          if (focusable.length === 0) {
            event.preventDefault()
            root.focus()
            return
          }
          const first = focusable[0]
          const last = focusable[focusable.length - 1]
          const active = document.activeElement
          if (event.shiftKey) {
            if (active === first || active === root || !root.contains(active)) {
              event.preventDefault()
              last.focus()
            }
          } else if (active === last || active === root || !root.contains(active)) {
            event.preventDefault()
            first.focus()
          }
        }
        document.addEventListener('keydown', onKeyDown)
        return () => {
          document.removeEventListener('keydown', onKeyDown)
          const previous = previousFocusRef.current
          if (previous && previous.isConnected && typeof previous.focus === 'function') {
            try {
              previous.focus({ preventScroll: true })
            } catch {
              previous.focus()
            }
          }
        }
      }, [])

      const submitName = (event) => {
        event.preventDefault()
        if (busyRef.current) return
        const trimmed = name.trim()
        if (trimmed === '') {
          setLocalError(t('errNameEmpty'))
          return
        }
        if (trimmed === '.' || trimmed === '..' || trimmed.includes('/') || trimmed.includes('\\')) {
          setLocalError(t('errInvalidName'))
          return
        }
        if (isCompress) {
          if (selected.size === 0) {
            setLocalError(t('errSelectItems'))
            return
          }
          let archiveName = trimmed
          if (!archiveName.toLowerCase().endsWith('.zip')) archiveName += '.zip'
          setLocalError(null)
          onSubmit({ name: archiveName, selected: Array.from(selected), recursive: false })
          return
        }
        setLocalError(null)
        onSubmit({ name: trimmed, recursive: false })
      }

      let body
      if (isConfirm) {
        body = h('div', null,
          dialogHead,
          promptNode,
          isDelete && dialog.isDirectory
            ? h('div', {
              className: 'wfm-check',
              role: 'checkbox',
              'aria-checked': recursive ? 'true' : 'false',
              'aria-disabled': busy ? 'true' : undefined,
              tabIndex: busy ? -1 : 0,
              onClick: () => { if (!busy) setRecursive((value) => !value) },
              onKeyDown: (event) => {
                if (busy) return
                if (event.key === ' ' || event.key === 'Enter') {
                  event.preventDefault()
                  setRecursive((value) => !value)
                }
              },
            },
              h('span', {
                className: 'wfm-checkbox' + (recursive ? ' wfm-checkbox-on' : ''),
                'aria-hidden': 'true',
              }, recursive ? h(GlyphCheck, { size: 12 }) : null),
              h('span', null, t('deleteRecursive')),
            )
            : null,
          shownError ? h('p', { id: 'wfm-dialog-error', className: 'wfm-modal-error', role: 'alert' }, shownError) : null,
          h('div', { className: 'wfm-modal-actions' },
            h('button', {
              ref: cancelRef,
              type: 'button',
              className: 'wfm-btn',
              disabled: busy,
              onClick: onCancel,
            }, t('cancel')),
            h('button', {
              type: 'button',
              className: 'wfm-btn' + (isDelete ? ' wfm-btn-danger' : ' wfm-btn'),
              disabled: busy,
              onClick: () => {
                if (busyRef.current) return
                onSubmit({ name: '', recursive })
              },
            }, submitLabel),
          ),
        )
      } else if (isAbout) {
        body = h('div', null,
          dialogHead,
          h('div', { className: 'wfm-about' },
            h('div', { className: 'wfm-about-head' },
              h('span', { className: 'wfm-about-mark', 'aria-hidden': 'true' }),
              h('div', null,
                h('strong', { className: 'wfm-about-name' }, t('aboutName')),
                h('span', { className: 'wfm-about-version' }, t('aboutVersion', { version: PLUGIN_VERSION })),
              ),
            ),
            h('p', { className: 'wfm-about-desc' }, t('aboutDescription')),
          ),
          h('div', { className: 'wfm-modal-actions' },
            h('button', {
              ref: cancelRef,
              type: 'button',
              className: 'wfm-btn wfm-btn-primary',
              disabled: busy,
              onClick: onCancel,
            }, t('close')),
          ),
        )
      } else {
        body = h('form', { onSubmit: submitName },
          dialogHead,
          promptNode,
          isCompress ? h('div', null,
            h('p', { className: 'wfm-dialog-text' }, t('compressSelectHint')),
            h('div', { className: 'wfm-pick-all' },
              h('span', null, t('compressCount', { n: selected.size })),
              h('button', {
                type: 'button',
                className: 'wfm-pick-all-btn',
                disabled: busy,
                onClick: () => setSelected(allSelected ? new Set() : new Set(compressEntries.map((entry) => entry.name))),
              }, allSelected ? t('clearAll') : t('selectAll')),
            ),
            h('div', { className: 'wfm-pick-list' }, compressEntries.map((entry) => {
              const checked = selected.has(entry.name)
              const toggle = () => {
                if (busy) return
                setSelected((current) => {
                  const next = new Set(current)
                  if (next.has(entry.name)) next.delete(entry.name)
                  else next.add(entry.name)
                  return next
                })
                if (localError) setLocalError(null)
              }
              return h('div', {
                key: entry.name,
                className: 'wfm-pick-row',
                role: 'checkbox',
                'aria-checked': checked ? 'true' : 'false',
                tabIndex: 0,
                title: entry.name,
                onClick: toggle,
                onKeyDown: (event) => {
                  if (event.key === ' ' || event.key === 'Enter') {
                    event.preventDefault()
                    toggle()
                  }
                },
              },
                h('span', {
                  className: 'wfm-checkbox' + (checked ? ' wfm-checkbox-on' : ''),
                  'aria-hidden': 'true',
                }, checked ? h(GlyphCheck, { size: 12 }) : null),
                h('span', {
                  className: 'wfm-row-icon' + (entry.type === 'directory' ? ' wfm-row-icon-folder' : ''),
                }, entry.type === 'directory' ? h(GlyphFolder, { size: 14 }) : h(GlyphFile, { size: 14 })),
                h('span', { className: 'wfm-pick-name' }, entry.name),
                entry.type !== 'directory' && typeof entry.size === 'number'
                  ? h('span', { className: 'wfm-row-size' }, formatSize(entry.size))
                  : null,
              )
            })),
          ) : null,
          h('label', null,
            h('span', { className: 'wfm-field-label' },
              dialogKind === 'extract' ? t('extractTo') : isCompress ? t('compressName') : t('name')),
            h('input', {
              ref: inputRef,
              className: 'wfm-input',
              type: 'text',
              value: name,
              maxLength: 255,
              disabled: busy,
              placeholder: t('namePlaceholder'),
              'aria-label': dialogKind === 'extract' ? t('extractTo') : isCompress ? t('compressName') : t('name'),
              'aria-invalid': localError ? 'true' : undefined,
              'aria-describedby': localError ? 'wfm-dialog-error' : undefined,
              onChange: (event) => {
                setName(event.target.value)
                if (localError) setLocalError(null)
              },
            }),
          ),
          shownError ? h('p', { id: 'wfm-dialog-error', className: 'wfm-modal-error', role: 'alert' }, shownError) : null,
          h('div', { className: 'wfm-modal-actions' },
            h('button', {
              ref: cancelRef,
              type: 'button',
              className: 'wfm-btn',
              disabled: busy,
              onClick: onCancel,
            }, t('cancel')),
            h('button', {
              type: 'submit',
              className: 'wfm-btn wfm-btn-primary',
              disabled: busy,
            }, submitLabel),
          ),
        )
      }

      const dialogNode = h('div', {
        ref: dialogRef,
        tabIndex: -1,
        className: 'wfm-modal',
        'data-wfm-dialog': 'true',
        role: 'dialog',
        'aria-modal': 'true',
        'aria-label': title,
        'aria-describedby': describedBy,
      }, body)

      const overlay = h('div', {
        className: 'wfm-modal-backdrop',
        onMouseDown: (event) => {
          if (event.target === event.currentTarget && !busyRef.current) onCancel()
        },
      }, dialogNode)

      return Portal ? h(Portal, null, overlay) : overlay
    }

    function WorkspaceFileManagerPage(props) {
      const { call, t, useWorkspaces, useSessions, onClose } = props
      const workspaceState = useWorkspaces((state) => state)
      const sessionsState = typeof useSessions === 'function' ? useSessions((state) => state) : null
      const isMobile = typeof props.useMediaQuery === 'function' ? props.useMediaQuery('(max-width: 820px)') : false
      const Portal = typeof props.useDocumentPortal === 'function' ? props.useDocumentPortal() : null

      const workspaces = workspaceState && Array.isArray(workspaceState.items) ? workspaceState.items : []
      const snapshotsReady = !workspaceState || workspaceState.phase === 'ready'

      const options = useMemo(() => {
        const list = []
        for (const workspace of workspaces) {
          if (!workspace || typeof workspace.workspaceId !== 'string') continue
          const path = typeof workspace.path === 'string' ? workspace.path : ''
          list.push({
            key: 'workspace:' + workspace.workspaceId,
            workspaceId: workspace.workspaceId,
            label: baseName(path) || workspace.title || workspace.workspaceId,
            path,
            sessionIds: Array.isArray(workspace.sessionIds) ? workspace.sessionIds : [],
          })
        }
        return list
      }, [workspaces])

      const optionsSignature = options.map((option) => option.key + '|' + option.path).join('\n')
      const [selectedKey, setSelectedKey] = useState(initialKey)
      const currentSessionId = useMemo(() => {
        if (!sessionsState || !sessionsState.byId) return ''
        const entry = Object.values(sessionsState.byId).find((session) => {
          return session && session.retainedBy && (session.retainedBy.mainView ?? 0) > 0
        })
        return entry && typeof entry.id === 'string' ? entry.id : ''
      }, [sessionsState])
      const selectedOption = options.find((option) => option.key === selectedKey) || null
      const selectedSessionId = selectedOption && currentSessionId
        && selectedOption.sessionIds.includes(currentSessionId) ? currentSessionId : ''

      const [root, setRoot] = useState('')
      const [dir, setDir] = useState('')
      const [entries, setEntries] = useState([])
      const [loadedDir, setLoadedDir] = useState(null)
      const [loading, setLoading] = useState(false)
      const [listFailed, setListFailed] = useState(false)
      const [error, setError] = useState(null)
      const [notice, setNotice] = useState(null)
      const [activeFile, setActiveFile] = useState(null)
      const [editorText, setEditorText] = useState('')
      const [fileError, setFileError] = useState(null)
      const [fileLoading, setFileLoading] = useState(false)
      const [saving, setSaving] = useState(false)
      const [dialog, setDialog] = useState(null)
      const [dialogError, setDialogError] = useState(null)
      const [busyAction, setBusyAction] = useState(false)
      const [downloading, setDownloading] = useState(null)
      const [archiving, setArchiving] = useState(null)
      const [previewCollapsed, setPreviewCollapsed] = useState(isMobile)

      const listSeq = useRef(0)
      const fileSeq = useRef(0)
      const selectionEpoch = useRef(0)
      const abortRef = useRef(null)
      const rootRef = useRef('')
      const dirRef = useRef(dir)
      const loadedDirRef = useRef(loadedDir)
      const activeFileRef = useRef(null)
      const selectedKeyRef = useRef(selectedKey)
      const draftRef = useRef(null)
      const draftTimerRef = useRef(null)
      const textareaRef = useRef(null)
      const highlightRef = useRef(null)
      const tRef = useRef(t)
      const previewHadContentRef = useRef(false)
      const previewInitializedRef = useRef(false)
      tRef.current = t
      activeFileRef.current = activeFile
      selectedKeyRef.current = selectedKey
      dirRef.current = dir
      loadedDirRef.current = loadedDir

      const dirty = activeFile !== null && !activeFile.archive && !activeFile.image && editorText !== activeFile.content

      const previewHasContent = activeFile !== null || fileError !== null || fileLoading
      useEffect(() => {
        if (!isMobile) {
          previewHadContentRef.current = previewHasContent
          previewInitializedRef.current = true
          setPreviewCollapsed(false)
          return
        }
        if (previewHasContent) {
          setPreviewCollapsed(false)
        } else if (previewHadContentRef.current || !previewInitializedRef.current) {
          setPreviewCollapsed(true)
        }
        previewHadContentRef.current = previewHasContent
        previewInitializedRef.current = true
      }, [isMobile, previewHasContent])

      const cancelDraftTimer = () => {
        if (draftTimerRef.current !== null) {
          window.clearTimeout(draftTimerRef.current)
          draftTimerRef.current = null
        }
      }

      useLayoutEffect(() => {
        selectionEpoch.current += 1
        if (abortRef.current) abortRef.current.abort()
        abortRef.current = typeof AbortController === 'function' ? new AbortController() : null
      }, [selectedKey])

      useEffect(() => {
        if (!snapshotsReady) return
        if (options.length === 0) {
          if (selectedKey !== '') setSelectedKey('')
          return
        }
        if (!options.some((option) => option.key === selectedKey)) {
          setSelectedKey(options[0].key)
          rememberKey(options[0].key)
        }
      }, [optionsSignature, selectedKey, snapshotsReady])

      useEffect(() => {
        const lingering = draftRef.current
        if (lingering) {
          persistDraftNow(lingering)
          draftRef.current = null
        }
        cancelDraftTimer()
        listSeq.current += 1
        fileSeq.current += 1
        rootRef.current = ''
        setRoot('')
        setDir('')
        setEntries([])
        setLoadedDir(null)
        setLoading(false)
        setListFailed(false)
        setActiveFile(null)
        setEditorText('')
        setFileError(null)
        setFileLoading(false)
        setSaving(false)
        setBusyAction(false)
        setDownloading(null)
        setArchiving(null)
        setDialog(null)
        setDialogError(null)
        setError(null)
        setNotice(null)
      }, [selectedKey])

      useEffect(() => () => {
        selectionEpoch.current += 1
        if (abortRef.current) abortRef.current.abort()
        if (draftTimerRef.current !== null) window.clearTimeout(draftTimerRef.current)
        persistDraftNow(draftRef.current)
      }, [])

      useEffect(() => {
        draftRef.current = activeFile && !activeFile.archive && !activeFile.image
          ? {
            key: draftKey(selectedKey, root, activeFile.path),
            dirty: editorText !== activeFile.content,
            content: editorText,
          }
          : null
      }, [selectedKey, root, activeFile, editorText])

      useEffect(() => {
        if (!activeFile || activeFile.archive || activeFile.image) return undefined
        const key = draftKey(selectedKey, root, activeFile.path)
        if (editorText === activeFile.content) {
          clearDraft(key)
          return undefined
        }
        if (draftTimerRef.current !== null) window.clearTimeout(draftTimerRef.current)
        draftTimerRef.current = window.setTimeout(() => {
          draftTimerRef.current = null
          try {
            window.sessionStorage.setItem(key, editorText)
          } catch {
            // Storage may be unavailable; drafts are best-effort.
          }
        }, 300)
        return () => {
          if (draftTimerRef.current !== null) {
            window.clearTimeout(draftTimerRef.current)
            draftTimerRef.current = null
          }
        }
      }, [selectedKey, root, activeFile, editorText])

      useEffect(() => {
        if (!dirty) return undefined
        const handler = (event) => {
          event.preventDefault()
          event.returnValue = ''
        }
        window.addEventListener('beforeunload', handler)
        return () => window.removeEventListener('beforeunload', handler)
      }, [dirty])

      const refPayload = useMemo(() => {
        const option = options.find((item) => item.key === selectedKey)
        if (!option) return null
        return option.workspaceId
          ? { workspaceId: option.workspaceId }
          : { sessionId: option.sessionId }
      }, [optionsSignature, selectedKey])

      const currentSignal = () => (abortRef.current ? abortRef.current.signal : undefined)

      const fileDownloadHref = (rel, inline) => {
        if (!refPayload || !refPayload.workspaceId) return ''
        return DOWNLOAD_ROUTE
          + '?workspaceId=' + encodeURIComponent(refPayload.workspaceId)
          + '&path=' + encodeURIComponent(rel)
          + (inline ? '&inline=1' : '')
      }

      const loadDir = useCallback(async (targetDir) => {
        if (!refPayload) return
        const epoch = selectionEpoch.current
        const seq = ++listSeq.current
        setLoading(true)
        setListFailed(false)
        setLoadedDir(null)
        setError(null)
        try {
          const result = await call({ action: 'list', ...refPayload, dir: targetDir }, currentSignal())
          if (epoch !== selectionEpoch.current || seq !== listSeq.current) return
          const nextRoot = typeof result.root === 'string' ? result.root : ''
          const previousRoot = rootRef.current
          if (previousRoot !== '' && nextRoot !== '' && previousRoot !== nextRoot) {
            const opened = activeFileRef.current
            if (opened) {
              persistDraftNow(draftRef.current)
              setActiveFile(null)
              setEditorText('')
              setFileError(null)
              setNotice(tRef.current('rootChanged'))
            }
          }
          if (nextRoot !== '') rootRef.current = nextRoot
          setRoot(nextRoot)
          setEntries(Array.isArray(result.entries) ? result.entries : [])
          setLoadedDir(typeof result.dir === 'string' ? result.dir : targetDir)
        } catch (err) {
          if (epoch !== selectionEpoch.current || seq !== listSeq.current || isAbortError(err)) return
          setEntries([])
          setLoadedDir(null)
          setListFailed(true)
          if (targetDir !== '' && (
            err.code === 'not-found'
            || err.code === 'not-directory'
            || err.code === 'FS_NOT_FOUND'
            || err.code === 'FS_NOT_DIRECTORY'
          )) {
            setDir('')
            setNotice(tRef.current('dirMissing'))
            return
          }
          setError(toFailure(err))
        } finally {
          if (epoch === selectionEpoch.current && seq === listSeq.current) setLoading(false)
        }
      }, [call, refPayload])

      useEffect(() => {
        if (!refPayload) {
          setEntries([])
          setRoot('')
          setLoadedDir(null)
          setLoading(false)
          return
        }
        void loadDir(dir)
      }, [refPayload, dir, loadDir])

      useEffect(() => {
        if (!notice) return undefined
        const timer = window.setTimeout(() => setNotice(null), 2600)
        return () => window.clearTimeout(timer)
      }, [notice])

      const openFile = useCallback(async (rel) => {
        if (!refPayload) return
        const epoch = selectionEpoch.current
        const seq = ++fileSeq.current
        const archive = isArchiveName(rel)
        const image = !archive && isImageName(rel)
        setFileLoading(true)
        setFileError(null)
        try {
          const result = await call(
            { action: archive ? 'archive-list' : image ? 'stat' : 'read', ...refPayload, path: rel },
            currentSignal(),
          )
          if (epoch !== selectionEpoch.current || seq !== fileSeq.current) return
          const path = typeof result.path === 'string' ? result.path : rel
          if (archive) {
            setActiveFile({
              path,
              archive: true,
              content: '',
              size: typeof result.size === 'number' ? result.size : undefined,
              format: typeof result.format === 'string' ? result.format : '',
              entries: Array.isArray(result.entries) ? result.entries : [],
              totalSize: typeof result.totalSize === 'number' ? result.totalSize : 0,
            })
            setEditorText('')
            return
          }
          if (image) {
            setActiveFile({
              path,
              image: true,
              content: '',
              size: typeof result.size === 'number' ? result.size : undefined,
              version: typeof result.version === 'string' ? result.version : undefined,
            })
            setEditorText('')
            return
          }
          let content = result.content
          const stored = readDraft(draftKey(selectedKeyRef.current, rootRef.current, path))
          let restored = false
          if (typeof stored === 'string' && stored !== content) {
            content = stored
            restored = true
          }
          setActiveFile({
            path,
            content: result.content,
            size: result.size,
            version: typeof result.version === 'string' ? result.version : undefined,
          })
          setEditorText(content)
          if (restored) setNotice(tRef.current('draftRestored'))
        } catch (err) {
          if (epoch !== selectionEpoch.current || seq !== fileSeq.current || isAbortError(err)) return
          setActiveFile(null)
          setEditorText('')
          setFileError({ path: rel, error: toFailure(err) })
        } finally {
          if (epoch === selectionEpoch.current && seq === fileSeq.current) setFileLoading(false)
        }
      }, [call, refPayload])

      const saveFile = async () => {
        if (!activeFile || activeFile.archive || activeFile.image || !refPayload || saving) return false
        const content = editorText
        if (content === activeFile.content) return true
        const epoch = selectionEpoch.current
        const path = activeFile.path
        const version = activeFile.version
        const originKey = selectedKeyRef.current
        const originRoot = rootRef.current
        setSaving(true)
        setError(null)
        try {
          const result = await call({
            action: 'write',
            ...refPayload,
            path,
            content,
            ...(typeof version === 'string' ? { version } : {}),
          }, currentSignal())
          if (epoch !== selectionEpoch.current) return false
          setActiveFile((current) => {
            if (!current || current.path !== path) return current
            return {
              ...current,
              content,
              size: typeof result.bytes === 'number' ? result.bytes : current.size,
              version: typeof result.version === 'string' ? result.version : current.version,
            }
          })
          if (activeFileRef.current && activeFileRef.current.path === path) {
            cancelDraftTimer()
            clearDraft(draftKey(originKey, originRoot, path))
            setNotice(tRef.current('saved'))
          }
          const parent = parentOf(path)
          if (dirRef.current === parent && loadedDirRef.current === parent) {
            setEntries((list) => list.map((entry) => (
              entry.name === baseNameRel(path) && entry.type === 'file'
                ? { ...entry, size: typeof result.bytes === 'number' ? result.bytes : entry.size }
                : entry
            )))
          }
          return true
        } catch (err) {
          if (epoch !== selectionEpoch.current || isAbortError(err)) return false
          setError(toFailure(err))
          return false
        } finally {
          if (epoch === selectionEpoch.current) setSaving(false)
        }
      }

      const downloadFile = async (rel) => {
        if (!refPayload || !refPayload.workspaceId || downloading !== null) return
        const epoch = selectionEpoch.current
        setDownloading(rel)
        setError(null)
        try {
          await call({ action: 'stat', ...refPayload, path: rel }, currentSignal())
          if (epoch !== selectionEpoch.current) return
          const filename = baseNameRel(rel) || 'download'
          const anchor = document.createElement('a')
          anchor.href = fileDownloadHref(rel, false)
          anchor.download = filename
          anchor.style.display = 'none'
          document.body.appendChild(anchor)
          anchor.click()
          anchor.remove()
          setNotice(tRef.current('downloaded'))
        } catch (err) {
          if (epoch !== selectionEpoch.current || isAbortError(err)) return
          setError(toFailure(err))
        } finally {
          if (epoch === selectionEpoch.current) setDownloading(null)
        }
      }

      const createArchive = async (sourceRel) => {
        if (!refPayload || archiving !== null) return
        const epoch = selectionEpoch.current
        setArchiving(sourceRel === '' ? '__root__' : sourceRel)
        setError(null)
        try {
          const result = await call(
            { action: 'archive-create', ...refPayload, path: sourceRel },
            currentSignal(),
          )
          if (epoch !== selectionEpoch.current) return
          const created = typeof result.path === 'string' ? result.path : ''
          setNotice(tRef.current('archiveCreated', { path: created }))
          await loadDir(dirRef.current)
        } catch (err) {
          if (epoch !== selectionEpoch.current || isAbortError(err)) return
          setError(toFailure(err))
        } finally {
          if (epoch === selectionEpoch.current) setArchiving(null)
        }
      }

      const openExtract = (archivePath) => {
        setDialogError(null)
        const folder = stripArchiveExtension(baseNameRel(archivePath))
        let suggestion = folder
        if (dir === parentOf(archivePath) && loadedDir === dir) {
          const names = new Set(entries.map((entry) => entry.name))
          if (names.has(suggestion)) {
            suggestion = folder + '-extracted'
            let suffix = 2
            while (names.has(suggestion)) {
              suggestion = folder + '-extracted-' + suffix
              suffix += 1
            }
          }
        }
        setDialog({
          kind: 'extract',
          path: archivePath,
          archiveName: baseNameRel(archivePath),
          name: suggestion,
        })
      }

      const applySelect = (key) => {
        setSelectedKey(key)
        rememberKey(key)
      }

      const chooseWorkspace = (key) => {
        if (typeof key !== 'string' || key === selectedKey) return
        if (dirty && activeFile) {
          setDialogError(null)
          setDialog({ kind: 'discard', path: activeFile.path, next: { type: 'select', key } })
          return
        }
        applySelect(key)
      }

      const requestOpenFile = (rel) => {
        if (dirty && activeFile) {
          setDialogError(null)
          setDialog({ kind: 'discard', path: activeFile.path, next: { type: 'open-file', path: rel } })
          return
        }
        void openFile(rel)
      }

      const openNewFile = () => {
        if (dirty && activeFile) {
          setDialogError(null)
          setDialog({ kind: 'discard', path: activeFile.path, next: { type: 'new-file' } })
          return
        }
        setDialogError(null)
        setDialog({ kind: 'new-file' })
      }

      const openNewFolder = () => {
        setDialogError(null)
        setDialog({ kind: 'new-folder' })
      }

      const openAbout = () => {
        setDialogError(null)
        setDialog({ kind: 'about' })
      }

      const openCompressDialog = () => {
        const selectable = entries.filter((entry) => entry.type === 'file' || entry.type === 'directory')
        if (selectable.length === 0) return
        setDialogError(null)
        const folderName = dir === '' ? (baseName(root) || 'workspace') : baseNameRel(dir)
        setDialog({
          kind: 'compress',
          entries: selectable.map((entry) => ({
            name: entry.name,
            type: entry.type,
            ...(typeof entry.size === 'number' ? { size: entry.size } : {}),
          })),
          defaultName: folderName + '.zip',
        })
      }

      const openRename = (entry, rel) => {
        setDialogError(null)
        setDialog({ kind: 'rename', path: rel, name: entry.name })
      }

      const openDelete = (entry, rel) => {
        setDialogError(null)
        setDialog({
          kind: 'delete',
          path: rel,
          name: entry.name,
          isDirectory: entry.type === 'directory',
        })
      }

      const submitDialog = async (payload) => {
        if (!dialog || busyAction) return
        const kind = dialog.kind
        if (kind === 'discard') {
          const next = dialog.next
          const originKey = selectedKeyRef.current
          const originRoot = rootRef.current
          setDialog(null)
          setDialogError(null)
          cancelDraftTimer()
          draftRef.current = null
          if (activeFile) clearDraft(draftKey(originKey, originRoot, activeFile.path))
          setActiveFile(null)
          setEditorText('')
          setFileError(null)
          if (next.type === 'open-file') void openFile(next.path)
          else if (next.type === 'new-file') {
            setDialogError(null)
            setDialog({ kind: 'new-file' })
          } else if (next.type === 'select') applySelect(next.key)
          return
        }
        if (!refPayload) return
        const name = typeof payload.name === 'string' ? payload.name : ''
        const epoch = selectionEpoch.current
        const originKey = selectedKeyRef.current
        const originRoot = rootRef.current
        setDialogError(null)
        setBusyAction(true)
        try {
          if (kind === 'new-file') {
            const rel = joinRel(dir, name)
            const result = await call({ action: 'create', ...refPayload, path: rel, content: '' }, currentSignal())
            if (epoch !== selectionEpoch.current) return
            setDialog(null)
            setNotice(tRef.current('created'))
            await loadDir(dir)
            if (epoch !== selectionEpoch.current) return
            const createdPath = typeof result.path === 'string' ? result.path : rel
            void openFile(createdPath)
          } else if (kind === 'new-folder') {
            const rel = joinRel(dir, name)
            await call({ action: 'mkdir', ...refPayload, path: rel }, currentSignal())
            if (epoch !== selectionEpoch.current) return
            setDialog(null)
            setNotice(tRef.current('created'))
            await loadDir(dir)
          } else if (kind === 'extract') {
            const archivePath = dialog.path
            const dest = joinRel(parentOf(archivePath), name)
            const result = await call(
              { action: 'archive-extract', ...refPayload, path: archivePath, dest },
              currentSignal(),
            )
            if (epoch !== selectionEpoch.current) return
            setDialog(null)
            const destPath = typeof result.dest === 'string' ? result.dest : dest
            const skippedCount = typeof result.skipped === 'number' ? result.skipped : 0
            setNotice(skippedCount > 0
              ? tRef.current('extractedSkipped', { dest: destPath, n: skippedCount })
              : tRef.current('extracted', { dest: destPath }))
            await loadDir(dirRef.current)
          } else if (kind === 'rename') {
            const from = dialog.path
            const result = await call({ action: 'rename', ...refPayload, path: from, name }, currentSignal())
            if (epoch !== selectionEpoch.current) return
            const to = typeof result.to === 'string' ? result.to : joinRel(parentOf(from), name)
            setDialog(null)
            setNotice(tRef.current('renamed'))
            clearDraftTree(originKey, originRoot, from)
            if (activeFile) {
              if (activeFile.path === from) {
                setActiveFile({ ...activeFile, path: to })
              } else if (activeFile.path.startsWith(from + '/')) {
                setActiveFile({ ...activeFile, path: to + activeFile.path.slice(from.length) })
              }
            }
            if (fileError && fileError.path === from) {
              setFileError({ ...fileError, path: to })
            }
            if (dir === from || dir.startsWith(from + '/')) {
              setDir(to + dir.slice(from.length))
            } else {
              await loadDir(dir)
            }
          } else if (kind === 'compress') {
            const selectedNames = Array.isArray(payload.selected) ? payload.selected : []
            const output = joinRel(dir, name)
            const result = await call({
              action: 'archive-create',
              ...refPayload,
              base: dir,
              paths: selectedNames,
              output,
            }, currentSignal())
            if (epoch !== selectionEpoch.current) return
            setDialog(null)
            setNotice(tRef.current('archiveCreated', { path: typeof result.path === 'string' ? result.path : output }))
            await loadDir(dir)
          } else if (kind === 'delete') {
            const target = dialog.path
            await call({
              action: 'delete',
              ...refPayload,
              path: target,
              recursive: payload.recursive === true,
            }, currentSignal())
            if (epoch !== selectionEpoch.current) return
            setDialog(null)
            setNotice(tRef.current('deleted'))
            clearDraftTree(originKey, originRoot, target)
            if (activeFile && (activeFile.path === target || activeFile.path.startsWith(target + '/'))) {
              setActiveFile(null)
              setEditorText('')
              setFileError(null)
            } else if (fileError && (fileError.path === target || fileError.path.startsWith(target + '/'))) {
              setFileError(null)
            }
            await loadDir(dir)
          }
        } catch (err) {
          if (epoch !== selectionEpoch.current || isAbortError(err)) return
          setDialogError(toFailure(err))
        } finally {
          if (epoch === selectionEpoch.current) setBusyAction(false)
        }
      }

      const dirParts = dir === '' ? [] : dir.split('/')
      const crumbs = [
        h('button', {
          key: 'crumb-root',
          type: 'button',
          className: 'wfm-crumb',
          title: root || t('root'),
          onClick: () => setDir(''),
        }, baseName(root) || t('root')),
      ]
      for (let index = 0; index < dirParts.length; index += 1) {
        const part = dirParts[index]
        const prefix = dirParts.slice(0, index + 1).join('/')
        crumbs.push(h('span', {
          key: 'crumb-sep-' + index,
          className: 'wfm-crumb-sep',
          'aria-hidden': 'true',
        }, '/'))
        crumbs.push(h('button', {
          key: 'crumb-' + index,
          type: 'button',
          className: 'wfm-crumb',
          title: prefix,
          onClick: () => setDir(prefix),
        }, part))
      }

      const listReady = loadedDir === dir && !loading && !listFailed
      const rows = entries.map((entry) => {
        const rel = joinRel(dir, entry.name)
        const isDirectory = entry.type === 'directory'
        const isOther = entry.type === 'other'
        const isArchiveFile = !isDirectory && !isOther && isArchiveName(entry.name)
        const isActive = !isDirectory && activeFile !== null && activeFile.path === rel
        return h('div', {
          key: entry.name,
          className: 'wfm-row' + (isActive ? ' wfm-row-active' : ''),
        },
          h('button', {
            type: 'button',
            className: 'wfm-row-main',
            'aria-disabled': isOther ? 'true' : undefined,
            'aria-label': isOther
              ? t('unsupportedEntry') + ' ' + entry.name
              : (isDirectory ? t('folderLabel') : t('fileLabel')) + ' ' + entry.name,
            title: isOther ? t('unsupportedEntry') : rel,
            onClick: () => {
              if (isOther) return
              if (isDirectory) setDir(rel)
              else requestOpenFile(rel)
            },
          },
            h('span', {
              className: 'wfm-row-icon'
                + (isDirectory ? ' wfm-row-icon-folder' : isArchiveFile ? ' wfm-row-icon-archive' : ''),
            }, isDirectory
              ? h(GlyphFolder, { size: 15 })
              : isArchiveFile ? h(GlyphArchive, { size: 15 }) : h(GlyphFile, { size: 15 })),
            h('span', { className: 'wfm-row-name' }, entry.name),
            isOther
              ? h('span', { className: 'wfm-row-size' }, t('unsupportedShort'))
              : (!isDirectory && typeof entry.size === 'number'
                ? h('span', { className: 'wfm-row-size' }, formatSize(entry.size))
                : null),
          ),
          h('div', { className: 'wfm-row-actions' }, isOther ? null : [
            isArchiveFile ? null : h('button', {
              type: 'button',
              className: 'wfm-icon-btn',
              'aria-label': t('compress') + ' ' + entry.name,
              title: t('compress'),
              disabled: archiving !== null,
              onClick: () => { void createArchive(rel) },
            }, h(GlyphArchive, { spinning: archiving === rel })),
            !isDirectory ? h('button', {
              type: 'button',
              className: 'wfm-icon-btn',
              'aria-label': t('download') + ' ' + entry.name,
              title: t('download'),
              disabled: downloading !== null,
              onClick: () => { void downloadFile(rel) },
            }, h(GlyphDownload, null)) : null,
            h('button', {
              type: 'button',
              className: 'wfm-icon-btn',
              'aria-label': t('rename') + ' ' + entry.name,
              title: t('rename'),
              onClick: () => openRename(entry, rel),
            }, h(GlyphPencil, null)),
            h('button', {
              type: 'button',
              className: 'wfm-icon-btn',
              'aria-label': t('delete') + ' ' + entry.name,
              title: t('delete'),
              onClick: () => openDelete(entry, rel),
            }, h(GlyphTrash, null)),
          ]),
        )
      })

      const shownPath = activeFile ? activeFile.path : fileError ? fileError.path : ''
      const highlighted = useMemo(
        () => highlightCode(editorText, activeFile && !activeFile.archive && !activeFile.image ? activeFile.path : ''),
        [editorText, activeFile],
      )
      let editorBody
      if (fileLoading) {
        editorBody = h('div', { className: 'wfm-empty', role: 'status' },
          h('span', { className: 'wfm-empty-icon' }, h(GlyphRefresh, { size: 20, spinning: true })),
          h('span', null, t('fileLoading')),
        )
      } else if (fileError) {
        editorBody = h('div', { className: 'wfm-empty', role: 'alert' },
          h('span', { className: 'wfm-empty-icon' }, h(GlyphFile, { size: 26 })),
          h('strong', null, fileError.path),
          h('span', null, localizeError(t, fileError.error)),
        )
      } else if (!activeFile) {
        editorBody = h('div', { className: 'wfm-empty' },
          h('span', { className: 'wfm-empty-icon' }, h(GlyphFile, { size: 26 })),
          h('span', null, t('selectFile')),
        )
      } else if (activeFile.archive) {
        const archiveEntries = Array.isArray(activeFile.entries) ? activeFile.entries : []
        editorBody = h('div', {
          className: 'wfm-archive',
          role: 'region',
          'aria-label': t('archiveViewerLabel'),
        },
          h('div', { className: 'wfm-archive-meta' },
            h('span', null, activeFile.format ? activeFile.format.toUpperCase() : t('archive')),
            h('span', null, t('archiveEntries', { n: archiveEntries.length })),
            activeFile.totalSize > 0
              ? h('span', null, t('archiveTotal', { size: formatSize(activeFile.totalSize) }))
              : null,
          ),
          archiveEntries.length === 0
            ? h('div', { className: 'wfm-empty' },
              h('span', { className: 'wfm-empty-icon' }, h(GlyphArchive, { size: 24 })),
              h('span', null, t('archiveEmpty')),
            )
            : h('div', { className: 'wfm-archive-list' }, archiveEntries.map((entry, index) => {
              const isDirectory = entry.type === 'directory'
              return h('div', {
                key: index + ':' + entry.name,
                className: 'wfm-archive-row',
                title: entry.name,
              },
                h('span', { className: 'wfm-row-icon' + (isDirectory ? ' wfm-row-icon-folder' : '') },
                  isDirectory ? h(GlyphFolder, { size: 14 }) : h(GlyphFile, { size: 14 })),
                h('span', { className: 'wfm-archive-name' }, entry.name || '/'),
                !isDirectory && typeof entry.size === 'number'
                  ? h('span', { className: 'wfm-row-size' }, formatSize(entry.size))
                  : null,
                entry.unsafe
                  ? h('span', { className: 'wfm-archive-tag wfm-archive-tag-warn' }, t('archiveUnsafe'))
                  : null,
                entry.encrypted
                  ? h('span', { className: 'wfm-archive-tag' }, t('archiveEncrypted'))
                  : null,
                entry.type === 'symlink' || entry.type === 'other'
                  ? h('span', { className: 'wfm-archive-tag' }, t('archiveUnsupportedEntry'))
                  : null,
              )
            })),
        )
      } else if (activeFile.image) {
        const href = fileDownloadHref(activeFile.path, true)
        editorBody = h('div', { className: 'wfm-image' },
          href
            ? h('img', {
              key: activeFile.path,
              src: href,
              alt: baseNameRel(activeFile.path),
              decoding: 'async',
              draggable: false,
              onError: () => setError({ code: 'image-load-failed', message: '' }),
            })
            : h('div', { className: 'wfm-empty' },
              h('span', { className: 'wfm-empty-icon' }, h(GlyphFile, { size: 26 })),
              h('span', null, t('errImage')),
            ),
        )
      } else {
        editorBody = h('div', { className: 'wfm-code' },
          h('pre', {
            className: 'wfm-code-hl',
            'aria-hidden': 'true',
            ref: highlightRef,
          }, highlighted, '\n'),
          h('textarea', {
            ref: textareaRef,
            className: 'wfm-code-input',
            value: editorText,
            spellCheck: false,
            wrap: 'off',
            readOnly: saving,
            'aria-label': t('editorLabel'),
            onChange: (event) => setEditorText(event.target.value),
            onScroll: (event) => {
              const pre = highlightRef.current
              if (pre) {
                pre.scrollTop = event.currentTarget.scrollTop
                pre.scrollLeft = event.currentTarget.scrollLeft
              }
            },
            onKeyDown: (event) => {
              if ((event.metaKey || event.ctrlKey) && (event.key === 's' || event.key === 'S')) {
                event.preventDefault()
                void saveFile()
              } else if (event.key === 'Tab' && !event.shiftKey && !event.metaKey && !event.ctrlKey && !event.altKey) {
                event.preventDefault()
                const target = event.currentTarget
                const start = target.selectionStart
                const end = target.selectionEnd
                const next = editorText.slice(0, start) + '  ' + editorText.slice(end)
                setEditorText(next)
                window.requestAnimationFrame(() => {
                  if (textareaRef.current) {
                    textareaRef.current.selectionStart = start + 2
                    textareaRef.current.selectionEnd = start + 2
                  }
                })
              }
            },
          }),
        )
      }

      const editorHead = h('div', { className: 'wfm-editor-head' },
        h('span', {
          className: 'wfm-row-icon' + (activeFile && activeFile.archive ? ' wfm-row-icon-archive' : ''),
        }, activeFile && activeFile.archive ? h(GlyphArchive, { size: 15 }) : h(GlyphFile, { size: 15 })),
        h('span', { className: 'wfm-editor-path', title: shownPath }, shownPath || t('noFile')),
        dirty ? h('span', { className: 'wfm-editor-meta wfm-editor-dirty', role: 'status' }, t('unsaved')) : null,
        activeFile && typeof activeFile.size === 'number'
          ? h('span', { className: 'wfm-editor-meta' }, formatSize(activeFile.size))
          : null,
        activeFile && activeFile.archive ? h('button', {
          type: 'button',
          className: 'wfm-btn',
          disabled: busyAction,
          onClick: () => openExtract(activeFile.path),
        }, h(GlyphArchive, { size: 14 }), t('extract')) : null,
        activeFile ? h('button', {
          type: 'button',
          className: 'wfm-btn',
          disabled: downloading !== null,
          title: t('downloadHint'),
          onClick: () => { void downloadFile(activeFile.path) },
        }, h(GlyphDownload, { size: 14 }), t('download')) : null,
        activeFile && activeFile.image && selectedSessionId && typeof props.openNativePreview === 'function'
          ? h('button', {
            type: 'button',
            className: 'wfm-btn',
            onClick: () => {
              if (props.openNativePreview(selectedSessionId, activeFile.path) && typeof onClose === 'function') {
                onClose()
              }
            },
          }, t('dshPreview')) : null,
        activeFile && !activeFile.image ? h('button', {
          type: 'button',
          className: 'wfm-btn wfm-btn-primary',
          disabled: !dirty || saving,
          onClick: () => { void saveFile() },
        }, h(GlyphSave, { size: 14 }), saving ? t('saving') : t('save')) : null,
        isMobile ? h('button', {
          type: 'button',
          className: 'wfm-icon-btn wfm-preview-collapse',
          'aria-label': t('collapsePreview'),
          title: t('collapsePreview'),
          onClick: () => setPreviewCollapsed(true),
        }, h(GlyphChevron, { size: 14 })) : null,
      )

      const toolbar = h('div', { className: 'wfm-toolbar' },
        h('div', { className: 'wfm-crumbs' },
          h('button', {
            type: 'button',
            className: 'wfm-icon-btn',
            'aria-label': t('up'),
            title: t('up'),
            disabled: dir === '',
            onClick: () => setDir(parentOf(dir)),
          }, h(GlyphUp, { size: 14 })),
          crumbs,
        ),
        h('div', { className: 'wfm-toolbar-actions' },
          h('button', {
            type: 'button',
            className: 'wfm-icon-btn',
            'aria-label': t('refresh'),
            title: t('refresh'),
            onClick: () => { void loadDir(dir) },
          }, h(GlyphRefresh, { size: 15, spinning: loading })),
          h('button', {
            type: 'button',
            className: 'wfm-icon-btn',
            'aria-label': t('newFile'),
            title: t('newFile'),
            onClick: openNewFile,
          }, h(GlyphPlus, { size: 15 })),
          h('button', {
            type: 'button',
            className: 'wfm-icon-btn',
            'aria-label': t('newFolder'),
            title: t('newFolder'),
            onClick: openNewFolder,
          }, h(GlyphFolderPlus, { size: 15 })),
          h('button', {
            type: 'button',
            className: 'wfm-icon-btn',
            'aria-label': t('compressSelected'),
            title: archiving !== null ? t('compressing') : t('compressSelected'),
            disabled: archiving !== null || !listReady
              || !entries.some((entry) => entry.type === 'file' || entry.type === 'directory'),
            onClick: openCompressDialog,
          }, h(GlyphArchive, { size: 15, spinning: archiving !== null })),
        ),
      )

      let listBody
      if (loading || (!listReady && !listFailed)) {
        listBody = h('div', { className: 'wfm-empty', role: 'status' },
          h('span', { className: 'wfm-empty-icon' }, h(GlyphRefresh, { size: 20, spinning: true })),
          h('span', null, t('loading')),
        )
      } else if (!listReady) {
        listBody = h('div', { className: 'wfm-empty', role: 'alert' },
          h('span', null, error ? localizeError(t, error) : t('errNotFound')),
          h('button', {
            type: 'button',
            className: 'wfm-btn',
            onClick: () => { void loadDir(dir) },
          }, t('retry')),
        )
      } else if (entries.length === 0) {
        listBody = h('div', { className: 'wfm-empty' },
          h('span', { className: 'wfm-empty-icon' }, h(GlyphFolder, { size: 24 })),
          h('span', null, t('empty')),
        )
      } else {
        listBody = rows
      }

      const emptyOptions = !snapshotsReady
        ? h('div', { className: 'wfm-empty', style: { flex: 1 }, role: 'status' },
          h('span', { className: 'wfm-empty-icon' }, h(GlyphRefresh, { size: 20, spinning: true })),
          h('span', null, t('loadingWorkspaces')),
        )
        : h('div', { className: 'wfm-empty', style: { flex: 1 } },
          h('span', { className: 'wfm-empty-icon' }, h(GlyphFolder, { size: 26 })),
          h('span', null, t('noWorkspace')),
        )

      return h('div', { className: 'wfm-page' },
        h('style', null, CSS),
        h('header', { className: 'wfm-header' },
          h('div', { className: 'wfm-heading' },
            h('button', {
              type: 'button',
              className: 'wfm-brand',
              'aria-label': t('about'),
              title: t('about'),
              onClick: openAbout,
            }),
            h('div', { className: 'wfm-heading-text' },
              h('h1', null, t('title')),
              h('p', { className: 'wfm-sub' }, t('subtitle')),
            ),
          ),
          h('div', { className: 'wfm-head-side' },
            h('div', { className: 'wfm-picker' },
              h(WorkspaceDropdown, {
                options,
                selectedKey,
                disabled: options.length === 0,
                t,
                onSelect: chooseWorkspace,
              }),
              h('div', { className: 'wfm-root', title: root || '' },
                root || (loading ? t('resolving') : selectedOption ? t('pathUnavailable') : t('noWorkspace'))),
            ),
            onClose ? h('button', {
              type: 'button',
              className: 'wfm-icon-btn wfm-close-btn',
              'aria-label': t('close'),
              title: t('close'),
              onClick: onClose,
            }, h(GlyphClose, { size: 16 })) : null,
          ),
        ),
        options.length === 0
          ? emptyOptions
          : h('div', { className: 'wfm-main' + (isMobile && previewCollapsed ? ' wfm-main-collapsed' : '') },
            h('section', { className: 'wfm-browser', 'aria-label': t('browserLabel') },
              toolbar,
              h('div', {
                className: 'wfm-list',
                'aria-busy': loading ? 'true' : 'false',
              }, listBody),
            ),
            isMobile && previewCollapsed
              ? h('div', { className: 'wfm-preview-collapsed' },
                h('span', {
                  className: 'wfm-preview-collapsed-label',
                  title: shownPath || t('preview'),
                }, shownPath || t('preview')),
                h('button', {
                  type: 'button',
                  className: 'wfm-btn',
                  'aria-label': t('expandPreview'),
                  title: t('expandPreview'),
                  onClick: () => setPreviewCollapsed(false),
                }, h(GlyphChevron, { size: 14, open: true }), t('expandPreview')),
              )
              : h('section', { className: 'wfm-editor', 'aria-label': t('editorLabel') },
                activeFile !== null || fileError !== null || isMobile ? editorHead : null,
                editorBody,
              ),
          ),
        h('div', { className: 'wfm-toasts', 'aria-live': 'polite' },
          error ? h('div', { className: 'wfm-toast wfm-toast-error', role: 'alert' },
            h('span', { className: 'wfm-toast-icon' }, h(GlyphAlert, { size: 12 })),
            h('span', { className: 'wfm-toast-text' }, localizeError(t, error)),
            h('button', {
              type: 'button',
              className: 'wfm-toast-close',
              'aria-label': t('dismiss'),
              title: t('dismiss'),
              onClick: () => setError(null),
            }, h(GlyphClose, { size: 12 })),
          ) : null,
          notice ? h('div', { className: 'wfm-toast wfm-toast-success', role: 'status' },
            h('span', { className: 'wfm-toast-icon' }, h(GlyphCheck, { size: 12 })),
            h('span', { className: 'wfm-toast-text' }, notice),
          ) : null,
        ),
        dialog
          ? h(EntryDialog, {
            key: dialog.kind + '|' + (dialog.path || ''),
            dialog,
            busy: busyAction,
            errorText: dialogError ? localizeError(t, dialogError) : null,
            t,
            Portal,
            onCancel: () => {
              if (busyAction) return
              setDialog(null)
              setDialogError(null)
            },
            onSubmit: (payload) => { void submitDialog(payload) },
          })
          : null,
      )
    }

    function PanelIcon({ size = 18, active = false }) {
      return h('svg', {
        width: size,
        height: size,
        viewBox: '0 0 24 24',
        fill: 'none',
        stroke: 'currentColor',
        strokeWidth: active ? 1.9 : 1.6,
        strokeLinecap: 'round',
        strokeLinejoin: 'round',
        'aria-hidden': 'true',
        style: { display: 'block' },
      },
        h('path', { d: 'M3.5 7.2a1.7 1.7 0 0 1 1.7-1.7h4l1.8 2h7.8a1.7 1.7 0 0 1 1.7 1.7v8a1.7 1.7 0 0 1-1.7 1.7H5.2a1.7 1.7 0 0 1-1.7-1.7Z' }),
        h('path', { d: 'M12 11.4v5.2M9.4 14h5.2' }),
      )
    }

    function createManagerStore() {
      let open = false
      const listeners = new Set()
      return {
        get() {
          return open
        },
        set(next) {
          if (open === next) return
          open = next
          for (const listener of Array.from(listeners)) listener()
        },
        subscribe(listener) {
          listeners.add(listener)
          return () => {
            listeners.delete(listener)
          }
        },
      }
    }

    function useStoreValue(store) {
      const [value, setValue] = useState(() => store.get())
      useEffect(() => store.subscribe(() => setValue(store.get())), [store])
      return value
    }

    function FileManagerPanelIcon({ size = 18, active = false, store, openManager }) {
      const iconRef = useRef(null)
      const open = useStoreValue(store)

      useEffect(() => {
        const node = iconRef.current
        if (!node) return undefined
        const intercept = (event) => {
          const target = event.target
          const button = target && typeof target.closest === 'function' ? target.closest('button') : null
          if (!button || !button.contains(node)) return
          event.preventDefault()
          event.stopPropagation()
          openManager()
        }
        document.addEventListener('click', intercept, true)
        return () => document.removeEventListener('click', intercept, true)
      }, [openManager])

      return h('span', { ref: iconRef, style: { display: 'inline-flex' } },
        h(PanelIcon, { size, active: active || open }),
      )
    }

    function FileManagerLauncher({ openManager, restorePanel }) {
      useLayoutEffect(() => {
        openManager()
        restorePanel()
      }, [])
      return null
    }

    function FileManagerOverlay(props) {
      const { t, store, useDocumentPortal } = props
      const open = useStoreValue(store)
      const Portal = typeof useDocumentPortal === 'function' ? useDocumentPortal() : null
      const panelRef = useRef(null)
      const previousFocusRef = useRef(null)

      const close = () => { store.set(false) }

      useLayoutEffect(() => {
        if (!open) return undefined
        previousFocusRef.current = document.activeElement
        const panel = panelRef.current
        if (panel && typeof panel.focus === 'function') panel.focus()
        const onKeyDown = (event) => {
          if (document.querySelector('[data-wfm-dialog="true"]')) return
          if (event.key === 'Escape' && !event.shiftKey) {
            event.preventDefault()
            if (!event.repeat) store.set(false)
            return
          }
          if (event.key !== 'Tab' || !panel) return
          const focusable = Array.from(panel.querySelectorAll(
            'button:not(:disabled), input:not(:disabled), textarea:not(:disabled), select:not(:disabled), a[href], [tabindex="0"]',
          )).filter((element) => element.closest('[hidden], [inert]') === null)
          if (focusable.length === 0) {
            event.preventDefault()
            panel.focus()
            return
          }
          const first = focusable[0]
          const last = focusable[focusable.length - 1]
          const active = document.activeElement
          if (event.shiftKey) {
            if (active === first || active === panel || !panel.contains(active)) {
              event.preventDefault()
              last.focus()
            }
          } else if (active === last || active === panel || !panel.contains(active)) {
            event.preventDefault()
            first.focus()
          }
        }
        document.addEventListener('keydown', onKeyDown)
        return () => {
          document.removeEventListener('keydown', onKeyDown)
          const previous = previousFocusRef.current
          if (previous && previous.isConnected && typeof previous.focus === 'function') {
            try {
              previous.focus({ preventScroll: true })
            } catch {
              previous.focus()
            }
          }
        }
      }, [open, store])

      if (!open) return null
      const overlay = h('div', {
        className: 'wfm-overlay',
        onMouseDown: (event) => {
          if (event.target === event.currentTarget && !document.querySelector('[data-wfm-dialog="true"]')) close()
        },
      },
        h('div', {
          ref: panelRef,
          tabIndex: -1,
          className: 'wfm-panel',
          role: 'dialog',
          'aria-modal': 'true',
          'aria-label': t('title'),
        },
          h(WorkspaceFileManagerPage, { ...props, onClose: close }),
        ),
      )
      return Portal ? h(Portal, null, overlay) : overlay
    }

    function apply(ctx) {
      ctx.effect(() => ctx.locale.register(NS, { zh: ZH, en: EN }), 'workspace-file-manager: dictionaries')
      const t = ctx.locale.bind(NS)

      const call = async (payload, signal) => {
        let response
        try {
          response = await fetch(API_ROUTE, {
            method: 'POST',
            credentials: 'same-origin',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify(payload),
            ...(signal ? { signal } : {}),
          })
        } catch (error) {
          if (error && error.name === 'AbortError') {
            const failure = new Error('aborted')
            failure.code = 'aborted'
            throw failure
          }
          const message = error instanceof Error ? error.message : String(error)
          const failure = new Error(t('networkError', { message }))
          failure.code = 'network-error'
          throw failure
        }
        let body = null
        try {
          body = await response.json()
        } catch {
          body = null
        }
        if (!response.ok || !body || body.ok !== true) {
          const code = body && body.error && typeof body.error.code === 'string'
            ? body.error.code
            : 'request-failed'
          const message = code === 'request-failed'
            ? t('requestFailed', { status: response.status })
            : (body && body.error && typeof body.error.message === 'string'
              ? body.error.message
              : t('requestFailed', { status: response.status }))
          const failure = new Error(message)
          failure.code = code
          failure.status = response.status
          throw failure
        }
        return body
      }

      const managerStore = createManagerStore()
      const openManager = () => managerStore.set(true)
      let sidebarRight
      ctx.inject(['sidebarRight'], (scope) => {
        sidebarRight = scope.sidebarRight
        scope.effect(() => () => { sidebarRight = undefined }, 'dsh-filemgr: sidebar preview')
      })
      const openNativePreview = (sessionId, rel) => {
        if (!sidebarRight || typeof sidebarRight.openResource !== 'function') return false
        const address = 'dsh-resource://file/session/' + encodeURIComponent(sessionId)
          + '/' + rel.split('/').map(encodeURIComponent).join('/')
        try {
          sidebarRight.openResource(address)
          return true
        } catch {
          return false
        }
      }

      const layout = ctx.layout
      let previousPanelId = null
      try {
        previousPanelId = layout.panelInfo.getSnapshot().activePanelId
      } catch {
        previousPanelId = null
      }
      ctx.effect(() => layout.panelInfo.subscribe(() => {
        try {
          const active = layout.panelInfo.getSnapshot().activePanelId
          if (active !== PANEL_ID) previousPanelId = active
        } catch {
          // Keep the previous known panel.
        }
      }), 'workspace-file-manager: remember active panel')

      const restorePanel = () => {
        const target = previousPanelId === PANEL_ID ? null : previousPanelId
        try {
          layout.selectPanel(target)
        } catch {
          try {
            layout.selectPanel(null)
          } catch {
            // No main panel is available; the overlay still renders.
          }
        }
      }

      ctx.slots.inject('main', () => ctx.slots.register({
        name: 'main',
        key: PANEL_ID,
        locale: NS,
        inject: () => ({
          openManager,
          restorePanel,
        }),
      }, FileManagerLauncher))

      ctx.slots.inject('sidebar.panellist', () => ctx.slots.register({
        name: 'sidebar.panellist',
        id: PANEL_ID,
        order: 24,
        locale: NS,
        label: () => t('panel'),
        inject: () => ({ store: managerStore, openManager }),
      }, FileManagerPanelIcon))

      ctx.slots.inject('shell.overlay', () => ctx.slots.register({
        name: 'shell.overlay',
        id: 'workspace-file-manager.overlay',
        order: 60,
        locale: NS,
        inject: () => ({ store: managerStore, call, openNativePreview }),
      }, FileManagerOverlay))
    }

    return {
      inject: ['slots', 'locale', 'layout'],
      apply,
    }
  },
})
