import { set, get, modal, toast } from '../studio/store'
import { api } from '../studio/api'

export async function refresh() {
  set({ models: await api.models() })
}

export function ready(key: string) {
  if (!get().models?.items.find((m) => m.key === key && m.ready && m.engine)) {
    modal('模型中心')
    toast('请先准备' + (key === 'moss' ? '绘图' : '语言与视觉') + '模型。当前工程已保留。')
    return false
  }
  return true
}
