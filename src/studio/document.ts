import { set, get, toast } from './store'
import { type Book, type Edit } from './types'
import { api } from './api'
import { validate } from '../../shared/story/story.mjs'

let chain = Promise.resolve()
let revision = 0

export function pendingSave() {
  return chain
}

export function save(d: Book, label: string) {
  const n = ++revision
  set({ saved: '保存中' })
  chain = chain
    .catch(() => {})
    .then(async () => {
      try {
        await api.save(d, label)
        if (n === revision) set({ saved: '已保存', books: await api.list() })
      } catch (e) {
        set({ saved: '保存失败' })
        toast(e)
        throw e
      }
    })
  return chain
}

export function go(index: number) {
  set({ index, selected: '', mode: 'select', box: [] })
}

export function change(d: Book, label: string) {
  const s = get()
  validate(d)
  set({ d, past: [...s.past.slice(-78), s.d], future: [], index: Math.min(d.pages.length - 1, s.index) })
  void save(d, label)
}

export const edit: Edit = (label, fn) => {
  try {
    const { d, index } = get(),
      next = structuredClone(d)
    fn(next, next.pages[index])
    change(next, label)
  } catch (e) {
    toast(e)
  }
}

export function undo(redo = false) {
  const { d, past, future, index } = get(),
    next = (redo ? future : past).at(-1)
  if (!next) return
  set({
    d: next,
    past: redo ? [...past, d] : past.slice(0, -1),
    future: redo ? future.slice(0, -1) : [...future, d],
  })
  go(Math.min(index, next.pages.length - 1))
  void save(next, redo ? '重做' : '撤销')
}
