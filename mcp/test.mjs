import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js'
import { _electron as electron } from 'playwright-core'
import { Store } from '../desktop/storage/store.mjs'
import { book, uid } from '../shared/story/story.mjs'
import fs from 'node:fs'
import path from 'node:path'
import assert from 'node:assert/strict'
const exe = process.argv[2],
  live = exe === '--live'
const profile = live
  ? path.join(process.env.APPDATA, 'manga-desktop')
  : fs.mkdtempSync(path.resolve('.local/mcp-'))
let app
const client = new Client({ name: 'huaxu-test', version: '1' })
async function call(name, args = {}, error = '') {
  const r = await client.callTool({ name, arguments: args })
  if (error) {
    assert.ok(r.isError)
    assert.match(r.content[0].text, new RegExp(error))
    return
  }
  if (r.isError) throw Error(r.content[0].text)
  return r.content[0].type === 'image' ? r.content[0] : JSON.parse(r.content[0].text)
}
try {
  if (!live) {
    const db = new Store(profile + '/studio.db'),
      d = book('MCP 隔离测试')
    d.cast = [{ name: '明日香', id: uid(), ref: '', look: '长发', variant: '' }]
    d.props = [
      {
        name: '战斗服',
        id: uid(),
        look: '外套',
        mossLora: { file: 'coat.safetensors', weight: 0.7, trigger: 'test-coat' },
      },
    ]
    d.pages[0].panels[1].locked = true
    d.pages[0].art = uid()
    fs.mkdirSync(profile + '/art')
    fs.copyFileSync('public/letter.png', profile + '/art/' + d.pages[0].art + '.png')
    db.save(d, 'fixture')
    db.db.close()
    fs.writeFileSync(profile + '/mcp-mode.txt', 'write')
    app = await electron.launch({
      executablePath: path.resolve(exe || 'node_modules/electron/dist/electron.exe'),
      args: exe ? [] : ['tests/driver.mjs'],
      env: { ...process.env, HUAXU_PROFILE: profile },
    })
    const w = await app.firstWindow()
    await w.locator('.paper').waitFor()
  }
  await client.connect(
    new StdioClientTransport({
      command: process.execPath,
      args: [path.resolve('mcp/server.mjs')],
      env: { ...process.env, HUAXU_PROFILE: profile },
    }),
  )
  const tools = await client.listTools()
  console.log(
    'tools',
    tools.tools.map((t) => t.name),
  )
  assert.equal(tools.tools.length, 10)
  const books = await call('list_books')
  const doc = await call('get_page')
  assert.equal(doc.bookId, books.currentBookId)
  console.log('connected', books.mode, books.books.length, doc.title, doc.page)
  await call('list_models')
  await call('preview_draw')
  await call('list_jobs')
  if (!live) {
    const { bookId, revision } = doc
    const edit = { bookId, revision, page: 1, panel: 1, description: '/asuka 看向街角' }
    assert.equal((await call('get_art')).mimeType, 'image/png')
    await call('draw_page', { bookId, revision, page: 1 }, 'replaceArt')
    await call('edit_panel', { ...edit, panel: 2 }, '锁定')
    const edited = await call('edit_panel', edit)
    await call('edit_panel', edit, '版本')
    const bound = await call('bind_outfit', {
      bookId,
      revision: edited.revision,
      page: 1,
      scope: '本页',
      characterId: doc.cast[0].id,
      propId: doc.props[0].id,
    })
    assert.equal((await call('preview_draw')).mossLoras[0].weight, 0.7)
    const appended = await call('append_pages', {
      bookId,
      revision: bound.revision,
      pages: [{ scene: '车站', shots: [{ description: '黄昏' }] }],
    })
    assert.equal(appended.pageCount, 2)
    const w = await app.firstWindow()
    if (!exe) {
      const { jobId } = await call('draw_page', { bookId, revision: appended.revision, page: 2 })
      await w.waitForTimeout(800)
      assert.equal((await call('list_jobs', { jobId }))[0].state, 'saved')
    }
    const next = await call('get_page')
    await w.evaluate(() => window.studio.mcpMode('read'))
    await w.waitForTimeout(150)
    await call('edit_panel', { ...edit, revision: next.revision }, '只读')
    assert.equal((await call('list_books')).mode, 'read')
    await w.evaluate(() => window.studio.mcpMode('off'))
    await call('list_books', {}, '启用')
    console.log('PASS isolated MCP')
  }
} finally {
  await client.close()
  await app?.close()
}
