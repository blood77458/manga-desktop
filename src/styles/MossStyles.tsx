import { useStudio } from '../studio/store'
import { useIL } from '../models/catalog'
import { type Lora } from '../studio/types'
import { edit } from '../studio/document'
import { LoraPicker } from '../models/LoraPicker'

export function MossStyles() {
  const { d } = useStudio()
  const { catalog, add } = useIL()
  const layers = d.mossLoras || []
  const available = catalog?.moss.filter((f) => !layers.some((l) => l.file === f)) || []
  function save(next: Lora[]) {
    edit('MOSS 画风', (b) => {
      b.mossLoras = next
    })
  }
  function append(file: string) {
    save([...layers, { file, weight: 1, trigger: '' }])
  }
  return (
    <section>
      <h3>MOSS 画风 LoRA</h3>
      <p>直接参与首次生成。只选择 MOSS Image 版本，权重为 0 时停用。</p>
      <div className="row">
        <select
          style={{ minWidth: 0, flex: 1 }}
          aria-label="添加 MOSS 画风"
          value=""
          disabled={layers.length >= 16}
          onChange={(e) => append(e.target.value)}
        >
          <option value="" disabled>
            ＋ 选择画风 LoRA
          </option>
          {available.map((f) => (
            <option key={f}>{f}</option>
          ))}
        </select>
        <button disabled={layers.length >= 16} onClick={() => add('moss', append)}>
          导入 MOSS 画风
        </button>
      </div>
      {layers.map((l, i) => (
        <section key={l.file}>
          <LoraPicker
            moss
            pool="画风"
            label={'MOSS 画风 ' + (i + 1)}
            options={[l.file, ...available]}
            value={l}
            saveLayer={(v) => save(layers.map((x, j) => (i === j ? v : x)))}
            remove={() => save(layers.filter((_, j) => i !== j))}
          />
        </section>
      ))}
    </section>
  )
}
