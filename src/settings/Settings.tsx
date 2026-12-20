import { useStudio, toast } from '../studio/store'
import { type Book } from '../studio/types'
import { edit } from '../studio/document'
import { Field } from '../ui/Field'

export function Settings() {
  const { d } = useStudio()
  const patch = (v: Partial<Book>) => edit('更新创作设置', (d) => Object.assign(d, v))
  return (
    <>
      <h3>生成参数</h3>
      <div className="row">
        <Field
          label="采样步数（1–100）"
          value={String(d.steps)}
          onSave={(v) => {
            if (Number.isInteger(+v) && +v > 0 && +v <= 100) patch({ steps: +v })
            else toast('步数无效')
          }}
        />
        <Field
          label="固定种子"
          value={String(d.seed)}
          onSave={(v) => {
            if (Number.isInteger(+v) && +v >= 0 && +v < 2 ** 31) patch({ seed: +v })
            else toast('种子无效')
          }}
        />
      </div>
      <label>
        显存调度
        <select value={d.quality} onChange={(e) => patch({ quality: e.target.value })}>
          <option value="min_memory">低显存</option>
          <option value="balanced">均衡</option>
          <option value="max_speed">速度优先</option>
        </select>
      </label>
    </>
  )
}
