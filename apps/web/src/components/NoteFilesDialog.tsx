import React, { useEffect, useState } from 'react';
import { X } from '@phosphor-icons/react';
import type { NoteFile, NoteItem } from '../types';
import { isHtmlFile, noteFilePath, noteFiles, noteUsesHtmlFile, uniqueNoteFilePath, updateNoteMedia } from '../store/noteFiles';
import { loadMediaBlob, saveMediaBlob, uid } from '../store/storage';
import { addHtmlTemplate, HTML_TEMPLATE_NAMES, prepareHtmlTemplate, type HtmlTemplateKind } from '../store/htmlTemplates';
import { htmlFileDependencies } from '../store/htmlPreview';

interface NoteFilesDialogProps {
  note: NoteItem;
  onUpdate: (update: (current: NoteItem) => NoteItem, relink?: boolean, obsolete?: string) => void;
  onClose: () => void;
}

function FileTree({ files, render }: { files: NoteFile[]; render: (file: NoteFile) => React.ReactNode }) {
  const folders = new Map<string, NoteFile[]>();
  const leaves: NoteFile[] = [];
  for (const file of files) {
    const slash = file.path.indexOf('/');
    if (slash < 0) {
      leaves.push(file);
    } else {
      const name = file.path.slice(0, slash);
      if (!folders.has(name)) folders.set(name, []);
      folders.get(name)!.push({ ...file, path: file.path.slice(slash + 1) });
    }
  }
  return (
    <ul>
      {[...folders.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([name, children]) => (
        <li key={`dir:${name}`}><details open><summary>{name}</summary><FileTree files={children} render={render} /></details></li>
      ))}
      {leaves.sort((a, b) => a.path.localeCompare(b.path)).map((file) => <li key={file.id}>{render(file)}</li>)}
    </ul>
  );
}

export function NoteFilesDialog({ note, onUpdate, onClose }: NoteFilesDialogProps) {
  const [directory, setDirectory] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [missing, setMissing] = useState<Set<string> | null>(null);
  const [editing, setEditing] = useState<{ id?: string; path: string; html: string } | null>(null);
  const files = noteFiles(note);
  const sources = JSON.stringify(files.map((file) => file.src));
  useEffect(() => {
    let cancelled = false;
    setMissing(null);
    void Promise.all((JSON.parse(sources) as string[]).map(async (src) => await loadMediaBlob(src) ? null : src))
      .then((list) => { if (!cancelled) setMissing(new Set(list.filter((src): src is string => src !== null))); });
    return () => { cancelled = true; };
  }, [sources]);

  const run = async (action: () => Promise<void>) => {
    if (busy) return;
    setBusy(true);
    setError('');
    try {
      await action();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : '文件无法保存。');
    } finally {
      setBusy(false);
    }
  };

  const add = (uploads: File[]) => run(async () => {
    const pending = await Promise.all(uploads.map(async (file): Promise<NoteFile> => ({
      id: uid('file'),
      path: noteFilePath([directory.trim(), file.name].filter(Boolean).join('/')),
      type: file.type,
      src: await saveMediaBlob(file, true)
    })));
    onUpdate((current) => {
      const files = noteFiles(current);
      for (const file of pending) files.push({ ...file, path: uniqueNoteFilePath(file.path, files) });
      return { ...current, files };
    });
  });

  const relink = (file: NoteFile, replacement: File) => run(async () => {
    const src = await saveMediaBlob(replacement, true);
    onUpdate((current) => {
      const files = noteFiles(current);
      if (!files.some((entry) => entry.id === file.id && entry.src === file.src)) return current;
      return {
        ...updateNoteMedia(current, (old) => old === file.src ? src : old),
        files: files.map((entry) => entry.src === file.src ? { ...entry, src, type: replacement.type || entry.type } : entry)
      };
    }, true);
  });

  const remove = (file: NoteFile) => run(async () => {
    let referenced = false;
    updateNoteMedia(note, (src) => {
      if (src === file.src) referenced = true;
      return src;
    });
    if (referenced || noteUsesHtmlFile(note, file.id)) {
      throw new Error('此文件仍被媒体卡片或正文引用，请先删除相关内容。');
    }
    const entries = files.filter((entry) => entry.id !== file.id && isHtmlFile(entry));
    const affected = await Promise.all(entries.map(async (entry) => {
      if (missing?.has(entry.src)) return null;
      return (await htmlFileDependencies(entry, files)).has(file.path) ? entry.path : null;
    }));
    const affectedPaths = affected.filter(Boolean);
    const warning = affectedPaths.length ? `\n以下 HTML 文件引用了此附件，移除后可能无法正常显示：\n${affectedPaths.join('\n')}` : '';
    if (window.confirm(`从此笔记移除「${file.path}」？${warning}`)) {
      onUpdate((current) => ({
        ...current,
        files: noteFiles(current).filter((entry) => entry.id !== file.id || entry.src !== file.src)
      }), false, file.id.startsWith('legacy:') ? undefined : file.src);
    }
  });

  const saveHtml = () => run(async () => {
    if (!editing) return;
    const path = noteFilePath(editing.path);
    if (!/\.html?$/i.test(path)) throw new Error('HTML 文件名需要以 .html 或 .htm 结尾。');
    if (files.some((file) => file.id !== editing.id && file.path === path)) throw new Error('此路径下已有文件。');
    const src = await saveMediaBlob(new Blob([editing.html], { type: 'text/html' }), true);
    const file = { id: editing.id ?? uid('file'), path, type: 'text/html', src };
    const previous = files.find((entry) => entry.id === editing.id);
    onUpdate((current) => ({
      ...current,
      files: [...noteFiles(current).filter((entry) => entry.id !== file.id), file]
    }), false, previous?.id.startsWith('legacy:') ? undefined : previous?.src);
    setEditing(null);
  });

  const addTemplate = (kind: HtmlTemplateKind, media?: File) => run(async () => {
    const template = await prepareHtmlTemplate(kind, media);
    onUpdate((current) => ({ ...current, files: addHtmlTemplate(noteFiles(current), template, kind) }));
  });

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <section className="modal-card" role="dialog" aria-modal="true" aria-label="笔记文件空间" onClick={(e) => e.stopPropagation()}>
        <div className="modal-head">
          <strong>{note.title || '无标题笔记'} · 文件空间</strong>
          <button className="icon-round-btn" type="button" autoFocus onClick={onClose} aria-label="关闭文件空间"><X size={16} /></button>
        </div>
        <div className="modal-body">
          <div onDragOver={(event) => { if (event.dataTransfer.types.includes('Files')) event.preventDefault(); }}
            onDrop={(event) => {
              event.preventDefault();
              void add(Array.from(event.dataTransfer.files));
            }}>
            <label>上传到目录（可选） <input value={directory} onChange={(e) => setDirectory(e.target.value)} placeholder="例如：函数演示/assets" /></label>
            <label style={{ display: 'block', marginTop: 8 }}>添加或拖入文件 <input type="file" multiple disabled={busy} onChange={(e) => {
              void add(Array.from(e.currentTarget.files ?? []));
              e.currentTarget.value = '';
            }} /></label>
          </div>
          {error && <p role="alert">{error}</p>}
          <button type="button" disabled={busy} onClick={() => setEditing({
            path: [directory.trim(), 'index.html'].filter(Boolean).join('/'),
            html: '<h1>HTML 容器</h1>\n'
          })}>新建 HTML</button>
          <details>
            <summary>从 HTML 模板新建</summary>
            <button type="button" disabled={busy} onClick={() => void addTemplate('function')}>函数图像</button>
            <button type="button" disabled={busy} onClick={() => void addTemplate('wave')}>驻波演示</button>
            {(['image', 'video'] as const).map((kind) => (
              <label key={kind} style={{ display: 'block' }}>
                {HTML_TEMPLATE_NAMES[kind]}模板 <input type="file" accept={`${kind}/*`} disabled={busy} onChange={(e) => {
                  const file = e.currentTarget.files?.[0];
                  if (file) void addTemplate(kind, file);
                  e.currentTarget.value = '';
                }} />
              </label>
            ))}
          </details>
          {editing && (
            <div className="doc-code-box">
              <label>HTML 文件路径 <input value={editing.path} onChange={(e) => setEditing({ ...editing, path: e.target.value })} /></label>
              <textarea className="doc-code-textarea" aria-label="HTML 源码" spellCheck={false} rows={12} value={editing.html}
                onChange={(e) => setEditing({ ...editing, html: e.target.value })} />
              <button type="button" disabled={busy} onClick={() => void saveHtml()}>保存 HTML</button>
              <button type="button" onClick={() => setEditing(null)}>取消编辑</button>
            </div>
          )}
          {!files.length && <p>这篇笔记还没有文件。</p>}
          <div aria-label="文件清单">
            <FileTree files={files} render={(leaf) => {
              const file = files.find((entry) => entry.id === leaf.id)!;
              return <>
                <span title={file.path}>{leaf.path}</span>{' '}
                {isHtmlFile(file) && !missing?.has(file.src) && (
                  <button type="button" disabled={busy} onClick={() => void run(async () => {
                    const blob = await loadMediaBlob(file.src);
                    if (!blob) throw new Error('HTML 入口附件缺失，请重新关联。');
                    setEditing({ id: file.id, path: file.path, html: await blob.text() });
                  })}>编辑 HTML</button>
                )}
                {missing?.has(file.src) && (
                  <label>附件缺失，重新关联 <input type="file" disabled={busy} onChange={(e) => {
                    const replacement = e.currentTarget.files?.[0];
                    if (replacement) void relink(file, replacement);
                    e.currentTarget.value = '';
                  }} /></label>
                )}
                <button type="button" disabled={busy} onClick={() => remove(file)}>移除</button>
              </>;
            }} />
          </div>
        </div>
      </section>
    </div>
  );
}
