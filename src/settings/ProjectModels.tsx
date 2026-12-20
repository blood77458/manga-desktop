import { useStudio, modal } from '../studio/store'
import { useState } from 'react'
import { styleLayers, StyleLayers } from '../styles/StyleLayers'
import { Settings2, Palette, Users, Box, BookOpen, FolderOpen, Cpu, X, ChevronRight } from 'lucide-react'
import { type Book } from '../studio/types'
import { edit } from '../studio/document'
import { LoraCategories } from '../models/LoraCategories'
import { DrawingEngine } from '../models/DrawingEngine'
import { Settings } from './Settings'
import { styles } from '../../shared/story/story.mjs'
import { MossStyles } from '../styles/MossStyles'
import { Field } from '../ui/Field'
import { StyleLibrary } from '../styles/StyleLibrary'
import { Cast } from '../entities/Cast'
import { Props } from '../entities/Props'

export function ProjectModels({ initial }: { initial: string }) {
  const { d, saved } = useStudio()
  const [tab, pick] = useState(initial)
  const layers = (d.il ? styleLayers(d.il) : d.mossLoras || []).filter((l) => l.weight)
  const stack = d.il ? styleLayers(d.il) : d.mossLoras || []
  const [characterId, setCharacterId] = useState<string | undefined>(d.cast[0]?.id)
  const [propId, setPropId] = useState(d.props?.[0]?.id)
  const sections = [
    ['底模与生成', Settings2, d.il ? 'SDXL' : d.mossRedraw ? '双阶段' : 'MOSS'],
    ['画风', Palette, layers.length],
    ['角色', Users, d.cast.length],
    ['物品', Box, d.props?.length || 0],
    ['故事与偏好', BookOpen, ''],
  ] as const
  const patch = (v: Partial<Book>) => edit('更新本作配置', (b) => Object.assign(b, v))
  return (
    <div className="setup">
      <nav>
        <small>当前漫画</small>
        <strong title={d.title}>{d.title}</strong>
        {sections.map(([name, Icon, count]) => (
          <button
            type="button"
            key={name}
            aria-label={name}
            className={tab === name ? 'active' : ''}
            onClick={() => pick(name)}
          >
            <Icon size={16} />
            {name}
            <span className="grow" />
            <small>{count}</small>
          </button>
        ))}
        <div className="grow" />
        <small>
          配置随本作保存
          <br />
          模型文件可跨作品使用
        </small>
        <button className={tab === 'LoRA 分类' ? 'active' : ''} onClick={() => pick('LoRA 分类')}>
          <FolderOpen size={15} />
          LoRA 分类
        </button>
        <button onClick={() => modal('模型中心')}>
          <Cpu size={15} />
          本机模型中心
        </button>
      </nav>
      <div className="setupMain" key={tab}>
        <div className="row">
          <h2>{tab}</h2>
          <span className="grow" />
          <small>{saved}</small>
          <button title="关闭" onClick={() => modal()}>
            <X size={18} />
          </button>
        </div>
        <div className="setupBody">
          {tab === 'LoRA 分类' ? (
            <LoraCategories />
          ) : tab === '底模与生成' ? (
            <>
              <DrawingEngine />
              <div className="row overview">
                {sections.slice(1, 4).map(([name, Icon, count]) => (
                  <button key={name} onClick={() => pick(name)}>
                    <Icon size={16} />
                    {name} {count}
                    <ChevronRight size={13} />
                  </button>
                ))}
              </div>
              {stack.length > 0 && (
                <div className="quickWeights">
                  <h3>全书画风权重</h3>
                  {stack.map((layer, i) => (
                    <label key={i} title={layer.file}>
                      <span>{layer.file.replace(/\.safetensors$/i, '')}</span>
                      <input
                        type="range"
                        aria-label={'快速调整 ' + layer.file}
                        min="0"
                        max="2"
                        step="0.01"
                        value={layer.weight}
                        onChange={(e) =>
                          edit('画风权重', (b) => {
                            const list = b.il ? styleLayers(b.il) : b.mossLoras || []
                            list[i].weight = +e.target.value
                          })
                        }
                      />
                      <b>{layer.weight ? layer.weight.toFixed(2) : '停用'}</b>
                    </label>
                  ))}
                </div>
              )}
              <Settings />
            </>
          ) : tab === '画风' ? (
            <>
              {!d.il && (
                <label>
                  基础画风
                  <select
                    value={d.artStyle ? 'custom' : d.style}
                    onChange={(e) => patch({ style: e.target.value, artStyle: undefined })}
                  >
                    {d.artStyle && <option value="custom">参考画风 · {d.artStyle.name}</option>}
                    {styles.map((a) => (
                      <option key={a}>{a}</option>
                    ))}
                  </select>
                </label>
              )}
              {d.il ? (
                <StyleLayers />
              ) : (
                <>
                  <MossStyles />
                  {!!d.mossRedraw && (
                    <details>
                      <summary>SDXL 二次重绘画风</summary>
                      <StyleLayers secondary />
                    </details>
                  )}
                </>
              )}
              <Field
                label="补充画风与全局要求"
                multi
                value={d.custom}
                onSave={(custom) => patch({ custom })}
              />
              {!d.il && (
                <details>
                  <summary>参考图与画风预设</summary>
                  <StyleLibrary />
                </details>
              )}
            </>
          ) : tab === '角色' ? (
            <Cast selected={characterId} select={setCharacterId} />
          ) : tab === '物品' ? (
            <Props selected={propId} select={setPropId} />
          ) : (
            <>
              <Field label="作品名称" value={d.title} onSave={(title) => patch({ title })} />
              <Field label="故事梗概" multi value={d.story} onSave={(story) => patch({ story })} />
              <p>在创作助手里输入 / 选择本作角色和物品。引用名可以在各自的设定里修改。</p>
              <label>
                <input
                  type="checkbox"
                  checked={d.auto}
                  onChange={(e) => patch({ auto: e.target.checked })}
                />
                助手编排后自动绘制变化页
              </label>
              <label>
                <input
                  type="checkbox"
                  checked={d.review}
                  onChange={(e) => patch({ review: e.target.checked })}
                />
                绘制后逐页视觉复核，发现问题时自动返修一次
              </label>
            </>
          )}
        </div>
      </div>
    </div>
  )
}
