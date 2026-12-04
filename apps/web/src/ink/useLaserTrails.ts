import { useCallback, useEffect, useRef } from 'react';
import { InkStroke } from '../types';
import { LASER_TOTAL_MS, LaserTrail } from './strokeRenderer';

/**
 * 演示激光笔流光渐隐驱动器：
 * - 抬笔后将激光笔迹加入临时队列（绝不写入持久化文档数据）
 * - 仅在存在活动激光笔迹时启动 60fps requestAnimationFrame 渐隐重绘，全部消散后自动休眠零耗电
 */
export function useLaserTrails(onRedraw: () => void) {
  const trailsRef = useRef<LaserTrail[]>([]);
  const rafRef = useRef<number>(0);
  const redrawRef = useRef(onRedraw);
  redrawRef.current = onRedraw;

  const startLoop = useCallback(() => {
    if (rafRef.current) return;
    const step = () => {
      const now = performance.now();
      trailsRef.current = trailsRef.current.filter((t) => now - t.releasedAt < LASER_TOTAL_MS);
      redrawRef.current();
      if (trailsRef.current.length > 0) {
        rafRef.current = requestAnimationFrame(step);
      } else {
        rafRef.current = 0;
      }
    };
    rafRef.current = requestAnimationFrame(step);
  }, []);

  const pushLaserTrail = useCallback(
    (stroke: InkStroke) => {
      trailsRef.current = [
        ...trailsRef.current,
        { id: stroke.id, stroke, releasedAt: performance.now() }
      ];
      startLoop();
    },
    [startLoop]
  );

  useEffect(() => {
    return () => {
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
    };
  }, []);

  return { trailsRef, pushLaserTrail };
}
