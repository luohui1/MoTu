/*
 * 外壳 → 引擎的命令出口。EngineView 实现它并在挂载时登记到 AppActions.registerEngine。
 * 命令格式见 apps/harmony/native/命令协议.md。
 */
export interface EngineSink {
  /** 下发一条 JSON 命令；返回引擎的结果 JSON（{"ok":true} / {"ok":false,"error":...}） */
  send(json: string): string;
  /** 引擎状态快照 JSON */
  state(): string;
  /** NAPI 句柄（主题、笔刷等直接调 NAPI 的场合用） */
  handleId(): number;
}
