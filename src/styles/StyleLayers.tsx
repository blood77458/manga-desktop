import { type Book, type Lora } from '../studio/types'
import { useStudio } from '../studio/store'
import { useIL, loraPreset } from '../models/catalog'
import { defaults, maxStyles } from '../../shared/models/illustrious.mjs'
import { edit } from '../studio/document'
import { LoraPicker } from '../models/LoraPicker'

type ILSettings = NonNullable<Book['il']>

// Preserve the first slot in the legacy project format and keep the original prompt order.
export function styleLayers(il: ILSettings) {
  return [il.artist, ...(il.styles || [])].filter((l) => l.file)
}

export function StyleLayers({ secondary = false }: { secondary?: boolean }) {
  const { d } = useStudio()
  const { catalog, importLibrary } = useIL()
  const layers = styleLayers(secondary ? d.savedIL || defaults : d.il!)
  const available = catalog?.loras.filter(
    (file) =>
      !layers.some((l) => l.file === file) && !d.cast.some((c) => c.lora?.file === file && c.lora.weight),
  )
  function save(layers: Lora[]) {
    edit('更新画风 LoRA', (book) => {
      const target: ILSettings = secondary ? (book.savedIL ??= structuredClone(defaults)) : book.il!
      const [first, ...rest] = layers
      target.artist = first || { file: '', weight: 0, trigger: '' }
      target.styles = rest
    })
  }
  return (
    <>
      <h3>画风 LoRA</h3>
      <p>全书和角色设定图共用。权重设为 0 可暂停使用，移除不会删除模型文件。</p>
      <div className="row">
        <select
          style={{ minWidth: 0, flex: 1 }}
          aria-label="添加画风 LoRA"
          value=""
          disabled={layers.length >= maxStyles + 1}
          onChange={(e) => save([...layers, loraPreset(e.target.value)])}
        >
          <option value="" disabled>
            {layers.length >= maxStyles + 1 ? '已达画风数量上限' : '＋ 选择画风 LoRA'}
          </option>
          {available?.map((f) => (
            <option key={f} value={f}>
              {f}
            </option>
          ))}
        </select>
        <button onClick={importLibrary}>导入画风（可多选）</button>
      </div>
      <p>支持 SDXL / Illustrious 的 .safetensors 文件。导入后从上方列表选择。</p>
      {layers.map((layer, i) => (
        <section key={i + layer.file}>
          <LoraPicker
            pool="画风"
            label={'画风 LoRA ' + (i + 1)}
            options={catalog?.loras.filter((f) => f === layer.file || available?.includes(f))}
            value={layer}
            remove={() => save(layers.filter((_, j) => j !== i))}
            saveLayer={(next) => save(layers.map((l, j) => (j === i ? next : l)))}
          />
        </section>
      ))}
    </>
  )
}
