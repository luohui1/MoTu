import { RefObject, useEffect, useRef } from 'react';

/**
 * 统一的浮层"轻关闭"规则：
 *   - 在浮层（以及可选的触发按钮）之外任意位置按下指针 → 关闭
 *   - 按下 Esc → 关闭
 * 所有工具栏弹层 / 笔锋面板 / 停靠菜单共用，避免出现"弹出来关不掉"的浮层。
 */
export function useDismiss(
  open: boolean,
  onClose: () => void,
  refs: Array<RefObject<HTMLElement | null>>,
  opts?: { escape?: boolean; outside?: boolean }
): void {
  const closeRef = useRef(onClose);
  closeRef.current = onClose;
  const refsRef = useRef(refs);
  refsRef.current = refs;
  const escape = opts?.escape ?? true;
  const outside = opts?.outside ?? true;

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (e: PointerEvent) => {
      if (!outside) return;
      const target = e.target as Node | null;
      if (!target) return;
      const inside = refsRef.current.some((r) => r.current && r.current.contains(target));
      if (!inside) closeRef.current();
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (escape && e.key === 'Escape') closeRef.current();
    };
    // 捕获阶段监听：画布 / 编辑区常在冒泡阶段 stopPropagation，捕获阶段保证一定能收到
    document.addEventListener('pointerdown', onPointerDown, true);
    document.addEventListener('keydown', onKeyDown, true);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown, true);
      document.removeEventListener('keydown', onKeyDown, true);
    };
  }, [open, escape, outside]);
}
