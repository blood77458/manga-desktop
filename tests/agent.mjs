import { _electron as electron } from 'playwright-core'
import path from 'node:path'
import fs from 'node:fs'
import assert from 'node:assert/strict'
const profile = path.resolve('.local/agent-' + Date.now())
fs.mkdirSync(profile, { recursive: true })
const app = await electron.launch({
  executablePath: path.resolve('node_modules/electron/dist/electron.exe'),
  args: ['tests/driver.mjs'],
  env: { ...process.env, HUAXU_PROFILE: profile },
})
try {
  const w = await app.firstWindow()
  w.setDefaultTimeout(8000)
  w.on('pageerror', (err) => console.log('renderer error', err.message))
  const click = (name) => w.getByRole('button', { name, exact: true }).first().click()
  const state = () =>
    w.evaluate(async () => ({
      d: await window.studio.open((await window.studio.list())[0].id),
      jobs: await window.studio.jobs(),
    }))
  async function until(fn) {
    for (let i = 0; i < 100; i++) {
      const s = await state()
      if (fn(s)) return s
      await w.waitForTimeout(80)
    }
    console.log(
      (await state()).jobs.map((j) => [j.state, j.kind, j.error]),
      await w.locator('body').innerText(),
    )
    throw Error('not reached ' + fn)
  }
  await w.locator('.paper').waitFor()
  await w.locator('[title="新建漫画"]').click()
  await click('创建作品')
  await w.getByRole('dialog').waitFor({ state: 'hidden' })
  await click('先看分镜')
  await w.getByLabel('助手编排后自动绘制变化页').check()
  await w.getByLabel('绘制后逐页视觉复核', { exact: false }).check()
  await w.locator('[title="关闭"]').click()
  const send = async (text) => {
    await w.getByLabel('创作要求').fill(text)
    await click('发送')
  }
  await send('生成测试分镜')
  const a = await until((s) => s.jobs.length === 5 && s.jobs.every((j) => j.state === 'saved'))
  assert.deepEqual(
    a.jobs.map((j) => j.kind),
    ['agent', 'draw', 'review', 'draw', 'review'],
  )
  assert.equal(a.d.pages[0].art, a.jobs[3].result.art)
  assert.equal(a.jobs[3].seed, a.jobs[1].seed + 1)
  assert.equal(a.d.pages[0].notes, '测试观察')
  console.log('PASS Agent plan → draw → review → repair once → recheck')
  await click('本作配置')
  await w.locator('.setup nav button').filter({hasText:'角色'}).click()
  await click('绘制设定图')
  await until((s) => s.d.cast[0].ref)
  await w.locator('[title="关闭"]').click()
  await click('画格属性')
  await w.locator('.layer').first().click()
  await click('在这格内重绘')
  await send('延迟')
  await until((s) => s.jobs.at(-1)?.state === 'running')
  await click('画格属性')
  await w.getByLabel('场景与光影').fill('新场景')
  await w.getByLabel('场景与光影').blur()
  const b = await until((s) => s.jobs.length === 7 && s.jobs.at(-1).state === 'saved')
  assert.deepEqual(b.jobs.at(-1).box, b.d.pages[0].panels[0].box)
  assert.equal(b.d.pages[0].art, a.d.pages[0].art)
  assert.equal(b.d.pages[0].scene, '新场景')
  console.log('PASS portrait, panel selection, stale result held')
  await click('创作助手')
  await click('局部重绘')
  await send('错误选区')
  await w.getByText('请先在画布上拖出局部选区').waitFor()
  assert.equal((await state()).jobs.length, 7)
  console.log('PASS empty mask rejected')
} finally {
  await app.close()
}
