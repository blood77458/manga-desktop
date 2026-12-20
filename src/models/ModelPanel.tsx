import { useStudio, set, toast } from '../studio/store'
import { useState, useEffect } from 'react'
import { refresh } from './status'
import { api } from '../studio/api'

import { Download } from 'lucide-react'

export function ModelPanel() {
  const { models: m } = useStudio(),
    [info, setInfo] = useState('')
  useEffect(() => {
    const timer = setInterval(refresh, 900)
    void api
      .diagnose()
      .then(setInfo)
      .catch((e) => setInfo(String(e)))
    return () => clearInterval(timer)
  }, [])
  return (
    <>
      <pre>{info || '正在检查本机引擎…'}</pre>
      <p>
        安装包已包含推理引擎。当前组合共 {(m.items.reduce((n, i) => n + i.total, 0) / 1e9).toFixed(2)}{' '}
        GB，仅点击下载后联网获取。校验完成后可离线创作。
      </p>
      <label>
        编剧与视觉模型
        <select
          aria-label="编剧与视觉模型"
          value={m.languageId}
          disabled={!!m.busy}
          onChange={async (e) => {
            try {
              set({ models: await api.selectLanguage(e.target.value) })
            } catch (err) {
              toast(err)
            }
          }}
        >
          <option value="heretic">Heretic 2.1 · Qwen3-VL 4B · BF16（本地）</option>
          <option value="felldude">Felldude · Qwen3-VL 4B Uncensored · Q8_0</option>
          <option value="huihui">Huihui · Qwen3-VL 4B Abliterated · Q4_K_M</option>
          <option value="original">原版 · Qwen3-VL 4B Instruct · Q4_K_M</option>
        </select>
      </label>
      <pre>{m.root}</pre>
      {m.languageId === 'heretic' && (
        <p>Heretic 2.1 仅从模型目录下的 llama-heretic-bf16 文件夹加载，请在更换目录后校验本地文件。</p>
      )}
      {m.free < m.items.reduce((n, i) => n + i.total - i.have, 0) + 536870912 && (
        <p className="warn">当前磁盘空间不足，请先切换目录。</p>
      )}
      <div className="row">
        <button
          className="primary"
          disabled={!!m.busy || m.items.every((i) => i.ready) || m.items.some((i) => !i.engine)}
          onClick={() => api.install('all', false)}
        >
          一键准备全部模型
        </button>
        <span className="grow" />
        <small>可用 {(m.free / 1e9).toFixed(1)} GB</small>
      </div>
      {m.items.map((i) => {
        const busy = m.busy?.key === i.key,
          n = busy ? m.busy.done : i.have
        return (
          <section key={i.key}>
            <div className="row">
              <b>{i.key === 'moss' ? '漫画绘制与局部重绘' : '编剧、对话与视觉检查'}</b>
              <span className="grow" />
              <small>{!i.engine ? '引擎缺失' : i.ready ? '校验通过' : '待准备'}</small>
            </div>
            <button onClick={() => api.pathSettings('openModel', i.key).catch(toast)}>
              打开所在文件夹
            </button>
            <p>
              {i.repo} · {(i.total / 1e9).toFixed(2)} GB
            </p>
            <progress max={i.total} value={n} />
            <p>
              {busy ? m.busy.file : (n / 1e9).toFixed(2) + ' GB'} {i.error}
            </p>
            <div className="row">
              {busy ? (
                <button onClick={() => api.pause()}>暂停</button>
              ) : (
                <>
                  <button disabled={!!m.busy} onClick={() => api.install(i.key, true)}>
                    校验本地文件
                  </button>
                  {!(i.key === 'llama' && m.languageId === 'heretic') && (
                    <button
                      className="primary"
                      disabled={!!m.busy || !i.engine || i.ready}
                      onClick={() => api.install(i.key, false)}
                    >
                      <Download size={15} />
                      {i.have ? '继续下载或修复' : '下载模型'}
                    </button>
                  )}
                </>
              )}
            </div>
          </section>
        )
      })}
      <p>更改存储位置请切换到「模型路径」。离线导入后请选择对应版本并校验本地文件。</p>
      <button onClick={() => api.folder()}>打开工程数据目录</button>
    </>
  )
}
