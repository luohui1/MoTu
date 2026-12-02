import React, { useEffect, useRef, useState } from 'react';
import { motion } from 'motion/react';
import {
  Check,
  Image as ImageIcon,
  Link as LinkIcon,
  Microphone,
  SpeakerHigh,
  UploadSimple,
  VideoCamera,
  X
} from '@phosphor-icons/react';
import { saveMediaBlob } from '../store/storage';
import { SmartAudioPlayer, SmartImage, SmartVideoPlayer } from './MediaRenderer';

export type MediaModalMode = 'image' | 'video' | 'audio' | 'any';

export interface MediaInsertResult {
  kind: 'image' | 'video' | 'audio';
  src: string;
  caption?: string;
}

interface MediaInsertModalProps {
  open: boolean;
  mode: MediaModalMode;
  title?: string;
  onClose: () => void;
  onConfirm: (result: MediaInsertResult) => void;
}

export const MediaInsertModal: React.FC<MediaInsertModalProps> = ({
  open,
  mode,
  title,
  onClose,
  onConfirm
}) => {
  const [kind, setKind] = useState<'image' | 'video' | 'audio'>(mode === 'any' ? 'image' : mode);
  const [src, setSrc] = useState('');
  const [caption, setCaption] = useState('');
  const [urlInput, setUrlInput] = useState('');
  const [busyMsg, setBusyMsg] = useState('');
  const [recording, setRecording] = useState(false);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const recChunksRef = useRef<BlobPart[]>([]);

  useEffect(() => {
    if (open) {
      setKind(mode === 'any' ? 'image' : mode);
      setSrc('');
      setCaption('');
      setUrlInput('');
      setBusyMsg('');
      setRecording(false);
    }
  }, [open, mode]);

  if (!open) return null;

  const acceptAttr =
    kind === 'image' ? 'image/*' : kind === 'video' ? 'video/*' : 'audio/*';

  const handleFile = async (file: File) => {
    setBusyMsg('正在存入本地媒体库...');
    try {
      const idbUrl = await saveMediaBlob(file);
      setSrc(idbUrl);
      if (!caption) setCaption(file.name.replace(/\.[^.]+$/, ''));
      setBusyMsg(`已就绪：${file.name}`);
    } catch (e) {
      setBusyMsg(e instanceof Error ? e.message : '保存文件失败');
    }
  };

  const handleToggleRecord = async () => {
    if (recording && recorderRef.current) {
      recorderRef.current.stop();
      setRecording(false);
      return;
    }
    try {
      if (!navigator.mediaDevices?.getUserMedia) {
        setBusyMsg('当前环境无可用麦克风设备，可改传本地音频文件');
        return;
      }
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const rec = new MediaRecorder(stream);
      recChunksRef.current = [];
      rec.ondataavailable = (ev) => {
        if (ev.data.size > 0) recChunksRef.current.push(ev.data);
      };
      rec.onstop = async () => {
        stream.getTracks().forEach((t) => t.stop());
        const blob = new Blob(recChunksRef.current, { type: 'audio/webm' });
        const idbUrl = await saveMediaBlob(blob);
        setSrc(idbUrl);
        if (!caption) setCaption(`课堂语音批注 (${new Date().toLocaleTimeString().slice(0, 5)})`);
        setBusyMsg('现场录音已存入笔记');
      };
      recorderRef.current = rec;
      rec.start();
      setRecording(true);
      setBusyMsg('正在录音，再次点击停止...');
    } catch {
      setBusyMsg('麦克风授权未开启，可改传本地 MP3 / WAV 或粘贴音频链接');
    }
  };

  return (
    <motion.div
      className="modal-backdrop"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      transition={{ duration: 0.16 }}
      onClick={onClose}
    >
      <motion.div
        className="modal-card"
        style={{ maxWidth: 580 }}
        initial={{ opacity: 0, scale: 0.96, y: 12 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        transition={{ type: 'spring', stiffness: 420, damping: 32 }}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="modal-head">
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <div className="desk-brand-mark" style={{ width: 32, height: 32, borderRadius: 10 }}>
              {kind === 'video' ? (
                <VideoCamera size={17} weight="duotone" />
              ) : kind === 'audio' ? (
                <SpeakerHigh size={17} weight="duotone" />
              ) : (
                <ImageIcon size={17} weight="duotone" />
              )}
            </div>
            <div>
              <div style={{ fontSize: 15, fontWeight: 700 }}>{title ?? '插入图片、视频或语音素材'}</div>
              <div style={{ fontSize: 11.5, color: 'var(--text-tertiary)' }}>
                支持本地大文件持久化缓存（IndexedDB）、B站 / YouTube 或直链嵌入
              </div>
            </div>
          </div>
          <button type="button" className="icon-round-btn" onClick={onClose} aria-label="关闭">
            <X size={17} />
          </button>
        </div>

        <div className="modal-body" style={{ gap: 14 }}>
          {mode === 'any' && (
            <div className="seg-capsule" style={{ alignSelf: 'flex-start' }}>
              <button
                type="button"
                className={kind === 'image' ? 'active' : ''}
                onClick={() => {
                  setKind('image');
                  setSrc('');
                }}
              >
                插入图片
              </button>
              <button
                type="button"
                className={kind === 'video' ? 'active' : ''}
                onClick={() => {
                  setKind('video');
                  setSrc('');
                }}
              >
                插入视频
              </button>
              <button
                type="button"
                className={kind === 'audio' ? 'active' : ''}
                onClick={() => {
                  setKind('audio');
                  setSrc('');
                }}
              >
                语音音频
              </button>
            </div>
          )}

          {/* 本地上传 */}
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center' }}>
            <button
              type="button"
              className="btn-primary"
              style={{ height: 34, fontSize: 12.5, padding: '0 14px' }}
              onClick={() => fileInputRef.current?.click()}
            >
              <UploadSimple size={15} />
              <span>选择本地{kind === 'video' ? '视频' : kind === 'audio' ? '音频' : '图片'}</span>
            </button>
            <input
              ref={fileInputRef}
              type="file"
              accept={acceptAttr}
              style={{ display: 'none' }}
              onChange={(e) => {
                const f = e.target.files?.[0];
                e.target.value = '';
                if (f) void handleFile(f);
              }}
            />

            {kind === 'audio' && (
              <button
                type="button"
                className={recording ? 'btn-primary' : 'btn-secondary'}
                style={{
                  height: 34,
                  fontSize: 12.5,
                  background: recording ? '#D63E49' : undefined
                }}
                onClick={() => void handleToggleRecord()}
              >
                <Microphone size={15} />
                <span>{recording ? '停止并保存录音' : '麦克风现场录音'}</span>
              </button>
            )}

          </div>

          {/* 链接输入框 */}
          <div style={{ display: 'flex', gap: 8 }}>
            <div
              style={{
                flex: 1,
                display: 'flex',
                alignItems: 'center',
                gap: 6,
                height: 36,
                padding: '0 10px',
                borderRadius: 10,
                border: '1px solid var(--line-strong)',
                background: 'var(--bg-paper)'
              }}
            >
              <LinkIcon size={14} style={{ color: 'var(--text-tertiary)', flexShrink: 0 }} />
              <input
                type="text"
                value={urlInput}
                onChange={(e) => setUrlInput(e.target.value)}
                placeholder={
                  kind === 'video'
                    ? '粘贴 MP4 直链、B站链接 / BV号 或 YouTube 链接...'
                    : kind === 'audio'
                      ? '粘贴 MP3 / M4A 在线音频直链...'
                      : '粘贴图片 URL 或 SVG / DataURL...'
                }
                style={{ flex: 1, fontSize: 12.5, background: 'transparent', color: 'var(--text-primary)' }}
              />
            </div>
            <button
              type="button"
              className="btn-secondary"
              style={{ height: 36, fontSize: 12.5 }}
              disabled={!urlInput.trim()}
              onClick={() => {
                setSrc(urlInput.trim());
                setBusyMsg('已解析在线媒体源');
              }}
            >
              加载预览
            </button>
          </div>

          {busyMsg && <div style={{ fontSize: 12, color: 'var(--accent)', fontWeight: 500 }}>{busyMsg}</div>}

          {/* 实时预览窗 */}
          {src && (
            <div
              style={{
                padding: 10,
                borderRadius: 14,
                background: 'var(--bg-paper)',
                border: '1px solid var(--line-subtle)'
              }}
            >
              {kind === 'image' && (
                <SmartImage
                  src={src}
                  alt={caption || '预览'}
                  style={{ maxHeight: 220, maxWidth: '100%', display: 'block', margin: '0 auto', borderRadius: 10 }}
                />
              )}
              {kind === 'video' && <SmartVideoPlayer src={src} style={{ maxHeight: 230 }} />}
              {kind === 'audio' && <SmartAudioPlayer src={src} title={caption || '语音片段预览'} />}
            </div>
          )}

          {/* 标题 / 说明 */}
          <input
            type="text"
            value={caption}
            onChange={(e) => setCaption(e.target.value)}
            placeholder="补充素材说明或图注（选填）"
            style={{
              height: 36,
              padding: '0 12px',
              borderRadius: 10,
              border: '1px solid var(--line-subtle)',
              background: 'var(--bg-paper)',
              fontSize: 13,
              color: 'var(--text-primary)'
            }}
          />

          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10, paddingTop: 2 }}>
            <button type="button" className="btn-secondary" onClick={onClose}>
              取消
            </button>
            <button
              type="button"
              className="btn-primary"
              disabled={!src}
              onClick={() => {
                onConfirm({ kind, src, caption: caption.trim() || undefined });
                onClose();
              }}
            >
              <Check size={15} />
              <span>确认插入</span>
            </button>
          </div>
        </div>
      </motion.div>
    </motion.div>
  );
};
