import { useStudio, modal, ask } from '../studio/store'
import { useState } from 'react'
import { uid, page } from '../../shared/story/story.mjs'
import { edit, go } from '../studio/document'
import {
  BookOpen,
  ChevronsUpDown,
  Plus,
  FileInput,
  FilePlus2,
  ArrowUp,
  ArrowDown,
  Copy,
  Trash2,
  Settings2,
  ChevronRight,
  Library,
  History,
} from 'lucide-react'
import { removeBook } from './Trash'
import { open } from './open'
import { api } from '../studio/api'
import { Board } from '../canvas/Board'

export function LibraryPane() {
  const { d, index, books } = useStudio()
  const [works, toggle] = useState(false)
  function duplicate() {
    const p = structuredClone(d.pages[index]),
      ids = new Map()
    p.id = uid()
    p.panels.forEach((s) => {
      const n = uid()
      ids.set(s.id, n)
      s.id = n
    })
    p.dialogue.forEach((t) => {
      t.panelId = ids.get(t.panelId)
      t.id = uid()
    })
    edit('复制页面', (d) => d.pages.splice(index + 1, 0, p))
    go(index + 1)
  }
  function move(to: number) {
    edit('调整页序', (d) => d.pages.splice(to, 0, d.pages.splice(index, 1)[0]))
    go(to)
  }
  return (
    <aside className="library">
      <div className="row">
        <button className="project" onClick={() => toggle(!works)}>
          <BookOpen size={17} />
          <span>{d.title}</span>
          <ChevronsUpDown size={14} />
        </button>
        <button title="新建漫画" onClick={() => modal('新建漫画')}>
          <Plus size={18} />
        </button>
      </div>
      {works && (
        <div className="works">
          {books.map((b) => (
            <div className="workRow" key={b.id}>
              <button
                title={b.title}
                className={'wide ' + (b.id === d.id ? 'active' : '')}
                onClick={() => {
                  toggle(false)
                  void open(b.id)
                }}
              >
                <span>{b.title}</span>
              </button>
              <button
                className="removeWork"
                title={'删除整部漫画《' + b.title + '》'}
                onClick={() => {
                  toggle(false)
                  const target = b.id === d.id ? { ...b, title: d.title, pages: d.pages.length } : b
                  ask(
                    '删除整部漫画',
                    '将《' +
                      target.title +
                      '》共 ' +
                      target.pages +
                      ' 页移入回收站？可在作品菜单中整本恢复。',
                    () => void removeBook(b.id),
                  )
                }}
              >
                <Trash2 size={15} />
              </button>
            </div>
          ))}
          <button
            className="wide"
            onClick={() => {
              toggle(false)
              modal('漫画回收站')
            }}
          >
            <Trash2 size={15} />
            漫画回收站
          </button>
          <button
            className="wide"
            onClick={async () => {
              const id = await api.restore()
              if (id) {
                toggle(false)
                await open(id)
              }
            }}
          >
            <FileInput size={15} />
            导入工程包
          </button>
        </div>
      )}
      <div className="row">
        <h4>页面 · {d.pages.length}</h4>
        <span className="grow" />
        <button
          title="添加页面"
          onClick={() => {
            edit('新增页面', (d) =>
              d.pages.splice(index + 1, 0, page(2, '新场景', [], d.pages[index].chapter)),
            )
            go(index + 1)
          }}
        >
          <FilePlus2 size={16} />
        </button>
      </div>
      <div className="scroll pages">
        {d.pages.map((p, i) => (
          <div key={p.id}>
            {p.chapter !== d.pages[i - 1]?.chapter && <small>{p.chapter}</small>}
            <button className={'sheet ' + (i === index ? 'current' : '')} onClick={() => go(i)}>
              <span className="thumbPage">
                <Board scale={0.052} p={p} />
              </span>
              <div>
                <b>第 {i + 1} 页</b>
                <small>{p.scene}</small>
                <small>{p.panels.length} 格</small>
              </div>
            </button>
          </div>
        ))}
      </div>
      <div className="row ops">
        <button title="上移" disabled={!index} onClick={() => move(index - 1)}>
          <ArrowUp size={15} />
        </button>
        <button title="下移" disabled={index === d.pages.length - 1} onClick={() => move(index + 1)}>
          <ArrowDown size={15} />
        </button>
        <button title="复制页面" onClick={duplicate}>
          <Copy size={15} />
        </button>
        <button
          title="删除页面"
          disabled={d.pages.length === 1}
          onClick={() => {
            ask('删除页面', '删除当前页？可通过撤销找回。', () => {
              edit('删除页面', (d) => d.pages.splice(index, 1))
              go(Math.max(0, index - 1))
            })
          }}
        >
          <Trash2 size={15} />
        </button>
      </div>
      <div className="nav">
        <button className="bookConfig" aria-label="本作配置" onClick={() => modal('本作配置')}>
          <span>
            <Settings2 size={15} />
            本作配置
            <span className="grow" />
            <ChevronRight size={15} />
          </span>
          <b title={d.title}>{d.title}</b>
          <small>
            {d.il ? 'SDXL' : d.mossRedraw ? 'MOSS → SDXL' : 'MOSS'} ·{' '}
            {
              (d.il ? [d.il.artist, ...(d.il.styles || [])] : d.mossLoras || []).filter(
                (l) => l.file && l.weight,
              ).length
            }{' '}
            画风 · {d.cast.length} 角色 · {d.props?.length || 0} 物品
          </small>
        </button>
        {[
          ['素材库', Library],
          ['版本历史', History],
        ].map(([key, Icon]) => (
          <button key={String(key)} onClick={() => modal(String(key))}>
            <Icon size={16} />
            {String(key)}
          </button>
        ))}
      </div>
    </aside>
  )
}
