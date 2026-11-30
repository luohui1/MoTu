import React, { useMemo } from 'react';
import katex from 'katex';
import { EditableMathBox } from './EditableMathBox';

interface MathViewProps {
  latex: string;
  displayMode?: boolean;
  className?: string;
}

/** 高性能 KaTeX 公式渲染组件 */
export const MathView: React.FC<MathViewProps> = ({ latex, displayMode = false, className = '' }) => {
  const html = useMemo(() => {
    const clean = latex.trim();
    if (!clean) return '';
    return katex.renderToString(clean, {
      displayMode,
      throwOnError: false,
      strict: false,
      errorColor: '#e04457'
    });
  }, [latex, displayMode]);

  if (!latex.trim()) {
    return (
      <span className={className} style={{ color: 'var(--text-tertiary)', fontSize: 13 }}>
        (空白公式，点击编辑 LaTeX 或手写识别)
      </span>
    );
  }

  return (
    <span
      className={`${displayMode ? 'katex-block-wrap' : 'katex-inline-wrap'} ${className}`}
      dangerouslySetInnerHTML={{ __html: html }}
    />
  );
};

interface RichInlineTextProps {
  text: string;
  onWikiLinkClick?: (targetTitle: string) => void;
  onChangeText?: (nextText: string) => void;
  fontSize?: number;
  className?: string;
}

/**
 * 行内富文本解析器：支持 $行内公式$、[[双向笔记链接]]、**加粗** 与 `行内代码`；
 * 当传入 onChangeText 时，$公式$ 自动渲染为可点击原地修改数字的 EditableMathBox。
 */
export const RichInlineText: React.FC<RichInlineTextProps> = ({
  text,
  onWikiLinkClick,
  onChangeText,
  fontSize = 14.5,
  className = ''
}) => {
  const tokens = useMemo(() => {
    const out: React.ReactNode[] = [];
    // 按序匹配 $$...$$ / $...$ / [[...]] / **...** / `...`
    const re = /(\$\$[^$]+\$\$|\$(?:\\.|[^$\n])+\$|\[\[[^\]]+\]\]|\*\*[^*]+\*\*|`[^`]+`)/g;
    let last = 0;
    let match: RegExpExecArray | null;
    let k = 0;

    while ((match = re.exec(text)) !== null) {
      if (match.index > last) {
        out.push(<React.Fragment key={`t_${k++}`}>{text.slice(last, match.index)}</React.Fragment>);
      }
      const matchStart = match.index;
      const raw = match[0];
      const matchLen = raw.length;
      if (raw.startsWith('$$') && raw.endsWith('$$')) {
        const inner = raw.slice(2, -2);
        if (onChangeText) {
          out.push(
            <span
              key={`mb_${k++}`}
              style={{ display: 'inline-flex', verticalAlign: 'middle', margin: '0 3px' }}
              onClick={(e) => e.stopPropagation()}
              onDoubleClick={(e) => e.stopPropagation()}
            >
              <EditableMathBox
                latex={inner}
                editable
                fontSize={Math.round(fontSize * 1.1)}
                onChangeLatex={(nextLx) => {
                  onChangeText(`${text.slice(0, matchStart)}$$${nextLx}$$${text.slice(matchStart + matchLen)}`);
                }}
              />
            </span>
          );
        } else {
          out.push(<MathView key={`mb_${k++}`} latex={inner} displayMode />);
        }
      } else if (raw.startsWith('$') && raw.endsWith('$')) {
        const inner = raw.slice(1, -1);
        if (onChangeText) {
          out.push(
            <span
              key={`m_${k++}`}
              style={{ display: 'inline-flex', verticalAlign: 'middle', margin: '0 2px' }}
              onClick={(e) => e.stopPropagation()}
              onDoubleClick={(e) => e.stopPropagation()}
            >
              <EditableMathBox
                latex={inner}
                editable
                fontSize={fontSize}
                onChangeLatex={(nextLx) => {
                  onChangeText(`${text.slice(0, matchStart)}$${nextLx}$${text.slice(matchStart + matchLen)}`);
                }}
              />
            </span>
          );
        } else {
          out.push(<MathView key={`m_${k++}`} latex={inner} />);
        }
      } else if (raw.startsWith('[[') && raw.endsWith(']]')) {
        const title = raw.slice(2, -2).trim();
        out.push(
          <button
            key={`w_${k++}`}
            type="button"
            className="wiki-link-pill"
            onClick={(e) => {
              e.stopPropagation();
              onWikiLinkClick?.(title);
            }}
            title={`跳转到关联笔记「${title}」`}
          >
            {title}
          </button>
        );
      } else if (raw.startsWith('**') && raw.endsWith('**')) {
        out.push(<strong key={`b_${k++}`}>{raw.slice(2, -2)}</strong>);
      } else if (raw.startsWith('`') && raw.endsWith('`')) {
        out.push(
          <code
            key={`c_${k++}`}
            style={{
              padding: '1px 5px',
              borderRadius: 5,
              background: 'var(--bg-pill)',
              fontFamily: 'ui-monospace, monospace',
              fontSize: '0.9em'
            }}
          >
            {raw.slice(1, -1)}
          </code>
        );
      }
      last = match.index + raw.length;
    }
    if (last < text.length) {
      out.push(<React.Fragment key={`t_${k++}`}>{text.slice(last)}</React.Fragment>);
    }
    return out;
  }, [text, onWikiLinkClick, onChangeText, fontSize]);

  return <span className={className}>{tokens}</span>;
};
