/*
 * 素材目录（模板 / 主题 / 纸张）的外壳侧数据结构。数据全部来自引擎接口或沙盒里的 素材 副本：
 *   - 模板：motu_engine_list_templates()（按 category 分组由外壳做）
 *   - 主题：motu_engine_list_themes()
 *   - 纸张：沙盒 motu-assets/纸张/*-light.svg / *-dark.svg（手写纸张选择器）
 * 外壳不自带任何模板 / 主题 / 纸张（素材/README.md）。
 */
import { fileIo as fs } from '@kit.CoreFileKit';
import { Log } from '../common/Log';

export class TemplateInfo {
  id: string = '';
  name: string = '';
  category: string = '';
  description: string = '';
  layout: string = '';
}

export class TemplateGroup {
  category: string = '';
  items: TemplateInfo[] = [];
}

export class ThemeInfo {
  id: string = '';
  name: string = '';
  description: string = '';
}

export class PaperInfo {
  id: string = '';
  name: string = '';
  lightPath: string = '';
  darkPath: string = '';
}

/** 纸张 id → 中文名（取不到就用 id） */
const PAPER_NAMES: Record<string, string> = {
  'blank': '空白',
  'ruled-7mm': '横线 7mm',
  'ruled-8mm': '横线 8mm',
  'grid-5mm': '方格 5mm',
  'dots-5mm': '点阵 5mm',
  'isometric-dots': '等距点阵',
  'cornell': '康奈尔',
  'coordinate': '坐标纸',
  'english-4line': '英语四线格',
  'mizige': '米字格',
  'tianzige': '田字格',
  'staff': '五线谱',
  'weekly-planner': '周计划'
};

export class AssetCatalog {
  static parseTemplates(json: string): TemplateGroup[] {
    const groups: TemplateGroup[] = [];
    try {
      const list: TemplateInfo[] = JSON.parse(json) as TemplateInfo[];
      for (const t of list) {
        let g: TemplateGroup | undefined = undefined;
        for (const x of groups) {
          if (x.category === t.category) {
            g = x;
            break;
          }
        }
        if (g === undefined) {
          g = new TemplateGroup();
          g.category = t.category.length > 0 ? t.category : '通用';
          groups.push(g);
        }
        g.items.push(t);
      }
    } catch (e) {
      Log.w(`模板列表解析失败 ${json.substring(0, 80)}`);
    }
    return groups;
  }

  static parseThemes(json: string): ThemeInfo[] {
    try {
      return JSON.parse(json) as ThemeInfo[];
    } catch (e) {
      return [];
    }
  }

  static listPapers(assetsRoot: string): PaperInfo[] {
    const out: PaperInfo[] = [];
    if (assetsRoot.length === 0) {
      return out;
    }
    const dir: string = `${assetsRoot}/纸张`;
    try {
      const names: string[] = fs.listFileSync(dir);
      names.sort();
      for (const n of names) {
        if (!n.endsWith('-light.svg')) {
          continue;
        }
        const id: string = n.substring(0, n.length - '-light.svg'.length);
        const p: PaperInfo = new PaperInfo();
        p.id = id;
        const zh: string | undefined = PAPER_NAMES[id];
        p.name = zh !== undefined ? zh : id;
        p.lightPath = `${dir}/${n}`;
        p.darkPath = `${dir}/${id}-dark.svg`;
        out.push(p);
      }
    } catch (e) {
      Log.w(`读取纸张目录失败 ${dir}`);
    }
    return out;
  }
}
