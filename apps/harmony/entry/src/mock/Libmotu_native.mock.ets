/*
 * Previewer 用的 libmotu_native.so 替身：engineNew 返回 0，EngineView 据此显示占位画布。
 */
const NativeMock: Record<string, Object> = {
  'engineNew': (assetsRoot: string): number => 0,
  'engineFree': (handle: number): void => {
  },
  'openNote': (handle: number, path: string): number => -3,
  'newMapNote': (handle: number, title: string): number => -3,
  'applyCommand': (handle: number, json: string): string => '{"ok":false,"error":"preview"}',
  'applyCommands': (handle: number, cmds: string[]): number => 0,
  'hitTest': (handle: number, x: number, y: number): string => '',
  'getStateJson': (handle: number): string => '{}',
  'lastError': (handle: number): string => 'preview',
  'bindView': (handle: number, viewId: string, scale: number): number => -3,
  'unbindView': (viewId: string): void => {
  },
  'setViewListener': (viewId: string, cb: (json: string) => void): number => -3,
  'nodeRect': (handle: number, nodeId: string): string => '',
  'renderStats': (viewId: string): string => '{}',
  'requestRender': (handle: number): void => {
  },
  'listTemplates': (handle: number): string => '[]',
  'newMapFromTemplate': (handle: number, id: string, title: string): number => -3,
  'listThemes': (handle: number): string => '[]',
  'setTheme': (handle: number, id: string, dark: boolean): number => -3,
  'backendInfo': (): string => '{"engine":"preview","render":"none"}'
};

export default NativeMock;
