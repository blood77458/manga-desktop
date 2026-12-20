import fs from 'node:fs'
import path from 'node:path'
import { resolvePaths, preference } from '../desktop/models/paths.mjs'

export function fixtureLora(dir, name, arch, trigger = '') {
  fs.mkdirSync(dir, { recursive: true })
  const tensor = { dtype: 'F16', shape: [1, 1], data_offsets: [0, 2] }
  const buf = Buffer.from(
    JSON.stringify({
      __metadata__: { ss_base_model_version: arch, trigger_words: trigger },
      'layer.lora.down.weight': tensor,
      'layer.lora.up.weight': { ...tensor, data_offsets: [2, 4] },
    }),
  )
  const len = Buffer.alloc(8)
  len.writeBigUInt64LE(BigInt(buf.length))
  fs.writeFileSync(path.join(dir, name + '.safetensors'), Buffer.concat([len, buf, Buffer.alloc(4)]))
}
export function fixtureModels(profile, db) {
  const prefs = { root: path.join(profile, 'fixture') }
  db.pref(preference, JSON.stringify(prefs))
  const { loras, moss } = resolvePaths(profile, prefs)
  for (const name of ['hxink', 'eva-asuka-2506364', 'wai-A4-V140'])
    fixtureLora(loras, name, 'sdxl', 'Asuka')
  for (const name of ['MOSS-Impasto-3485744', 'MOSS-SpecularSkin-3500655'])
    fixtureLora(moss, name, 'moss', '@specularskin')
}
