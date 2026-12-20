import { _electron as electron } from 'playwright-core'
import fs from 'node:fs'
import path from 'node:path'
import assert from 'node:assert/strict'
fs.mkdirSync('.local', { recursive: true })
const profile = fs.mkdtempSync(path.resolve('.local/trash-'))
const exe = process.argv[2]
async function run(fn) {
  const app = await electron.launch({
    executablePath: path.resolve(exe || 'node_modules/electron/dist/electron.exe'),
    args: exe ? [] : ['.'],
    env: { ...process.env, HUAXU_PROFILE: profile },
  })
  try {
    const w = await app.firstWindow()
    w.setDefaultTimeout(10000)
    await w.locator('.paper').waitFor()
    const click = (name) => w.getByRole('button', { name, exact: true }).click()
    const menu = () => w.locator('.project').click()
    const remove = async (title) => {
      await menu()
      await w.getByTitle('删除整部漫画《' + title + '》').click()
    }
    await fn(w, click, menu, remove)
  } finally {
    await app.close()
  }
}
let original
await run(async (w, click, menu, remove) => {
  original = await w.evaluate(async () => window.studio.open((await window.studio.list())[0].id))
  await remove(original.title)
  assert.ok((await w.locator('dialog p').innerText()).includes('共 ' + original.pages.length + ' 页'))
  await click('取消')
  await click('新建漫画')
  await w.getByPlaceholder('未命名作品').fill('测试新书')
  await click('创建作品')
  await w.locator('.project', { hasText: '测试新书' }).waitFor()
  await click('添加页面')
  await remove(original.title)
  await click('确认')
  await w.waitForFunction(async () => (await window.studio.list()).length === 1)
  await w.locator('.sheet.current', { hasText: '第 2 页' }).waitFor()
})
await run(async (w, click, menu, remove) => {
  await menu()
  await click('漫画回收站')
  await click('恢复并打开')
  await w.locator('.project', { hasText: original.title }).waitFor()
  assert.deepEqual(await w.evaluate((id) => window.studio.open(id), original.id), original)
  await remove(original.title)
  await click('确认')
  await w.locator('.project', { hasText: '测试新书' }).waitFor()
  await menu()
  await click('漫画回收站')
  await click('永久删除')
  await click('取消')
  await click('永久删除')
  await click('确认永久删除')
  await w.getByText('回收站为空').waitFor()
  for (const p of original.pages)
    assert.equal(fs.existsSync(path.join(profile, 'art', p.art + '.png')), false)
  await w.getByTitle('关闭', { exact: true }).click()
  await remove('测试新书')
  await click('确认')
  await w.locator('.project', { hasText: '未命名作品' }).waitFor()
})
console.log('PASS 漫画删除、取消、重启恢复、永久清理与空白作品')
