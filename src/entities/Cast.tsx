import { useStudio, toast } from '../studio/store'
import { entries, removeOutfits } from '../../shared/models/bindings.mjs'
import { uid } from '../../shared/story/story.mjs'
import { edit } from '../studio/document'
import { Plus, Trash2 } from 'lucide-react'
import { type Character } from '../studio/types'
import { imageURL, api } from '../studio/api'
import { Field } from '../ui/Field'
import { EntityExtras } from './EntityExtras'
import { LoraPicker } from '../models/LoraPicker'
import { faceExclusions } from './faceExclusions'
import { portrait } from '../drawing/render'

export function Cast({ selected, select }: { selected?: string; select: (id: string) => void }) {
  const { d } = useStudio()
  const active = d.cast.find((c) => c.id === selected) || d.cast[0]
  return (
    <>
      <p>输入 / 引用角色。MOSS 按页加载，SDXL 按画格或左右分区加载。</p>
      <div className="row entityBar">
        {active && (
          <select aria-label="选择角色" value={active.id} onChange={(e) => select(e.target.value)}>
            {d.cast.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}　/{entries(d).find((r) => r.item.id === c.id)?.alias}
              </option>
            ))}
          </select>
        )}
        <button
          className="outlined"
          onClick={() => {
            const id = uid()
            edit('添加角色', (b) =>
              b.cast.push({
                id,
                name: '新角色' + (b.cast.length ? b.cast.length + 1 : ''),
                look: '',
                variant: '',
                ref: '',
              }),
            )
            select(id)
          }}
        >
          <Plus size={16} />
          添加角色
        </button>
      </div>
      {d.cast.map((c, i) => {
        if (c !== active) return null
        function patch(v: Partial<Character>) {
          edit('更新角色', (d) => Object.assign(d.cast[i], v))
        }
        return (
          <section key={c.id}>
            <div className="row">
              {c.ref && <img className="thumb" src={imageURL(c.ref)} />}
              <Field
                label="角色名"
                value={c.name}
                onSave={(name) => {
                  if (!name || entries(d).some((r) => r.item.id !== c.id && r.item.name === name))
                    return toast('请填写本作中唯一的名称')
                  patch({ name })
                }}
              />
              <button
                title="移除角色"
                onClick={() =>
                  edit('移除角色', (d) => {
                    for (const page of d.pages)
                      for (const shot of page.panels)
                        if (shot.duo?.sides.some((side) => side.character === c.id)) delete shot.duo
                    removeOutfits(d, c.id)
                    d.cast.splice(i, 1)
                  })
                }
              >
                <Trash2 size={16} />
              </button>
            </div>
            <EntityExtras item={c} patch={patch} kind="角色" />
            {(d.il || !!d.mossRedraw) && (
              <LoraPicker
                pool="角色"
                label="SDXL 角色 LoRA"
                value={c.lora}
                saveLayer={(lora) =>
                  patch({
                    lora,
                    negative:
                      c.lora?.file === lora.file
                        ? c.negative
                        : (faceExclusions[lora.file] ??
                          (c.negative === faceExclusions[c.lora?.file || ''] ? '' : c.negative)),
                  })
                }
              />
            )}
            {d.il && (
              <Field
                label="单人镜头反向提示词"
                value={c.negative || ''}
                onSave={(negative) => patch({ negative })}
              />
            )}
            <Field label="固定外观" value={c.look} multi onSave={(look) => patch({ look })} />
            <Field label="服装与当前状态" value={c.variant} onSave={(variant) => patch({ variant })} />
            <div className="row">
              <button
                onClick={async () => {
                  const a = await api.importImage()
                  if (a) patch({ ref: a.id })
                }}
              >
                导入参考图
              </button>
              <button onClick={() => portrait(c)}>绘制设定图</button>
              {c.ref && <button onClick={() => patch({ ref: '' })}>移除参考图</button>}
            </div>
          </section>
        )
      })}
    </>
  )
}
