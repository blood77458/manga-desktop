import { get, set } from '../studio/store'
import { edit } from '../studio/document'
import { bubble } from '../../shared/story/story.mjs'

export function addLine() {
  const { selected } = get()
  edit('新增对白', (_, p) => {
    const t = bubble(p.panels.find((s) => s.id === selected) || p.panels[0])
    while (p.dialogue.some((o) => o.x === t.x && o.y === t.y) && t.y + t.h * 2 + 12 <= 1536) {
      t.y += t.h + 12
      t.tailY = Math.min(1536, t.tailY + t.h + 12)
    }
    p.dialogue.push(t)
    set({ selected: t.id, mode: 'select', tab: '属性' })
  })
}
