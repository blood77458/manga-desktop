import fs from 'node:fs'
import path from 'node:path'
import { createHash } from 'node:crypto'
import { Readable } from 'node:stream'
import { pipeline } from 'node:stream/promises'
import catalog from './catalog.json' with { type: 'json' }
import alternatives from './alternatives.json' with { type: 'json' }
export { catalog }
const choices = { felldude: catalog.llama, ...alternatives }
export function diskFree(dir) {
  let p = path.resolve(dir)
  try {
    while (!fs.existsSync(p)) {
      const parent = path.dirname(p)
      if (parent === p) return 0
      p = parent
    }
    const st = fs.statfsSync(p)
    return st.bavail * st.bsize
  } catch {
    return 0
  }
}
export async function verify(file, spec, signal) {
  if (!fs.existsSync(file) || fs.statSync(file).size !== spec.bytes) return false
  const git = spec.hash.length === 40
  const hash = createHash(git ? 'sha1' : 'sha256')
  if (git) hash.update('blob ' + spec.bytes + '\0')
  for await (const bytes of fs.createReadStream(file, { signal })) hash.update(bytes)
  return hash.digest('hex') === spec.hash
}
export async function transfer(file, spec, url, signal, update, fetcher = fetch) {
  fs.mkdirSync(path.dirname(file), { recursive: true })
  if (await verify(file, spec, signal)) return
  const part = file + '.part'
  let offset = fs.existsSync(part) ? fs.statSync(part).size : 0
  if (offset >= spec.bytes) offset = 0
  const res = await fetcher(url, { signal, headers: offset ? { Range: 'bytes=' + offset + '-' } : {} })
  if (res.status === 200) offset = 0
  else if (res.status !== 206 || !res.headers.get('content-range')?.startsWith('bytes ' + offset + '-'))
    throw Error('下载异常 HTTP ' + res.status)
  const input = Readable.fromWeb(res.body)
  let bytes = offset
  await pipeline(
    input,
    async function* (chunks) {
      for await (const c of chunks) {
        bytes += c.length
        if (bytes > spec.bytes) throw Error('资源大小不符')
        update(bytes)
        yield c
      }
    },
    fs.createWriteStream(part, { flags: offset ? 'a' : 'w' }),
    { signal },
  )
  if (!(await verify(part, spec, signal))) {
    if (bytes >= spec.bytes) fs.unlinkSync(part)
    throw Error('文件校验失败，请重试')
  }
  fs.renameSync(part, file)
}
export class Models {
  constructor(root, runtime, fetcher = fetch) {
    this.fetcher = fetcher
    this.root = root
    this.runtime = runtime
    this.busy = null
    this.errors = {}
    const local = choices.heretic
    const installed = local.files.every(
      (f) => fs.statSync(path.join(root, local.folder, f.name), { throwIfNoEntry: false })?.size === f.bytes,
    )
    this.selectLanguage(installed ? 'heretic' : 'felldude')
  }
  selectLanguage(id) {
    if (this.busy || this.series || !Object.hasOwn(choices, id)) throw Error('模型忙或选择无效')
    this.languageId = id
    this.catalog = { ...catalog, llama: choices[id] }
    this.errors.llama = ''
  }
  exe(key) {
    return path.join(this.runtime, key, key + '-server.exe')
  }
  status() {
    const free = diskFree(this.root)
    return {
      root: this.root,
      languageId: this.languageId,
      free,
      busy: this.busy,
      items: Object.entries(this.catalog).map(([key, c]) => {
        let total = 0,
          have = 0,
          valid = true
        for (const f of c.files) {
          const file = path.join(this.root, this.catalog[key].folder ?? key, f.name)
          total += f.bytes
          const s = fs.statSync(file, { throwIfNoEntry: false })
          if (!s || s.size !== f.bytes) valid = false
          have +=
            s?.size === f.bytes
              ? s.size
              : Math.min(f.bytes, fs.statSync(file + '.part', { throwIfNoEntry: false })?.size || 0)
        }
        const marker = path.join(this.root, this.catalog[key].folder ?? key, '.verified')
        return {
          key,
          total,
          have,
          repo: c.repo,
          error: this.errors[key],
          engine: fs.existsSync(this.exe(key)),
          ready:
            valid && fs.existsSync(marker) && fs.readFileSync(marker, 'utf8') === this.fingerprint(key),
        }
      }),
    }
  }
  fingerprint(key) {
    return (
      this.catalog[key].revision +
      this.catalog[key].files
        .map((f) => fs.statSync(path.join(this.root, this.catalog[key].folder ?? key, f.name)).mtimeMs)
        .join('/')
    )
  }
  async prepare() {
    if (this.series || this.busy) return
    const status = this.status()
    if (status.free < status.items.reduce((n, m) => n + m.total - m.have, 0) + 512 * 1024 * 1024) {
      this.errors.llama = '磁盘空间不足，请选择其他目录'
      return
    }
    this.series = true
    try {
      for (const key of ['llama', 'moss']) {
        if (!this.series) return
        if (!this.status().items.find((i) => i.key === key).ready) await this.run(key)
        if (this.errors[key]) return
      }
    } finally {
      this.series = false
    }
  }
  async run(key, check = false) {
    const c = this.catalog[key]
    if (!Object.hasOwn(this.catalog, key) || this.busy) throw Error('模型任务忙或名称无效')
    if (c.localOnly) check = true
    this.controller = new AbortController()
    const signal = this.controller.signal
    this.busy = { key, check, done: 0 }
    this.errors[key] = ''
    let done = 0
    try {
      const checkState = this.status(),
        item = checkState.items.find((m) => m.key === key)
      if (!check && checkState.free < item.total - item.have + 512 * 1024 * 1024)
        throw Error('磁盘空间不足，请选择其他目录')
      for (const f of c.files) {
        const file = path.join(this.root, this.catalog[key].folder ?? key, f.name)
        this.busy.file = f.name
        if (!check) {
          const space = this.status().free
          const existing = fs.statSync(file + '.part', { throwIfNoEntry: false })?.size || 0
          if (!fs.existsSync(file) && space > 0 && space < f.bytes - existing + 128 * 1024 * 1024)
            throw Error('剩余空间不足，已保留下载进度')
        }
        if (check) {
          if (!(await verify(file, f, signal))) throw Error('缺失或损坏：' + f.name)
        } else
          await transfer(
            file,
            f,
            'https://huggingface.co/' + c.repo + '/resolve/' + c.revision + '/' + f.name,
            signal,
            (n) => (this.busy.done = done + n),
            this.fetcher,
          )
        done += f.bytes
        this.busy.done = done
      }
      fs.writeFileSync(
        path.join(this.root, this.catalog[key].folder ?? key, '.verified'),
        this.fingerprint(key),
      )
    } catch (e) {
      try {
        fs.rmSync(path.join(this.root, this.catalog[key].folder ?? key, '.verified'), { force: true })
      } catch {}
      this.errors[key] = signal.aborted ? '已暂停，可继续' : e.message
    } finally {
      this.busy = null
    }
  }
}
