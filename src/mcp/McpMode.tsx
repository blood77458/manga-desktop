import { toast } from '../studio/store'
import { useState, useEffect } from 'react'
import { api } from '../studio/api'

export function McpMode() {
  const [state, update] = useState<{ mode: string; error: string }>()
  useEffect(() => {
    void api.mcpMode().then(update).catch(toast)
  }, [])
  return (
    <section>
      <label>
        本地 MCP
        <select
          aria-label="本地 MCP"
          disabled={!state}
          value={state?.mode || 'off'}
          onChange={(e) => api.mcpMode(e.target.value).then(update).catch(toast)}
        >
          <option value="off">关闭</option>
          <option value="read">只读</option>
          <option value="write">读写当前作品</option>
        </select>
      </label>
      <small>
        启用后，本机客户端可以读取作品、底图和任务。读写模式还允许修改当前作品的分镜、服装和提交绘制。
      </small>
      {state?.error && <p className="warn">{state.error}</p>}
    </section>
  )
}
