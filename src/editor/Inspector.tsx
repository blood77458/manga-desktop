import { useStudio, set, ask, toast } from '../studio/store'
import { type Panel, type Line } from '../studio/types'
import { edit } from '../studio/document'
import { Field } from '../ui/Field'
import { send } from '../assistant/send'
import { Sparkles, Plus, Lock, Unlock, Trash2, ScanEye } from 'lucide-react'
import { presets, reshape, page, checkPage } from '../../shared/story/story.mjs'
import { review } from '../drawing/render'

export function Inspector() {
  const { d, index, selected } = useStudio(),
    p = d.pages[index]
  const s = p.panels.find((s) => s.id === selected),
    t = p.dialogue.find((t) => t.id === selected),
    o = s || t
  function patch(data: Partial<Panel & Line>) {
    edit('编辑对象', (_, p) =>
      Object.assign(
        [...p.panels, ...p.dialogue].find((x) => x.id === selected)!,
        data,
      ),
    )
  }
  function remove() {
    if (!o || o.locked) return
    if (s && (p.panels.length === 1 || p.dialogue.some((t) => t.panelId === s.id && t.locked)))
      return toast('需保留一个画格，并先解锁关联对白')
    edit('删除对象', (_, p) => {
      p.panels = p.panels.filter((a) => a.id !== selected)
      p.dialogue = p.dialogue.filter((a) => a.id !== selected && a.panelId !== selected)
    })
    set({ selected: '' })
  }
  return (
    <div className="scroll pad">
      <Field
        label="章节"
        value={p.chapter}
        onSave={(v) => edit('修改章节', (_, p) => (p.chapter = v || '未分章'))}
      />
      <Field
        label="场景与光影"
        value={p.scene}
        multi
        onSave={(v) => edit('修改场景', (_, p) => (p.scene = v))}
      />
      <button
        className="wide outlined"
        disabled={p.panels.every((s) => s.locked)}
        title="只更新本页未锁定的画格说明，不自动绘图"
        onClick={async () => {
          try {
            if (await send('细化本页未锁定画格的镜头说明，保留原剧情、版式与对白。', true)) {
              set({ tab: '助手' })
            }
          } catch (e) {
            toast(e)
          }
        }}
      >
        <Sparkles size={15} />
        细化本页分镜
      </button>
      <h4>分镜布局</h4>
      <div className="grid">
        {presets.map((a, i) => (
          <button
            key={a}
            onClick={() => {
              const apply = () => {
                edit('切换版式', (_, p) => reshape(p, i))
                set({ selected: '' })
              }
              if (p.panels.length > page(i).panels.length)
                ask('切换版式', '减少画格会移除末尾的镜头，相关文字移至末格。继续？', apply)
              else apply()
            }}
          >
            {a}
          </button>
        ))}
      </div>
      <div className="row">
        <h4>图层</h4>
        <span className="grow" />
        <button
          onClick={() =>
            edit('新增画格', (_, p) => {
              const s = page(0).panels[0]
              s.box = [80, 80, 510, 480]
              p.panels.push(s)
              set({ selected: s.id })
            })
          }
        >
          <Plus size={14} />
          画格
        </button>
      </div>
      {p.panels.map((a, i) => (
        <button
          key={a.id}
          className={'layer ' + (selected === a.id ? 'active' : '')}
          onClick={() => set({ selected: a.id, mode: 'select' })}
        >
          <b>{i + 1}</b>
          <span>{a.description}</span>
          {a.locked && <Lock size={13} />}
        </button>
      ))}
      {p.dialogue.map((a) => (
        <button
          key={a.id}
          className={'layer ' + (selected === a.id ? 'active' : '')}
          onClick={() => set({ selected: a.id, mode: 'select' })}
        >
          <b>文</b>
          <span>{a.text}</span>
          {a.locked && <Lock size={13} />}
        </button>
      ))}
      {o && (
        <section>
          <div className="row">
            <h4>{s ? '镜头属性' : '文字属性'}</h4>
            <span className="grow" />
            <button title="切换锁定" onClick={() => patch({ locked: !o.locked })}>
              {o.locked ? <Lock size={15} /> : <Unlock size={15} />}
            </button>
            <button title="删除对象" disabled={o.locked} onClick={remove}>
              <Trash2 size={15} />
            </button>
          </div>
          {s && (
            <>
              <Field
                label="画面描述"
                multi
                disabled={s.locked}
                value={s.description}
                onSave={(description) => patch({ description })}
              />
              {d.il && (
                <>
                  <label>
                    <input
                      type="checkbox"
                      disabled={s.locked || d.cast.length < 2}
                      checked={!!s.duo}
                      onChange={(e) =>
                        patch({
                          duo: e.target.checked
                            ? {
                                split: 0.5,
                                sides: d.cast.slice(0, 2).map((c) => ({ character: c.id, prompt: '' })),
                              }
                            : undefined,
                        })
                      }
                    />
                    双人左右分区（文生图）
                  </label>
                  {d.cast.length < 2 && <p>请先在本作配置中添加两位角色。</p>}
                  {s.duo && (
                    <fieldset disabled={s.locked}>
                      <p>
                        画面描述填写共享场景，左右分别使用角色卡中的 LoRA
                        和权重。底图与局部重绘时不启用分区。
                      </p>
                      {s.duo.sides.map((side, i) => {
                        const label = i ? '右侧' : '左侧'
                        const updateSide = (value: Partial<typeof side>) => {
                          const duo = structuredClone(s.duo!)
                          if (value.character === duo.sides[1 - i].character)
                            duo.sides[1 - i].character = side.character
                          Object.assign(duo.sides[i], value)
                          patch({ duo })
                        }
                        return (
                          <div key={i}>
                            <label>
                              {label}角色
                              <select
                                value={side.character}
                                onChange={(e) => updateSide({ character: e.target.value })}
                              >
                                {d.cast.map((c) => (
                                  <option key={c.id} value={c.id}>
                                    {c.name}
                                  </option>
                                ))}
                              </select>
                            </label>
                            <Field
                              label={label + '提示词'}
                              multi
                              value={side.prompt}
                              onSave={(prompt) => updateSide({ prompt })}
                            />
                          </div>
                        )
                      })}
                      <label>
                        左侧占比 {Math.round(s.duo.split * 100)}%
                        <input
                          type="range"
                          min="25"
                          max="75"
                          value={Math.round(s.duo.split * 100)}
                          onChange={(e) => patch({ duo: { ...s.duo!, split: +e.target.value / 100 } })}
                        />
                      </label>
                    </fieldset>
                  )}
                  <Field
                    label="本格种子（留空跟随全书）"
                    disabled={s.locked}
                    value={s.ilSeed === undefined ? '' : String(s.ilSeed)}
                    onSave={(v) => {
                      if (!v) patch({ ilSeed: undefined })
                      else if (/^\d+$/.test(v) && +v < 2147483648) patch({ ilSeed: +v })
                      else toast('种子应为 0 至 2147483647 的整数')
                    }}
                  />
                  <Field
                    label="本格反向提示词"
                    disabled={s.locked}
                    value={s.negative || ''}
                    onSave={(negative) => patch({ negative })}
                  />
                </>
              )}
              <label>
                斜边
                <select
                  disabled={s.locked}
                  value={s.slant}
                  onChange={(e) => patch({ slant: +e.target.value })}
                >
                  {[-60, -30, 0, 30, 60].map((a) => (
                    <option key={a}>{a}</option>
                  ))}
                </select>
              </label>
              <label>
                漫画效果
                <select
                  disabled={s.locked}
                  value={s.effect}
                  onChange={(e) => patch({ effect: e.target.value })}
                >
                  {['无', '集中线', '速度线'].map((a) => (
                    <option key={a}>{a}</option>
                  ))}
                </select>
              </label>
              <button
                disabled={!p.art || s.locked}
                onClick={() => {
                  set({ mode: 'mask', box: s.box, tab: '助手', selected: '' })
                }}
              >
                在这格内重绘
              </button>
            </>
          )}
          {t && (
            <>
              <Field
                label="文字内容"
                multi
                value={t.text}
                disabled={t.locked}
                onSave={(text) => patch({ text })}
              />
              <label>
                类型
                <select
                  disabled={t.locked}
                  value={t.kind}
                  onChange={(e) => patch({ kind: e.target.value })}
                >
                  {['对白', '旁白', '音效'].map((a) => (
                    <option key={a}>{a}</option>
                  ))}
                </select>
              </label>
              <label>
                <input
                  type="checkbox"
                  disabled={t.locked}
                  checked={!!t.vertical}
                  onChange={(e) => patch({ vertical: e.target.checked })}
                />
                竖排（换行向左另起一列）
              </label>
              <label>
                字号 {t.size}
                <input
                  disabled={t.locked}
                  type="range"
                  min="16"
                  max="110"
                  value={t.size}
                  onChange={(e) => patch({ size: +e.target.value })}
                />
              </label>
            </>
          )}
        </section>
      )}
      <button className="wide" disabled={!p.art} onClick={() => review(p)}>
        <ScanEye size={16} />
        视觉检查当前页
      </button>
      <p>{checkPage(d, p).join(' · ')}</p>
      {p.notes && <p>{p.notes}</p>}
    </div>
  )
}
