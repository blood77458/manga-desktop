import { get, toast } from '../studio/store'
import { setOutfit, outfits } from '../../shared/models/bindings.mjs'
import { change } from '../studio/document'

export function bindOutfit(character: string, prop: string, scope: string, panelId: string, request = '') {
  const { d, index } = get()
  const next = structuredClone(d),
    p = next.pages[index]
  const c = next.cast.find((c) => c.id === character),
    item = next.props?.find((o) => o.id === prop)
  if (!c || (prop && !item)) throw Error('请选择本作角色和服装')
  setOutfit(next, p, panelId, scope, character, prop)
  const hit = p.panels.flatMap((s, i) =>
    outfits(next, p, s).some((o) => o.character.id === character && o.prop.id === prop) ? [i + 1] : [],
  )
  const l = item?.[next.il ? 'lora' : 'mossLora']
  const summary =
    scope +
    ' · ' +
    c.name +
    (item
      ? ' → ' +
        item.name +
        '。' +
        (hit.length
          ? '本页第 ' + hit.join('、') + ' 格生效。'
          : '本页暂无匹配画格，请检查角色名或更具体的绑定。') +
        (!l?.file || !l.weight ? '当前引擎未启用该物品 LoRA，仅使用文字描述。' : '')
      : '已移除此范围的服装设置。')
  if (request)
    next.messages.push({ role: 'user', text: request }, { role: 'ai', text: summary + '尚未绘制。' })
  change(next, '角色换装')
  if (!request) toast(summary)
}
