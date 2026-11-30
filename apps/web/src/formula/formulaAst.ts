export interface MathRow {
  kind: 'row';
  id: string;
  items: MathAtom[];
}

export type MathAtom =
  | { type: 'slot'; id: string; value: string; slotKind: 'num' | 'ident' | 'empty' }
  | { type: 'op'; id: string; latex: string; display: string }
  | { type: 'sym'; id: string; latex: string; display: string }
  | { type: 'frac'; id: string; num: MathRow; den: MathRow; cmd: string }
  | { type: 'sqrt'; id: string; index?: MathRow; body: MathRow }
  | { type: 'script'; id: string; base: MathAtom; sub?: MathRow; sup?: MathRow }
  | { type: 'bigop'; id: string; opLatex: string; sym: string; sub?: MathRow; sup?: MathRow }
  | { type: 'matrix'; id: string; env: 'pmatrix' | 'bmatrix' | 'cases'; rows: MathRow[][] }
  | { type: 'paren'; id: string; left: string; right: string; isLeftRight: boolean; inner: MathRow }
  | { type: 'raw'; id: string; latex: string; display: string };

export interface WordTemplatePreset {
  id: string;
  label: string;
  preview: string;
  latex: string;
  desc: string;
}

export const WORD_FORMULA_TEMPLATES: WordTemplatePreset[] = [
  { id: 'frac', label: '分式', preview: 'a/b', latex: '\\frac{\\square}{\\square}', desc: '插入上下分式 \\frac{a}{b}' },
  { id: 'sup', label: '上标幂', preview: 'x²', latex: '{\\square}^{\\square}', desc: '插入上标指数' },
  { id: 'sub', label: '下标', preview: 'xₙ', latex: '{\\square}_{\\square}', desc: '插入角标序列' },
  { id: 'sqrt', label: '平方根', preview: '√x', latex: '\\sqrt{\\square}', desc: '插入二次根式' },
  { id: 'nroot', label: 'n次根', preview: 'ⁿ√x', latex: '\\sqrt[\\square]{\\square}', desc: '插入高次方根' },
  { id: 'int', label: '定积分', preview: '∫', latex: '\\int_{\\square}^{\\square} \\square \\, dx', desc: '插入定积分区间' },
  { id: 'sum', label: '求和', preview: '∑', latex: '\\sum_{\\square}^{\\square} \\square', desc: '插入连加求和符号' },
  { id: 'lim', label: '极限', preview: 'lim', latex: '\\lim_{\\square \\to \\infty} \\square', desc: '插入极限表达式' },
  { id: 'deriv', label: '导数', preview: 'd/dx', latex: '\\frac{d}{dx} \\left( \\square \\right)', desc: '插入微商求导模板' },
  { id: 'paren', label: '括号组', preview: '( )', latex: '\\left( \\square \\right)', desc: '插入自适应括号' },
  { id: 'matrix', label: '2×2 矩阵', preview: '[::]', latex: '\\begin{pmatrix} \\square & \\square \\\\ \\square & \\square \\end{pmatrix}', desc: '插入二阶矩阵' }
];

export const WORD_SYMBOL_PALETTE: Array<{ latex: string; display: string; title: string }> = [
  { latex: '\\pi', display: 'π', title: '圆周率' },
  { latex: '\\theta', display: 'θ', title: '角度 θ' },
  { latex: '\\alpha', display: 'α', title: 'α' },
  { latex: '\\beta', display: 'β', title: 'β' },
  { latex: '\\Delta', display: 'Δ', title: '增量 / 判别式' },
  { latex: '\\infty', display: '∞', title: '无穷大' },
  { latex: '\\pm', display: '±', title: '正负号' },
  { latex: '\\times', display: '×', title: '乘号' },
  { latex: '\\div', display: '÷', title: '除号' },
  { latex: '\\le', display: '≤', title: '小于等于' },
  { latex: '\\ge', display: '≥', title: '大于等于' },
  { latex: '\\ne', display: '≠', title: '不等于' },
  { latex: '\\approx', display: '≈', title: '约等于' },
  { latex: '\\to', display: '→', title: '趋向 / 箭头' },
  { latex: '=', display: '=', title: '等号' }
];

const GREEK_SYMBOLS: Record<string, string> = {
  '\\pi': 'π',
  '\\theta': 'θ',
  '\\alpha': 'α',
  '\\beta': 'β',
  '\\gamma': 'γ',
  '\\delta': 'δ',
  '\\epsilon': 'ε',
  '\\varepsilon': 'ε',
  '\\zeta': 'ζ',
  '\\eta': 'η',
  '\\lambda': 'λ',
  '\\mu': 'μ',
  '\\nu': 'ν',
  '\\xi': 'ξ',
  '\\rho': 'ρ',
  '\\sigma': 'σ',
  '\\tau': 'τ',
  '\\phi': 'φ',
  '\\varphi': 'φ',
  '\\psi': 'ψ',
  '\\omega': 'ω',
  '\\Gamma': 'Γ',
  '\\Delta': 'Δ',
  '\\Theta': 'Θ',
  '\\Lambda': 'Λ',
  '\\Sigma': 'Σ',
  '\\Phi': 'Φ',
  '\\Omega': 'Ω',
  '\\infty': '∞',
  '\\partial': '∂',
  '\\nabla': '∇',
  '\\hbar': 'ℏ'
};

const OPERATORS_MAP: Record<string, string> = {
  '\\pm': '±',
  '\\mp': '∓',
  '\\times': '×',
  '\\cdot': '·',
  '\\div': '÷',
  '\\le': '≤',
  '\\leq': '≤',
  '\\ge': '≥',
  '\\geq': '≥',
  '\\ne': '≠',
  '\\neq': '≠',
  '\\approx': '≈',
  '\\equiv': '≡',
  '\\to': '→',
  '\\rightarrow': '→',
  '\\leftarrow': '←',
  '\\Rightarrow': '⇒',
  '\\Leftrightarrow': '⇔',
  '\\in': '∈',
  '\\notin': '∉',
  '\\subset': '⊂',
  '\\cup': '∪',
  '\\cap': '∩',
  '\\forall': '∀',
  '\\exists': '∃',
  '\\sin': 'sin',
  '\\cos': 'cos',
  '\\tan': 'tan',
  '\\cot': 'cot',
  '\\sec': 'sec',
  '\\csc': 'csc',
  '\\ln': 'ln',
  '\\log': 'log',
  '\\exp': 'exp',
  '\\max': 'max',
  '\\min': 'min',
  '\\det': 'det',
  '\\arg': 'arg'
};

const BIG_OPS: Record<string, string> = {
  '\\int': '∫',
  '\\iint': '∬',
  '\\oint': '∮',
  '\\sum': '∑',
  '\\prod': '∏',
  '\\lim': 'lim'
};

class AstParser {
  private src: string;
  private pos = 0;
  private seq = 0;

  constructor(src: string) {
    this.src = (src ?? '').trim();
  }

  private nextId(prefix: string): string {
    this.seq += 1;
    return `${prefix}_${this.seq}`;
  }

  private skipWs(): void {
    while (this.pos < this.src.length && /\s/.test(this.src[this.pos])) {
      this.pos += 1;
    }
  }

  private readBracedGroup(): string | null {
    this.skipWs();
    if (this.src[this.pos] !== '{') return null;
    this.pos += 1;
    let depth = 1;
    const start = this.pos;
    while (this.pos < this.src.length && depth > 0) {
      const ch = this.src[this.pos];
      if (ch === '\\' && this.pos + 1 < this.src.length) {
        this.pos += 2;
        continue;
      }
      if (ch === '{') depth += 1;
      else if (ch === '}') {
        depth -= 1;
        if (depth === 0) break;
      }
      this.pos += 1;
    }
    const content = this.src.slice(start, this.pos);
    if (this.src[this.pos] === '}') this.pos += 1;
    return content;
  }

  private readBracketGroup(): string | null {
    this.skipWs();
    if (this.src[this.pos] !== '[') return null;
    this.pos += 1;
    const start = this.pos;
    let depth = 1;
    while (this.pos < this.src.length && depth > 0) {
      const ch = this.src[this.pos];
      if (ch === '\\' && this.pos + 1 < this.src.length) {
        this.pos += 2;
        continue;
      }
      if (ch === '[') depth += 1;
      else if (ch === ']') {
        depth -= 1;
        if (depth === 0) break;
      }
      this.pos += 1;
    }
    const inner = this.src.slice(start, this.pos);
    if (this.src[this.pos] === ']') this.pos += 1;
    return inner;
  }

  private readCommandName(): string {
    const start = this.pos;
    this.pos += 1; // skip backslash
    if (this.pos >= this.src.length) return '\\';
    if (!/[a-zA-Z]/.test(this.src[this.pos])) {
      this.pos += 1;
      return this.src.slice(start, this.pos);
    }
    while (this.pos < this.src.length && /[a-zA-Z]/.test(this.src[this.pos])) {
      this.pos += 1;
    }
    return this.src.slice(start, this.pos);
  }

  private readScriptArgRow(): MathRow {
    this.skipWs();
    const braced = this.readBracedGroup();
    if (braced !== null) {
      const subParser = new AstParser(braced);
      subParser.seq = this.seq;
      const row = subParser.parseRow();
      this.seq = subParser.seq;
      return row;
    }
    const single = this.parseSingleAtom();
    return {
      kind: 'row',
      id: this.nextId('r'),
      items: single ? [single] : []
    };
  }

  private parseRowUntil(stopCmd?: string, stopChar?: string): MathRow {
    const rowId = this.nextId('r');
    const items: MathAtom[] = [];
    while (this.pos < this.src.length) {
      this.skipWs();
      if (this.pos >= this.src.length) break;
      if (stopChar && this.src[this.pos] === stopChar) break;
      if (stopCmd && this.src.startsWith(stopCmd, this.pos)) break;

      const atom = this.parseAtomWithScripts();
      if (!atom) break;
      items.push(atom);
    }
    return { kind: 'row', id: rowId, items };
  }

  public parseRow(): MathRow {
    return this.parseRowUntil();
  }

  private parseAtomWithScripts(): MathAtom | null {
    const base = this.parseSingleAtom();
    if (!base) return null;

    if (base.type === 'bigop') {
      this.consumeScriptsInto(base);
      return base;
    }

    const scripts: { sub?: MathRow; sup?: MathRow } = {};
    this.consumeScriptsInto(scripts);
    if (scripts.sub || scripts.sup) {
      return {
        type: 'script',
        id: this.nextId('sc'),
        base,
        sub: scripts.sub,
        sup: scripts.sup
      };
    }
    return base;
  }

  private consumeScriptsInto(target: { sub?: MathRow; sup?: MathRow }): void {
    for (let i = 0; i < 2; i += 1) {
      this.skipWs();
      if (this.src[this.pos] === '_' && !target.sub) {
        this.pos += 1;
        target.sub = this.readScriptArgRow();
      } else if (this.src[this.pos] === '^' && !target.sup) {
        this.pos += 1;
        target.sup = this.readScriptArgRow();
      } else {
        break;
      }
    }
  }

  private parseNested(raw: string): MathRow {
    const sub = new AstParser(raw);
    sub.seq = this.seq;
    const row = sub.parseRow();
    this.seq = sub.seq;
    return row;
  }

  private parseSingleAtom(): MathAtom | null {
    this.skipWs();
    if (this.pos >= this.src.length) return null;
    const ch = this.src[this.pos];

    // Escaped backslash command
    if (ch === '\\') {
      const cmd = this.readCommandName();
      if (cmd === '\\square' || cmd === '\\Box') {
        return { type: 'slot', id: this.nextId('s'), value: '', slotKind: 'empty' };
      }
      if (cmd === '\\frac' || cmd === '\\dfrac' || cmd === '\\tfrac') {
        const numRaw = this.readBracedGroup();
        const denRaw = this.readBracedGroup();
        const num = numRaw !== null ? this.parseNested(numRaw) : this.readScriptArgRow();
        const den = denRaw !== null ? this.parseNested(denRaw) : this.readScriptArgRow();
        return { type: 'frac', id: this.nextId('f'), cmd, num, den };
      }
      if (cmd === '\\sqrt') {
        const idxRaw = this.readBracketGroup();
        const bodyRaw = this.readBracedGroup();
        const index = idxRaw !== null ? this.parseNested(idxRaw) : undefined;
        const body = bodyRaw !== null ? this.parseNested(bodyRaw) : this.readScriptArgRow();
        return { type: 'sqrt', id: this.nextId('sq'), index, body };
      }
      if (cmd in BIG_OPS) {
        return { type: 'bigop', id: this.nextId('bo'), opLatex: cmd, sym: BIG_OPS[cmd] };
      }
      if (cmd === '\\left') {
        this.skipWs();
        const leftDelim = this.readDelimiterToken();
        const inner = this.parseRowUntil('\\right');
        if (this.src.startsWith('\\right', this.pos)) {
          this.pos += 6;
          this.skipWs();
          const rightDelim = this.readDelimiterToken();
          return {
            type: 'paren',
            id: this.nextId('p'),
            left: leftDelim,
            right: rightDelim,
            isLeftRight: true,
            inner
          };
        }
        return {
          type: 'paren',
          id: this.nextId('p'),
          left: leftDelim,
          right: ')',
          isLeftRight: false,
          inner
        };
      }
      if (cmd === '\\begin') {
        const envRaw = this.readBracedGroup() ?? 'pmatrix';
        const endToken = `\\end{${envRaw}}`;
        const endIdx = this.src.indexOf(endToken, this.pos);
        const body = endIdx >= 0 ? this.src.slice(this.pos, endIdx) : this.src.slice(this.pos);
        this.pos = endIdx >= 0 ? endIdx + endToken.length : this.src.length;
        const env: 'pmatrix' | 'bmatrix' | 'cases' =
          envRaw === 'bmatrix' ? 'bmatrix' : envRaw === 'cases' ? 'cases' : 'pmatrix';
        const rows = body.split('\\\\').map((rowStr) => rowStr.split('&').map((cell) => this.parseNested(cell)));
        return { type: 'matrix', id: this.nextId('m'), env, rows };
      }
      if (cmd === '\\text' || cmd === '\\mathrm' || cmd === '\\mathbf') {
        const textRaw = this.readBracedGroup() ?? '';
        return { type: 'raw', id: this.nextId('rw'), latex: `${cmd}{${textRaw}}`, display: textRaw };
      }
      if (cmd in GREEK_SYMBOLS) {
        return { type: 'sym', id: this.nextId('sy'), latex: cmd, display: GREEK_SYMBOLS[cmd] };
      }
      if (cmd in OPERATORS_MAP) {
        return { type: 'op', id: this.nextId('op'), latex: cmd, display: OPERATORS_MAP[cmd] };
      }
      if (cmd === '\\,' || cmd === '\\;' || cmd === '\\:' || cmd === '\\!') {
        return { type: 'raw', id: this.nextId('sp'), latex: cmd, display: cmd === '\\!' ? '' : ' ' };
      }
      if (cmd === '\\quad' || cmd === '\\qquad') {
        return { type: 'raw', id: this.nextId('sp'), latex: cmd, display: '  ' };
      }
      if (cmd === '\\{' || cmd === '\\}') {
        return { type: 'op', id: this.nextId('op'), latex: cmd, display: cmd.slice(1) };
      }
      return { type: 'raw', id: this.nextId('rw'), latex: cmd, display: cmd.replace(/^\\/, '') };
    }

    // Group wrapped in {...}
    if (ch === '{') {
      const grp = this.readBracedGroup() ?? '';
      const row = this.parseNested(grp);
      if (row.items.length === 1) return row.items[0];
      return {
        type: 'paren',
        id: this.nextId('g'),
        left: '',
        right: '',
        isLeftRight: false,
        inner: row
      };
    }

    // Parentheses
    if (ch === '(') {
      this.pos += 1;
      const inner = this.parseRowUntil(undefined, ')');
      if (this.src[this.pos] === ')') this.pos += 1;
      return { type: 'paren', id: this.nextId('p'), left: '(', right: ')', isLeftRight: false, inner };
    }

    // Number sequence (integer or decimal) -> clickable numeric slot
    if (/[0-9]/.test(ch)) {
      const start = this.pos;
      while (this.pos < this.src.length && /[0-9.]/.test(this.src[this.pos])) {
        if (this.src[this.pos] === '.' && !/[0-9]/.test(this.src[this.pos + 1] ?? '')) break;
        this.pos += 1;
      }
      const val = this.src.slice(start, this.pos);
      return { type: 'slot', id: this.nextId('s'), value: val, slotKind: 'num' };
    }

    // Single Latin variable -> clickable identifier slot
    if (/[a-zA-Z]/.test(ch)) {
      this.pos += 1;
      return { type: 'slot', id: this.nextId('s'), value: ch, slotKind: 'ident' };
    }

    // Standard math operators and punctuation
    if ('+-=*/^_<>!|,;:[]()'.includes(ch)) {
      if (ch === '^' || ch === '_') {
        return { type: 'slot', id: this.nextId('s'), value: '', slotKind: 'empty' };
      }
      this.pos += 1;
      return { type: 'op', id: this.nextId('op'), latex: ch, display: ch === '*' ? '·' : ch };
    }

    // Fallback single character
    this.pos += 1;
    return { type: 'raw', id: this.nextId('rw'), latex: ch, display: ch };
  }

  private readDelimiterToken(): string {
    if (this.pos >= this.src.length) return '';
    if (this.src[this.pos] === '\\') {
      return this.readCommandName();
    }
    const c = this.src[this.pos];
    this.pos += 1;
    return c;
  }
}

export function latexToMathAst(latex: string): MathRow {
  const parser = new AstParser(latex);
  return parser.parseRow();
}

function wrapArg(row: MathRow): string {
  const s = mathAstToLatex(row).trim();
  return s || '\\square';
}

export function atomToLatex(atom: MathAtom): string {
  switch (atom.type) {
    case 'slot':
      return atom.value.trim() ? atom.value.trim() : '\\square';
    case 'op':
    case 'sym':
    case 'raw':
      return atom.latex;
    case 'frac':
      return `${atom.cmd}{${wrapArg(atom.num)}}{${wrapArg(atom.den)}}`;
    case 'sqrt':
      return atom.index
        ? `\\sqrt[${wrapArg(atom.index)}]{${wrapArg(atom.body)}}`
        : `\\sqrt{${wrapArg(atom.body)}}`;
    case 'script': {
      const baseStr = atomToLatex(atom.base);
      const safeBase =
        atom.base.type === 'frac' || atom.base.type === 'script' || atom.base.type === 'paren'
          ? baseStr
          : baseStr.length > 1 && atom.base.type === 'slot'
            ? `{${baseStr}}`
            : baseStr;
      let out = safeBase;
      if (atom.sub) out += `_{${wrapArg(atom.sub)}}`;
      if (atom.sup) out += `^{${wrapArg(atom.sup)}}`;
      return out;
    }
    case 'bigop': {
      let out = atom.opLatex;
      if (atom.sub) out += `_{${wrapArg(atom.sub)}}`;
      if (atom.sup) out += `^{${wrapArg(atom.sup)}}`;
      return out;
    }
    case 'matrix': {
      const rows = atom.rows.map((cells) => cells.map((c) => wrapArg(c)).join(' & ')).join(' \\\\ ');
      return `\\begin{${atom.env}} ${rows} \\end{${atom.env}}`;
    }
    case 'paren': {
      const inner = mathAstToLatex(atom.inner).trim() || '\\square';
      if (atom.isLeftRight) {
        return `\\left${atom.left || '.'} ${inner} \\right${atom.right || '.'}`;
      }
      if (!atom.left && !atom.right) {
        return `{${inner}}`;
      }
      return `${atom.left}${inner}${atom.right}`;
    }
  }
}

export function mathAstToLatex(row: MathRow): string {
  const parts: string[] = [];
  for (let i = 0; i < row.items.length; i += 1) {
    const piece = atomToLatex(row.items[i]);
    if (!piece) continue;
    const prev = parts[parts.length - 1] ?? '';
    const needSpace =
      prev.length > 0 &&
      ((prev.startsWith('\\') && /[a-zA-Z]$/.test(prev) && /^[a-zA-Z0-9]/.test(piece)) ||
        (piece.startsWith('\\') && prev.endsWith('\\square')));
    if (needSpace) parts.push(' ');
    parts.push(piece);
  }
  return parts.join('').replace(/\s{2,}/g, ' ').trim();
}

function updateRowSlot(row: MathRow, slotId: string, nextValue: string): { row: MathRow; found: boolean } {
  let found = false;
  const items = row.items.map((atom): MathAtom => {
    if (found) return atom;
    if (atom.type === 'slot' && atom.id === slotId) {
      found = true;
      const trimmed = nextValue.trim();
      const slotKind: 'num' | 'ident' | 'empty' = !trimmed
        ? 'empty'
        : /^[0-9.]+$/.test(trimmed)
          ? 'num'
          : 'ident';
      return { ...atom, value: trimmed, slotKind };
    }
    if (atom.type === 'frac') {
      const n = updateRowSlot(atom.num, slotId, nextValue);
      if (n.found) { found = true; return { ...atom, num: n.row }; }
      const d = updateRowSlot(atom.den, slotId, nextValue);
      if (d.found) { found = true; return { ...atom, den: d.row }; }
    } else if (atom.type === 'sqrt') {
      if (atom.index) {
        const idx = updateRowSlot(atom.index, slotId, nextValue);
        if (idx.found) { found = true; return { ...atom, index: idx.row }; }
      }
      const b = updateRowSlot(atom.body, slotId, nextValue);
      if (b.found) { found = true; return { ...atom, body: b.row }; }
    } else if (atom.type === 'script') {
      if (atom.base.type === 'slot' && atom.base.id === slotId) {
        found = true;
        const trimmed = nextValue.trim();
        const slotKind: 'num' | 'ident' | 'empty' = !trimmed ? 'empty' : /^[0-9.]+$/.test(trimmed) ? 'num' : 'ident';
        return { ...atom, base: { ...atom.base, value: trimmed, slotKind } };
      }
      if (atom.base.type === 'paren') {
        const inner = updateRowSlot(atom.base.inner, slotId, nextValue);
        if (inner.found) { found = true; return { ...atom, base: { ...atom.base, inner: inner.row } }; }
      }
      if (atom.sub) {
        const sb = updateRowSlot(atom.sub, slotId, nextValue);
        if (sb.found) { found = true; return { ...atom, sub: sb.row }; }
      }
      if (atom.sup) {
        const sp = updateRowSlot(atom.sup, slotId, nextValue);
        if (sp.found) { found = true; return { ...atom, sup: sp.row }; }
      }
    } else if (atom.type === 'bigop') {
      if (atom.sub) {
        const sb = updateRowSlot(atom.sub, slotId, nextValue);
        if (sb.found) { found = true; return { ...atom, sub: sb.row }; }
      }
      if (atom.sup) {
        const sp = updateRowSlot(atom.sup, slotId, nextValue);
        if (sp.found) { found = true; return { ...atom, sup: sp.row }; }
      }
    } else if (atom.type === 'paren') {
      const inner = updateRowSlot(atom.inner, slotId, nextValue);
      if (inner.found) { found = true; return { ...atom, inner: inner.row }; }
    } else if (atom.type === 'matrix') {
      const nextRows = atom.rows.map((cells) =>
        cells.map((c) => {
          if (found) return c;
          const res = updateRowSlot(c, slotId, nextValue);
          if (res.found) found = true;
          return res.row;
        })
      );
      if (found) return { ...atom, rows: nextRows };
    }
    return atom;
  });
  return { row: { ...row, items }, found };
}

export function updateMathSlot(latex: string, slotId: string, nextValue: string): string {
  const ast = latexToMathAst(latex);
  const res = updateRowSlot(ast, slotId, nextValue);
  return mathAstToLatex(res.row);
}

const TRAILING_OPS = new Set(['=', '+', '-', '\\pm', '\\times', '\\div', '\\le', '\\ge', '\\ne', '\\approx', '\\to']);

function isPureEmptySkeleton(latex: string): boolean {
  const stripped = latex
    .replace(/\\(frac|dfrac|tfrac|sqrt|sum|prod|int|lim|left|right|begin\{[^}]+\}|end\{[^}]+\}|square|Box)/g, '')
    .replace(/(\\infty|\\,|\\;|\\:|\\!|dx|[\\{},.\s^_\[\]()&])/g, '');
  return stripped.length === 0;
}

export function insertStructureSnippet(
  currentLatex: string,
  templateLatex: string,
  activeSlotId?: string | null,
  isStructureTemplate = false
): string {
  const trimmed = currentLatex.trim();
  if (!trimmed || trimmed === '\\square') {
    return templateLatex;
  }
  if (activeSlotId) {
    return updateMathSlot(trimmed, activeSlotId, templateLatex);
  }
  if (isStructureTemplate) {
    if (isPureEmptySkeleton(trimmed)) {
      return templateLatex;
    }
    return `${trimmed} ${templateLatex}`.trim();
  }
  if (TRAILING_OPS.has(templateLatex.trim())) {
    return `${trimmed} ${templateLatex}`.trim();
  }
  const firstSquareIdx = trimmed.indexOf('\\square');
  if (firstSquareIdx >= 0) {
    return trimmed.slice(0, firstSquareIdx) + templateLatex + trimmed.slice(firstSquareIdx + '\\square'.length);
  }
  return `${trimmed} ${templateLatex}`.trim();
}
