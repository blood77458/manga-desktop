import { type Book, type Job, type Page } from '../studio/types'
import { get, modal, toast } from '../studio/store'
import { edit, go, change, pendingSave } from '../studio/document'
import { applyAgent, scopedResult, snapshot, emptyActionReply } from '../../shared/assistant/agent.mjs'
import { api } from '../studio/api'
import { styleKey } from '../../shared/models/styles.mjs'
import { mossLayers } from '../../shared/models/illustrious.mjs'
import { docStamp } from '../studio/snapshot'
import { draw, portrait, review } from '../drawing/render'
import { stamp } from '../../shared/story/story.mjs'

function remember(d: Book, j: Job) {
  d.applied = [...(d.applied || []), j.id]
}

export function applyCandidate(j: Job) {
  if (j.preview || j.kind === 'style') throw Error('请在本作配置的画风页查看试画或分析结果')
  const { d } = get()
  if (j.book !== d.id) throw Error('请先切换到对应工程')
  if (j.character) {
    edit('采用角色图', (d) => {
      const c = d.cast.find((c) => c.id === j.character)
      if (!c) throw Error('角色不存在')
      c.ref = j.result.art
    })
    return
  }
  if (j.kind === 'draw') {
    const p = d.pages.find((p) => p.id === j.pid)
    if (!p) throw Error('页面已删除')
    if (p.panels.some((s) => s.locked)) throw Error('请先解锁画格')
    edit('采用候选图', (d) => {
      const p = d.pages.find((p) => p.id === j.pid)!
      p.art = j.result.art
      p.sample = false
      p.stamp = JSON.parse(j.snapshot)[0]
    })
    go(d.pages.indexOf(p))
  } else if (j.kind === 'agent') {
    if (!j.result.actions?.length) throw Error('没有可应用的修改')
    const result = applyAgent(d, scopedResult(d, j), j.detail ? j.pid : undefined)
    change(result.doc, '手动应用建议')
    go(
      Math.max(
        0,
        result.doc.pages.findIndex((p: Page) => p.id === result.changed[0]),
      ),
    )
  }
}

let processing = false

export async function consume() {
  if (processing) return
  processing = true
  try {
    for (;;) {
      const { d, jobs } = get()
      const j = jobs.find((j) => j.state === 'done' && j.book === d?.id)
      if (!j) break
      if (j.kind === 'style' || j.preview) {
        await api.control(j.id, 'ack')
        continue
      }
      const next = structuredClone(d),
        p = next.pages.find((p) => p.id === j.pid)
      let after = async () => {}
      if (!d.applied?.includes(j.id)) {
        const character = next.cast.find((c) => c.id === j.character)
        const current = j.character
          ? character &&
            JSON.stringify([character, next.il || [styleKey(next), mossLayers(next)], next.custom]) ===
              j.snapshot
          : j.kind === 'agent'
            ? docStamp(d) === j.snapshot
            : p && snapshot(d, p) === j.snapshot
        let label = j.label
        try {
          if (!current) {
            label = '版本已变化'
            next.messages.push({
              role: 'ai',
              text: j.label + '已完成。工程有新修改，结果保留在任务记录中。',
            })
          } else if (j.kind === 'agent') {
            const response = scopedResult(next, j)
            if (!j.detail && response.actions?.length === 1 && response.actions[0].type === 'undo') {
              const prev = get().past.at(-2)
              if (!prev) throw Error('没有可撤销的操作')
              Object.assign(next, structuredClone(prev))
            } else {
              const plan = applyAgent(next, response, j.detail ? j.pid : undefined)
              if (
                response.actions.length &&
                !plan.tools.length &&
                !plan.render.length &&
                docStamp(next) === docStamp(plan.doc)
              )
                throw Error('返回的内容与当前版本相同，未修改作品。')
              Object.assign(next, plan.doc)
              after = async () => {
                for (const id of plan.render) await draw(id, plan.regions[id]?.[0] || [])
                for (const tool of plan.tools) {
                  if (tool.type === 'export') modal('导出作品')
                  if (tool.type === 'history') modal('版本历史')
                  if (tool.type === 'portrait') await portrait(next.cast.find((c) => c.name === tool.name)!)
                  if (tool.type === 'review') await review(next.pages[tool.page - 1])
                }
              }
            }
            const created = response.actions.find(
              (a: { type: string }) => a.type === 'create' || a.type === 'append',
            )
            const summary = created
              ? '《' +
                next.title +
                '》已编排 ' +
                created.pages.length +
                ' 页，共 ' +
                created.pages.reduce((n: number, p: { shots: unknown[] }) => n + p.shots.length, 0) +
                ' 格。'
              : '已应用修改。'
            next.messages.push({
              role: 'ai',
              pageId: j.pid,
              text: !response.actions.length
                ? emptyActionReply(response.reply)
                : !response.reply.trim() ||
                    ['说明', '简短回答', '用一句话概括创作内容'].includes(response.reply)
                  ? summary
                  : response.reply,
            })
          } else if (j.character && character) {
            character.ref = j.result.art
            next.messages.push({ role: 'ai', text: character.name + '的设定图已保存到本作角色中。' })
          } else if (j.kind === 'draw' && p) {
            p.art = j.result.art
            p.notes = ''
            p.sample = false
            p.stamp = stamp(next, p)
            next.messages.push({ role: 'ai', text: j.label + '完成。' + j.result.warnings.join(' ') })
            if (d.review) after = () => review(p, j.box ? 1 : j.attempt)
          } else if (p) {
            p.notes = [j.result.reply, ...j.result.issues].join('\n')
            next.messages.push({ role: 'ai', text: p.notes })
            if (j.result.issues.length && j.result.repair && j.attempt === 0 && d.review)
              after = () => draw(p.id, [], j.result.repair, 1)
          }
        } catch (e) {
          next.messages.push({
            role: 'ai',
            text: '未应用指令。' + (e instanceof Error ? e.message : String(e)),
          })
        }
        remember(next, j)
        change(next, label)
        await pendingSave()
      }
      await api.control(j.id, 'ack')
      if (get().d.id === j.book) await after().catch(toast)
    }
  } finally {
    processing = false
  }
}
