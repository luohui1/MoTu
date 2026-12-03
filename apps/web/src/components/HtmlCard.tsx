import { useEffect, useRef, useState } from 'react';
import type { CanvasMediaItem, NoteFile } from '../types';
import { isHtmlFile } from '../store/noteFiles';
import { buildHtmlPreview, HtmlEntryMissingError } from '../store/htmlPreview';
import { loadMediaBlob, uid } from '../store/storage';

export function createHtmlCard(file: NoteFile, x: number, y: number): CanvasMediaItem {
  return { id: uid('html'), kind: 'html', src: file.id, x, y, w: 320, h: 230 };
}

export type HtmlCardInsertHandler = (file: NoteFile) => void;

export function HtmlFileChoices({ files = [], onInsert }: { files?: NoteFile[]; onInsert: (file: NoteFile) => void }) {
  const entries = files.filter(isHtmlFile);
  return (
    <details>
      <summary>HTML 容器</summary>
      {entries.length ? entries.map((file) => (
        <button key={file.id} type="button" onClick={() => onInsert(file)}>{file.path}</button>
      )) : <p>先在「文件空间」新建或上传 HTML。</p>}
    </details>
  );
}

export function HtmlCard({ entryFileId, files = [], interactive, onRelink }: {
  entryFileId: string;
  files?: NoteFile[];
  interactive: boolean;
  onRelink?: HtmlCardInsertHandler;
}) {
  const [preview, setPreview] = useState<{ srcdoc: string; missing: string[] } | null>(null);
  const [error, setError] = useState('');
  const [entryMissing, setEntryMissing] = useState(false);
  const [relinkCandidates, setRelinkCandidates] = useState<NoteFile[] | null>(null);
  const [interacting, setInteracting] = useState(false);
  const sawFrameLoad = useRef(false);
  const frame = useRef<HTMLIFrameElement>(null);
  const filesKey = JSON.stringify(files);
  const inFrame = interactive && interacting;

  useEffect(() => {
    let cancelled = false;
    const items: NoteFile[] = JSON.parse(filesKey);
    const entry = items.find((file) => file.id === entryFileId && isHtmlFile(file));
    setError('');
    setEntryMissing(false);
    setPreview(null);
    setInteracting(false);
    sawFrameLoad.current = false;
    if (!entry) {
      setEntryMissing(true);
      setError('HTML 入口缺失，请在文件空间检查文件。');
      return;
    }
    void buildHtmlPreview(entry, items).then((next) => {
      if (!cancelled) setPreview(next);
    }, (cause) => {
      if (!cancelled) {
        setEntryMissing(cause instanceof HtmlEntryMissingError);
        setError(cause instanceof Error ? cause.message : 'HTML 无法加载。');
      }
    });
    return () => { cancelled = true; };
  }, [entryFileId, filesKey]);

  useEffect(() => {
    setRelinkCandidates(null);
    if (!entryMissing || !onRelink) return;
    let cancelled = false;
    const candidates = (JSON.parse(filesKey) as NoteFile[])
      .filter((file) => file.id !== entryFileId && isHtmlFile(file));
    void Promise.all(candidates.map(async (file) => await loadMediaBlob(file.src) ? file : null))
      .then((available) => {
        if (!cancelled) setRelinkCandidates(available.filter((file) => file !== null));
      });
    return () => { cancelled = true; };
  }, [entryFileId, entryMissing, filesKey, !!onRelink]);

  useEffect(() => {
    if (!interactive) setInteracting(false);
  }, [interactive]);

  useEffect(() => {
    if (!inFrame) return;
    const leave = () => setInteracting(false);
    const message = (event: MessageEvent) => {
      if (event.source === frame.current?.contentWindow && event.origin === 'null' && event.data === 'motu-html-escape') leave();
    };
    const keydown = (event: KeyboardEvent) => { if (event.key === 'Escape') leave(); };
    window.addEventListener('message', message);
    window.addEventListener('keydown', keydown);
    frame.current?.focus();
    return () => {
      window.removeEventListener('message', message);
      window.removeEventListener('keydown', keydown);
      frame.current?.blur();
    };
  }, [inFrame]);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100%', minHeight: 0 }}>
      {interactive && (
        <div onPointerDown={(event) => event.stopPropagation()} style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
          <button className="pencase-action-btn" type="button" disabled={!preview}
            aria-pressed={inFrame} onClick={() => setInteracting((value) => !value)}>
            {inFrame ? '返回书写' : '交互'}
          </button>
          {inFrame && <small>Esc 返回书写</small>}
        </div>
      )}
      {preview?.missing.length ? <small role="status" title={preview.missing.join('、')}>缺少资源：{preview.missing.join('、')}</small> : null}
      {preview ? (
        <iframe ref={frame} title="HTML 容器预览" sandbox="allow-scripts" referrerPolicy="no-referrer"
          onLoad={() => {
            if (!sawFrameLoad.current) {
              sawFrameLoad.current = true;
              return;
            }
            setInteracting(false);
            setPreview(null);
            setError('HTML 预览尝试打开其他页面，已关闭。请检查源码。');
          }}
          srcDoc={preview.srcdoc} tabIndex={inFrame ? 0 : -1}
          style={{ width: '100%', flex: 1, minHeight: 0, border: 0, pointerEvents: inFrame ? 'auto' : 'none' }} />
      ) : entryMissing && onRelink ? (
        <div onPointerDown={(event) => event.stopPropagation()}>
          <small role="status">文件缺失，重新关联</small>
          {relinkCandidates === null ? <p><small>正在检查可用的 HTML 文件…</small></p> : relinkCandidates.length ? (
            <select aria-label="选择要重新关联的 HTML 文件" disabled={!interactive} value="" onChange={(event) => {
              const file = relinkCandidates.find((item) => item.id === event.target.value);
              if (file) onRelink(file);
            }} style={{ display: 'block', maxWidth: '100%' }}>
              <option value="" disabled>选择文件空间内的 HTML</option>
              {relinkCandidates.map((file) => <option key={file.id} value={file.id}>{file.path}</option>)}
            </select>
          ) : <p><small>请先到「文件空间」上传或新建 HTML。</small></p>}
        </div>
      ) : <small role="status">{error || '正在加载 HTML…'}</small>}
    </div>
  );
}
