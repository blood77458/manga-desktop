import { api } from '../studio/api'
import { set, toast } from '../studio/store'
import { refresh } from '../models/status'
import { type Job } from '../studio/types'
import { consume } from '../tasks/results'
import { pendingSave } from '../studio/document'
import { open } from '../library/open'
import { mcpRequest } from '../mcp/request'

export async function init() {
  const books = await api.list()
  set({ jobs: await api.jobs() })
  await refresh()
  api.on('task', (j: Job) => {
    set((s) => ({
      jobs: [...s.jobs.filter((o) => o.id !== j.id), j].sort((a, b) => a.created - b.created),
    }))
    if (j.state === 'done') void consume()
    if (j.state === 'failed') toast(j.error)
  })
  api.on('closing', async () => {
    ;(document.activeElement as HTMLElement)?.blur()
    await pendingSave()
    await api.quit()
  })
  await open(books[0].id)
  api.on('mcp', async ({ id, name, args }) => {
    try {
      const value = await mcpRequest(name, args)
      await api.mcpResult(id, { value })
    } catch (e) {
      await api.mcpResult(id, { error: e instanceof Error ? e.message : String(e) })
    }
  })
}
