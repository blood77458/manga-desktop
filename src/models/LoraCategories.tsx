import { useIL } from './catalog'
import { useStudio, toast } from '../studio/store'
import { useState } from 'react'
import { api } from '../studio/api'

export function LoraCategories() {
  const { raw } = useIL()
  const { d } = useStudio()
  const [engine, setEngine] = useState<'moss' | 'loras'>(d.il ? 'loras' : 'moss')
  const [query, search] = useState('')
  const [group, filter] = useState('全部')
  const files =
    raw?.[engine].filter(
      (f) =>
        (group === '全部' || raw.categories[engine][f] === group) &&
        f.toLowerCase().includes(query.toLowerCase()),
    ) || []
  const groups = ['画风', '角色', '物品', '待分类']
  async function assign(file: string, value: string) {
    try {
      await api.classifyLora(engine, file, value)
      window.dispatchEvent(new Event('il-library'))
      toast('已移至「' + value + '」，已有作品绑定保留')
    } catch (e) {
      toast(e)
    }
  }
  return (
    <>
      <p>本机模型按用途分开显示。调整分类会更新所有作品的候选列表，保留已绑定的模型和权重。</p>
      <div className="row">
        <select
          aria-label="分类引擎"
          value={engine}
          onChange={(e) => setEngine(e.target.value as 'moss' | 'loras')}
        >
          <option value="moss">MOSS</option>
          <option value="loras">SDXL</option>
        </select>
        <select aria-label="筛选用途" value={group} onChange={(e) => filter(e.target.value)}>
          {['全部', ...groups].map((k) => (
            <option key={k}>{k}</option>
          ))}
        </select>
      </div>
      <input placeholder="搜索模型文件名" value={query} onChange={(e) => search(e.target.value)} />
      {files.map((f) => (
        <div key={f} className="row" style={{ borderBottom: '1px solid #e5ebe7', padding: '6px 0' }}>
          <span style={{ flex: 1, overflowWrap: 'anywhere', fontSize: 13 }}>{f}</span>
          <button title={'打开所在文件夹 · ' + f} onClick={() => api.showModel(engine, f).catch(toast)}>
            定位文件
          </button>
          <select
            style={{ width: 115 }}
            aria-label={'分类 ' + f}
            value={raw?.categories[engine][f]}
            onChange={(e) => assign(f, e.target.value)}
          >
            {groups.map((k) => (
              <option key={k}>{k}</option>
            ))}
          </select>
        </div>
      ))}
      {!files.length && <p>没有匹配的模型。</p>}
    </>
  )
}
