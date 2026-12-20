import test from 'node:test'
import assert from 'node:assert/strict'
import { book, stamp, uid, validate, page } from '../shared/story/story.mjs'
import { defaults, ilPlan } from '../shared/models/illustrious.mjs'
function fixture() {
  const d = book()
  d.il = structuredClone(defaults)
  d.cast = ['小光', '小祈'].map((name, i) => ({
    name,
    id: uid(),
    look: '',
    variant: '',
    ref: '',
    lora: { file: 'person' + i + '.safetensors', weight: 0.35, trigger: 'tag' + i },
  }))
  d.pages = [page(1, 'street', [{ description: '小光 waiting' }, { description: '小祈 waving' }])]
  return validate(d)
}
test('逐格仅使用出场角色与全书画师，变更权重让底图过期', () => {
  const d = fixture(),
    p = d.pages[0],
    start = stamp(d, p)
  const q = ilPlan(d, p)
  assert.deepEqual(
    q.frames.map((f) => f.layers.map((l) => l.file)),
    [
      ['hxink.safetensors', 'person0.safetensors'],
      ['hxink.safetensors', 'person1.safetensors'],
    ],
  )
  assert.ok(!q.frames[0].prompt.includes('tag1'))
  d.cast[1].lora.weight = 0.77
  assert.notEqual(stamp(d, p), start)
  delete d.il
  assert.equal(ilPlan(d, p), undefined)
})
test('角色卡忽略底图和其他人物，权重 0 关闭适配器', () => {
  const d = fixture()
  d.il.strength = 0.4
  const plan = ilPlan(d, d.pages[0], d.cast[1])
  assert.equal(plan.strength, 0)
  assert.equal(plan.frames[0].layers[1].trigger, 'tag1')
  d.il.artist.weight = 0
  assert.equal(ilPlan(d, d.pages[0]).frames[0].layers.length, 1)
})
test('拒绝损坏的 LoRA 路径及参数', () => {
  const d = fixture()
  d.il.artist.file = '../outside.safetensors'
  assert.throws(() => validate(d))
  d.il = structuredClone(defaults)
  d.cast[0].lora.weight = Infinity
  assert.throws(() => validate(d))
})
test('局部重绘只引用选区内的角色', () => {
  const d = fixture()
  const q = ilPlan(d, d.pages[0], null, [50, 50, 500, 580], 'smile')
  assert.equal(q.frames.length, 1)
  assert.match(q.frames[0].prompt, /smile/)
  assert.doesNotMatch(q.frames[0].prompt, /tag1/)
  assert.ok(q.strength > 0)
})
test('保线稿仅用于有底图的重绘，不改变角色卡或纯文生图', () => {
  const d = fixture(),
    p = d.pages[0],
    initial = stamp(d, p)
  d.il.retainInk = true
  assert.equal(stamp(d, p), initial)
  assert.equal(ilPlan(d, p, null, [20, 20, 240, 300]).retainInk, true)
  d.il.strength = 0.22
  assert.equal(ilPlan(d, p).retainInk, true)
  assert.equal(ilPlan(d, p, d.cast[0]).retainInk, undefined)
  d.il.retainInk = 'true'
  assert.throws(() => validate(d))
})
test('单人反向提示仅作用于本人，双人同格不排除另一人的特征', () => {
  const d = fixture(),
    p = d.pages[0]
  d.cast[0].negative = 'long hair'
  d.cast[1].negative = 'short hair'
  p.panels[0].negative = 'extra fingers'
  p.panels[1].description = '小光和小祈'
  const plan = ilPlan(d, p)
  assert.equal(plan.frames[0].exclude, 'long hair, extra fingers')
  assert.equal(plan.frames[1].exclude, undefined)
  assert.equal(ilPlan(d, p, d.cast[1]).frames[0].exclude, 'short hair')
  assert.equal(plan.frames[1].layers.length, 3)
})
test('镜头种子独立保存，零值有效，越界种子被拒绝', () => {
  const d = fixture(),
    p = d.pages[0],
    before = stamp(d, p)
  p.panels[0].ilSeed = 0
  assert.notEqual(stamp(d, p), before)
  const plan = ilPlan(validate(JSON.parse(JSON.stringify(d))), p)
  assert.equal(plan.frames[0].seed, 0)
  assert.equal(plan.frames[1].seed, undefined)
  p.panels[0].ilSeed = -1
  assert.throws(() => validate(d), /种子/)
})
test('双人分区共享场景，角色按 ID 独立绑定，角色卡和底图不启用分区', () => {
  const d = fixture(),
    p = d.pages[0],
    s = p.panels[0]
  s.duo = { split: 0.48, sides: d.cast.map((c, i) => ({ character: c.id, prompt: 'pose' + i })) }
  const q = ilPlan(d, p).frames[0]
  assert.equal(q.split, 0.48)
  for (const [i, r] of q.regions.entries()) {
    assert.deepEqual(
      r.layers.map((v) => v.file),
      ['hxink.safetensors', 'person' + i + '.safetensors'],
    )
    assert.ok(
      r.prompt.includes('pose' + i) && r.prompt.includes('street') && !r.prompt.includes('tag' + (1 - i)),
    )
  }
  const start = stamp(d, p)
  s.duo.sides.reverse()
  assert.notEqual(stamp(d, p), start)
  assert.equal(ilPlan(d, p, d.cast[0]).frames[0].regions, undefined)
  assert.equal(ilPlan(d, p, null, s.box).frames[0].regions, undefined)
  d.il.strength = 0.2
  assert.equal(ilPlan(d, p).frames[0].regions, undefined)
  s.duo.split = 1
  assert.throws(() => validate(d))
  s.duo.split = 0.5
  s.duo.sides[0].character = 'missing'
  assert.throws(() => validate(d))
})
test('画风叠加应用于全书和角色卡，关闭的层不注入提示词', () => {
  const d = fixture(),
    p = d.pages[0],
    start = stamp(d, p)
  const styles = ['ink', 'tone', 'off'].map((trigger, i) => ({
    file: trigger + '.safetensors',
    trigger,
    weight: i === 2 ? 0 : 0.3,
  }))
  d.il.styles = styles
  assert.notEqual(stamp(d, p), start)
  for (const f of [...ilPlan(d, p).frames, ...ilPlan(d, p, d.cast[0]).frames]) {
    assert.deepEqual(f.layers.slice(1, 3), styles.slice(0, 2))
    assert.match(f.prompt, /ink, tone, tag/)
    assert.doesNotMatch(f.prompt, /off/)
  }
  p.panels[0].duo = { split: 0.5, sides: d.cast.map((c) => ({ character: c.id, prompt: '' })) }
  const f = ilPlan(d, p).frames[0]
  assert.equal(f.layers.length, 3)
  f.regions.forEach((r, i) => assert.deepEqual(r.layers, [...f.layers, d.cast[i].lora]))
  d.savedIL = d.il
  delete d.il
  assert.deepEqual(validate(JSON.parse(JSON.stringify(d))).savedIL.styles, styles)
})
test('拒绝重复启用、越界、路径穿越及损坏的画风列表', () => {
  const d = fixture()
  for (const styles of [
    null,
    {},
    [d.il.artist],
    [d.cast[0].lora],
    [{ ...d.il.artist, file: '../bad.safetensors' }],
    Array(15).fill({ ...d.il.artist, weight: 0 }),
  ]) {
    d.il.styles = styles
    assert.throws(() => validate(d), /LoRA/)
  }
  d.il.styles = [{ ...d.il.artist, weight: 0 }]
  validate(d)
  d.savedIL = { ...d.il, styles: [null] }
  assert.throws(() => validate(d), /LoRA/)
})
import { mossLayers, secondPass } from '../shared/models/illustrious.mjs'
import { renderInput } from '../shared/story/story.mjs'
test('MOSS 原生画风单独生效，关闭时不改变旧工程', () => {
  const d = fixture(),
    p = d.pages[0]
  d.savedIL = d.il
  delete d.il
  const initial = stamp(d, p)
  assert.equal(secondPass(d, p), undefined)
  d.mossLoras = [{ file: 'moss.safetensors', weight: 0, trigger: '@ink' }]
  assert.equal(stamp(d, p), initial)
  d.mossLoras[0].weight = 1
  assert.notEqual(stamp(d, p), initial)
  assert.match(renderInput(d, p).prompt, /@ink/)
  assert.equal(mossLayers(d).length, 1)
  d.mossLoras[0].file = '../model.safetensors'
  assert.throws(() => validate(d), /MOSS/)
})
test('二次重绘仅在手动开启时使用保存的 SDXL 设置', () => {
  const d = fixture(),
    p = d.pages[0]
  d.savedIL = d.il
  delete d.il
  d.mossRedraw = 0.3
  const post = secondPass(d, p)
  assert.equal(post.strength, 0.3)
  assert.equal(post.checkpoint, d.savedIL.checkpoint)
  assert.equal(d.savedIL.strength, 0)
  d.il = d.savedIL
  assert.equal(secondPass(d, p), undefined)
  delete d.il
  d.mossRedraw = 0
  assert.equal(secondPass(d, p), undefined)
  d.mossRedraw = 2
  assert.throws(() => validate(d), /二次重绘/)
})
