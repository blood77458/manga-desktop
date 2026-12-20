import { _electron as electron } from 'playwright-core'
import path from 'node:path'
import fs from 'node:fs'
import assert from 'node:assert/strict'
const profile = path.resolve('.local/test-' + Date.now())
fs.mkdirSync(profile, { recursive: true })
const bin = process.argv[2]
const args = bin ? [] : ['.']
const executablePath = bin ? path.resolve(bin) : path.resolve('node_modules/electron/dist/electron.exe')
const env = { ...process.env, HUAXU_PROFILE: profile }
delete env.ELECTRON_RUN_AS_NODE
let app, w
async function start() {
  app = await electron.launch({ executablePath, args, env, timeout: 18000 })
  app.process().stderr.on('data', (v) => console.log(String(v).slice(-450)))
  w = await app.firstWindow({ timeout: 12000 })
  w.setDefaultTimeout(7000)
  w.on('pageerror', (err) => console.log('renderer error', err.message))
  w.on('console', (m) => {
    if (m.type() === 'error') console.log(m.text())
  })
  await w.locator('.paper').waitFor()
}
try {
  await start()
  await w.waitForTimeout(600)
  console.log((await w.locator('body').innerText()).slice(0, 440))
  await w.screenshot({ path: '.local/screen.png' })
  console.log(await w.evaluate(() => window.studio.diagnose()))
  const click = (name) => w.getByRole('button', { name, exact: true }).first().click()
  const title = (name) =>
    w
      .locator('[title="' + name + '"]')
      .first()
      .click()
  const load = () => w.evaluate(async () => window.studio.open((await window.studio.list())[0].id))
  const until = async (fn) => {
    for (let i = 0; i < 40; i++) {
      if (fn(await load())) return
      await w.waitForTimeout(100)
    }
    throw Error('state not reached: ' + String(fn))
  }
  const close = () => title('关闭')
  async function drag(x, y, dx, dy) {
    const r = await w.locator('.paper canvas').first().boundingBox(),
      z = r.width / 1024
    await w.mouse.move(r.x + z * x, r.y + z * y)
    await w.mouse.down()
    await w.mouse.move(r.x + z * (x + dx), r.y + z * (y + dy), { steps: 9 })
    await w.mouse.up()
  }
  const d = await load()
  assert.equal(d.pages.length, 2)
  await app.evaluate(({ dialog }, dir) => {
    dialog.showSaveDialog = async (_, opts) => ({
      canceled: false,
      filePath: dir + '/output.' + opts.filters[0].extensions[0],
    })
    dialog.showOpenDialog = async (_, opts) => ({
      canceled: false,
      filePaths: [dir + '/output.' + opts.filters[0].extensions[0]],
    })
  }, profile)
  await drag(140, 115, 180, 90)
  await until((d) => d.pages[0].dialogue[0].x > 170)
  await title('撤销 Ctrl+Z')
  await until((d) => d.pages[0].dialogue[0].x === 52)
  await title('重做 Ctrl+Y')
  await until((d) => d.pages[0].dialogue[0].x > 170)
  console.log('PASS drag / undo / redo')
  await click('对白')
  await w.getByLabel('文字内容').fill('测试对白')
  await w.getByLabel('文字内容').blur()
  await until((d) => d.pages[0].dialogue.at(-1).text === '测试对白')
  await title('切换锁定')
  await until((d) => d.pages[0].dialogue.at(-1).locked)
  await title('切换锁定')
  await title('删除对象')
  await until((d) => d.pages[0].dialogue.length === 2)
  await click('创作助手')
  await click('局部重绘')
  await drag(145, 250, 220, 170)
  await w.getByText('已选局部区域').waitFor()
  await w.getByLabel('创作要求').fill('把远处的灯改成红色')
  await titleOrSend()
  async function titleOrSend() {
    await click('发送')
  }
  await w.getByText('下载模型', { exact: true }).first().waitFor()
  assert.equal((await w.evaluate(() => window.studio.jobs())).length, 0)
  await close()
  await click('选择')
  console.log('PASS text / lock / mask / missing model guard')
  await click('本作配置')
  await w.locator('.setup nav button').filter({hasText:'角色'}).click()
  await click('添加角色')
  await until((d) => d.cast.length === 2)
  await close()
  await click('版本历史')
  await w.locator('.versions button').first().click()
  await w.getByText('恢复此版本').waitFor()
  await close()
  await click('导出')
  for (const [i, f] of ['png', 'jpg', 'pdf', 'cbz', 'zip', 'huaxu'].entries()) {
    await click((i < 2 ? '单页 ' : i < 5 ? '整书 ' : '工程 ') + f.toUpperCase())
    const file = profile + '/output.' + f
    for (let i = 0; i < 180 && !fs.existsSync(file); i++) await w.waitForTimeout(80)
    assert.ok(fs.existsSync(file), 'export failed ' + f + ' ' + (await w.locator('body').innerText()))
    const bytes = fs.readFileSync(file)
    assert.ok(bytes.length > 10000)
    if (f === 'png') {
      const { PNG } = await import('pngjs'),
        png = PNG.sync.read(bytes)
      assert.equal(png.width, 1024)
      assert.equal(png.height, 1536)
      assert.ok(png.data[(410 * 1024 + 708) * 4] < 245)
    }
    if (f === 'pdf') assert.equal(bytes.subarray(0, 4).toString(), '%PDF')
    if (f === 'cbz' || f === 'zip') {
      const { unzipSync } = await import('fflate')
      assert.equal(Object.keys(unzipSync(bytes)).length, 2)
    }
    console.log('PASS ' + f, bytes.length)
  }
  await close()
  await w.locator('.project').click()
  await click('导入工程包')
  await until((d) => d.title.endsWith('恢复'))
  assert.notEqual((await load()).id, d.id)
  await click('素材库')
  await click('导入图片')
  await click('设为当前页底图')
  await until((d) => d.pages[0].art === d.assets[0]?.id)
  console.log('PASS restore and import')
  await title('新建漫画')
  await w.getByLabel('作品名称').fill('独立作品')
  await click('创建作品')
  await until((d) => d.title === '独立作品')
  await title('添加页面')
  await title('复制页面')
  await until((d) => d.pages.length === 3)
  await title('上移')
  await click('画格属性')
  await click('错落四格')
  await until((d) => d.pages[1].panels.length === 4)
  await w.getByLabel('场景与光影').fill('重启后验证')
  await w.getByLabel('场景与光影').blur()
  await until((d) => d.pages[1].scene === '重启后验证')
  const final = await load()
  await app.close()
  await start()
  assert.deepEqual(await load(), final)
  console.log('PASS new / duplicate / reorder / layout / persistent restart', profile)
} finally {
  await app?.close()
}
