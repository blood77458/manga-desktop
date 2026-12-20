import { useStudio, set, modal, toast } from '../studio/store'
import { useState, useRef, useEffect } from 'react'
import { entries } from '../../shared/models/bindings.mjs'
import { send } from './send'

import { Sparkles, ChevronRight, Settings2, ArrowUp } from 'lucide-react'
import { Task } from '../tasks/Task'

export function Assistant() {
  const { d, index, selected, jobs, mode, box } = useStudio()
  const [q, write] = useState(''),
    ref = useRef<HTMLDivElement>(null)
  const p = d.pages[index],
    s = p.panels.findIndex((s) => s.id === selected),
    line = p.dialogue.find((t) => t.id === selected)
  const active = jobs.filter(
    (j) => j.book === d.id && ['waiting', 'running', 'paused', 'failed'].includes(j.state),
  )
  const [scope, chooseScope] = useState('')
  useEffect(() => chooseScope(''), [selected, p.id])
  const changing = mode !== 'mask' && /(换成|换上|穿上|穿着|改穿|换为)\s*\//.test(q)
  const [busy, pending] = useState(false)
  const input = useRef<HTMLTextAreaElement>(null)
  const [caret, move] = useState(-1)
  const [highlight, focusRow] = useState(0)
  const token =
    caret < 0 ? null : q.slice(0, caret).match(/(?<![a-zA-Z0-9_:/.])\/([a-zA-Z0-9_\-\p{Script=Han}]*)$/u)
  const all = entries(d)
  const choices = token
    ? all.filter((r) =>
        [r.alias, r.item.name].some((t) => t.toLowerCase().includes(token[1].toLowerCase())),
      )
    : []
  const cursor = Math.min(highlight, Math.max(0, choices.length - 1))
  function insert(alias: string) {
    const start = caret - (token?.[0].length || 0)
    const chunk = '/' + alias + ' '
    write(q.slice(0, start) + chunk + q.slice(caret))
    move(-1)
    requestAnimationFrame(() => {
      input.current?.focus()
      input.current?.setSelectionRange(start + chunk.length, start + chunk.length)
    })
  }
  useEffect(() => {
    document.querySelector('.mentionMenu .active')?.scrollIntoView({ block: 'nearest' })
  }, [cursor])

  async function submit() {
    if (busy) return
    pending(true)
    try {
      if (await send(q, false, changing ? scope : '')) {
        chooseScope('')
        move(-1)
        write((draft) => (draft === q ? '' : draft))
      }
    } catch (e) {
      toast(e)
    } finally {
      pending(false)
    }
  }
  useEffect(() => {
    if (ref.current) ref.current.scrollTop = ref.current.scrollHeight
  }, [d.id, d.messages.length, active.length])
  return (
    <>
      <div className="scroll chat" ref={ref}>
        <div className="intro">
          <div className="mark">
            <Sparkles size={22} />
          </div>
          <h2>一起画个故事</h2>
          <p>描述一段情节，或选中画格说明想改的地方。每次修改都可以撤销。</p>
        </div>
        {!d.messages.length && (
          <div className="prompts">
            {['为这个故事续写两页', '把当前页改成电影感分镜', '设计一位新角色'].map((s) => (
              <button key={s} onClick={() => write(s)}>
                {s}
                <ChevronRight size={14} />
              </button>
            ))}
          </div>
        )}
        {d.messages.map((m, i) => (
          <div key={i} className={'msg ' + m.role}>
            {m.role === 'ai' && <b>画序助手</b>}
            {m.text}
          </div>
        ))}
        {active.slice(-3).map((j) => (
          <Task key={j.id} job={j} />
        ))}
      </div>
      <div className="compose">
        <div className="context">
          {mode === 'mask'
            ? box.length
              ? '已选局部区域'
              : '请在画布拖出选区'
            : '第 ' +
              (index + 1) +
              ' 页' +
              (s >= 0 ? ' · 第 ' + (s + 1) + ' 格' : line ? ' · 对白' : ' · 整页')}
        </div>
        {mode !== 'mask' && (s >= 0 || line) && (
          <button
            type="button"
            className="quiet"
            title="取消画格选择，编辑当前整页"
            onClick={() => set({ selected: '' })}
          >
            切换到整页
          </button>
        )}
        {changing && (
          <select
            aria-label="换装范围"
            className="scopePicker"
            value={scope || (s >= 0 || line ? '本格' : '本页')}
            onChange={(e) => chooseScope(e.target.value)}
          >
            <option disabled={s < 0 && !line}>本格</option>
            <option>本页</option>
            <option>全书</option>
          </select>
        )}
        {token && (choices.length > 0 || !token[1] || /^[a-z0-9_-]+$/i.test(token[1])) && (
          <div className="mentionMenu">
            <div className="row">
              <small>引用本作设定</small>
              <span className="grow" />
              <button
                onClick={() => {
                  move(-1)
                  modal('角色库')
                }}
              >
                管理
              </button>
            </div>
            {choices.map(({ alias, item, kind }, i) => (
              <button
                key={item.id}
                className={i === cursor ? 'active' : ''}
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => insert(alias)}
              >
                <b>/{alias}</b>
                <span>{item.name}</span>
                <small>{kind}</small>
              </button>
            ))}
            {!choices.length && <small>没有匹配项。可在本作配置中添加角色或物品。</small>}
          </div>
        )}
        <textarea
          ref={input}
          aria-label="创作要求"
          value={q}
          onChange={(e) => {
            write(e.target.value)
            move(e.target.selectionStart)
            focusRow(0)
          }}
          onClick={(e) => move(e.currentTarget.selectionStart)}
          onKeyUp={(e) => {
            if (['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(e.key))
              move(e.currentTarget.selectionStart)
          }}
          onKeyDown={(e) => {
            if (e.nativeEvent.isComposing || e.nativeEvent.keyCode === 229) return
            if (token && e.key === 'Escape') {
              e.stopPropagation()
              move(-1)
              return
            }
            if (choices.length && !e.shiftKey) {
              if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
                e.preventDefault()
                focusRow((cursor + (e.key === 'ArrowDown' ? 1 : -1) + choices.length) % choices.length)
                return
              }
              if (
                e.key === 'Tab' ||
                (e.key === 'Enter' && choices[cursor].alias.toLowerCase() !== token?.[1].toLowerCase())
              ) {
                e.preventDefault()
                insert(choices[cursor].alias)
                return
              }
            }
            if (
              e.key === 'Enter' &&
              !e.shiftKey &&
              !e.nativeEvent.isComposing &&
              e.nativeEvent.keyCode !== 229
            ) {
              e.preventDefault()
              void submit()
            }
          }}
          placeholder={mode === 'mask' ? '描述要重绘的内容…' : '写故事，输入 / 引用角色或物品…'}
        />
        <div className="row">
          <button
            className="quiet"
            title="引用角色或物品"
            onClick={() => {
              const pos = input.current?.selectionStart ?? q.length
              write(q.slice(0, pos) + '/' + q.slice(pos))
              move(pos + 1)
              focusRow(0)
              requestAnimationFrame(() => {
                input.current?.focus()
                input.current?.setSelectionRange(pos + 1, pos + 1)
              })
            }}
          >
            / 引用
          </button>
          <button className="quiet" title="创作设置" onClick={() => modal('创作设置')}>
            <Settings2 size={15} />
            {d.auto ? '自动绘制' : '先看分镜'}
          </button>
          <span className="grow" />
          <button className="primary send" aria-label="发送" disabled={!q.trim() || busy} onClick={submit}>
            <ArrowUp size={18} />
          </button>
        </div>
      </div>
    </>
  )
}
