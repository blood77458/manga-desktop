import { type Pool, useIL, loraPreset } from './catalog'
import { type Lora } from '../studio/types'
import { Field } from '../ui/Field'
import { TriggerHints } from './TriggerHints'

export function LoraPicker({
  pool,
  moss,
  options,
  remove,
  label,
  value,
  saveLayer,
}: {
  label: string
  pool: Pool
  moss?: boolean
  options?: string[]
  remove?: () => void
  value?: Lora
  saveLayer: (l: Lora) => void
}) {
  const { catalog, add, raw } = useIL(pool)
  const all = moss ? raw?.moss : raw?.loras
  const files = moss ? catalog?.moss : catalog?.loras
  const current = value || { file: '', weight: 0.6, trigger: '' }
  const choose = (file: string) => saveLayer(moss ? { file, weight: 1, trigger: '' } : loraPreset(file))
  return (
    <>
      <label>
        {label}
        <select value={current.file} onChange={(e) => choose(e.target.value)}>
          {!remove && <option value="">不使用</option>}
          {current.file && !files?.includes(current.file) && (
            <option disabled value={current.file}>
              {all?.includes(current.file) ? '原有绑定' : '未找到'} · {current.file}
            </option>
          )}
          {(options ?? files)
            ?.filter((f) => files?.includes(f))
            .map((f) => (
              <option key={f} value={f}>
                {f}
              </option>
            ))}
        </select>
      </label>
      {!current.file && files?.length === 0 && (
        <small>暂无{pool} LoRA，可直接导入或在「LoRA 分类」中调整用途。</small>
      )}
      {current.file && (
        <>
          <label>
            权重 · {current.weight.toFixed(2)}
            <input
              type="range"
              min="0"
              max="2"
              step="0.01"
              value={current.weight}
              onChange={(e) => saveLayer({ ...current, weight: +e.target.value })}
            />
          </label>
          <Field
            label="触发词与特征标签"
            value={current.trigger}
            multi
            onSave={(trigger) => saveLayer({ ...current, trigger })}
          />
          {all?.includes(current.file) && (
            <TriggerHints moss={moss} key={current.file} layer={current} save={saveLayer} />
          )}
        </>
      )}
      {remove ? (
        <button onClick={remove}>移除{label}</button>
      ) : (
        <button onClick={() => add(moss ? 'moss' : 'loras', choose)}>导入{label}</button>
      )}
    </>
  )
}
