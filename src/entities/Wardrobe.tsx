import { type Book, type Page, type Lora } from '../studio/types'
import { pageBindings, outfits } from '../../shared/models/bindings.mjs'
import { ilPlan, secondPass } from '../../shared/models/illustrious.mjs'
import { useStudio, modal, set, toast } from '../studio/store'
import { Shirt, ChevronRight } from 'lucide-react'
import { useState } from 'react'
import { bindOutfit } from './bindOutfit'

function preview(d: Book, p: Page) {
  const rows: { layer: Lora; source: string; targets: string[] }[] = []
  function add(layer: Lora, source: string, target: string) {
    const row = rows.find(
      (r) =>
        r.source === source &&
        r.layer.file === layer.file &&
        r.layer.weight === layer.weight &&
        r.layer.trigger === layer.trigger,
    )
    if (row) {
      if (!row.targets.includes(target)) row.targets.push(target)
    } else rows.push({ layer, source, targets: [target] })
  }
  if (!d.il) for (const l of pageBindings(d, p).layers) add(l, 'MOSS', '整页')
  const plan = d.il ? ilPlan(d, p) : secondPass(d, p)
  plan?.frames.forEach((f: any, i: number) => {
    const push = (l: Lora, side = '') =>
      add(l, d.il ? 'SDXL' : 'SDXL 二次重绘', '第' + (i + 1) + '格' + side)
    if (f.regions)
      f.regions.forEach((r: any, j: number) => r.layers.forEach((l: Lora) => push(l, j ? '右' : '左')))
    else f.layers.forEach((l: Lora) => push(l))
  })
  return rows
}

function label(d: Book, l: Lora) {
  const owner = [...d.cast, ...(d.props || [])].find(
    (c) => c.mossLora?.file === l.file || c.lora?.file === l.file,
  )
  return (owner?.name || l.file.replace(/\.safetensors$/i, '')) + ' × ' + l.weight.toFixed(2)
}

export function LayerBar() {
  const { d, index } = useStudio()
  const rows = preview(d, d.pages[index])
  return (
    <button className="layerBar" aria-label="本页 LoRA 与换装" onClick={() => modal('本页 LoRA 与换装')}>
      <Shirt size={16} />
      换装 · LoRA {rows.length}
      <span>{rows.map((r) => label(d, r.layer)).join('　') || '本页未启用 LoRA'}</span>
      <ChevronRight size={15} />
    </button>
  )
}

export function Wardrobe() {
  const { d, index, selected } = useStudio(),
    p = d.pages[index]
  const selectedPanel =
    p.dialogue.find((t) => t.id === selected)?.panelId || p.panels.find((s) => s.id === selected)?.id
  const [scope, choose] = useState(selectedPanel ? '本格' : '本页')
  const [panel, pick] = useState(selectedPanel || p.panels[0]?.id)
  const [who, person] = useState(d.cast[0]?.id)
  const [what, item] = useState(d.props?.[0]?.id || '')
  const rows = preview(d, p)
  const nodes = [
    { name: '全书', node: d },
    { name: '本页', node: p },
    ...p.panels.map((s, i) => ({ name: '第' + (i + 1) + '格', node: s })),
  ]
  const update = (c: string, o: string, range: string, id: string) => {
    try {
      bindOutfit(c, o, range, id)
    } catch (e) {
      toast(e)
    }
  }
  return (
    <div className="wardrobe">
      <h3>第 {index + 1} 页 · 角色服装</h3>
      {d.cast.length && d.props?.length ? (
        <div className="row">
          <select aria-label="换装角色" value={who} onChange={(e) => person(e.target.value)}>
            {d.cast.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
          <select aria-label="绑定服装" value={what} onChange={(e) => item(e.target.value)}>
            {d.props.map((o) => (
              <option key={o.id} value={o.id}>
                {o.name}
              </option>
            ))}
          </select>
          <select aria-label="应用范围" value={scope} onChange={(e) => choose(e.target.value)}>
            <option>本格</option>
            <option>本页</option>
            <option>全书</option>
          </select>
          {scope === '本格' && (
            <select aria-label="目标画格" value={panel} onChange={(e) => pick(e.target.value)}>
              {p.panels.map((s, i) => (
                <option value={s.id} key={s.id}>
                  第 {i + 1} 格
                </option>
              ))}
            </select>
          )}
          <button className="primary" onClick={() => update(who, what, scope, panel)}>
            绑定
          </button>
        </div>
      ) : (
        <button className="outlined" onClick={() => modal(d.cast.length ? '物品库' : '角色库')}>
          {d.cast.length ? '添加服装物品' : '添加角色'}
        </button>
      )}
      <p>本格优先于本页，本页优先于全书。本页和全书只作用于有该角色的画格。移除后恢复上一级设置。</p>
      {nodes.map(({ name, node }, i) =>
        node.outfits?.map((l) => (
          <div className="row bindingLine" key={name + l.character}>
            <b>{name}</b>
            <span className="grow">
              {d.cast.find((c) => c.id === l.character)?.name} →{' '}
              {d.props?.find((o) => o.id === l.prop)?.name}
            </span>
            <button onClick={() => update(l.character, '', i > 1 ? '本格' : name, node.id)}>移除</button>
          </div>
        )),
      )}
      {p.panels.map((s, i) =>
        outfits(d, p, s).map(({ character, prop }) => (
          <small key={s.id + character.id}>
            第 {i + 1} 格 · {character.name} 穿着 {prop.name}
            {!prop[d.il ? 'lora' : 'mossLora']?.weight ? ' · 当前引擎仅文字' : ''}
          </small>
        )),
      )}
      <h3>绘制本页将加载的 LoRA</h3>
      {!rows.length && <p>未启用 LoRA</p>}
      {rows.map(({ layer, source, targets }, i) => (
        <section key={i}>
          <div className="row">
            <strong className="grow">{label(d, layer)}</strong>
            <b>{source}</b>
          </div>
          <small>
            {targets.join('、')} · {layer.file}
          </small>
          {layer.trigger && <small>触发词　{layer.trigger}</small>}
        </section>
      ))}
      {!d.il && <p>MOSS 整页共享权重，服装提示词按格写入，其他画格也可能受影响。</p>}
      {p.art && (
        <button
          className="outlined"
          onClick={() => {
            modal()
            set({ mode: 'mask', box: [], selected: '', tab: '助手' })
            toast('框选衣服区域，再输入“只替换服装，保持姿势和背景”并发送')
          }}
        >
          保留原图，框选衣服局部重绘
        </button>
      )}
    </div>
  )
}
