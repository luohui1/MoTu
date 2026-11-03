/*
 * 外壳 → 引擎的命令出口。EngineView 实现它并在挂载时登记到 AppActions.registerEngine。
 * 命令格式见 apps/harmony/native/命令协议.md。
 */
export interface EngineSink {
  /** 下发一条 JSON 命令；返回 0 成功，<0 失败 */
  send(json: string): number;
  /** 引擎状态快照 JSON */
  state(): string;
}
