import fs from 'node:fs'
import { createHash } from 'node:crypto'

const known = {
  '0B0BA83A3DCC116CE45C3D81E2C6AFFA22507CD70B27D408752747F99227C263': ['Asuka'],
  '01D295A687DD04E5544FE2ED87465EA6CD03DE368A5599C760BE6E8D38197142': ['Ayanami Rei'],
}
function clean(v) {
  if (typeof v === 'string' && v.trim().startsWith('[')) {
    try {
      v = JSON.parse(v)
    } catch {
      return []
    }
  }
  const words = (Array.isArray(v) ? v : [v])
    .filter((x) => typeof x === 'string' && x.length < 500)
    .flatMap((s) => s.split(/[,，\n]/))
    .map((s) => s.trim())
    .filter(Boolean)
  return [...new Set(words)].slice(0, 40)
}
export function metadataHints(m) {
  const explicit = [
    'modelspec.trigger_phrase',
    'modelspec.trigger_words',
    'trigger_words',
    'triggerWords',
    'trigger_word',
    'trainedWords',
    'ss_trigger_words',
    'ss_trigger_word',
    'activation text',
    'activation_text',
  ]
  const words = explicit.map((k) => clean(m[k])).find((v) => v.length) || []
  const counts = new Map()
  try {
    const freq =
      typeof m.ss_tag_frequency === 'string' ? JSON.parse(m.ss_tag_frequency) : m.ss_tag_frequency
    for (const group of Object.values(freq || {})) {
      if (!group || typeof group !== 'object') continue
      for (const [tag, n] of Object.entries(group)) {
        if (
          !Number.isFinite(n) ||
          n <= 0 ||
          !tag.trim() ||
          tag.length > 90 ||
          /^(solo|\d+(girls?|boys?)|looking at viewer|upper body|male focus|female focus|simple background|white background|masterpiece|best quality)$/i.test(
            tag,
          )
        )
          continue
        counts.set(tag, (counts.get(tag) || 0) + n)
      }
    }
  } catch {}
  return {
    words,
    tags: [...counts]
      .sort((a, b) => b[1] - a[1])
      .slice(0, 5)
      .map(([k]) => k),
  }
}
export function sidecar(full) {
  const stem = full.replace(/\.safetensors$/i, '')
  for (const f of [
    stem + '.civitai.info',
    full + '.civitai.info',
    stem + '.json',
    stem + '.metadata.json',
  ]) {
    try {
      const stat = fs.lstatSync(f)
      if (!stat.isFile() || stat.size > 4 * 1024 * 1024) continue
      const m = JSON.parse(fs.readFileSync(f, 'utf8').replace(/^\uFEFF/, ''))
      const words = metadataHints(m).words
      if (words.length) return words
    } catch {}
  }
  return []
}
const hashes = new Map()
export async function fingerprint(path) {
  const { size, mtimeMs, ctimeMs } = await fs.promises.stat(path)
  const stamp = [size, mtimeMs, ctimeMs].join('/')
  if (hashes.get(path)?.stamp === stamp) return hashes.get(path).value
  const value = (async () => {
    const hash = createHash('sha256')
    for await (const chunk of fs.createReadStream(path)) hash.update(chunk)
    return hash.digest('hex').toUpperCase()
  })()
  hashes.set(path, { stamp, value })
  try {
    return await value
  } catch (e) {
    hashes.delete(path)
    throw e
  }
}
export async function lookup(hash, fetcher) {
  const r = await fetcher('https://civitai.com/api/v1/model-versions/by-hash/' + hash, {
    credentials: 'omit',
    redirect: 'error',
    signal: AbortSignal.timeout(12000),
  })
  if (!r.ok) throw Error(r.status === 404 ? 'Civitai 未收录此版本' : 'Civitai 查询失败 · ' + r.status)
  const data = await r.json()
  if (!data.files?.some((f) => f.hashes?.SHA256?.toUpperCase() === hash))
    throw Error('返回的模型版本无法核对')
  const words = clean(data.trainedWords)
  if (!words.length) throw Error('该版本未公开触发词，请查看作者说明')
  return words
}
export async function hints(full, meta, store, fetcher, action = 'read', input = '') {
  const hash = await fingerprint(full)
  const key = 'loraHints:' + hash
  const saved = JSON.parse(store.pref(key) || '{}')
  if (action === 'online') saved.online = await lookup(hash, fetcher)
  if (action === 'remember') {
    if (typeof input !== 'string' || input.length >= 2000) throw Error('触发词过长')
    saved.manual = input.trim()
  }
  if (action === 'import') saved.side = sidecar(full)
  if (action !== 'read') store.pref(key, JSON.stringify(saved))
  const side = sidecar(full)
  const sources = [
    ['本机记忆', saved.manual ? [saved.manual] : []],
    ['Civitai 版本标注', saved.online || known[hash] || []],
    ['模型内标注', meta.words],
    ['同名说明文件', side.length ? side : saved.side || []],
  ].filter(([, words]) => words.length)
  return { sources, tags: meta.tags }
}
