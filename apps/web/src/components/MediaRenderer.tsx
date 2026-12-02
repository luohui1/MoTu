import React, { useEffect, useState } from 'react';
import { resolveMediaSrc } from '../store/storage';

export function useResolvedMediaUrl(src?: string): string {
  const [resolved, setResolved] = useState<string>(() => (src && !src.startsWith('idb://') ? src : ''));

  useEffect(() => {
    if (!src) {
      setResolved('');
      return;
    }
    if (!src.startsWith('idb://')) {
      setResolved(src);
      return;
    }
    let alive = true;
    resolveMediaSrc(src).then((url) => {
      if (alive) setResolved(url);
    });
    return () => {
      alive = false;
    };
  }, [src]);

  return resolved;
}

export function parseEmbedVideoUrl(raw: string): { kind: 'iframe' | 'video'; src: string } {
  const s = (raw || '').trim();
  if (!s) return { kind: 'video', src: '' };

  // Bilibili BV 号或链接
  const bvMatch = s.match(/(BV[0-9A-Za-z]{8,})/i);
  if (bvMatch) {
    return {
      kind: 'iframe',
      src: `https://player.bilibili.com/player.html?bvid=${bvMatch[1]}&high_quality=1&danmaku=0`
    };
  }
  const aidMatch = s.match(/bilibili\.com\/video\/av(\d+)/i);
  if (aidMatch) {
    return {
      kind: 'iframe',
      src: `https://player.bilibili.com/player.html?aid=${aidMatch[1]}&high_quality=1&danmaku=0`
    };
  }

  // YouTube 链接
  const ytMatch = s.match(
    /(?:youtube\.com\/watch\?v=|youtu\.be\/|youtube\.com\/shorts\/|youtube\.com\/embed\/)([0-9A-Za-z_-]{11})/
  );
  if (ytMatch) {
    return {
      kind: 'iframe',
      src: `https://www.youtube.com/embed/${ytMatch[1]}`
    };
  }

  return { kind: 'video', src: s };
}

export const SmartImage: React.FC<{
  src: string;
  alt?: string;
  className?: string;
  style?: React.CSSProperties;
}> = ({ src, alt = '笔记插图', className, style }) => {
  const resolved = useResolvedMediaUrl(src);
  if (!resolved) {
    return (
      <div
        className={className}
        style={{
          minHeight: 80,
          borderRadius: 10,
          background: 'var(--bg-paper)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          fontSize: 12,
          color: 'var(--text-tertiary)',
          ...style
        }}
      >
        正在加载图片...
      </div>
    );
  }
  return <img src={resolved} alt={alt} className={className} style={style} draggable={false} />;
};

export const SmartVideoPlayer: React.FC<{
  src: string;
  className?: string;
  style?: React.CSSProperties;
  inputDisabled?: boolean;
}> = ({ src, className, style, inputDisabled = false }) => {
  const resolved = useResolvedMediaUrl(src);
  const parsed = parseEmbedVideoUrl(resolved);

  if (!parsed.src) {
    return (
      <div
        className={className}
        style={{
          minHeight: 140,
          borderRadius: 12,
          background: 'var(--bg-paper)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          fontSize: 12.5,
          color: 'var(--text-tertiary)',
          ...style
        }}
      >
        正在加载视频流...
      </div>
    );
  }

  if (parsed.kind === 'iframe') {
    return (
      <iframe
        src={parsed.src}
        className={className}
        title="嵌入视频播放器"
        tabIndex={inputDisabled ? -1 : undefined}
        allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
        allowFullScreen
        style={{
          width: '100%',
          aspectRatio: '16 / 9',
          border: 'none',
          borderRadius: 12,
          background: '#0F1115',
          display: 'block',
          ...style,
          pointerEvents: inputDisabled ? 'none' : style?.pointerEvents
        }}
      />
    );
  }

  return (
    <video
      src={parsed.src}
      controls={!inputDisabled}
      playsInline
      preload="metadata"
      className={className}
      style={{
        width: '100%',
        borderRadius: 12,
        background: '#111318',
        display: 'block',
        ...style,
        pointerEvents: inputDisabled ? 'none' : style?.pointerEvents
      }}
    />
  );
};

export const SmartAudioPlayer: React.FC<{
  src: string;
  title?: string;
}> = ({ src, title }) => {
  const resolved = useResolvedMediaUrl(src);
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 6, width: '100%' }}>
      {title && <div style={{ fontSize: 12.5, fontWeight: 600, color: 'var(--text-primary)' }}>{title}</div>}
      {resolved ? (
        <audio controls src={resolved} style={{ width: '100%', height: 36 }} />
      ) : (
        <div style={{ fontSize: 12, color: 'var(--text-tertiary)' }}>正在加载音频...</div>
      )}
    </div>
  );
};
