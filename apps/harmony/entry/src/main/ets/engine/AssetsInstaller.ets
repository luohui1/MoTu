/*
 * 把 rawfile/motu-assets/（构建时由 syncMotuAssets 从仓库 素材/ 同步）拷到沙盒 filesDir/motu-assets/，
 * 返回其绝对路径交给引擎 motu_engine_new(assets_root)。rawfile 在 HAP 包里，C 层不能按路径直接读，所以要先落盘。
 * 只在"素材版本 + 应用安装时间"变化时重拷（标记文件 .installed）。
 * 依据：
 *   resourceManager.getRawFileListSync / isRawDir（API 12）/ getRawFileContentSync：
 *     https://developer.huawei.com/consumer/cn/doc/harmonyos-references/js-apis-resource-manager
 *   bundleManager.getBundleInfoForSelfSync：https://developer.huawei.com/consumer/cn/doc/harmonyos-references/js-apis-bundlemanager
 */
import { bundleManager, common } from '@kit.AbilityKit';
import { BusinessError } from '@kit.BasicServicesKit';
import { fileIo as fs } from '@kit.CoreFileKit';
import { resourceManager } from '@kit.LocalizationKit';
import { util } from '@kit.ArkTS';
import { Log } from '../common/Log';

const RAW_ROOT: string = 'motu-assets';
const STAMP: string = '.installed';

export class AssetsInstaller {
  /** 返回沙盒素材目录；rawfile 里没有素材（未同步）时返回空串 */
  static install(ctx: common.UIAbilityContext): string {
    const rm: resourceManager.ResourceManager = ctx.resourceManager;
    const dest: string = `${ctx.filesDir}/${RAW_ROOT}`;
    const version: string = AssetsInstaller.readRawText(rm, `${RAW_ROOT}/VERSION`).trim();
    if (version.length === 0) {
      Log.w('rawfile 中没有 motu-assets（构建前未同步素材？），引擎用内置默认');
      return '';
    }
    const stamp: string = `${version}|${AssetsInstaller.installTime()}`;
    if (AssetsInstaller.readText(`${dest}/${STAMP}`) === stamp) {
      return dest;
    }
    const begin: number = Date.now();
    try {
      if (fs.accessSync(dest)) {
        fs.rmdirSync(dest);
      }
      fs.mkdirSync(dest, true);
      const count: number = AssetsInstaller.copyDir(rm, RAW_ROOT, dest);
      AssetsInstaller.writeText(`${dest}/${STAMP}`, stamp);
      Log.i(`素材 ${version} 已安装到 ${dest}（${count} 个文件，${Date.now() - begin} ms）`);
      return dest;
    } catch (e) {
      const err: BusinessError = e as BusinessError;
      Log.e(`安装素材失败 ${err.code} ${err.message}`);
      return '';
    }
  }

  private static copyDir(rm: resourceManager.ResourceManager, rawDir: string, destDir: string): number {
    let count: number = 0;
    let names: string[] = [];
    try {
      names = rm.getRawFileListSync(rawDir);
    } catch (e) {
      Log.w(`列 rawfile ${rawDir} 失败`);
      return 0;
    }
    for (const name of names) {
      const rawPath: string = `${rawDir}/${name}`;
      const destPath: string = `${destDir}/${name}`;
      try {
        if (rm.isRawDir(rawPath)) {
          fs.mkdirSync(destPath, true);
          count += AssetsInstaller.copyDir(rm, rawPath, destPath);
        } else {
          AssetsInstaller.copyFile(rm, rawPath, destPath);
          count++;
        }
      } catch (e) {
        Log.w(`拷贝 ${rawPath} 失败 ${(e as BusinessError).message}`);
      }
    }
    return count;
  }

  private static copyFile(rm: resourceManager.ResourceManager, rawPath: string, destPath: string): void {
    let file: fs.File | undefined = undefined;
    try {
      const data: Uint8Array = rm.getRawFileContentSync(rawPath);
      file = fs.openSync(destPath, fs.OpenMode.CREATE | fs.OpenMode.WRITE_ONLY | fs.OpenMode.TRUNC);
      fs.writeSync(file.fd, data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength));
    } catch (e) {
      Log.w(`写 ${destPath} 失败 ${(e as BusinessError).message}`);
    } finally {
      if (file !== undefined) {
        try {
          fs.closeSync(file);
        } catch (e) {
          Log.w('closeSync 失败');
        }
      }
    }
  }

  private static installTime(): string {
    try {
      const info: bundleManager.BundleInfo =
        bundleManager.getBundleInfoForSelfSync(bundleManager.BundleFlag.GET_BUNDLE_INFO_DEFAULT);
      return `${info.versionCode}-${info.updateTime}`;
    } catch (e) {
      return '0';
    }
  }

  private static readRawText(rm: resourceManager.ResourceManager, path: string): string {
    try {
      const data: Uint8Array = rm.getRawFileContentSync(path);
      return util.TextDecoder.create('utf-8').decodeToString(data);
    } catch (e) {
      return '';
    }
  }

  private static readText(path: string): string {
    try {
      return fs.accessSync(path) ? fs.readTextSync(path) : '';
    } catch (e) {
      return '';
    }
  }

  private static writeText(path: string, text: string): void {
    let file: fs.File | undefined = undefined;
    try {
      file = fs.openSync(path, fs.OpenMode.CREATE | fs.OpenMode.WRITE_ONLY | fs.OpenMode.TRUNC);
      fs.writeSync(file.fd, text);
    } catch (e) {
      Log.w(`写 ${path} 失败`);
    } finally {
      if (file !== undefined) {
        try {
          fs.closeSync(file);
        } catch (e) {
          Log.w('closeSync 失败');
        }
      }
    }
  }
}
