import test from 'node:test'
import assert from 'node:assert/strict'
import { checkLora } from '../desktop/drawing/illustrious.mjs'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
test('根据交叉注意力尺寸识别无元数据的 SDXL，拒绝 SD1.5 和截断文件', (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'huaxu-lora-'))
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }))
  for (const width of [768, 2048]) {
    const file = path.join(dir, width + '.safetensors')
    const header = Buffer.from(
      JSON.stringify({
        'unet.attn2.to_k.lora.down.weight': {
          dtype: 'F16',
          shape: [1, width],
          data_offsets: [0, width * 2],
        },
        'unet.attn2.to_k.lora.up.weight': {
          dtype: 'F16',
          shape: [2, 1],
          data_offsets: [width * 2, width * 2 + 4],
        },
      }),
    )
    const n = Buffer.alloc(8)
    n.writeBigUInt64LE(BigInt(header.length))
    fs.writeFileSync(file, Buffer.concat([n, header, Buffer.alloc(width * 2 + 4)]))
    assert.equal(!checkLora(file), width === 2048)
    fs.truncateSync(file, header.length + 10)
    assert.match(checkLora(file), /损坏/)
  }
})
