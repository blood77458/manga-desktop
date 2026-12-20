import { useStudio, toast } from '../studio/store'
import { type Prop } from '../studio/types'
import { edit } from '../studio/document'
import { entries, removeOutfits } from '../../shared/models/bindings.mjs'
import { uid } from '../../shared/story/story.mjs'
import { Plus } from 'lucide-react'
import { Field } from '../ui/Field'
import { EntityExtras } from './EntityExtras'

export function Props({ selected, select }: { selected?: string; select: (id: string) => void }) {
  const { d } = useStudio()
  const items = d.props || []
  const item = items.find((o) => o.id === selected) || items[0]
  function patch(v: Partial<Prop>) {
    edit('更新物品', (b) =>
      Object.assign(
        b.props!.find((o) => o.id === item.id)!,
        v,
      ),
    )
  }
  return (
    <>
      <p>用 / 引用道具、载具或其他物品。MOSS 按页加载，SDXL 按画格加载。</p>
      <div className="row entityBar">
        {items.length > 0 && (
          <select aria-label="选择物品" value={item.id} onChange={(e) => select(e.target.value)}>
            {items.map((o) => (
              <option value={o.id} key={o.id}>
                {o.name}　/{entries(d).find((r) => r.item.id === o.id)?.alias}
              </option>
            ))}
          </select>
        )}
        <button
          className="outlined"
          onClick={() => {
            const id = uid()
            edit('添加物品', (b) => {
              ;(b.props ??= []).push({
                id,
                name: '新物品' + (items.length ? items.length + 1 : ''),
                look: '',
              })
            })
            select(id)
          }}
        >
          <Plus size={15} />
          添加物品
        </button>
      </div>
      {item && (
        <section key={item.id}>
          <Field
            label="物品名"
            value={item.name}
            onSave={(name) => {
              if (!name || entries(d).some((r) => r.item.id !== item.id && r.item.name === name))
                return toast('请填写本作中唯一的名称')
              patch({ name })
            }}
          />
          <EntityExtras item={item} patch={patch} kind="物品" />
          <Field multi label="外观与用途" value={item.look} onSave={(look) => patch({ look })} />
          <button
            onClick={() =>
              edit('移除物品', (b) => {
                removeOutfits(b, item.id)
                b.props = b.props?.filter((o) => o.id !== item.id)
              })
            }
          >
            移除物品
          </button>
        </section>
      )}
    </>
  )
}
