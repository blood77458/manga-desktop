import { useState, useEffect, useRef } from 'react'
import { imageURL } from '../studio/api'
import { type Panel, type Edit, type Line, type Page } from '../studio/types'
import { clamp } from '../ui/clamp'
import {
  Group,
  Rect,
  Image as Picture,
  Line as Path,
  Text,
  Ellipse,
  Circle,
  Stage,
  Layer,
} from 'react-konva'
import Konva from 'konva'

const W = 1024,
  H = 1536

export function useImage(id: string) {
  const [img, set] = useState<HTMLImageElement>()
  useEffect(() => {
    set(undefined)
    if (!id) return
    const im = new Image()
    im.crossOrigin = 'anonymous'
    im.onload = () => set(im)
    im.src = imageURL(id)
    return () => {
      im.onload = null
    }
  }, [id])
  return img
}

function vertices(w: number, h: number, a: number) {
  return [Math.max(0, a), 0, w + Math.min(0, a), 0, w - Math.max(a, 0), h, -Math.min(a, 0), h]
}

function Frame({
  s,
  img,
  sel,
  pick,
  edit,
  active,
}: {
  s: Panel
  img?: HTMLImageElement
  sel: boolean
  pick: (id: string) => void
  edit: Edit
  active: boolean
}) {
  const [x, y, r, b] = s.box,
    w = r - x,
    h = b - y
  const pts = vertices(w, h, s.slant)
  const save = (box: number[]) =>
    edit('调整画格', (_, p) => {
      const panel = p.panels.find((o) => o.id === s.id)!
      const dx = box[0] - panel.box[0],
        dy = box[1] - panel.box[1]
      for (const line of p.dialogue.filter((t) => t.panelId === s.id && !t.locked)) {
        line.x = clamp(line.x + dx, 0, W - line.w)
        line.y = clamp(line.y + dy, 0, H - line.h)
        line.tailX = clamp(line.tailX + dx, 0, W)
        line.tailY = clamp(line.tailY + dy, 0, H)
      }
      panel.box = box
    })
  return (
    <Group
      x={x}
      y={y}
      draggable={sel && !s.locked && active}
      onMouseDown={() => pick(s.id)}
      onDragEnd={(e) => {
        if (e.target !== e.currentTarget) return
        const l = clamp(Math.round(e.target.x()), 0, W - w),
          t = clamp(Math.round(e.target.y()), 0, H - h)
        e.target.position({ x: l, y: t })
        save([l, t, l + w, t + h])
      }}
    >
      <Group
        clipFunc={(ctx) => {
          ctx.beginPath()
          ctx.moveTo(pts[0], 0)
          for (let i = 2; i < 8; i += 2) ctx.lineTo(pts[i], pts[i + 1])
          ctx.closePath()
        }}
      >
        <Rect width={w} height={h} fill="#edf1ef" />
        {img ? (
          <Picture image={img} x={-x} y={-y} width={W} height={H} />
        ) : (
          <>
            <Path points={[0, 0, w, h]} stroke="#d8e0de" strokeWidth={3} />
            <Path points={[0, h, w, 0]} stroke="#d8e0de" strokeWidth={3} />
            <Text
              text={s.description}
              width={w - 40}
              x={20}
              y={h * 0.44}
              align="center"
              fontSize={26}
              fill="#526762"
            />
          </>
        )}
        {s.effect === '速度线' &&
          Array.from({ length: 40 }, (_, i) => (
            <Path
              key={i}
              points={[0, (i * h) / 40, w * (0.08 + (0.3 * (i % 7)) / 7), (i * h) / 40 - 23]}
              stroke="#121d2d"
              strokeWidth={(i % 4) + 1}
            />
          ))}
        {s.effect === '集中线' &&
          Array.from({ length: 90 }, (_, i) => (
            <Path
              key={i}
              points={[
                w / 2 + Math.cos(i) * w,
                h / 2 + Math.sin(i) * h,
                w / 2 + Math.cos(i) * w * (0.29 + (i % 4) * 0.04),
                h / 2 + Math.sin(i) * h * (0.3 + (i % 5) * 0.03),
              ]}
              stroke="#14202b"
              strokeWidth={3}
            />
          ))}
      </Group>
      <Path points={pts} closed stroke="#121b22" strokeWidth={4} listening={false} />
      {sel && (
        <>
          <Rect width={w} height={h} stroke="#20ba8f" strokeWidth={6} listening={false} />
          {!s.locked && (
            <Rect
              x={w - 14}
              y={h - 14}
              width={28}
              height={28}
              fill="#168269"
              stroke="white"
              strokeWidth={3}
              draggable
              onDragEnd={(e) => {
                e.cancelBubble = true
                const nr = clamp(Math.round(x + e.target.x() + 14), x + 100, W),
                  nb = clamp(Math.round(y + e.target.y() + 14), y + 100, H)
                e.target.position({ x: nr - x - 14, y: nb - y - 14 })
                save([x, y, nr, nb])
              }}
            />
          )}
        </>
      )}
    </Group>
  )
}

function Balloon({
  t,
  sel,
  pick,
  edit,
  active,
  open,
}: {
  t: Line
  sel: boolean
  pick: (id: string) => void
  edit: Edit
  active: boolean
  open: () => void
}) {
  const { w, h, x, y } = t
  const save = (patch: Partial<Line>) =>
    edit('调整文字', (_, p) =>
      Object.assign(
        p.dialogue.find((o) => o.id === t.id)!,
        patch,
      ),
    )
  const speech = t.kind === '对白',
    fx = t.kind === '音效'
  return (
    <Group
      x={x}
      y={y}
      onMouseDown={(e) => {
        e.cancelBubble = true
        pick(t.id)
      }}
      onDblClick={open}
      draggable={active && !t.locked}
      onDragEnd={(e) => {
        if (e.currentTarget !== e.target) return
        const a = clamp(Math.round(e.target.x()), 0, W - w),
          b = clamp(Math.round(e.target.y()), 0, H - h)
        e.target.position({ x: a, y: b })
        save({ x: a, y: b })
      }}
    >
      {speech ? (
        <>
          <Ellipse
            x={w / 2}
            y={h / 2}
            radiusX={w / 2}
            radiusY={h / 2}
            fill="white"
            stroke="#101822"
            strokeWidth={3}
          />
          <Path
            points={[w * 0.37, h * 0.72, t.tailX - x, t.tailY - y, w * 0.56, h * 0.72]}
            fill="white"
            stroke="#101822"
            strokeWidth={3}
            closed
          />
          <Ellipse x={w / 2} y={h / 2} radiusX={w / 2 - 3} radiusY={h / 2 - 3} fill="white" />
        </>
      ) : (
        !fx && <Rect width={w} height={h} fill="#fffef8" stroke="#131f28" strokeWidth={4} />
      )}
      {t.vertical ? (
        t.text.split('\n').map((col, i, cols) => (
          <Text
            key={i}
            x={w / 2 + (cols.length / 2 - i - 0.5) * t.size * 1.18 - t.size * 0.6}
            width={t.size * 1.2}
            height={h}
            align="center"
            verticalAlign="middle"
            fontFamily="Microsoft YaHei"
            fontSize={t.size}
            lineHeight={1.08}
            fill="#111"
            text={Array.from(col)
              .map((c) => (c === '…' ? '︙' : c))
              .join('\n')}
            wrap="none"
            listening={false}
          />
        ))
      ) : (
        <Text
          width={w}
          height={h}
          padding={speech ? 18 : 10}
          align="center"
          verticalAlign="middle"
          fontFamily="Microsoft YaHei"
          lineHeight={1.2}
          fontStyle={fx ? 'bold italic' : 'normal'}
          fontSize={t.size}
          text={t.text}
          wrap="char"
          fill="#172331"
          stroke={fx ? 'white' : undefined}
          fillAfterStrokeEnabled
          strokeWidth={6}
        />
      )}
      {sel && (
        <>
          <Rect width={w} height={h} stroke="#20ad8a" dash={[10, 6]} strokeWidth={4} listening={false} />
          {!t.locked && (
            <>
              <Rect
                draggable
                x={w - 12}
                y={h - 12}
                width={24}
                height={24}
                fill="#14775c"
                onDragEnd={(e) => {
                  e.cancelBubble = true
                  const nw = clamp(Math.round(e.target.x() + 12), 50, W - x),
                    nh = clamp(Math.round(e.target.y() + 12), 50, H - y)
                  e.target.position({ x: nw - 12, y: nh - 12 })
                  save({ w: nw, h: nh })
                }}
              />
              {speech && (
                <Circle
                  draggable
                  x={t.tailX - x}
                  y={t.tailY - y}
                  radius={13}
                  fill="#167864"
                  stroke="white"
                  strokeWidth={3}
                  onDragEnd={(e) => {
                    e.cancelBubble = true
                    save({
                      tailX: clamp(Math.round(e.target.x() + x), 0, W),
                      tailY: clamp(Math.round(e.target.y() + y), 0, H),
                    })
                  }}
                />
              )}
            </>
          )}
        </>
      )}
    </Group>
  )
}

type Props = {
  p: Page
  scale: number
  selected?: string
  pick?: (id: string) => void
  edit?: Edit
  mode?: string
  box?: number[]
  setBox?: (b: number[]) => void
  open?: () => void
  stageRef?: React.RefObject<Konva.Stage | null>
  hiddenText?: boolean
}

export function Board({
  p,
  scale,
  selected = '',
  pick = () => {},
  edit = () => {},
  mode = 'preview',
  box = [],
  setBox = () => {},
  open = () => {},
  stageRef,
  hiddenText = false,
}: Props) {
  const img = useImage(p.art),
    start = useRef<number[]>([])
  const point = (e: Konva.KonvaEventObject<MouseEvent>) => {
    const pt = e.target.getStage()!.getPointerPosition()!
    return [clamp(Math.round(pt.x / scale), 0, W), clamp(Math.round(pt.y / scale), 0, H)]
  }
  return (
    <Stage
      ref={stageRef}
      width={W * scale}
      height={H * scale}
      scaleX={scale}
      scaleY={scale}
      onMouseDown={(e) => {
        if (mode === 'mask') {
          start.current = point(e)
          setBox([])
        }
      }}
      onMouseMove={(e) => {
        if (mode === 'mask' && start.current.length && e.evt.buttons === 1) {
          const [x, y] = start.current,
            [a, b] = point(e)
          setBox([Math.min(x, a), Math.min(y, b), Math.max(x, a), Math.max(y, b)])
        }
      }}
      onMouseUp={() => (start.current = [])}
    >
      <Layer listening={mode !== 'preview'}>
        <Rect width={W} height={H} fill="white" onMouseDown={() => pick('')} />
        <Group listening={mode === 'select'}>
          {p.panels.map((s) => (
            <Frame
              key={s.id}
              s={s}
              img={img}
              sel={s.id === selected}
              pick={pick}
              active={mode === 'select'}
              edit={edit}
            />
          ))}
          {!hiddenText &&
            p.dialogue.map((t) => (
              <Balloon
                key={t.id}
                t={t}
                sel={t.id === selected}
                pick={pick}
                edit={edit}
                active={mode === 'select'}
                open={open}
              />
            ))}
        </Group>
        {mode === 'mask' && box.length === 4 && (
          <Rect
            x={box[0]}
            y={box[1]}
            width={box[2] - box[0]}
            height={box[3] - box[1]}
            fill="#13be9d44"
            stroke="#09a383"
            strokeWidth={6}
            dash={[12, 8]}
          />
        )}
      </Layer>
    </Stage>
  )
}
