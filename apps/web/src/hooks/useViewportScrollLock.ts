import { useEffect } from 'react';

const LOCKED_SHELL_SELECTOR =
  '.motu-app-frame, .motu-workspace-stage, .motu-split-pane, .editor-shell, .map-viewport, .doc-workspace, .doc-body-wrap';

/**
 * 平板/移动端软键盘防错位锁：
 * 鸿蒙 / iPadOS / Android 浏览器在聚焦 transform 画布内的 <input> 打字（尤其使用中文输入法）时，
 * 浏览器引擎会对 overflow:hidden 容器强行写入 scrollTop > 0，导致顶栏滚出画面、底部工具栏卡在屏幕正中间且无法滑回。
 * 本钩子在捕获阶段拦截此类非滚动壳层的隐藏偏移并立即归零。
 */
export function useViewportScrollLock(): void {
  useEffect(() => {
    const resetLockedContainers = () => {
      if (window.scrollX !== 0 || window.scrollY !== 0) {
        window.scrollTo(0, 0);
      }
      const docEl = document.documentElement;
      const body = document.body;
      const root = document.getElementById('root');
      for (const el of [docEl, body, root]) {
        if (el && (el.scrollTop !== 0 || el.scrollLeft !== 0)) {
          el.scrollTop = 0;
          el.scrollLeft = 0;
        }
      }
      const shells = document.querySelectorAll<HTMLElement>(LOCKED_SHELL_SELECTOR);
      shells.forEach((shell) => {
        if (shell.scrollTop !== 0 || shell.scrollLeft !== 0) {
          shell.scrollTop = 0;
          shell.scrollLeft = 0;
        }
      });
    };

    const onScrollCapture = (event: Event) => {
      const target = event.target;
      if (target === document || target === document.documentElement || target === document.body) {
        resetLockedContainers();
        return;
      }
      if (target instanceof HTMLElement && target.matches(LOCKED_SHELL_SELECTOR)) {
        target.scrollTop = 0;
        target.scrollLeft = 0;
      }
    };

    const scheduleReset = () => {
      resetLockedContainers();
      requestAnimationFrame(resetLockedContainers);
      window.setTimeout(resetLockedContainers, 80);
      window.setTimeout(resetLockedContainers, 260);
    };

    window.addEventListener('scroll', onScrollCapture, { capture: true, passive: true });
    document.addEventListener('focusin', scheduleReset, true);
    document.addEventListener('focusout', scheduleReset, true);
    document.addEventListener('compositionend', scheduleReset, true);
    const vv = window.visualViewport;
    vv?.addEventListener('resize', scheduleReset);
    vv?.addEventListener('scroll', scheduleReset);

    return () => {
      window.removeEventListener('scroll', onScrollCapture, true);
      document.removeEventListener('focusin', scheduleReset, true);
      document.removeEventListener('focusout', scheduleReset, true);
      document.removeEventListener('compositionend', scheduleReset, true);
      vv?.removeEventListener('resize', scheduleReset);
      vv?.removeEventListener('scroll', scheduleReset);
    };
  }, []);
}
