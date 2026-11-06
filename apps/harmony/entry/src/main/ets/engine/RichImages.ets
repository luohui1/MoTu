/*
 * 富文本笔记的图片来源（文档/04 4.1、06 B4）：相册 / 拍照 / 文档扫描，全部走系统组件，不申请相册 / 相机权限：
 *   - 相册：photoAccessHelper.PhotoViewPicker（用户选中即临时授权）；
 *   - 拍照：cameraPicker.pick（系统相机拍完回结果 URI）；
 *   - 扫描：Vision Kit DocumentScanner 组件（自动裁边、矫正、增强），在 RichNoteView 里全屏弹出。
 * 入库：解码时按长边 ≤ 2048 缩小（ImageSource.createPixelMap desiredSize），PNG 仍存 PNG（保留透明），其余存 JPEG，
 *   放进笔记目录 images/，正文里只记文件名（RichDoc 的 'i:<文件名>'）。
 * 依据（对照 DevEco 6.0.1 SDK 核对）：
 *   @ohos.file.photoAccessHelper PhotoViewPicker.select / PhotoSelectResult.photoUris
 *   @ohos.multimedia.cameraPicker pick(context, [PHOTO], PickerProfile) → PickerResult.resultUri
 *   @hms.ai.DocumentScanner DocumentScanner / DocumentScannerConfig（5.0.0(12)）
 */
import { common } from '@kit.AbilityKit';
import { photoAccessHelper } from '@kit.MediaLibraryKit';
import { camera, cameraPicker } from '@kit.CameraKit';
import { image } from '@kit.ImageKit';
import { fileIo as fs } from '@kit.CoreFileKit';
import { BusinessError } from '@kit.BasicServicesKit';
import { Log } from '../common/Log';
import { FormulaPixels } from './FormulaService';

const MAX_EDGE: number = 2048;

/** 入库后的图片：文件名与像素尺寸 */
export class ImportedImage {
  name: string = '';
  w: number = 0;
  h: number = 0;
}

export class RichImages {
  /** 相册多选（最多 max 张），返回媒体库 URI；用户取消返回空数组 */
  static async pickPhotos(max: number): Promise<string[]> {
    try {
      const opts: photoAccessHelper.PhotoSelectOptions = new photoAccessHelper.PhotoSelectOptions();
      opts.MIMEType = photoAccessHelper.PhotoViewMIMETypes.IMAGE_TYPE;
      opts.maxSelectNumber = max;
      const picker: photoAccessHelper.PhotoViewPicker = new photoAccessHelper.PhotoViewPicker();
      const r: photoAccessHelper.PhotoSelectResult = await picker.select(opts);
      return r.photoUris ?? [];
    } catch (e) {
      Log.w(`相册选择失败 ${JSON.stringify(e)}`);
      return [];
    }
  }

  /** 系统相机拍一张，返回结果 URI；取消返回空数组 */
  static async takePhoto(ctx: common.Context): Promise<string[]> {
    try {
      const profile: cameraPicker.PickerProfile = { cameraPosition: camera.CameraPosition.CAMERA_POSITION_BACK };
      const r: cameraPicker.PickerResult = await cameraPicker.pick(ctx, [cameraPicker.PickerMediaType.PHOTO], profile);
      if (r.resultCode !== 0 || r.resultUri === undefined || r.resultUri.length === 0) {
        return [];
      }
      return [r.resultUri];
    } catch (e) {
      Log.w(`拍照失败 ${(e as BusinessError).code} ${(e as BusinessError).message}`);
      return [];
    }
  }

  /** 读图片文件，解码成交给引擎的预乘 BGRA / RGBA 像素（长边 ≤ maxEdge）；失败返回 undefined */
  static async pixels(path: string, maxEdge: number): Promise<FormulaPixels | undefined> {
    let src: image.ImageSource | undefined = undefined;
    let pm: image.PixelMap | undefined = undefined;
    try {
      src = image.createImageSource(path);
      const info: image.ImageInfo = await src.getImageInfo();
      const k: number = Math.min(1, maxEdge / Math.max(1, Math.max(info.size.width, info.size.height)));
      const w: number = Math.max(1, Math.round(info.size.width * k));
      const h: number = Math.max(1, Math.round(info.size.height * k));
      pm = await src.createPixelMap({ desiredSize: { width: w, height: h }, desiredPixelFormat: image.PixelMapFormat.RGBA_8888 });
      const pinfo: image.ImageInfo = pm.getImageInfoSync();
      const buf: ArrayBuffer = new ArrayBuffer(pm.getPixelBytesNumber());
      await pm.readPixelsToBuffer(buf);
      if (pinfo.alphaType === image.AlphaType.UNPREMUL) {
        const px: Uint8Array = new Uint8Array(buf);
        for (let i = 0; i < px.length; i += 4) {
          const a: number = px[i + 3] / 255;
          px[i] = Math.round(px[i] * a);
          px[i + 1] = Math.round(px[i + 1] * a);
          px[i + 2] = Math.round(px[i + 2] * a);
        }
      }
      return new FormulaPixels(buf, pinfo.size.width, pinfo.size.height);
    } catch (e) {
      Log.w(`图片解码失败 ${path} ${JSON.stringify(e)}`);
      return undefined;
    } finally {
      pm?.release();
      src?.release();
    }
  }

  /** 把一张图复制进笔记 images 目录（长边 ≤ 2048） */
  static async importImage(uri: string, dir: string): Promise<ImportedImage | undefined> {
    let file: fs.File | undefined = undefined;
    let src: image.ImageSource | undefined = undefined;
    let pm: image.PixelMap | undefined = undefined;
    try {
      if (!fs.accessSync(dir)) {
        fs.mkdirSync(dir, true);
      }
      file = fs.openSync(uri, fs.OpenMode.READ_ONLY);
      src = image.createImageSource(file.fd);
      const info: image.ImageInfo = await src.getImageInfo();
      const w0: number = info.size.width;
      const h0: number = info.size.height;
      const k: number = Math.min(1, MAX_EDGE / Math.max(1, Math.max(w0, h0)));
      const w: number = Math.max(1, Math.round(w0 * k));
      const h: number = Math.max(1, Math.round(h0 * k));
      pm = await src.createPixelMap({ desiredSize: { width: w, height: h } });
      const png: boolean = (info.mimeType ?? '').indexOf('png') >= 0 || uri.toLowerCase().endsWith('.png');
      const packer: image.ImagePacker = image.createImagePacker();
      const buf: ArrayBuffer = await packer.packToData(pm, { format: png ? 'image/png' : 'image/jpeg', quality: 88 });
      packer.release();
      const out: ImportedImage = new ImportedImage();
      out.name = `${Date.now().toString(36)}${Math.floor(Math.random() * 1296).toString(36)}.${png ? 'png' : 'jpg'}`;
      out.w = w;
      out.h = h;
      const f: fs.File = fs.openSync(`${dir}/${out.name}`, fs.OpenMode.CREATE | fs.OpenMode.WRITE_ONLY | fs.OpenMode.TRUNC);
      fs.writeSync(f.fd, buf);
      fs.closeSync(f);
      Log.i(`图片入库 ${out.name} ${w}x${h}（原 ${w0}x${h0}）`);
      return out;
    } catch (e) {
      Log.w(`图片入库失败 ${uri} ${JSON.stringify(e)}`);
      return undefined;
    } finally {
      pm?.release();
      src?.release();
      if (file !== undefined) {
        try {
          fs.closeSync(file);
        } catch (e) {
          Log.d('关闭图片文件失败');
        }
      }
    }
  }
}
