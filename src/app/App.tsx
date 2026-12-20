import { useStudio, modal, set, get } from '../studio/store'
import { useState, useEffect } from 'react'
import { undo } from '../studio/document'
import { PanelLeft, Settings, Settings2, Check, Undo2, Redo2, Clock3, Download } from 'lucide-react'
import { draw } from '../drawing/render'
import { LibraryPane } from '../library/LibraryPane'
import { Assistant } from '../assistant/Assistant'
import { Inspector } from '../editor/Inspector'
import { Canvas } from '../canvas/Canvas'
import { Dialog } from './Dialog'

export function App() {
  const { d, saved, index, past, future, tab, dialog, notice, jobs } = useStudio()
  const [left, show] = useState(true)
  useEffect(() => {
    function key(e: KeyboardEvent) {
      if (e.isComposing || e.keyCode === 229) return
      if (document.querySelector('dialog[open]')) return
      if (e.key === 'Escape') {
        ;(document.activeElement as HTMLElement)?.blur()
        modal()
        set({ selected: '', mode: 'select', box: [] })
      }
      if (dialog || ['INPUT', 'TEXTAREA', 'SELECT'].includes((e.target as HTMLElement).tagName)) return
      if (e.ctrlKey && ['z', 'y'].includes(e.key.toLowerCase())) {
        e.preventDefault()
        undo(e.key === 'y' || e.shiftKey)
      }
      if (e.ctrlKey && e.key === 'e') modal('导出作品')
    }
    window.addEventListener('keydown', key)
    return () => window.removeEventListener('keydown', key)
  }, [dialog])
  if (!d) return <div className="loading">{notice || '画序 · 正在打开工作室'}</div>
  const running = jobs.filter((j) => ['waiting', 'running'].includes(j.state)).length
  return (
    <>
      <header className="row">
        <img src="./icon.png" />
        <strong>画序</strong>
        <i />
        <button title="显示或收起页面" onClick={() => show(!left)}>
          <PanelLeft size={17} />
        </button>
        <button title="本作配置" onClick={() => modal('本作配置')}>
          <span className="title">{d.title}</span>
          <Settings2 size={15} />
        </button>
        <small>
          <Check size={14} />
          {saved}
        </small>
        <span className="grow" />
        <button title="全局设置" onClick={() => modal('全局设置')}>
          <Settings size={16} />
          全局设置
        </button>
        <button title="撤销 Ctrl+Z" disabled={!past.length} onClick={() => undo()}>
          <Undo2 size={17} />
        </button>
        <button title="重做 Ctrl+Y" disabled={!future.length} onClick={() => undo(true)}>
          <Redo2 size={17} />
        </button>
        <i />
        <button onClick={() => modal('任务记录')}>
          <Clock3 size={16} />
          任务{running || ''}
        </button>
        <button
          className="outlined"
          onClick={async () => {
            for (const p of d.pages) {
              if (get().d.id !== d.id) break
              await draw(p.id)
              if (get().dialog) break
            }
          }}
        >
          绘制整书
        </button>
        <button className="primary" onClick={() => modal('导出作品')}>
          <Download size={15} />
          导出
        </button>
      </header>
      <div className="workspace">
        {left && <LibraryPane />}
        <aside className="right">
          <div className="tabs">
            {['助手', '属性'].map((t) => (
              <button
                key={t}
                className={tab === t ? 'chosen' : ''}
                onClick={() => {
                  set({ tab: t })
                  if (t === '助手')
                    requestAnimationFrame(() =>
                      document.querySelector<HTMLTextAreaElement>('.compose textarea')?.focus(),
                    )
                }}
              >
                {t === '助手' ? '创作助手' : '画格属性'}
              </button>
            ))}
          </div>
          <div className="toolbody" style={{ display: tab === '助手' ? 'flex' : 'none' }}>
            <Assistant key={d.id} />
          </div>
          {tab === '属性' && <Inspector key={d.pages[index].id} />}
        </aside>
        <Canvas />
      </div>
      {dialog && <Dialog key={dialog} />} {notice && <div className="toast">{notice}</div>}
    </>
  )
}
