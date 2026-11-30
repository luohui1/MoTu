import React, { Suspense, lazy, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Columns,
  FileText,
  Graph,
  LockKey,
  SignIn,
  Sparkle,
  UserPlus
} from '@phosphor-icons/react';
import { AuthUser } from '../auth/authStore';
import { PenNibSvg } from '../ink/PenNibSvg';
import { MathView } from '../formula/MathView';
import { ActiveCanvasTool, PenDockPlacement } from '../types';
import type { StagePreset } from './LandingStage3D';
import { LandingGeoPlayground } from './LandingGeoPlayground';
import '../styles/landing.css';

const LandingStage3D = lazy(() => import('./LandingStage3D'));

interface LandingPageProps {
  currentUser?: AuthUser | null;
  onOpenAuth: (mode: 'login' | 'register') => void;
  onEnterWorkspace?: () => void;
}

const PEN_TOOLS: Array<{ tool: ActiveCanvasTool; label: string }> = [
  { tool: 'hand', label: '触控' },
  { tool: 'fountain', label: '钢笔' },
  { tool: 'brush', label: '毛笔' },
  { tool: 'pencil', label: '铅笔' },
  { tool: 'highlighter', label: '荧光' },
  { tool: 'eraser', label: '橡皮' }
];

const STAGE_PRESET_VALUES: Record<StagePreset, { explode: number; unfold: number }> = {
  overview: { explode: 0.24, unfold: 0.16 },
  exploded: { explode: 0.94, unfold: 0.36 },
  unfold: { explode: 0.64, unfold: 1.0 },
  ink: { explode: 0.48, unfold: 0.0 }
};

export const LandingPage: React.FC<LandingPageProps> = ({
  currentUser,
  onOpenAuth,
  onEnterWorkspace
}) => {
  const [preset, setPreset] = useState<StagePreset>('exploded');
  const [explode, setExplode] = useState(STAGE_PRESET_VALUES.exploded.explode);
  const [unfold, setUnfold] = useState(STAGE_PRESET_VALUES.exploded.unfold);

  const [dockSide, setDockSide] = useState<PenDockPlacement>('bottom');
  const [activePenTool, setActivePenTool] = useState<ActiveCanvasTool>('fountain');
  const [activeInkColor, setActiveInkColor] = useState('#2563EB');

  const [splitScene, setSplitScene] = useState<'map-doc' | 'pdf-map'>('map-doc');

  const handlePresetChange = (next: StagePreset) => {
    setPreset(next);
    setExplode(STAGE_PRESET_VALUES[next].explode);
    setUnfold(STAGE_PRESET_VALUES[next].unfold);
  };

  const handlePrimaryAction = () => {
    if (currentUser && onEnterWorkspace) {
      onEnterWorkspace();
    } else {
      onOpenAuth('login');
    }
  };

  return (
    <div className="landing-scroll-root">
      {/* Sticky Frosted Navigation */}
      <header className="landing-nav">
        <div className="landing-nav-inner">
          <a href="#stage" className="landing-brand">
            <div className="desk-brand-mark" style={{ width: 32, height: 32, borderRadius: 9 }}>
              墨
            </div>
            <div>
              <span className="landing-brand-title">墨图 MoTu</span>
              <span className="landing-brand-tag">Spatial Notebook</span>
            </div>
          </a>

          <nav className="landing-nav-links" aria-label="页面导航">
            <a href="#stage">空间画布</a>
            <a href="#geometry">立体几何</a>
            <a href="#craft">笔坞与公式</a>
            <a href="#split">多页签协同</a>
          </nav>

          <div className="landing-nav-actions">
            {currentUser && onEnterWorkspace ? (
              <button type="button" className="landing-btn-primary" onClick={onEnterWorkspace}>
                <ArrowLeft size={15} weight="bold" />
                <span>返回工作台（{currentUser.displayName}）</span>
              </button>
            ) : (
              <>
                <button
                  type="button"
                  className="landing-btn-ghost"
                  onClick={() => onOpenAuth('register')}
                >
                  <UserPlus size={15} />
                  <span>注册新账号</span>
                </button>
                <button
                  type="button"
                  className="landing-btn-primary"
                  onClick={() => onOpenAuth('login')}
                >
                  <SignIn size={15} weight="bold" />
                  <span>登录工作台</span>
                </button>
              </>
            )}
          </div>
        </div>
      </header>

      {/* Section 1: Daylight Hardware Studio Hero with Real-time Three.js 3D Stage */}
      <section id="stage" className="landing-hero-section">
        <div className="landing-hero-grid">
          <div className="landing-hero-copy">
            <h1 className="landing-hero-title">
              把纸砚笔触、思维导图与立体几何，收进同一张无界画布。
            </h1>
            <p className="landing-hero-desc">
              墨图（MoTu）是为平板与桌面深度打磨的跨介质知识工作台。它用实时三维结构把导图节点、Apple
              Pencil 压感墨迹、可展开立体几何体与离线公式识别融合在一起，不再在多个割裂应用间反复切换。
            </p>

            <div className="landing-hero-cta-row">
              <button type="button" className="landing-btn-hero" onClick={handlePrimaryAction}>
                <span>{currentUser ? `进入 ${currentUser.displayName} 的工作台` : '登录并开启书案'}</span>
                <ArrowRight size={17} weight="bold" />
              </button>
              <button
                type="button"
                className="landing-btn-secondary"
                onClick={() => handlePresetChange(preset === 'exploded' ? 'unfold' : 'exploded')}
              >
                <Sparkle size={16} weight="duotone" />
                <span>{preset === 'exploded' ? '展开 3D 立方体' : '一键拆解画布层'}</span>
              </button>
            </div>

            <div className="landing-spec-strip" aria-label="核心架构特性">
              <div className="landing-spec-item">
                <strong>4 层协同画布</strong>
                <span>导图节点、手写墨层、几何模型与公式挂件同屏响应</span>
              </div>
              <div className="landing-spec-item">
                <strong>Pix2Text ONNX 离线识别</strong>
                <span>浏览器端量化模型直出 LaTeX，支持点击局部改数字</span>
              </div>
              <div className="landing-spec-item">
                <strong>PBKDF2 独立加密空间</strong>
                <span>账号级本地工作区隔离，文集与多笔记页签互不干扰</span>
              </div>
            </div>
          </div>

          <div className="landing-hero-stage-col">
            <Suspense
              fallback={
                <div className="landing-stage-loading">
                  <div className="landing-stage-spinner" />
                  <span>正在装配 3D 硬件舞台与空间图层…</span>
                </div>
              }
            >
              <LandingStage3D
                preset={preset}
                explode={explode}
                unfold={unfold}
                onChangePreset={handlePresetChange}
                onChangeExplode={(v) => setExplode(v)}
                onChangeUnfold={(v) => setUnfold(v)}
              />
            </Suspense>
          </div>
        </div>
      </section>

      {/* Section 2: Deep Anodized Dark Studio Band — Live Parametric 3D Geometry Playground */}
      <section id="geometry" className="landing-dark-band">
        <div className="landing-container">
          <div className="landing-band-header">
            <h2 className="landing-dark-title">
              不只是静态插图，每一件几何体都能亲手旋转、着色与展开。
            </h2>
            <p className="landing-dark-sub">
              直接复用墨图内置的参数化立体几何内核：支持六类常见三维几何体自由调节长宽高、四视图正交投影、隐藏棱虚线切换以及实时折纸平面展开。
            </p>
          </div>

          <LandingGeoPlayground />
        </div>
      </section>

      {/* Section 3: Interactive 4-Edge PenCase + Inline KaTeX + Dual-Split Showcase */}
      <section id="craft" className="landing-craft-section">
        <div className="landing-container landing-craft-grid">
          {/* Left Panel: Live 4-Edge PenCaseDock & Formula Sheet */}
          <div className="landing-craft-panel">
            <div className="landing-craft-head">
              <div>
                <h3>四边磁吸拟真画笔坞与原地公式</h3>
                <p>钢笔、毛笔、铅笔与荧光笔可自由拖放停靠上 / 下 / 左 / 右四边，并在纸页中原地嵌入数学公式。</p>
              </div>
              <div className="landing-dock-switcher" role="group" aria-label="切换画笔坞停靠边缘">
                {(
                  [
                    ['bottom', '底部常驻'],
                    ['left', '左侧'],
                    ['right', '右侧'],
                    ['top', '顶部']
                  ] as Array<[PenDockPlacement, string]>
                ).map(([edge, label]) => (
                  <button
                    key={edge}
                    type="button"
                    className={`landing-mini-tab ${dockSide === edge ? 'active' : ''}`}
                    onClick={() => setDockSide(edge)}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>

            <div className="landing-paper-stage">
              <div className="landing-paper-content">
                <div className="landing-paper-title">拉格朗日中值定理与积分恒等式</div>
                <p className="landing-paper-line">
                  若函数在闭区间连续且开区间可导，则必存在一点满足：
                </p>
                <div className="landing-math-chip-row">
                  <div className="landing-math-chip">
                    <MathView latex="f'(\xi) = \frac{f(b) - f(a)}{b - a}" displayMode />
                  </div>
                  <div className="landing-math-chip">
                    <MathView latex="\int_{-\infty}^{+\infty} e^{-x^2}\,dx = \sqrt{\pi}" displayMode />
                  </div>
                </div>
                <svg className="landing-demo-ink" viewBox="0 0 360 72" fill="none">
                  <path
                    d="M16 42 C 58 14, 96 58, 152 28 C 206 2, 248 56, 336 22"
                    stroke={activeInkColor}
                    strokeWidth="3.5"
                    strokeLinecap="round"
                  />
                  <path
                    d="M28 54 L 184 50"
                    stroke="#F59E0B"
                    strokeWidth="12"
                    strokeLinecap="round"
                    opacity="0.34"
                  />
                </svg>
              </div>

              {/* Authentic PenNibSvg Dock positioned dynamically */}
              <div className={`landing-live-dock edge-${dockSide}`}>
                <div className="landing-live-dock-tools">
                  {PEN_TOOLS.map((t) => (
                    <button
                      key={t.tool}
                      type="button"
                      className={`landing-dock-nib ${activePenTool === t.tool ? 'active' : ''}`}
                      onClick={() => setActivePenTool(t.tool)}
                      title={t.label}
                    >
                      <PenNibSvg
                        tool={t.tool}
                        inkColor={activeInkColor}
                        active={activePenTool === t.tool}
                        placement={dockSide}
                      />
                    </button>
                  ))}
                </div>
                <div className="landing-live-dock-colors">
                  {['#1E293B', '#2563EB', '#DC2626', '#0F766E'].map((hex) => (
                    <button
                      key={hex}
                      type="button"
                      className={`landing-color-well ${activeInkColor === hex ? 'active' : ''}`}
                      style={{ background: hex }}
                      onClick={() => setActiveInkColor(hex)}
                      aria-label={`选择墨色 ${hex}`}
                    />
                  ))}
                </div>
              </div>
            </div>
          </div>

          {/* Right Panel: Multi-Note Tabs & Dual Split Showcase */}
          <div id="split" className="landing-craft-panel">
            <div className="landing-craft-head">
              <div>
                <h3>多笔记页签与左右双屏对照</h3>
                <p>像现代专业工作台一样同时挂起多个笔记页签，一键开启双篇左右分屏并自由拖拽分配比例。</p>
              </div>
              <div className="landing-dock-switcher" role="group" aria-label="切换分屏示例场景">
                <button
                  type="button"
                  className={`landing-mini-tab ${splitScene === 'map-doc' ? 'active' : ''}`}
                  onClick={() => setSplitScene('map-doc')}
                >
                  导图 + 纸页笔记
                </button>
                <button
                  type="button"
                  className={`landing-mini-tab ${splitScene === 'pdf-map' ? 'active' : ''}`}
                  onClick={() => setSplitScene('pdf-map')}
                >
                  PDF 讲义 + 导图
                </button>
              </div>
            </div>

            <div className="landing-split-preview">
              <div className="landing-mock-tabbar">
                <span className="landing-mock-tab">书案</span>
                <span className="landing-mock-tab active">
                  {splitScene === 'map-doc' ? '微积分推导纸页' : '高等数学讲义 PDF'}
                </span>
                <span className="landing-mock-tab split">
                  {splitScene === 'map-doc' ? '用户体验脑暴（分屏）' : '核心定理脑图（分屏）'}
                </span>
              </div>
              <div className="landing-split-columns">
                <div className="landing-split-pane left">
                  <div className="landing-pane-head">
                    <FileText size={14} weight="duotone" />
                    <span>{splitScene === 'map-doc' ? '流式混合纸页' : 'PDF 原文摘录划词'}</span>
                  </div>
                  <div className="landing-pane-body">
                    <div className="landing-doc-line strong" />
                    <div className="landing-doc-line" />
                    <div className="landing-doc-quote">
                      {splitScene === 'map-doc' ? (
                        <>
                          支持直接键入行内公式 <MathView latex="e^{i\pi}+1=0" /> 与多级文集归档
                        </>
                      ) : (
                        '划词框选公式段落即可拖拽至右侧知识导图生成关联节点'
                      )}
                    </div>
                    <div className="landing-doc-line short" />
                  </div>
                </div>
                <div className="landing-split-divider">
                  <Columns size={13} />
                </div>
                <div className="landing-split-pane right">
                  <div className="landing-pane-head">
                    <Graph size={14} weight="duotone" />
                    <span>无限思维导图画布</span>
                  </div>
                  <div className="landing-pane-body">
                    <svg viewBox="0 0 220 140" width="100%" height="140">
                      <path d="M58 70 C 92 70, 96 32, 128 32" stroke="#2563EB" strokeWidth="2.4" fill="none" />
                      <path d="M58 70 C 92 70, 96 106, 128 106" stroke="#0F766E" strokeWidth="2.4" fill="none" />
                      <rect x="8" y="54" width="54" height="32" rx="8" fill="#EFF6FF" stroke="#2563EB" strokeWidth="1.8" />
                      <text x="35" y="74" textAnchor="middle" fontSize="10" fontWeight="700" fill="#1E3A8A">
                        定理主干
                      </text>
                      <rect x="128" y="16" width="84" height="32" rx="8" fill="#FFFFFF" stroke="#2563EB" strokeWidth="1.5" />
                      <text x="170" y="36" textAnchor="middle" fontSize="10" fontWeight="600" fill="#1E293B">
                        微分几何推论
                      </text>
                      <rect x="128" y="90" width="84" height="32" rx="8" fill="#FFFFFF" stroke="#0F766E" strokeWidth="1.5" />
                      <text x="170" y="110" textAnchor="middle" fontSize="10" fontWeight="600" fill="#1E293B">
                        立体网状展开
                      </text>
                    </svg>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Closing Invitation Band */}
      <section className="landing-cta-band">
        <div className="landing-cta-card">
          <div>
            <h2>开启你的墨图个人书案</h2>
            <p>支持账号密码本地 PBKDF2 加密验证与独立文集数据隔离，即刻进入澄明沉浸的思考工作台。</p>
          </div>
          <div className="landing-cta-actions">
            {currentUser && onEnterWorkspace ? (
              <button type="button" className="landing-btn-hero" onClick={onEnterWorkspace}>
                <span>回到工作台（{currentUser.displayName}）</span>
                <ArrowRight size={17} weight="bold" />
              </button>
            ) : (
              <>
                <button type="button" className="landing-btn-hero" onClick={() => onOpenAuth('login')}>
                  <SignIn size={17} weight="bold" />
                  <span>登录工作台</span>
                </button>
                <button
                  type="button"
                  className="landing-btn-secondary"
                  onClick={() => onOpenAuth('register')}
                >
                  <UserPlus size={17} />
                  <span>注册新账号</span>
                </button>
              </>
            )}
          </div>
        </div>

        <footer className="landing-footer">
          <div className="landing-footer-brand">
            <span className="landing-footer-mark">墨</span>
            <span>墨图 MoTu · 纸砚沉浸手写、思维导图与立体几何工作台</span>
          </div>
          <div className="landing-footer-meta">
            <LockKey size={13} />
            <span>WebCrypto PBKDF2-SHA256 客户端加密 · IndexedDB 离线持久化</span>
          </div>
        </footer>
      </section>
    </div>
  );
};
