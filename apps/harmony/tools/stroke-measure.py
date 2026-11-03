"""量两张截图同一区域里笔迹的粗细并并排放大（stroke-compare.ps1 调用；依赖 Pillow）。

用法：python -I stroke-measure.py <书写中.jpeg> <抬笔后.jpeg> x0 y0 x1 y1 <输出.png>
粗细 = 每一列里"墨"像素（与背景色差 > 阈值）的连续段长度，取两张图都有墨的列，报告中位数 / 均值（单位：物理像素）。
"""
import statistics
import sys

from PIL import Image, ImageDraw


def ink_runs(img, x0, y0, x1, y1):
    px = img.load()
    bg = px[x0, y0]
    cols = {}
    for x in range(x0, x1):
        run, runs = 0, []
        for y in range(y0, y1):
            r, g, b = px[x, y][:3]
            d = abs(r - bg[0]) + abs(g - bg[1]) + abs(b - bg[2])
            if d > 120:
                run += 1
            elif run:
                runs.append(run)
                run = 0
        if run:
            runs.append(run)
        if runs:
            cols[x] = runs
    return cols


def main():
    sys.stdout.reconfigure(encoding='utf-8')  # -I 模式会忽略 PYTHONIOENCODING
    mid, after, x0, y0, x1, y1, out = sys.argv[1], sys.argv[2], *map(int, sys.argv[3:7]), sys.argv[7]
    a = Image.open(mid).convert('RGB')
    b = Image.open(after).convert('RGB')
    ca, cb = ink_runs(a, x0, y0, x1, y1), ink_runs(b, x0, y0, x1, y1)
    both = sorted(set(ca) & set(cb))
    if not both:
        print('两张图没有共同的墨迹列（书写中截图太早，或笔迹没出现）')
    else:
        wa = [min(ca[x]) for x in both]
        wb = [min(cb[x]) for x in both]
        print(f'共同列 {len(both)}（x {both[0]}–{both[-1]}）')
        print(f'书写中 粗细 中位 {statistics.median(wa):.1f} px / 均 {statistics.mean(wa):.2f} px')
        print(f'抬笔后 粗细 中位 {statistics.median(wb):.1f} px / 均 {statistics.mean(wb):.2f} px')
        print(f'比值 抬笔后 / 书写中 = {statistics.mean(wb) / statistics.mean(wa):.3f}')
        # 位置：同一列墨迹的上沿差（整体缩放 / 位移时会明显不为 0）
        dy = []
        for x in both:
            ya = next(y for y in range(y0, y1) if sum(abs(p - q) for p, q in zip(a.getpixel((x, y)), a.getpixel((x0, y0)))) > 120)
            yb = next(y for y in range(y0, y1) if sum(abs(p - q) for p, q in zip(b.getpixel((x, y)), b.getpixel((x0, y0)))) > 120)
            dy.append(yb - ya)
        print(f'上沿位置差 中位 {statistics.median(dy):.1f} px')
    # 并排放大：上书写中，下抬笔后（放大 2 倍）
    w, h = x1 - x0, y1 - y0
    sheet = Image.new('RGB', (w * 2, h * 4 + 12), 'white')
    sheet.paste(a.crop((x0, y0, x1, y1)).resize((w * 2, h * 2), Image.NEAREST), (0, 0))
    sheet.paste(b.crop((x0, y0, x1, y1)).resize((w * 2, h * 2), Image.NEAREST), (0, h * 2 + 12))
    ImageDraw.Draw(sheet).rectangle((0, h * 2, w * 2, h * 2 + 12), fill=(47, 128, 237))
    sheet.save(out)
    print(f'对比图 {out}')


if __name__ == '__main__':
    main()
