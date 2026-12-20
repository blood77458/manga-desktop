import { Trash } from '../library/Trash'
import { Assets } from '../library/Assets'
import { TaskHistory } from '../tasks/TaskHistory'
import { useStudio, modal, set } from '../studio/store'
import { useRef, useEffect, useState } from 'react'
import { ProjectModels } from '../settings/ProjectModels'
import { X, Check } from 'lucide-react'
import { Wardrobe } from '../entities/Wardrobe'
import { GlobalSettings } from '../settings/GlobalSettings'
import { Versions } from '../library/Versions'
import { Output } from '../export/Output'
import { edit, save } from '../studio/document'
import { book } from '../../shared/story/story.mjs'
import { Field } from '../ui/Field'
import { open } from '../library/open'

export function Dialog() {
  const { dialog, d, index, selected, confirmation } = useStudio()
  const confirmRef = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const el = confirmRef.current
    if (!el) return
    el.showModal()
    return () => el.close()
  }, [confirmation])
  const [title, name] = useState('')
  const t = d.pages[index].dialogue.find((t) => t.id === selected)
  if (confirmation)
    return (
      <dialog ref={confirmRef} className="modal" aria-label={dialog} onCancel={() => modal()}>
        <h2>{dialog}</h2>
        <p>{confirmation.message}</p>
        <div className="row">
          <span className="grow" />
          <button onClick={() => modal()}>取消</button>
          <button className="primary" onClick={confirmation.accept}>
            确认
          </button>
        </div>
      </dialog>
    )
  const globalSettings = dialog === '全局设置' || dialog === '模型中心'
  const sections: Record<string, string> = {
    本作配置: '底模与生成',
    创作设置: '故事与偏好',
    画风库: '画风',
    角色库: '角色',
    物品库: '物品',
  }
  if (sections[dialog])
    return (
      <div
        className="overlay"
        onMouseDown={(e) => {
          if (e.target === e.currentTarget) modal()
        }}
      >
        <div className="modal projectSetup" role="dialog" aria-label="本作配置">
          <ProjectModels key={d.id} initial={sections[dialog]} />
        </div>
      </div>
    )
  return (
    <div
      className="overlay"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) modal()
      }}
    >
      <div className={globalSettings ? 'modal globalSettings' : 'modal'} role="dialog">
        <div className="row">
          <h2>{globalSettings ? '全局设置' : dialog}</h2>
          <span className="grow" />
          <button title="关闭" onClick={() => modal()}>
            <X size={18} />
          </button>
        </div>
        {dialog === '漫画回收站' ? (
          <Trash />
        ) : dialog === '本页 LoRA 与换装' ? (
          <Wardrobe />
        ) : globalSettings ? (
          <GlobalSettings center={dialog === '模型中心'} />
        ) : dialog === '版本历史' ? (
          <Versions />
        ) : dialog === '导出作品' ? (
          <Output />
        ) : dialog === '任务记录' ? (
          <TaskHistory />
        ) : dialog === '素材库' ? (
          <Assets />
        ) : dialog === '编辑文字' && t ? (
          <>
            <Field
              label="双击气泡可直接编辑"
              value={t.text}
              disabled={t.locked}
              multi
              onSave={(v) => edit('更改文字', (_, p) => (p.dialogue.find((x) => x.id === t.id)!.text = v))}
            />
            <button onClick={() => modal()}>完成</button>
          </>
        ) : dialog === '新建漫画' ? (
          <form
            onSubmit={async (e) => {
              e.preventDefault()
              const doc = book(title.trim() || '未命名作品')
              await save(doc, '新建漫画')
              await open(doc.id)
              set({ tab: '助手' })
            }}
          >
            <label>
              作品名称
              <input
                autoFocus
                value={title}
                onChange={(e) => name(e.target.value)}
                placeholder="未命名作品"
              />
            </label>
            <button className="primary">
              <Check size={16} />
              创建作品
            </button>
          </form>
        ) : null}
      </div>
    </div>
  )
}
