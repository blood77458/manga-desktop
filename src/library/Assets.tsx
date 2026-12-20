import { useStudio, modal } from '../studio/store'
import { ImagePlus } from 'lucide-react'
import { api, imageURL } from '../studio/api'
import { edit } from '../studio/document'
import { stamp } from '../../shared/story/story.mjs'
export function Assets() {
  const d = useStudio((s) => s.d)
  return (
    <>
      <button
        onClick={async () => {
          const a = await api.importImage()
          if (a) edit('导入素材', (d) => d.assets.push(a))
        }}
      >
        <ImagePlus size={16} />
        导入图片
      </button>
      {d.assets.map((a, i) => (
        <section key={a.id}>
          <img className="mini" src={imageURL(a.id)} />
          <p>{a.name}</p>
          <div className="row">
            <button
              onClick={async () => {
                const art = await api.asPage(a.id)
                edit('使用素材底图', (d, p) => {
                  p.art = art
                  p.sample = false
                  p.stamp = stamp(d, p)
                })
                modal()
              }}
              title="按页面比例居中裁切"
            >
              设为当前页底图
            </button>
            <button onClick={() => edit('移除素材', (d) => d.assets.splice(i, 1))}>移除</button>
          </div>
        </section>
      ))}
    </>
  )
}
