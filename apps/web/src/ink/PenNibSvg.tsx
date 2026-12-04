import React from 'react';
import { ActiveCanvasTool, PenDockPlacement } from '../types';

interface PenNibSvgProps {
  tool: ActiveCanvasTool;
  inkColor: string;
  active?: boolean;
  placement?: PenDockPlacement;
}

/**
 * 2.5D 液态玻璃与精密阳极氧化文具图标组（统一冷调光影、圆柱高光与动态墨色环）
 */
export const PenNibSvg: React.FC<PenNibSvgProps> = ({ tool, inkColor, active, placement = 'bottom' }) => {
  const uidSuffix = tool;

  if (tool === 'hand') {
    const isVertDock = placement === 'left' || placement === 'right';
    if (isVertDock) {
      return (
        <svg width="56" height="32" viewBox="0 0 56 32" fill="none">
          <defs>
            <linearGradient id="handActiveV" x1="0" y1="0" x2="0" y2="32" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#3B82F6" />
              <stop offset="100%" stopColor="#1D4ED8" />
            </linearGradient>
          </defs>
          <rect
            x="4"
            y="3"
            width="46"
            height="26"
            rx="13"
            fill={active ? 'url(#handActiveV)' : 'rgba(148, 163, 184, 0.16)'}
            stroke={active ? 'rgba(255, 255, 255, 0.35)' : 'rgba(148, 163, 184, 0.28)'}
            strokeWidth="1"
          />
          <path
            d="M22.5 8.5 L31.5 16.8 L27.3 17.6 L29.4 22.5 L27.3 23.4 L25.2 18.5 L22.5 21.1 Z"
            fill={active ? '#FFFFFF' : '#334155'}
          />
        </svg>
      );
    }
    return (
      <svg width="32" height="58" viewBox="0 0 32 58" fill="none">
        <defs>
          <linearGradient id="handActiveH" x1="16" y1="7" x2="16" y2="53" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#3B82F6" />
            <stop offset="100%" stopColor="#1D4ED8" />
          </linearGradient>
        </defs>
        <rect
          x="3"
          y="7"
          width="26"
          height="46"
          rx="13"
          fill={active ? 'url(#handActiveH)' : 'rgba(148, 163, 184, 0.16)'}
          stroke={active ? 'rgba(255, 255, 255, 0.35)' : 'rgba(148, 163, 184, 0.28)'}
          strokeWidth="1"
        />
        <path
          d="M12.2 19.5 L21.2 27.8 L17 28.6 L19.1 33.5 L17 34.4 L14.9 29.5 L12.2 32.1 Z"
          fill={active ? '#FFFFFF' : '#334155'}
        />
      </svg>
    );
  }

  if (tool === 'fountain') {
    return (
      <svg width="32" height="58" viewBox="0 0 32 58" fill="none">
        <defs>
          <linearGradient id={`nib_${uidSuffix}`} x1="10" y1="4" x2="22" y2="21" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#F8FAFC" />
            <stop offset="55%" stopColor="#CBD5E1" />
            <stop offset="100%" stopColor="#94A3B8" />
          </linearGradient>
          <linearGradient id={`body_${uidSuffix}`} x1="8" y1="26" x2="24" y2="26" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#1E293B" />
            <stop offset="32%" stopColor="#334155" />
            <stop offset="100%" stopColor="#0F172A" />
          </linearGradient>
        </defs>
        <path d="M16 4 L22 17.5 L18.6 21.5 H13.4 L10 17.5 Z" fill={`url(#nib_${uidSuffix})`} stroke="#64748B" strokeWidth="0.9" />
        <line x1="16" y1="4.8" x2="16" y2="14.2" stroke="#475569" strokeWidth="0.95" />
        <circle cx="16" cy="14.4" r="1.4" fill={inkColor} />
        <rect x="9" y="21.5" width="14" height="4" rx="1.3" fill={inkColor} />
        <path d="M9 25.5 H23 L23.8 58 H8.2 Z" fill={`url(#body_${uidSuffix})`} />
        <rect x="11.2" y="26.5" width="2.4" height="31.5" fill="rgba(255,255,255,0.14)" />
        <rect x="8.6" y="31.5" width="14.8" height="1.5" fill="rgba(226,232,240,0.55)" />
      </svg>
    );
  }

  if (tool === 'brush') {
    return (
      <svg width="32" height="58" viewBox="0 0 32 58" fill="none">
        <defs>
          <linearGradient id={`body_${uidSuffix}`} x1="9.5" y1="27" x2="22.5" y2="27" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#334155" />
            <stop offset="35%" stopColor="#475569" />
            <stop offset="100%" stopColor="#1E293B" />
          </linearGradient>
        </defs>
        <path
          d="M16 3.5 C18.4 10 21.4 14.8 20.6 20.6 C19.8 23.8 12.2 23.8 11.4 20.6 C10.6 14.8 13.6 10 16 3.5 Z"
          fill={inkColor}
        />
        <path d="M15.8 5 C14.5 11 13.6 15 13.9 19.8" stroke="rgba(255,255,255,0.34)" strokeWidth="1" strokeLinecap="round" />
        <rect x="10.2" y="22" width="11.6" height="4.5" rx="1.4" fill="#E2E8F0" stroke="#94A3B8" strokeWidth="0.9" />
        <path d="M10.4 26.5 H21.6 L22.4 58 H9.6 Z" fill={`url(#body_${uidSuffix})`} />
        <rect x="12" y="27" width="2.2" height="31" fill="rgba(255,255,255,0.14)" />
        <rect x="10" y="34" width="12" height="2" fill={inkColor} opacity="0.85" />
      </svg>
    );
  }

  if (tool === 'ballpoint') {
    return (
      <svg width="32" height="58" viewBox="0 0 32 58" fill="none">
        <defs>
          <linearGradient id={`body_${uidSuffix}`} x1="9" y1="21" x2="23" y2="21" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#F1F5F9" />
            <stop offset="35%" stopColor="#FFFFFF" />
            <stop offset="100%" stopColor="#DCE4EE" />
          </linearGradient>
        </defs>
        <path d="M16 4.2 L17.2 12.8 H14.8 Z" fill="#94A3B8" />
        <circle cx="16" cy="4.4" r="1.25" fill={inkColor} />
        <path d="M14.3 12.8 L10.2 21 H21.8 L17.7 12.8 Z" fill="#E2E8F0" stroke="#CBD5E1" strokeWidth="0.9" />
        <rect x="9.5" y="21" width="13" height="37" rx="2.2" fill={`url(#body_${uidSuffix})`} stroke="#CBD5E1" strokeWidth="0.95" />
        <rect x="13" y="26" width="6" height="10" rx="3" fill={inkColor} />
      </svg>
    );
  }

  if (tool === 'pencil') {
    return (
      <svg width="32" height="58" viewBox="0 0 32 58" fill="none">
        <path d="M16 4.2 L18.5 11.4 H13.5 Z" fill={inkColor === '#FFFFFF' ? '#475569' : inkColor} />
        <path d="M13.5 11.4 L9.5 21.5 H22.5 L18.5 11.4 Z" fill="#EAD0B3" stroke="#D4B491" strokeWidth="0.7" />
        <rect x="9.5" y="21.5" width="4.2" height="36.5" fill="#64748B" />
        <rect x="13.7" y="21.5" width="4.6" height="36.5" fill="#94A3B8" />
        <rect x="18.3" y="21.5" width="4.2" height="36.5" fill="#475569" />
        <rect x="9.5" y="24" width="13" height="2.4" fill={inkColor} opacity="0.9" />
      </svg>
    );
  }

  if (tool === 'highlighter') {
    return (
      <svg width="32" height="58" viewBox="0 0 32 58" fill="none">
        <defs>
          <linearGradient id={`body_${uidSuffix}`} x1="7" y1="22" x2="25" y2="22" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#F1F5F9" />
            <stop offset="38%" stopColor="#FFFFFF" />
            <stop offset="100%" stopColor="#E2E8F0" />
          </linearGradient>
        </defs>
        <path d="M11 9.2 L21 5.2 V17 H11 Z" fill={inkColor} opacity="0.88" />
        <rect x="9.8" y="17" width="12.4" height="4.5" rx="1.2" fill="#CBD5E1" />
        <rect x="7.5" y="21.5" width="17" height="36.5" rx="3" fill={`url(#body_${uidSuffix})`} stroke="#CBD5E1" strokeWidth="0.95" />
        <rect x="10.5" y="26.5" width="11" height="19" rx="2.5" fill={inkColor} opacity="0.22" />
        <rect x="14.5" y="26.5" width="3" height="19" rx="1.5" fill={inkColor} opacity="0.88" />
      </svg>
    );
  }

  if (tool === 'eraser') {
    return (
      <svg width="32" height="58" viewBox="0 0 32 58" fill="none">
        <defs>
          <linearGradient id="eraserSleeve" x1="7" y1="24" x2="25" y2="24" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#334155" />
            <stop offset="35%" stopColor="#475569" />
            <stop offset="100%" stopColor="#1E293B" />
          </linearGradient>
        </defs>
        <rect x="7.5" y="9" width="17" height="18" rx="4.5" fill="#F8FAFC" stroke="#CBD5E1" strokeWidth="1.1" />
        <rect x="7" y="23.5" width="18" height="34.5" rx="3" fill="url(#eraserSleeve)" />
        <rect x="10" y="28.5" width="12" height="3.5" rx="1.75" fill="rgba(255,255,255,0.28)" />
      </svg>
    );
  }

  if (tool === 'mask') {
    return (
      <svg width="32" height="58" viewBox="0 0 32 58" fill="none">
        <defs>
          <linearGradient id="maskTapeGrad" x1="7" y1="12" x2="25" y2="58" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#FBBF24" />
            <stop offset="100%" stopColor="#D97706" />
          </linearGradient>
        </defs>
        <rect x="8" y="13" width="16" height="45" rx="3.5" fill="url(#maskTapeGrad)" opacity="0.9" stroke="#B45309" strokeWidth="0.9" />
        <path d="M19 13 L24 18 H20 C19.4 18 19 17.6 19 17 Z" fill="#FEF3C7" />
        <line x1="11" y1="24" x2="21" y2="24" stroke="rgba(255,255,255,0.58)" strokeWidth="1.3" strokeLinecap="round" strokeDasharray="2.4 2.4" />
        <line x1="11" y1="31" x2="18.5" y2="31" stroke="rgba(255,255,255,0.46)" strokeWidth="1.3" strokeLinecap="round" strokeDasharray="2.4 2.4" />
      </svg>
    );
  }

  // lasso 套索圈选（2.5D 精密虚线双环柄）
  return (
    <svg width="32" height="58" viewBox="0 0 32 58" fill="none">
      <ellipse
        cx="16"
        cy="19"
        rx="9.5"
        ry="7"
        fill={active ? 'rgba(37, 99, 235, 0.12)' : 'rgba(148, 163, 184, 0.08)'}
        stroke={active ? '#2563EB' : '#475569'}
        strokeWidth="1.8"
        strokeDasharray="3.2 2.4"
      />
      <circle cx="16" cy="26" r="2.3" fill={active ? '#2563EB' : '#64748B'} />
      <rect x="13.8" y="28" width="4.4" height="30" rx="2.2" fill={active ? '#2563EB' : '#64748B'} opacity="0.85" />
    </svg>
  );
};
