import fs from 'node:fs'
import path from 'node:path'
import { createInterface } from 'node:readline'
import { PNG } from 'pngjs'
import { composite, mask } from './pixels.mjs'
import { libraries, libraryPaths } from '../models/paths.mjs'
import { metadataHints } from '../models/lora-hints.mjs'
let runtime, config, roots
export function configureDrawing(paths, prefs) {
  runtime = paths.python
  config = paths.config
  roots = Object.fromEntries(libraries.map((kind) => [kind, libraryPaths(paths, prefs, kind)]))
  checks.clear()
}
const script = path
  .join(import.meta.dirname, 'illustrate.py')
  .replace('app.asar' + path.sep, 'app.asar.unpacked' + path.sep)
export function modelFile(kind, name) {
  if (!libraries.includes(kind)) throw Error('未知模型类型')
  const file = inventory(kind).get(name)
  if (!file) throw Error('未找到文件，请刷新模型列表')
  return file
}
export function loraInfo(name, kind = 'loras') {
  const full = modelFile(kind, name)
  return { full, meta: checks.get(full).meta }
}
const checks = new Map()
export function checkLora(full, moss = false) {
  const { size, mtimeMs, ctimeMs } = fs.statSync(full)
  const stamp = [size, mtimeMs, ctimeMs, moss].join('/')
  const old = checks.get(full)
  if (old?.stamp === stamp) return old.error
  let error = '',
    info
  const fd = fs.openSync(full, 'r')
  try {
    const len = Buffer.alloc(8)
    if (fs.readSync(fd, len) !== 8) throw Error()
    const n = Number(len.readBigUInt64LE())
    if (!n || n > 32 * 1024 * 1024 || n + 8 >= size) throw Error()
    const bytes = Buffer.alloc(n)
    if (fs.readSync(fd, bytes) !== n) throw Error()
    const { __metadata__: meta = {}, ...tensors } = JSON.parse(bytes.toString())
    info = metadataHints(meta)
    const keys = Object.keys(tensors)
    let end = 0
    for (const t of Object.values(tensors)) {
      const [a, b] = t.data_offsets
      if (!Array.isArray(t.shape) || !Number.isSafeInteger(a) || !Number.isSafeInteger(b) || a < 0 || a > b)
        throw Error()
      end = Math.max(b, end)
    }
    if (end !== size - 8 - n) throw Error()
    const arch = [meta.ss_base_model_version, meta['modelspec.architecture']].join(' ')
    const down = keys.filter((k) => /lora[._](down|A)\.weight$/i.test(k))
    const cross = down.filter((k) => /attn2[._]to[._][kv]/i.test(k))
    if (moss) {
      if (!keys.some((k) => /layers[._]\d+[._]proj[._](q|k|v|o|ffn)/i.test(k)) && !/moss/i.test(arch))
        error = '请选择 MOSS Image 原生 LoRA'
      else if (!down.length && !keys.some((k) => /lokr_|hada_/.test(k))) error = '未识别到 MOSS 适配器'
    } else if (!down.length || !keys.some((k) => /lora[._](up|B)\.weight$/i.test(k)))
      error = '未识别到标准 LoRA 权重'
    else if (
      /flux|wan2|qwen|sd[v_-]?[123]|stable-diffusion-v?[123]|refiner/i.test(arch) ||
      cross.some((k) => tensors[k].shape[1] !== 2048) ||
      !(
        /sdxl|stable-diffusion-xl|illustrious|pony/i.test(arch) ||
        cross.length ||
        keys.some((k) => /^(lora_te2_|text_encoder_2\.)/.test(k))
      )
    )
      error = '不兼容或无法确认架构，请选择 SDXL / Illustrious LoRA'
  } catch {
    error = '文件损坏或不是有效的 safetensors'
  } finally {
    fs.closeSync(fd)
  }
  checks.set(full, { stamp, error, meta: info })
  return error
}
export async function importModel(kind, src) {
  const name = path.basename(src)
  if (!/\.safetensors$/i.test(name)) throw Error('请选择 safetensors 文件')
  if (kind === 'loras' || kind === 'moss') {
    const error = checkLora(src, kind === 'moss')
    if (error) throw Error(error)
  } else if (kind !== 'checkpoints' || fs.statSync(src).size <= 5e9 || /refiner|inpainting/i.test(name))
    throw Error('文件与底模类型不匹配')
  const dir = roots[kind][0]
  for (const root of roots[kind]) {
    if (!fs.existsSync(root)) continue
    const match = fs.readdirSync(root).find((f) => f.toLowerCase() === name.toLowerCase())
    if (!match) continue
    if (path.resolve(root, match).toLowerCase() === path.resolve(src).toLowerCase())
      return { name: match, created: false }
    throw Error('同名模型已存在，请先更名')
  }
  await fs.promises.mkdir(dir, { recursive: true })
  await fs.promises.copyFile(src, path.join(dir, name), fs.constants.COPYFILE_EXCL)
  return { name, created: true }
}
function inventory(kind, warnings = []) {
  const found = new Map()
  for (const dir of roots[kind]) {
    if (!fs.existsSync(dir)) continue
    let entries
    try {
      entries = fs.readdirSync(dir, { withFileTypes: true })
    } catch {
      warnings.push('无法读取目录 ' + dir)
      continue
    }
    for (const file of entries) {
      if (!file.isFile() || !file.name.toLowerCase().endsWith('.safetensors') || found.has(file.name))
        continue
      const full = path.join(dir, file.name)
      try {
        const size = fs.statSync(full).size
        if (
          kind !== 'checkpoints'
            ? !checkLora(full, kind === 'moss')
            : size > 5e9 && !/refiner|inpainting/i.test(file.name)
        )
          found.set(file.name, full)
      } catch {
        warnings.push('无法读取文件 ' + full)
      }
    }
  }
  return found
}
export function ilStatus() {
  const warnings = []
  return {
    ready: [runtime, script, path.join(config, 'model_index.json')].every((f) => fs.existsSync(f)),
    checkpoints: [...inventory('checkpoints', warnings).keys()],
    loras: [...inventory('loras', warnings).keys()],
    moss: [...inventory('moss', warnings).keys()],
    home: path.dirname(config),
    config,
    runtime,
    warnings,
  }
}
export async function illustrate(job, asset, signal, update, launch) {
  const il = job.il
  if (!ilStatus().ready) throw Error('请检查 Illustrious 本地 Python 环境与 SDXL 配置')
  const checkpoint = inventory('checkpoints').get(il.checkpoint)
  if (!checkpoint) throw Error('未找到所选 Illustrious 底模')
  const allowed = inventory('loras')
  if (
    !Array.isArray(il.frames) ||
    !il.frames.length ||
    il.frames.length > 32 ||
    !Number.isFinite(il.strength) ||
    il.strength < 0 ||
    il.strength > 1
  )
    throw Error('画格或重绘强度无效')
  function resolveLayers(layers) {
    if (!Array.isArray(layers) || layers.length > 16) throw Error('LoRA 数量无效')
    if (new Set(layers.map((l) => l.file)).size !== layers.length)
      throw Error('同一画格或分区不能重复启用同一 LoRA')
    return layers.map((l) => {
      const file = allowed.get(l.file)
      if (!file || !Number.isFinite(l.weight) || l.weight < 0 || l.weight > 2)
        throw Error('请检查 LoRA 文件和权重 ' + l.file)
      return { path: file, weight: l.weight }
    })
  }
  const frames = il.frames.map(({ box, prompt, layers, exclude, seed, regions, split }) => {
    if (
      regions !== undefined &&
      (il.strength ||
        job.box ||
        !Array.isArray(regions) ||
        regions.length !== 2 ||
        !Number.isFinite(split) ||
        split < 0.25 ||
        split > 0.75 ||
        regions.some(
          (v) => typeof v?.prompt !== 'string' || typeof v.exclude !== 'string' || v.exclude.length > 2000,
        ))
    )
      throw Error('双人分区参数无效')
    if (
      box.length !== 4 ||
      !box.every(Number.isInteger) ||
      box[0] < 0 ||
      box[1] < 0 ||
      box[2] > 1024 ||
      box[3] > 1536 ||
      box[0] >= box[2] ||
      box[1] >= box[3] ||
      typeof prompt !== 'string' ||
      (seed !== undefined && (!Number.isSafeInteger(seed) || seed < 0 || seed >= 2147483648)) ||
      (exclude !== undefined && (typeof exclude !== 'string' || exclude.length > 4002)) ||
      layers.length > 16
    )
      throw Error('画格参数无效')
    return {
      box,
      prompt,
      seed,
      exclude,
      layers: resolveLayers(layers),
      ...(regions
        ? {
            split,
            regions: regions.map((v) => ({
              prompt: v.prompt,
              exclude: v.exclude,
              layers: resolveLayers(v.layers),
            })),
          }
        : {}),
    }
  })
  if (job.box) mask(1024, 1536, job.box)
  const source = il.strength || job.box ? asset(job.source) : null
  if (source && !fs.existsSync(source)) throw Error('请先导入底图，或把重绘强度设为 0')
  const id = crypto.randomUUID(),
    output = asset(id)
  job.model = il.checkpoint
  update('加载 Illustrious 与 LoRA', 0)
  const child = launch(runtime, ['-I', '-X', 'utf8', '-u', script], signal)
  const done = new Promise((resolve) => child.once('close', resolve))
  try {
    const lines = createInterface({ input: child.stdout })
    child.stdin.end(
      JSON.stringify({
        config,
        checkpoint,
        source,
        output,
        frames,
        negative: il.negative,
        strength: il.strength,
        retainInk: il.retainInk === true,
        steps: job.steps,
        seed: job.seed,
        region: !!job.box,
      }),
    )
    for await (const line of lines) {
      if (line.startsWith('["')) {
        const [name, value] = JSON.parse(line)
        update(name, value)
      }
    }
    const code = await done
    signal.throwIfAborted()
    if (code !== 0) throw child.failure || Error('Illustrious 绘制失败 ' + child.log.slice(-600))
    const buf = fs.readFileSync(output),
      pic = PNG.sync.read(buf)
    if (pic.width !== 1024 || pic.height !== 1536) throw Error('画面尺寸异常')
    if (job.box) fs.writeFileSync(output, composite(fs.readFileSync(source), buf, job.box))
    return { art: id, warnings: [] }
  } catch (e) {
    child.kill()
    await done
    fs.rmSync(output, { force: true })
    throw e
  }
}
