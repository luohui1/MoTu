import React, { useMemo, useRef, useState } from 'react';
import {
  buildParametricSvg,
  PARAMETRIC_FACE_PALETTE,
  PARAMETRIC_SHAPE_PRESETS,
  supportsProjectionViews,
  supportsUnfold
} from '../components/parametricShapes';
import { ParametricFaceColors, ParametricShapeSpec, ProjectionView } from '../types';

const LAB_PRESET_IDS = [
  'para-cube',
  'para-cuboid',
  'para-prism3',
  'para-pyramid4',
  'para-cylinder',
  'para-cone'
] as const;

const FACE_SLOTS: Array<{ key: keyof ParametricFaceColors; label: string }> = [
  { key: 'top', label: '顶面' },
  { key: 'front', label: '正面' },
  { key: 'side', label: '侧面' },
  { key: 'base', label: '底面' }
];

const VIEW_MODES: Array<{ id: ProjectionView; label: string }> = [
  { id: '3d', label: '3D 透视' },
  { id: 'front', label: '主视图' },
  { id: 'top', label: '俯视图' },
  { id: 'side', label: '左视图' }
];

export const LandingGeoPlayground: React.FC = () => {
  const presets = useMemo(
    () => PARAMETRIC_SHAPE_PRESETS.filter((p) => (LAB_PRESET_IDS as readonly string[]).includes(p.id)),
    []
  );
  const [selectedId, setSelectedId] = useState<string>('para-cube');
  const [spec, setSpec] = useState<ParametricShapeSpec>(() => ({
    ...(PARAMETRIC_SHAPE_PRESETS.find((p) => p.id === 'para-cube') ?? PARAMETRIC_SHAPE_PRESETS[0]).defaultSpec,
    unfold: 0.24
  }));
  const [activeFace, setActiveFace] = useState<keyof ParametricFaceColors>('front');
  const dragRef = useRef<{ active: boolean; x: number; y: number } | null>(null);

  const rendered = useMemo(() => buildParametricSvg(spec, '#60A5FA'), [spec]);
  const canUnfold = supportsUnfold(spec.kind);
  const canView = supportsProjectionViews(spec.kind);

  const selectPreset = (presetId: string) => {
    const found = presets.find((p) => p.id === presetId);
    if (!found) return;
    setSelectedId(presetId);
    setSpec({
      ...found.defaultSpec,
      unfold: Math.min(1, spec.unfold ?? 0.2),
      view: '3d'
    });
  };

  const toggleUnfoldFull = () => {
    setSpec((prev) => ({
      ...prev,
      view: '3d',
      unfold: (prev.unfold ?? 0) > 0.5 ? 0 : 1
    }));
  };

  return (
    <div className="geo-lab-shell">
      <div className="geo-lab-canvas-pane">
        <div className="geo-lab-shape-tabs" role="tablist" aria-label="选择 3D 立体几何">
          {presets.map((p) => (
            <button
              key={p.id}
              type="button"
              role="tab"
              aria-selected={selectedId === p.id}
              className={`geo-lab-shape-btn ${selectedId === p.id ? 'active' : ''}`}
              onClick={() => selectPreset(p.id)}
            >
              {p.name}
            </button>
          ))}
        </div>

        <div
          className="geo-lab-viewport"
          onPointerDown={(e) => {
            e.currentTarget.setPointerCapture(e.pointerId);
            dragRef.current = { active: true, x: e.clientX, y: e.clientY };
          }}
          onPointerMove={(e) => {
            if (!dragRef.current?.active || spec.view !== '3d') return;
            const dx = e.clientX - dragRef.current.x;
            const dy = e.clientY - dragRef.current.y;
            dragRef.current.x = e.clientX;
            dragRef.current.y = e.clientY;
            setSpec((prev) => ({
              ...prev,
              rotY: Math.round(((prev.rotY ?? -32) + dx * 0.7) * 10) / 10,
              rotX: Math.max(-75, Math.min(75, Math.round(((prev.rotX ?? 22) + dy * 0.6) * 10) / 10))
            }));
          }}
          onPointerUp={(e) => {
            dragRef.current = null;
            try {
              e.currentTarget.releasePointerCapture(e.pointerId);
            } catch {
              // ignore
            }
          }}
        >
          <svg
            width="100%"
            height="100%"
            viewBox={`0 0 ${Math.round(rendered.vw)} ${Math.round(rendered.vh)}`}
            preserveAspectRatio="xMidYMid meet"
            className="geo-lab-svg"
          >
            {rendered.faces.map((fc, idx) => (
              <path
                key={idx}
                d={fc.d}
                fill={fc.fill}
                fillOpacity={fc.opacity}
                onClick={(e) => {
                  e.stopPropagation();
                  setActiveFace(fc.id);
                }}
                style={{ cursor: 'pointer', transition: 'fill 0.16s ease' }}
              />
            ))}
            {rendered.dashedPaths.map((d, idx) => (
              <path
                key={`d_${idx}`}
                d={d}
                fill="none"
                stroke="#94A3B8"
                strokeWidth={1.6}
                strokeDasharray="5 4"
                opacity={0.75}
              />
            ))}
            {rendered.solidPaths.map((d, idx) => (
              <path
                key={`s_${idx}`}
                d={d}
                fill="none"
                stroke="#E2E8F0"
                strokeWidth={2.2}
                strokeLinejoin="round"
              />
            ))}
          </svg>
          <div className="geo-lab-canvas-hint">
            {spec.view === '3d' ? '在几何体上拖拽旋转 · 点击任意表面选色' : '正交工程视图模式'}
          </div>
        </div>
      </div>

      <div className="geo-lab-controls">
        {canView && (
          <div className="geo-ctrl-group">
            <div className="geo-ctrl-label">投影视图</div>
            <div className="geo-view-row">
              {VIEW_MODES.map((v) => (
                <button
                  key={v.id}
                  type="button"
                  className={`geo-view-btn ${(spec.view ?? '3d') === v.id ? 'active' : ''}`}
                  onClick={() => setSpec((prev) => ({ ...prev, view: v.id }))}
                >
                  {v.label}
                </button>
              ))}
            </div>
          </div>
        )}

        {canUnfold && (
          <div className="geo-ctrl-group">
            <div className="geo-ctrl-head">
              <span className="geo-ctrl-label">立体折纸展开度</span>
              <span className="geo-ctrl-value">{Math.round((spec.unfold ?? 0) * 100)}%</span>
            </div>
            <div className="geo-unfold-row">
              <input
                type="range"
                min={0}
                max={100}
                value={Math.round((spec.unfold ?? 0) * 100)}
                onChange={(e) =>
                  setSpec((prev) => ({
                    ...prev,
                    view: '3d',
                    unfold: Number(e.target.value) / 100
                  }))
                }
              />
              <button type="button" className="geo-unfold-toggle" onClick={toggleUnfoldFull}>
                {(spec.unfold ?? 0) > 0.5 ? '合拢立体' : '完全展开'}
              </button>
            </div>
          </div>
        )}

        <div className="geo-ctrl-group">
          <div className="geo-ctrl-head">
            <span className="geo-ctrl-label">尺寸参数</span>
            <span className="geo-ctrl-value">
              {spec.length} × {spec.width} × {spec.height}
            </span>
          </div>
          <div className="geo-dim-grid">
            <label className="geo-dim-item">
              <span>长</span>
              <input
                type="range"
                min={52}
                max={136}
                value={spec.length}
                onChange={(e) => setSpec((prev) => ({ ...prev, length: Number(e.target.value) }))}
              />
            </label>
            <label className="geo-dim-item">
              <span>宽</span>
              <input
                type="range"
                min={48}
                max={120}
                value={spec.width}
                onChange={(e) => setSpec((prev) => ({ ...prev, width: Number(e.target.value) }))}
              />
            </label>
            <label className="geo-dim-item">
              <span>高</span>
              <input
                type="range"
                min={52}
                max={132}
                value={spec.height}
                onChange={(e) => setSpec((prev) => ({ ...prev, height: Number(e.target.value) }))}
              />
            </label>
          </div>
        </div>

        <div className="geo-ctrl-group">
          <div className="geo-ctrl-head">
            <span className="geo-ctrl-label">面着色染色盘</span>
            <span className="geo-ctrl-value">当前：{FACE_SLOTS.find((f) => f.key === activeFace)?.label ?? activeFace}</span>
          </div>
          <div className="geo-face-tabs">
            {FACE_SLOTS.map((f) => (
              <button
                key={f.key}
                type="button"
                className={`geo-face-pill ${activeFace === f.key ? 'active' : ''}`}
                onClick={() => setActiveFace(f.key)}
              >
                {f.label}
              </button>
            ))}
          </div>
          <div className="geo-swatch-row">
            {PARAMETRIC_FACE_PALETTE.map((sw) => {
              const current = spec.faceColors?.[activeFace] ?? '#DBEAFE';
              return (
                <button
                  key={sw.hex}
                  type="button"
                  title={sw.name}
                  className={`geo-swatch ${current.toUpperCase() === sw.hex.toUpperCase() ? 'active' : ''}`}
                  style={{ background: sw.hex }}
                  onClick={() =>
                    setSpec((prev) => ({
                      ...prev,
                      faceColors: {
                        ...prev.faceColors,
                        [activeFace]: sw.hex
                      }
                    }))
                  }
                />
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
};
