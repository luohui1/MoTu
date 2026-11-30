import React, { useEffect, useMemo, useState } from 'react';
import { CheckCircle2, Eye, EyeOff, GraduationCap, RotateCw, Sparkles, X } from 'lucide-react';
import { MindNode, NoteItem, ReviewCardState } from '../types';
import { MathView } from '../formula/MathView';

interface ReviewModalProps {
  open: boolean;
  notes: NoteItem[];
  scopeNoteId?: string | null;
  onUpdateReview: (noteId: string, nodeId: string, nextReview: ReviewCardState) => void;
  onClose: () => void;
}

interface ReviewItem {
  noteId: string;
  noteTitle: string;
  node: MindNode;
  parentTitle: string;
  childTitles: string[];
}

function scheduleFsrs(prev: ReviewCardState | undefined, rating: 1 | 2 | 3 | 4): ReviewCardState {
  const now = Date.now();
  const baseStab = prev?.stability ?? 1;
  const baseDiff = prev?.difficulty ?? 5;
  const reps = (prev?.reps ?? 0) + 1;
  let nextStab = baseStab;
  let nextDiff = baseDiff;
  let delayMs = 60_000;

  if (rating === 1) {
    // 忘记 -> 重置为 1 分钟复习
    nextStab = Math.max(0.5, baseStab * 0.45);
    nextDiff = Math.min(10, baseDiff + 0.8);
    delayMs = 60_000;
  } else if (rating === 2) {
    // 困难 -> 10 分钟
    nextStab = baseStab * 1.15;
    nextDiff = Math.min(10, baseDiff + 0.3);
    delayMs = 10 * 60_000;
  } else if (rating === 3) {
    // 良好 -> 1 天起按稳定性递增
    nextStab = Math.max(1, baseStab * 2.1);
    delayMs = Math.round(nextStab * 86400_000);
  } else {
    // 轻松 -> 4 天起大幅延长间隔
    nextStab = Math.max(4, baseStab * 3.1);
    nextDiff = Math.max(1, baseDiff - 0.5);
    delayMs = Math.round(nextStab * 86400_000);
  }

  return {
    stability: Number(nextStab.toFixed(2)),
    difficulty: Number(nextDiff.toFixed(2)),
    reps,
    lapses: (prev?.lapses ?? 0) + (rating === 1 ? 1 : 0),
    lastReviewAt: now,
    dueAt: now + delayMs
  };
}

export const ReviewModal: React.FC<ReviewModalProps> = ({
  open,
  notes,
  scopeNoteId,
  onUpdateReview,
  onClose
}) => {
  const [tab, setTab] = useState<'flashcard' | 'cloze'>('flashcard');
  const [idx, setIdx] = useState(0);
  const [flipped, setFlipped] = useState(false);
  const [revealedIds, setRevealedIds] = useState<Record<string, boolean>>({});
  const [completedCount, setCompletedCount] = useState(0);

  const items = useMemo<ReviewItem[]>(() => {
    const targetNotes = scopeNoteId
      ? notes.filter((n) => n.id === scopeNoteId && !n.trashed)
      : notes.filter((n) => !n.trashed && n.mapDoc?.nodes?.length);

    const list: ReviewItem[] = [];
    for (const n of targetNotes) {
      const nodes = n.mapDoc?.nodes ?? [];
      if (nodes.length === 0) continue;
      const byId = new Map(nodes.map((x) => [x.id, x]));
      const flagged = nodes.filter((x) => x.flashcard || x.formula || x.pdfQuote || x.body);
      const pool = flagged.length > 0 ? flagged : nodes.filter((x) => x.parentId !== null).slice(0, 8);
      for (const node of pool) {
        const kids = nodes.filter((k) => k.parentId === node.id).map((k) => k.title).filter(Boolean);
        list.push({
          noteId: n.id,
          noteTitle: n.title || '未命名导图',
          node,
          parentTitle: node.parentId ? byId.get(node.parentId)?.title ?? '根节点' : '核心主题',
          childTitles: kids
        });
      }
    }
    return list;
  }, [notes, scopeNoteId]);

  useEffect(() => {
    if (open) {
      setIdx(0);
      setFlipped(false);
      setRevealedIds({});
      setCompletedCount(0);
    }
  }, [open, scopeNoteId]);

  if (!open) return null;

  const cur = items.length > 0 ? items[idx % items.length] : null;

  const handleRate = (rating: 1 | 2 | 3 | 4) => {
    if (!cur) return;
    const nextRev = scheduleFsrs(cur.node.review, rating);
    onUpdateReview(cur.noteId, cur.node.id, nextRev);
    setCompletedCount((c) => c + 1);
    setFlipped(false);
    setIdx((i) => (i + 1) % Math.max(1, items.length));
  };

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal-card" style={{ maxWidth: 660 }} onClick={(e) => e.stopPropagation()}>
        <div className="modal-head">
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <div className="brand-logo" style={{ width: 32, height: 32, borderRadius: 9 }}>
              <GraduationCap size={17} color="#fff" />
            </div>
            <div>
              <div style={{ fontSize: 15, fontWeight: 700 }}>FSRS 闪卡复习与导图挖空记忆</div>
              <div style={{ fontSize: 11.5, color: 'var(--text-tertiary)' }}>
                待复习 {items.length} 张知识点卡片 · 本轮已巩固 {completedCount} 题
              </div>
            </div>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
            <button
              type="button"
              className={`pill-tab ${tab === 'flashcard' ? 'active' : ''}`}
              onClick={() => setTab('flashcard')}
            >
              3D 翻转闪卡
            </button>
            <button
              type="button"
              className={`pill-tab ${tab === 'cloze' ? 'active' : ''}`}
              onClick={() => setTab('cloze')}
            >
              分支挖空自测
            </button>
            <button type="button" className="icon-round-btn" onClick={onClose}>
              <X size={17} />
            </button>
          </div>
        </div>

        <div className="modal-body">
          {!cur ? (
            <div style={{ padding: 36, textAlign: 'center', color: 'var(--text-tertiary)', fontSize: 13.5 }}>
              当前暂无导图记忆卡片。在导图卡片「详情」中勾选“加入闪卡队列”或添加公式即可自动入池。
            </div>
          ) : tab === 'flashcard' ? (
            <>
              <div
                className="review-stage-card"
                style={{ cursor: 'pointer' }}
                onClick={() => setFlipped((f) => !f)}
              >
                <div style={{ fontSize: 11.5, fontWeight: 600, color: 'var(--text-tertiary)' }}>
                  {cur.noteTitle} · {cur.parentTitle} · 卡片 {(idx % items.length) + 1}/{items.length}
                </div>

                <div style={{ fontSize: 21, fontWeight: 800, color: 'var(--text-primary)' }}>
                  {cur.node.title || '(公式/摘录推导卡)'}
                </div>

                {!flipped ? (
                  <div style={{ display: 'inline-flex', alignItems: 'center', gap: 6, color: 'var(--accent)', fontSize: 13, fontWeight: 600 }}>
                    <RotateCw size={14} />
                    <span>回想公式与核心细节，点击卡片翻面核对答案</span>
                  </div>
                ) : (
                  <div
                    style={{
                      width: '100%',
                      paddingTop: 14,
                      borderTop: '1px dashed var(--line-strong)',
                      display: 'flex',
                      flexDirection: 'column',
                      gap: 10,
                      alignItems: 'center'
                    }}
                  >
                    {cur.node.formula && <MathView latex={cur.node.formula} displayMode />}
                    {cur.node.body && (
                      <div style={{ fontSize: 13.5, color: 'var(--text-secondary)', maxWidth: 520, lineHeight: 1.6 }}>
                        {cur.node.body}
                      </div>
                    )}
                    {cur.node.pdfQuote && (
                      <div
                        style={{
                          padding: '7px 12px',
                          borderRadius: 10,
                          background: 'var(--accent-soft)',
                          color: 'var(--accent)',
                          fontSize: 12
                        }}
                      >
                        [PDF P.{cur.node.pdfPage ?? 1}] {cur.node.pdfQuote}
                      </div>
                    )}
                    {cur.childTitles.length > 0 && (
                      <div style={{ fontSize: 12, color: 'var(--text-tertiary)' }}>
                        下级分支：{cur.childTitles.join(' · ')}
                      </div>
                    )}
                    {!cur.node.formula && !cur.node.body && !cur.node.pdfQuote && cur.childTitles.length === 0 && (
                      <div style={{ fontSize: 12.5, color: '#1ca872', display: 'flex', alignItems: 'center', gap: 5 }}>
                        <CheckCircle2 size={14} />
                        <span>已掌握核心概念：{cur.node.title}</span>
                      </div>
                    )}
                  </div>
                )}
              </div>

              {flipped ? (
                <div className="review-grade-grid">
                  <button type="button" className="review-grade-btn" style={{ color: '#e04457' }} onClick={() => handleRate(1)}>
                    <span>完全忘记</span>
                    <span style={{ fontSize: 11, opacity: 0.75 }}>1 分钟后</span>
                  </button>
                  <button type="button" className="review-grade-btn" style={{ color: '#e59917' }} onClick={() => handleRate(2)}>
                    <span>有点吃力</span>
                    <span style={{ fontSize: 11, opacity: 0.75 }}>10 分钟后</span>
                  </button>
                  <button type="button" className="review-grade-btn" style={{ color: '#245bdb' }} onClick={() => handleRate(3)}>
                    <span>顺利回忆</span>
                    <span style={{ fontSize: 11, opacity: 0.75 }}>
                      {Math.max(1, Math.round((cur.node.review?.stability ?? 1) * 2.1))} 天后
                    </span>
                  </button>
                  <button type="button" className="review-grade-btn" style={{ color: '#1ca872' }} onClick={() => handleRate(4)}>
                    <span>秒答轻松</span>
                    <span style={{ fontSize: 11, opacity: 0.75 }}>
                      {Math.max(4, Math.round((cur.node.review?.stability ?? 1) * 3.1))} 天后
                    </span>
                  </button>
                </div>
              ) : (
                <div style={{ display: 'flex', justifyContent: 'center' }}>
                  <button type="button" className="btn-primary" onClick={() => setFlipped(true)}>
                    <Sparkles size={15} />
                    <span>显示答案与公式</span>
                  </button>
                </div>
              )}
            </>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8, maxHeight: 360, overflowY: 'auto' }}>
              {items.map((it) => {
                const isRevealed = Boolean(revealedIds[it.node.id]);
                return (
                  <div
                    key={`${it.noteId}_${it.node.id}`}
                    style={{
                      padding: '10px 14px',
                      borderRadius: 12,
                      border: '1px solid var(--line-subtle)',
                      background: 'var(--bg-paper)',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: 12
                    }}
                  >
                    <div style={{ minWidth: 0, flex: 1 }}>
                      <div style={{ fontSize: 11.5, color: 'var(--text-tertiary)' }}>{it.parentTitle}</div>
                      <div style={{ fontSize: 14, fontWeight: 700, marginBottom: 4 }}>{it.node.title || '公式卡'}</div>
                      {isRevealed ? (
                        <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                          {it.node.formula && <MathView latex={it.node.formula} />}
                          {it.node.body && <span style={{ fontSize: 12.5, color: 'var(--text-secondary)' }}>{it.node.body}</span>}
                          {!it.node.formula && !it.node.body && (
                            <span style={{ fontSize: 12.5, color: 'var(--text-secondary)' }}>
                              {it.childTitles.join(' / ') || it.node.pdfQuote || '概念已揭示'}
                            </span>
                          )}
                        </div>
                      ) : (
                        <div
                          onClick={() => setRevealedIds((p) => ({ ...p, [it.node.id]: true }))}
                          style={{
                            height: 24,
                            borderRadius: 6,
                            background: 'rgba(229, 153, 23, 0.25)',
                            border: '1px dashed #e59917',
                            display: 'flex',
                            alignItems: 'center',
                            padding: '0 10px',
                            fontSize: 12,
                            color: 'var(--star-gold)',
                            cursor: 'pointer'
                          }}
                        >
                          已挖空遮挡（点击揭开核对）
                        </div>
                      )}
                    </div>
                    <button
                      type="button"
                      className="icon-round-btn"
                      onClick={() => setRevealedIds((p) => ({ ...p, [it.node.id]: !p[it.node.id] }))}
                      title={isRevealed ? '重新遮挡' : '揭示答案'}
                    >
                      {isRevealed ? <EyeOff size={15} /> : <Eye size={15} />}
                    </button>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
