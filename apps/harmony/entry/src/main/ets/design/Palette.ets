/*
 * 八个语义色（设计规范 2.2；与引擎主题 branch 色同一套）：卡片 / 容器 / 笔记本封面 / 标签都从这里取。
 */
export class NamedColor {
  name: string;
  hex: string;
  /** 浅底（封面渐变上端、卡片角标底） */
  soft: string;

  constructor(name: string, hex: string, soft: string) {
    this.name = name;
    this.hex = hex;
    this.soft = soft;
  }
}

export const NAMED_COLORS: NamedColor[] = [
  new NamedColor('sky', '#3B82F6', '#DBEAFE'),
  new NamedColor('rose', '#F0586A', '#FDE2E5'),
  new NamedColor('amber', '#F59E0B', '#FEF0D2'),
  new NamedColor('lemon', '#EAC54F', '#FBF3D6'),
  new NamedColor('mint', '#2DB47C', '#D7F3E6'),
  new NamedColor('teal', '#14B8A6', '#D3F4F0'),
  new NamedColor('violet', '#8B5CF6', '#EAE2FD'),
  new NamedColor('pink', '#EC4899', '#FCE0EF')
];

/**
 * 统一 9 色（07 打磨清单 R4）：黑 / 红 / 橙 / 黄 / 绿 / 青 / 蓝 / 紫 / 灰，顺序固定。
 * 笔栏色点、笔参数面板颜色、套索改色、卡片文字色（engine/TextStyles.TEXT_COLORS）已用它；
 * 标签色仍按语义色名存（换色板要迁移旧标签数据，另做）。
 * 上面的 NAMED_COLORS 是卡片 / 容器 / 封面的语义色，旧数据按名字存着，原样保留。
 */
export const INK_COLORS: string[] = ['#2C2F36', '#F0586A', '#F59E0B', '#EAC54F', '#2DB47C', '#14B8A6', '#3B82F6',
  '#8B5CF6', '#8A94A6'];

export function namedColor(name: string): NamedColor {
  for (const c of NAMED_COLORS) {
    if (c.name === name) {
      return c;
    }
  }
  return NAMED_COLORS[0];
}
