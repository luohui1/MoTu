import { useEffect, useRef, useState, type ReactNode } from 'react';
import {
  ArrowSquareOut, CaretRight, Code, File as FileIcon, Folder, FolderSimplePlus, Function as FunctionIcon,
  Globe, Image, PencilSimple, Plus, Sparkle, Stack, Swap, Trash, UploadSimple, Video, WaveSine, X
} from '@phosphor-icons/react';
import type { NoteFile, NoteItem } from '../types';
import { isHtmlFile, noteFileFolders, noteFilePath, noteFiles, noteUsesHtmlFile, uniqueNoteFilePath, updateNoteMedia } from '../store/noteFiles';
import { loadMediaBlob, saveMediaBlob, uid } from '../store/storage';
import { addHtmlTemplate, HTML_TEMPLATE_NAMES, prepareHtmlTemplate, type HtmlTemplateKind } from '../store/htmlTemplates';
import { htmlFileDependencies } from '../store/htmlPreview';
import { isWebLinkFile, normalizeWebUrl, readWebLinkUrl, saveWebLink, suggestWebLinkName, WEB_LINK_TYPE } from '../store/webLink';
import './NoteFilesDialog.css';

interface NoteFilesDialogProps {
  note: NoteItem;
  onUpdate: (update: (current: NoteItem) => NoteItem, relink?: boolean, obsolete?: string[]) => void;
  onInsert?: (file: NoteFile) => void;
  onOpenDemoHub?: () => void;
  onClose: () => void;
}

type TreeItem = { kind: 'folder'; path: string } | { kind: 'file'; path: string; file: NoteFile };
type PathAction = { kind: 'folder' } | { kind: 'rename' | 'move'; item: TreeItem };
const templates = [
  { kind: 'function', icon: FunctionIcon, description: '绘制曲线，调节函数参数' },
  { kind: 'wave', icon: WaveSine, description: '切换振型，观察驻波变化' },
  { kind: 'image', icon: Image, description: '把本地图片嵌入 HTML' },
  { kind: 'video', icon: Video, description: '用 HTML 播放本地视频' }
] as const;

const parentPath = (path: string) => path.slice(0, Math.max(0, path.lastIndexOf('/')));
const basename = (path: string) => path.slice(path.lastIndexOf('/') + 1);
const within = (path: string, folder: string) => path === folder || path.startsWith(folder + '/');
const join = (dir: string, name: string) => dir ? `${dir}/${name}` : name;
const containsFile = (item: TreeItem, file: NoteFile) =>
  item.kind === 'folder' ? file.path.startsWith(item.path + '/') : file.id === item.file.id;

function fileIcon(file: NoteFile) {
  if (isWebLinkFile(file)) return Globe;
  if (isHtmlFile(file)) return Code;
  if (file.type.startsWith('image/')) return Image;
  if (file.type.startsWith('video/')) return Video;
  return FileIcon;
}

export function NoteFilesDialog({ note, onUpdate, onInsert, onOpenDemoHub, onClose }: NoteFilesDialogProps) {
  const uploadInput = useRef<HTMLInputElement>(null);
  const mediaInputs = useRef<Partial<Record<'image' | 'video', HTMLInputElement | null>>>({});
  const [directory, setDirectory] = useState('');
  const [closedFolders, setClosedFolders] = useState<Set<string>>(new Set());
  const [busy, setBusy] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [error, setError] = useState('');
  const [missing, setMissing] = useState<Set<string>>(new Set());
  const [lastTemplateId, setLastTemplateId] = useState('');
  const [pathAction, setPathAction] = useState<PathAction | null>(null);
  const [pathValue, setPathValue] = useState('');
  const [editing, setEditing] = useState<{
    id?: string; path: string; html: string; original: { path: string; html: string };
  } | null>(null);
  /** 添加 / 编辑在线静态网页链接（GitHub Pages、Vercel、Netlify 等） */
  const [linkForm, setLinkForm] = useState<{ id?: string; name: string; url: string } | null>(null);
  const files = noteFiles(note);
  const folders = noteFileFolders(note, files);
  const currentDirectory = folders.includes(directory) ? directory : '';
  const sources = JSON.stringify(files.map((file) => file.src));
  const lastTemplate = files.find((file) => file.id === lastTemplateId);

  useEffect(() => {
    let cancelled = false;
    void Promise.all((JSON.parse(sources) as string[]).map(async (src) => await loadMediaBlob(src) ? null : src))
      .then((list) => { if (!cancelled) setMissing(new Set(list.filter((src): src is string => src !== null))); });
    return () => { cancelled = true; };
  }, [sources]);

  const run = async (action: () => void | Promise<void>) => {
    if (busy) return;
    setBusy(true);
    setError('');
    try {
      await action();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : '文件操作失败，请重试。');
    } finally {
      setBusy(false);
    }
  };

  const add = (uploads: File[]) => run(async () => {
    if (!uploads.length) return;
    const pending = await Promise.all(uploads.map(async (file): Promise<NoteFile> => ({
      id: uid('file'),
      path: noteFilePath(join(currentDirectory, file.name)),
      type: file.type,
      src: await saveMediaBlob(file, true)
    })));
    onUpdate((current) => {
      const files = noteFiles(current);
      const occupied = [...files, ...noteFileFolders(current, files).map((path) => ({ path }))];
      for (const file of pending) {
        const entry = { ...file, path: uniqueNoteFilePath(file.path, occupied) };
        files.push(entry);
        occupied.push(entry);
      }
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

  const describeDependencies = async (changed: NoteFile[], includeMovedEntries = false) => {
    const paths = new Set(changed.map((file) => file.path));
    const entries = files.filter((file) => isHtmlFile(file) && (includeMovedEntries || !paths.has(file.path)));
    const affected = await Promise.all(entries.map(async (entry) => {
      if (missing.has(entry.src)) return null;
      const dependencies = await htmlFileDependencies(entry, files);
      return (dependencies.size && paths.has(entry.path) || [...dependencies].some((path) => paths.has(path))) ? entry.path : null;
    }));
    const affectedPaths = affected.filter(Boolean);
    return affectedPaths.length ? `\n以下 HTML 文件的相对路径引用可能失效：\n${affectedPaths.join('\n')}` : '';
  };

  const remove = (item: TreeItem) => run(async () => {
    const removed = files.filter((file) => containsFile(item, file));
    const sources = new Set(removed.map((file) => file.src));
    let referenced = false;
    updateNoteMedia(note, (src) => {
      if (sources.has(src)) referenced = true;
      return src;
    });
    if (referenced || removed.some((file) => noteUsesHtmlFile(note, file.id))) {
      throw new Error('所选内容仍被卡片或正文引用，请先移除相关卡片或正文。');
    }
    const detail = item.kind === 'folder' && removed.length ? `及其中的 ${removed.length} 个文件` : '';
    if (!window.confirm(`从此笔记移除「${item.path}」${detail}？${await describeDependencies(removed)}`)) return;
    const removedIds = new Set(removed.map(({ id }) => id));
    onUpdate((current) => {
      const currentFiles = noteFiles(current);
      return {
        ...current,
        files: currentFiles.filter((file) => !removedIds.has(file.id)),
        fileFolders: noteFileFolders(current, currentFiles).filter((path) => item.kind !== 'folder' || !within(path, item.path))
      };
    }, false, removed.filter((file) => !file.id.startsWith('legacy:')).map((file) => file.src));
  });

  const showPathAction = (action: PathAction) => {
    if (editing && (editing.html !== editing.original.html || editing.path !== editing.original.path) &&
      !window.confirm('HTML 有未保存的修改。确定放弃修改？选择取消可返回编辑并保存。')) return;
    setError('');
    setEditing(null);
    setLinkForm(null);
    setPathAction(action);
    setPathValue(action.kind === 'folder' ? '' : action.kind === 'rename' ? basename(action.item.path) : parentPath(action.item.path));
  };

  const startEditing = (path: string, html: string, id?: string) => {
    setPathAction(null);
    setLinkForm(null);
    setEditing({ id, path, html, original: { path, html } });
  };

  const savePathAction = () => run(async () => {
    if (!pathAction) return;
    if (pathAction.kind === 'folder') {
      const path = noteFilePath(join(currentDirectory, pathValue));
      if (folders.includes(path) || files.some((file) => file.path === path || within(path, file.path))) {
        throw new Error('目标路径已存在或被文件占用。');
      }
      onUpdate((current) => ({ ...current, fileFolders: [...(current.fileFolders ?? []), path] }));
    } else {
      const { item, kind } = pathAction;
      const name = kind === 'rename' ? noteFilePath(pathValue) : basename(item.path);
      if (name.includes('/')) throw new Error('名称不能包含斜杠。');
      if (item.kind === 'file' && isHtmlFile(item.file) && !/\.html?$/i.test(name)) {
        throw new Error('HTML 文件名需要以 .html 或 .htm 结尾。');
      }
      if (item.kind === 'file' && isWebLinkFile(item.file) && !/\.url$/i.test(name)) {
        throw new Error('网页链接文件名需要以 .url 结尾。');
      }
      const next = join(kind === 'move' ? pathValue : parentPath(item.path), name);
      if (next !== item.path) {
        if (folders.includes(next) || files.some((file) => file.path === next)) throw new Error('目标路径已存在。');
        if (item.kind === 'folder' && within(next, item.path)) throw new Error('不能移动到自己的子文件夹。');
        const moved = files.filter((file) => containsFile(item, file));
        const warning = await describeDependencies(moved, true);
        if (warning && !window.confirm(`更改「${item.path}」的路径？${warning}`)) return;
        const rebase = (path: string) => next + path.slice(item.path.length);
        const rebaseFolder = (path: string) => item.kind === 'folder' && within(path, item.path) ? rebase(path) : path;
        onUpdate((current) => {
          const files = noteFiles(current);
          return {
            ...current,
            files: files.map((file) => containsFile(item, file) ? { ...file, path: rebase(file.path) } : file),
            fileFolders: noteFileFolders(current, files).map(rebaseFolder)
          };
        });
        if (item.kind === 'folder') setDirectory(rebaseFolder);
      }
    }
    setPathAction(null);
  });

  const editHtml = (file: NoteFile) => run(async () => {
    const blob = await loadMediaBlob(file.src);
    if (!blob) throw new Error('HTML 入口附件缺失，请重新关联。');
    startEditing(file.path, await blob.text(), file.id);
  });

  const saveHtml = () => run(async () => {
    if (!editing) return;
    const path = noteFilePath(editing.path);
    if (!/\.html?$/i.test(path)) throw new Error('HTML 文件名需要以 .html 或 .htm 结尾。');
    const previous = files.find((entry) => entry.id === editing.id);
    if (previous?.path !== path && (folders.includes(path) || files.some((file) => file.id !== editing.id && within(path, file.path)))) {
      throw new Error('目标路径已存在或被文件占用。');
    }
    const src = await saveMediaBlob(new Blob([editing.html], { type: 'text/html' }), true);
    const file = { id: editing.id ?? uid('file'), path, type: 'text/html', src };
    onUpdate((current) => ({
      ...current,
      files: [...noteFiles(current).filter((entry) => entry.id !== file.id), file]
    }), false, previous && !previous.id.startsWith('legacy:') ? [previous.src] : []);
    setEditing(null);
  });

  const startLink = (file?: NoteFile) => run(async () => {
    setPathAction(null);
    setEditing(null);
    if (!file) {
      setLinkForm({ name: '', url: '' });
      return;
    }
    setLinkForm({ id: file.id, name: basename(file.path).replace(/\.url$/i, ''), url: (await readWebLinkUrl(file)) ?? '' });
  });

  const saveLink = () => run(async () => {
    if (!linkForm) return;
    const url = normalizeWebUrl(linkForm.url);
    const previous = files.find((entry) => entry.id === linkForm.id);
    const rawName = (linkForm.name.trim() || suggestWebLinkName(url)).replace(/\.url$/i, '');
    if (rawName.includes('/')) throw new Error('名称不能包含斜杠。');
    const path = previous ? previous.path : noteFilePath(join(currentDirectory, `${rawName}.url`));
    const src = await saveWebLink(url);
    const file: NoteFile = { id: previous?.id ?? uid('file'), path, type: WEB_LINK_TYPE, src };
    onUpdate((current) => {
      const currentFiles = noteFiles(current).filter((entry) => entry.id !== file.id);
      const occupied = [...currentFiles, ...noteFileFolders(current, currentFiles).map((p) => ({ path: p }))];
      const entry = previous ? file : { ...file, path: uniqueNoteFilePath(file.path, occupied) };
      return { ...current, files: [...currentFiles, entry] };
    }, false, previous && !previous.id.startsWith('legacy:') ? [previous.src] : []);
    setLinkForm(null);
  });

  const openLink = (file: NoteFile) => run(async () => {
    const url = await readWebLinkUrl(file);
    if (!url) throw new Error('网页链接无效，请重新编辑。');
    window.open(url, '_blank', 'noopener,noreferrer');
  });

  const addTemplate = (kind: HtmlTemplateKind, media?: File) => run(async () => {
    const template = await prepareHtmlTemplate(kind, media);
    onUpdate((current) => {
      const files = noteFiles(current);
      return { ...current, files: addHtmlTemplate(files, template, kind, noteFileFolders(current, files)) };
    });
    setLastTemplateId(template[0].id);
  });

  const actions = (item: TreeItem) => (
    <>
      <button type="button" className="icon-round-btn" disabled={busy} onClick={() => showPathAction({ kind: 'rename', item })}
        title="重命名" aria-label={`重命名 ${item.path}`}><PencilSimple size={16} /></button>
      <button type="button" className="icon-round-btn" disabled={busy} onClick={() => showPathAction({ kind: 'move', item })}
        title="移动" aria-label={`移动 ${item.path}`}><Swap size={16} /></button>
      <button type="button" className="icon-round-btn note-files-delete" disabled={busy} onClick={() => void remove(item)}
        title="删除" aria-label={`删除 ${item.path}`}><Trash size={16} /></button>
    </>
  );

  const tree = new Map<string, TreeItem[]>();
  const addToTree = (item: TreeItem) => {
    const parent = parentPath(item.path);
    const items = tree.get(parent) ?? [];
    items.push(item);
    tree.set(parent, items);
  };
  folders.forEach((path) => addToTree({ kind: 'folder', path }));
  [...files].sort((a, b) => a.path.localeCompare(b.path, 'zh-CN'))
    .forEach((file) => addToTree({ kind: 'file', path: file.path, file }));

  const renderTree = (parent: string): ReactNode => {
    const items = tree.get(parent);
    if (!items?.length) return null;
    return (
      <ul className="note-files-tree">
        {items.map((item) => {
          const { path } = item;
          if (item.kind === 'folder') {
            const open = !closedFolders.has(path);
            return (
              <li key={`folder:${path}`}>
                <div className="note-files-row">
                  <button type="button" className="note-files-name note-files-folder" aria-expanded={open} title={path}
                    onClick={() => setClosedFolders((old) => {
                      const next = new Set(old);
                      if (open) next.add(path);
                      else next.delete(path);
                      return next;
                    })}>
                    <CaretRight size={12} className={open ? 'is-open' : ''} /><Folder size={18} weight="duotone" /> <span>{basename(path)}</span>
                  </button>
                  <div className="note-files-row-actions">{actions(item)}</div>
                </div>
                {open && renderTree(path)}
              </li>
            );
          }
          const { file } = item;
          const Icon = fileIcon(file);
          const unavailable = missing.has(file.src);
          return (
            <li key={file.id} className="note-files-row">
              <div className="note-files-name" title={file.path}>
                <Icon size={17} weight="duotone" /><span>{basename(path)}</span>
              </div>
              <div className="note-files-row-actions">
                {isWebLinkFile(file) && !unavailable && <>
                  <button type="button" className="icon-round-btn" disabled={busy} onClick={() => void openLink(file)}
                    title="在新窗口打开" aria-label={`在新窗口打开 ${path}`}><ArrowSquareOut size={16} /></button>
                  <button type="button" className="btn-secondary" disabled={busy} onClick={() => void startLink(file)}>编辑</button>
                  {onInsert && <button type="button" className="btn-secondary note-files-insert" disabled={busy}
                    onClick={() => onInsert(file)}>插入画布</button>}
                </>}
                {isHtmlFile(file) && !unavailable && <>
                  <button type="button" className="btn-secondary" disabled={busy} onClick={() => void editHtml(file)}>编辑</button>
                  {onInsert && <button type="button" className="btn-secondary note-files-insert" disabled={busy}
                    onClick={() => onInsert(file)}>插入画布</button>}
                </>}
                {unavailable && <label className="btn-secondary note-files-relink">
                  附件缺失，重新关联
                  <input type="file" disabled={busy} aria-label={`重新关联 ${path}`} onChange={(e) => {
                    const replacement = e.currentTarget.files?.[0];
                    e.currentTarget.value = '';
                    if (replacement) void relink(file, replacement);
                  }} />
                </label>}
                {actions(item)}
              </div>
            </li>
          );
        })}
      </ul>
    );
  };

  const pathTitle = pathAction?.kind === 'folder' ? '新建文件夹' : pathAction?.kind === 'rename' ? '重命名' : '移动到';

  return (
    <div className="modal-backdrop" onClick={busy ? undefined : onClose}>
      <section className="modal-card note-files-dialog" role="dialog" aria-modal="true" aria-label="笔记文件空间"
        onClick={(e) => e.stopPropagation()} onKeyDown={(e) => {
          if (e.key === 'Escape' && !busy) {
            if (editing || pathAction || linkForm) { setEditing(null); setPathAction(null); setLinkForm(null); }
            else onClose();
          }
        }}>
        <header className="modal-head">
          <div><h2>笔记文件空间</h2><p>{note.title || '无标题笔记'} · 仅存于此笔记</p></div>
          <button className="icon-round-btn" type="button" autoFocus disabled={busy} onClick={onClose}
            aria-label="关闭文件空间"><X size={17} /></button>
        </header>
        <div className="modal-body">
          <div className={`note-files-drop${dragging ? ' is-dragging' : ''}`}
            onDragOver={(e) => {
              if (!busy && e.dataTransfer.types.includes('Files')) {
                e.preventDefault();
                e.dataTransfer.dropEffect = 'copy';
                setDragging(true);
              }
            }}
            onDragLeave={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setDragging(false); }}
            onDrop={(e) => {
              e.preventDefault();
              setDragging(false);
              if (!busy) void add(Array.from(e.dataTransfer.files));
            }}>
            <div className="note-files-toolbar">
              <button type="button" className="btn-primary" disabled={busy} onClick={() => uploadInput.current?.click()}>
                <UploadSimple size={16} />上传文件
              </button>
              <input ref={uploadInput} hidden type="file" multiple onChange={(e) => {
                const uploads = Array.from(e.currentTarget.files ?? []);
                e.currentTarget.value = '';
                void add(uploads);
              }} />
              <button type="button" className="btn-secondary" disabled={busy}
                onClick={() => startEditing(join(currentDirectory, 'index.html'), '<h1>HTML 容器</h1>\n')}>
                <Plus size={16} />新建 HTML
              </button>
              <button type="button" className="btn-secondary" disabled={busy}
                title="引用 GitHub Pages、Vercel、Netlify 等在线静态网页"
                onClick={() => void startLink()}>
                <Globe size={16} />添加网页链接
              </button>
              {onOpenDemoHub && (
                <button type="button" className="btn-secondary" disabled={busy}
                  title="输入短口令一键导入演示动画库里的互动 HTML"
                  onClick={onOpenDemoHub}>
                  <Sparkle size={16} weight="duotone" />口令导入演示
                </button>
              )}
              <button type="button" className="btn-secondary" disabled={busy}
                onClick={() => showPathAction({ kind: 'folder' })}><FolderSimplePlus size={16} />新建文件夹</button>
            </div>
            <div className="note-files-drop-caption">
              <span>也可将 HTML、图片、视频等文件拖到这里；在线静态网页可用「添加网页链接」引用</span>
              <label>目标目录 <select value={currentDirectory} disabled={busy} onChange={(e) => setDirectory(e.target.value)}>
                <option value="">根目录</option>
                {folders.map((path) => <option key={path} value={path}>{path}</option>)}
              </select></label>
            </div>
          </div>
          <section aria-label="HTML 模板">
            <h3>从 HTML 模板新建</h3>
            <div className="note-files-templates">
              {templates.map(({ kind, icon: Icon, description }) => (
                <div key={kind}>
                  <button type="button" className="note-files-template" disabled={busy} onClick={() => {
                    if (kind === 'image' || kind === 'video') mediaInputs.current[kind]?.click();
                    else void addTemplate(kind);
                  }}>
                    <Icon size={22} weight="duotone" />
                    <strong>{HTML_TEMPLATE_NAMES[kind]}</strong><span>{description}</span>
                  </button>
                  {(kind === 'image' || kind === 'video') && <input ref={(input) => { mediaInputs.current[kind] = input; }}
                    type="file" hidden aria-label={`${HTML_TEMPLATE_NAMES[kind]}模板附件`} accept={`${kind}/*`} onChange={(e) => {
                      const file = e.currentTarget.files?.[0];
                      e.currentTarget.value = '';
                      if (file) void addTemplate(kind, file);
                    }} />}
                </div>
              ))}
            </div>
            {lastTemplate && <div className="note-files-result" role="status">
              <span>已创建 <strong>{lastTemplate.path}</strong></span>
              {onInsert && <button type="button" className="btn-primary" disabled={busy} onClick={() => onInsert(lastTemplate)}>插入画布</button>}
            </div>}
          </section>
          {error && <p className="note-files-error" role="alert">{error}</p>}
          {pathAction && (
            <form className="note-files-form" onSubmit={(e) => { e.preventDefault(); void savePathAction(); }}>
              <label>{pathTitle}{pathAction.kind === 'move'
                ? <select autoFocus value={pathValue} onChange={(e) => setPathValue(e.target.value)}>
                  <option value="">根目录</option>
                  {folders.filter((path) => pathAction.item.kind !== 'folder' || !within(path, pathAction.item.path))
                    .map((path) => <option key={path} value={path}>{path}</option>)}
                </select>
                : <input autoFocus required value={pathValue} onChange={(e) => setPathValue(e.target.value)} />}</label>
              <div className="note-files-toolbar">
                <button type="submit" className="btn-primary" disabled={busy}>{pathAction.kind === 'folder' ? '创建' : '保存'}</button>
                <button type="button" className="btn-secondary" onClick={() => setPathAction(null)}>取消</button>
              </div>
            </form>
          )}
          {linkForm && (
            <form className="note-files-form" onSubmit={(e) => { e.preventDefault(); void saveLink(); }}>
              <label>网页地址
                <input autoFocus required value={linkForm.url} placeholder="https://yourname.github.io/notes/demo.html"
                  onChange={(e) => setLinkForm({ ...linkForm, url: e.target.value })} />
              </label>
              <label>名称（选填，保存为 .url 文件）
                <input value={linkForm.name} readOnly={!!linkForm.id} placeholder="留空则按网址自动命名"
                  onChange={(e) => setLinkForm({ ...linkForm, name: e.target.value })} />
              </label>
              <p className="note-files-hint">
                适合引用放在 GitHub Pages、Vercel、Netlify 等处的静态 HTML。插入画布后点「交互」即可操作网页；
                个别网站禁止被嵌入会显示空白，可用「新窗口」打开。
              </p>
              <div className="note-files-toolbar">
                <button type="submit" className="btn-primary" disabled={busy}>{linkForm.id ? '保存链接' : '添加链接'}</button>
                <button type="button" className="btn-secondary" onClick={() => setLinkForm(null)}>取消</button>
              </div>
            </form>
          )}
          {editing && (
            <form className="note-files-form" onSubmit={(e) => { e.preventDefault(); void saveHtml(); }}>
              <label>HTML 文件路径 <input autoFocus required value={editing.path} readOnly={!!editing.id}
                onChange={(e) => setEditing({ ...editing, path: e.target.value })} /></label>
              <textarea className="doc-code-textarea" aria-label="HTML 源码" spellCheck={false} rows={10} value={editing.html}
                onChange={(e) => setEditing({ ...editing, html: e.target.value })} />
              <div className="note-files-toolbar">
                <button type="submit" className="btn-primary" disabled={busy}>保存 HTML</button>
                <button type="button" className="btn-secondary" onClick={() => setEditing(null)}>取消编辑</button>
              </div>
            </form>
          )}
          <section aria-label="文件清单">
            <div className="note-files-list-heading"><h3>全部文件</h3><span>{files.length} 个文件</span></div>
            {tree.size ? renderTree('') : <div className="note-files-empty">
              <Stack size={28} weight="duotone" />
              <strong>还没有文件</strong>
              <span>上传素材或从模板开始，让这篇笔记拥有自己的文件。</span>
            </div>}
          </section>
        </div>
      </section>
    </div>
  );
}
