import { useEffect, useRef, useState } from 'react';
import type { CanvasMediaItem, NoteFile } from '../types';
import { isHtmlFile } from '../store/noteFiles';
import { buildHtmlPreview, HtmlEntryMissingError } from '../store/htmlPreview';
import { loadMediaBlob, uid } from '../store/storage';
import { describeWebUrl, isWebLinkFile, readWebLinkUrl, webLinkSandbox } from '../store/webLink';

/** 可以作为画布卡片嵌入的文件：HTML 容器，或在线静态网页链接 */
export function isEmbeddableFile(file: NoteFile): boolean {
  return isHtmlFile(file) || isWebLinkFile(file);
}

export function createHtmlCard(file: NoteFile, x: number, y: number): CanvasMediaItem {
  return { id: uid('html'), kind: 'html', src: file.id, x, y, w: 440, h: 320 };
}

export type HtmlCardInsertHandler = (file: NoteFile) => void;

export function HtmlFileChoices({ files = [], onInsert }: { files?: NoteFile[]; onInsert: (file: NoteFile) => void }) {
  const entries = files.filter(isEmbeddableFile);
  if (entries.length === 0) return null;
  return (
    <details style={{ gridColumn: '1 / -1', fontSize: 12 }}>
      <summary style={{ padding: '6px 9px', cursor: 'pointer', fontWeight: 500, color: 'var(--text-secondary)' }}>
        已导入网页 ({entries.length})
      </summary>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 2, padding: '2px 4px 4px' }}>
        {entries.map((file) => (
          <button key={file.id} type="button" className="doc-insert-item" onClick={() => onInsert(file)}>
            {isWebLinkFile(file) ? '🌐 ' : ''}{file.path}
          </button>
        ))}
      </div>
    </details>
  );
}

/** 在线静态网页卡：沙箱 iframe 直接加载网址；默认不接收指针，点「交互」后才能操作网页 */
function WebLinkCard({ file, interactive }: { file: NoteFile; interactive: boolean }) {
  const [url, setUrl] = useState<string | null | undefined>(undefined);
  const [interacting, setInteracting] = useState(false);
  const frame = useRef<HTMLIFrameElement>(null);
  const inFrame = interactive && interacting;

  useEffect(() => {
    let cancelled = false;
    setUrl(undefined);
    void readWebLinkUrl(file).then((value) => { if (!cancelled) setUrl(value); });
    return () => { cancelled = true; };
  }, [file.id, file.src]);

  useEffect(() => {
    if (!interactive) setInteracting(false);
  }, [interactive]);

  useEffect(() => {
    if (!inFrame) return;
    const keydown = (event: KeyboardEvent) => { if (event.key === 'Escape') setInteracting(false); };
    // 点进 iframe 后父页面收不到按键；焦点回到父页面（点了画布别处）时自动退出交互
    const blurBack = () => { if (document.activeElement !== frame.current) setInteracting(false); };
    window.addEventListener('keydown', keydown);
    window.addEventListener('focus', blurBack);
    return () => {
      window.removeEventListener('keydown', keydown);
      window.removeEventListener('focus', blurBack);
    };
  }, [inFrame]);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100%', minHeight: 0 }}>
      {interactive && (
        <div
          style={{ display: 'flex', gap: 6, alignItems: 'center', minWidth: 0, cursor: 'move', touchAction: 'none', paddingBottom: 2 }}
          title="按住此顶栏空白处可移动卡片"
        >
          <button className="pencase-action-btn" type="button" disabled={!url}
            onPointerDown={(event) => event.stopPropagation()}
            aria-pressed={inFrame} onClick={() => setInteracting((value) => !value)}>
            {inFrame ? '返回书写' : '交互'}
          </button>
          {url && (
            <button className="pencase-action-btn" type="button" title="部分网站禁止被嵌入，可在新窗口打开"
              onPointerDown={(event) => event.stopPropagation()}
              onClick={() => window.open(url, '_blank', 'noopener,noreferrer')}>
              新窗口
            </button>
          )}
          <small style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', color: 'var(--text-tertiary)', userSelect: 'none' }}>
            {url ? describeWebUrl(url) : ''}
          </small>
        </div>
      )}
      {url ? (
        <iframe ref={frame} title={`网页：${file.path}`} src={url} sandbox={webLinkSandbox(url)}
          referrerPolicy="no-referrer-when-downgrade" loading="lazy" tabIndex={inFrame ? 0 : -1}
          allow="fullscreen; clipboard-write; autoplay; encrypted-media; picture-in-picture"
          style={{ width: '100%', flex: 1, minHeight: 0, border: 0, background: '#fff', pointerEvents: inFrame ? 'auto' : 'none' }} />
      ) : (
        <small role="status">{url === undefined ? '正在读取网页链接…' : '网页链接缺失或无效，请在文件空间重新编辑。'}</small>
      )}
    </div>
  );
}

type HtmlCardProps = {
  entryFileId: string;
  files?: NoteFile[];
  interactive: boolean;
  onRelink?: HtmlCardInsertHandler;
};

export function HtmlCard(props: HtmlCardProps) {
  const entry = props.files?.find((file) => file.id === props.entryFileId);
  if (entry && isWebLinkFile(entry)) return <WebLinkCard file={entry} interactive={props.interactive} />;
  return <HtmlContainerCard {...props} />;
}

function HtmlContainerCard({ entryFileId, files = [], interactive, onRelink }: HtmlCardProps) {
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
      .filter((file) => file.id !== entryFileId && isEmbeddableFile(file));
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
        <div
          style={{ display: 'flex', gap: 6, alignItems: 'center', cursor: 'move', touchAction: 'none', paddingBottom: 2 }}
          title="按住此顶栏空白处可移动卡片"
        >
          <button className="pencase-action-btn" type="button" disabled={!preview}
            onPointerDown={(event) => event.stopPropagation()}
            aria-pressed={inFrame} onClick={() => setInteracting((value) => !value)}>
            {inFrame ? '返回书写' : '交互'}
          </button>
          {inFrame && <small style={{ userSelect: 'none' }}>拖动顶栏可移位 · Esc 返回书写</small>}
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
