import fs from 'node:fs'
import path from 'node:path'
const lock = JSON.parse(fs.readFileSync('package-lock.json', 'utf8'))
const sections = [
  '画序 · 第三方组件声明',
  '原生推理引擎的许可文件和说明位于 runtime/llama 和 runtime/moss。',
]
for (const [dir, info] of Object.entries(lock.packages)) {
  if (!dir || info.dev || !fs.existsSync(dir)) continue
  const names = fs.readdirSync(dir).filter((x) => /^licen[cs]e([.-]|$)|^notice(\.|$)/i.test(x))
  const docs = names
    .filter((x) => fs.statSync(path.join(dir, x)).isFile())
    .map((x) => fs.readFileSync(path.join(dir, x), 'utf8'))
  sections.push(dir + ' ' + info.version + ' ' + (info.license || '') + '\n' + docs.join('\n'))
}
fs.writeFileSync('runtime/THIRD_PARTY.txt', sections.join('\n\n'))
