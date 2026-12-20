import { _electron as electron } from 'playwright-core'
import path from 'node:path'
import fs from 'node:fs'
import assert from 'node:assert/strict'
import { DatabaseSync } from 'node:sqlite'
const profile = fs.mkdtempSync(path.resolve('.local/style-test-'))
const bin = process.argv[2]
if (bin) {
  const db = new DatabaseSync(profile + '/studio.db')
  db.exec('CREATE TABLE prefs(key TEXT PRIMARY KEY,value TEXT)')
  db.prepare('INSERT INTO prefs VALUES(?,?)').run('models', path.resolve('../MangaDesktopData/models'))
  db.close()
}
const app = await electron.launch({
  executablePath: path.resolve(bin || 'node_modules/electron/dist/electron.exe'),
  args: bin ? [] : ['tests/driver.mjs'],
  env: { ...process.env, HUAXU_PROFILE: profile },
  timeout: 30000,
})
try {
  const w = await app.firstWindow()
  w.setDefaultTimeout(12000)
  w.on('pageerror', (err) => console.log(err.message))
  const click = (name) => w.getByRole('button', { name, exact: true }).click()
  const read = () => w.evaluate(async () => window.studio.open((await window.studio.list())[0].id))
  await w.locator('.paper').waitFor()
  await app.evaluate(
    ({ dialog }, [png, zip]) => {
      dialog.showOpenDialog = async (_, o) => ({
        canceled: false,
        filePaths: [o.filters[0].extensions.includes('png') ? png : zip],
      })
      dialog.showSaveDialog = async () => ({ canceled: false, filePath: zip })
    },
    [path.resolve('public/platform.png'), profile + '/copy.huaxu'],
  )
  const before = await read()
  await click('本作配置')
  await w.locator('.setup nav button').filter({hasText:'画风'}).click()
  await w.getByText('参考图与画风预设',{exact:true}).click()
  await click('导入参考图')
  await w.getByAltText('参考图1').waitFor()
  await w.getByLabel('画风名称').fill('晨光')
  if (!bin) {
    await click('分析画风')
    await w.waitForFunction(() => document.querySelector('[aria-label="线稿与笔触"]').value === '细线')
    await w.getByLabel('MOSS 图片引导').uncheck()
    await click('试画本页')
    await w.getByAltText('试画结果').waitFor()
    assert.deepEqual(await read(), before)
  } else {
    await w.getByRole('textbox', { name: '线稿与笔触' }).fill('细线')
    await w.getByLabel('MOSS 图片引导').check()
  }
  await click('保存并应用全书')
  await w.getByRole('dialog').waitFor({ state: 'hidden' })
  await w.waitForTimeout(400)
  const after = await read()
  assert.deepEqual(after.pages, before.pages)
  assert.equal(after.artStyle.name, '晨光')
  assert.equal(after.artStyle.visual, !!bin)
  assert.equal((await w.evaluate(() => window.studio.styleLibrary())).presets.length, 1)
  const restored = await w.evaluate(async (d) => {
    await window.studio.backup(d)
    return window.studio.open(await window.studio.restore())
  }, after)
  assert.notEqual(restored.artStyle.images[0], after.artStyle.images[0])
  assert.deepEqual(restored.artStyle.parts, after.artStyle.parts)
  await click('本作配置')
  await w.locator('.setup nav button').filter({hasText:'画风'}).click()
  await w.getByText('参考图与画风预设',{exact:true}).click()
  await click('恢复内置画风')
  await w.waitForTimeout(350)
  assert.equal((await w.evaluate((id) => window.studio.open(id), before.id)).artStyle, undefined)
  console.log('PASS styles: import, apply, no page overwrite, backup, restore, reset')
} finally {
  await app.close()
}

