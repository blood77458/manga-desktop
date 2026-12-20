import { PNG } from 'pngjs'
import { createHash } from 'node:crypto'
import { zipSync } from 'fflate'
import { validate } from '../../shared/story/story.mjs'

function decode(buf) {
  if (!buf || buf.length < 24 || buf.readUInt32BE(16) * buf.readUInt32BE(20) > 24000000)
    throw Error('原尺寸图片无效或过大')
  const im = PNG.sync.read(buf)
  for (let i = 3; i < im.data.length; i += 4) if (im.data[i] !== 255) throw Error('请使用不透明的 RGB 图片')
  return im
}
const digest = (im) => createHash('sha256').update(im.data).digest('hex')
function combine(a, b, sign) {
  if (a.width !== b.width || a.height !== b.height) throw Error('重绘与校对稿的尺寸不同，请先对齐原尺寸')
  for (let i = 0; i < a.data.length; i++) if (i % 4 !== 3) a.data[i] = (a.data[i] + sign * b.data[i]) & 255
  return a
}
export function makeProof(rendered, reference, save) {
  const base = decode(rendered),
    target = decode(reference)
  const hash = digest(target)
  const delta = combine(target, base, -1)
  return {
    base: save(rendered),
    delta: save(PNG.sync.write(delta)),
    hash,
    width: base.width,
    height: base.height,
  }
}
export function proofImage(proof, read, corrected) {
  const buf = read(proof.base),
    img = decode(buf)
  if (img.width !== proof.width || img.height !== proof.height) throw Error('原尺寸与记录不符')
  if (!corrected) return buf
  if (proof.delta) combine(img, decode(read(proof.delta)), 1)
  if (digest(img) !== proof.hash) throw Error('原稿校对失败，重绘或差分数据已变化')
  return proof.delta ? PNG.sync.write(img) : buf
}
export function proofArchive(d, read, corrected) {
  validate(d)
  const entries = {}
  let size = 0
  for (const [i, p] of d.pages.entries()) {
    if (!p.proof) throw Error('第 ' + (i + 1) + ' 页没有原尺寸记录')
    const buf = proofImage(p.proof, read, corrected)
    size += buf.length
    if (size > 768 * 1024 * 1024) throw Error('原尺寸文件过大，请分册导出')
    entries[String(i + 1).padStart(3, '0') + '-' + String(p.proof.number).padStart(5, '0') + '.png'] = buf
  }
  return zipSync(entries, { level: 0 })
}
