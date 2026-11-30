import React from 'react';
import { ActiveCanvasTool, PenDockPlacement } from '../types';

interface PenNibSvgProps {
  tool: ActiveCanvasTool;
  inkColor: string;
  active?: boolean;
  placement?: PenDockPlacement;
}

/**
 * 定制拟真立体文具 SVG 组件（对标 Apple PencilKit / Goodnotes 6 实体笔锋触感，反映当前所选墨色与停靠方向）
 */
export const PenNibSvg: React.FC<PenNibSvgProps> = ({ tool, inkColor, active, placement = 'bottom' }) => {
  if (tool === 'hand') {
    const isVertDock = placement === 'left' || placement === 'right';
    if (isVertDock) {
      return (
        <svg width="60" height="32" viewBox="0 0 60 32" fill="none">
          <rect
            x="4"
            y="3"
            width="49"
            height="26"
            rx="13"
            fill={active ? '#2351C6' : '#E9E4D8'}
            stroke={active ? '#193EA0' : '#D5CFC1'}
            strokeWidth="1.2"
          />
          <path
            d="M24 8.5 L33 17 L28.8 17.8 L30.9 22.8 L28.7 23.7 L26.6 18.7 L24 21.3 Z"
            fill={active ? '#FFFFFF' : '#57534E'}
          />
        </svg>
      );
    }
    return (
      <svg width="32" height="60" viewBox="0 0 32 60" fill="none">
        <rect
          x="3"
          y="7"
          width="26"
          height="49"
          rx="13"
          fill={active ? '#2351C6' : '#E9E4D8'}
          stroke={active ? '#193EA0' : '#D5CFC1'}
          strokeWidth="1.2"
        />
        <path
          d="M12.5 19 L21.5 27.5 L17.3 28.3 L19.4 33.3 L17.2 34.2 L15.1 29.2 L12.5 31.8 Z"
          fill={active ? '#FFFFFF' : '#57534E'}
        />
      </svg>
    );
  }

  if (tool === 'fountain') {
    return (
      <svg width="32" height="60" viewBox="0 0 32 60" fill="none">
        {/* 金色/亮银铱金分体笔尖 */}
        <path d="M16 4 L22.5 18 L18.5 22 L13.5 22 L9.5 18 Z" fill="#D8D2C5" stroke="#8A8375" strokeWidth="1" />
        <line x1="16" y1="4.5" x2="16" y2="14.5" stroke="#57534E" strokeWidth="1" />
        <circle cx="16" cy="14.5" r="1.4" fill={inkColor} />
        {/* 笔握项圈与墨色环 */}
        <rect x="8.5" y="21.5" width="15" height="4.5" rx="1.5" fill={inkColor} />
        {/* 素雅树脂笔杆 */}
        <path d="M8.5 26 H23.5 L24.5 60 H7.5 Z" fill="#292724" />
        <rect x="11" y="27" width="3" height="33" fill="rgba(255,255,255,0.12)" />
        <rect x="7.8" y="33" width="16.4" height="2" fill="#B89B5E" />
      </svg>
    );
  }

  if (tool === 'brush') {
    return (
      <svg width="32" height="60" viewBox="0 0 32 60" fill="none">
        {/* 东方毛笔蘸墨锋芒笔毫 */}
        <path
          d="M16 3 C18.5 10 21.8 15 21 21 C20 24.5 12 24.5 11 21 C10.2 15 13.5 10 16 3 Z"
          fill={inkColor}
        />
        <path d="M16 4 C14.6 10.5 13.5 15 13.8 20" stroke="rgba(255,255,255,0.28)" strokeWidth="1" strokeLinecap="round" />
        {/* 牛角斗笔箍 */}
        <rect x="10" y="22.5" width="12" height="5" rx="1.5" fill="#E6DEC8" stroke="#C8BFA8" strokeWidth="1" />
        {/* 紫檀竹节笔杆 */}
        <path d="M10.2 27.5 H21.8 L22.5 60 H9.5 Z" fill="#6F4E37" />
        <rect x="12" y="28" width="2.4" height="32" fill="rgba(255,255,255,0.14)" />
        <line x1="9.8" y1="41" x2="22.2" y2="41" stroke="#513624" strokeWidth="1.5" />
      </svg>
    );
  }

  if (tool === 'ballpoint') {
    return (
      <svg width="32" height="60" viewBox="0 0 32 60" fill="none">
        {/* 不锈钢针管微尖 */}
        <path d="M16 4 L17.3 13 H14.7 Z" fill="#A8A29E" />
        <circle cx="16" cy="4.2" r="1.2" fill={inkColor} />
        <path d="M14.2 13 L10 21 H22 L17.8 13 Z" fill="#E5E0D5" stroke="#B8B2A6" strokeWidth="0.9" />
        {/* 墨窗标识与磨砂笔身 */}
        <rect x="9" y="21" width="14" height="39" rx="2" fill="#F5F3EE" stroke="#D5CFC1" strokeWidth="1" />
        <rect x="12.5" y="26" width="7" height="10" rx="3.5" fill={inkColor} />
      </svg>
    );
  }

  if (tool === 'pencil') {
    return (
      <svg width="32" height="60" viewBox="0 0 32 60" fill="none">
        {/* 石墨笔芯 */}
        <path d="M16 4 L18.6 11.5 L13.4 11.5 Z" fill={inkColor === '#FFFFFF' ? '#44403C' : inkColor} />
        {/* 雪松原木削面 */}
        <path d="M13.4 11.5 L9 22 H23 L18.6 11.5 Z" fill="#E6C396" />
        {/* 经典六角黄木漆身 */}
        <rect x="9" y="22" width="4.6" height="38" fill="#D99B26" />
        <rect x="13.6" y="22" width="4.8" height="38" fill="#EAB344" />
        <rect x="18.4" y="22" width="4.6" height="38" fill="#C78818" />
      </svg>
    );
  }

  if (tool === 'highlighter') {
    return (
      <svg width="32" height="60" viewBox="0 0 32 60" fill="none">
        {/* 斜切荧光毡头 */}
        <path d="M11 9 L21 5 V17 H11 Z" fill={inkColor} opacity="0.88" />
        <rect x="9.5" y="17" width="13" height="5" rx="1" fill="#D6D3CD" />
        {/* 宽握荧光笔筒 */}
        <rect x="7" y="22" width="18" height="38" rx="3" fill="#ECEAE4" stroke="#D2CDC2" strokeWidth="1" />
        <rect x="9.5" y="27" width="13" height="22" rx="2" fill={inkColor} opacity="0.22" />
        <rect x="14.5" y="27" width="3" height="22" rx="1.5" fill={inkColor} opacity="0.8" />
      </svg>
    );
  }

  if (tool === 'eraser') {
    return (
      <svg width="32" height="60" viewBox="0 0 32 60" fill="none">
        <rect x="7" y="9" width="18" height="19" rx="4" fill="#F8FAFC" stroke="#CBD5E1" strokeWidth="1.2" />
        <rect x="6.5" y="24" width="19" height="36" rx="3" fill="#475569" />
        <rect x="9.5" y="30" width="13" height="5" rx="2" fill="rgba(255,255,255,0.24)" />
      </svg>
    );
  }

  if (tool === 'mask') {
    return (
      <svg width="32" height="60" viewBox="0 0 32 60" fill="none">
        <circle cx="16" cy="24" r="11" fill="#FBBF24" stroke="#D97706" strokeWidth="1.5" />
        <circle cx="16" cy="24" r="5" fill="#F8F5EE" stroke="#D97706" strokeWidth="1" />
        <path d="M16 35 H27 V52 H12 Z" fill="#FDE68A" stroke="#D97706" strokeWidth="1" />
      </svg>
    );
  }

  // lasso 套索圈选
  return (
    <svg width="32" height="60" viewBox="0 0 32 60" fill="none">
      <ellipse cx="16" cy="20" rx="10" ry="7.5" stroke="#2351C6" strokeWidth="2" strokeDasharray="3.5 2.5" />
      <path d="M16 27.5 C16 36 14 45 14 58" stroke="#2351C6" strokeWidth="2" strokeLinecap="round" />
      <circle cx="16" cy="27.5" r="2.2" fill="#2351C6" />
    </svg>
  );
};
