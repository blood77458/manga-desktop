import fs from 'node:fs'
import path from 'node:path'

export const preference = 'modelPaths.v1'
export const libraries = ['checkpoints', 'loras', 'moss']
export const fields = ['root', 'models', ...libraries, 'config', 'python']

export function resolvePaths(install, prefs = {}) {
  const root = prefs.root || path.join(install, 'MangaDesktopData')
  const sd = path.join(root, 'illustrious')
  return {
    root,
    models: prefs.models || path.join(root, 'models'),
    checkpoints: prefs.checkpoints || path.join(sd, 'checkpoints'),
    loras: prefs.loras || path.join(sd, 'loras'),
    moss: prefs.moss || path.join(root, 'moss-loras'),
    config: prefs.config || path.join(sd, 'config'),
    python: prefs.python || path.join(sd, 'venv', 'Scripts', 'python.exe'),
  }
}

export function previousPaths(store, base, env = process.env) {
  const saved = store.pref(preference)
  if (saved) return JSON.parse(saved)
  const prefs = {}
  const old = store.pref('models') || path.join(base, 'models')
  if (store.pref('models') || fs.existsSync(old)) prefs.models = old
  if (env.HUAXU_IL_HOME) {
    const sd = path.resolve(env.HUAXU_IL_HOME)
    for (const key of ['checkpoints', 'loras', 'config']) prefs[key] = path.join(sd, key)
    prefs.moss = path.resolve(sd, '..', 'moss-loras')
  }
  if (env.HUAXU_IL_PYTHON) prefs.python = path.resolve(env.HUAXU_IL_PYTHON)
  return prefs
}

export function libraryPaths(paths, prefs, key) {
  return [...new Set([paths[key], ...(prefs.extra?.[key] || [])])]
}

export function installPathSettings({
  api,
  dialog,
  win,
  shell,
  install,
  store,
  initial,
  models,
  queue,
  drawing,
  scan,
  importing,
}) {
  let prefs = initial
  const ensureIdle = () => {
    if (
      models.busy ||
      models.series ||
      queue.active ||
      queue.tasks.some((t) => t.state === 'waiting') ||
      importing()
    )
      throw Error('请先等待下载、导入及绘制任务结束，再修改目录。')
  }
  const info = () => {
    const paths = resolvePaths(install, prefs)
    const status = scan()
    const rows = fields.map((key) => ({
      key,
      path: paths[key],
      custom: !!prefs[key],
      exists: fs.existsSync(paths[key]),
      count: libraries.includes(key) ? status[key].length : undefined,
      extra: prefs.extra?.[key] || [],
    }))
    return { rows, ready: status.ready, warnings: status.warnings, models: models.status() }
  }
  api('pathSettings', async (action = 'refresh', key, index) => {
    if (action === 'refresh') return info()
    if (action === 'openModel' && ['moss', 'llama'].includes(key)) {
      const dir = path.join(models.root, models.catalog[key].folder ?? key)
      await fs.promises.mkdir(dir, { recursive: true })
      const error = await shell.openPath(dir)
      if (error) throw Error(error)
      return
    }
    if (!fields.includes(key)) throw Error('未知目录')
    const paths = resolvePaths(install, prefs)
    if (action === 'open') {
      const selected = index === undefined ? paths[key] : prefs.extra?.[key]?.[index]
      if (typeof selected !== 'string') throw Error('目录不存在')
      const dir = key === 'python' ? path.dirname(selected) : selected
      if (index === undefined) await fs.promises.mkdir(dir, { recursive: true })
      if (!fs.statSync(dir).isDirectory()) throw Error('请选择文件夹')
      const error = await shell.openPath(dir)
      if (error) throw Error(error)
      return info()
    }
    ensureIdle()
    const current = prefs,
      next = structuredClone(prefs)
    if (action === 'reset') delete next[key]
    else if (
      action === 'remove' &&
      libraries.includes(key) &&
      Number.isInteger(index) &&
      index >= 0 &&
      next.extra?.[key]?.[index]
    ) {
      next.extra[key].splice(index, 1)
    } else if (action === 'choose' || (action === 'add' && libraries.includes(key))) {
      const file = key === 'python'
      const picked = await dialog.showOpenDialog(win, {
        title: file
          ? '选择 SDXL 环境的 python.exe'
          : action === 'add'
            ? '添加扫描目录'
            : '选择目录（不会移动已有文件）',
        defaultPath: paths[key],
        properties: file ? ['openFile'] : ['openDirectory', 'createDirectory'],
        ...(file ? { filters: [{ name: 'Python', extensions: ['exe'] }] } : {}),
      })
      if (picked.canceled) return null
      ensureIdle()
      if (prefs !== current) throw Error('设置已变化，请刷新后重试')
      const chosen = path.resolve(picked.filePaths[0])
      const first = path.relative(install, chosen).split(path.sep)[0].toLowerCase()
      if (action === 'choose' && ['resources', 'locales'].includes(first))
        throw Error('此位置属于程序运行目录，升级时可能被替换。请选择其他位置。')
      if (file && (!/^python(w)?\.exe$/i.test(path.basename(chosen)) || !fs.statSync(chosen).isFile()))
        throw Error('请选择 Python 环境中的 python.exe')
      if (!file && !fs.statSync(chosen).isDirectory()) throw Error('请选择文件夹')
      if (action === 'add') {
        if (libraryPaths(paths, prefs, key).some((dir) => !path.relative(dir, chosen)))
          throw Error('该目录已在扫描范围中')
        next.extra ??= {}
        ;(next.extra[key] ??= []).push(chosen)
      } else next[key] = chosen
    } else throw Error('操作不支持')
    const updated = resolvePaths(install, next)
    for (const kind of libraries)
      if (next.extra?.[kind])
        next.extra[kind] = next.extra[kind].filter((dir) => path.relative(updated[kind], dir))
    store.pref(preference, JSON.stringify(next))
    prefs = next
    if (models.root !== updated.models) {
      models.root = updated.models
      models.errors = {}
    }
    drawing(updated, prefs)
    return info()
  })
}
