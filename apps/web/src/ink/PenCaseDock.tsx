import React, { useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { ArrowUUpLeft, ArrowUUpRight, CaretDown, CaretUp, Check, Function as FunctionIcon } from '@phosphor-icons/react';
import { ActiveCanvasTool, BrushSettings, StrokeTool } from '../types';
import { PenNibSvg } from './PenNibSvg';
import { buildPreviewStrokePath } from './strokeRenderer';

export const EASTERN_INKS: Array<{ hex: string; name: string }> = [
  { hex: '#1C1B19', name: '松烟黑' },
  { hex: '#2351C6', name: '群青蓝' },
  { hex: '#D63E49', name: '朱砂红' },
  { hex: '#1D9A6C', name: '竹青绿' },
  { hex: '#D98816', name: '藤黄琥珀' },
  { hex: '#6E3CBC', name: '紫檀紫' },
  { hex: '#0E9488', name: '青碧蓝' },
  { hex: '#F3F4F6', name: '月白浅墨' }
];

const TOOL_LABELS: Record<ActiveCanvasTool, string> = {
  hand: '手势移卡',
  fountain: '铱金钢笔',
  brush: '东方秀丽笔',
  ballpoint: '针管中性笔',
  pencil: '木质铅笔',
  highlighter: '斜头荧光笔',
  laser: '演示激光笔',
  mask: '记忆遮挡胶带',
  eraser: '笔画橡皮',
  lasso: '套索识别'
};

interface PenCaseDockProps {
  settings: BrushSettings;
  onChange: (next: BrushSettings) => void;
  canUndo: boolean;
  canRedo: boolean;
  onUndo: () => void;
  onRedo: () => void;
  onOpenFormula?: () => void;
  onDone?: () => void;
  dark: boolean;
  allowMask?: boolean;
  compact?: boolean;
  initialPopoverOpen?: boolean;
}

const PEN_TOOLS: StrokeTool[] = ['fountain', 'brush', 'ballpoint', 'pencil', 'highlighter'];

function isPenTool(tool: ActiveCanvasTool): tool is StrokeTool {
  return PEN_TOOLS.includes(tool as StrokeTool);
}

/**
 * 底部 Apple PencilKit 拟真立体笔盒与 S 型压感曲线面板：
 *   - 单击非当前工具：弹簧升起切换到该笔/手势
 *   - 再次单击已选中的画笔：原位展开 S 型实时压感/流线防抖调参弹出层
 */
export const PenCaseDock: React.FC<PenCaseDockProps> = ({
  settings,
  onChange,
  canUndo,
  canRedo,
  onUndo,
  onRedo,
  onOpenFormula,
  onDone,
  dark,
  allowMask = false,
  compact = false,
  initialPopoverOpen = false
}) => {
  const [popoverOpen, setPopoverOpen] = useState(initialPopoverOpen);
  const [collapsed, setCollapsed] = useState(false);

  const toolsList: ActiveCanvasTool[] = allowMask
    ? ['hand', 'fountain', 'brush', 'ballpoint', 'pencil', 'highlighter', 'mask', 'eraser', 'lasso']
    : ['hand', 'fountain', 'brush', 'ballpoint', 'pencil', 'highlighter', 'eraser', 'lasso'];

  const activePenForPreview: StrokeTool = isPenTool(settings.tool) ? settings.tool : settings.lastPen;

  const previewPath = useMemo(
    () =>
      buildPreviewStrokePath(264, 56, {
        tool: activePenForPreview,
        size: settings.size,
        thinning: settings.thinning,
        streamline: settings.streamline
      }),
    [activePenForPreview, settings.size, settings.thinning, settings.streamline]
  );

  const selectTool = (t: ActiveCanvasTool) => {
    if (settings.tool === t && isPenTool(t)) {
      setPopoverOpen((prev) => !prev);
      return;
    }
    setPopoverOpen(false);
    if (isPenTool(t)) {
      const defaults: Partial<BrushSettings> =
        t === 'brush'
          ? { thinning: 0.84, streamline: 0.58, opacity: 1 }
          : t === 'highlighter'
            ? { thinning: 0, streamline: 0.68, opacity: 0.34 }
            : t === 'ballpoint'
              ? { thinning: 0.14, streamline: 0.44, opacity: 1 }
              : t === 'pencil'
                ? { thinning: 0.36, streamline: 0.25, opacity: 0.78 }
                : { thinning: 0.62, streamline: 0.52, opacity: 1 };
      onChange({ ...settings, ...defaults, tool: t, lastPen: t });
    } else {
      onChange({ ...settings, tool: t });
    }
  };

  if (collapsed) {
    return (
      <motion.div
        className="pencase-collapsed-pill"
        initial={{ opacity: 0, y: 12, scale: 0.94 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        transition={{ type: 'spring', stiffness: 420, damping: 28 }}
        onPointerDown={(e) => e.stopPropagation()}
      >
        <button type="button" className="pencase-action-btn" onClick={() => setCollapsed(false)} title="展开笔盒">
          <CaretUp size={15} weight="bold" />
          <span>{TOOL_LABELS[settings.tool]}</span>
        </button>
      </motion.div>
    );
  }

  return (
    <div className={`pencase-anchor ${compact ? 'compact' : ''}`} onPointerDown={(e) => e.stopPropagation()}>
      {/* 源头锚定 S 形笔锋曲线调节弹出框 */}
      <AnimatePresence>
        {popoverOpen && (
          <motion.div
            className="brush-popover"
            initial={{ opacity: 0, y: 10, scale: 0.94 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 8, scale: 0.95 }}
            transition={{ type: 'spring', stiffness: 460, damping: 30 }}
          >
            <div className="brush-popover-head">
              <strong>{TOOL_LABELS[activePenForPreview]} · 笔触物理调节</strong>
              <span className="brush-val-chip">{settings.size.toFixed(1)} px</span>
            </div>

            <div className="brush-preview-box">
              <svg width="264" height="56" viewBox="0 0 264 56">
                <path
                  d={previewPath}
                  fill={settings.color === '#1C1B19' && dark ? '#E8EAEF' : settings.color}
                  fillOpacity={settings.opacity}
                />
              </svg>
            </div>

            <div className="brush-sliders">
              <label className="brush-slider-row">
                <span>笔幅粗细</span>
                <input
                  type="range"
                  min={1.5}
                  max={18}
                  step={0.5}
                  value={settings.size}
                  onChange={(e) => onChange({ ...settings, size: Number(e.target.value) })}
                />
                <span>{settings.size.toFixed(1)}</span>
              </label>
              <label className="brush-slider-row">
                <span>压感锋芒</span>
                <input
                  type="range"
                  min={0}
                  max={0.95}
                  step={0.05}
                  value={settings.thinning}
                  onChange={(e) => onChange({ ...settings, thinning: Number(e.target.value) })}
                />
                <span>{Math.round(settings.thinning * 100)}%</span>
              </label>
              <label className="brush-slider-row">
                <span>流线防抖</span>
                <input
                  type="range"
                  min={0}
                  max={0.88}
                  step={0.04}
                  value={settings.streamline}
                  onChange={(e) => onChange({ ...settings, streamline: Number(e.target.value) })}
                />
                <span>{Math.round(settings.streamline * 100)}%</span>
              </label>
              <label className="brush-slider-row">
                <span>墨水浓淡</span>
                <input
                  type="range"
                  min={0.18}
                  max={1}
                  step={0.04}
                  value={settings.opacity}
                  onChange={(e) => onChange({ ...settings, opacity: Number(e.target.value) })}
                />
                <span>{Math.round(settings.opacity * 100)}%</span>
              </label>
            </div>

            <div className="brush-ink-palette">
              {EASTERN_INKS.map((ink) => {
                const actual = ink.hex === '#1C1B19' && dark ? '#F1F2F4' : ink.hex;
                const activeInk = settings.color.toLowerCase() === actual.toLowerCase();
                return (
                  <button
                    key={ink.hex}
                    type="button"
                    className={`inkwell-dot ${activeInk ? 'active' : ''}`}
                    style={{ background: actual }}
                    onClick={() => onChange({ ...settings, color: actual })}
                    title={ink.name}
                  />
                );
              })}
              <input
                type="color"
                value={settings.color}
                onChange={(e) => onChange({ ...settings, color: e.target.value })}
                title="自定义调色"
                className="inkwell-picker"
              />
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* 立体沉浸底栏 Pen Case */}
      <div className="pencase-dock">
        <div className="pencase-tools-tray">
          {toolsList.map((t) => {
            const active = settings.tool === t;
            const displayInk = settings.color === '#1C1B19' && dark ? '#E8EAEF' : settings.color;
            return (
              <motion.button
                key={t}
                type="button"
                className={`pencase-slot ${active ? 'active' : ''}`}
                title={`${TOOL_LABELS[t]}${active && isPenTool(t) ? '（再点调笔锋参数）' : ''}`}
                onClick={() => selectTool(t)}
                animate={{
                  y: active ? -9 : 5,
                  scale: active ? 1.06 : 1
                }}
                whileTap={{ scale: 0.94 }}
                transition={{ type: 'spring', stiffness: 460, damping: 28 }}
              >
                <PenNibSvg tool={t} inkColor={displayInk} active={active} />
              </motion.button>
            );
          })}
        </div>

        <div className="pencase-divider" />

        {!compact && (
          <>
            <div className="pencase-quick-inks">
              {EASTERN_INKS.slice(0, 4).map((ink) => {
                const actual = ink.hex === '#1C1B19' && dark ? '#F1F2F4' : ink.hex;
                const activeInk = settings.color.toLowerCase() === actual.toLowerCase();
                return (
                  <button
                    key={ink.hex}
                    type="button"
                    className={`inkwell-dot small ${activeInk ? 'active' : ''}`}
                    style={{ background: actual }}
                    onClick={() => onChange({ ...settings, color: actual })}
                    title={ink.name}
                  />
                );
              })}
            </div>
            <div className="pencase-divider" />
          </>
        )}

        <div className="pencase-actions">
          <button
            type="button"
            className="pencase-action-btn"
            onClick={onUndo}
            disabled={!canUndo}
            title="撤销 (Ctrl+Z)"
          >
            <ArrowUUpLeft size={16} />
          </button>
          <button
            type="button"
            className="pencase-action-btn"
            onClick={onRedo}
            disabled={!canRedo}
            title="重做 (Ctrl+Shift+Z)"
          >
            <ArrowUUpRight size={16} />
          </button>
          {onOpenFormula && (
            <button
              type="button"
              className="pencase-action-btn"
              onClick={onOpenFormula}
              title="公式工坊与 AI 手写公式识别"
            >
              <FunctionIcon size={17} weight="bold" />
            </button>
          )}
          <button
            type="button"
            className="pencase-action-btn"
            onClick={() => {
              setPopoverOpen(false);
              setCollapsed(true);
            }}
            title="最小化笔盒"
          >
            <CaretDown size={15} />
          </button>
          {onDone && (
            <button
              type="button"
              className="pencase-action-btn active"
              style={{
                padding: '0 10px',
                height: 28,
                fontSize: 12,
                fontWeight: 600,
                background: 'var(--accent)',
                color: '#fff',
                gap: 4
              }}
              onClick={() => {
                setPopoverOpen(false);
                onDone();
              }}
              title="退出书写并切回选择工具"
            >
              <Check size={13} weight="bold" />
              <span>完成</span>
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
