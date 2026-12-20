import { useStudio, get, toast } from '../studio/store'
import { useState } from 'react'
import { checkPage } from '../../shared/story/story.mjs'
import { publish } from './publish'
import { edit } from '../studio/document'
import { api } from '../studio/api'

export function Output() {
  const { d, index } = useStudio(),
    [ratio, scale] = useState(1),
    [hide, toggle] = useState(false),
    [busy, status] = useState('')
  const issues = d.pages.flatMap((p, i) => checkPage(d, p).map((m) => '第 ' + (i + 1) + ' 页 · ' + m))
  return (
    <>
      <p>单页按当前画布输出，整书按页面排列顺序输出。工程包保存当前版本和关联素材。</p>
      <label>
        输出分辨率
        <select value={ratio} onChange={(e) => scale(+e.target.value)}>
          <option value={1}>1024 × 1536</option>
          <option value={2}>2048 × 3072 · 画布重采样</option>
        </select>
      </label>
      <label>
        <input type="checkbox" checked={hide} onChange={(e) => toggle(e.target.checked)} />
        隐藏文字和气泡
      </label>
      {!!issues.length && <pre className="warn">{issues.join('\n')}</pre>}
      <div className="grid">
        {['png', 'jpg', 'pdf', 'cbz', 'zip', 'huaxu'].map((f, i) => (
          <button
            key={f}
            disabled={!!busy}
            onClick={async () => {
              try {
                status('准备导出')
                if (await publish(d, index, f, ratio, hide, status)) toast('已保存到所选目录')
              } finally {
                status('')
              }
            }}
          >
            {i < 2 ? '单页 ' : i < 5 ? '整书 ' : '工程 '}
            {f.toUpperCase()}
          </button>
        ))}
      </div>
      {d.il && (
        <section>
          <h3>
            原尺寸校对 · {d.pages.filter((p) => p.proof).length} / {d.pages.length} 页
          </h3>
          <p>
            依次选择模型直出和同尺寸原稿
            PNG。工程保存模型图和逐像素差值。校正版依赖这些差值，可无损恢复原稿。两种导出均使用校对时的快照，不包含后续画布修改。
          </p>
          <button
            disabled={!!busy}
            onClick={async () => {
              try {
                const pid = d.pages[index].id,
                  proof = await api.attachProof(d.pages[index].proof?.number ?? index + 1)
                if (proof && get().d.pages[get().index].id === pid)
                  edit('设置原尺寸校对', (_, p) => {
                    p.proof = proof
                  })
              } catch (e) {
                toast(e)
              }
            }}
          >
            {d.pages[index].proof ? '重新关联本页 PNG' : '关联本页 PNG'}
          </button>
          {d.pages[index].proof && (
            <p>
              当前记录 · {d.pages[index].proof?.width} × {d.pages[index].proof?.height} ·{' '}
              {d.pages[index].proof?.delta ? '已保存差值' : '保留原稿附页'}
            </p>
          )}
          {d.pages.every((p) => p.proof) && (
            <div className="row">
              {[false, true].map((corrected) => (
                <button
                  key={String(corrected)}
                  disabled={!!busy}
                  onClick={async () => {
                    try {
                      status('正在校验原尺寸文件')
                      if (await api.exportProof(d, corrected)) toast('已导出原尺寸 CBZ')
                    } catch (e) {
                      toast(e)
                    } finally {
                      status('')
                    }
                  }}
                >
                  {corrected ? '原稿校正 CBZ' : '模型直出 CBZ'}
                </button>
              ))}
            </div>
          )}
        </section>
      )}
      <p>{busy}</p>
    </>
  )
}
