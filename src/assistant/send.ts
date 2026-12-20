import { get, set, toast } from '../studio/store'
import { storyRequest, outfitRequest } from '../../shared/models/bindings.mjs'
import { draw } from '../drawing/render'
import { bindOutfit } from '../entities/bindOutfit'
import { pendingSave, undo, edit, go } from '../studio/document'
import { page } from '../../shared/story/story.mjs'
import { ready } from '../models/status'
import { api } from '../studio/api'
import { docStamp } from '../studio/snapshot'
import { context } from '../../shared/assistant/agent.mjs'

export async function send(raw: string, detail = false, scope = '') {
  const q = raw.trim()
  if (!q) return false
  const { d, index, selected, box, mode } = get(),
    p = d.pages[index]
  const request = storyRequest(d, q)
  if (!detail && mode === 'mask') {
    if (box.length !== 4) throw Error('请先在画布上拖出局部选区')
    await draw(p.id, box, q)
    if (!get().dialog) {
      set({ mode: 'select', box: [] })
      return true
    }
    return false
  }
  const outfit = detail ? null : outfitRequest(d, q)
  if (outfit) {
    const target =
      p.dialogue.find((t) => t.id === selected)?.panelId ||
      p.panels.find((s) => s.id === selected)?.id ||
      ''
    bindOutfit(
      outfit.character.id,
      outfit.prop.id,
      outfit.scope || scope || (target ? '本格' : '本页'),
      target,
      q,
    )
    await pendingSave()
    return true
  }
  if (/^撤销$/.test(q)) {
    undo()
    return true
  }
  if (/^重做$/.test(q)) {
    undo(true)
    return true
  }
  if (/^新增一页$/.test(q)) {
    edit(q, (d) => d.pages.push(page()))
    go(d.pages.length)
    return true
  }
  if (!ready('llama')) return false
  const target =
    p.panels.findIndex(
      (s) => s.id === selected || p.dialogue.find((t) => t.id === selected)?.panelId === s.id,
    ) + 1
  if (
    get().jobs.some(
      (j) => j.book === d.id && j.kind === 'agent' && ['waiting', 'running'].includes(j.state),
    )
  ) {
    toast('助手正在处理上一条要求，仍可编辑画布')
    return false
  }
  edit('发送创作要求', (d) => d.messages.push({ role: 'user', text: q, pageId: p.id }))
  await pendingSave()
  await api.submit({
    kind: 'agent',
    label: detail ? '细化本页分镜' : '创作助手',
    detail,
    book: d.id,
    pid: p.id,
    snapshot: docStamp(d),
    instruction: request,
    context: context(d, index, detail ? '整页' : target || '整页', request),
  })
  return true
}
