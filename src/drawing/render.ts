import { type Character, type Page } from '../studio/types'
import { get, toast } from '../studio/store'
import { ready } from '../models/status'
import { page, renderInput } from '../../shared/story/story.mjs'
import { pendingSave } from '../studio/document'
import { api } from '../studio/api'
import { ilPlan, mossLayers, secondPass } from '../../shared/models/illustrious.mjs'
import { styleKey, styleRefs } from '../../shared/models/styles.mjs'
import { pageBindings, expand } from '../../shared/models/bindings.mjs'
import { snapshot } from '../../shared/assistant/agent.mjs'

export async function portrait(c: Character) {
  if (!get().d.il && !ready('moss')) return
  const { d } = get(),
    p = page(0, '角色设定图，纯色背景，柔和摄影棚光线')
  p.panels[0].description = c.name + '，单人全身立绘，面部清晰，自然立姿，展示服装与发型，不要画文字'
  const solo = { ...d, cast: [c], props: [] }
  const input = renderInput(solo, p)
  await pendingSave()
  await api.submit({
    kind: 'draw',
    book: d.id,
    il: ilPlan(d, p, c),
    character: c.id,
    label: c.name + ' · 角色设定图',
    snapshot: JSON.stringify([c, d.il || [styleKey(d), mossLayers(d)], d.custom]),
    mossLoras: d.il ? undefined : pageBindings(solo, p).layers,
    styleRefs: styleRefs(d.artStyle),
    input,
    steps: d.steps,
    seed: d.seed,
    quality: d.quality,
  })
}

export async function draw(
  pid: string,
  box: number[] = [],
  instruction = '',
  attempt = 0,
  checkVersion = false,
) {
  if (!get().d.il && !ready('moss')) return
  const { d } = get(),
    p = d.pages.find((p) => p.id === pid)
  if (!p) return
  if (
    get().jobs.some(
      (j) =>
        j.pid === pid &&
        j.kind === 'draw' &&
        ['waiting', 'running'].includes(j.state) &&
        j.snapshot === snapshot(d, p) &&
        j.instruction === instruction &&
        JSON.stringify(j.box) === JSON.stringify(box.length ? box : null),
    )
  ) {
    toast('该绘图任务正在队列中')
    return
  }
  if (d.il?.strength && !p.art) throw Error('请先设置底图，或将底图重绘强度设为 0')
  if (box.length && (!p.art || box.length !== 4 || box[2] - box[0] < 8 || box[3] - box[1] < 8))
    throw Error('请在已有底图上框选要修改的范围')
  if (
    p.panels.some(
      (s) =>
        s.locked &&
        (!box.length || (s.box[0] < box[2] && s.box[1] < box[3] && s.box[2] > box[0] && s.box[3] > box[1])),
    )
  )
    throw Error('绘制范围包含锁定画格')
  instruction = expand(d, instruction, true)
  const input = renderInput(d, p, true, instruction)
  if (instruction && 'illustration' in input) input.prompt += '。修正要求：' + instruction
  else if (instruction) {
    const json = JSON.parse(input.prompt)
    json.summary.caption += '。修正要求：' + instruction
    input.prompt = JSON.stringify(json)
  }
  await pendingSave()
  if (checkVersion && get().d !== d) throw Error('作品已变化，请重新提交绘制')
  return await api.submit({
    kind: 'draw',
    book: d.id,
    il: ilPlan(d, p, null, box.length ? box : null, instruction),
    pid,
    label:
      '第 ' +
      (d.pages.indexOf(p) + 1) +
      ' 页 · ' +
      (box.length ? '局部重绘' : attempt ? '自动返修' : '整页绘制'),
    snapshot: snapshot(d, p),
    source: p.art,
    post: box.length ? undefined : secondPass(d, p),
    mossLoras: d.il ? undefined : pageBindings(d, p, instruction).layers,
    styleRefs: styleRefs(d.artStyle),
    input,
    steps: d.steps,
    seed: d.seed + d.pages.indexOf(p) + attempt,
    quality: d.quality,
    box: box.length ? box : null,
    instruction,
    attempt,
  })
}

export async function review(p: Page, attempt = 0) {
  if (!p.art) throw Error('需要先绘制页面')
  if (!ready('llama')) return
  const { d } = get(),
    i = d.pages.findIndex((v) => v.id === p.id)
  await api.submit({
    kind: 'review',
    book: d.id,
    pid: p.id,
    label: '第 ' + (i + 1) + ' 页 · 视觉检查',
    snapshot: snapshot(d, p),
    context: renderInput(d, p).prompt,
    instruction: '逐格检查，给出可执行的修正建议。',
    images: [
      ...d.cast
        .map((c) => c.ref)
        .filter(Boolean)
        .slice(0, 2),
      d.pages[i - 1]?.art,
      p.art,
    ].filter(Boolean),
    attempt,
  })
}
