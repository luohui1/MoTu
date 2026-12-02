import React, { useEffect, useState } from 'react';
import { X } from '@phosphor-icons/react';
import type { NoteFile, NoteItem } from '../types';
import { noteFilePath, noteFiles, uniqueNoteFilePath, updateNoteMedia } from '../store/noteFiles';
import { loadMediaBlob, saveMediaBlob, uid } from '../store/storage';

interface NoteFilesDialogProps {
  note: NoteItem;
  onUpdate: (update: (current: NoteItem) => NoteItem, relink?: boolean) => void;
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

  const remove = (file: NoteFile) => {
    let referenced = false;
    updateNoteMedia(note, (src) => {
      if (src === file.src) referenced = true;
      return src;
    });
    if (referenced) {
      setError('此文件仍被媒体卡片或正文引用，请先删除相关内容。');
    } else if (window.confirm(`从此笔记移除「${file.path}」？`)) {
      onUpdate((current) => ({ ...current, files: noteFiles(current).filter((entry) => entry.id !== file.id) }));
    }
  };

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <section className="modal-card" role="dialog" aria-modal="true" aria-label="笔记文件空间" onClick={(e) => e.stopPropagation()}>
        <div className="modal-head">
          <strong>{note.title || '无标题笔记'} · 文件空间</strong>
          <button className="icon-round-btn" type="button" onClick={onClose} aria-label="关闭文件空间"><X size={16} /></button>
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
          {!files.length && <p>这篇笔记还没有文件。</p>}
          <div aria-label="文件清单">
            <FileTree files={files} render={(leaf) => {
              const file = files.find((entry) => entry.id === leaf.id)!;
              return <>
                <span title={file.path}>{leaf.path}</span>{' '}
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
