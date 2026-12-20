import test from 'node:test'
import assert from 'node:assert/strict'
import { PNG } from 'pngjs'
import { uid, book, validate } from '../shared/story/story.mjs'
import { makeProof, proofImage, proofArchive } from '../desktop/storage/proof.mjs'
import { unzipSync } from 'fflate'
function png(colors) {
  const pic = new PNG({ width: colors.length, height: 1 })
  colors.forEach((v, i) => pic.data.set([v, 255 - v, 123, 255], i * 4))
  return PNG.sync.write(pic)
}
function fixture() {
  const files = new Map(),
    put = (b) => {
      const id = uid()
      files.set(id, b)
      return id
    }
  const base = png([255, 0, 14, 233]),
    ref = png([0, 255, 236, 14])
  const proof = { ...makeProof(base, ref, put), number: 3 }
  const d = book()
  d.pages[0].proof = proof
  return { d, proof, files, base, ref, read: (id) => files.get(id) }
}
test('原尺寸导出区分模型直出与逐通道差值校正，保持原像素', () => {
  const { d, base, ref, read } = fixture()
  for (const mode of [false, true]) {
    const zip = unzipSync(proofArchive(d, read, mode))
    assert.deepEqual(
      PNG.sync.read(Buffer.from(zip['001-00003.png'])).data,
      PNG.sync.read(mode ? ref : base).data,
    )
  }
})
test('损坏的校正数据被拦截，不能冒充校验通过的原稿', () => {
  const { proof, files, read } = fixture()
  files.set(proof.delta, png([0, 0, 0, 0]))
  assert.throws(() => proofImage(proof, read, true), /校对失败/)
  assert.throws(() => makeProof(png([1]), png([2, 3]), uid), /尺寸不同/)
})
test('校正记录随工程校验，拒绝无效图片编号及缺页', () => {
  const { d, proof, read } = fixture()
  proof.base = '../../invalid.png'
  assert.throws(() => validate(d))
  delete d.pages[0].proof
  assert.throws(() => proofArchive(d, read, true), /没有原尺寸/)
})
