import React, { useId } from 'react';
import { ActiveCanvasTool, PenDockPlacement } from '../types';

interface PenNibSvgProps {
  tool: ActiveCanvasTool;
  inkColor: string;
  active?: boolean;
  placement?: PenDockPlacement;
}

/**
 * 2.5D 高精拟真立体文具组件（每支笔实时映射其专属独立墨色：钢笔双色铱金尖、透明视窗针管笔、蘸墨秀丽毛笔、彩芯六角铅笔、液态视窗荧光笔、发光激光笔）
 */
export const PenNibSvg: React.FC<PenNibSvgProps> = ({ tool, inkColor, active, placement = 'bottom' }) => {
  const rawId = useId().replace(/:/g, '');

  if (tool === 'hand') {
    const isVertDock = placement === 'left' || placement === 'right';
    if (isVertDock) {
      return (
        <svg width="58" height="34" viewBox="0 0 58 34" fill="none">
          <defs>
            <linearGradient id={`hv_${rawId}`} x1="0" y1="0" x2="0" y2="34" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#3B82F6" />
              <stop offset="100%" stopColor="#1D4ED8" />
            </linearGradient>
          </defs>
          <rect
            x="4"
            y="4"
            width="48"
            height="26"
            rx="13"
            fill={active ? `url(#hv_${rawId})` : 'rgba(148, 163, 184, 0.16)'}
            stroke={active ? 'rgba(255, 255, 255, 0.42)' : 'rgba(148, 163, 184, 0.3)'}
            strokeWidth="1.1"
          />
          <path
            d="M23.5 9.2 L32.8 17.6 L28.5 18.4 L30.6 23.4 L28.4 24.3 L26.3 19.3 L23.5 22 Z"
            fill={active ? '#FFFFFF' : '#334155'}
          />
        </svg>
      );
    }
    return (
      <svg width="34" height="62" viewBox="0 0 34 62" fill="none">
        <defs>
          <linearGradient id={`hh_${rawId}`} x1="17" y1="7" x2="17" y2="55" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#3B82F6" />
            <stop offset="100%" stopColor="#1D4ED8" />
          </linearGradient>
        </defs>
        <rect
          x="4"
          y="8"
          width="26"
          height="47"
          rx="13"
          fill={active ? `url(#hh_${rawId})` : 'rgba(148, 163, 184, 0.16)'}
          stroke={active ? 'rgba(255, 255, 255, 0.42)' : 'rgba(148, 163, 184, 0.3)'}
          strokeWidth="1.1"
        />
        <path
          d="M13 21 L22.2 29.5 L17.9 30.3 L20 35.3 L17.8 36.2 L15.7 31.2 L13 33.9 Z"
          fill={active ? '#FFFFFF' : '#334155'}
        />
      </svg>
    );
  }

  if (tool === 'fountain') {
    return (
      <svg width="36" height="62" viewBox="0 0 36 62" fill="none">
        <defs>
          <linearGradient id={`fn_nib_${rawId}`} x1="10" y1="3" x2="26" y2="23" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#FFFFFF" />
            <stop offset="48%" stopColor="#E2E8F0" />
            <stop offset="100%" stopColor="#94A3B8" />
          </linearGradient>
          <linearGradient id={`fn_gold_${rawId}`} x1="14" y1="6" x2="22" y2="21" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#FDE68A" />
            <stop offset="100%" stopColor="#D97706" />
          </linearGradient>
          <linearGradient id={`fn_body_${rawId}`} x1="9" y1="28" x2="27" y2="28" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#0F172A" />
            <stop offset="30%" stopColor="#334155" />
            <stop offset="55%" stopColor="#1E293B" />
            <stop offset="100%" stopColor="#090D16" />
          </linearGradient>
        </defs>
        {/* 双色镀铑嵌金钢笔尖 + 铱粒 */}
        <path
          d="M18 3.2 L24.8 17.8 L21.4 22.8 H14.6 L11.2 17.8 Z"
          fill={`url(#fn_nib_${rawId})`}
          stroke="#64748B"
          strokeWidth="0.95"
          strokeLinejoin="round"
        />
        <path d="M18 6.8 L21.4 17.4 L19.8 21.5 H16.2 L14.6 17.4 Z" fill={`url(#fn_gold_${rawId})`} opacity="0.88" />
        <circle cx="18" cy="3.3" r="1.15" fill={inkColor} />
        <line x1="18" y1="3.8" x2="18" y2="14.6" stroke="#334155" strokeWidth="0.95" />
        <circle cx="18" cy="14.8" r="1.65" fill={inkColor} stroke="#FFFFFF" strokeWidth="0.55" />
        {/* 笔舌颈圈与专属墨色环 */}
        <rect x="11.5" y="22.5" width="13" height="2.4" rx="0.8" fill="#CBD5E1" />
        <rect x="10.2" y="24.6" width="15.6" height="4.4" rx="1.4" fill={inkColor} />
        <rect x="12" y="25.2" width="4.5" height="3.2" rx="1" fill="rgba(255,255,255,0.34)" />
        {/* 钢琴烤漆圆柱笔杆与双金腰线 */}
        <path d="M10.2 29 H25.8 L26.8 62 H9.2 Z" fill={`url(#fn_body_${rawId})`} />
        <rect x="12.6" y="29.5" width="2.8" height="32.5" fill="rgba(255,255,255,0.16)" />
        <rect x="9.7" y="34.5" width="16.6" height="1.6" fill="#E2E8F0" opacity="0.78" />
        <rect x="9.6" y="37.4" width="16.8" height="0.9" fill="#FBBF24" opacity="0.72" />
      </svg>
    );
  }

  if (tool === 'ballpoint') {
    return (
      <svg width="36" height="62" viewBox="0 0 36 62" fill="none">
        <defs>
          <linearGradient id={`bp_cone_${rawId}`} x1="11" y1="12" x2="25" y2="23" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="rgba(241,245,249,0.92)" />
            <stop offset="50%" stopColor="rgba(255,255,255,0.72)" />
            <stop offset="100%" stopColor="rgba(203,213,225,0.88)" />
          </linearGradient>
          <linearGradient id={`bp_body_${rawId}`} x1="10" y1="23" x2="26" y2="23" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#E2E8F0" />
            <stop offset="34%" stopColor="#FFFFFF" />
            <stop offset="100%" stopColor="#CBD5E1" />
          </linearGradient>
        </defs>
        {/* 三阶不锈钢针管微尖 */}
        <circle cx="18" cy="3.6" r="1.2" fill={inkColor} />
        <rect x="17.1" y="4.2" width="1.8" height="5.2" rx="0.6" fill="#64748B" />
        <rect x="16" y="9" width="4" height="3.8" rx="0.8" fill="#94A3B8" />
        {/* 磨砂半透前锥（内部透出同色笔芯导管） */}
        <rect x="16.4" y="12.5" width="3.2" height="11" fill={inkColor} opacity="0.82" />
        <path d="M15.4 12.6 L10.8 23 H25.2 L20.6 12.6 Z" fill={`url(#bp_cone_${rawId})`} stroke="#94A3B8" strokeWidth="0.9" />
        {/* 珠光白笔杆 + 透视储墨视窗 + 金属笔夹 */}
        <rect x="10.5" y="23" width="15" height="39" rx="2.4" fill={`url(#bp_body_${rawId})`} stroke="#CBD5E1" strokeWidth="0.95" />
        <rect x="10.5" y="23" width="15" height="3" fill={inkColor} />
        <rect x="14.5" y="30" width="7" height="22" rx="3.5" fill={inkColor} opacity="0.18" stroke={inkColor} strokeOpacity="0.35" strokeWidth="0.8" />
        <rect x="15.8" y="32" width="4.4" height="18" rx="2.2" fill={inkColor} />
        <rect x="16.6" y="33.5" width="1.4" height="10" rx="0.7" fill="rgba(255,255,255,0.48)" />
        {/* 侧面金属笔夹 */}
        <path d="M25.5 28 H28 C28.8 28 29.2 28.6 29.2 29.4 V45.5 C29.2 46.5 28.4 47 27.6 47 H25.5" stroke="#94A3B8" strokeWidth="1.4" strokeLinecap="round" />
      </svg>
    );
  }

  if (tool === 'brush') {
    return (
      <svg width="36" height="62" viewBox="0 0 36 62" fill="none">
        <defs>
          <linearGradient id={`br_ferrule_${rawId}`} x1="11" y1="22" x2="25" y2="27" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#FDE68A" />
            <stop offset="45%" stopColor="#F8FAFC" />
            <stop offset="100%" stopColor="#CA8A04" />
          </linearGradient>
          <linearGradient id={`br_body_${rawId}`} x1="11" y1="28" x2="25" y2="28" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#1E293B" />
            <stop offset="35%" stopColor="#475569" />
            <stop offset="100%" stopColor="#0F172A" />
          </linearGradient>
        </defs>
        {/* 饱满弹性狼毫笔锋（双层墨韵与湿润高光） */}
        <path
          d="M18 2.6 C20.4 9.5 24 15.2 23 21.4 C22 24.8 14 24.8 13 21.4 C12 15.2 15.6 9.5 18 2.6 Z"
          fill={inkColor}
           opacity="0.32"
        />
        <path
          d="M18 3.2 C20 9.8 22.8 15.2 22 21.2 C21.1 24.2 14.9 24.2 14 21.2 C13.2 15.2 16 9.8 18 3.2 Z"
          fill={inkColor}
        />
        <path d="M17.5 5.4 C16 11.4 15.1 15.6 15.5 20.4" stroke="rgba(255,255,255,0.45)" strokeWidth="1.2" strokeLinecap="round" />
        {/* 雕花金属笔箍 */}
        <rect x="11.4" y="22.4" width="13.2" height="5.4" rx="1.5" fill={`url(#br_ferrule_${rawId})`} stroke="#94A3B8" strokeWidth="0.85" />
        <line x1="11.8" y1="25.1" x2="24.2" y2="25.1" stroke="rgba(71,85,105,0.45)" strokeWidth="0.8" />
        {/* 乌木竹节笔杆 + 专属墨色漆环 */}
        <path d="M11.6 27.8 H24.4 L25.4 62 H10.6 Z" fill={`url(#br_body_${rawId})`} />
        <rect x="11.3" y="31.5" width="13.4" height="3.2" fill={inkColor} />
        <rect x="13.5" y="28.2" width="2.4" height="33.8" fill="rgba(255,255,255,0.14)" />
        <line x1="11" y1="45" x2="25" y2="45" stroke="rgba(255,255,255,0.22)" strokeWidth="1.1" />
      </svg>
    );
  }

  if (tool === 'pencil') {
    const leadHex = inkColor.toLowerCase() === '#ffffff' || inkColor.toLowerCase() === '#f3f4f6' ? '#64748B' : inkColor;
    return (
      <svg width="36" height="62" viewBox="0 0 36 62" fill="none">
        <defs>
          <linearGradient id={`pc_wood_${rawId}`} x1="11" y1="12" x2="25" y2="23" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#F5DEB3" />
            <stop offset="55%" stopColor="#E6C296" />
            <stop offset="100%" stopColor="#C89D6C" />
          </linearGradient>
        </defs>
        {/* 削尖石墨彩芯（带立体明暗棱面） */}
        <path d="M18 3.5 L21 12.2 H15 Z" fill={leadHex} />
        <path d="M18 3.5 L21 12.2 H18 Z" fill="rgba(0,0,0,0.18)" />
        {/* 雪松原木削面 + 卷笔刀波浪漆口 */}
        <path
          d="M15 12.2 L10.8 23.2 Q13.2 21.4 15.6 23.2 Q18 21.4 20.4 23.2 Q22.8 21.4 25.2 23.2 L21 12.2 Z"
          fill={`url(#pc_wood_${rawId})`}
          stroke="#C29B6E"
          strokeWidth="0.7"
        />
        {/* 六角三棱木杆 + 顶部同色漆环标识 */}
        <rect x="10.8" y="22.8" width="4.8" height="39.2" fill="#475569" />
        <rect x="15.6" y="22.8" width="4.8" height="39.2" fill="#64748B" />
        <rect x="20.4" y="22.8" width="4.8" height="39.2" fill="#334155" />
        <rect x="10.8" y="26" width="14.4" height="3.6" fill={leadHex} />
        <rect x="10.8" y="29.6" width="14.4" height="1.1" fill="#FDE68A" opacity="0.85" />
      </svg>
    );
  }

  if (tool === 'highlighter') {
    return (
      <svg width="36" height="62" viewBox="0 0 36 62" fill="none">
        <defs>
          <linearGradient id={`hl_body_${rawId}`} x1="8" y1="22" x2="28" y2="22" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#F1F5F9" />
            <stop offset="38%" stopColor="#FFFFFF" />
            <stop offset="100%" stopColor="#DCE4EE" />
          </linearGradient>
        </defs>
        {/* 立体双棱斜切荧光纤维笔头 */}
        <path d="M12 9.5 L23.5 4.5 V17.8 H12 Z" fill={inkColor} />
        <path d="M19.5 6.2 L23.5 4.5 V17.8 H19.5 Z" fill="rgba(0,0,0,0.12)" />
        {/* 阶梯护套与色标环 */}
        <rect x="10.5" y="17.5" width="15" height="4.5" rx="1.3" fill="#E2E8F0" stroke="#CBD5E1" strokeWidth="0.85" />
        {/* 宽体荧光笔身与液态储墨条 */}
        <rect x="8.5" y="22" width="19" height="40" rx="3.4" fill={`url(#hl_body_${rawId})`} stroke="#CBD5E1" strokeWidth="0.95" />
        <rect x="8.5" y="22" width="19" height="3.6" fill={inkColor} />
        <rect x="12" y="29" width="12" height="23" rx="3" fill={inkColor} opacity="0.24" />
        <rect x="15.8" y="29" width="4.4" height="23" rx="2.2" fill={inkColor} opacity="0.92" />
        <rect x="16.8" y="31" width="1.4" height="14" rx="0.7" fill="rgba(255,255,255,0.55)" />
      </svg>
    );
  }

  if (tool === 'laser') {
    return (
      <svg width="36" height="62" viewBox="0 0 36 62" fill="none">
        <defs>
          <radialGradient id={`ls_glow_${rawId}`} cx="50%" cy="50%" r="50%">
            <stop offset="0%" stopColor={inkColor} stopOpacity="0.95" />
            <stop offset="55%" stopColor={inkColor} stopOpacity="0.32" />
            <stop offset="100%" stopColor={inkColor} stopOpacity="0" />
          </radialGradient>
          <linearGradient id={`ls_body_${rawId}`} x1="12" y1="20" x2="24" y2="20" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#94A3B8" />
            <stop offset="40%" stopColor="#F8FAFC" />
            <stop offset="100%" stopColor="#64748B" />
          </linearGradient>
        </defs>
        <circle cx="18" cy="9.5" r="7.5" fill={`url(#ls_glow_${rawId})`} />
        <circle cx="18" cy="9.5" r="2.8" fill="#FFFFFF" stroke={inkColor} strokeWidth="1.6" />
        <path d="M15.2 13 L12.5 21 H23.5 L20.8 13 Z" fill="#CBD5E1" stroke="#94A3B8" strokeWidth="0.85" />
        <rect x="12.2" y="21" width="11.6" height="41" rx="2.4" fill={`url(#ls_body_${rawId})`} stroke="#94A3B8" strokeWidth="0.9" />
        <circle cx="18" cy="30" r="2" fill={inkColor} />
        <line x1="13.5" y1="38" x2="22.5" y2="38" stroke="#64748B" strokeWidth="1" />
        <line x1="13.5" y1="41" x2="22.5" y2="41" stroke="#64748B" strokeWidth="1" />
      </svg>
    );
  }

  if (tool === 'eraser') {
    return (
      <svg width="36" height="62" viewBox="0 0 36 62" fill="none">
        <defs>
          <linearGradient id={`er_sleeve_${rawId}`} x1="8" y1="24" x2="28" y2="24" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#1E293B" />
            <stop offset="35%" stopColor="#475569" />
            <stop offset="100%" stopColor="#0F172A" />
          </linearGradient>
        </defs>
        <rect x="9" y="8.5" width="18" height="19" rx="5" fill="#FFFFFF" stroke="#CBD5E1" strokeWidth="1.15" />
        <path d="M11 11.5 H23" stroke="#E2E8F0" strokeWidth="1.2" strokeLinecap="round" />
        <rect x="8.2" y="24" width="19.6" height="38" rx="3.2" fill={`url(#er_sleeve_${rawId})`} />
        <rect x="8.2" y="24" width="19.6" height="3" fill="#3B82F6" />
        <rect x="11.8" y="31.5" width="12.4" height="3.4" rx="1.7" fill="rgba(255,255,255,0.26)" />
        <rect x="11.8" y="37.5" width="12.4" height="2" rx="1" fill="rgba(255,255,255,0.14)" />
      </svg>
    );
  }

  if (tool === 'mask') {
    return (
      <svg width="36" height="62" viewBox="0 0 36 62" fill="none">
        <defs>
          <linearGradient id={`mk_${rawId}`} x1="9" y1="12" x2="27" y2="62" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#FBBF24" />
            <stop offset="100%" stopColor="#D97706" />
          </linearGradient>
        </defs>
        <rect x="9.5" y="13" width="17" height="49" rx="3.5" fill={`url(#mk_${rawId})`} opacity="0.92" stroke="#B45309" strokeWidth="0.95" />
        <path d="M20.5 13 L26.5 19 H21.7 C21 19 20.5 18.5 20.5 17.8 Z" fill="#FEF3C7" />
        <line x1="12.5" y1="25" x2="23.5" y2="25" stroke="rgba(255,255,255,0.62)" strokeWidth="1.35" strokeLinecap="round" strokeDasharray="2.5 2.5" />
        <line x1="12.5" y1="32" x2="20.5" y2="32" stroke="rgba(255,255,255,0.48)" strokeWidth="1.35" strokeLinecap="round" strokeDasharray="2.5 2.5" />
      </svg>
    );
  }

  // lasso 智慧套索笔
  return (
    <svg width="36" height="62" viewBox="0 0 36 62" fill="none">
      <ellipse
        cx="18"
        cy="18"
        rx="10"
        ry="7.4"
        fill={active ? 'rgba(37, 99, 235, 0.14)' : 'rgba(148, 163, 184, 0.1)'}
        stroke={active ? '#2563EB' : '#475569'}
        strokeWidth="1.85"
        strokeDasharray="3.3 2.3"
      />
      <circle cx="18" cy="25.4" r="2.5" fill={active ? '#2563EB' : '#64748B'} stroke="#FFFFFF" strokeWidth="0.7" />
      <rect x="15.2" y="27.5" width="5.6" height="34.5" rx="2.6" fill={active ? '#2563EB' : '#64748B'} opacity="0.9" />
      <rect x="16.4" y="29" width="1.5" height="22" rx="0.75" fill="rgba(255,255,255,0.35)" />
    </svg>
  );
};
