/*
 * 设置项持久化（文档/04 2.9 设置页；06 计划 C5）：用户首选项 preferences，文件名 motu_settings。
 * 键名是跨会话约定（pen-strokes 的手写页读同一份）：
 *   penDoubleTap: 'eraser' | 'prev' | 'none'   手写笔双击动作（切橡皮 / 回上一支笔 / 不响应）
 *   stylusOnly:   boolean                      仅手写笔模式（手指不书写）
 *   appearance:   'system' | 'light' | 'dark'  外观
 *   sortMode:     'updated' | 'created' | 'title'  笔记本内页排序
 *   searchHistory: string（JSON 数组，最多 10 条）
 *   devMode:      boolean                      开发者选项（设置 → 关于 → 连点版本号 7 次打开；07 打磨清单 R7）
 * 依据：@ohos.data.preferences（getPreferencesSync / getSync / putSync 自 API 10；flush 异步落盘）
 *   https://developer.huawei.com/consumer/cn/doc/harmonyos-references/js-apis-data-preferences
 */
import { preferences } from '@kit.ArkData';
import { common } from '@kit.AbilityKit';
import { BusinessError } from '@kit.BasicServicesKit';
import { Log } from '../common/Log';

export const SETTINGS_FILE: string = 'motu_settings';
export const KEY_PEN_DOUBLE_TAP: string = 'penDoubleTap';
export const KEY_STYLUS_ONLY: string = 'stylusOnly';
export const KEY_APPEARANCE: string = 'appearance';
export const KEY_SORT_MODE: string = 'sortMode';
export const KEY_SEARCH_HISTORY: string = 'searchHistory';
export const KEY_DEV_MODE: string = 'devMode';
/** 搜索历史最多保留几条（文档/04 2.8） */
export const SEARCH_HISTORY_MAX: number = 10;

export class SettingsStore {
  private prefs?: preferences.Preferences;

  constructor(context: common.Context) {
    try {
      const opts: preferences.Options = { name: SETTINGS_FILE };
      this.prefs = preferences.getPreferencesSync(context, opts);
    } catch (e) {
      const err: BusinessError = e as BusinessError;
      Log.e(`打开设置失败 ${err.code} ${err.message}`);
    }
  }

  getString(key: string, def: string): string {
    try {
      const v: preferences.ValueType | undefined = this.prefs?.getSync(key, def);
      return typeof v === 'string' ? v : def;
    } catch (e) {
      return def;
    }
  }

  getBool(key: string, def: boolean): boolean {
    try {
      const v: preferences.ValueType | undefined = this.prefs?.getSync(key, def);
      return typeof v === 'boolean' ? v : def;
    } catch (e) {
      return def;
    }
  }

  put(key: string, value: string | boolean): void {
    try {
      this.prefs?.putSync(key, value);
      this.prefs?.flush().catch((e: BusinessError) => {
        Log.w(`设置落盘失败 ${key} ${e.code}`);
      });
    } catch (e) {
      const err: BusinessError = e as BusinessError;
      Log.e(`写设置失败 ${key} ${err.code} ${err.message}`);
    }
  }

  searchHistory(): string[] {
    try {
      const arr: string[] = JSON.parse(this.getString(KEY_SEARCH_HISTORY, '[]')) as string[];
      return arr.filter((s: string) => typeof s === 'string' && s.length > 0).slice(0, SEARCH_HISTORY_MAX);
    } catch (e) {
      return [];
    }
  }

  /** 记一条搜索词到最前（去重），最多 SEARCH_HISTORY_MAX 条；返回新列表 */
  pushSearchHistory(query: string): string[] {
    const q: string = query.trim();
    const list: string[] = this.searchHistory().filter((s: string) => s !== q);
    if (q.length > 0) {
      list.unshift(q);
    }
    const out: string[] = list.slice(0, SEARCH_HISTORY_MAX);
    this.put(KEY_SEARCH_HISTORY, JSON.stringify(out));
    return out;
  }

  clearSearchHistory(): void {
    this.put(KEY_SEARCH_HISTORY, '[]');
  }
}
