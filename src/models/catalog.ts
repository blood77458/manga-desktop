import { toast } from '../studio/store'
import { useState, useEffect } from 'react'
import { api } from '../studio/api'

import { type Lora } from '../studio/types'

export type Pool = '画风' | '角色' | '物品'

type Catalog = {
  categories: Record<'moss' | 'loras', Record<string, Pool | '待分类'>>
  moss: string[]
  ready: boolean
  checkpoints: string[]
  loras: string[]
  home: string
  runtime: string
  config: string
}

export function useIL(pool: Pool = '画风') {
  const [catalog, changeCatalog] = useState<Catalog>()
  const reload = () => api.ilStatus().then(changeCatalog).catch(toast)
  useEffect(() => {
    void reload()
    const refresh = () => void reload()
    window.addEventListener('il-library', refresh)
    return () => window.removeEventListener('il-library', refresh)
  }, [])
  async function add(kind: string, choose: (f: string) => void) {
    try {
      const f = await api.ilImport(kind, false, pool)
      if (f) {
        window.dispatchEvent(new Event('il-library'))
        choose(f)
      }
    } catch (e) {
      toast(e)
    }
  }
  async function importLibrary() {
    try {
      const result = await api.ilImport('loras', true, pool)
      if (!result) return
      window.dispatchEvent(new Event('il-library'))
      const { files, errors } = result
      const msg = '模型库已收录 ' + files.length + ' 个 LoRA，未更改当前作品。'
      if (errors.length) window.alert([msg, ...errors].join('\n'))
      else toast(msg)
    } catch (e) {
      toast(e)
    }
  }
  const filtered = catalog && {
    ...catalog,
    loras: catalog.loras.filter((f) => catalog.categories.loras[f] === pool),
    moss: catalog.moss.filter((f) => catalog.categories.moss[f] === pool),
  }
  return { catalog: filtered, raw: catalog, add, importLibrary }
}

export function loraPreset(file: string): Lora {
  const tag = file.replace(/\.safetensors$/i, '')
  const presets: Record<string, [string, number]> = {
    'hxshort-face': [
      'hxshort, adult woman, short silver hair, wolf cut, messy hair, long parted bangs, hair between eyes, light eyes, black ribbed turtleneck, gray suit jacket',
      0.68,
    ],
    'hxlong-face': [
      'hxlong, adult woman, long black hair, swept back hair, parted bangs, forehead, sidelocks, half updo, earrings, black choker, black high neck dress, white short jacket',
      0.68,
    ],
    hxink: ['hxink, monochrome, greyscale, manga, screentones', 0.48],
    hxshort: [
      'hxshort, adult woman, short silver hair, wolf cut, messy hair, long parted bangs, hair between eyes, light eyes, black ribbed turtleneck, gray suit jacket',
      0.41,
    ],
    hxlong: [
      'hxlong, adult woman, long black hair, swept back hair, parted bangs, forehead, sidelocks, half updo, earrings, black choker, black high neck dress, white short jacket',
      0.41,
    ],
  }
  const [trigger, weight] = presets[tag] || ['', 0.65]
  return { file, trigger, weight }
}
