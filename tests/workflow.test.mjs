import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import os from 'node:os'
import { createHash } from 'node:crypto'
import { PNG } from 'pngjs'
import { Store, Queue } from '../desktop/storage/store.mjs'
import { transfer, verify, catalog } from '../desktop/models/models.mjs'
import { moss } from '../desktop/drawing/infer.mjs'
import { mask, composite } from '../desktop/drawing/pixels.mjs'
import { book, renderInput, sample, validate, stamp, reshape, checkPage } from '../shared/story/story.mjs'
import { applyAgent, snapshot } from '../shared/assistant/agent.mjs'
const temp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'huaxu-'))
test('编辑对白不使绘图过期，角色、构图或底图变化使结果转为候选', () => {
  const d = sample(),
    p = d.pages[0],
    s = snapshot(d, p)
  p.dialogue[0].text = '新的旁白'
  assert.equal(snapshot(d, p), s)
  for (const mutate of [
    (d, p) => (p.scene = '晴天'),
    (d, p) => (p.art = 'b'),
    (d, p) => (d.cast[0].look = '长发'),
    (d, p) => p.panels[0].box[1]++,
  ]) {
    const x = structuredClone(d)
    mutate(x, x.pages[0])
    assert.notEqual(snapshot(x, x.pages[0]), s)
  }
})
test('工具指令无效时整批回滚，锁定对象不会被修改', () => {
  const d = sample(),
    before = structuredClone(d)
  const paint = { type: 'paint', page: 1, panel: 1, description: '晴天' }
  assert.throws(() => applyAgent(d, { actions: [paint, { type: 'bad' }] }))
  assert.deepEqual(before, d)
  d.pages[0].panels[0].locked = true
  assert.throws(() => applyAgent(d, { actions: [paint] }))
  assert.throws(() => reshape(d.pages[0], 1))
})
test('创建整书、续写、编辑台词、自动排队以及版式切换', () => {
  const d = book()
  d.auto = true
  const data = {
    title: '小岛',
    story: '一封信',
    cast: [{ name: '陈', look: '白衣' }],
    pages: [{ scene: '海边', shots: [{ description: '陈在海边', text: '来了' }] }],
  }
  const a = applyAgent(d, {
    actions: [
      { ...data, type: 'create' },
      { ...data, type: 'append' },
      { type: 'line', page: 1, panel: 1, text: '再见' },
    ],
  })
  assert.equal(a.render.length, 2)
  assert.equal(a.doc.cast.length, 1)
  assert.equal(a.doc.pages[0].dialogue[0].text, '再见')
  for (let i = 0; i < 6; i++) {
    reshape(a.doc.pages[0], i)
    validate(a.doc)
  }
  assert.ok(checkPage(a.doc, a.doc.pages[0]).length)
})
test('蒙版边缘羽化，选区外所有通道逐字节不变', () => {
  const img = (n) => {
    const png = new PNG({ width: 40, height: 40 })
    png.data.fill(n)
    return PNG.sync.write(png)
  }
  const box = [8, 8, 32, 32],
    m = PNG.sync.read(mask(40, 40, box))
  const result = PNG.sync.read(composite(img(255), img(0), box))
  for (let i = 0; i < 1600; i++) {
    const inBox = i % 40 >= 8 && i % 40 < 32 && Math.floor(i / 40) >= 8 && Math.floor(i / 40) < 32
    assert.equal(m.data[i * 4], inBox ? 255 : 0)
    if (!inBox) assert.deepEqual([...result.data.subarray(i * 4, i * 4 + 4)], [255, 255, 255, 255])
  }
  assert.equal(result.data[4 * 820], 0)
  assert.throws(() => mask(5, 5, [0, 0, 7, 4]))
})
test('SQLite 历史隔离，重启后未完成任务需显式恢复', () => {
  const file = path.join(temp(), '画序.db'),
    s = new Store(file),
    id = s.list()[0].id,
    d = s.open(id)
  d.title = '新名字'
  s.save(d, '重命名')
  assert.equal(s.version(s.history(id)[1].id).title, '末班车之后')
  s.persist({ id: 'a', state: 'running' })
  s.db.close()
  const s2 = new Store(file),
    q = new Queue(
      s2,
      () => {},
      () => {},
    )
  assert.equal(s2.open(id).title, '新名字')
  assert.equal(q.tasks[0].state, 'paused')
  s2.db.close()
})
test('队列串行、暂停马上继续、取消、失败后重试', async () => {
  const db = new Store(':memory:')
  let count = 0,
    peak = 0,
    fail = true
  const q = new Queue(
    db,
    async (j, sig) => {
      peak = Math.max(peak, ++count)
      await new Promise((r) => setTimeout(r, 20))
      count--
      if (j.label === 'bad' && fail) throw Error('test')
      return 'ok'
    },
    () => {},
  )
  const id = q.add({ label: 'first' }),
    bad = q.add({ label: 'bad' }),
    cancel = q.add({ label: 'cancel' })
  q.control(id, 'pause')
  q.control(id, 'resume')
  q.control(cancel, 'cancel')
  while (q.active) await new Promise((r) => setTimeout(r, 10))
  assert.deepEqual(
    q.tasks.map((t) => t.state),
    ['done', 'failed', 'cancelled'],
  )
  fail = false
  q.control(bad, 'resume')
  while (q.active) await new Promise((r) => setTimeout(r, 10))
  assert.equal(q.tasks[1].state, 'done')
  assert.equal(peak, 1)
  db.db.close()
})
test('仅用内存测试数据验证断点续传、哈希及原子替换', async () => {
  const name = path.join(temp(), '测试', 'test.bin'),
    data = Buffer.from('abcdef'),
    spec = { bytes: data.length, hash: createHash('sha256').update(data).digest('hex') }
  fs.mkdirSync(path.dirname(name))
  fs.writeFileSync(name + '.part', 'abc')
  const signal = new AbortController().signal
  await transfer(
    name,
    spec,
    'local',
    signal,
    () => {},
    (_, o) => {
      assert.equal(o.headers.Range, 'bytes=3-')
      return new Response('def', { status: 206, headers: { 'content-range': 'bytes 3-5/6' } })
    },
  )
  assert.ok(await verify(name, spec))
  const git = { bytes: 6, hash: createHash('sha1').update('blob 6\0abcdef').digest('hex') }
  assert.ok(await verify(name, git))
  await assert.rejects(
    transfer(
      name,
      { ...spec, hash: '0'.repeat(64) },
      'local',
      signal,
      () => {},
      () => new Response('xxxxxx'),
    ),
  )
  assert.equal(fs.readFileSync(name, 'utf8'), 'abcdef')
  assert.equal(catalog.moss.files.length, 19)
  assert.equal(catalog.llama.files.length, 2)
})
test('原生 MOSS 引擎握手和缺失模型错误返回', async () => {
  const exe = path.resolve('runtime/moss/moss-server.exe')
  const hello = await moss(exe, null, null, AbortSignal.timeout(10000))
  assert.equal(hello.protocol_version, 2)
  await assert.rejects(
    moss(exe, { model: temp(), tier: 'high' }, { prompt: 'test' }, AbortSignal.timeout(10000)),
    /model|config|directory|file|tokenizer|bundle|encoder/i,
  )
})
test('三格版式与后续四格编辑冲突时保留原四格，仍严格检查锁定和越界', () => {
  const d = sample()
  const p = d.pages[1]
  reshape(p, 5)
  const layout = { type: 'layout', page: 2, template: 4 }
  const edits = [1, 2, 3, 4].map((panel) => ({
    type: 'paint',
    page: 2,
    panel,
    description: '镜头' + panel,
  }))
  const actions = [{ type: 'scene', page: 2, scene: '雨天' }, layout, ...edits]
  const next = applyAgent(d, { actions }).doc.pages[1]
  assert.deepEqual(
    next.panels.map((s) => s.box),
    p.panels.map((s) => s.box),
  )
  assert.deepEqual(
    next.panels.map((s) => s.description),
    edits.map((e) => e.description),
  )
  assert.equal(next.scene, '雨天')
  assert.equal(applyAgent(d, { actions: [layout, ...edits.slice(0, 3)] }).doc.pages[1].panels.length, 3)
  assert.equal(
    applyAgent(d, { actions: [layout, { type: 'line', page: 2, panel: 4, text: '你好' }] }).doc.pages[1]
      .panels.length,
    4,
  )
  assert.throws(() => applyAgent(d, { actions: [{ ...edits[0], panel: 5 }] }), /第2页第5格不存在/)
  p.panels[3].locked = true
  assert.throws(() => applyAgent(d, { actions }), /第2页第4格已锁定/)
})
test('非空工程拒绝整书替换，包含手动重放和批量指令', () => {
  const create = {
    type: 'create',
    title: '替换',
    story: '测试',
    pages: [{ scene: '室内', shots: [{ description: '窗台' }] }],
  }
  const single = book()
  single.pages[0].panels[1].description = '自定义镜头'
  const art = book()
  art.pages[0].art = crypto.randomUUID()
  for (const d of [sample(), single, art]) {
    const before = structuredClone(d)
    assert.throws(() => applyAgent(d, { actions: [create] }), /阻止/)
    assert.deepEqual(d, before)
  }
  assert.throws(() => applyAgent(book(), { actions: [create, create] }), /阻止/)
})
test('细化只写本页未锁定镜头，禁止改版、越页和自动绘制', () => {
  const d = sample()
  d.auto = true
  const p = d.pages[1]
  p.panels[0].locked = true
  const action = { type: 'paint', page: 2, panel: 2, description: '窗边的手部特写，侧光照亮信纸' }
  const run = (actions) => applyAgent(d, { actions }, p.id)
  const plan = run([action])
  assert.deepEqual(plan.render, [])
  assert.deepEqual(plan.doc.pages[0], d.pages[0])
  assert.deepEqual(plan.doc.pages[1].dialogue, p.dialogue)
  assert.deepEqual(plan.doc.pages[1].panels[0], p.panels[0])
  for (const bad of [
    [],
    [action, action],
    [{ ...action, page: 1 }],
    [{ ...action, panel: 1 }],
    [{ type: 'layout', page: 2, template: 2 }],
  ])
    assert.throws(() => run(bad))
  const out = JSON.parse(renderInput(plan.doc, plan.doc.pages[1]).prompt)
  assert.equal(out.items.length, 2)
  assert.ok(out.items[1].caption.includes(action.description))
  assert.match(out.summary.caption, /本页共2格/)
  p.art = crypto.randomUUID()
  p.stamp = renderInput(d, p, false).prompt
  assert.ok(!checkPage(d, p).some((s) => s.includes('待重绘')))
})
import { scopedResult, context, continuationCount } from '../shared/assistant/agent.mjs'
test('预填梗概后允许补齐默认空白页，保留原卡、书名、梗概与画格编号', () => {
  const d = book('测试')
  d.story = '已有梗概'
  const p = d.pages[0]
  const a = {
    type: 'create',
    title: '新标题',
    story: '新梗概',
    pages: [
      {
        scene: '训练馆',
        shots: p.panels.map((_, i) => ({ description: '练习' + i, text: '练习', kind: '旁白' })),
      },
    ],
  }
  const job = {
    pid: p.id,
    context: context(d, 0, '整页'),
    instruction: '练习拳法',
    result: { actions: [a] },
  }
  const next = applyAgent(d, scopedResult(d, job)).doc
  assert.equal(next.title, d.title)
  assert.equal(next.story, d.story)
  assert.deepEqual(next.cast, d.cast)
  assert.equal(next.pages[0].id, p.id)
  assert.deepEqual(
    next.pages[0].panels.map((s) => s.id),
    p.panels.map((s) => s.id),
  )
  assert.equal(next.pages[0].dialogue[0].kind, '旁白')
  assert.equal(next.pages[0].panels[1].description, '练习1')
  for (const j of [
    { ...job, pid: 'other' },
    { ...job, context: context(d, 0, 1) },
    { ...job, instruction: '新建整本漫画' },
  ])
    assert.throws(() => applyAgent(d, scopedResult(d, j)), /阻止/)
  assert.throws(() => applyAgent(next, scopedResult(next, job)), /阻止/)
  p.panels[0].locked = true
  assert.throws(() => applyAgent(d, scopedResult(d, job)), /阻止/)
})
test('明确续写只向书末新增指定页数，旧任务不足页时拒绝采用', () => {
  const d = sample()
  const v = { scene: '训练馆', shots: [{ description: '练习' }] }
  const job = {
    instruction: '为这个故事续写两页',
    context: context(d, 0, '整页'),
    result: { actions: [{ type: 'create', title: '新标题', pages: [v, v] }] },
  }
  const next = applyAgent(d, scopedResult(d, job)).doc
  assert.deepEqual(next.pages.slice(0, -2), d.pages)
  assert.equal(next.title, d.title)
  assert.equal(next.story, d.story)
  job.result.actions[0].pages.pop()
  assert.throws(() => scopedResult(d, job), /页/)
  assert.equal(continuationCount('续写十六页'), 16)
  assert.equal(continuationCount('不要续写两页'), null)
  assert.equal(continuationCount('请帮我再写 2 页'), 2)
  assert.throws(() => continuationCount('续写17页'), /16/)
})
import { page as newPage } from '../shared/story/story.mjs'
test('第二页四格只接收本页分镜和对话，跨页复制与越页指令整批拒绝', () => {
  const d = book()
  d.pages.push(newPage(3))
  const [first, second] = d.pages
  first.panels[0].description = '小林在雨夜车站的长椅上等待末班车，手中拿着一张车票。'
  d.messages = [
    { role: 'user', text: '旧记录' },
    { role: 'user', text: '车站', pageId: first.id },
    { role: 'user', text: '面包店', pageId: second.id },
  ]
  const instruction = '第二页，小林到面包店买早餐'
  const job = {
    pid: second.id,
    instruction,
    context: context(d, 1, '整页', instruction),
    result: { actions: [] },
  }
  const ctx = JSON.parse(job.context)
  assert.equal(ctx.fillPage, true)
  assert.equal(JSON.parse(context(d, 1, '整页', '给我一些建议')).fillPage, false)
  assert.equal(JSON.parse(context(d, 1, 1, instruction)).fillPage, false)
  assert.deepEqual(ctx.history, ['面包店'])
  assert.equal(ctx.pages.length, 1)
  assert.equal(ctx.pages[0].page, 2)
  assert.equal(ctx.pages[0].shots.length, 4)
  assert.doesNotMatch(job.context, /车站|车票|旧记录/)
  const a = { type: 'paint', page: 2, panel: 1, description: '小林挑选面包' }
  job.result.actions = [a]
  assert.deepEqual(applyAgent(d, scopedResult(d, job)).doc.pages[0], first)
  job.result.actions = [a, { ...a, panel: 2, description: first.panels[0].description }]
  assert.throws(() => scopedResult(d, job), /重复/)
  job.result.actions = [{ ...a, page: 1 }]
  assert.throws(() => scopedResult(d, job), /其他页面/)
  job.context = context(d, 1, 2, instruction)
  job.result.actions = [a]
  assert.throws(() => scopedResult(d, job), /选中画格/)
})
test('参考前页与续写保留上下文，重写本页排除旧镜头并保留锁定格', () => {
  const d = sample()
  const p = d.pages[1]
  p.panels[0].locked = true
  const parse = (q) => JSON.parse(context(d, 1, '整页', q))
  assert.equal(parse('参考上一页的光线').scope, 'reference')
  assert.equal(parse('续写两页').pages.length, d.pages.length)
  const ctx = parse('重写本页，不要重复第一页')
  assert.equal(ctx.pages.length, 1)
  assert.equal(ctx.pages[0].shots[0].description, p.panels[0].description)
  assert.equal(ctx.pages[0].shots[1].description, '')
  assert.deepEqual(ctx.history, [])
})
test('单格编辑只给模型目标格，旧任务多返回三格时只采用目标画格', () => {
  const d = book()
  d.pages.push(newPage(3))
  const p = d.pages[1]
  const job = {
    pid: p.id,
    instruction: '修改镜头',
    context: context(d, 1, 3, '修改镜头'),
    result: {
      actions: p.panels.map((s, i) => ({
        type: 'paint',
        page: 2,
        panel: i + 1,
        description: '新镜头' + i,
      })),
    },
  }
  const ctx = JSON.parse(job.context)
  assert.deepEqual(
    ctx.pages[0].shots.map((s) => s.panel),
    [3],
  )
  assert.equal(ctx.selectedId, p.panels[2].id)
  const fresh = scopedResult(d, job)
  assert.equal(fresh.actions.length, 1)
  assert.equal(fresh.actions[0].panel, 3)
  delete ctx.selectedId
  job.context = JSON.stringify(ctx)
  job.snapshot = JSON.stringify(d)
  job.result.actions.push(
    { type: 'scene', page: 2, scene: '改整页' },
    { type: 'line', page: 2, panel: 3, text: '你好' },
  )
  const next = applyAgent(d, scopedResult(d, job)).doc
  assert.equal(next.pages[1].scene, p.scene)
  assert.equal(next.pages[1].dialogue[0].panelId, p.panels[2].id)
  for (const i of [0, 1, 3]) assert.deepEqual(next.pages[1].panels[i], p.panels[i])
  assert.equal(next.pages[1].panels[2].description, '新镜头2')
  assert.deepEqual(next.pages[0], d.pages[0])
  p.panels[2].locked = true
  assert.throws(() => applyAgent(d, scopedResult(d, job)), /锁定/)
  p.panels.reverse()
  assert.throws(() => scopedResult(d, job), /已变化/)
})
