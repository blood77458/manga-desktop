import { type Prop } from '../studio/types'
import { useStudio, toast } from '../studio/store'
import { entries } from '../../shared/models/bindings.mjs'
import { Field } from '../ui/Field'

import { LoraPicker } from '../models/LoraPicker'

export function EntityExtras({
  item,
  patch,
  kind,
}: {
  item: Prop
  patch: (v: Partial<Prop>) => void
  kind: string
}) {
  const { d } = useStudio()
  const alias = entries(d).find((r) => r.item.id === item.id)?.alias || ''
  return (
    <>
      <Field
        label="引用名（输入 / 后使用）"
        value={alias}
        onSave={(alias) => {
          const next = alias.replace(/^\//, '').toLowerCase()
          if (entries(d).some((r) => r.item.id !== item.id && r.alias.toLowerCase() === next))
            return toast('此引用名已被本作使用')
          patch({ alias: next })
        }}
      />
      {!d.il && (
        <LoraPicker
          moss
          pool={kind === '角色' ? '角色' : '物品'}
          label={'MOSS ' + kind + ' LoRA'}
          value={item.mossLora}
          saveLayer={(mossLora) => patch({ mossLora })}
        />
      )}
      {(d.il || d.mossRedraw) && kind === '物品' ? (
        <LoraPicker
          pool="物品"
          label="SDXL 物品 LoRA"
          value={item.lora}
          saveLayer={(lora) => patch({ lora })}
        />
      ) : null}
    </>
  )
}
