import { type Book, type Job, type Models } from './types'
import { create } from 'zustand'

type State = {
  d: Book
  index: number
  selected: string
  books: { id: string; title: string; pages: number }[]
  jobs: Job[]
  models: Models
  dialog: string
  confirmation?: { message: string; accept: () => void }
  notice: string
  saved: string
  past: Book[]
  future: Book[]
  box: number[]
  mode: string
  tab: string
}

export const useStudio = create<State>(() => ({
  d: null!,
  books: [],
  index: 0,
  selected: '',
  jobs: [],
  models: null!,
  dialog: '',
  notice: '',
  saved: '',
  past: [],
  future: [],
  box: [],
  mode: 'select',
  tab: '助手',
}))

export const get = useStudio.getState,
  set = useStudio.setState

export const modal = (dialog = '') => set({ dialog, confirmation: undefined })

export function ask(title: string, message: string, accept: () => void) {
  const { d, index } = get()
  set({
    dialog: title,
    confirmation: {
      message,
      accept: () => {
        modal()
        if (get().d !== d || get().index !== index) return toast('页面已变化，请重新操作')
        accept()
      },
    },
  })
}

let timer: number
export function toast(s: unknown) {
  clearTimeout(timer)
  set({ notice: s instanceof Error ? s.message : String(s) })
  timer = window.setTimeout(() => set({ notice: '' }), 5500)
}
