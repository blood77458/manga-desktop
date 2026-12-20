import { _electron as electron } from 'playwright-core'
import fs from 'node:fs'
import path from 'node:path'
import assert from 'node:assert/strict'
import { Store } from '../desktop/storage/store.mjs'
import { book, uid } from '../shared/story/story.mjs'
const profile = fs.mkdtempSync(path.resolve('.local/book-'))
const db = new Store(profile + '/studio.db')
import { fixtureModels } from './model-fixtures.mjs'
fixtureModels(profile,db)
const d = book('街角 · 明日香与绫波丽')
d.cast = ['明日香', '绫波丽'].map((name, i) => ({
  id: uid(),
  name,
  look: i ? '浅色短发，黑色高领衫' : '长发，白色短外套',
  ref: '',
  variant: '',
}))
d.style = '黑白网点'
db.save(d, '新建')
db.db.close()
const exe = process.argv[2]
const launch = () =>
  electron.launch({
    executablePath: path.resolve(exe || 'node_modules/electron/dist/electron.exe'),
    args: exe ? [] : ['tests/driver.mjs'],
    env: { ...process.env, HUAXU_PROFILE: profile },
  })
const app = await launch()
try {
  const w = await app.firstWindow()
  w.setDefaultTimeout(6000)
  w.on('pageerror', (e) => console.log(e.message))
  const click = (name) => w.getByRole('button', { name, exact: true }).click()
  const read = () => w.evaluate((id) => window.studio.open(id), d.id)
  await w.locator('.paper').waitFor()
  await click('本作配置')
  const ink = 'hxink.safetensors',
    asuka = 'eva-asuka-2506364.safetensors'
  const impasto = 'MOSS-Impasto-3485744.safetensors',
    specular = 'MOSS-SpecularSkin-3500655.safetensors'
  async function candidates(label, yes, no) {
    const sel = w.getByLabel(label)
    await sel.locator('option[value="' + yes + '"]').waitFor({ state: 'attached' })
    assert.equal(await sel.locator('option[value="' + no + '"]:enabled').count(), 0)
  }
  async function classify(file, group) {
    const sel = w.getByLabel('分类 ' + file, { exact: true })
    await sel.selectOption(group)
    await w.waitForFunction(
      ([file, group]) => document.querySelector('select[aria-label="分类 ' + file + '"]').value === group,
      [file, group],
    )
  }
  await click('LoRA 分类')
  await classify(impasto, '物品')
  await classify(specular, '角色')
  await click('物品')
  await click('添加物品')
  async function fill(label, text) {
    const el = w.getByLabel(label)
    await el.fill(text)
    await el.blur()
  }
  await fill('物品名', '红伞')
  await fill(/引用名（/, 'umbrella')
  await fill('外观与用途', '红色长柄伞')
  await candidates(/MOSS 物品 LoRA/, impasto, specular)
  await w.getByLabel(/MOSS 物品 LoRA/).selectOption('MOSS-Impasto-3485744.safetensors')
  await click('角色')
  await candidates(/MOSS 角色 LoRA/, specular, impasto)
  await w.getByLabel(/MOSS 角色 LoRA/).selectOption('MOSS-SpecularSkin-3500655.safetensors')
  await click('＋ @specularskin')
  await click('底模与生成')
  await w.getByLabel(/绘图引擎/).selectOption('il')
  await click('角色')
  await candidates(/SDXL 角色 LoRA/, asuka, ink)
  await w.getByLabel(/SDXL 角色 LoRA/).selectOption('eva-asuka-2506364.safetensors')
  await click('＋ Asuka')
  await w.locator('.projectSetup').screenshot({ path: 'output/project-settings/character.png' })
  await click('底模与生成')
  await click('画风')
  await candidates('画风 LoRA 1', ink, asuka)
  await click('LoRA 分类')
  await w.getByLabel('分类 ' + ink, { exact: true }).waitFor()
  await w.locator('.projectSetup').screenshot({ path: 'output/project-settings/categories.png' })
  await w.getByLabel('分类引擎').selectOption('moss')
  await classify(impasto, '画风')
  await classify(specular, '画风')
  await click('角色')
  await click('底模与生成')
  await w.getByLabel(/绘图引擎/).selectOption('moss')
  await click('角色')
  await w
    .getByLabel(/MOSS 角色 LoRA/)
    .locator('option:disabled')
    .filter({ hasText: '原有绑定' })
    .waitFor({ state: 'attached' })
  await click('画风')
  await w.getByLabel('添加 MOSS 画风').selectOption('MOSS-Impasto-3485744.safetensors')
  await w.getByLabel('添加 MOSS 画风').selectOption('MOSS-SpecularSkin-3500655.safetensors')
  await click('底模与生成')
  await w.getByLabel(/快速调整 MOSS-Impasto/).fill('0.6')
  await w.getByLabel(/快速调整 MOSS-Specular/).fill('0.25')
  await w.locator('.projectSetup').screenshot({ path: 'output/project-settings/hub.png' })
  await w.getByTitle('关闭', { exact: true }).click()
  const box = w.getByLabel('创作要求')
  await box.fill('/as')
  await box.press('Tab')
  assert.equal(await box.inputValue(), '/asuka ')
  await box.fill('/asuka 撑着 /umbrella 走向 /')
  await w.locator('.mentionMenu').waitFor()
  await w.screenshot({ path: 'output/project-settings/mentions.png' })
  await box.press('ArrowDown')
  await box.press('Tab')
  assert.match(await box.inputValue(), /\/rei /)
  await w.waitForTimeout(200)
  const data = await read()
  assert.deepEqual(
    data.mossLoras.map((l) => l.weight),
    [0.6, 0.25],
  )
  assert.equal(data.props[0].alias, 'umbrella')
  assert.equal(data.cast[0].mossLora.trigger, '@specularskin')
  assert.equal(data.cast[0].lora.trigger, 'Asuka')
  if (!exe) {
    await click('发送')
    await w.waitForTimeout(650)
    const [j] = await w.evaluate(() => window.studio.jobs())
    assert.match(j.instruction, /明日香 撑着 红伞 走向 绫波丽/)
    assert.equal((await read()).cast[0].lora.trigger, 'Asuka')
  }
  await w.getByTitle('新建漫画', { exact: true }).click()
  await click('创建作品')
  await w.locator('.projectSetup').waitFor({ state: 'hidden' })
  await box.fill('/')
  await w.getByText(/没有匹配项/).waitFor()
  assert.equal(await w.locator('.mentionMenu b').count(), 0)
  await click('本作配置')
  await click('LoRA 分类')
  await w.getByLabel('分类引擎').selectOption('loras')
  await classify(ink, '物品')
  await click('底模与生成')
  await w.getByLabel(/绘图引擎/).selectOption('il')
  await click('画风')
  await candidates('添加画风 LoRA', 'wai-A4-V140.safetensors', ink)
  assert.equal(await w.getByLabel('画风 LoRA 1').count(), 0)
  console.log('PASS project hub, both engines, keyboard mentions and book isolation')
} finally {
  await app.close()
}

const restarted = await launch()
try {
  const w = await restarted.firstWindow()
  await w.locator('.paper').waitFor()
  const { categories } = await w.evaluate(() => window.studio.ilStatus())
  assert.equal(categories.loras['hxink.safetensors'], '物品')
  assert.equal(categories.moss['MOSS-Impasto-3485744.safetensors'], '画风')
  console.log('PASS category persistence after restart')
} finally {
  await restarted.close()
}
