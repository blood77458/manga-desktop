import { type ArtStyle } from '../studio/types'
import { uid, renderInput } from '../../shared/story/story.mjs'
import { facets, validateStyle, styleRefs } from '../../shared/models/styles.mjs'
import { useStudio, modal, toast } from '../studio/store'
import { useState, useEffect } from 'react'
import { api, imageURL } from '../studio/api'
import { edit } from '../studio/document'
import { ready } from '../models/status'
import { pageBindings } from '../../shared/models/bindings.mjs'
import { Plus, X, Sparkles } from 'lucide-react'

const blank = (): ArtStyle => ({
  id: uid(),
  name: '',
  images: [],
  parts: facets.map(() => ''),
  enabled: facets.map(() => true),
  visual: false,
  strength: 0.55,
})

type Draft = { style: ArtStyle; analysis?: string; preview?: string }

const drafts = new Map<string, Draft>()

export function StyleLibrary() {
  const { d, index, jobs } = useStudio()
  const [draft, setDraft] = useState<Draft>(() => drafts.get(d.id) ?? { style: d.artStyle ?? blank() })
  const [presets, library] = useState<ArtStyle[]>([])
  const [adapter, installed] = useState<boolean>()
  const [removing, remove] = useState(false)
  const [pending, busy] = useState(false)
  const s = draft.style
  const analysis = jobs.find((j) => j.id === draft.analysis)
  const preview = jobs.find((j) => j.id === draft.preview)
  const task = analysis || preview
  const waiting = pending || !!(task && ['running', 'waiting'].includes(task.state))
  useEffect(() => {
    if (preview?.id)
      document.querySelector('.styleLibrary [role="status"]')?.scrollIntoView({ block: 'center' })
  }, [preview?.id, preview?.result?.art])
  const saved = presets.some((x) => x.id === s.id)
  function update(next: Draft) {
    drafts.set(d.id, next)
    setDraft(next)
    remove(false)
  }
  function patch(v: Partial<ArtStyle>) {
    update({ style: { ...s, ...v } })
  }
  useEffect(() => {
    api
      .styleLibrary()
      .then((r) => {
        library(r.presets)
        installed(r.adapter)
      })
      .catch(toast)
  }, [])
  useEffect(() => {
    if (analysis?.result?.parts && analysis.id === draft.analysis) {
      update({ style: { ...s, parts: analysis.result.parts } })
    }
  }, [analysis?.id, analysis?.result])
  async function action(fn: () => Promise<void>) {
    if (waiting) return
    busy(true)
    try {
      await fn()
    } catch (e) {
      toast(e)
    } finally {
      busy(false)
    }
  }
  function checked() {
    const value = { ...s, name: s.name.trim() }
    validateStyle(value)
    return value
  }
  async function save(apply: boolean, copy = false) {
    const value = checked()
    if (apply && value.visual && !adapter) throw Error('请先关闭图片引导')
    if (copy) {
      value.id = uid()
      value.name = value.name.slice(0, 55) + ' 副本'
    }
    library(await api.saveStyle(value))
    update({ style: value, preview: draft.preview })
    if (apply) {
      edit('应用参考画风', (book) => {
        book.artStyle = structuredClone(value)
      })
      modal()
      toast('已应用到整部漫画，现有底图保持不变')
    } else toast('画风已保存到本机画风库')
  }
  async function analyze() {
    if (!ready('llama')) return
    const id = await api.submit({
      kind: 'style',
      book: d.id,
      label: '分析画风 · ' + s.name,
      images: s.images,
      context: '',
      instruction: '提取共通画法',
    })
    update({ style: s, analysis: id })
  }
  async function test() {
    if (!ready('moss')) return
    const value = checked(),
      page = d.pages[index]
    const id = await api.submit({
      kind: 'draw',
      preview: true,
      book: d.id,
      label: '画风试画 · 第 ' + (index + 1) + ' 页',
      input: renderInput({ ...d, artStyle: value }, page),
      mossLoras: pageBindings(d, page).layers,
      styleRefs: styleRefs(value),
      steps: d.steps,
      quality: d.quality,
      seed: d.seed + index,
    })
    update({ style: s, preview: id })
  }
  return (
    <div className="styleLibrary">
      <div className="row">
        <span>当前作品 · {d.artStyle?.name || d.style}</span>
        <span className="grow" />
        {d.artStyle && (
          <button
            onClick={() => {
              edit('恢复内置画风', (b) => {
                delete b.artStyle
              })
              drafts.delete(d.id)
              modal()
            }}
          >
            恢复内置画风
          </button>
        )}
      </div>
      <p>预设可跨作品使用。应用只影响之后的绘制，不改剧情、角色或已有底图。</p>
      <fieldset disabled={waiting}>
        <div className="row">
          <select
            aria-label="选择画风预设"
            value={saved ? s.id : ''}
            onChange={(e) => update({ style: presets.find((x) => x.id === e.target.value) ?? blank() })}
          >
            <option value="">新画风</option>
            {presets.map((x) => (
              <option key={x.id} value={x.id}>
                {x.name}
              </option>
            ))}
          </select>
          <button onClick={() => update({ style: blank() })}>
            <Plus size={15} />
            新建
          </button>
          {saved && <button onClick={() => remove(!removing)}>移除</button>}
        </div>
        {removing && (
          <div className="row">
            <small>仅移除库中预设，已应用的作品不变。</small>
            <button
              onClick={() =>
                action(async () => {
                  library(await api.removeStyle(s.id))
                  update({ style: blank() })
                })
              }
            >
              确认移除
            </button>
          </div>
        )}
        <input
          aria-label="画风名称"
          placeholder="画风名称"
          value={s.name}
          maxLength={60}
          onChange={(e) => patch({ name: e.target.value })}
        />
        <div className="styleImages">
          {s.images.map((id, i) => (
            <div key={id}>
              <img src={imageURL(id)} alt={'参考图' + (i + 1)} />
              <button
                title="移除参考图"
                onClick={() => patch({ images: s.images.filter((x) => x !== id) })}
              >
                <X size={14} />
              </button>
            </div>
          ))}
          {s.images.length < 4 && (
            <button
              onClick={() =>
                action(async () => {
                  const a = await api.importImage('style')
                  if (a)
                    patch({
                      images: [...s.images, a.id],
                      name: s.name || a.name.replace(/\.[^.]+$/, '').slice(0, 60),
                    })
                })
              }
            >
              <Plus size={15} />
              导入参考图
            </button>
          )}
        </div>
        <div className="row">
          <small>1–4 张 PNG / JPG · 本机分析</small>
          <span className="grow" />
          <button className="outlined" disabled={!s.images.length} onClick={() => action(analyze)}>
            <Sparkles size={15} />
            {waiting && analysis ? '正在分析…' : '分析画风'}
          </button>
        </div>
        <p>分析会更新下方描述。可手动修改，取消勾选的项目不会写入提示词。</p>
        <div className="styleFacets">
          {facets.map((name, i) => (
            <div key={name} className="styleFacet">
              <label>
                <input
                  type="checkbox"
                  checked={s.enabled[i]}
                  onChange={() => patch({ enabled: s.enabled.map((v, k) => (i === k ? !v : v)) })}
                />
                {name}
              </label>
              <textarea
                aria-label={name}
                rows={3}
                disabled={!s.enabled[i]}
                maxLength={300}
                value={s.parts[i]}
                onChange={(e) => patch({ parts: s.parts.map((v, k) => (i === k ? e.target.value : v)) })}
              />
            </div>
          ))}
        </div>
        <label>
          <input type="checkbox" checked={s.visual} onChange={() => patch({ visual: !s.visual })} /> MOSS
          图片引导
        </label>
        {s.visual ? (
          <>
            <div className="row">
              <small>LoRA 强度</small>
              <input
                aria-label="画风引导强度"
                type="range"
                min="0.1"
                max="1"
                step="0.05"
                value={s.strength}
                onChange={(e) => patch({ strength: +e.target.value })}
              />
              <b>{s.strength.toFixed(2)}</b>
            </div>
            <p>
              {adapter === false
                ? '未找到 MOSS 编辑适配器，请关闭图片引导。'
                : '实验功能。MOSS 会直接看到整张图，可能沿用原人物、分格或未勾选的特征。建议先试画。'}
            </p>
          </>
        ) : (
          <p>默认优先保留原创分镜。仅传递已勾选的画法，不把参考图传给绘图模型。</p>
        )}
      </fieldset>
      {task && (
        <div role="status">
          <small>
            {task.label} ·{' '}
            {task.error ||
              (
                {
                  waiting: '排队',
                  running: '处理中',
                  paused: '已暂停',
                  cancelled: '已取消',
                  done: '完成',
                  saved: '完成',
                } as Record<string, string>
              )[task.state]}
          </small>
          {waiting && (
            <>
              <progress value={task.fraction ?? undefined} max={1} />
              <button onClick={() => api.control(task.id, 'cancel')}>取消任务</button>
            </>
          )}
        </div>
      )}
      {preview?.result?.art && (
        <>
          <img
            className="stylePreview"
            src={imageURL(preview.result.art)}
            alt="试画结果"
            onLoad={(e) => e.currentTarget.scrollIntoView({ block: 'center' })}
          />
          <p>试画仅保存在任务记录。{preview.result.warnings?.join(' ')}</p>
        </>
      )}
      <div className="row styleFooter">
        <button
          disabled={waiting || !s.images.length || (s.visual && !adapter)}
          onClick={() => action(test)}
        >
          试画本页
        </button>
        <span className="grow" />
        {saved && (
          <button disabled={waiting} onClick={() => action(() => save(false, true))}>
            另存
          </button>
        )}
        <button disabled={waiting} onClick={() => action(() => save(false))}>
          保存画风
        </button>
        <button className="primary" disabled={waiting} onClick={() => action(() => save(true))}>
          保存并应用全书
        </button>
      </div>
    </div>
  )
}
