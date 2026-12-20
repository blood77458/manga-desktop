import { PNG } from 'pngjs'
export function mask(width, height, box) {
  const [x, y, r, b] = box
  if (!box.every(Number.isInteger) || x < 0 || y < 0 || r > width || b > height || x >= r || y >= b)
    throw Error('选区不合法')
  const out = new PNG({ width, height })
  for (let i = 0; i < out.data.length; i += 4) out.data[i + 3] = 255
  for (let row = y; row < b; row++) out.data.fill(255, (row * width + x) * 4, (row * width + r) * 4)
  return PNG.sync.write(out)
}
export function composite(original, patch, box) {
  const a = PNG.sync.read(original),
    b = PNG.sync.read(patch)
  if (a.width !== b.width || a.height !== b.height) throw Error('底图尺寸不匹配')
  const [x, y, r, t] = box
  for (let j = y; j < t; j++)
    for (let i = x; i < r; i++) {
      const k = 4 * (j * a.width + i),
        alpha = Math.min(1, (i - x + 1) / 8, (j - y + 1) / 8, (r - i) / 8, (t - j) / 8)
      for (let c = 0; c < 4; c++)
        a.data[k + c] = Math.round(b.data[k + c] * alpha + a.data[k + c] * (1 - alpha))
    }
  return PNG.sync.write(a)
}
