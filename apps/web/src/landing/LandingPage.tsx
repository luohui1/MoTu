import React, { Suspense, lazy, useState } from 'react';
import { ArrowRight } from '@phosphor-icons/react';
import { AuthUser } from '../auth/authStore';
import { AuthView } from '../auth/AuthView';
import type { StagePreset } from './LandingStage3D';
import '../styles/landing.css';

const LandingStage3D = lazy(() => import('./LandingStage3D'));

interface LandingPageProps {
  currentUser?: AuthUser | null;
  onAuthenticated: (user: AuthUser) => void;
  onEnterWorkspace?: () => void;
}

export const LandingPage: React.FC<LandingPageProps> = ({
  currentUser,
  onAuthenticated,
  onEnterWorkspace
}) => {
  const [preset, setPreset] = useState<StagePreset>('exploded');

  return (
    <div className="landing-scroll-root">
      <header className="landing-topbar">
        <div className="landing-brand">
          <div className="desk-brand-mark" style={{ width: 32, height: 32, borderRadius: 9 }}>
            墨
          </div>
          <span className="landing-brand-title">墨图 MoTu</span>
        </div>

        {currentUser && onEnterWorkspace ? (
          <button type="button" className="landing-btn-primary" onClick={onEnterWorkspace}>
            <span>返回工作台</span>
            <ArrowRight size={14} weight="bold" />
          </button>
        ) : (
          <span className="landing-env-pill">Web · iPad · 本地加密</span>
        )}
      </header>

      <main className="landing-main">
        <div className="landing-left">
          <h1 className="landing-title">手写、导图与立体几何，收于一页。</h1>
          <p className="landing-subtitle">
            轻量纯粹的跨介质笔记工作台，支持压感笔盒、离线公式识别与分账号独立存储。
          </p>

          {currentUser && onEnterWorkspace ? (
            <div className="landing-resume-card">
              <div className="landing-resume-user">
                <span
                  className="sidebar-account-avatar"
                  style={{ background: currentUser.avatarColor, width: 36, height: 36, fontSize: 15 }}
                >
                  {currentUser.displayName.slice(0, 1).toUpperCase()}
                </span>
                <div>
                  <div style={{ fontSize: 15, fontWeight: 700, color: '#111827' }}>
                    {currentUser.displayName}
                  </div>
                  <div style={{ fontSize: 12.5, color: '#6B7280' }}>{currentUser.email}</div>
                </div>
              </div>
              <button
                type="button"
                className="auth-submit-btn"
                style={{ width: '100%' }}
                onClick={onEnterWorkspace}
              >
                <span>进入我的工作台</span>
                <ArrowRight size={16} weight="bold" />
              </button>
            </div>
          ) : (
            <AuthView embedded onAuthenticated={onAuthenticated} />
          )}
        </div>

        <div className="landing-right">
          <Suspense
            fallback={
              <div className="landing-stage-loading">
                <div className="landing-stage-spinner" />
              </div>
            }
          >
            <LandingStage3D preset={preset} onChangePreset={setPreset} />
          </Suspense>
        </div>
      </main>
    </div>
  );
};
