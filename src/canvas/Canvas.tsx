import { useStudio, set, get, modal } from '../studio/store'
import { useState, useRef, useEffect } from 'react'
import { checkPage } from '../../shared/story/story.mjs'
import {
  MousePointer2,
  MessageCircle,
  Scan,
  EyeOff,
  Eye,
  Minus,
  Plus,
  ChevronLeft,
  ChevronRight,
  Paintbrush,
} from 'lucide-react'
import { addLine } from '../editor/addLine'
import { clamp } from '../ui/clamp'
import { Board } from './Board'
import { edit, go } from '../studio/document'
import { LayerBar } from '../entities/Wardrobe'
import { draw } from '../drawing/render'

export function Canvas() {
  const { d, index, selected, mode, box } = useStudio(),
    p = d.pages[index]
  const [fit, resize] = useState(0.4),
    [zoom, scale] = useState(1),
    [hide, toggle] = useState(false)
  const view = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const ro = new ResizeObserver(([e]) =>
      resize(
        Math.max(0.1, Math.min((e.contentRect.width - 60) / 1024, (e.contentRect.height - 46) / 1536)),
      ),
    )
    ro.observe(view.current!)
    return () => ro.disconnect()
  }, [])
  const warnings = checkPage(d, p)
  return (
    <main>
      <div className="tools row">
        <button
          className={mode === 'select' ? 'active' : ''}
          title="选择和拖动"
          onClick={() => set({ mode: 'select', box: [] })}
        >
          <MousePointer2 size={17} />
          选择
        </button>
        <button title="添加对白" onClick={addLine}>
          <MessageCircle size={17} />
          对白
        </button>
        <button
          className={mode === 'mask' ? 'active' : ''}
          onClick={() =>
            set({ mode: mode === 'mask' ? 'select' : 'mask', tab: '助手', box: [], selected: '' })
          }
        >
          <Scan size={17} />
          局部重绘
        </button>
        <button
          title="显隐文字"
          onClick={() => {
            set({ selected: '' })
            toggle(!hide)
          }}
        >
          {hide ? <EyeOff size={17} /> : <Eye size={17} />}
        </button>
        <span className="grow" />
        <button title="缩小" onClick={() => scale(clamp(zoom - 0.2, 0.4, 4))}>
          <Minus size={16} />
        </button>
        <button onClick={() => scale(1)} title="适应窗口">
          {Math.round(zoom * 100)}%
        </button>
        <button title="放大" onClick={() => scale(clamp(zoom + 0.2, 0.4, 4))}>
          <Plus size={16} />
        </button>
      </div>
      <div
        className={'view ' + mode}
        ref={view}
        onWheel={(e) => {
          if (e.ctrlKey) scale(clamp(zoom - e.deltaY * 0.002, 0.4, 4))
        }}
      >
        <div
          className="paper"
          onDoubleClick={() => {
            if (get().selected && p.panels.some((s) => s.id === get().selected)) set({ tab: '属性' })
          }}
        >
          <Board
            key={p.id}
            p={p}
            scale={fit * zoom}
            mode={mode}
            selected={selected}
            pick={(id) => set({ selected: id })}
            edit={edit}
            box={box}
            setBox={(box) => set({ box })}
            open={() => modal('编辑文字')}
            hiddenText={hide}
          />
        </div>
      </div>
      <LayerBar />
      <div className="bottom row">
        <button title="上一页" disabled={index === 0} onClick={() => go(index - 1)}>
          <ChevronLeft size={16} />
        </button>
        {index + 1} / {d.pages.length}
        <button title="下一页" disabled={index === d.pages.length - 1} onClick={() => go(index + 1)}>
          <ChevronRight size={16} />
        </button>
        <span className="grow" />
        <small className={warnings.length ? 'warn' : ''} title={warnings.join('\n')}>
          {mode === 'mask'
            ? '拖出矩形后在助手中输入修改要求'
            : warnings.length
              ? warnings[0]
              : p.sample
                ? '内置矢量示例'
                : '1024 × 1536'}
        </small>
        <span className="grow" />
        <button className="outlined" onClick={() => draw(p.id)}>
          <Paintbrush size={15} />
          绘制本页
        </button>
      </div>
    </main>
  )
}
