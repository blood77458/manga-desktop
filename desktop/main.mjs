import { startBridge } from './mcp/mcp-bridge.mjs'
import { proofArchive, makeProof } from './storage/proof.mjs'
import { hints, sidecar } from './models/lora-hints.mjs'
import { categoryStore } from './models/lora-categories.mjs'
import { ilStatus, importModel, loraInfo, modelFile } from './drawing/illustrious.mjs'
import { app, net, BrowserWindow, dialog, ipcMain, protocol, shell, nativeImage } from 'electron'
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import fs from 'node:fs'
import path from 'node:path'
import { zipSync, unzipSync, strToU8, strFromU8 } from 'fflate'
import { validateStyle } from '../shared/models/styles.mjs'
import { Store, Queue, artIds } from './storage/store.mjs'
import { installPathSettings, previousPaths, resolvePaths } from './models/paths.mjs'
import { configureDrawing } from './drawing/illustrious.mjs'
import { Models } from './models/models.mjs'
import { cleanup, execute, moss } from './drawing/infer.mjs'
import { uid, validate, stamp } from '../shared/story/story.mjs'
const root = path.join(import.meta.dirname, '..')
if (process.env.HUAXU_PROFILE) app.setPath('userData', path.resolve(process.env.HUAXU_PROFILE))
protocol.registerSchemesAsPrivileged([
  { scheme: 'art', privileges: { standard: true, secure: true, supportFetchAPI: true, corsEnabled: true } },
])
if (!app.requestSingleInstanceLock()) app.quit()
else app.whenReady().then(boot)
app.on('before-quit', cleanup)
app.on('window-all-closed', () => app.quit())
async function boot() {
  const base = app.getPath('userData'),
    assets = path.join(base, 'art')
  fs.mkdirSync(assets, { recursive: true })
  const store = new Store(path.join(base, 'studio.db'), (i) => {
    const id = uid()
    fs.copyFileSync(path.join(root, 'dist', i ? 'letter.png' : 'platform.png'), asset(id))
    return id
  })
  const runtime = app.isPackaged ? path.join(process.resourcesPath, 'runtime') : path.join(root, 'runtime')
  const install = app.isPackaged ? path.dirname(app.getPath('exe')) : path.resolve(root)
  const initial = previousPaths(store, base)
  const locations = resolvePaths(install, initial)
  configureDrawing(locations, initial)
  const models = new Models(locations.models, runtime, (url, options) =>
    net.fetch(url, { ...options, cache: 'no-store', credentials: 'omit' }),
  )
  const savedLanguage = store.pref('languageId')
  if (savedLanguage) models.selectLanguage(savedLanguage)
  function asset(id) {
    if (!/^[a-f0-9-]{36}$/.test(id)) throw Error('资源编号无效')
    return path.join(assets, id + '.png')
  }
  protocol.handle('art', async (req) => {
    try {
      return new Response(await fs.promises.readFile(asset(new URL(req.url).pathname.slice(1))), {
        headers: { 'Content-Type': 'image/png', 'Access-Control-Allow-Origin': '*' },
      })
    } catch {
      return new Response(null, { status: 404 })
    }
  })
  const win = new BrowserWindow({
    width: 1540,
    height: 990,
    minWidth: 1100,
    minHeight: 730,
    backgroundColor: '#f7f7f5',
    autoHideMenuBar: true,
    show: false,
    icon: path.join(root, 'dist/icon.png'),
    webPreferences: {
      preload: path.join(import.meta.dirname, 'preload.cjs'),
      sandbox: true,
      contextIsolation: true,
      nodeIntegration: false,
    },
  })
  win.setMenu(null)
  win.webContents.on('did-fail-load', (_, code, message) => {
    dialog.showErrorBox('画序启动失败', code + ' ' + message)
    win.destroy()
  })
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))
  win.webContents.on('will-navigate', (e) => e.preventDefault())
  app.on('second-instance', () => {
    win.restore()
    win.focus()
  })
  const queue = new Queue(
    store,
    (j, s, u) => execute(models, j, asset, s, u),
    (j) => {
      if (!win.isDestroyed()) win.webContents.send('task', j)
    },
  )
  const api = (name, fn) =>
    ipcMain.handle(name, (event, ...args) => {
      if (event.sender !== win.webContents || event.senderFrame !== win.webContents.mainFrame)
        throw Error('来源不受支持')
      return fn(...args)
    })
  for (const op of ['list', 'save', 'open', 'history', 'version']) api(op, (...args) => store[op](...args))
  const styles = () => JSON.parse(store.pref('styleLibrary') || '[]')
  api('styleLibrary', () => ({
    presets: styles(),
    adapter:
      fs.statSync(path.join(models.root, 'moss-edit', 'adapter_model.safetensors'), {
        throwIfNoEntry: false,
      })?.size === 297382216,
  }))
  api('saveStyle', (preset) => {
    validateStyle(preset)
    for (const id of preset.images) if (!fs.existsSync(asset(id))) throw Error('找不到参考图')
    const next = [preset, ...styles().filter((s) => s.id !== preset.id)]
    store.pref('styleLibrary', JSON.stringify(next))
    return next
  })
  api('removeStyle', (id) => {
    const next = styles().filter((s) => s.id !== id)
    store.pref('styleLibrary', JSON.stringify(next))
    return next
  })
  const categories = categoryStore(store)
  api('showModel', (kind, name) => shell.showItemInFolder(modelFile(kind, name)))
  api('ilStatus', () => categories.catalog(ilStatus()))
  api('classifyLora', (engine, file, category) => {
    if (!['moss', 'loras'].includes(engine) || !ilStatus()[engine].includes(file))
      throw Error('找不到此 LoRA')
    categories.set(engine, file, category)
  })
  api('ilHints', async (name, action, input, moss) => {
    if (!['read', 'remember', 'online'].includes(action)) throw Error('未知操作')
    const { full, meta } = loraInfo(name, moss ? 'moss' : 'loras')
    return hints(full, meta, store, (url, options) => net.fetch(url, options), action, input)
  })
  let imports = 0
  api('ilImport', async (kind, batch = false, category) => {
    if (kind !== 'checkpoints' && !['角色', '物品', '画风'].includes(category))
      throw Error('请选择 LoRA 分类')
    if (!['loras', 'checkpoints', 'moss'].includes(kind)) throw Error('未知类型')
    const chosen = await dialog.showOpenDialog(win, {
      properties: batch && kind === 'loras' ? ['openFile', 'multiSelections'] : ['openFile'],
      filters: [
        { name: kind === 'moss' ? 'MOSS Image' : 'SDXL / Illustrious', extensions: ['safetensors'] },
      ],
    })
    if (chosen.canceled) return null
    imports++
    try {
      async function addModel(src) {
        const { name, created } = await importModel(kind, src)
        if (kind !== 'checkpoints') categories.assign(kind, name, category, created)
        if (kind !== 'checkpoints' && sidecar(src).length)
          await hints(src, { words: [], tags: [] }, store, null, 'import')
        return name
      }
      if (!batch) return await addModel(chosen.filePaths[0])
      const files = [],
        errors = []
      for (const src of chosen.filePaths) {
        try {
          files.push(await addModel(src))
        } catch (error) {
          errors.push(path.basename(src) + ' · ' + error.message)
        }
      }
      return { files, errors }
    } finally {
      imports--
    }
  })
  api('trashedBooks', () => store.trashedBooks())
  api('trashBook', (id) => queue.trashBook(id))
  api('restoreBook', (id) => queue.restoreBook(id))
  api('purgeBook', (id) => {
    let failed = 0
    for (const key of store.purgeBook(id)) {
      try {
        fs.rmSync(asset(key), { force: true })
      } catch {
        failed++
      }
    }
    return failed
  })
  api('jobs', () => queue.tasks)
  api('submit', (spec) => {
    if (
      spec.kind === 'style' &&
      (!Array.isArray(spec.images) ||
        !spec.images.length ||
        spec.images.length > 4 ||
        spec.images.some((id) => !fs.existsSync(asset(id))))
    )
      throw Error('请选择 1 至 4 张参考图')
    if (!['draw', 'agent', 'review', 'style'].includes(spec.kind) || !store.open(spec.book))
      throw Error('无效任务')
    if (
      spec.kind === 'draw' &&
      (spec.input?.width !== 1024 ||
        spec.input?.height !== 1536 ||
        !Number.isInteger(spec.steps) ||
        spec.steps < 1 ||
        spec.steps > 100)
    )
      throw Error('绘图参数不合法')
    return queue.add(spec)
  })
  api('control', (...args) => queue.control(...args))
  api('models', () => models.status())
  api('selectLanguage', (id) => {
    if (queue.active || queue.tasks.some((t) => t.state === 'waiting')) throw Error('请等待当前任务结束')
    models.selectLanguage(id)
    store.pref('languageId', id)
    return models.status()
  })
  installPathSettings({
    api,
    dialog,
    win,
    shell,
    install,
    store,
    initial,
    models,
    queue,
    drawing: configureDrawing,
    scan: ilStatus,
    importing: () => imports > 0,
  })
  api('install', (key, check) => {
    if (models.busy || models.series || queue.active) throw Error('请等待当前任务结束')
    if (key === 'all') {
      void models.prepare()
      return
    }
    if (!['moss', 'llama'].includes(key)) throw Error('模型不存在')
    void models.run(key, check)
  })
  api('pause', () => {
    models.series = false
    models.controller?.abort()
  })
  api('folder', () => shell.openPath(base))
  api('diagnose', async () => {
    const hello = await moss(models.exe('moss'), null, null, AbortSignal.timeout(15000))
    const run = promisify(execFile)
    const opts = { windowsHide: true, timeout: 15000 }
    const ll = await run(models.exe('llama'), ['--version'], opts)
    const gpu = await run(
      'nvidia-smi',
      ['--query-gpu=name,memory.total,driver_version', '--format=csv,noheader'],
      opts,
    ).catch(() => ({ stdout: '未检测到 NVIDIA 驱动' }))
    return [
      gpu.stdout.trim(),
      'MossInfer ' + hello.version + ' · 协议 ' + hello.protocol_version,
      (ll.stdout + ll.stderr).trim().split('\n')[0],
    ].join('\n')
  })
  const put = (bytes) => {
    const img = nativeImage.createFromBuffer(bytes),
      size = img.getSize()
    if (img.isEmpty() || size.width * size.height > 24000000) throw Error('图片无效或过大')
    const id = uid()
    fs.writeFileSync(asset(id), img.toPNG())
    return id
  }
  api('asPage', (id) => {
    const img = nativeImage.createFromPath(asset(id)),
      { width, height } = img.getSize()
    if (!width || !height) throw Error('素材读取失败')
    if (width === 1024 && height === 1536) return id
    const w = Math.min(width, Math.round((height * 2) / 3)),
      h = Math.min(height, Math.round(width * 1.5))
    return put(
      img
        .crop({ x: Math.floor((width - w) / 2), y: Math.floor((height - h) / 2), width: w, height: h })
        .resize({ width: 1024, height: 1536, quality: 'best' })
        .toPNG(),
    )
  })
  api('importImage', async (purpose) => {
    const r = await dialog.showOpenDialog(win, {
      properties: ['openFile'],
      filters: [{ name: '图片', extensions: ['png', 'jpg', 'jpeg'] }],
    })
    if (r.canceled) return null
    const file = r.filePaths[0]
    if (fs.statSync(file).size > 32 * 1024 * 1024) throw Error('文件超过 32 MB')
    let bytes = fs.readFileSync(file)
    if (purpose === 'style') {
      const image = nativeImage.createFromBuffer(bytes)
      const { width, height } = image.getSize()
      if (image.isEmpty() || width * height > 24000000) throw Error('图片无效或过大')
      if (Math.max(width, height) > 1536)
        bytes = image.resize(width >= height ? { width: 1536 } : { height: 1536 }).toPNG()
    }
    return { id: put(bytes), name: path.basename(file) }
  })
  async function saveFile(title, ext, bytes) {
    if (!['png', 'jpg', 'pdf', 'cbz', 'zip', 'huaxu'].includes(ext)) throw Error('不支持的格式')
    const target = await dialog.showSaveDialog(win, {
      defaultPath: title.replace(/[\\/:*?"<>|]/g, '_') + '.' + ext,
      filters: [{ name: ext.toUpperCase(), extensions: [ext] }],
    })
    if (target.canceled) return false
    const tmp = target.filePath + '.' + uid() + '.tmp'
    try {
      await fs.promises.writeFile(tmp, bytes)
      await fs.promises.rename(tmp, target.filePath)
      return true
    } finally {
      fs.rmSync(tmp, { force: true })
    }
  }
  api('exportFile', saveFile)
  api('exportProof', async (d, corrected) => {
    const bytes = proofArchive(d, (id) => fs.readFileSync(asset(id)), corrected)
    return saveFile(d.title + (corrected ? ' · 原稿校正' : ' · 模型直出'), 'cbz', bytes)
  })
  api('attachProof', async (number) => {
    if (!Number.isSafeInteger(number) || number < 1) throw Error('页码无效')
    const files = []
    for (const title of ['选择模型直出的原尺寸 PNG', '选择同尺寸的原稿 PNG']) {
      const pick = await dialog.showOpenDialog(win, {
        title,
        properties: ['openFile'],
        filters: [{ name: 'PNG', extensions: ['png'] }],
      })
      if (pick.canceled) return null
      if (fs.statSync(pick.filePaths[0]).size > 64000000) throw Error('图片过大')
      files.push(fs.readFileSync(pick.filePaths[0]))
    }
    return { ...makeProof(files[0], files[1], put), number }
  })
  api('backup', (d) => {
    const data = { 'book.json': strToU8(JSON.stringify(validate(d))) }
    for (const id of artIds(d)) data[id + '.png'] = fs.readFileSync(asset(id))
    return saveFile(d.title, 'huaxu', zipSync(data, { level: 0 }))
  })
  api('restore', async () => {
    const picked = await dialog.showOpenDialog(win, {
      properties: ['openFile'],
      filters: [{ name: '画序工程', extensions: ['huaxu'] }],
    })
    if (picked.canceled) return null
    let size = 0
    const data = unzipSync(fs.readFileSync(picked.filePaths[0]), {
      filter: (f) => {
        size += f.originalSize
        if (size > 1024 ** 3) throw Error('工程过大')
        return f.name === 'book.json' || /^[a-f0-9-]{36}\.png$/.test(f.name)
      },
    })
    const d = validate(JSON.parse(strFromU8(data['book.json'])))
    const map = new Map()
    for (const id of artIds(d)) {
      asset(id)
      map.set(id, put(data[id + '.png']))
    }
    for (const p of d.pages) {
      if (p.art) p.art = map.get(p.art)
      if (p.proof) {
        p.proof.base = map.get(p.proof.base)
        if (p.proof.delta) p.proof.delta = map.get(p.proof.delta)
      }
    }
    for (const c of d.cast) if (c.ref) c.ref = map.get(c.ref)
    for (const a of d.assets) a.id = map.get(a.id)
    if (d.artStyle) {
      const fresh = d.pages.map((p) => p.stamp === stamp(d, p))
      d.artStyle.images = d.artStyle.images.map((id) => map.get(id))
      d.artStyle.id = uid()
      d.pages.forEach((p, i) => {
        if (fresh[i]) p.stamp = stamp(d, p)
      })
    }
    d.id = uid()
    d.title += ' · 恢复'
    store.save(d, '导入工程')
    return d.id
  })
  let quitting = false
  win.on('close', (e) => {
    if (!quitting && !win.webContents.isCrashed()) {
      e.preventDefault()
      win.webContents.send('closing')
    }
  })
  api('quit', () => {
    quitting = true
    models.controller?.abort()
    cleanup()
    setImmediate(() => win.close())
  })
  win.once('ready-to-show', () => win.show())
  await win.loadFile(path.join(root, 'dist/index.html'))
  const stopBridge = startBridge(base, win, api, store, asset)
  win.once('closed', stopBridge)
  app.once('before-quit', stopBridge)
}
