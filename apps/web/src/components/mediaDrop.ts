import type { DragEvent } from 'react';
import { saveMediaBlob } from '../store/storage';
import type { MediaInsertResult } from './MediaInsertModal';

export function mediaDrop(onInsert: (items: MediaInsertResult[]) => void, allowAudio = false) {
  return {
    onDragOver: (event: DragEvent) => {
      if (!event.dataTransfer.types.includes('Files')) return;
      event.preventDefault();
      event.dataTransfer.dropEffect = 'copy';
    },
    onDrop: (event: DragEvent) => {
      if (!event.dataTransfer.types.includes('Files')) return;
      event.preventDefault();
      event.stopPropagation();
      const files = Array.from(event.dataTransfer.files).flatMap((file): { file: File; kind: MediaInsertResult['kind'] }[] => {
        const kind = file.type.split('/')[0];
        return kind === 'image' || kind === 'video' || (allowAudio && kind === 'audio') ? [{ file, kind }] : [];
      });
      if (!files.length) {
        window.alert(allowAudio ? '请拖入图片、视频或音频文件。' : '请拖入图片或视频文件。');
        return;
      }
      void Promise.all(files.map(async ({ file, kind }): Promise<MediaInsertResult> => ({
        kind,
        src: await saveMediaBlob(file),
        caption: file.name.replace(/\.[^.]+$/, '')
      }))).then(onInsert).catch(() => window.alert('无法保存拖入的媒体文件。'));
    }
  };
}
