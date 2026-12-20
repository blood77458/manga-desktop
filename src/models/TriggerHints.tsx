import { toast } from '../studio/store'
import { type Lora } from '../studio/types'
import { useState, useEffect } from 'react'
import { api } from '../studio/api'

export function TriggerHints({
  layer,
  save,
  moss,
}: {
  moss?: boolean
  layer: Lora
  save: (layer: Lora) => void
}) {
  const [info, setInfo] = useState<{ sources: [string, string[]][]; tags: string[] }>()
  const [busy, setBusy] = useState(false)
  const [message, report] = useState('')
  const [manual, setManual] = useState('')
  async function load(action: string, input = '') {
    setBusy(true)
    report('')
    try {
      const next = await api.ilHints(layer.file, action, input, moss)
      setInfo(next)
      setManual(next.sources.find(([source]: [string]) => source === '本机记忆')?.[1][0] || '')
      if (action === 'remember') report(input ? '已记住此版本的触发词' : '已清除本机记忆')
    } catch (e) {
      report(e instanceof Error ? e.message.split('Error: ').at(-1) || '读取失败' : '读取失败')
    } finally {
      setBusy(false)
    }
  }
  useEffect(() => {
    void load('read')
  }, [])
  const present = new Set(layer.trigger.split(/[,，\n]/).map((s) => s.trim().toLowerCase()))
  function missing(text: string) {
    return text
      .split(/[,，\n]/)
      .map((s) => s.trim())
      .filter((s) => s && !present.has(s.toLowerCase()))
  }
  function append(text: string) {
    const trigger = [layer.trigger, ...missing(text)].filter(Boolean).join(', ')
    if (trigger.length >= 2000) return toast('触发词过长，请精简后再添加')
    save({ ...layer, trigger })
  }
  const sources = info?.sources || []
  return (
    <div className="triggerHints">
      {sources.map(([source, words]) => (
        <div key={source}>
          <small>{source}</small>
          {words.map((word) => (
            <button key={word} disabled={!missing(word).length} onClick={() => append(word)}>
              {missing(word).length ? '＋ ' : '✓ '}
              {word}
            </button>
          ))}
        </div>
      ))}
      {info && !sources.length && <small>未找到明确标注。部分 LoRA 无需触发词。</small>}
      {info && !!info.tags.length && (
        <details>
          <summary>训练高频标签（仅供参考）</summary>
          {info.tags.map((word) => (
            <button key={word} disabled={!missing(word).length} onClick={() => append(word)}>
              {word}
            </button>
          ))}
        </details>
      )}
      <div className="row">
        <button disabled={busy} onClick={() => load('online')}>
          查询 Civitai
        </button>
        <small>{busy ? '读取中…' : '仅发送模型 SHA-256，不上传文件'}</small>
      </div>
      <details>
        <summary>记住作者说明里的触发词</summary>
        <input
          aria-label="本机记忆触发词"
          placeholder="粘贴作者标注的触发词"
          maxLength={1999}
          value={manual}
          onChange={(e) => setManual(e.target.value)}
        />
        <button disabled={busy || !manual.trim()} onClick={() => load('remember', manual.trim())}>
          记住此版本
        </button>
        {sources.some(([s]) => s === '本机记忆') && (
          <button disabled={busy} onClick={() => load('remember')}>
            清除记忆
          </button>
        )}
      </details>
      {message && <p role="status">{message}</p>}
    </div>
  )
}
