import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowClockwise,
  ArrowSquareOut,
  CheckCircle,
  CloudArrowDown,
  Eye,
  GearSix,
  Globe,
  HardDrive,
  MagnifyingGlass,
  Sparkle,
  X
} from '@phosphor-icons/react';
import type { NoteFile, NoteItem } from '../types';
import { noteFileFolders, noteFiles } from '../store/noteFiles';
import {
  DEFAULT_DEMO_HUB_URL,
  DemoCatalog,
  DemoCatalogItem,
  DemoImportMode,
  fetchDemoCatalog,
  filterDemos,
  importDemoToNoteFile,
  matchDemoByCode,
  normalizeDemoHubUrl,
  resolveDemoUrl
} from '../store/demoHub';
import { webLinkSandbox } from '../store/webLink';
import './DemoHubModal.css';

interface DemoHubModalProps {
  note: NoteItem;
  hubUrl?: string;
  onChangeHubUrl: (nextUrl: string) => void;
  onUpdateNote: (update: (current: NoteItem) => NoteItem) => void;
  /** 若当前笔记支持直接插入画布，则导入后自动调用并关闭弹层 */
  onInsert?: (file: NoteFile) => void;
  onToast?: (msg: string) => void;
  onClose: () => void;
}

export function DemoHubModal({
  note,
  hubUrl,
  onChangeHubUrl,
  onUpdateNote,
  onInsert,
  onToast,
  onClose
}: DemoHubModalProps) {
  const effectiveHub = useMemo(() => {
    try {
      return normalizeDemoHubUrl(hubUrl);
    } catch {
      return DEFAULT_DEMO_HUB_URL;
    }
  }, [hubUrl]);

  const [query, setQuery] = useState('');
  const [activeTag, setActiveTag] = useState('全部');
  const [modePref, setModePref] = useState<DemoImportMode>('auto');
  const [catalog, setCatalog] = useState<DemoCatalog | null>(null);
  const [fromCache, setFromCache] = useState(false);
  const [loading, setLoading] = useState(true);
  const [importingCode, setImportingCode] = useState<string | null>(null);
  const [error, setError] = useState('');
  const [configOpen, setConfigOpen] = useState(false);
  const [hubDraft, setHubDraft] = useState(effectiveHub);
  const [previewItem, setPreviewItem] = useState<DemoCatalogItem | null>(null);

  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    setHubDraft(effectiveHub);
  }, [effectiveHub]);

  const load = useCallback(
    async (targetUrl: string, force = false) => {
      setLoading(true);
      setError('');
      try {
        const res = await fetchDemoCatalog(targetUrl, force);
        setCatalog(res.catalog);
        setFromCache(res.fromCache);
      } catch (err) {
        setCatalog(null);
        setFromCache(false);
        setError(err instanceof Error ? err.message : '演示库加载失败');
      } finally {
        setLoading(false);
      }
    },
    []
  );

  useEffect(() => {
    void load(effectiveHub, false);
  }, [effectiveHub, load]);

  const items = catalog?.items ?? [];
  const exactMatch = useMemo(() => matchDemoByCode(items, query), [items, query]);
  const filtered = useMemo(() => filterDemos(items, query, activeTag), [items, query, activeTag]);
  const enterTarget = exactMatch ?? (query.trim() && filtered.length === 1 ? filtered[0] : null);

  const tags = useMemo(() => {
    const set = new Set<string>(['全部']);
    for (const it of items) {
      for (const t of it.tags ?? []) set.add(t);
    }
    return [...set];
  }, [items]);

  useEffect(() => {
    if (!tags.includes(activeTag)) setActiveTag('全部');
  }, [tags, activeTag]);

  const handleImport = async (item: DemoCatalogItem) => {
    if (importingCode) return;
    setImportingCode(item.code);
    setError('');
    try {
      const existingFiles = noteFiles(note);
      const existingFolders = noteFileFolders(note, existingFiles);
      const { file, actualMode, reused } = await importDemoToNoteFile({
        hubUrl: effectiveHub,
        item,
        existingFiles,
        existingFolders,
        modePref
      });

      if (!reused) {
        onUpdateNote((current) => {
          const curFiles = noteFiles(current);
          if (curFiles.some((f) => f.id === file.id)) return current;
          return { ...current, files: [...curFiles, file] };
        });
      }

      const modeText = actualMode === 'offline' ? '离线保存' : '在线网页引用';
      onToast?.(`已导入 [${item.code}] ${item.title}（${modeText}）`);

      if (onInsert) {
        onInsert(file);
        onClose();
      } else {
        setQuery('');
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : '导入失败，请稍后重试');
    } finally {
      setImportingCode(null);
    }
  };

  const handleSubmitCode = (e: React.FormEvent) => {
    e.preventDefault();
    if (enterTarget) {
      void handleImport(enterTarget);
      return;
    }
    if (!query.trim()) return;
    setError(`未找到口令「${query.trim()}」，可点右上角刷新目录或从下方挑选。`);
  };

  const handleSaveHub = (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    try {
      const normalized = normalizeDemoHubUrl(hubDraft);
      onChangeHubUrl(normalized);
      setConfigOpen(false);
      if (normalized === effectiveHub) void load(normalized, true);
    } catch (err) {
      setError(err instanceof Error ? err.message : '演示库地址无效');
    }
  };

  const previewUrl = previewItem ? resolveDemoUrl(effectiveHub, previewItem.path) : '';
  const busy = Boolean(importingCode);

  return (
    <div className="modal-backdrop" onClick={busy ? undefined : onClose}>
      <section
        className="modal-card demo-hub-modal"
        role="dialog"
        aria-modal="true"
        aria-label="口令导入演示动画"
        onClick={(e) => e.stopPropagation()}
        onKeyDown={(e) => {
          if (e.key === 'Escape' && !busy) {
            if (previewItem) setPreviewItem(null);
            else if (configOpen) setConfigOpen(false);
            else onClose();
          }
        }}
      >
        <header className="modal-head">
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, minWidth: 0 }}>
            <div className="demo-hub-mark">
              <Sparkle size={18} weight="duotone" />
            </div>
            <div style={{ minWidth: 0 }}>
              <h2 style={{ margin: 0, fontSize: 16, fontWeight: 700, color: 'var(--text-primary)' }}>
                口令导入演示动画
              </h2>
              <p className="demo-hub-sub">
                <span>{catalog?.siteTitle ?? 'HTML 演示动画静态库'}</span>
                {fromCache && <span className="demo-hub-cache-chip">离线缓存目录</span>}
              </p>
            </div>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
            <button
              type="button"
              className="icon-round-btn"
              disabled={loading || busy}
              onClick={() => void load(effectiveHub, true)}
              title="刷新演示目录（刚上传新动画后点这里）"
              aria-label="刷新演示目录"
            >
              <ArrowClockwise size={16} className={loading ? 'demo-spin' : ''} />
            </button>
            <button
              type="button"
              className="icon-round-btn"
              onClick={() => window.open(effectiveHub, '_blank', 'noopener,noreferrer')}
              title="在新窗口打开演示大厅网页"
              aria-label="打开演示大厅"
            >
              <ArrowSquareOut size={16} />
            </button>
            <button
              type="button"
              className={`icon-round-btn ${configOpen ? 'active' : ''}`}
              onClick={() => setConfigOpen((v) => !v)}
              title="切换 / 配置演示库地址"
              aria-label="配置演示库地址"
            >
              <GearSix size={16} />
            </button>
            <button
              type="button"
              className="icon-round-btn"
              disabled={busy}
              onClick={onClose}
              aria-label="关闭"
            >
              <X size={17} />
            </button>
          </div>
        </header>

        <div className="modal-body demo-hub-body">
          {/* 可展开的演示库地址配置 */}
          {configOpen && (
            <form className="demo-hub-config" onSubmit={handleSaveHub}>
              <label style={{ display: 'flex', flexDirection: 'column', gap: 5, fontSize: 12, fontWeight: 600 }}>
                <span>演示库地址（支持 GitHub Pages 网址，或简写 github:用户名/仓库名）</span>
                <div style={{ display: 'flex', gap: 6 }}>
                  <input
                    value={hubDraft}
                    onChange={(e) => setHubDraft(e.target.value)}
                    placeholder={DEFAULT_DEMO_HUB_URL}
                    style={{ flex: 1 }}
                  />
                  <button type="submit" className="btn-primary" style={{ height: 34, padding: '0 12px', fontSize: 12.5 }}>
                    保存
                  </button>
                  {effectiveHub !== DEFAULT_DEMO_HUB_URL && (
                    <button
                      type="button"
                      className="btn-secondary"
                      style={{ height: 34, padding: '0 10px', fontSize: 12 }}
                      onClick={() => {
                        setHubDraft(DEFAULT_DEMO_HUB_URL);
                        onChangeHubUrl(DEFAULT_DEMO_HUB_URL);
                        setConfigOpen(false);
                      }}
                    >
                      默认库
                    </button>
                  )}
                </div>
              </label>
            </form>
          )}

          {/* 顶部平板大触控口令输入框 */}
          <form className="demo-code-form" onSubmit={handleSubmitCode}>
            <div className="demo-code-input-wrap">
              <MagnifyingGlass size={17} style={{ color: 'var(--text-tertiary)', flexShrink: 0 }} />
              <input
                ref={inputRef}
                autoFocus
                type="text"
                inputMode="text"
                autoCapitalize="off"
                autoCorrect="off"
                spellCheck={false}
                value={query}
                onChange={(e) => {
                  setQuery(e.target.value);
                  if (error) setError('');
                }}
                placeholder="输入演示口令（如 101、fourier），或搜标题…"
                aria-label="输入演示口令或搜索标题"
              />
              {query && (
                <button
                  type="button"
                  className="icon-round-btn"
                  style={{ width: 24, height: 24 }}
                  onClick={() => {
                    setQuery('');
                    inputRef.current?.focus();
                  }}
                  title="清空"
                >
                  <X size={13} />
                </button>
              )}
            </div>
            <button
              type="submit"
              className="btn-primary demo-code-submit"
              disabled={busy || !query.trim()}
            >
              <CloudArrowDown size={16} weight="bold" />
              <span>{importingCode ? '导入中…' : onInsert ? '导入画布' : '存入空间'}</span>
            </button>
          </form>

          {/* 命中口令即时提示 + 模式切换 */}
          <div className="demo-hub-toolbar">
            {enterTarget ? (
              <div className="demo-match-banner">
                <CheckCircle size={15} weight="fill" />
                <span>
                  已匹配 <strong>{enterTarget.code}</strong> · {enterTarget.title}（按回车直接导入）
                </span>
              </div>
            ) : (
              <div className="demo-tags-row">
                {tags.map((tag) => (
                  <button
                    key={tag}
                    type="button"
                    className={`demo-tag-pill ${activeTag === tag ? 'active' : ''}`}
                    onClick={() => setActiveTag(tag)}
                  >
                    {tag}
                  </button>
                ))}
              </div>
            )}

            <div className="seg-capsule demo-mode-seg" title="导入到笔记文件空间的运行模式">
              {(
                [
                  ['auto', '自动'],
                  ['offline', '离线'],
                  ['online', '在线']
                ] as const
              ).map(([m, label]) => (
                <button
                  key={m}
                  type="button"
                  className={modePref === m ? 'active' : ''}
                  onClick={() => setModePref(m)}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          {error && (
            <div className="demo-hub-error" role="alert">
              <span>{error}</span>
              <button
                type="button"
                className="btn-secondary"
                style={{ height: 26, fontSize: 11.5, padding: '0 8px' }}
                onClick={() => setConfigOpen(true)}
              >
                检查库地址
              </button>
            </div>
          )}

          {/* 实时预览抽屉 */}
          {previewItem && (
            <div className="demo-preview-box">
              <div className="demo-preview-head">
                <span className="demo-code-badge">{previewItem.code}</span>
                <strong style={{ fontSize: 13, flex: 1, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                  {previewItem.title}
                </strong>
                <button
                  type="button"
                  className="btn-primary"
                  style={{ height: 28, fontSize: 12, padding: '0 10px' }}
                  disabled={busy}
                  onClick={() => void handleImport(previewItem)}
                >
                  {importingCode === previewItem.code ? '导入中…' : onInsert ? '就用这个 · 导入画布' : '存入文件空间'}
                </button>
                <button
                  type="button"
                  className="icon-round-btn"
                  style={{ width: 28, height: 28 }}
                  onClick={() => setPreviewItem(null)}
                  title="收起预览"
                >
                  <X size={14} />
                </button>
              </div>
              <iframe
                title={`预览：${previewItem.title}`}
                src={previewUrl}
                sandbox={webLinkSandbox(previewUrl)}
                referrerPolicy="no-referrer-when-downgrade"
                style={{ width: '100%', height: 250, border: 0, display: 'block', background: '#fff' }}
              />
            </div>
          )}

          {/* 演示卡片列表 */}
          <div className="demo-hub-list">
            {loading && items.length === 0 ? (
              <div className="demo-hub-empty">正在从演示库获取目录…</div>
            ) : filtered.length === 0 ? (
              <div className="demo-hub-empty">
                {items.length === 0
                  ? '演示库里还没有条目，把 .html 上传到仓库的 demos/ 目录即可自动出现。'
                  : '没有匹配的演示动画，试试清空搜索词或切换标签。'}
              </div>
            ) : (
              filtered.map((item) => {
                const isMatched = exactMatch?.code === item.code;
                const actualMode = modePref === 'auto' ? item.mode : modePref;
                const isImporting = importingCode === item.code;
                return (
                  <article
                    key={`${item.code}:${item.path}`}
                    className={`demo-item-card ${isMatched ? 'is-matched' : ''}`}
                  >
                    <div className="demo-item-head">
                      <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                        <span className="demo-code-badge">{item.code}</span>
                        {(item.aliases ?? []).slice(0, 2).map((alias) => (
                          <span key={alias} className="demo-alias-chip">
                            {alias}
                          </span>
                        ))}
                      </div>
                      <span className={`demo-mode-pill ${actualMode}`}>
                        {actualMode === 'offline' ? <HardDrive size={11} /> : <Globe size={11} />}
                        <span>{actualMode === 'offline' ? '离线 HTML' : '在线静态页'}</span>
                      </span>
                    </div>

                    <div className="demo-item-title">{item.title}</div>
                    {item.description && <div className="demo-item-desc">{item.description}</div>}

                    <div className="demo-item-foot">
                      <div className="demo-item-tags">
                        {(item.tags ?? []).map((t) => (
                          <span key={t}>#{t}</span>
                        ))}
                      </div>
                      <div className="demo-item-actions">
                        <button
                          type="button"
                          className="btn-secondary"
                          style={{ height: 30, fontSize: 12, padding: '0 10px' }}
                          disabled={busy}
                          onClick={() => setPreviewItem((cur) => (cur?.code === item.code ? null : item))}
                        >
                          <Eye size={14} />
                          <span>{previewItem?.code === item.code ? '收起' : '预览'}</span>
                        </button>
                        <button
                          type="button"
                          className="btn-primary"
                          style={{ height: 30, fontSize: 12, padding: '0 12px' }}
                          disabled={busy}
                          onClick={() => void handleImport(item)}
                        >
                          <CloudArrowDown size={14} />
                          <span>{isImporting ? '导入中…' : onInsert ? '导入画布' : '存入空间'}</span>
                        </button>
                      </div>
                    </div>
                  </article>
                );
              })
            )}
          </div>
        </div>
      </section>
    </div>
  );
}
