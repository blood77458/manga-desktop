import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { metadataHints, lookup, hints } from '../desktop/models/lora-hints.mjs'
test('标注与标签分开，跨数据集计数，异常训练记录不影响标注', () => {
  const ss_tag_frequency = JSON.stringify({ a: { solo: 35, ink: 18, flower: 14 }, b: { flower: 10 } })
  assert.deepEqual(metadataHints({ ss_tag_frequency, trigger_words: '["abc","abc"]' }), {
    words: ['abc'],
    tags: ['flower', 'ink'],
  })
  assert.deepEqual(metadataHints({ ss_tag_frequency: '{', 'modelspec.trigger_phrase': 'Art Style' }), {
    words: ['Art Style'],
    tags: [],
  })
})
test('版本哈希不匹配或没有标注时拒绝推荐', async () => {
  const mock = (sha, trainedWords) => async () => ({
    ok: true,
    json: async () => ({ files: [{ hashes: { SHA256: sha } }], trainedWords }),
  })
  await assert.rejects(lookup('ABC', mock('DEF', ['wrong'])), /核对/)
  await assert.rejects(lookup('ABC', mock('ABC', [])), /未公开/)
  assert.deepEqual(await lookup('ABC', mock('abc', ['right'])), ['right'])
})
test('导入时保留同名说明，手动记忆随文件内容跨工程复用，换版本后隔离', async (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'hints-'))
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }))
  const a = path.join(dir, 'a.safetensors'),
    b = path.join(dir, 'b.safetensors')
  fs.writeFileSync(a, 'one')
  fs.writeFileSync(path.join(dir, 'a.civitai.info'), JSON.stringify({ trainedWords: ['word'] }))
  fs.copyFileSync(a, b)
  const db = new Map(),
    store = { pref: (k, v) => (v === undefined ? db.get(k) : db.set(k, v)) }
  const run = (file, action, input) => hints(file, metadataHints({}), store, null, action, input)
  await run(a, 'import')
  await run(a, 'remember', 'abc')
  assert.deepEqual((await run(b)).sources, [
    ['本机记忆', ['abc']],
    ['同名说明文件', ['word']],
  ])
  await run(b, 'remember', '')
  assert.equal((await run(a)).sources.length, 1)
  fs.writeFileSync(b, 'second')
  assert.deepEqual((await run(b)).sources, [])
})
