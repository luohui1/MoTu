# 手写公式识别模型（端侧，MindSpore Lite）

- 来源：Hugging Face `breezedeus/pix2text-mfr`（Pix2Text 公式识别，TrOCR 结构：DeiT 编码器 + 6 层解码器，约 3000 万参数），
  版本 `bea257edb2653f2ae413b084f2ac0e8299d08df0`；许可 MIT（见同目录 `LICENSE`，原文取自 github.com/breezedeus/Pix2Text）
- 原始 ONNX：`encoder_model.onnx`（SHA-256 `bd8d5c32…f37d`）、`decoder_model.onnx`（SHA-256 `fd0f92d7…daed`），与 HF 登记一致
- 转换：MindSpore Lite 2.7.0（与 OpenHarmony 文档一致）`converter_lite --fmk=ONNX`，编码器 `--inputShape=pixel_values:1,3,384,384`，
  8 位权重量化（`[common_quant_param] quant_type=WEIGHT_QUANT bit_num=8 min_quant_weight_size=0 min_quant_weight_channel=16`）
  - `mfr_encoder.ms` 23.4 MB，SHA-256 `47006BA1F5884A377D515005DDF2870C4641C4E4831E060BF52CC03CD3A2BD2D`；
    转换后输入是 **NHWC** `[1,384,384,3]`，输出 `last_hidden_state [1,578,384]`
  - `mfr_decoder.ms` 8.1 MB，SHA-256 `ECB57F418333F81F72E0B24A26835C9544DDC95536CD19D21609E9F00221BE8D`；
    输入 `input_ids [1,T]`、`encoder_hidden_states [1,578,384]`，输出 `logits [1,T,1200]`（无缓存，每步按 T 调 resize）
- 预处理：白底 RGB，直接缩放到 384×384，`v/255`，再 `(v-0.5)/0.5`
- 解码：起始 / 结束词元都是 2，贪心取最大值；`vocab.json` 是 `tokenizer.json` 的词表（下标 = 词元 id），
  字节级 BPE，按 GPT-2 的 bytes_to_unicode 还原成 UTF-8
- 电脑上自测（WSL，4 线程）：10 张测试图（5 条高数公式 × 印刷 / 手写风字体）对 9 张，8 位与浮点输出一致；
  编码 ≈0.35 s，解码 0.27–0.71 s
- 外壳：`engine/FormulaRecognizer.ets`（加载与推理）、`engine/FormulaEditor.ets`（手写区：Pen Kit `HandwriteComponent`，
  `getContentRange` + `getThumbnail` 取笔迹图）
