import test from 'node:test'
import assert from 'node:assert/strict'
import { compilePage } from '../shared/story/layout.mjs'
const page = {
  width: 1024,
  height: 1536,
  scene: '夜晚的站台',
  panels: [
    { id: 'a', box: [16, 16, 1008, 960], description: '远景，黄衣女子回头' },
    { id: 'b', box: [16, 976, 1008, 1520], description: '特写，两人交接蓝色车票' },
  ],
  dialogue: [{ panelId: 'b', text: '是你的票吗？' }],
}
test('centered yxyx', () =>
  assert.deepEqual(JSON.parse(compilePage(page).prompt).items[1].bbox, [208, -496, 752, 496]))
test('dialogue is independent', () => {
  const draft = compilePage(page)
  draft.dialogue[0].text = '谢谢！'
  assert.equal(compilePage({ ...page, dialogue: draft.dialogue }).prompt, draft.prompt)
  assert.equal(page.dialogue[0].text, '是你的票吗？')
})
test('bad inputs rejected', () => {
  for (const patch of [
    { width: 1023 },
    { panels: [{ ...page.panels[0], box: [0, 0, 1025, 2] }] },
    { panels: [...page.panels, page.panels[0]] },
    { dialogue: [{ panelId: 'c', text: '啊' }] },
  ])
    assert.throws(() => compilePage({ ...page, ...patch }))
})
