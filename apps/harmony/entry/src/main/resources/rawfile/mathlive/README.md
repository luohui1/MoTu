# MathLive（公式编辑）

- 来源：npm `mathlive@0.111.4`（https://registry.npmjs.org/mathlive/-/mathlive-0.111.4.tgz，
  integrity `sha512-1E5EOQnUHWn+KfEXaDTmuyxRWZrZw4WlQFyZLzJmjKEPdaX4WAnFqVfZb36mhulykcIl7/W7gKkTmutP2/9wjQ==`），
  项目主页 https://github.com/arnog/mathlive
- 许可：MIT（见同目录 `LICENSE`）
- 只取了 `mathlive.min.js`（SHA-256 `9967EFCE1BF98421748A8F3541739D700BF1C0BEB6EB7F4C0765BD512BA65388`）和 `fonts/`；
  音效 `sounds/` 没放（编辑页里关掉了按键音）
- `editor.html` 是墨图自己写的宿主页：`<math-field>` + MathLive 数学虚拟键盘；
  外壳 `engine/FormulaEditor.ets` 加载它，调用 `init(tex, groupsJson)`，内容变化经 `javaScriptProxy` 的 `motuMathEdit.changed(latex)` 回传
- 卡片上的公式图仍由 `../mathjax/`（MathJax 3）渲染
