import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { resolvePaths, previousPaths, installPathSettings, preference } from '../desktop/models/paths.mjs'
import { configureDrawing, ilStatus, importModel, modelFile } from '../desktop/drawing/illustrious.mjs'
import { fixtureLora } from './model-fixtures.mjs'

test('安装目录可移动，保留旧目录和单独覆盖项', () => {
  const old = path.resolve('old')
  const store = { pref: (key) => (key === 'models' ? old : undefined) }
  assert.equal(previousPaths(store, 'profile', {}).models, old)
  const env = previousPaths(store, 'profile', { HUAXU_IL_HOME: old })
  assert.equal(env.loras, path.join(old, 'loras'))
  const defaults = resolvePaths(path.resolve('install'))
  assert.equal(defaults.models, path.resolve('install/MangaDesktopData/models'))
  assert.equal(
    resolvePaths('other', { root: old }).checkpoints,
    path.join(old, 'illustrious', 'checkpoints'),
  )
  assert.equal(resolvePaths('other', { root: old, loras: 'custom' }).loras, 'custom')
})

test('全局目录更改、刷新、打开、附加库、同名优先、撤销覆盖及任务保护', async (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'huaxu-path-'))
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }))
  const store = {
    pref(key, value) {
      assert.equal(key, preference)
      if (value) this.saved = value
      return this.saved
    },
  }
  const models = { root: dir, status: () => ({}), catalog: { llama: { folder: 'llama-variant' } } }
  let call, selected, opened
  const queue = { tasks: [] }
  const root = path.join(dir, '模型库'),
    extra = path.join(dir, 'extra')
  for (const folder of [root, extra]) fs.mkdirSync(folder)
  configureDrawing(resolvePaths(dir), {})
  installPathSettings({
    api: (_, fn) => (call = fn),
    dialog: { showOpenDialog: async () => ({ canceled: !selected, filePaths: [selected] }) },
    shell: {
      openPath: async (d) => {
        opened = d
        return ''
      },
    },
    install: dir,
    store,
    initial: {},
    models,
    queue,
    drawing: configureDrawing,
    scan: ilStatus,
    importing: () => false,
  })
  assert.equal(await call('choose', 'root'), null)
  selected = root
  await call('choose', 'root')
  assert.equal(models.root, path.join(root, 'models'))
  await call('openModel', 'llama')
  assert.equal(opened, path.join(root, 'models', 'llama-variant'))
  await call('open', 'loras')
  assert.equal(opened, path.join(root, 'illustrious', 'loras'))
  assert.ok(fs.existsSync(opened))
  fixtureLora(extra, 'sample', 'sdxl')
  const name = 'sample.safetensors'
  const full = path.join(extra, name)
  selected = extra
  await call('add', 'loras')
  assert.equal(modelFile('loras', name), full)
  await assert.rejects(call('add', 'loras'), /扫描范围/)
  await assert.rejects(call('choose', 'python'), /python.exe/)
  assert.throws(() => modelFile('loras', '../sample.safetensors'))
  fixtureLora(opened, 'sample', 'sdxl')
  assert.equal(modelFile('loras', name), path.join(opened, name))
  await call('remove', 'loras', 0)
  assert.ok(fs.existsSync(full))
  await call('choose', 'moss')
  const restart = previousPaths({ pref: () => store.saved }, dir, {})
  assert.equal(resolvePaths(dir, restart).moss, extra)
  await call('reset', 'moss')
  fixtureLora(dir, 'outfit', 'moss')
  await importModel('moss', path.join(dir, 'outfit.safetensors'))
  assert.ok(fs.existsSync(path.join(root, 'moss-loras', 'outfit.safetensors')))
  assert.equal((await call()).rows.find((r) => r.key === 'moss').count, 1)
  queue.active = true
  await assert.rejects(call('reset', 'root'), /等待/)
  queue.active = false
  await call('reset', 'root')
  assert.equal(models.root, resolvePaths(dir).models)
  assert.equal(ilStatus().moss.length, 0)
  assert.ok(fs.existsSync(path.join(root, 'moss-loras', 'outfit.safetensors')))
})
