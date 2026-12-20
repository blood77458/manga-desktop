import test from 'node:test'
import assert from 'node:assert/strict'
import { Store, Queue } from '../desktop/storage/store.mjs'
import { book, uid } from '../shared/story/story.mjs'

test('整本移入回收站，恢复版本和任务，阻止过期保存', () => {
  const s = new Store(':memory:'),
    id = s.list()[0].id,
    d = s.open(id)
  const job = { id: uid(), book: id, state: 'paused' }
  s.persist(job)
  const q = new Queue(
    s,
    () => {},
    () => {},
  )
  q.active = job
  assert.throws(() => q.trashBook(id), /任务/)
  q.active = null
  q.tasks[0].state = 'waiting'
  assert.throws(() => q.trashBook(id), /任务/)
  q.tasks[0].state = 'paused'
  q.trashBook(id)
  assert.equal(s.open(id), null)
  assert.equal(s.list()[0].title, '未命名作品')
  assert.equal(s.trashedBooks()[0].pages, d.pages.length)
  assert.throws(() => s.save(d), /已删除/)
  assert.throws(() => q.control(job.id, 'resume'), /不存在/)
  assert.deepEqual(s.jobs(), [])
  q.restoreBook(id)
  assert.deepEqual(s.open(id), d)
  assert.deepEqual(q.tasks, [job])
  assert.equal(s.history(id).length, 1)
  assert.throws(() => s.purgeBook(id), /回收站/)
  q.trashBook(id)
  s.purgeBook(id)
  assert.equal(s.history(id).length, 0)
  assert.equal(s.db.prepare('SELECT count(*) AS n FROM jobs').get().n, 0)
  assert.throws(() => s.save(d), /已删除/)
  assert.throws(() => q.restoreBook(id))
  s.db.close()
})
test('永久删除仅回收独占画稿，保护其他作品、回收站、历史、预设及任务引用', () => {
  const s = new Store(':memory:'),
    d = book(),
    live = book(),
    trash = book()
  const [a, b, c, e, f, g, h] = Array.from({ length: 7 }, () => uid())
  for (const art of [a, b, c, e, f, g]) {
    d.pages[0].art = art
    s.save(d, '修改')
  }
  live.pages[0].art = a
  s.save(live, '旧版')
  live.pages[0].art = b
  s.save(live, '新版')
  trash.pages[0].art = c
  s.save(trash, '画稿')
  s.trashBook(trash.id)
  s.pref('styleLibrary', JSON.stringify([{ images: [e] }]))
  s.persist({ id: uid(), book: live.id, result: { art: f } })
  s.persist({ id: uid(), book: d.id, result: { art: h } })
  s.trashBook(d.id)
  assert.deepEqual(new Set(s.purgeBook(d.id)), new Set([g, h]))
  assert.equal(s.jobs().length, 1)
  assert.equal(s.trashedBooks().length, 1)
  s.db.close()
})
