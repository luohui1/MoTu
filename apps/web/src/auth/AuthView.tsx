import React, { useState } from 'react';
import { ArrowLeft, Eye, EyeSlash, LockKey, SignIn, UserPlus, WarningCircle } from '@phosphor-icons/react';
import { AuthUser, loginWithEmailPassword, registerAccount } from './authStore';

interface AuthViewProps {
  initialMode?: 'login' | 'register';
  onAuthenticated: (user: AuthUser) => void;
  onBackToLanding?: () => void;
}

export const AuthView: React.FC<AuthViewProps> = ({
  initialMode = 'login',
  onAuthenticated,
  onBackToLanding
}) => {
  const [mode, setMode] = useState<'login' | 'register'>(initialMode);
  const [email, setEmail] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [rememberMe, setRememberMe] = useState(true);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const switchMode = (next: 'login' | 'register') => {
    setMode(next);
    setError('');
    setPassword('');
    setConfirmPassword('');
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busy) return;
    setError('');

    if (mode === 'register' && password !== confirmPassword) {
      setError('两次输入的密码不一致，请核对后重试');
      return;
    }

    setBusy(true);
    try {
      const user =
        mode === 'login'
          ? await loginWithEmailPassword(email, password, rememberMe)
          : await registerAccount(email, displayName, password, rememberMe);
      onAuthenticated(user);
    } catch (err) {
      setError(err instanceof Error ? err.message : '登录验证失败，请重试');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="auth-screen">
      {onBackToLanding && (
        <button type="button" className="auth-back-btn" onClick={onBackToLanding}>
          <ArrowLeft size={15} weight="bold" />
          <span>返回产品主页</span>
        </button>
      )}
      <div className="auth-card">
        <div className="auth-brand-header">
          <div className="desk-brand-mark auth-brand-mark">墨</div>
          <div className="auth-brand-copy">
            <h1 className="auth-brand-title">墨图 MoTu</h1>
            <p className="auth-brand-sub">手写批注 · 思维导图 · 多页签知识工作台</p>
          </div>
        </div>

        <div className="auth-mode-tabs" role="tablist" aria-label="登录或注册">
          <button
            type="button"
            role="tab"
            aria-selected={mode === 'login'}
            className={`auth-mode-tab ${mode === 'login' ? 'active' : ''}`}
            onClick={() => switchMode('login')}
          >
            账号登录
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={mode === 'register'}
            className={`auth-mode-tab ${mode === 'register' ? 'active' : ''}`}
            onClick={() => switchMode('register')}
          >
            注册新账号
          </button>
        </div>

        <form className="auth-form" onSubmit={handleSubmit} noValidate>
          <div className="auth-field">
            <label className="auth-label" htmlFor="motu-auth-email">
              邮箱账号
            </label>
            <input
              id="motu-auth-email"
              className="auth-input"
              type="email"
              autoFocus
              autoComplete="username"
              value={email}
              onChange={(e) => {
                setEmail(e.target.value);
                if (error) setError('');
              }}
              placeholder="请输入邮箱账号"
            />
          </div>

          {mode === 'register' && (
            <div className="auth-field">
              <label className="auth-label" htmlFor="motu-auth-name">
                昵称
              </label>
              <input
                id="motu-auth-name"
                className="auth-input"
                type="text"
                autoComplete="nickname"
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                placeholder="昵称（可选，默认取邮箱前缀）"
              />
            </div>
          )}

          <div className="auth-field">
            <label className="auth-label" htmlFor="motu-auth-password">
              登录密码
            </label>
            <div className="auth-password-wrap">
              <input
                id="motu-auth-password"
                className="auth-input auth-password-input"
                type={showPassword ? 'text' : 'password'}
                autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
                value={password}
                onChange={(e) => {
                  setPassword(e.target.value);
                  if (error) setError('');
                }}
                placeholder={mode === 'login' ? '请输入登录密码' : '设置密码（至少 6 位）'}
              />
              <button
                type="button"
                className="auth-eye-btn"
                onClick={() => setShowPassword((v) => !v)}
                aria-label={showPassword ? '隐藏密码' : '显示密码'}
                title={showPassword ? '隐藏密码' : '显示密码'}
              >
                {showPassword ? <EyeSlash size={16} /> : <Eye size={16} />}
              </button>
            </div>
          </div>

          {mode === 'register' && (
            <div className="auth-field">
              <label className="auth-label" htmlFor="motu-auth-confirm">
                确认密码
              </label>
              <input
                id="motu-auth-confirm"
                className="auth-input"
                type={showPassword ? 'text' : 'password'}
                autoComplete="new-password"
                value={confirmPassword}
                onChange={(e) => {
                  setConfirmPassword(e.target.value);
                  if (error) setError('');
                }}
                placeholder="再次输入密码"
              />
            </div>
          )}

          <div className="auth-options-row">
            <label className="auth-remember-label">
              <input
                type="checkbox"
                checked={rememberMe}
                onChange={(e) => setRememberMe(e.target.checked)}
              />
              <span>记住登录状态</span>
            </label>
            <span className="auth-security-badge" title="浏览器 WebCrypto PBKDF2-SHA256 校验">
              <LockKey size={13} weight="duotone" />
              <span>PBKDF2 加密</span>
            </span>
          </div>

          {error && (
            <div className="auth-error-banner" role="alert">
              <WarningCircle size={16} weight="fill" style={{ flexShrink: 0 }} />
              <span>{error}</span>
            </div>
          )}

          <button type="submit" className="auth-submit-btn" disabled={busy}>
            {mode === 'login' ? <SignIn size={17} weight="bold" /> : <UserPlus size={17} weight="bold" />}
            <span>{busy ? '验证中…' : mode === 'login' ? '登录工作台' : '注册并进入工作台'}</span>
          </button>
        </form>

        <div className="auth-footer-note">
          每个登录账号拥有独立的文集目录、笔记页签与本地加密存储空间
        </div>
      </div>
    </div>
  );
};
