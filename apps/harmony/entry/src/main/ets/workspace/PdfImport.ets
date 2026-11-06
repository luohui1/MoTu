/*
 * 选择 PDF 并取得长期访问权（学习集 = 文档 + 关联导图，文档是外部引用，不强制导入；PRD 3.2）。
 *
 * 流程：
 *   1. picker.DocumentViewPicker 选 PDF（系统文件选择器，用户选中即临时授权）；
 *   2. fileShare.persistPermission 申请持久化授权（需要 ohos.permission.FILE_ACCESS_PERSIST）；
 *      之后每次启动、打开学习集前调用 fileShare.activatePermission 激活；
 *   3. 设备不支持持久化（错误码 801）或授权失败 → 把文件拷进沙盒 workspace/docs/，引用副本。
 *
 * 依据：
 *   DocumentViewPicker：https://developer.huawei.com/consumer/cn/doc/harmonyos-references/js-apis-file-picker
 *   授权持久化：https://developer.huawei.com/consumer/cn/doc/harmonyos-guides/file-persistpermission
 *   fileShare.persistPermission / activatePermission（API 12）：
 *     https://developer.huawei.com/consumer/cn/doc/harmonyos-references/js-apis-fileshare
 * 未核实：
 *   - fileSuffixFilters 的"描述|.后缀"写法在各设备文件选择器上的显示；
 *   - persistPermission 在平板（MatePad）上是否支持：C API 文档列出 801 "设备类型不支持"，具体哪些设备支持未查到，
 *     所以这里一律准备了拷贝回退。
 */
import { common } from '@kit.AbilityKit';
import { BusinessError } from '@kit.BasicServicesKit';
import { fileIo as fs, fileShare, picker } from '@kit.CoreFileKit';
import { Log } from '../common/Log';
import { DocRef } from './NoteMeta';
import { Workspace } from './Workspace';

const ERR_DEVICE_NOT_SUPPORTED: number = 801;

export class PdfImport {
  private context: common.UIAbilityContext;
  private workspace: Workspace;

  constructor(context: common.UIAbilityContext, workspace: Workspace) {
    this.context = context;
    this.workspace = workspace;
  }

  /** 弹出系统文件选择器选一份 PDF；用户取消返回 undefined */
  async pick(): Promise<string | undefined> {
    const opts: picker.DocumentSelectOptions = new picker.DocumentSelectOptions();
    opts.maxSelectNumber = 1;
    opts.fileSuffixFilters = ['PDF 文档|.pdf'];
    const documentPicker: picker.DocumentViewPicker = new picker.DocumentViewPicker(this.context);
    try {
      const uris: string[] = await documentPicker.select(opts);
      if (uris.length === 0) {
        return undefined;
      }
      return uris[0];
    } catch (e) {
      const err: BusinessError = e as BusinessError;
      Log.e(`DocumentViewPicker.select 失败 ${err.code} ${err.message}`);
      return undefined;
    }
  }

  /** 把一个已获临时授权的 uri（选择器 / "用墨图打开"）变成可长期引用的 DocRef */
  async adopt(uri: string, noteIdForCopy: string): Promise<DocRef> {
    const ref: DocRef = new DocRef();
    ref.uri = uri;
    ref.name = PdfImport.displayName(uri);
    const persisted: boolean = await this.persist(uri);
    ref.persisted = persisted;
    if (!persisted) {
      ref.localCopy = await this.copyToSandbox(uri, noteIdForCopy);
    }
    return ref;
  }

  /** 打开学习集前调用：激活持久化授权；失败时若有沙盒副本则改用副本 */
  async activate(doc: DocRef): Promise<boolean> {
    if (!doc.persisted) {
      return PdfImport.exists(doc.localCopy);
    }
    const policy: fileShare.PolicyInfo = { uri: doc.uri, operationMode: fileShare.OperationMode.READ_MODE };
    try {
      await fileShare.activatePermission([policy]);
      return true;
    } catch (e) {
      const err: BusinessError = e as BusinessError;
      Log.w(`activatePermission 失败 ${err.code} ${err.message}`);
      return PdfImport.exists(doc.localCopy);
    }
  }

  private static exists(path: string): boolean {
    if (path.length === 0) {
      return false;
    }
    try {
      return fs.accessSync(path);
    } catch (e) {
      return false;
    }
  }

  /** 引擎打开文档时用的路径：副本优先（沙盒路径引擎可直接 open），否则用 uri（C++ 侧需按 uri 打开，未核实） */
  static pathForEngine(doc: DocRef): string {
    return doc.localCopy.length > 0 ? doc.localCopy : doc.uri;
  }

  static displayName(uri: string): string {
    const slash: number = uri.lastIndexOf('/');
    let name: string = slash >= 0 ? uri.substring(slash + 1) : uri;
    try {
      name = decodeURIComponent(name);
    } catch (e) {
      // 保留原样
    }
    return name;
  }

  static titleFromName(name: string): string {
    const dot: number = name.toLowerCase().lastIndexOf('.pdf');
    return dot > 0 ? name.substring(0, dot) : name;
  }

  private async persist(uri: string): Promise<boolean> {
    const policy: fileShare.PolicyInfo = { uri: uri, operationMode: fileShare.OperationMode.READ_MODE };
    try {
      await fileShare.persistPermission([policy]);
      Log.i(`persistPermission 成功 ${uri}`);
      return true;
    } catch (e) {
      const err: BusinessError = e as BusinessError;
      if (err.code === ERR_DEVICE_NOT_SUPPORTED) {
        Log.w('本设备不支持持久化授权，改为拷贝进沙盒');
      } else {
        Log.w(`persistPermission 失败 ${err.code} ${err.message}，改为拷贝进沙盒`);
      }
      return false;
    }
  }

  private async copyToSandbox(uri: string, noteId: string): Promise<string> {
    this.workspace.ensure();
    const dest: string = `${this.workspace.docsDir}/${noteId}-${Date.now().toString(36)}.pdf`;
    let src: fs.File | undefined = undefined;
    try {
      src = fs.openSync(uri, fs.OpenMode.READ_ONLY);
      await fs.copyFile(src.fd, dest);
      Log.i(`PDF 已拷贝到 ${dest}`);
      return dest;
    } catch (e) {
      const err: BusinessError = e as BusinessError;
      Log.e(`拷贝 PDF 失败 ${err.code} ${err.message}`);
      return '';
    } finally {
      if (src !== undefined) {
        try {
          fs.closeSync(src);
        } catch (e) {
          Log.w('closeSync 失败');
        }
      }
    }
  }
}
