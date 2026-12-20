import { type Book } from '../studio/types'
import { get, toast } from '../studio/store'
import { api } from '../studio/api'
import { outfits, pageBindings, setOutfit, expand } from '../../shared/models/bindings.mjs'
import { ilPlan, secondPass } from '../../shared/models/illustrious.mjs'
import { renderInput } from '../../shared/story/story.mjs'
import { draw } from '../drawing/render'
import { applyAgent } from '../../shared/assistant/agent.mjs'
import { docStamp } from '../studio/snapshot'
import { change, pendingSave } from '../studio/document'

// Revision tokens identify live document instances, including edits that have not yet reached SQLite.
const versions = new WeakMap<Book, string>()

function versionOf(d: Book) {
  if (!versions.has(d)) versions.set(d, crypto.randomUUID())
  return versions.get(d)!
}

export async function mcpRequest(name: string, a: any) {
  const state = get()
  const active = state.d
  if (name === 'list_books')
    return { currentBookId: active.id, currentPage: state.index + 1, books: await api.list() }
  if (name === 'list_models') {
    const { checkpoints, categories } = await api.ilStatus()
    return {
      checkpoints,
      categories,
      engines: state.models.items.map(({ key, repo, ready, engine }) => ({ key, repo, ready, engine })),
    }
  }
  const d: Book = !a.bookId || a.bookId === active.id ? active : await api.open(a.bookId)
  if (!d) throw Error('作品不存在')
  if (name === 'list_jobs')
    return state.jobs
      .filter((j) => j.book === d.id && (!a.jobId || a.jobId === j.id))
      .slice(-20)
      .reverse()
      .map((j) => ({
        id: j.id,
        kind: j.kind,
        label: j.label,
        state: j.state,
        phase: j.phase,
        fraction: j.fraction,
        error: j.error,
        warnings: j.result?.warnings,
        mossLoras: j.mossLoras,
        model: j.model,
      }))
  const number = a.page ?? (d === active ? state.index + 1 : 1)
  const p = d.pages[number - 1]
  if (!p) throw Error('页码不存在')
  const meta = { bookId: d.id, page: number, revision: d === active ? versionOf(d) : null }
  if (name === 'get_page')
    return {
      ...meta,
      title: d.title,
      story: d.story,
      pageCount: d.pages.length,
      style: d.style,
      custom: d.custom,
      engine: d.il ? 'SDXL' : 'MOSS',
      cast: d.cast,
      props: d.props || [],
      outfits: d.outfits || [],
      pageOutfits: p.outfits || [],
      scene: p.scene,
      chapter: p.chapter,
      hasArt: !!p.art,
      panels: p.panels.map((s, i) => ({
        ...s,
        panel: i + 1,
        wearing: outfits(d, p, s).map((w) => ({ character: w.character.name, prop: w.prop.name })),
        dialogue: p.dialogue.filter((t) => t.panelId === s.id),
      })),
    }
  if (name === 'get_art') return { ...meta, art: p.art }
  if (name === 'preview_draw')
    return {
      ...meta,
      seed: d.seed + number - 1,
      steps: d.steps,
      quality: d.quality,
      ...(d.il
        ? { il: ilPlan(d, p) }
        : { mossLoras: pageBindings(d, p).layers, input: renderInput(d, p), post: secondPass(d, p) }),
    }
  if (d !== active || a.revision !== versionOf(d) || get().d !== d)
    throw Error('当前作品或版本已变化，请重新读取 get_page')
  if (
    state.dialog ||
    state.saved !== '已保存' ||
    document.activeElement?.matches('input,textarea,[contenteditable=true]')
  )
    throw Error('画序正在编辑或保存，请先结束编辑并关闭对话框')
  if (
    state.jobs.some(
      (j) =>
        j.book === d.id &&
        ['running', 'waiting', 'done'].includes(j.state) &&
        (j.kind === 'agent' || j.pid === p.id),
    )
  )
    throw Error('当前作品有相关任务尚未完成')
  if (name === 'draw_page') {
    if (p.art && !a.replaceArt) throw Error('本页已有底图，重画需要 replaceArt=true')
    const jobId = await draw(p.id, [], '', 0, true)
    if (!jobId) throw Error('未提交，请检查模型和任务队列')
    return { ...meta, jobId }
  }
  let next: Book
  if (name === 'bind_outfit') {
    const c = d.cast.find((c) => c.id === a.characterId)
    if (!c || (a.propId !== null && !d.props?.some((o) => o.id === a.propId)))
      throw Error('角色或物品不存在')
    next = structuredClone(d)
    setOutfit(next, next.pages[number - 1], p.panels[a.panel - 1]?.id, a.scope, c.id, a.propId)
  } else if (name === 'edit_panel' || name === 'append_pages') {
    const actions = []
    if (name === 'edit_panel') {
      if (a.description) {
        expand(d, a.description, true)
        actions.push({ type: 'paint', page: number, panel: a.panel, description: a.description })
      }
      if (a.text) actions.push({ type: 'line', page: number, panel: a.panel, text: a.text })
      if (!actions.length) throw Error('请提供镜头描述或对白')
    } else {
      for (const page of a.pages) {
        expand(d, page.scene, true)
        for (const shot of page.shots) expand(d, shot.description, true)
      }
      actions.push({ type: 'append', pages: a.pages })
    }
    next = applyAgent(d, { actions }).doc
  } else throw Error('不支持的操作')
  if (docStamp(next) === docStamp(d)) throw Error('内容未变化')
  change(next, 'MCP · ' + name)
  await pendingSave()
  toast('MCP 已更新《' + next.title + '》，可撤销')
  return { ...meta, revision: versionOf(next), pageCount: next.pages.length }
}
