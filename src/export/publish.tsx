import { type Page, type Book } from '../studio/types'
import { createRoot } from 'react-dom/client'
import { createRef } from 'react'
import type Konva from 'konva'
import { flushSync } from 'react-dom'
import { Board } from '../canvas/Board'
import { api } from '../studio/api'
import { zipSync } from 'fflate'

export async function raster(p: Page, format: string, ratio: number, hide: boolean) {
  const host = document.createElement('div')
  host.style.cssText = 'position:fixed;left:-5000px;top:0'
  document.body.append(host)
  const root = createRoot(host),
    ref = createRef<Konva.Stage>()
  try {
    flushSync(() => root.render(<Board p={p} stageRef={ref} scale={1} hiddenText={hide} />))
    const stage = ref.current!
    if (p.art) {
      let tries = 0
      while (!stage.findOne('Image')) {
        if (++tries > 200) throw Error('原图不可读，已停止导出')
        await new Promise((r) => setTimeout(r, 35))
      }
    }
    stage.draw()
    const canvas = stage.toCanvas({ pixelRatio: ratio })
    const blob = await new Promise<Blob | null>((r) =>
      canvas.toBlob(r, format === 'jpg' ? 'image/jpeg' : 'image/png', 0.96),
    )
    if (!blob) throw Error('无法编码页面')
    return new Uint8Array(await blob.arrayBuffer())
  } finally {
    root.unmount()
    host.remove()
  }
}

export async function publish(
  d: Book,
  index: number,
  format: string,
  ratio: number,
  hide: boolean,
  progress: (s: string) => void,
) {
  if (format === 'huaxu') return api.backup(d)
  if (['jpg', 'png'].includes(format))
    return api.exportFile(
      d.title + '-' + (index + 1),
      format,
      await raster(d.pages[index], format, ratio, hide),
    )
  const files: Record<string, Uint8Array> = {}
  const pdf =
    format === 'pdf'
      ? new (await import('jspdf')).jsPDF({ unit: 'pt', format: [512, 768], compress: true })
      : null
  for (const [i, p] of d.pages.entries()) {
    progress('正在导出 ' + (i + 1) + ' / ' + d.pages.length)
    const bytes = await raster(p, 'png', ratio, hide)
    if (pdf) {
      if (i) pdf.addPage()
      pdf.addImage(bytes, 'PNG', 0, 0, 512, 768)
    } else files[String(i + 1).padStart(3, '0') + '.png'] = bytes
  }
  return api.exportFile(
    d.title,
    format,
    pdf ? new Uint8Array(pdf.output('arraybuffer')) : zipSync(files, { level: 0 }),
  )
}
