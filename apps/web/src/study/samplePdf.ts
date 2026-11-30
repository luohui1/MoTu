/**
 * 生成内置多页可缩放矢量数学讲义 PDF（符合 PDF 1.4 规范，包含可选择文本层与矢量坐标图）。
 */

function escapePdfText(str: string): string {
  return str.replace(/\\/g, '\\\\').replace(/\(/g, '\\(').replace(/\)/g, '\\)');
}

function pdfText(x: number, y: number, size: number, font: 'F1' | 'F2', str: string): string {
  return `BT /${font} ${size} Tf 1 0 0 1 ${x} ${y} Tm (${escapePdfText(str)}) Tj ET\n`;
}

function buildPage1Stream(): string {
  let s = '';
  // 页面标题栏与分界线
  s += '0.14 0.36 0.86 rg\n';
  s += '54 776 488 3 re f\n';
  s += '0.09 0.10 0.12 rg\n';
  s += pdfText(54, 744, 18, 'F2', 'MoTu Calculus Lecture - Chapter 1: Mean Value Theorems');
  s += '0.35 0.38 0.43 rg\n';
  s += pdfText(54, 722, 11, 'F1', 'Page 1  |  Study Set Sample Document  |  Highlight text or box-select formulas');

  // Theorem 1 Card
  s += '0.96 0.97 0.99 rg 54 576 488 122 re f\n';
  s += '0.14 0.36 0.86 RG 1.5 w 54 576 488 122 re S\n';
  s += '0.09 0.10 0.12 rg\n';
  s += pdfText(70, 676, 13, 'F2', 'Theorem 1.1 (Lagrange Mean Value Theorem)');
  s += pdfText(70, 654, 11, 'F1', 'Suppose f(x) is continuous on [a, b] and differentiable on (a, b).');
  s += pdfText(70, 636, 11, 'F1', 'Then there exists xi in (a, b) such that the secant slope equals tangent slope:');

  // 清晰矢量绘制的标准数学公式区块（供框选 OCR 识别测试：[f(b)-f(a)]/(b-a) = f'(xi)）
  s += '1 1 1 rg 74 586 448 40 re f\n';
  s += '0.10 0.10 0.12 rg\n';
  s += pdfText(190, 608, 13, 'F2', 'f(b) - f(a)');
  s += '0.10 0.10 0.12 RG 1.4 w 184 602 m 266 602 l S\n';
  s += pdfText(205, 588, 13, 'F2', 'b - a');
  s += pdfText(278, 600, 14, 'F2', "=  f'(c)");

  // Proof sketch
  s += '0.09 0.10 0.12 rg\n';
  s += pdfText(54, 540, 13, 'F2', '1.2 Geometric Intuition & Auxiliary Function');
  s += pdfText(54, 518, 11, 'F1', 'Define auxiliary function phi(x) = f(x) - f(a) - [(f(b)-f(a))/(b-a)] * (x - a).');
  s += pdfText(54, 500, 11, 'F1', 'Since phi(a) = phi(b) = 0, applying Rolle Theorem yields phi\'(xi) = 0.');
  s += pdfText(54, 482, 11, 'F1', 'Mean Value Theorem connects global chord slope with tangent derivative.');

  // 矢量几何示意图（函数曲线、割线与平行切线）
  s += '0.88 0.90 0.94 RG 1 w 84 280 m 490 280 l S 104 260 m 104 440 l S\n';
  // 蓝色函数曲线
  s += '0.14 0.36 0.86 RG 2.4 w 120 300 m 220 430 330 420 440 340 c S\n';
  // 绿色割线
  s += '0.11 0.66 0.45 RG 1.8 w 120 300 m 440 340 l S\n';
  // 橙色切线
  s += '0.90 0.60 0.09 RG 1.8 w 175 385 m 335 405 l S\n';
  s += '0.35 0.38 0.43 rg\n';
  s += pdfText(118, 286, 10, 'F1', 'a');
  s += pdfText(252, 286, 10, 'F1', 'xi');
  s += pdfText(436, 286, 10, 'F1', 'b');
  s += pdfText(130, 444, 10, 'F2', 'Tangent line at xi parallel to secant chord (a, f(a)) -> (b, f(b))');

  // Corollary box
  s += '0.96 0.96 0.94 rg 54 140 488 94 re f\n';
  s += '0.09 0.10 0.12 rg\n';
  s += pdfText(70, 212, 12, 'F2', 'Corollary (Zero-Derivative Theorem & Taylor Remainder)');
  s += pdfText(70, 192, 11, 'F1', 'If f\'(x) = 0 identically on interval I, then f(x) is constant on I.');
  s += pdfText(70, 174, 11, 'F1', 'Repeating Cauchy MVT n times generates Lagrange form remainder R_n(x).');
  s += pdfText(70, 156, 11, 'F2', 'e^x = 1 + x + x^2/2! + x^3/3! + o(x^3)');

  return s;
}

function buildPage2Stream(): string {
  let s = '';
  s += '0.11 0.66 0.45 rg 54 776 488 3 re f\n';
  s += '0.09 0.10 0.12 rg\n';
  s += pdfText(54, 744, 18, 'F2', 'Chapter 2: Fundamental Theorem of Calculus');
  s += '0.35 0.38 0.43 rg\n';
  s += pdfText(54, 722, 11, 'F1', 'Page 2  |  Newton-Leibniz Formula & Riemann Sums');

  s += '0.95 0.98 0.96 rg 54 586 488 112 re f\n';
  s += '0.11 0.66 0.45 RG 1.5 w 54 586 488 112 re S\n';
  s += '0.09 0.10 0.12 rg\n';
  s += pdfText(70, 676, 13, 'F2', 'Theorem 2.1 (Newton-Leibniz Integration Formula)');
  s += pdfText(70, 654, 11, 'F1', 'Fundamental Theorem of Calculus bridges antiderivatives and definite area.');
  s += pdfText(70, 616, 14, 'F2', 'integral_a^b f(x) dx = F(b) - F(a)   where F\'(x) = f(x)');

  // 黎曼和矩形柱状示意图
  s += '0.88 0.90 0.94 RG 1 w 84 310 m 490 310 l S 104 290 m 104 510 l S\n';
  const heights = [62, 92, 128, 152, 166, 154, 126];
  heights.forEach((bh, idx) => {
    const x = 132 + idx * 44;
    s += `0.85 0.94 0.90 rg ${x} 310 42 ${bh} re f\n`;
    s += `0.11 0.66 0.45 RG 1 w ${x} 310 42 ${bh} re S\n`;
  });
  s += '0.14 0.36 0.86 RG 2.2 w 124 358 m 230 518 350 510 448 418 c S\n';

  s += '0.09 0.10 0.12 rg\n';
  s += pdfText(54, 246, 12, 'F2', 'Key Integration Properties:');
  s += pdfText(54, 224, 11, 'F1', '1. Linearity: integral [alpha f(x) + beta g(x)] dx = alpha int f + beta int g');
  s += pdfText(54, 204, 11, 'F1', '2. Integration by Parts: int u dv = uv - int v du');
  s += pdfText(54, 184, 11, 'F1', '3. Improper Integral Convergence: int_1^inf (1/x^p) dx converges iff p > 1.');

  return s;
}

function buildPage3Stream(): string {
  let s = '';
  s += '0.49 0.23 0.93 rg 54 776 488 3 re f\n';
  s += '0.09 0.10 0.12 rg\n';
  s += pdfText(54, 744, 18, 'F2', 'Chapter 3: Gaussian Integral & Polar Substitution');
  s += '0.35 0.38 0.43 rg\n';
  s += pdfText(54, 722, 11, 'F1', 'Page 3  |  Improper Integrals & Probability Normalization');

  s += '0.97 0.95 1.00 rg 54 576 488 122 re f\n';
  s += '0.49 0.23 0.93 RG 1.5 w 54 576 488 122 re S\n';
  s += '0.09 0.10 0.12 rg\n';
  s += pdfText(70, 676, 13, 'F2', 'Theorem 3.1 (Gaussian Integral Identity)');
  s += pdfText(70, 654, 11, 'F1', 'Evaluated via polar coordinates squaring trick I^2 = pi.');
  s += pdfText(70, 620, 14, 'F2', 'I = integral_{-inf}^{+inf} exp(-x^2) dx = sqrt(pi)');
  s += pdfText(70, 594, 11, 'F1', 'Widely applied in normal distribution normalization and quantum harmonic oscillator.');

  s += pdfText(54, 534, 12, 'F2', 'Step-by-step Derivation:');
  s += pdfText(54, 512, 11, 'F1', '1) Let I^2 = (int e^{-x^2} dx)(int e^{-y^2} dy) = double_int e^{-(x^2+y^2)} dx dy.');
  s += pdfText(54, 492, 11, 'F1', '2) Transform to polar coordinates: x = r cos(theta), y = r sin(theta), dx dy = r dr dtheta.');
  s += pdfText(54, 472, 11, 'F1', '3) Then I^2 = int_0^{2pi} dtheta * int_0^{inf} r e^{-r^2} dr = 2pi * (1/2) = pi.');

  // 极坐标同心圆示意图
  s += '0.49 0.23 0.93 RG 1.2 w 296 320 m 296 420 l S 220 370 m 372 370 l S\n';
  [28, 52, 78].forEach((r) => {
    const c = r * 0.552;
    const cx = 296;
    const cy = 350;
    s += `${cx} ${cy + r} m ${cx + c} ${cy + r} ${cx + r} ${cy + c} ${cx + r} ${cy} c `;
    s += `${cx + r} ${cy - c} ${cx + c} ${cy - r} ${cx} ${cy - r} c `;
    s += `${cx - c} ${cy - r} ${cx - r} ${cy - c} ${cx - r} ${cy} c `;
    s += `${cx - r} ${cy + c} ${cx - c} ${cy + r} ${cx} ${cy + r} c S\n`;
  });

  return s;
}

/** 构造规范的多页示例 PDF 二进制数据（每次按需 0ms 生成） */
export function buildSampleLecturePdfBytes(): Uint8Array {
  const streams = [buildPage1Stream(), buildPage2Stream(), buildPage3Stream()];

  // 1=Catalog, 2=Pages, 3=Helvetica, 4=Helvetica-Bold, 5..=Page+Contents pairs
  const objs: string[] = [];
  const pageIds = streams.map((_, idx) => 5 + idx * 2);

  objs.push(`1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n`);
  objs.push(`2 0 obj\n<< /Type /Pages /Kids [${pageIds.map((id) => `${id} 0 R`).join(' ')}] /Count ${streams.length} >>\nendobj\n`);
  objs.push(`3 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>\nendobj\n`);
  objs.push(`4 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold >>\nendobj\n`);

  streams.forEach((st, idx) => {
    const pageObjId = 5 + idx * 2;
    const contentObjId = pageObjId + 1;
    objs.push(
      `${pageObjId} 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> /Contents ${contentObjId} 0 R >>\nendobj\n`
    );
    objs.push(`${contentObjId} 0 obj\n<< /Length ${st.length} >>\nstream\n${st}endstream\nendobj\n`);
  });

  const enc = new TextEncoder();
  const chunks: Uint8Array[] = [];
  const offsets: number[] = [0];
  let bytePos = 0;

  const pushStr = (txt: string) => {
    const b = enc.encode(txt);
    chunks.push(b);
    bytePos += b.length;
  };

  pushStr('%PDF-1.4\n');
  for (const objStr of objs) {
    offsets.push(bytePos);
    pushStr(objStr);
  }

  const xrefStart = bytePos;
  pushStr(`xref\n0 ${objs.length + 1}\n`);
  pushStr('0000000000 65535 f \n');
  for (let i = 1; i <= objs.length; i += 1) {
    pushStr(`${offsets[i].toString().padStart(10, '0')} 00000 n \n`);
  }
  pushStr(`trailer\n<< /Size ${objs.length + 1} /Root 1 0 R >>\nstartxref\n${xrefStart}\n%%EOF\n`);

  const out = new Uint8Array(bytePos);
  let cursor = 0;
  for (const c of chunks) {
    out.set(c, cursor);
    cursor += c.length;
  }
  return out;
}
