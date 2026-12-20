import { type Job } from '../studio/types'
import { api, imageURL } from '../studio/api'
import { Play, Pause, X } from 'lucide-react'
import { emptyActionReply } from '../../shared/assistant/agent.mjs'
import { applyCandidate } from './results'
import { modal, toast } from '../studio/store'

export function Task({ job: j }: { job: Job }) {
  const state: Record<string, string> = {
    waiting: '排队中',
    running: '执行中',
    failed: '失败',
    done: '完成',
    saved: '已归档',
    paused: '已暂停',
    cancelled: '已取消',
  }
  const phase: Record<string, string> = {
    text_encoder: '编码',
    dit_load: '载入画笔',
    denoise: '绘制',
    decode: '解码',
  }
  const ctrl = (v: string) => api.control(j.id, v)
  return (
    <div className="task">
      <div className="row">
        <strong>{j.label}</strong>
        <span className="grow" />
        <small>{state[j.state]}</small>
        {['paused', 'failed', 'cancelled'].includes(j.state) && (
          <button title="继续或重试" onClick={() => ctrl('resume')}>
            <Play size={14} />
          </button>
        )}
        {['running', 'waiting'].includes(j.state) && (
          <button title="暂停" onClick={() => ctrl('pause')}>
            <Pause size={14} />
          </button>
        )}
        {['running', 'waiting', 'paused'].includes(j.state) && (
          <button title="取消" onClick={() => ctrl('cancel')}>
            <X size={14} />
          </button>
        )}
      </div>
      {j.state === 'running' && (
        <>
          <progress value={j.fraction ?? undefined} max={1} />
          <small>
            {phase[j.phase] || j.phase} {j.eta ? ' · 约 ' + Math.ceil(j.eta) + ' 秒' : ''}
          </small>
        </>
      )}
      {j.state === 'failed' && <p className="warn">{j.error}</p>}
      {j.result && (
        <details>
          <summary>结果与输入记录</summary>
          {j.model && <small>模型 · {j.model}</small>}
          {j.result.art && (
            <div className="compare">
              {j.source && (
                <div>
                  <small>原图</small>
                  <img className="mini" src={imageURL(j.source)} />
                </div>
              )}
              <div>
                <small>候选</small>
                <img className="mini" src={imageURL(j.result.art)} />
              </div>
            </div>
          )}
          {j.instruction && <p>要求 · {j.instruction}</p>}
          <p>
            {j.kind === 'agent' && !j.result.actions?.length
              ? emptyActionReply(j.result.reply)
              : j.result.reply || '种子 ' + j.seed}
          </p>
          <pre>
            {JSON.stringify(
              (j.kind === 'draw' && !j.il
                ? { mossLoras: j.mossLoras || [], input: j.input, post: j.post }
                : j.il) ||
                j.input ||
                j.result.parts ||
                j.result.actions ||
                j.result.issues,
              null,
              2,
            )}
          </pre>
          {j.kind !== 'review' &&
            j.kind !== 'style' &&
            !j.preview &&
            (j.kind !== 'agent' || !!j.result.actions?.length) && (
              <button
                onClick={() => {
                  try {
                    applyCandidate(j)
                    modal()
                  } catch (e) {
                    toast(e)
                  }
                }}
              >
                应用到当前版本
              </button>
            )}
        </details>
      )}
    </div>
  )
}
