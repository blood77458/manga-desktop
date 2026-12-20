// Project coordinates are absolute xyxy. Only artwork enters the model prompt.
export function compilePage({ width, height, scene, panels, dialogue = [] }) {
  const valid = (s) => typeof s === 'string' && s.trim().length > 0
  if (
    ![width, height].every((n) => Number.isSafeInteger(n) && n > 0 && n % 16 === 0) ||
    !valid(scene) ||
    !Array.isArray(panels) ||
    !panels.length ||
    !Array.isArray(dialogue)
  )
    throw new Error('Invalid page')
  const ids = new Set()
  const items = panels.map(({ id, box, description }) => {
    if (!valid(id) || ids.has(id) || !valid(description)) throw new Error('Invalid panel')
    ids.add(id)
    if (!Array.isArray(box) || box.length !== 4 || !box.every(Number.isSafeInteger))
      throw new Error('Invalid box')
    const [l, t, r, b] = box
    if (l < 0 || t < 0 || r > width || b > height || l >= r || t >= b) throw new Error('Invalid bounds')
    return {
      label: 'object',
      caption: description,
      bbox: [t - height / 2, l - width / 2, b - height / 2, r - width / 2],
    }
  })
  for (const line of dialogue)
    if (!ids.has(line.panelId) || !valid(line.text)) throw new Error('Invalid dialogue')
  const summary = {
    meta: ['manga'],
    canvas: 'single',
    caption: scene + '。仅绘制漫画底图，留出对白空间，不画文字和气泡。',
  }
  return {
    width,
    height,
    prompt: JSON.stringify({ summary, items, bbox_coord_space: 'abs_centralized', bbox_format: 'yxyx' }),
    dialogue: structuredClone(dialogue),
  }
}
