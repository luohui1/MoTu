import React, { useEffect, useRef, useState } from 'react';
import { motion } from 'motion/react';
import {
  Check,
  FilmSlate,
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

const SAMPLE_IMAGE_FOURIER =
  'data:image/svg+xml;utf8,' +
  encodeURIComponent(
    `<svg xmlns="http://www.w3.org/2000/svg" width="640" height="340" viewBox="0 0 640 340">
      <rect width="640" height="340" rx="16" fill="#FAF7F0"/>
      <line x1="54" y1="180" x2="600" y2="180" stroke="#C5BDAD" stroke-width="1.5"/>
      <line x1="90" y1="36" x2="90" y2="300" stroke="#C5BDAD" stroke-width="1.5"/>
      <path d="M90 180 C135 55, 190 55, 235 180 C280 305, 335 305, 380 180 C425 55, 480 55, 525 180 C550 245, 575 265, 596 225" fill="none" stroke="#2351C6" stroke-width="3.5" stroke-linecap="round"/>
      <path d="M90 180 Q138 115 186 180 T282 180 T378 180 T474 180 T570 180" fill="none" stroke="#1D9A6C" stroke-width="2" stroke-dasharray="6 5"/>
      <rect x="430" y="34" width="168" height="58" rx="10" fill="#FFFFFF" stroke="#E5DEC9"/>
      <circle cx="448" cy="54" r="5" fill="#2351C6"/><text x="460" y="58" font-size="12" fill="#1C1B19" font-family="sans-serif">合成谐波 f(t)</text>
      <circle cx="448" cy="74" r="5" fill="#1D9A6C"/><text x="460" y="78" font-size="12" fill="#5C5850" font-family="sans-serif">基频分波 sin(ωt)</text>
      <text x="90" y="28" font-size="14" font-weight="bold" fill="#1C1B19" font-family="sans-serif">傅里叶级数波形叠加示意图</text>
    </svg>`
  );

const SAMPLE_IMAGE_NORMAL =
  'data:image/svg+xml;utf8,' +
  encodeURIComponent(
    `<svg xmlns="http://www.w3.org/2000/svg" width="640" height="340" viewBox="0 0 640 340">
      <rect width="640" height="340" rx="16" fill="#FAF7F0"/>
      <path d="M80 272 C170 270, 225 68, 320 68 C415 68, 470 270, 560 272 Z" fill="rgba(35,81,198,0.12)"/>
      <path d="M210 272 C245 190, 275 68, 320 68 C365 68, 395 190, 430 272 Z" fill="rgba(29,154,108,0.22)"/>
      <path d="M80 272 C170 270, 225 68, 320 68 C415 68, 470 270, 560 272" fill="none" stroke="#2351C6" stroke-width="3.5"/>
      <line x1="60" y1="272" x2="580" y2="272" stroke="#8C857B" stroke-width="1.5"/>
      <line x1="320" y1="54" x2="320" y2="282" stroke="#D63E49" stroke-width="1.8" stroke-dasharray="5 4"/>
      <text x="328" y="64" font-size="12" fill="#D63E49" font-family="sans-serif">均值 μ</text>
      <text x="275" y="205" font-size="13" font-weight="bold" fill="#136F4C" font-family="sans-serif">68.2% (±1σ)</text>
      <text x="80" y="34" font-size="14" font-weight="bold" fill="#1C1B19" font-family="sans-serif">正态分布概率密度与置信区间</text>
    </svg>`
  );

/** 通过离屏 Canvas 实时合成一段 1.5s 教学驻波演示 WebM 短视频存入 IndexedDB */
async function generateDemoWaveVideoBlob(): Promise<Blob> {
  const canvas = document.createElement('canvas');
  canvas.width = 560;
  canvas.height = 315;
  const ctx = canvas.getContext('2d');
  if (!ctx || typeof canvas.captureStream !== 'function' || typeof MediaRecorder === 'undefined') {
    throw new Error('当前浏览器不支持内置 Canvas 录制，请改为上传本地 MP4/WebM 或填入视频链接');
  }
  const stream = canvas.captureStream(24);
  const mime = MediaRecorder.isTypeSupported('video/webm;codecs=vp9')
    ? 'video/webm;codecs=vp9'
    : 'video/webm';
  const recorder = new MediaRecorder(stream, { mimeType: mime });
  const chunks: BlobPart[] = [];
  recorder.ondataavailable = (e) => {
    if (e.data && e.data.size > 0) chunks.push(e.data);
  };

  const done = new Promise<Blob>((resolve) => {
    recorder.onstop = () => resolve(new Blob(chunks, { type: 'video/webm' }));
  });

  recorder.start();
  const totalFrames = 34;
  for (let frame = 0; frame < totalFrames; frame++) {
    const phase = (frame / totalFrames) * Math.PI * 2;
    ctx.fillStyle = '#181A20';
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    ctx.strokeStyle = 'rgba(255,255,255,0.08)';
    ctx.lineWidth = 1;
    for (let x = 40; x < canvas.width; x += 40) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, canvas.height);
      ctx.stroke();
    }
    ctx.strokeStyle = 'rgba(255,255,255,0.22)';
    ctx.beginPath();
    ctx.moveTo(30, 165);
    ctx.lineTo(530, 165);
    ctx.stroke();

    ctx.strokeStyle = '#689BFF';
    ctx.lineWidth = 3.5;
    ctx.beginPath();
    for (let x = 30; x <= 530; x += 4) {
      const t = (x - 30) / 500;
      const y = 165 + Math.sin(t * Math.PI * 3) * Math.cos(phase) * 72;
      if (x === 30) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.stroke();

    ctx.fillStyle = '#EFECE6';
    ctx.font = 'bold 16px sans-serif';
    ctx.fillText('简谐驻波演示 · y(x, t) = A sin(kx) cos(ωt)', 32, 38);
    await new Promise((r) => setTimeout(r, 38));
  }
  recorder.stop();
  return done;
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

  const handleCreateSampleVideo = async () => {
    setBusyMsg('正在生成动态驻波教学短视频...');
    try {
      const blob = await generateDemoWaveVideoBlob();
      const idbUrl = await saveMediaBlob(blob);
      setKind('video');
      setSrc(idbUrl);
      setCaption('简谐驻波动态演示 (WebM)');
      setBusyMsg('教学演示视频已就绪，点击下方确认插入');
    } catch (e) {
      setBusyMsg(e instanceof Error ? e.message : '生成示例视频失败');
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

          {/* 本地上传 & 快捷内置样例 */}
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

            {kind === 'image' && (
              <>
                <button
                  type="button"
                  className="btn-secondary"
                  style={{ height: 32, fontSize: 12 }}
                  onClick={() => {
                    setSrc(SAMPLE_IMAGE_FOURIER);
                    setCaption('傅里叶谐波合成示意图');
                    setBusyMsg('');
                  }}
                >
                  示例：谐波曲线图
                </button>
                <button
                  type="button"
                  className="btn-secondary"
                  style={{ height: 32, fontSize: 12 }}
                  onClick={() => {
                    setSrc(SAMPLE_IMAGE_NORMAL);
                    setCaption('正态分布置信区间图');
                    setBusyMsg('');
                  }}
                >
                  示例：正态分布图
                </button>
              </>
            )}

            {kind === 'video' && (
              <button
                type="button"
                className="btn-secondary"
                style={{ height: 32, fontSize: 12 }}
                onClick={() => void handleCreateSampleVideo()}
              >
                <FilmSlate size={14} />
                <span>生成驻波演示短视频</span>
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
