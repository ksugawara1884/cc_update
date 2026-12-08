import { atom, read, update } from 'claude-code'
import type { Register, ThemeSetArgs } from 'claude-code'

import { makeColors } from './make-colors.js'
import { SCENE } from './scene.js'

const PANE = 'file-tree'
const sh = (k: string) => ({ shape: k + '-1' })
const root = atom({ plugin: 'file-tree', key: 'root' } as const, '', sh('root'))
const open = atom({ plugin: 'file-tree', key: 'open' } as const, [], sh('open'))
const target = atom({ plugin: 'file-tree', key: 'target' } as const, '', sh('target'))
const armed = atom({ plugin: 'file-tree', key: 'armed' } as const, '', sh('armed'))
const tick = atom({ plugin: 'file-tree', key: 'tick' } as const, 0, sh('tick'))
const note = atom({ plugin: 'file-tree', key: 'note' } as const, '', sh('note'))

// 夜空に合わせた暗めの配色（ダーク専用）
const { theme } = makeColors({
  label: 'Constellations',
  roles: { accent: '#8fa8ff', danger: '#ff7a7a', success: '#7fd6a0', warning: '#e8b865', pro: '#b79bff' },
  only: 'dark',
  dark: {
    gray: {
      anchors: {
        'surface-0': '#080b16',
        'surface-1': '#0e1324',
        'surface-2': '#141a30',
        'surface-3': '#1a2140',
        'text-primary': '#eef1ff',
        'text-secondary': '#c3cbe8',
        'text-muted': '#9aa5cc',
      },
    },
  },
})
// 実験: 独自配色が面を不透明に塗って背景を隠していないか確かめるため、colors を外す
void theme
const LOOK: ThemeSetArgs = {
  overrideColorScheme: 'dark',
  backdrop: { scene: 'constellations', glass: { blur: 0, opacity: 0 } },
}

const join = (a: string, b: string) => a.replace(/\/+$/, '') + '/' + b
const IGNORE = new Set(['.git', 'node_modules'])

const TEST = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100" preserveAspectRatio="xMidYMid slice"><rect width="100" height="100" fill="#ff0044"/></svg>'
let calls = 0
let seen = ''

export const register: Register = on => {
  on('session.start', async ($, e, next) => {
    try {
      const set = await $.theme.set(LOOK)
      if (!set.isDrawn) $.ui.status(set.reason)
    } catch (err) {
      $.ui.toast('theme error: ' + String(err))
    }
    await update($, root, () => e.cwd)
    await update($, target, () => e.cwd)
    await $.command.register({ name: 'file-tree', description: 'ファイルツリーのパネルを開く' })
    void $.ui.open({ id: PANE, title: 'Files' })
    return next(e)
  })

  on('ui.render', { component: 'Backdrop' }, ($, e, next) => {
    if (e.surface !== 'desktop' && e.surface !== 'mobile') return next(e)
    const { Svg } = $.ui.resolve(e)
    calls += 1
    seen = e.surface + ' ' + e.requestId + ' ' + e.props.plugin
    return <Svg source={TEST} alt="星座の夜空" />
  })

  on('command.run', { command: 'file-tree' }, async $ => {
    await $.ui.open({ id: PANE, title: 'Files' })
    return { text: 'ファイルツリーを開きました。' }
  })

  on('ui.render', { component: 'Pane', requestId: PANE }, async ($, e) => {
    const { Box, Text, Button, Input } = $.ui.resolve(e)
    const base = await read($, root)
    const opened = await read($, open)
    const dest = (await read($, target)) || base
    const arm = await read($, armed)
    const msg = await read($, note)
    await read($, tick)
    const refresh = () => update($, tick, n => n + 1)
    const say = (s: string) => update($, note, () => s)

    const create = async (name: string, isDir: boolean) => {
      const n = name.trim()
      if (!n || n.includes('..')) return say('名前が不正です')
      const p = join(dest, n)
      try {
        if (await $.fs.exists(p)) return say('既に存在します: ' + n)
        await $.fs.write(isDir ? join(p, '.gitkeep') : p, '')
        await say((isDir ? 'フォルダ作成: ' : 'ファイル作成: ') + n)
        if (!opened.includes(dest)) await update($, open, l => [...l, dest])
      } catch (err) {
        await say('失敗: ' + String(err))
      }
      await refresh()
    }
    const remove = async (p: string) => {
      if (arm !== p) return update($, armed, () => p)
      try {
        await $.fs.remove(p)
        await say('削除: ' + p.split('/').pop())
        if (dest === p || dest.startsWith(p + '/')) await update($, target, () => base)
      } catch (err) {
        await say('失敗: ' + String(err))
      }
      await update($, armed, () => '')
      await refresh()
    }
    const toggle = (p: string) =>
      update($, open, l => (l.includes(p) ? l.filter(x => x !== p) : [...l, p]))

    type Row = { path: string; name: string; dir: boolean; depth: number }
    const rows: Row[] = []
    const walk = async (dir: string, depth: number) => {
      let list: Awaited<ReturnType<typeof $.fs.list>> = []
      try {
        list = await $.fs.list(dir)
      } catch {
        return
      }
      list = list
        .filter(x => !IGNORE.has(x.name))
        .sort((a, b) => (a.kind === 'dir' ? 0 : 1) - (b.kind === 'dir' ? 0 : 1) || a.name.localeCompare(b.name))
      for (const x of list) {
        const p = join(dir, x.name)
        const isDir = x.kind === 'dir'
        rows.push({ path: p, name: x.name, dir: isDir, depth })
        if (isDir && opened.includes(p) && rows.length < 500) await walk(p, depth + 1)
      }
    }
    await walk(base, 0)

    const rel = dest === base ? '/' : dest.slice(base.length)
    return (
      <Box flexDirection="column">
        <Text bold>{base.split('/').pop() || '/'}</Text>
        <Text dimColor>追加先: {rel}</Text>
        <Text dimColor>bg呼出 {calls} {seen}</Text>
        <Input key="newname" placeholder="＋ ファイル名" onSubmit={v => create(v, false)} />
        <Input key="newdir" placeholder="＋ フォルダ名" onSubmit={v => create(v, true)} />
        <Box>
          <Button key="root" onPress={() => update($, target, () => base)}>ルート</Button>
          <Button key="refresh" onPress={refresh}>更新</Button>
        </Box>
        {msg !== '' && <Text dimColor>{msg}</Text>}
        {rows.map(r => (
          <Box key={r.path}>
            <Button
              key={'o' + r.path}
              plain
              onPress={() => (r.dir ? (toggle(r.path), update($, target, () => r.path)) : undefined)}
            >
              <Text>
                {'  '.repeat(r.depth)}
                {r.dir ? (opened.includes(r.path) ? '▾ ' : '▸ ') : '  '}
                {r.name}
                {r.dir ? '/' : ''}
              </Text>
            </Button>
            <Button key={'d' + r.path} plain onPress={() => remove(r.path)}>
              <Text color="red">{arm === r.path ? ' 本当に削除?' : ' ✕'}</Text>
            </Button>
          </Box>
        ))}
      </Box>
    )
  })
}
