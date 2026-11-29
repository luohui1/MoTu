/*
 * 搜索页（文档/04 2.8；06 计划 C1）：系统 Search 组件 + 分组白底卡片列表，按来源分组（笔记标题 / 摘要 / 导图卡片 / 手写文字）
 * 用高级组件 SubHeader 做组头；命中片段用 Text + Span 着色；输入 300 ms 防抖；搜索历史 10 条用高级组件 Chip 列出。
 */
import { Chip, ChipSize, OperationType, SubHeader, SymbolGlyphModifier } from '@kit.ArkUI';
import { hideLatex } from '../common/TextUtil';
import { AppActions } from '../model/AppActions';
import { AppModel } from '../model/AppModel';
import { Colors, Radius } from '../design/Tokens';
import { HitSource, SearchHit, searchTerms } from '../workspace/NoteStore';
import { formatTime, NoteKind, NotebookInfo } from '../workspace/NoteMeta';
import { Log } from '../common/Log';

const DEBOUNCE_MS: number = 300;
const SNIPPET_MAX: number = 80;
const SEARCH_INPUT_ID: string = 'motuSearchInput';

class HitGroup {
  source: HitSource = HitSource.Title;
  label: string = '';
  hits: SearchHit[] = [];
}

class Piece {
  text: string = '';
  hit: boolean = false;

  constructor(text: string, hit: boolean) {
    this.text = text;
    this.hit = hit;
  }
}

function sourceLabel(s: HitSource): string {
  switch (s) {
    case HitSource.Summary:
      return '摘要';
    case HitSource.Card:
      return '导图卡片';
    case HitSource.Ink:
      return '手写识别文字';
    default:
      return '笔记标题';
  }
}

function kindSymbol(kind: NoteKind): Resource {
  switch (kind) {
    case NoteKind.Ink:
      return $r('sys.symbol.stylus_and_scribble');
    case NoteKind.Rich:
      return $r('sys.symbol.doc_text');
    case NoteKind.Canvas:
      return $r('sys.symbol.paintbrush');
    case NoteKind.StudySet:
      return $r('sys.symbol.book_pages');
    default:
      return $r('sys.symbol.point_bottomleft_forward_to_point_topright_scurvepath');
  }
}

export function snippetPieces(raw: string, terms: string[]): Piece[] {
  const text: string = hideLatex(raw);
  const low: string = text.toLowerCase();
  let first: number = -1;
  for (const t of terms) {
    const i: number = low.indexOf(t.toLowerCase());
    if (i >= 0 && (first < 0 || i < first)) {
      first = i;
    }
  }
  let s: string = text;
  if (s.length > SNIPPET_MAX) {
    const start: number = Math.max(0, (first < 0 ? 0 : first) - 16);
    s = (start > 0 ? '…' : '') + s.substring(start, start + SNIPPET_MAX) + (start + SNIPPET_MAX < text.length ? '…' : '');
  }
  const out: Piece[] = [];
  const sl: string = s.toLowerCase();
  let pos: number = 0;
  let guard: number = 0;
  while (pos < s.length && guard++ < 64) {
    let best: number = -1;
    let bestLen: number = 0;
    for (const t of terms) {
      const i: number = sl.indexOf(t.toLowerCase(), pos);
      if (i >= 0 && (best < 0 || i < best)) {
        best = i;
        bestLen = t.length;
      }
    }
    if (best < 0) {
      out.push(new Piece(s.substring(pos), false));
      break;
    }
    if (best > pos) {
      out.push(new Piece(s.substring(pos, best), false));
    }
    out.push(new Piece(s.substring(best, best + bestLen), true));
    pos = best + bestLen;
  }
  return out;
}

@Component
struct HitRow {
  @Prop hit: SearchHit = new SearchHit();
  @Prop query: string = '';
  @Prop place: string = '';
  onOpen: () => void = () => {
  };

  build() {
    Row({ space: 12 }) {
      SymbolGlyph(kindSymbol(this.hit.kind))
        .fontSize(20)
        .fontColor([Colors.accent])
      Column({ space: 3 }) {
        Text() {
          ForEach(snippetPieces(this.hit.text, searchTerms(this.query)), (p: Piece, i: number) => {
            Span(p.text)
              .fontColor(p.hit ? Colors.accent : Colors.textPrimary)
              .fontWeight(p.hit ? FontWeight.Bold : FontWeight.Normal)
          }, (p: Piece, i: number) => `${i}:${p.hit}:${p.text}`)
        }
        .fontSize(15)
        .maxLines(2)
        .textOverflow({ overflow: TextOverflow.Ellipsis })
        .width('100%')
        Text(`${this.hit.source === HitSource.Title ? '' : (this.hit.noteTitle.length > 0 ? this.hit.noteTitle : '未命名') + ' · '}` +
          `${this.place}${this.place.length > 0 ? ' · ' : ''}${formatTime(this.hit.updated)}`)
          .fontSize(12)
          .fontColor(Colors.textTertiary)
          .maxLines(1)
          .textOverflow({ overflow: TextOverflow.Ellipsis })
      }
      .alignItems(HorizontalAlign.Start)
      .layoutWeight(1)
      SymbolGlyph($r('sys.symbol.chevron_right'))
        .fontSize(14)
        .fontColor([Colors.textTertiary])
    }
    .width('100%')
    .padding({ left: 16, right: 16, top: 12, bottom: 12 })
    .onClick(() => this.onOpen())
  }
}

@Component
export struct SearchPage {
  @Consume('app') model: AppModel;
  actions?: AppActions;
  @State private text: string = '';
  private timer: number = -1;
  private controller: SearchController = new SearchController();

  aboutToAppear(): void {
    this.text = this.model.searchQuery;
  }

  onDidBuild(): void {
    setTimeout(() => {
      try {
        this.getUIContext().getFocusController().requestFocus(SEARCH_INPUT_ID);
      } catch (e) {
        Log.w('搜索框自动聚焦失败');
      }
    }, 60);
  }

  aboutToDisappear(): void {
    if (this.timer >= 0) {
      clearTimeout(this.timer);
      this.timer = -1;
    }
  }

  private onInput(v: string): void {
    this.text = v;
    if (this.timer >= 0) {
      clearTimeout(this.timer);
    }
    this.timer = setTimeout(() => {
      this.timer = -1;
      this.actions?.search(this.text);
    }, DEBOUNCE_MS);
  }

  private submit(v: string): void {
    this.text = v;
    if (this.timer >= 0) {
      clearTimeout(this.timer);
      this.timer = -1;
    }
    this.actions?.search(v);
  }

  private groups(): HitGroup[] {
    const order: HitSource[] = [HitSource.Title, HitSource.Card, HitSource.Summary, HitSource.Ink];
    const out: HitGroup[] = [];
    for (const s of order) {
      const g: HitGroup = new HitGroup();
      g.source = s;
      g.label = sourceLabel(s);
      for (const h of this.model.searchHits) {
        if (h.source === s) {
          g.hits.push(h);
        }
      }
      if (g.hits.length > 0) {
        out.push(g);
      }
    }
    return out;
  }

  private place(notebookId: string): string {
    const nb: NotebookInfo | undefined = this.model.notebook(notebookId);
    return nb === undefined ? '' : nb.name;
  }

  @Builder
  groupHeader(g: HitGroup) {
    SubHeader({ primaryTitle: g.label, secondaryTitle: `${g.hits.length}` })
  }

  @Builder
  history() {
    Column({ space: 8 }) {
      SubHeader({
        primaryTitle: '最近搜索',
        operationType: OperationType.BUTTON,
        operationItem: [{ value: '清空', action: () => this.actions?.clearSearchHistory() }]
      })
      Flex({ wrap: FlexWrap.Wrap }) {
        ForEach(this.model.searchHistory, (q: string) => {
          Column() {
            Chip({
              label: { text: q },
              size: ChipSize.SMALL,
              allowClose: false,
              prefixSymbol: { normal: new SymbolGlyphModifier($r('sys.symbol.clock')) },
              onClicked: () => {
                this.submit(q);
              }
            })
          }
          .margin({ right: 8, bottom: 8 })
        }, (q: string) => q)
      }
      .width('100%')
      .padding({ left: 16, right: 16 })
    }
    .width('100%')
    .alignItems(HorizontalAlign.Start)
  }

  @Builder
  empty(icon: Resource, title: string, hint: string) {
    Column({ space: 8 }) {
      SymbolGlyph(icon)
        .fontSize(44)
        .fontColor([Colors.textTertiary])
      Text(title)
        .fontSize(15)
        .fontColor(Colors.textSecondary)
      Text(hint)
        .fontSize(12)
        .fontColor(Colors.textTertiary)
    }
    .width('100%')
    .padding({ top: 56, bottom: 32 })
  }

  build() {
    Column({ space: 4 }) {
      Row() {
        Search({ value: this.text, placeholder: '搜索标题、摘要、导图卡片', controller: this.controller })
          .id(SEARCH_INPUT_ID)
          .height(44)
          .defaultFocus(true)
          .onChange((v: string) => this.onInput(v))
          .onSubmit((v: string) => this.submit(v))
          .layoutWeight(1)
      }
      .width('100%')
      .padding({ left: 20, right: 20, top: 8 })

      if (this.text.trim().length === 0) {
        if (this.model.searchHistory.length > 0) {
          this.history()
        } else {
          this.empty($r('sys.symbol.magnifyingglass'), '搜笔记里的任何文字', '标题、摘要、导图卡片的标题与正文都能搜到')
        }
      } else if (this.model.searchHits.length === 0) {
        this.empty($r('sys.symbol.doc_text_magnifyingglass_fill'), '没有找到', '试试更短的词，或者换个说法')
      } else {
        Scroll() {
          Column({ space: 10 }) {
            ForEach(this.groups(), (g: HitGroup) => {
              Column() {
                this.groupHeader(g)
                Column() {
                  ForEach(g.hits, (h: SearchHit, i: number) => {
                    Column() {
                      HitRow({
                        hit: h,
                        query: this.text,
                        place: this.place(h.notebookId),
                        onOpen: () => this.actions?.openSearchHit(h.noteId, this.text)
                      })
                      if (i < g.hits.length - 1) {
                        Divider().color(Colors.lineSubtle).margin({ left: 48, right: 16 })
                      }
                    }
                  }, (h: SearchHit, i: number) => `${h.noteId}:${h.source}:${i}:${h.text}`)
                }
                .width('100%')
                .backgroundColor(Colors.bgContent)
                .borderRadius(Radius.md)
                .border({ width: 0.5, color: Colors.lineSubtle, radius: Radius.md })
                .clip(true)
              }
              .width('100%')
              .alignItems(HorizontalAlign.Start)
            }, (g: HitGroup) => `${g.source}:${g.hits.length}`)
          }
          .width('100%')
          .padding({ left: 20, right: 20, bottom: 24 })
        }
        .width('100%')
        .layoutWeight(1)
        .align(Alignment.Top)
        .edgeEffect(EdgeEffect.Spring)
        .scrollBar(BarState.Auto)
      }
    }
    .width('100%')
    .height('100%')
    .alignItems(HorizontalAlign.Start)
    .backgroundColor(Colors.bgCanvas)
  }
}
