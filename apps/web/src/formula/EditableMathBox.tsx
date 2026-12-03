import React, { useEffect, useMemo, useRef, useState } from 'react';
import { latexToMathAst, MathAtom, MathRow, updateMathSlot } from './formulaAst';

interface EditableMathBoxProps {
  latex: string;
  editable?: boolean;
  fontSize?: number;
  color?: string;
  autoFocusFirstEmpty?: boolean;
  onChangeLatex?: (nextLatex: string) => void;
  onActiveSlotChange?: (slotId: string | null) => void;
  onDone?: () => void;
  className?: string;
}

function collectSlotOrder(row: MathRow, out: Array<{ id: string; value: string; slotKind: 'num' | 'ident' | 'empty' }>): void {
  const pushAtom = (atom: MathAtom) => {
    switch (atom.type) {
      case 'slot':
        out.push({ id: atom.id, value: atom.value, slotKind: atom.slotKind });
        break;
      case 'frac':
        collectSlotOrder(atom.num, out);
        collectSlotOrder(atom.den, out);
        break;
      case 'sqrt':
        if (atom.index) collectSlotOrder(atom.index, out);
        collectSlotOrder(atom.body, out);
        break;
      case 'script':
        pushAtom(atom.base);
        if (atom.sub) collectSlotOrder(atom.sub, out);
        if (atom.sup) collectSlotOrder(atom.sup, out);
        break;
      case 'bigop':
        if (atom.sub) collectSlotOrder(atom.sub, out);
        if (atom.sup) collectSlotOrder(atom.sup, out);
        break;
      case 'paren':
        collectSlotOrder(atom.inner, out);
        break;
      case 'matrix':
        atom.rows.forEach((cells) => cells.forEach((c) => collectSlotOrder(c, out)));
        break;
    }
  };
  row.items.forEach(pushAtom);
}

function cleanDelim(d: string): string {
  if (!d || d === '.') return '';
  if (d === '\\{') return '{';
  if (d === '\\}') return '}';
  if (d === '\\|') return '‖';
  return d;
}

export const EditableMathBox: React.FC<EditableMathBoxProps> = ({
  latex,
  editable = true,
  fontSize = 18,
  color,
  autoFocusFirstEmpty = false,
  onChangeLatex,
  onActiveSlotChange,
  onDone,
  className
}) => {
  const ast = useMemo(() => latexToMathAst(latex), [latex]);
  const slotList = useMemo(() => {
    const arr: Array<{ id: string; value: string; slotKind: 'num' | 'ident' | 'empty' }> = [];
    collectSlotOrder(ast, arr);
    return arr;
  }, [ast]);

  const [editingSlotId, setEditingSlotId] = useState<string | null>(null);
  const [draft, setDraft] = useState('');
  const inputRef = useRef<HTMLInputElement>(null);
  const autoFocusedRef = useRef(false);

  const beginEdit = (id: string, value: string, slotKind?: 'num' | 'ident' | 'empty') => {
    if (!editable) return;
    setEditingSlotId(id);
    setDraft(slotKind === 'empty' || value === '\\square' ? '' : value);
    onActiveSlotChange?.(id);
    requestAnimationFrame(() => {
      inputRef.current?.focus({ preventScroll: true });
      inputRef.current?.select();
    });
  };

  useEffect(() => {
    if (!editable || !autoFocusFirstEmpty || autoFocusedRef.current || slotList.length === 0) return;
    const firstEmpty = slotList.find((s) => s.slotKind === 'empty') ?? slotList[0];
    if (firstEmpty) {
      autoFocusedRef.current = true;
      beginEdit(firstEmpty.id, firstEmpty.value, firstEmpty.slotKind);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [autoFocusFirstEmpty, editable, slotList.length]);

  const commitSlot = (id: string, valueToSave: string) => {
    const nextLatex = updateMathSlot(latex, id, valueToSave);
    if (nextLatex !== latex) {
      onChangeLatex?.(nextLatex);
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>, id: string) => {
    e.stopPropagation();
    if (e.key === 'Enter') {
      e.preventDefault();
      commitSlot(id, draft);
      setEditingSlotId(null);
      onActiveSlotChange?.(null);
      onDone?.();
    } else if (e.key === 'Escape') {
      e.preventDefault();
      setEditingSlotId(null);
      onActiveSlotChange?.(null);
      onDone?.();
    } else if (e.key === 'Tab') {
      e.preventDefault();
      commitSlot(id, draft);
      const idx = slotList.findIndex((s) => s.id === id);
      const nextIdx = e.shiftKey ? idx - 1 : idx + 1;
      if (idx >= 0 && nextIdx >= 0 && nextIdx < slotList.length) {
        const target = slotList[nextIdx];
        beginEdit(target.id, target.value, target.slotKind);
      } else {
        setEditingSlotId(null);
        onActiveSlotChange?.(null);
        onDone?.();
      }
    }
  };

  const renderRow = (row: MathRow): React.ReactNode => {
    if (row.items.length === 0) {
      return <span style={{ opacity: 0.45 }}>□</span>;
    }
    return (
      <span style={{ display: 'inline-flex', alignItems: 'center', gap: 1 }}>
        {row.items.map((atom) => renderAtom(atom))}
      </span>
    );
  };

  const renderAtom = (atom: MathAtom): React.ReactNode => {
    switch (atom.type) {
      case 'slot': {
        const isEditing = editable && editingSlotId === atom.id;
        if (isEditing) {
          return (
            <input
              key={atom.id}
              ref={inputRef}
              type="text"
              className="math-slot-input"
              style={{ width: `${Math.max(24, draft.length * 10 + 12)}px` }}
              value={draft}
              onPointerDown={(e) => e.stopPropagation()}
              onMouseDown={(e) => e.stopPropagation()}
              onClick={(e) => e.stopPropagation()}
              onChange={(e) => setDraft(e.target.value)}
              onBlur={() => {
                commitSlot(atom.id, draft);
                setEditingSlotId(null);
                onActiveSlotChange?.(null);
              }}
              onKeyDown={(e) => handleKeyDown(e, atom.id)}
              aria-label="编辑公式数值"
            />
          );
        }
        return (
          <span
            key={atom.id}
            role={editable ? 'button' : undefined}
            tabIndex={editable ? 0 : undefined}
            className={`math-slot-chip ${editable ? 'editable' : ''} ${
              atom.slotKind === 'empty' ? 'is-empty' : atom.slotKind === 'ident' ? 'is-ident' : ''
            }`}
            title={editable ? '点击修改数值或变量 (Tab 跳下一项)' : undefined}
            onPointerDown={(e) => {
              if (editable) e.stopPropagation();
            }}
            onMouseDown={(e) => {
              if (editable) e.stopPropagation();
            }}
            onClick={(e) => {
              if (!editable) return;
              e.stopPropagation();
              beginEdit(atom.id, atom.value, atom.slotKind);
            }}
            onKeyDown={(e) => {
              if (editable && (e.key === 'Enter' || e.key === ' ')) {
                e.preventDefault();
                beginEdit(atom.id, atom.value, atom.slotKind);
              }
            }}
          >
            {atom.slotKind === 'empty' ? '□' : atom.value}
          </span>
        );
      }

      case 'op':
      case 'sym':
      case 'raw':
        return (
          <span
            key={atom.id}
            style={{
              padding: atom.latex === '=' || atom.latex === '+' || atom.latex === '-' ? '0 3px' : '0 1px',
              whiteSpace: 'pre'
            }}
          >
            {atom.display}
          </span>
        );

      case 'frac':
        return (
          <span key={atom.id} className="math-frac">
            <span className="math-frac-num">{renderRow(atom.num)}</span>
            <span className="math-frac-den">{renderRow(atom.den)}</span>
          </span>
        );

      case 'sqrt':
        return (
          <span key={atom.id} className="math-sqrt">
            {atom.index && <span className="math-sqrt-index">{renderRow(atom.index)}</span>}
            <span className="math-sqrt-rad">
              <svg
                width="12"
                height="24"
                viewBox="0 0 12 24"
                preserveAspectRatio="none"
                style={{ height: '1.25em', width: '0.58em', display: 'block', flexShrink: 0 }}
              >
                <polyline
                  points="0,14 4,22 11,1"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.6"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </svg>
            </span>
            <span className="math-sqrt-body">{renderRow(atom.body)}</span>
          </span>
        );

      case 'script':
        return (
          <span key={atom.id} className="math-script-wrap">
            {renderAtom(atom.base)}
            <span className="math-script-stack">
              {atom.sub && <span className="math-script-sub">{renderRow(atom.sub)}</span>}
              {atom.sup && <span className="math-script-sup">{renderRow(atom.sup)}</span>}
            </span>
          </span>
        );

      case 'bigop':
        return (
          <span key={atom.id} className="math-bigop">
            {atom.sup && <span className="math-bigop-limit">{renderRow(atom.sup)}</span>}
            <span className="math-bigop-sym">{atom.sym}</span>
            {atom.sub && <span className="math-bigop-limit">{renderRow(atom.sub)}</span>}
          </span>
        );

      case 'paren': {
        const l = cleanDelim(atom.left);
        const r = cleanDelim(atom.right);
        return (
          <span key={atom.id} style={{ display: 'inline-flex', alignItems: 'center', gap: 1 }}>
            {l && <span style={{ fontWeight: 400 }}>{l}</span>}
            {renderRow(atom.inner)}
            {r && <span style={{ fontWeight: 400 }}>{r}</span>}
          </span>
        );
      }

      case 'matrix': {
        const cols = Math.max(1, ...atom.rows.map((r) => r.length));
        const leftB = atom.env === 'bmatrix' ? '[' : atom.env === 'cases' ? '{' : '(';
        const rightB = atom.env === 'bmatrix' ? ']' : atom.env === 'cases' ? '' : ')';
        return (
          <span key={atom.id} className="math-matrix">
            <span className="math-matrix-bracket">{leftB}</span>
            <span
              className="math-matrix-grid"
              style={{ gridTemplateColumns: `repeat(${cols}, auto)` }}
            >
              {atom.rows.flatMap((cells, ri) =>
                cells.map((cell, ci) => (
                  <span key={`${ri}-${ci}`} style={{ display: 'inline-flex', justifyContent: 'center' }}>
                    {renderRow(cell)}
                  </span>
                ))
              )}
            </span>
            {rightB && <span className="math-matrix-bracket">{rightB}</span>}
          </span>
        );
      }
    }
  };

  if (!latex.trim()) {
    return (
      <span
        className={`math-slot-chip ${editable ? 'editable is-empty' : ''}`}
        style={{ fontSize, color }}
        onPointerDown={(e) => editable && e.stopPropagation()}
        onClick={(e) => {
          if (!editable) return;
          e.stopPropagation();
          onChangeLatex?.('\\square');
        }}
      >
        □ 公式待填入
      </span>
    );
  }

  return (
    <span
      className={`math-ast-root ${className ?? ''}`}
      style={{ fontSize, color }}
    >
      {renderRow(ast)}
    </span>
  );
};
