import { api } from '../studio/api'
import { useStudio, toast } from '../studio/store'
import { useIL } from './catalog'
import { defaults } from '../../shared/models/illustrious.mjs'
import { type Book } from '../studio/types'
import { edit } from '../studio/document'
import { styleLayers } from '../styles/StyleLayers'
import { Field } from '../ui/Field'

export function DrawingEngine() {
  const { d } = useStudio()
  const { catalog, add } = useIL()
  const il = d.il
  const initialIL = catalog?.loras.includes(defaults.artist.file)
    ? defaults
    : { ...defaults, artist: { file: '', weight: 0, trigger: '' } }

  const update = (v: Book['il']) =>
    edit('设置绘图引擎', (d) => {
      if (d.il && !v) d.savedIL = d.il
      d.il = v
    })
  return (
    <section>
      <label>
        绘图引擎
        <select
          disabled={!catalog}
          value={il ? 'il' : 'moss'}
          onChange={(e) =>
            update(e.target.value === 'il' ? structuredClone(d.savedIL || initialIL) : undefined)
          }
        >
          <option value="moss">MOSS · 整页生成</option>
          <option value="il">Illustrious XL · 逐格绘制</option>
        </select>
      </label>
      {!il && (
        <>
          <small>底模　MOSS-Image-SFT</small>
          <label>
            <input
              type="checkbox"
              disabled={!catalog}
              checked={!!d.mossRedraw}
              onChange={(e) =>
                edit('切换二次重绘', (b) => {
                  if (e.target.checked && !b.savedIL) b.savedIL = structuredClone(initialIL)
                  b.mossRedraw = e.target.checked ? 0.3 : 0
                })
              }
            />
            生成后用 SDXL 二次重绘
          </label>
          {d.mossRedraw ? (
            <>
              <label>
                二次重绘强度 · {d.mossRedraw.toFixed(2)}
                <input
                  type="range"
                  min="0.05"
                  max="1"
                  step="0.05"
                  value={d.mossRedraw}
                  onChange={(e) =>
                    edit('二次重绘强度', (b) => {
                      b.mossRedraw = +e.target.value
                    })
                  }
                />
              </label>
              <label>
                二次重绘底模
                <select
                  value={(d.savedIL || defaults).checkpoint}
                  onChange={(e) =>
                    edit('二次重绘底模', (b) => {
                      b.savedIL = { ...(b.savedIL || defaults), checkpoint: e.target.value }
                    })
                  }
                >
                  {!catalog?.checkpoints.includes((d.savedIL || defaults).checkpoint) && (
                    <option value={(d.savedIL || defaults).checkpoint}>
                      未找到 · {(d.savedIL || defaults).checkpoint}
                    </option>
                  )}
                  {catalog?.checkpoints.map((f) => (
                    <option key={f}>{f}</option>
                  ))}
                </select>
              </label>
              <p>
                仅整页绘制生效。二次重绘画风为{' '}
                {styleLayers(d.savedIL || defaults)
                  .filter((l) => l.weight)
                  .map((l) => l.file)
                  .join('、') || '无'}
                。
              </p>
            </>
          ) : (
            <p>只生成一次，保留 MOSS 原图。</p>
          )}
        </>
      )}
      {il && (
        <>
          {catalog && !catalog.ready && (
            <p>
              未找到本地运行环境，请在「全局设置 → 模型路径」检查 {catalog.config} 和 {catalog.runtime}。
            </p>
          )}
          <label>
            SDXL 底模
            <select value={il.checkpoint} onChange={(e) => update({ ...il, checkpoint: e.target.value })}>
              {!catalog?.checkpoints.includes(il.checkpoint) && (
                <option value={il.checkpoint}>未找到 · {il.checkpoint}</option>
              )}
              {catalog?.checkpoints.map((f) => (
                <option key={f}>{f}</option>
              ))}
            </select>
          </label>
          <button onClick={() => add('checkpoints', (checkpoint) => update({ ...il, checkpoint }))}>
            导入底模
          </button>
          {catalog?.checkpoints.includes(il.checkpoint) && (
            <button onClick={() => api.showModel('checkpoints', il.checkpoint).catch(toast)}>
              定位底模文件
            </button>
          )}
          <Field
            label="反向提示词"
            multi
            value={il.negative}
            onSave={(negative) => update({ ...il, negative })}
          />
          <label>
            底图重绘强度 · {il.strength ? il.strength.toFixed(2) : '关闭'}
            <input
              type="range"
              min="0"
              max="1"
              step="0.05"
              value={il.strength}
              onChange={(e) => update({ ...il, strength: +e.target.value })}
            />
          </label>
          <label>
            <input
              type="checkbox"
              checked={!!il.retainInk}
              onChange={(e) => update({ ...il, retainInk: e.target.checked })}
            />
            黑白底图重绘时保留原线稿与网点
          </label>
          {il.retainInk && (
            <p>仅在有底图的重绘中生效。保留高频细节，用模型调整明暗。彩色选区会转为灰度，文字仍需检查。</p>
          )}
          <p>
            0 从文字绘制。大于 0
            需要已有底图，数值越高改动越大。角色卡始终从文字生成。建议使用英文标签，在每格描述中写明角色名。请选用与底模兼容的
            LoRA。
          </p>
        </>
      )}
    </section>
  )
}
