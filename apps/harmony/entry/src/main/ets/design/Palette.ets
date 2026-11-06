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

export function namedColor(name: string): NamedColor {
  for (const c of NAMED_COLORS) {
    if (c.name === name) {
      return c;
    }
  }
  return NAMED_COLORS[0];
}
