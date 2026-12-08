declare module 'claude-code' {
  interface PluginState {
    'file-tree': {
      root: Shaped<string>
      open: Shaped<string[]>
      target: Shaped<string>
      armed: Shaped<string>
      tick: Shaped<number>
      note: Shaped<string>
    }
  }
}
