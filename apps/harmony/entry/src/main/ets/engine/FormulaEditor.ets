/*
 * 公式编辑面板（文档/04 3.2，放在 bindSheet 里）：
 *   上：MathLive（MIT，主流的网页公式编辑器，rawfile/mathlive/editor.html）的所见即所得输入框 + 数学虚拟键盘，
 *       键盘里除了 MathLive 内置的数字 / 符号 / 字母 / 希腊，还有按 素材/公式/symbols.json 生成的“高数 / 变量函数 / 矩阵”；
 *   下：删除公式 / 取消 / 插入（更新）。插入时用 FormulaService（MathJax）把 LaTeX 渲染成卡片上的图。
 * 用户反馈“找一个主流的公式编辑器，别自己瞎搞”，取代原来自写的 LaTeX 输入框 + 符号格子。
 * 依据：Web / javaScriptProxy / WebviewController.runJavaScript（ArkWeb，与 FormulaService 同一用法）
 */
import { webview } from '@kit.ArkWeb';
import { BusinessError } from '@kit.BasicServicesKit';
import { fileIo as fs } from '@kit.CoreFileKit';
import { Colors } from '../design/Tokens';
import { Log } from '../common/Log';
import { FormulaImage, FormulaService } from './FormulaService';

class SymbolItem {
  label: string = '';
  glyph: string = '';
  latex: string = '';
}

class SymbolGroup {
  id: string = '';
  name: string = '';
  items: SymbolItem[] = [];
}

class SymbolFile {
  version: number = 1;
  groups: SymbolGroup[] = [];
}

/** 做成 MathLive 键盘的分组（其余的 MathLive 内置键盘已有） */
const KEYBOARD_GROUPS: string[] = ['calculus', 'function', 'matrix'];

/** 编辑页 → 外壳：内容变化 */
class MathEditBridge {
  onChanged: (latex: string) => void = (latex: string) => {
  };

  changed(latex: string): void {
    this.onChanged(latex);
  }
}

@Component
export struct FormulaEditor {
  /** 打开时的 LaTeX（空 = 新建） */
  @Prop initial: string = '';
  /** 面板内容区高度（面板高度减标题栏）；用 height('100%') 会按整个面板算，多出标题栏那么高，按钮行被挤出去 */
  @Prop contentHeight: number = 520;
  /** 沙盒素材目录（motu-assets） */
  assetsRoot: string = '';
  onInsert: (tex: string, img: FormulaImage) => void = (tex: string, img: FormulaImage) => {
  };
  onRemove: () => void = () => {
  };
  onCancel: () => void = () => {
  };
  @State private tex: string = '';
  @State private error: string = '';
  @State private busy: boolean = false;
  @State private loaded: boolean = false;
  private controller: webview.WebviewController = new webview.WebviewController();
  private bridge: MathEditBridge = new MathEditBridge();

  aboutToAppear(): void {
    this.tex = this.initial;
    this.bridge.onChanged = (latex: string) => {
      this.tex = latex;
      this.error = '';
    };
  }

  private keyboardGroups(): string {
    const path: string = `${this.assetsRoot}/公式/symbols.json`;
    try {
      const f: SymbolFile = JSON.parse(fs.readTextSync(path)) as SymbolFile;
      const groups: SymbolGroup[] = (f.groups ?? []).filter((g: SymbolGroup) => KEYBOARD_GROUPS.includes(g.id));
      return JSON.stringify(groups);
    } catch (e) {
      Log.w(`读符号数据 ${path} 失败 ${JSON.stringify(e)}`);
      return '[]';
    }
  }

  private onPageEnd(): void {
    const js: string = `init(${JSON.stringify(this.initial)}, ${JSON.stringify(this.keyboardGroups())})`;
    this.controller.runJavaScript(js).then(() => {
      this.loaded = true;
    }).catch((e: BusinessError) => {
      Log.w(`公式编辑页初始化失败 ${e.code}`);
      this.error = '公式编辑器没加载起来';
    });
  }

  private async submit(): Promise<void> {
    const tex: string = this.tex.trim();
    if (tex.length === 0) {
      this.onRemove();
      return;
    }
    this.busy = true;
    const r: FormulaImage = await FormulaService.render(tex);
    this.busy = false;
    if (!r.ok) {
      this.error = r.error.length > 0 ? r.error : '公式有误';
      return;
    }
    this.onInsert(tex, r);
  }

  build() {
    Column({ space: 10 }) {
      // Web 直接按 layoutWeight 占剩余高度（包一层 Stack + height 100% 时会把下面的按钮行挤出面板）
      Web({ src: $rawfile('mathlive/editor.html'), controller: this.controller })
        .width('100%')
        .layoutWeight(1)
        .backgroundColor(Color.Transparent)
        .javaScriptAccess(true)
        .javaScriptProxy({
          object: this.bridge,
          name: 'motuMathEdit',
          methodList: ['changed'],
          controller: this.controller
        })
        .onPageEnd(() => this.onPageEnd())

      if (this.error.length > 0) {
        Text(this.error)
          .fontSize(13)
          .fontColor('#E5484D')
          .width('100%')
          .maxLines(2)
      }

      Row({ space: 10 }) {
        if (this.initial.length > 0) {
          Button('删除公式', { type: ButtonType.Capsule, stateEffect: true })
            .fontColor('#E5484D')
            .backgroundColor(Colors.glassFillStrong)
            .onClick(() => this.onRemove())
        }
        if (!this.loaded) {
          Text('正在打开公式编辑器…')
            .fontSize(13)
            .fontColor(Colors.textTertiary)
        }
        Blank()
        if (this.busy) {
          LoadingProgress()
            .width(24)
            .height(24)
        }
        Button('取消', { type: ButtonType.Capsule, stateEffect: true })
          .fontColor(Colors.textPrimary)
          .backgroundColor(Colors.glassFillStrong)
          .onClick(() => this.onCancel())
        Button(this.initial.length > 0 ? '更新' : '插入', { type: ButtonType.Capsule, stateEffect: true })
          .backgroundColor(Colors.accent)
          .enabled(this.loaded && !this.busy)
          .onClick(() => this.submit())
      }
      .width('100%')
    }
    .width('100%')
    .height(this.contentHeight)
    .padding({ left: 16, right: 16, top: 4, bottom: 16 })
  }
}
