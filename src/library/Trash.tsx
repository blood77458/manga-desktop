import { useEffect, useState } from 'react'
import { api } from '../studio/api'
import { pendingSave } from '../studio/document'
import { get, set, toast } from '../studio/store'
import { open } from './open'

export async function removeBook(id: string) {
  try {
    await pendingSave()
    await api.trashBook(id)
    const books = await api.list()
    set({ books, jobs: await api.jobs() })
    if (get().d.id === id) await open(books[0].id)
    toast('漫画已移入回收站')
  } catch (e) {
    toast(e)
  }
}

type Deleted = { id: string; title: string; pages: number; deleted: number }
export function Trash() {
  const [rows, list] = useState<Deleted[]>()
  const [target, choose] = useState<Deleted>()
  const [busy, lock] = useState(false)
  useEffect(() => {
    void api.trashedBooks().then(list).catch(toast)
  }, [])
  async function run(b: Deleted, purge = false) {
    lock(true)
    try {
      await pendingSave()
      if (purge) {
        const failed = await api.purgeBook(b.id)
        list(rows?.filter((row) => row.id !== b.id))
        choose(undefined)
        toast(failed ? '漫画已永久删除，部分画稿文件清理失败' : '漫画已永久删除')
      } else {
        await api.restoreBook(b.id)
        set({ jobs: await api.jobs() })
        await open(b.id)
        toast('漫画已恢复')
      }
    } catch (e) {
      toast(e)
    } finally {
      lock(false)
    }
  }
  if (target)
    return (
      <>
        <p>
          永久删除《{target.title}》共 {target.pages} 页？版本历史、任务记录和独占画稿将一并清除，无法撤销。
        </p>
        <div className="row">
          <span className="grow" />
          <button disabled={busy} onClick={() => choose(undefined)}>
            取消
          </button>
          <button className="removeWork" disabled={busy} onClick={() => void run(target, true)}>
            确认永久删除
          </button>
        </div>
      </>
    )
  if (!rows) return <p>正在读取回收站…</p>
  if (!rows.length) return <p>回收站为空</p>
  return (
    <section className="versions">
      {rows.map((b) => (
        <div key={b.id} className="row deletedWork">
          <div className="grow">
            <b>{b.title}</b>
            <small>
              {b.pages} 页 · {new Date(b.deleted).toLocaleString()} 删除
            </small>
          </div>
          <button disabled={busy} onClick={() => void run(b)}>
            恢复并打开
          </button>
          <button disabled={busy} className="removeWork" onClick={() => choose(b)}>
            永久删除
          </button>
        </div>
      ))}
    </section>
  )
}
