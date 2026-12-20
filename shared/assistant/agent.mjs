import { expand } from '../models/bindings.mjs'
import { styleText } from '../models/styles.mjs'
import { uid, page, panelCount, frameHint, reshape, bubble, validate, stamp } from '../story/story.mjs'
export const detailGuide =
  '每格描述一个可定格的瞬间，通常用80至140字。根据画幅明确景别、机位与视觉焦点，写清人物姓名、画内左右位置、朝向、表情视线、手与道具的接触关系，以及前后景、主光方向和环境色。只写看得见的细节，空镜和局部特写不补全人物。延续前后格的服饰、道具状态与运动方向。不可把连续动作、多格、对白或解说塞入同一画格。'
export const guide = (allowCreate) =>
  `你是画序漫画导演，使用简体中文。只输出一个 JSON 对象，不输出 Markdown。根据当前页面与选区决定作用范围。可回复 {"reply":"简短回答","actions":[]}。${allowCreate ? '仅当 canCreate 为 true 且明确创作新书时用 create，格式为 {"type":"create","title":"标题","story":"梗概","cast":[],"pages":[...]}。已有作品禁止 create' : '已有作品禁止新建整书'}。续写时禁止修改书名和梗概。续写新页用 {"type":"append","pages":[{"scene":"场景、时间、光影","chapter":"第一章","shots":[{"description":"景别、姓名、动作、站位","text":"","kind":"对白"}]}]}，新书也使用相同的 pages 格式。用户描述动作、场景或要求绘制时，默认编辑 currentPage 的现有分镜，用 scene 和逐格 paint，保留格数和版式；选中单格时只改该格。所有 description 遵守：${detailGuide}每页1至4格，1个主镜头，其他镜头表现动作因果和细节，连续页人物衣着、物件、空间方向保持一致，避免重复镜头。每次最多16页。必须遵守用户指定的页数、格数、字数和留白。默认每页至少一个无字镜头，所有无字格必须输出空字符串 text。用 kind 区分旁白、对白、音效。旁白不描述已看见的动作，台词短而具体。末页才揭晓结局，避免提前重复。reply 写实际创意，禁止照搬示例占位词。可用 {"type":"addCharacter","name":"名字","look":"具体外貌和服装"} 新增角色，{"type":"portrait","name":"角色名"} 绘制角色设定图，{"type":"review","page":1} 复核画面，{"type":"export"} 打开导出，{"type":"history"} 对比版本。其他合法 actions 如 {"type":"line","page":1,"panel":1,"text":"新台词"}，{"type":"paint","page":1,"panel":1,"description":"修改后的完整镜头描述"}，{"type":"layout","page":1,"template":2}（0单格1双格2主镜加双格3四格4纵向三格5错落四格），{"type":"character","name":"已有角色","look":"更新的完整外观"}，{"type":"scene","page":1,"scene":"新场景"}，{"type":"render","page":1}，{"type":"undo"}。页码格号从1起算。版式编号不是格数，四格用 template 3 或 5，template 4 只有三格。换版后所有格号必须在新版式内，保留当前分格时省略 layout。修改画面后不要声称已绘制。禁止返回文件路径或脚本。`
export function emptyActionReply(reply) {
  const text = typeof reply === 'string' ? reply.trim() : ''
  return !text ||
    /已(?:经)?(?:为你|成功|将|把|按|应用|修改|更换|完成|更新|调整|替换|绘制|换|改|添加|设置)|(?:修改|换装|替换|应用|调整|绘制)(?:完成|成功|好了)|搞定/.test(
      text,
    )
    ? '助手没有返回可执行的修改，分镜保持不变。'
    : text + '（未修改作品）'
}
function str(s, max = 600) {
  if (typeof s !== 'string' || !s.trim() || s.length > max) throw Error('助手返回的文字不符合要求')
  return s.trim()
}
export function canCreate(d) {
  return d.pages.length === 1 && !d.story && !d.assets.length && blankPage(d.pages[0])
}
function blankPage(p) {
  const blank = page()
  return (
    !p.outfits?.length &&
    !p.panels.some((s) => s.outfits?.length) &&
    !p.art &&
    !p.notes &&
    !p.dialogue.length &&
    !p.stamp &&
    p.chapter === blank.chapter &&
    p.scene === blank.scene &&
    p.panels.length === blank.panels.length &&
    p.panels.every((s, i) => {
      const initial = blank.panels[i]
      return (
        !s.locked &&
        !s.slant &&
        s.effect === initial.effect &&
        s.description === initial.description &&
        s.box.every((v, j) => v === initial.box[j])
      )
    })
  )
}

export function continuationCount(instruction) {
  const m =
    /^(?:请|帮我|请帮我)?(?:为这个故事|为本作|给这个故事|接着)?(?:续写|继续写|追加|再写|接着写|续画)\s*([0-9]+|十[一二三四五六七八九]?|[一二两三四五六七八九])\s*页/.exec(
      instruction.trim(),
    )
  if (!m) return null
  const digit = (c) => '零一二三四五六七八九'.indexOf(c)
  const n =
    Number(m[1]) ||
    (m[1] === '两' ? 2 : m[1][0] === '十' ? 10 + (m[1][1] ? digit(m[1][1]) : 0) : digit(m[1]))
  if (n < 1 || n > 16) throw Error('请分批续写，每次 1 至 16 页')
  return n
}
// Page numbers in a filtered context remain absolute, even when the current page is the only entry.
function pageScope(instruction, number) {
  const q = instruction.split('\n已指定本作设定')[0]
  if (/重写本页|重新编排本页|重写当前页|不要重复|不要参考|不沿用/.test(q)) return 'page'
  if (/续写|续画|追加|接着写|继续写|再写|新增.*页|新建.*页|全书|整本|所有页|整部|跨页/.test(q))
    return 'book'
  const digits = '零一二三四五六七八九'
  const cn =
    number < 10
      ? digits[number]
      : number < 100
        ? (number >= 20 ? digits[Math.floor(number / 10)] : '') +
          '十' +
          (digits[number % 10] || '').replace('零', '')
        : ''
  const other = [...q.matchAll(/第\s*([0-9一二三四五六七八九十百]+)\s*页/g)].some(
    (m) => Number(m[1]) !== number && m[1] !== cn,
  )
  if (other && !/参考|沿用|接续|承接|延续|照着|复制|相同|一样/.test(q)) return 'book'
  if (other || /上(一)?页|前(一)?页|下(一)?页|前文|接上文|接着上|前后页/.test(q)) return 'reference'
  return 'page'
}
function guardPage(d, job, ctx) {
  const number = ctx.currentPage
  const p = d.pages[number - 1]
  if (!p || p.id !== job.pid) throw Error('目标页已变化，请在目标页重新提交')
  const normalize = (s) => expand(d, s || '').replace(/[\s，。！？、,.!?]/g, '')
  const old = new Set(
    d.pages
      .filter((other) => other !== p)
      .flatMap((other) => other.panels.map((s) => normalize(s.description)))
      .filter((s) => s.length >= 20),
  )
  for (const a of job.result.actions) {
    if (['create', 'append'].includes(a.type) || (a.page != null && a.page !== number))
      throw Error('助手返回了其他页面的操作，已保留原分镜')
    if (
      typeof ctx.selected === 'number' &&
      (['scene', 'layout'].includes(a.type) ||
        (['paint', 'line'].includes(a.type) && a.panel !== ctx.selected))
    )
      throw Error('助手返回的修改超出了选中画格')
    if (a.type !== 'paint' || typeof a.description !== 'string') continue
    const text = normalize(a.description)
    if (
      old.has(text) &&
      text !== normalize(p.panels[a.panel - 1]?.description) &&
      !normalize(job.instruction).includes(text) &&
      !/(复制|照搬|原样|复用|重复使用|完全相同)/.test(job.instruction)
    )
      throw Error(
        '第' +
          number +
          '页第' +
          a.panel +
          '格重复了其他页的镜头，已保留原分镜。需要重复镜头时请明确写“原样复制”。',
      )
  }
}
export function scopedResult(d, job) {
  const result = job.result
  if (job.detail || !job.context || !Array.isArray(result.actions)) return result
  const ctx = JSON.parse(job.context)
  const n = continuationCount(job.instruction)
  const a = result.actions[0]
  if (n !== null) {
    if (result.actions.length !== 1 || !['create', 'append'].includes(a?.type) || a.pages?.length !== n)
      throw Error('请求续写 ' + n + ' 页，返回的分镜数量或操作不符。请重新发送续写要求。')
    return {
      reply: '已在书末续写 ' + n + ' 页。',
      actions: [{ type: 'append', pages: a.pages, cast: a.cast }],
    }
  }
  const scope = ctx.scope ?? (d.pages.length > 1 ? pageScope(job.instruction, ctx.currentPage) : 'book')
  if (Number.isInteger(ctx.selected) && result.actions.length) {
    const p = d.pages[ctx.currentPage - 1],
      s = p?.panels[ctx.selected - 1]
    const original =
      ctx.selectedId ||
      (job.snapshot
        ? JSON.parse(job.snapshot).pages?.[ctx.currentPage - 1]?.panels?.[ctx.selected - 1]?.id
        : undefined)
    if (!s || p.id !== job.pid || (original && original !== s.id)) throw Error('选中画格已变化，请重新选择')
    if (result.actions.some((a) => a.type === 'create')) throw Error('已阻止助手覆盖已有作品。')
    const actions = result.actions.filter(
      (a) => ['paint', 'line'].includes(a.type) && a.page === ctx.currentPage && a.panel === ctx.selected,
    )
    if (!actions.length) throw Error('未收到选中画格的修改，其他画格保持不变')
    guardPage(d, { ...job, result: { actions } }, ctx)
    return { actions, reply: '仅修改了第' + ctx.currentPage + '页第' + ctx.selected + '格。' }
  }
  if (scope === 'page' || scope === 'reference') guardPage(d, job, ctx)
  if (result.actions.length !== 1 || a?.type !== 'create' || canCreate(d) || a.pages?.length !== 1)
    return result
  const p = d.pages[ctx.currentPage - 1],
    v = a.pages[0]
  if (
    d.pages.length !== 1 ||
    ctx.selected !== '整页' ||
    !p ||
    p.id !== job.pid ||
    !blankPage(p) ||
    !Array.isArray(v.shots) ||
    v.shots.length !== p.panels.length ||
    /续写|追加|新建|另开|新书|重写整/.test(job.instruction)
  )
    return result
  const actions = [{ type: 'scene', page: ctx.currentPage, scene: v.scene }]
  for (const [i, shot] of v.shots.entries()) {
    const target = { page: ctx.currentPage, panel: i + 1 }
    actions.push({ ...target, type: 'paint', description: shot.description })
    if (shot.text) actions.push({ ...target, type: 'line', text: shot.text, kind: shot.kind })
  }
  return { reply: '已填写第' + ctx.currentPage + '页的空白分镜。', actions }
}
export function applyAgent(input, result, detailPageId = '') {
  const d = structuredClone(input),
    changed = new Set(),
    render = new Set(),
    tools = []
  /** @type {Record<string,number[][]>} */
  const regions = {}
  if (!Array.isArray(result.actions) || result.actions.length > 64) throw Error('无法解析创作指令')
  if (detailPageId) {
    const i = d.pages.findIndex((p) => p.id === detailPageId)
    const expected = new Set(d.pages[i]?.panels.flatMap((s, k) => (s.locked ? [] : [k + 1])))
    if (
      !expected.size ||
      result.actions.some((a) => a.type !== 'paint' || a.page !== i + 1 || !expected.delete(a.panel)) ||
      expected.size
    )
      throw Error('细化结果与当前画格不匹配，已保留原分镜')
  }
  for (const [index, a] of result.actions.entries()) {
    if (a.type === 'create' && (index !== 0 || !canCreate(input)))
      throw Error('已阻止助手覆盖已有作品。请指定修改第几页，或使用「新建漫画」另开作品。')
    if (a.type === 'create' || a.type === 'append') {
      if (!Array.isArray(a.pages) || !a.pages.length || a.pages.length > 16)
        throw Error('请分批创作，每次 1 至 16 页')
      const pages = a.pages.map((v) => {
        if (!Array.isArray(v.shots) || !v.shots.length || v.shots.length > 4)
          throw Error('每页需 1 至 4 个镜头')
        const p = page(
          v.shots.length - 1,
          str(v.scene),
          v.shots.map((s) => ({ description: str(s.description), text: s.text ? str(s.text, 100) : '' })),
          str(v.chapter || '第一章', 80),
        )
        for (const t of p.dialogue) {
          const shot = v.shots[p.panels.findIndex((item) => item.id === t.panelId)]
          if (['旁白', '音效'].includes(shot.kind)) t.kind = shot.kind
        }
        changed.add(p.id)
        return p
      })
      if (a.type === 'create') {
        if (d.pages.some((p) => [...p.panels, ...p.dialogue].some((s) => s.locked)))
          throw Error('作品存在锁定对象')
        d.title = str(a.title, 80)
        d.story = str(a.story, 5000)
        d.pages = pages
        // Keep character cards configured before writing the first page.
      } else d.pages.push(...pages)
      for (const c of a.cast || [])
        if (!d.cast.some((x) => x.name === c.name) && !d.props?.some((o) => o.name === c.name))
          d.cast.push({ id: uid(), name: str(c.name, 50), look: str(c.look), variant: '', ref: '' })
      continue
    }
    if (a.type === 'addCharacter') {
      if (d.cast.some((c) => c.name === a.name)) throw Error('角色名重复')
      d.cast.push({ id: uid(), name: str(a.name, 50), look: str(a.look), variant: '', ref: '' })
      continue
    }
    if (['portrait', 'review', 'export', 'history'].includes(a.type)) {
      if (a.type === 'portrait' && !d.cast.some((c) => c.name === a.name)) throw Error('角色不存在')
      if (a.type === 'review' && !d.pages[a.page - 1]) throw Error('页面不存在')
      tools.push(a)
      continue
    }
    if (a.type === 'character') {
      const c = d.cast.find((c) => c.name === a.name)
      if (!c) throw Error('没有找到指定角色')
      c.look = str(a.look)
      d.pages.forEach((p) => changed.add(p.id))
      continue
    }
    const p = d.pages[a.page - 1]
    if (!p) throw Error('页码不存在')
    const s = p.panels[a.panel - 1]
    if (a.type === 'render') {
      render.add(p.id)
      continue
    }
    if (a.type === 'line' || a.type === 'paint') {
      if (!s) throw Error(`第${a.page}页第${a.panel}格不存在，该页只有${p.panels.length}格`)
      if (s.locked) throw Error(`第${a.page}页第${a.panel}格已锁定`)
      if (a.type === 'line') {
        const t = p.dialogue.find((t) => t.panelId === s.id)
        if (t?.locked) throw Error('对白已锁定')
        if (t) t.text = str(a.text, 160)
        else
          p.dialogue.push(bubble(s, str(a.text, 160), ['旁白', '音效'].includes(a.kind) ? a.kind : '对白'))
        continue
      }
      s.description = str(a.description)
      ;(regions[p.id] ??= []).push(s.box)
    } else if (a.type === 'layout' && Number.isInteger(a.template) && a.template >= 0 && a.template <= 5) {
      // A conflicting layout must not remove a panel needed by a later edit.
      let required = 0
      for (const edit of result.actions.slice(index + 1)) {
        if (edit.type === 'create') break
        if (Number(edit.page) !== Number(a.page)) continue
        if (edit.type === 'layout') break
        if (edit.type === 'paint' || edit.type === 'line') required = Math.max(required, Number(edit.panel))
      }
      if (required > panelCount(a.template) && required <= p.panels.length) continue
      reshape(p, a.template)
    } else if (a.type === 'scene') p.scene = str(a.scene)
    else throw Error('不支持的指令：' + a.type)
    changed.add(p.id)
  }
  if (d.auto && !detailPageId) changed.forEach((id) => render.add(id))
  for (const id of render) {
    const original = input.pages.find((o) => o.id === id),
      target = d.pages.find((o) => o.id === id)
    if (
      !original?.art ||
      !target ||
      regions[id]?.length !== 1 ||
      target.scene !== original.scene ||
      JSON.stringify(d.cast) !== JSON.stringify(input.cast) ||
      JSON.stringify(target.panels.map((s) => s.box)) !== JSON.stringify(original.panels.map((s) => s.box))
    )
      delete regions[id]
  }
  return { doc: validate(d), render: [...render], changed: [...changed], tools, regions }
}
export function snapshot(d, p) {
  return JSON.stringify([stamp(d, p), d.cast.map((c) => c.ref), p.art, p.panels.map((s) => s.locked)])
}
const pageDefaults = page(3).panels.map((s) => s.description)
export function context(d, index, selected, instruction = '') {
  const single = Number.isInteger(selected) && !continuationCount(instruction)
  const scope = single ? 'page' : d.pages.length === 1 ? 'book' : pageScope(instruction, index + 1)
  const rewrite =
    scope === 'page' && selected === '整页' && /重写本页|重新编排本页|重写当前页/.test(instruction)
  const current = d.pages[index]
  const fresh =
    !current.art &&
    !current.dialogue.length &&
    current.panels.every((s, i) => s.description === pageDefaults[i])
  const fillPage =
    scope === 'page' &&
    selected === '整页' &&
    (rewrite || fresh) &&
    !!instruction &&
    !/第\s*[一二三四五六七八九十0-9]+\s*格|单格|最后一格|版式|布局|分成|改为.*格|导出|撤销|历史|复核|设定图|添加角色|新增角色|设计.*角色|怎么|什么|如何|建议|能否|是否|吗[？?]?$|[？?]$/.test(
      instruction,
    )
  const history = scope === 'book' ? d.messages : d.messages.filter((m) => m.pageId === d.pages[index].id)
  const pages = d.pages.map((p, i) => ({ p, i })).filter(({ i }) => scope !== 'page' || i === index)

  return JSON.stringify({
    title: d.title,
    story: expand(d, d.story),
    props: (d.props || []).map(({ name, look }) => ({ name, look })),
    style: d.artStyle ? styleText(d.artStyle) : d.style,
    cast: d.cast.map(({ name, look, variant }) => ({ name, look, variant })),
    canCreate: canCreate(d),
    currentPage: index + 1,
    selected,
    selectedId: single ? current.panels[selected - 1]?.id : undefined,
    scope,
    fillPage,
    pageCount: d.pages.length,
    pages: pages.map(({ p, i }) => ({
      page: i + 1,
      scene: rewrite ? '' : expand(d, p.scene),
      shots: p.panels
        .map((s, j) => ({
          panel: j + 1,
          frame: frameHint(s.box, p.width, p.height),
          description: rewrite && !s.locked ? '' : expand(d, s.description),
          locked: s.locked,
          lines: p.dialogue.filter((t) => t.panelId === s.id).map((t) => t.text),
        }))
        .filter((shot) => !single || shot.panel === selected),
    })),
    history: (rewrite || single ? [] : history).slice(-6).map((m) => expand(d, m.text.slice(0, 500))),
  })
}
