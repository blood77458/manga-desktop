import test from 'node:test'
import assert from 'node:assert/strict'
import { entries, expand, pageBindings, storyRequest } from '../shared/models/bindings.mjs'
import { book, uid, validate, renderInput, stamp, page } from '../shared/story/story.mjs'
import { defaults, ilPlan, secondPass } from '../shared/models/illustrious.mjs'
import { applyAgent, context } from '../shared/assistant/agent.mjs'
const layer = (trigger) => ({ file: trigger + '.safetensors', weight: 0.6, trigger })
function fixture() {
  const d = book()
  d.cast = ['明日香', '绫波丽'].map((name, i) => ({
    name,
    id: uid(),
    look: 'look' + i,
    variant: '',
    ref: '',
    lora: layer('il' + i),
    mossLora: layer('moss' + i),
  }))
  d.props = [
    {
      id: uid(),
      name: '红伞',
      alias: 'umbrella',
      look: 'wooden handle',
      lora: layer('ilprop'),
      mossLora: layer('mossprop'),
    },
  ]
  d.mossLoras = [layer('ink')]
  return validate(d)
}
test('引用在当前作品展开，兼容紧跟中文的英文名，不改变网址或聊天原文', () => {
  const d = fixture()
  assert.equal(expand(d, '/ASUKA撑着/umbrella走向/rei'), '明日香撑着红伞走向绫波丽')
  assert.equal(expand(d, 'https://host/asuka'), 'https://host/asuka')
  assert.throws(() => storyRequest(book(), '/asuka'), /本作没有/)
  assert.match(storyRequest(d, '/asuka撑着/umbrella'), /角色「明日香」look0.*物品「红伞」/)
  assert.deepEqual(
    entries(d).map((x) => x.alias),
    ['asuka', 'rei', 'umbrella'],
  )
  d.cast[0].alias = 'UMBRELLA'
  assert.throws(() => validate(d), /引用名/)
})
test('MOSS 仅加载本页使用的角色物品和全书画风，参数变更影响对应页', () => {
  const d = fixture(),
    p = d.pages[0]
  p.panels[0].description = '/asuka 拿起 /umbrella'
  const start = stamp(d, p)
  assert.deepEqual(
    pageBindings(d, p).layers.map((l) => l.trigger),
    ['ink', 'moss0', 'mossprop'],
  )
  const prompt = renderInput(d, p).prompt
  assert.match(prompt, /wooden handle/)
  assert.match(prompt, /明日香/)
  assert.doesNotMatch(prompt, /moss1|look1|\/asuka/)
  d.cast[1].mossLora.weight = 0.42
  assert.equal(start, stamp(d, p))
  d.props[0].mossLora.weight = 0
  assert.notEqual(start, stamp(d, p))
  assert.doesNotMatch(renderInput(d, p).prompt, /mossprop/)
})
test('SDXL 普通、左右分区和二次重绘按出场加载，互不混用两套模型', () => {
  const d = fixture(),
    p = page(1, '街道', [{ description: '/asuka 撑起 /umbrella' }, { description: '/rei' }])
  d.pages = [p]
  d.savedIL = structuredClone(defaults)
  d.mossRedraw = 0.25
  const post = secondPass(d, p)
  assert.deepEqual(
    post.frames.map((f) => f.layers.slice(1).map((l) => l.trigger)),
    [['ilprop', 'il0'], ['il1']],
  )
  d.il = d.savedIL
  p.panels[0].description = '同行'
  p.panels[0].duo = {
    split: 0.5,
    sides: d.cast.map((c, i) => ({ character: c.id, prompt: i ? '' : '/umbrella' })),
  }
  const [left, right] = ilPlan(d, p).frames[0].regions
  assert.match(left.prompt, /ilprop/)
  assert.doesNotMatch(right.prompt, /ilprop/)
  assert.deepEqual(
    left.layers.slice(1).map((l) => l.trigger),
    ['il0', 'ilprop'],
  )
})
test('初始角色、物品和 LoRA 在助手创建分镜与工程往返后仍保留', () => {
  const d = fixture()
  assert.equal(JSON.parse(context(d, 0, '整页')).props[0].name, '红伞')
  const next = applyAgent(d, {
    actions: [
      {
        type: 'create',
        title: '雨',
        story: '街角',
        cast: [{ name: '明日香', look: '新描述' }],
        pages: [{ scene: '雨天', shots: [{ description: '明日香撑着红伞' }] }],
      },
    ],
  }).doc
  const reopened = validate(JSON.parse(JSON.stringify(next)))
  assert.deepEqual(reopened.cast, d.cast)
  assert.deepEqual(reopened.props, d.props)
  assert.equal(pageBindings(reopened, reopened.pages[0]).layers.length, 3)
})
import { outfits, outfitRequest, removeOutfits, setOutfit } from '../shared/models/bindings.mjs'
test('换装按角色和物品 ID 保存，支持唯一简称、引用名和范围，拒绝歧义', () => {
  const d = fixture()
  d.cast[0].name = '玛丽罗斯'
  d.cast[0].alias = 'marie'
  const o = d.props[0]
  o.name = '战斗服'
  delete o.alias
  const req = outfitRequest(d, '玛丽的衣服换成 /战斗服')
  assert.equal(req.character, d.cast[0])
  assert.equal(req.prop, o)
  assert.equal(outfitRequest(d, '全书 /marie 换上 /战斗服').scope, '全书')
  assert.equal(outfitRequest(d, '/marie 换成 /rei'), null)
  assert.equal(outfitRequest(d, '不要把玛丽的衣服换成 /战斗服'), null)
  d.cast[1].name = '玛丽安'
  assert.throws(() => outfitRequest(d, '玛丽换成 /战斗服'), /明确/)
})
test('换装优先级、移除与持久化，不改写原始镜头或未出场页', () => {
  const d = fixture(),
    p = d.pages[0],
    s = p.panels[0],
    c = d.cast[0],
    o = d.props[0]
  d.pages.push(page())
  s.description = '/asuka 在雨中行走'
  p.panels[1].description = '明日香回头'
  const other = stamp(d, d.pages[1])
  const before = stamp(d, p)
  const coat = { id: uid(), name: '外套', look: 'jacket', mossLora: layer('coat') }
  d.props.push(coat)
  setOutfit(d, p, '', '全书', c.id, o.id)
  assert.equal(stamp(d, d.pages[1]), other)
  assert.notEqual(stamp(d, p), before)
  setOutfit(d, p, '', '本页', c.id, coat.id)
  setOutfit(d, p, s.id, '本格', c.id, o.id)
  const saved = validate(JSON.parse(JSON.stringify(d)))
  const prompt = JSON.parse(renderInput(saved, saved.pages[0]).prompt)
  assert.match(prompt.items[0].caption, /明日香穿着红伞/)
  assert.match(prompt.items[1].caption, /明日香穿着外套/)
  assert.doesNotMatch(prompt.items[2].caption, /穿着/)
  assert.equal(s.description, '/asuka 在雨中行走')
  setOutfit(d, p, s.id, '本格', c.id, '')
  assert.equal(outfits(d, p, s)[0].prop, coat)
  removeOutfits(d, coat.id)
  assert.equal(outfits(d, p, s)[0].prop, o)
  removeOutfits(d, c.id)
  assert.equal(stamp(d, p), before)
  assert.throws(() => setOutfit(d, p, '', '本格', c.id, o.id), /选中/)
  s.locked = true
  assert.throws(() => setOutfit(d, p, s.id, '本格', c.id, o.id), /解锁/)
})
test('SDXL 换装只传给对应画格与左右分区，二次重绘沿用相同绑定', () => {
  const d = fixture(),
    p = d.pages[0],
    s = p.panels[0]
  s.description = '明日香与绫波丽'
  s.duo = { split: 0.5, sides: d.cast.map((c) => ({ character: c.id, prompt: '' })) }
  setOutfit(d, p, '', '本页', d.cast[1].id, d.props[0].id)
  d.il = structuredClone(defaults)
  const frames = ilPlan(d, p).frames
  assert.doesNotMatch(frames[0].regions[0].prompt, /ilprop/)
  assert.match(frames[0].regions[1].prompt, /ilprop/)
  assert.doesNotMatch(frames[1].prompt, /ilprop/)
  delete d.il
  d.mossRedraw = 0.25
  assert.match(secondPass(d, p).frames[0].prompt, /ilprop/)
  assert.match(renderInput(d, p).prompt, /mossprop/)
})
import { emptyActionReply } from '../shared/assistant/agent.mjs'
test('空操作不能回复修改成功，也能保留正常问答', () => {
  assert.doesNotMatch(emptyActionReply('已应用修改'), /已应用/)
  assert.match(emptyActionReply('可以使用已有角色。'), /可以使用已有角色/)
})
