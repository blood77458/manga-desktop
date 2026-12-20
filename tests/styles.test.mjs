import test from 'node:test'
import assert from 'node:assert/strict'
import { page, sample, validate, uid, renderInput, stamp } from '../shared/story/story.mjs'
import { styleRefs, facets, cleanTechnique } from '../shared/models/styles.mjs'
import { context, snapshot } from '../shared/assistant/agent.mjs'
const preset = () => ({
  name: '测试画风',
  id: uid(),
  images: [uid()],
  enabled: [true, false, true, true, true, true],
  parts: ['细笔墨线', '测试禁用项', '灰绿平涂', '', '', ''],
  strength: 0.55,
  visual: false,
})
test('文字画风只使用启用的技法，分镜位置与对白独立', () => {
  const d = sample(),
    p = d.pages[0],
    before = JSON.parse(renderInput(d, p).prompt)
  d.artStyle = preset()
  const after = JSON.parse(renderInput(d, p).prompt)
  assert.deepEqual(before.items, after.items)
  assert.match(after.summary.caption, /细笔墨线/)
  assert.doesNotMatch(after.summary.caption, /测试禁用项|青蓝电影感/)
  assert.equal(styleRefs(d.artStyle), undefined)
  assert.ok(!JSON.stringify(after).includes(d.artStyle.images[0]))
  assert.ok(JSON.parse(context(d, 0, '整页')).style.includes('灰绿平涂'))
  const key = stamp(d, p)
  d.artStyle.visual = true
  assert.notEqual(stamp(d, p), key)
  assert.deepEqual(styleRefs(d.artStyle), { images: d.artStyle.images, strength: 0.55 })
  const shot = snapshot(d, p)
  d.artStyle.strength = 0.8
  assert.notEqual(snapshot(d, p), shot)
  delete d.artStyle
  assert.deepEqual(JSON.parse(renderInput(d, p).prompt), before)
})
test('拒绝无效画风引用、空画法、越界强度与过多图片', () => {
  const d = sample()
  d.artStyle = preset()
  validate(d)
  for (const bad of [
    { images: ['../x'] },
    { strength: 2 },
    { images: Array.from({ length: 5 }, uid) },
    { enabled: facets.map(() => false) },
  ])
    assert.throws(() => validate({ ...d, artStyle: { ...d.artStyle, ...bad } }))
})

test('单格用独立插画提示，自动分析去除场景细节，手动内容保持原样', () => {
  const d = sample()
  const p = page(0, '厨房', [{ description: '桌上的橘猫' }])
  d.artStyle = preset()
  const input = renderInput(d, p)
  assert.ok(input.illustration)
  assert.match(input.prompt, /桌上的橘猫/)
  assert.doesNotMatch(input.prompt, /夏禾|分格|测试禁用项/)
  assert.equal(cleanTechnique('透明水彩，雨丝斜落。细线'), '透明水彩，细线')
  d.artStyle.parts[0] = '表现雨丝的斜线'
  assert.match(renderInput(d, p).prompt, /雨丝/)
})
