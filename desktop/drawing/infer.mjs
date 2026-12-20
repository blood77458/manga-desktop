import { mossLayers } from '../../shared/models/illustrious.mjs'
import { illustrate, loraInfo } from './illustrious.mjs'
import { facets, styleGuide, cleanTechnique } from '../../shared/models/styles.mjs'
import { spawn } from 'node:child_process'
import { createInterface } from 'node:readline'
import { createServer } from 'node:net'
import { setTimeout as wait } from 'node:timers/promises'
import fs from 'node:fs'
import path from 'node:path'
import { composite, mask } from './pixels.mjs'
import { guide, detailGuide, continuationCount } from '../../shared/assistant/agent.mjs'
import { PNG } from 'pngjs'
const children = new Set()
export function cleanup() {
  for (const c of children) c.kill()
}
function launch(exe, args, signal) {
  signal.throwIfAborted()
  const c = spawn(exe, args, { windowsHide: true, signal, cwd: path.dirname(exe) })
  children.add(c)
  c.log = ''
  c.on('error', (err) => (c.failure = err))
  c.stdin.on('error', () => {})
  c.stderr.on('data', (b) => (c.log = (c.log + b).slice(-1200)))
  c.on('close', () => children.delete(c))
  return c
}
async function close(c) {
  if (c.exitCode === null && c.signalCode === null && c.pid)
    await new Promise((resolve) => {
      c.once('close', resolve)
      c.kill()
    })
}
export async function moss(exe, load, params, signal, update) {
  const c = launch(exe, ['--parent-pid', String(process.pid)], signal)
  const send = (id, method, params) => c.stdin.write(JSON.stringify({ id, method, params }) + '\n')
  try {
    const lines = createInterface({ input: c.stdout })
    send(1, 'hello', { client: 'huaxu', protocol_version: 2 })
    for await (const line of lines) {
      const m = JSON.parse(line)
      if (m.error) throw Error(m.error.message)
      if (m.id === 1 && m.result) {
        if (m.result.protocol_version !== 2) throw Error('MOSS 协议不兼容')
        if (!params) return m.result
        send(2, 'load', load)
      } else if (m.id === 2 && m.result) send(3, 'generate', params)
      else if (m.id === 3 && m.event === 'progress') update(m.phase, m.fraction, m.eta_seconds)
      else if (m.id === 3 && m.event === 'done') {
        if (m.status !== 'ok') throw Error('绘图未完成：' + m.status)
        return m
      }
    }
    throw c.failure || Error('绘图引擎退出 ' + c.log)
  } finally {
    await close(c)
  }
}
async function freePort() {
  const srv = createServer()
  return new Promise((resolve, reject) => {
    srv.once('error', reject)
    srv.listen(0, '127.0.0.1', () => {
      const port = srv.address().port
      srv.close(() => resolve(port))
    })
  })
}
export async function language(models, job, asset, signal, update) {
  const port = await freePort(),
    key = crypto.randomUUID(),
    host = 'http://127.0.0.1:' + port
  const [model, proj] = models.catalog.llama.files.map((f) =>
    path.join(models.root, models.catalog.llama.folder ?? 'llama', f.name),
  )
  const analysis = job.kind === 'style'
  const vision = job.kind === 'review' || analysis
  const c = launch(
    models.exe('llama'),
    [
      '-m',
      model,
      ...(vision ? ['--mmproj', proj] : ['--no-mmproj']),
      '--offline',
      '--no-webui',
      '--host',
      '127.0.0.1',
      '--port',
      String(port),
      '--api-key',
      key,
      '-c',
      '24576',
      '-np',
      '1',
      '-ngl',
      'auto',
    ],
    signal,
  )
  c.stdout.resume()
  const headers = { Authorization: 'Bearer ' + key, 'Content-Type': 'application/json' }
  try {
    let ready = false
    for (let i = 0; i < 480; i++) {
      signal.throwIfAborted()
      if (c.failure || c.exitCode !== null) throw c.failure || Error('语言引擎退出 ' + c.log)
      const res = await fetch(host + '/health', { headers, signal }).catch(() => null)
      if (res?.ok) {
        ready = true
        break
      }
      await wait(500, null, { signal })
    }
    if (!ready) throw Error('加载语言模型超时')
    update(vision ? '视觉检查' : '编写分镜', null)
    const content = [{ type: 'text', text: job.context + '\n用户要求：' + job.instruction }]
    if (vision)
      for (const id of job.images)
        content.push({
          type: 'image_url',
          image_url: { url: 'data:image/png;base64,' + fs.readFileSync(asset(id)).toString('base64') },
        })
    let detailFormat, targets, currentPage
    if (job.detail && job.kind === 'agent') {
      const ctx = JSON.parse(job.context)
      // Dialogue is a separate editable layer, never part of the artwork.
      for (const page of ctx.pages) for (const shot of page.shots) delete shot.lines
      currentPage = ctx.currentPage
      const current = ctx.pages.find((p) => p.page === currentPage)
      targets = current.shots.filter((s) => !s.locked).map((s) => s.panel)
      if (!targets.length) throw Error('本页没有可细化的画格')
      const properties = Object.fromEntries(targets.map((n) => ['panel_' + n, { type: 'string' }]))
      detailFormat = {
        type: 'json_schema',
        json_schema: {
          name: 'shot_details',
          strict: true,
          schema: {
            type: 'object',
            properties,
            required: Object.keys(properties),
            additionalProperties: false,
          },
        },
      }
      content[0].text = JSON.stringify({
        style: ctx.style,
        cast: ctx.cast,
        props: ctx.props,
        story: ctx.story,
        previous: ctx.pages.find((p) => p.page === currentPage - 1),
        current,
        next: ctx.pages.find((p) => p.page === currentPage + 1),
        fields: Object.keys(properties),
      })
    }
    if (analysis) {
      const properties = Object.fromEntries(facets.map((name) => [name, { type: 'string' }]))
      detailFormat = {
        type: 'json_schema',
        json_schema: {
          name: 'style_analysis',
          strict: true,
          schema: { type: 'object', properties, required: facets, additionalProperties: false },
        },
      }
      content[0].text = '提取画风。按以下六个字段输出 JSON：' + facets.join('、')
    }
    const count = job.kind === 'agent' && !job.detail ? continuationCount(job.instruction) : null
    const ctx = job.kind === 'agent' ? JSON.parse(job.context) : null
    const single = !job.detail && !count && Number.isInteger(ctx?.selected)
    let appendFormat, fillTargets
    if (count || (ctx?.fillPage && !job.detail)) {
      const text = { type: 'string' }
      const record = (properties) => ({
        type: 'object',
        properties,
        required: Object.keys(properties),
        additionalProperties: false,
      })
      const shot = record({ description: text, text, kind: { enum: ['对白', '旁白', '音效'] } })
      const page = record({
        scene: text,
        chapter: text,
        shots: { type: 'array', items: shot, minItems: 1, maxItems: 4 },
      })
      if (!count) {
        fillTargets = ctx.pages.find((p) => p.page === ctx.currentPage).shots.filter((s) => !s.locked)
        if (!fillTargets.length) throw Error('本页没有可编辑画格')
        const fields = Object.fromEntries(fillTargets.map((s) => ['panel_' + s.panel, shot]))
        appendFormat = {
          type: 'json_schema',
          json_schema: { name: 'current_page', strict: true, schema: record({ scene: text, ...fields }) },
        }
      } else
        appendFormat = {
          type: 'json_schema',
          json_schema: {
            name: 'continuation',
            strict: true,
            schema: record({ pages: { type: 'array', items: page, minItems: count, maxItems: count } }),
          },
        }
    }
    if (single) {
      const target = ctx.pages
        .find((p) => p.page === ctx.currentPage)
        ?.shots.find((s) => s.panel === ctx.selected)
      if (!target || target.locked) throw Error('选中画格不存在或已锁定')
      content[0].text = JSON.stringify({
        style: ctx.style,
        cast: ctx.cast,
        props: ctx.props,
        scene: ctx.pages.find((p) => p.page === ctx.currentPage).scene,
        target,
        request: job.instruction,
      })
      const properties = {
        action: { enum: ['paint', 'line', 'both', 'answer'] },
        description: { type: 'string' },
        text: { type: 'string' },
        reply: { type: 'string' },
      }
      appendFormat = {
        type: 'json_schema',
        json_schema: {
          name: 'single_panel',
          strict: true,
          schema: {
            type: 'object',
            properties,
            required: Object.keys(properties),
            additionalProperties: false,
          },
        },
      }
    }
    const system = single
      ? '只处理 target 这一个镜头。根据 request 选择 action。修改画面用 paint，description 写完整中文镜头，保留未要求修改的细节；仅改对白用 line，text 写新台词；明确同时修改画面和对白用 both；提问或要求超出单格范围用 answer，reply 简短回答。无关字段填空字符串。不要添加其他格的内容。' +
        detailGuide
      : analysis
        ? styleGuide
        : detailFormat
          ? '你是漫画分镜师。仅细化 current 页，按 panel_格号 返回对应的中文画面描述。前后页仅供参考。保留原来的主体、动作、时间、地点与镜头顺序，不新增剧情。只写无字底图，禁止字幕、气泡、拟声词、引号或旁白。' +
            detailGuide
          : vision
            ? '你是漫画校对员。只检查末张图片，之前图片仅供角色参考。按每格自己的镜头描述观察，reply 用中文逐格客观描述真实所见，不复述指令。只把能明确看见的缺人、多人、衣服主色错误、错拿道具、严重肢体错误作为 issues 逐条报告。正常的正反打、特写与远景切换、道具或船只仅在指定镜头中出现、光线变化都不是错误。不确定的问题不要报。没有明确错误时 issues 为空数组且 repair 为空字符串。只输出 JSON，reply 是实际观察，issues 是错误字符串数组，repair 是给绘图引擎的简短建议。'
            : fillTargets
              ? '你是漫画分镜师。只填写当前页。按本次用户要求将新剧情分配到给出的各格，每格推进情节，禁止重复镜头。scene 只写场景、时间、光影。按 panel_格号 输出，每格 description 用中文，人物使用角色全名。text 为简短台词，无字格写空字符串，kind 为对白、旁白或音效。' +
                detailGuide
              : count
                ? '你是漫画分镜师。根据梗概、已有分镜和用户要求，在书末续写' +
                  count +
                  '页，只输出新增页的 pages 数组。每页1至4格，scene 写场景，chapter 写章节名，shots 每格 description 用简体中文，text 写简短台词或空字符串，kind 为对白、旁白或音效。保留角色名和造型。' +
                  detailGuide
                : ctx?.canCreate
                  ? guide(true)
                  : ctx.scope === 'page' || ctx.scope === 'reference'
                    ? guide(false).replaceAll('"page":1', '"page":' + ctx.currentPage) +
                      ' 只编辑第' +
                      ctx.currentPage +
                      '页，所有操作的 page 固定为 ' +
                      ctx.currentPage +
                      '。其他页仅供参考，不得重复其他页镜头。以本次要求推进情节，梗概仅作背景。保持本页版式，整页新剧情应分配到各个可编辑画格，选中单格时只改该格。不要新增页面。'
                    : guide(false) +
                      ' 本次操作针对已有作品。未要求续写时，场景与动作只用 scene 和 paint，按当前格号逐格填写。'
    const res = await fetch(host + '/v1/chat/completions', {
      method: 'POST',
      headers,
      signal,
      body: JSON.stringify({
        model: 'local',
        messages: [
          { role: 'system', content: system },
          { role: 'user', content },
        ],
        temperature: vision ? 0.15 : 0.55,
        max_tokens: 8192,
        response_format:
          appendFormat ??
          detailFormat ??
          (vision
            ? {
                type: 'json_schema',
                json_schema: {
                  name: 'comic_review',
                  strict: true,
                  schema: {
                    type: 'object',
                    properties: {
                      reply: { type: 'string' },
                      issues: { type: 'array', items: { type: 'string' } },
                      repair: { type: 'string' },
                    },
                    required: ['reply', 'issues', 'repair'],
                    additionalProperties: false,
                  },
                },
              }
            : { type: 'json_object' }),
      }),
    })
    if (!res.ok) throw Error('语言模型：' + (await res.text()).slice(0, 300))
    const data = await res.json()
    const obj = JSON.parse(data.choices[0].message.content)
    if (single) {
      const target = { page: ctx.currentPage, panel: ctx.selected }
      const actions = []
      if (['paint', 'both'].includes(obj.action))
        actions.push({ ...target, type: 'paint', description: obj.description })
      if (['line', 'both'].includes(obj.action)) actions.push({ ...target, type: 'line', text: obj.text })
      return {
        reply: actions.length ? '仅修改了第' + target.page + '页第' + target.panel + '格。' : obj.reply,
        actions,
      }
    }
    if (fillTargets) {
      const page = ctx.currentPage
      const actions = [{ type: 'scene', page, scene: obj.scene }]
      for (const { panel, lines } of fillTargets) {
        const shot = obj['panel_' + panel]
        actions.push({ type: 'paint', page, panel, description: shot.description })
        if (!lines.length && shot.text?.trim())
          actions.push({ type: 'line', page, panel, text: shot.text, kind: shot.kind })
      }
      return { reply: '已编排第' + page + '页的' + fillTargets.length + '个镜头。', actions }
    }
    if (count) {
      if (!Array.isArray(obj.pages) || obj.pages.length !== count) throw Error('续写页数不符，请重试')
      return { reply: '已在书末续写 ' + count + ' 页。', actions: [{ type: 'append', pages: obj.pages }] }
    }
    if (analysis) {
      const parts = facets.map((k) => cleanTechnique(obj[k]))
      if (!parts.some(Boolean)) throw Error('没有识别到画风，请更换参考图')
      return { parts, reply: '已提取参考画风' }
    }
    if (detailFormat) {
      return {
        reply: `已细化第${currentPage}页的${targets.length}个镜头。可在「画格属性」检查说明，再点击「绘制本页」。`,
        actions: targets.map((panel) => ({
          type: 'paint',
          page: currentPage,
          panel,
          description: obj['panel_' + panel],
        })),
      }
    }
    if (
      typeof obj.reply !== 'string' ||
      (vision
        ? !Array.isArray(obj.issues) ||
          !obj.issues.every((i) => typeof i === 'string') ||
          typeof obj.repair !== 'string'
        : !Array.isArray(obj.actions))
    )
      throw Error('模型输出结构无效，请重试')
    return obj
  } finally {
    await close(c)
  }
}
export async function execute(models, job, asset, abort, update) {
  const signal = AbortSignal.any([abort, AbortSignal.timeout(60 * 60 * 1000)])
  if (job.kind === 'draw' && job.il) return illustrate(job, asset, signal, update, launch)
  const draw = job.kind === 'draw',
    key = draw ? 'moss' : 'llama'
  job.model = models.catalog[key].files[0].name
  if (draw) job.model = models.catalog.moss.repo
  const state = models.status().items.find((s) => s.key === key)
  if (!state.engine || !state.ready) throw Error('请先在模型中心安装并校验 ' + state.repo)
  update('加载模型', 0)
  if (!draw) return language(models, job, asset, signal, update)
  const id = crypto.randomUUID(),
    output = asset(id),
    maskFile = asset(crypto.randomUUID())
  const { width, height, prompt } = job.input
  const params = { width, height, prompt, steps: job.steps, seed: job.seed, output, save_metadata: false }
  try {
    const layers = mossLayers(job)
    if (layers.length)
      params.loras = layers.map((l) => ({ path: loraInfo(l.file, 'moss').full, strength: l.weight }))
    if (job.styleRefs) {
      const adapter = path.join(models.root, 'moss-edit', 'adapter_model.safetensors')
      if (fs.statSync(adapter, { throwIfNoEntry: false })?.size !== 297382216)
        throw Error(
          '缺少 MOSS 编辑适配器，请在画风库关闭图片引导，或恢复模型目录下的 moss-edit/adapter_model.safetensors',
        )
      const { images, strength } = job.styleRefs
      if (
        !Array.isArray(images) ||
        images.length < 1 ||
        images.length > 4 ||
        !Number.isFinite(strength) ||
        strength < 0.1 ||
        strength > 1
      )
        throw Error('画风参考参数无效')
      params.loras = [...(params.loras || []), { path: adapter, strength }]
      params.references = { images: images.map((id) => asset(id)), max_edge: 512 }
    }
    if (job.box) {
      fs.writeFileSync(maskFile, mask(width, height, job.box))
      Object.assign(params, { init_image: asset(job.source), mask: maskFile, denoise_strength: 0.78 })
    }
    const result = await moss(
      models.exe('moss'),
      {
        model: path.join(models.root, 'moss'),
        tier: 'high',
        lora_strict: layers.length > 0,
        mode: job.quality,
        vram_reserve_bytes: 1536 * 1024 * 1024,
      },
      params,
      signal,
      update,
    )
    signal.throwIfAborted()
    const bytes = fs.readFileSync(output)
    const img = PNG.sync.read(bytes)
    if (img.width !== width || img.height !== height) throw Error('引擎返回了错误尺寸')
    if (job.box) fs.writeFileSync(output, composite(fs.readFileSync(asset(job.source)), bytes, job.box))
    if (job.post && !job.box && !job.character && !job.preview) {
      if (!(job.post.strength > 0)) throw Error('二次重绘强度无效')
      update('SDXL 二次重绘', 0)
      let pass
      try {
        pass = await illustrate({ ...job, il: job.post, source: id }, asset, signal, update, launch)
      } catch (error) {
        signal.throwIfAborted()
        return {
          art: id,
          warnings: [...(result.warnings || []), '二次重绘失败，已保留 MOSS 原图。' + error.message],
        }
      }
      fs.rmSync(output, { force: true })
      return { ...pass, warnings: [...(result.warnings || []), ...pass.warnings] }
    }
    return { art: id, warnings: result.warnings || [] }
  } catch (e) {
    fs.rmSync(output, { force: true })
    throw e
  } finally {
    fs.rmSync(maskFile, { force: true })
  }
}
