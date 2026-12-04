import { useEffect, useRef, useState } from 'react';
import { Code, Pause, Play, Stop } from '@phosphor-icons/react';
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

/** 在线静态网页卡：默认静止不自动加载播放，点击「运行网页」后按需挂载，随时可停止休眠 */
function WebLinkCard({ file, interactive }: { file: NoteFile; interactive: boolean }) {
  const [url, setUrl] = useState<string | null | undefined>(undefined);
  const [running, setRunning] = useState(false);
  const [interacting, setInteracting] = useState(false);
  const frame = useRef<HTMLIFrameElement>(null);
  const inFrame = interactive && running && interacting;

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
      {interactive && running && (
        <div
          style={{ display: 'flex', gap: 5, alignItems: 'center', minWidth: 0, cursor: 'move', touchAction: 'none', paddingBottom: 4 }}
          title="按住此顶栏空白处可移动卡片"
        >
          <button
            className="pencase-action-btn"
            type="button"
            disabled={!url}
            onPointerDown={(event) => event.stopPropagation()}
            aria-pressed={inFrame}
            onClick={() => setInteracting((value) => !value)}
          >
            {inFrame ? '返回书写' : '操作网页'}
          </button>
          <button
            className="pencase-action-btn"
            type="button"
            onPointerDown={(event) => event.stopPropagation()}
            onClick={() => {
              setRunning(false);
              setInteracting(false);
            }}
            title="停止运行并回到静止卡片"
          >
            <Stop size={12} weight="fill" />
            <span>停止</span>
          </button>
          {url && (
            <button
              className="pencase-action-btn"
              type="button"
              title="在新标签页打开"
              onPointerDown={(event) => event.stopPropagation()}
              onClick={() => window.open(url, '_blank', 'noopener,noreferrer')}
            >
              新窗口
            </button>
          )}
          <small style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', color: 'var(--text-tertiary)', userSelect: 'none' }}>
            {url ? describeWebUrl(url) : ''}
          </small>
        </div>
      )}

      {!running ? (
        <div
          style={{
            flex: 1,
            minHeight: 0,
            borderRadius: 12,
            background: 'var(--bg-glass)',
            border: '1px solid var(--line-subtle)',
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            justifyContent: 'center',
            gap: 8,
            padding: 16,
            textAlign: 'center'
          }}
        >
          <div style={{ fontSize: 13.5, fontWeight: 700, color: 'var(--text-primary)' }}>
            {file.path.replace(/\.url$/i, '')}
          </div>
          <div style={{ fontSize: 11.5, color: 'var(--text-tertiary)' }}>
            {url ? describeWebUrl(url) : '在线交互页面 · 默认静止待机'}
          </div>
          <button
            type="button"
            className="btn-primary"
            style={{ height: 32, padding: '0 14px', fontSize: 12.5, marginTop: 4 }}
            disabled={!url}
            onPointerDown={(e) => e.stopPropagation()}
            onClick={(e) => {
              e.stopPropagation();
              setRunning(true);
              setInteracting(true);
            }}
          >
            <Play size={13} weight="fill" />
            <span>点击运行网页</span>
          </button>
        </div>
      ) : url ? (
        <iframe
          ref={frame}
          title={`网页：${file.path}`}
          src={url}
          sandbox={webLinkSandbox(url)}
          referrerPolicy="no-referrer-when-downgrade"
          loading="lazy"
          tabIndex={inFrame ? 0 : -1}
          allow="fullscreen; clipboard-write; encrypted-media; picture-in-picture"
          style={{ width: '100%', flex: 1, minHeight: 0, border: 0, borderRadius: 8, background: '#fff', pointerEvents: inFrame ? 'auto' : 'none' }}
        />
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
  const [preview, setPreview] = useState<{ srcdoc: string; missing: string[]; title: string } | null>(null);
  const [error, setError] = useState('');
  const [entryMissing, setEntryMissing] = useState(false);
  const [relinkCandidates, setRelinkCandidates] = useState<NoteFile[] | null>(null);
  // 默认处于静止待机态（running=false），绝不自动后台一直循环播放动画消耗电量与干扰阅读
  const [running, setRunning] = useState(false);
  const [frozen, setFrozen] = useState(false);
  const [interacting, setInteracting] = useState(false);
  const sawFrameLoad = useRef(false);
  const frame = useRef<HTMLIFrameElement>(null);
  const filesKey = JSON.stringify(files);
  const inFrame = interactive && running && interacting && !frozen;

  const entryMeta = files.find((file) => file.id === entryFileId);
  const cleanEntryName = (preview?.title || entryMeta?.path.replace(/\.html?$/i, '') || 'HTML 交互演示').trim();

  useEffect(() => {
    let cancelled = false;
    const items: NoteFile[] = JSON.parse(filesKey);
    const entry = items.find((file) => file.id === entryFileId && isHtmlFile(file));
    setError('');
    setEntryMissing(false);
    setPreview(null);
    setRunning(false);
    setFrozen(false);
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
  }, [entryFileId, entryMissing, filesKey, Boolean(onRelink)]);

  useEffect(() => {
    if (!interactive) setInteracting(false);
  }, [interactive]);

  const toggleFreeze = (nextFrozen: boolean) => {
    setFrozen(nextFrozen);
    if (nextFrozen) setInteracting(false);
    frame.current?.contentWindow?.postMessage(nextFrozen ? 'motu-html-pause' : 'motu-html-resume', '*');
  };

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
      {interactive && running && preview && (
        <div
          style={{ display: 'flex', gap: 5, alignItems: 'center', cursor: 'move', touchAction: 'none', paddingBottom: 4, flexWrap: 'wrap' }}
          title="按住此顶栏空白处可移动卡片"
        >
          <button
            className="pencase-action-btn"
            type="button"
            onPointerDown={(event) => event.stopPropagation()}
            onClick={() => toggleFreeze(!frozen)}
            title={frozen ? '恢复动画播放' : '定格在当前帧（停止动画并在画面上批注）'}
          >
            {frozen ? <Play size={12} weight="fill" /> : <Pause size={12} weight="fill" />}
            <span>{frozen ? '继续播放' : '暂停定格'}</span>
          </button>

          {!frozen && (
            <button
              className="pencase-action-btn"
              type="button"
              onPointerDown={(event) => event.stopPropagation()}
              aria-pressed={inFrame}
              onClick={() => setInteracting((value) => !value)}
            >
              {inFrame ? '返回书写' : '操作演示'}
            </button>
          )}

          <button
            className="pencase-action-btn"
            type="button"
            onPointerDown={(event) => event.stopPropagation()}
            onClick={() => {
              sawFrameLoad.current = false;
              setRunning(false);
              setFrozen(false);
              setInteracting(false);
            }}
            title="完全停止运行并回到静止卡片"
          >
            <Stop size={12} weight="fill" />
            <span>停止</span>
          </button>
        </div>
      )}

      {preview?.missing.length ? (
        <small role="status" title={preview.missing.join('、')}>
          缺少资源：{preview.missing.join('、')}
        </small>
      ) : null}

      {preview ? (
        !running ? (
          <div
            data-html-standby
            style={{
              flex: 1,
              minHeight: 0,
              borderRadius: 12,
              background: 'var(--bg-glass)',
              border: '1px solid var(--line-subtle)',
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              justifyContent: 'center',
              gap: 8,
              padding: 18,
              textAlign: 'center'
            }}
          >
            <div
              style={{
                width: 38,
                height: 38,
                borderRadius: 11,
                background: 'var(--accent-soft)',
                color: 'var(--accent)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center'
              }}
            >
              <Code size={20} weight="duotone" />
            </div>
            <div style={{ fontSize: 13.5, fontWeight: 700, color: 'var(--text-primary)', maxWidth: '90%', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
              {cleanEntryName}
            </div>
            <div style={{ fontSize: 11.5, color: 'var(--text-tertiary)' }}>
              交互动画默认静止 · 按需播放或定格批注
            </div>
            <button
              type="button"
              data-html-play
              className="btn-primary"
              style={{ height: 32, padding: '0 14px', fontSize: 12.5, marginTop: 4 }}
              onPointerDown={(e) => e.stopPropagation()}
              onClick={(e) => {
                e.stopPropagation();
                sawFrameLoad.current = false;
                setFrozen(false);
                setRunning(true);
                setInteracting(true);
              }}
            >
              <Play size={13} weight="fill" />
              <span>运行演示</span>
            </button>
          </div>
        ) : (
          <iframe
            ref={frame}
            title="HTML 容器预览"
            sandbox="allow-scripts"
            referrerPolicy="no-referrer"
            onLoad={() => {
              if (!sawFrameLoad.current) {
                sawFrameLoad.current = true;
                return;
              }
              setInteracting(false);
              setRunning(false);
              setPreview(null);
              setError('HTML 预览尝试打开其他页面，已关闭。请检查源码。');
            }}
            srcDoc={preview.srcdoc}
            tabIndex={inFrame ? 0 : -1}
            style={{ width: '100%', flex: 1, minHeight: 0, border: 0, borderRadius: 8, background: '#fff', pointerEvents: inFrame ? 'auto' : 'none' }}
          />
        )
      ) : entryMissing && onRelink ? (
        <div onPointerDown={(event) => event.stopPropagation()}>
          <small role="status">文件缺失，重新关联</small>
          {relinkCandidates === null ? (
            <p><small>正在检查可用的 HTML 文件…</small></p>
          ) : relinkCandidates.length ? (
            <select
              aria-label="选择要重新关联的 HTML 文件"
              disabled={!interactive}
              value=""
              onChange={(event) => {
                const file = relinkCandidates.find((item) => item.id === event.target.value);
                if (file) onRelink(file);
              }}
              style={{ display: 'block', maxWidth: '100%' }}
            >
              <option value="" disabled>选择文件空间内的 HTML</option>
              {relinkCandidates.map((file) => <option key={file.id} value={file.id}>{file.path}</option>)}
            </select>
          ) : (
            <p><small>请先到「文件空间」上传或新建 HTML。</small></p>
          )}
        </div>
      ) : (
        <small role="status">{error || '正在读取 HTML…'}</small>
      )}
    </div>
  );
}
