import { DatabaseSync } from 'node:sqlite'
import { book, validate, sample, stamp } from '../../shared/story/story.mjs'
export const artIds = (d) =>
  new Set(
    [
      ...(d.artStyle?.images || []),
      ...d.assets.map((a) => a.id),
      ...d.pages.map((p) => p.art),
      ...d.pages.flatMap((p) => (p.proof ? [p.proof.base, p.proof.delta] : [])),
      ...d.cast.map((c) => c.ref),
    ].filter(Boolean),
  )
export class Store {
  constructor(file, seed) {
    this.db = new DatabaseSync(file)
    this.db.exec(`PRAGMA journal_mode=WAL;PRAGMA synchronous=FULL;
 CREATE TABLE IF NOT EXISTS books(id TEXT PRIMARY KEY,title TEXT,doc TEXT,updated INTEGER);
 CREATE TABLE IF NOT EXISTS trash(id TEXT PRIMARY KEY,title TEXT,doc TEXT,deleted INTEGER);
 CREATE TABLE IF NOT EXISTS history(id INTEGER PRIMARY KEY AUTOINCREMENT,book TEXT,label TEXT,doc TEXT,created INTEGER);
 CREATE TABLE IF NOT EXISTS jobs(id TEXT PRIMARY KEY,body TEXT);
 CREATE TABLE IF NOT EXISTS prefs(key TEXT PRIMARY KEY,value TEXT);`)
    if (!this.list().length) {
      const d = sample()
      if (seed)
        d.pages.forEach((p, i) => {
          p.sample = true
          p.art = seed(i)
          p.stamp = stamp(d, p)
        })
      this.save(d, '初始分镜')
    }
  }
  list() {
    return this.db
      .prepare(
        "SELECT id,title,updated,json_array_length(doc,'$.pages') AS pages FROM books ORDER BY updated DESC",
      )
      .all()
  }
  trashedBooks() {
    return this.db
      .prepare(
        `SELECT id,title,deleted,json_array_length(doc,'$.pages') AS pages
      FROM trash WHERE doc IS NOT NULL ORDER BY deleted DESC`,
      )
      .all()
  }
  transaction(fn) {
    this.db.exec('BEGIN IMMEDIATE')
    try {
      const result = fn()
      this.db.exec('COMMIT')
      return result
    } catch (e) {
      this.db.exec('ROLLBACK')
      throw e
    }
  }
  trashBook(id) {
    this.transaction(() => {
      if (
        !this.db
          .prepare('INSERT INTO trash SELECT id,title,doc,? FROM books WHERE id=?')
          .run(Date.now(), id).changes
      )
        throw Error('作品不存在')
      this.db.prepare('DELETE FROM books WHERE id=?').run(id)
      if (!this.db.prepare('SELECT 1 FROM books LIMIT 1').get()) {
        const d = book()
        this.db
          .prepare('INSERT INTO books VALUES(?,?,?,?)')
          .run(d.id, d.title, JSON.stringify(d), Date.now())
      }
    })
  }
  restoreBook(id) {
    this.transaction(() => {
      if (
        !this.db
          .prepare('INSERT INTO books SELECT id,title,doc,? FROM trash WHERE id=? AND doc IS NOT NULL')
          .run(Date.now(), id).changes
      )
        throw Error('回收站中找不到该漫画')
      this.db.prepare('DELETE FROM trash WHERE id=?').run(id)
    })
  }
  purgeBook(id) {
    return this.transaction(() => {
      const row = this.db.prepare('SELECT doc FROM trash WHERE id=? AND doc IS NOT NULL').get(id)
      if (!row) throw Error('只能永久删除回收站中的漫画')
      const files = new Set()
      function collect(doc) {
        const d = JSON.parse(doc)
        for (const key of artIds(d)) files.add(key)
      }
      collect(row.doc)
      for (const h of this.db.prepare('SELECT doc FROM history WHERE book=?').iterate(id)) collect(h.doc)
      for (const j of this.db
        .prepare(
          "SELECT json_extract(body,'$.result.art') AS art FROM jobs WHERE json_extract(body,'$.book')=?",
        )
        .iterate(id))
        if (j.art) files.add(j.art)
      this.db.prepare('DELETE FROM history WHERE book=?').run(id)
      this.db.prepare("DELETE FROM jobs WHERE json_extract(body,'$.book')=?").run(id)
      // Keep only the ID so a delayed autosave cannot recreate a purged book.
      this.db.prepare('UPDATE trash SET title=NULL,doc=NULL,deleted=NULL WHERE id=?').run(id)
      // Protect references anywhere in saved documents, job snapshots and global presets.
      for (const { doc } of this.db
        .prepare(
          `SELECT doc FROM books UNION ALL SELECT doc FROM trash WHERE doc IS NOT NULL
        UNION ALL SELECT doc FROM history UNION ALL SELECT body FROM jobs UNION ALL SELECT value FROM prefs`,
        )
        .iterate()) {
        if (!files.size) break
        for (const key of doc?.match(/[a-f0-9-]{36}/g) || []) files.delete(key)
      }
      return [...files].filter((key) => typeof key === 'string' && /^[a-f0-9-]{36}$/.test(key))
    })
  }
  open(id) {
    return JSON.parse(this.db.prepare('SELECT doc FROM books WHERE id=?').get(id)?.doc || 'null')
  }
  save(d, label) {
    const json = JSON.stringify(validate(d)),
      now = Date.now()
    this.transaction(() => {
      if (this.db.prepare('SELECT 1 FROM trash WHERE id=?').get(d.id)) throw Error('该漫画已删除')
      this.db.prepare('INSERT OR REPLACE INTO books VALUES(?,?,?,?)').run(d.id, d.title, json, now)
      if (label) {
        this.db
          .prepare('INSERT INTO history(book,label,doc,created) VALUES(?,?,?,?)')
          .run(d.id, label, json, now)
        this.db
          .prepare(
            'DELETE FROM history WHERE book=? AND id NOT IN (SELECT id FROM history WHERE book=? ORDER BY id DESC LIMIT 200)',
          )
          .run(d.id, d.id)
      }
    })
  }
  history(id) {
    return this.db.prepare('SELECT id,label,created FROM history WHERE book=? ORDER BY id DESC').all(id)
  }
  version(id) {
    return JSON.parse(this.db.prepare('SELECT doc FROM history WHERE id=?').get(id).doc)
  }
  jobs() {
    return this.db
      .prepare(
        "SELECT body FROM jobs WHERE NOT EXISTS (SELECT 1 FROM trash WHERE trash.id=json_extract(jobs.body, '$.book')) ORDER BY rowid",
      )
      .all()
      .map((x) => JSON.parse(x.body))
  }
  persist(j) {
    this.db
      .prepare('INSERT INTO jobs VALUES(?,?) ON CONFLICT(id) DO UPDATE SET body=excluded.body')
      .run(j.id, JSON.stringify(j))
  }
  pref(key, value) {
    if (value !== undefined) this.db.prepare('INSERT OR REPLACE INTO prefs VALUES(?,?)').run(key, value)
    return this.db.prepare('SELECT value FROM prefs WHERE key=?').get(key)?.value
  }
}
export class Queue {
  constructor(store, run, notify) {
    this.store = store
    this.run = run
    this.notify = notify
    this.tasks = store.jobs()
    for (const j of this.tasks) if (['waiting', 'running'].includes(j.state)) this.set(j, 'paused')
  }
  set(j, state) {
    j.state = state
    this.store.persist(j)
    this.notify(j)
  }
  add(spec) {
    const j = { ...spec, id: crypto.randomUUID(), created: Date.now(), fraction: 0 }
    this.tasks.push(j)
    this.set(j, 'waiting')
    this.pump()
    return j.id
  }
  trashBook(id) {
    if (
      this.active?.book === id ||
      this.tasks.some((j) => j.book === id && ['running', 'waiting'].includes(j.state))
    )
      throw Error('该漫画还有任务进行中，请先取消任务或等待完成')
    this.store.trashBook(id)
    this.tasks = this.tasks.filter((j) => j.book !== id)
  }
  restoreBook(id) {
    this.store.restoreBook(id)
    this.tasks.push(...this.store.jobs().filter((j) => j.book === id))
    this.tasks.sort((a, b) => a.created - b.created)
  }
  control(id, op) {
    const j = this.tasks.find((t) => t.id === id)
    if (!j) throw Error('任务不存在')
    if (['pause', 'cancel'].includes(op) && ['waiting', 'running', 'paused'].includes(j.state)) {
      this.set(j, op === 'pause' ? 'paused' : 'cancelled')
      if (this.active === j) this.controller.abort()
    } else if (op === 'resume' && ['paused', 'failed', 'cancelled'].includes(j.state)) {
      j.error = ''
      j.fraction = 0
      this.set(j, 'waiting')
      this.pump()
    } else if (op === 'ack' && j.state === 'done') this.set(j, 'saved')
  }
  async pump() {
    if (this.active) return
    const j = this.tasks.find((t) => t.state === 'waiting')
    if (!j) return
    this.active = j
    this.controller = new AbortController()
    const { signal } = this.controller
    try {
      this.set(j, 'running')
      const result = await this.run(j, signal, (phase, fraction, eta) => {
        if (!signal.aborted) {
          Object.assign(j, { phase, fraction, eta })
          this.notify(j)
        }
      })
      if (!signal.aborted) {
        j.result = result
        j.fraction = 1
        this.set(j, 'done')
      }
    } catch (e) {
      if (!signal.aborted) {
        j.error = e.message
        this.set(j, 'failed')
      }
    } finally {
      this.active = null
      this.pump()
    }
  }
}
