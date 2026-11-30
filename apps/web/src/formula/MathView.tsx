import React, { useMemo } from 'react';
import katex from 'katex';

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
  className?: string;
}

/**
 * 行内富文本解析器：支持 $行内公式$、[[双向笔记链接]]、**加粗** 与 `行内代码`
 */
export const RichInlineText: React.FC<RichInlineTextProps> = ({ text, onWikiLinkClick, className = '' }) => {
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
      const raw = match[0];
      if (raw.startsWith('$$') && raw.endsWith('$$')) {
        out.push(<MathView key={`mb_${k++}`} latex={raw.slice(2, -2)} displayMode />);
      } else if (raw.startsWith('$') && raw.endsWith('$')) {
        out.push(<MathView key={`m_${k++}`} latex={raw.slice(1, -1)} />);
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
  }, [text, onWikiLinkClick]);

  return <span className={className}>{tokens}</span>;
};
