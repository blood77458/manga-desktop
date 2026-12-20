import { pendingSave } from '../studio/document'
import { api } from '../studio/api'
import { set } from '../studio/store'
import { consume } from '../tasks/results'

export async function open(id: string) {
  await pendingSave()
  const d = await api.open(id)
  if (!d) return
  set({
    d,
    books: await api.list(),
    index: 0,
    mode: 'select',
    selected: '',
    box: [],
    past: [],
    future: [],
    dialog: '',
    saved: '已保存',
  })
  await consume()
}
