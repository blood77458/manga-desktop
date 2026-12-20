import { _electron as electron } from 'playwright-core'
import fs from 'node:fs'
import path from 'node:path'
import assert from 'node:assert/strict'
import { fixtureLora } from './model-fixtures.mjs'
const profile = fs.mkdtempSync(path.resolve('.local/global-'))
const exe = process.argv[2]
const launch = () =>
  electron.launch({
    executablePath: path.resolve(exe || 'node_modules/electron/dist/electron.exe'),
    args: exe ? [] : ['.'],
    env: { ...process.env, HUAXU_PROFILE: profile, HUAXU_IL_HOME: '', HUAXU_IL_PYTHON: '' },
  })
const app = await launch()
try {
  const w = await app.firstWindow()
  w.setDefaultTimeout(15000)
  const click = (name) => w.getByRole('button', { name, exact: true }).click()
  await w.locator('.paper').waitFor({ timeout: 30000 })
  await click('全局设置')
  const paths = () => w.evaluate(() => window.studio.pathSettings())
  const expected = path.join(exe ? path.dirname(path.resolve(exe)) : process.cwd(), 'MangaDesktopData')
  assert.equal((await paths()).rows[0].path, expected)
  await app.evaluate(({ dialog, shell }, profile) => {
    dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [profile] })
    shell.openPath = async (dir) => {
      globalThis.opened = dir
      return ''
    }
    shell.showItemInFolder = (file) => {
      globalThis.revealed = file
    }
  }, profile)
  await w.getByTitle('选择 · 模型数据根目录', { exact: true }).click()
  await w.getByText(profile, { exact: true }).waitFor()
  await w.getByTitle('打开所在文件夹 · SDXL LoRA', { exact: true }).click()
  const library = path.join(profile, 'illustrious', 'loras')
  await w.waitForFunction(() => !document.querySelector('.globalTabs button:last-child').disabled)
  assert.equal(await app.evaluate(() => globalThis.opened), library)
  fixtureLora(library, '示例', 'sdxl')
  await click('刷新')
  await w
    .locator('.pathGroup')
    .filter({ hasText: 'SDXL LoRA' })
    .getByText(/1 个可用/)
    .waitFor()
  await w.screenshot({ path: '.local/global-settings.png' })
  await click('LoRA 分类')
  await w.getByLabel('分类引擎').selectOption('loras')
  await click('定位文件')
  assert.equal(await app.evaluate(() => globalThis.revealed), path.join(library, '示例.safetensors'))
  await click('本地 MCP')
  await w.getByLabel('本地 MCP').waitFor()
  await click('本机模型中心')
  await w.getByLabel('编剧与视觉模型').waitFor()
} finally {
  await app.close()
}
const second = await launch()
try {
  const w = await second.firstWindow()
  await w.locator('.paper').waitFor()
  assert.equal((await w.evaluate(() => window.studio.pathSettings())).rows[0].path, profile)
  console.log('PASS global paths, native picker/open dispatch, refresh, reveal, tabs, restart')
} finally {
  await second.close()
}
