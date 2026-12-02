import type { NoteFile, NoteItem } from '../types';

export function isHtmlFile(file: NoteFile): boolean {
  return file.type === 'text/html' || /\.html?$/i.test(file.path);
}

export function noteUsesHtmlFile(note: NoteItem, fileId: string): boolean {
  return [
    ...(note.mapDoc?.mediaItems ?? []),
    ...(note.inkDoc?.pages.flatMap((page) => page.media ?? []) ?? []),
    ...(note.docDoc?.htmlCards ?? [])
  ].some((card) => card.kind === 'html' && card.src === fileId);
}

export function noteFilePath(input: string): string {
  const parts = input.trim().replace(/\\/g, '/').split('/').map((part) => part.trim());
  if (parts.some((part) => !part || part === '.' || part === '..' || /[\x00-\x1f]/.test(part))) {
    throw new Error('文件路径无效，请使用文件夹名/文件名。');
  }
  return parts.join('/');
}

export function uniqueNoteFilePath(path: string, files: { path: string }[]): string {
  const occupied = new Set(files.map((file) => file.path));
  if (!occupied.has(path)) return path;
  const dot = path.lastIndexOf('.');
  const split = dot > path.lastIndexOf('/') + 1 ? dot : path.length;
  let attempt = 2;
  while (occupied.has(`${path.slice(0, split)} (${attempt})${path.slice(split)}`)) attempt++;
  return `${path.slice(0, split)} (${attempt})${path.slice(split)}`;
}

export function noteFileFolders(note: NoteItem, files = noteFiles(note)): string[] {
  const folders = new Set<string>();
  const add = (path: string) => {
    for (let i = path.length; i > 0; i = path.lastIndexOf('/', i - 1)) {
      folders.add(path.slice(0, i));
    }
  };
  (note.fileFolders ?? []).forEach(add);
  for (const { path } of files) add(path.slice(0, Math.max(0, path.lastIndexOf('/'))));
  return [...folders].sort((a, b) => a.localeCompare(b, 'zh-CN'));
}

export function updateNoteMedia(note: NoteItem, replace: (src: string, kind: string, label?: string) => string): NoteItem {
  const media = <T extends { src: string; kind: string; caption?: string }>(item: T): T => {
    if (item.kind === 'html') return item;
    const src = replace(item.src, item.kind, item.caption);
    return src === item.src ? item : { ...item, src };
  };
  const mapDoc = note.mapDoc && {
    ...note.mapDoc,
    mediaItems: note.mapDoc.mediaItems?.map(media),
    nodes: note.mapDoc.nodes.map((node) => {
      const imageUrl = node.imageUrl && replace(node.imageUrl, 'image', node.title);
      const videoUrl = node.videoUrl && replace(node.videoUrl, 'video', node.title);
      return imageUrl === node.imageUrl && videoUrl === node.videoUrl ? node : { ...node, imageUrl, videoUrl };
    })
  };
  const inkDoc = note.inkDoc && {
    ...note.inkDoc,
    pages: note.inkDoc.pages.map((page) => ({ ...page, media: page.media?.map(media) }))
  };
  const docDoc = note.docDoc && {
    ...note.docDoc,
    blocks: note.docDoc.blocks.map((block) => {
      if (block.type !== 'image' && block.type !== 'video' && block.type !== 'audio') return block;
      const src = replace(block.src, block.type, block.type === 'audio' ? block.title : block.caption);
      return src === block.src ? block : { ...block, src };
    })
  };
  return { ...note, mapDoc, inkDoc, docDoc };
}

export function noteFiles(note: NoteItem): NoteFile[] {
  const files = [...(note.files ?? [])];
  const seen = new Set(files.map((file) => file.src));
  updateNoteMedia(note, (src, kind, label) => {
    if (!src.startsWith('idb://') || seen.has(src)) return src;
    seen.add(src);
    const ext = kind === 'video' ? 'mp4' : kind === 'audio' ? 'webm' : 'png';
    const name = label?.replace(/[\\/\x00-\x1f]/g, '_').trim() || src.slice(6);
    files.push({
      id: `legacy:${src}`, src, type: `${kind}/${ext}`,
      path: uniqueNoteFilePath(`已插入媒体/${name}.${ext}`, files)
    });
    return src;
  });
  return files;
}
