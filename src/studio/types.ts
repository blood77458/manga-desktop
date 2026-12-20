import type { Character, Lora, Prop } from '../../shared/models/entities'
export type { Character, Lora, Prop } from '../../shared/models/entities'
import type { page, bubble, book } from '../../shared/story/story.mjs'

type Wardrobe = { outfits?: { character: string; prop: string }[] }

export type Panel = Wardrobe &
  ReturnType<typeof page>['panels'][number] & {
    duo?: { split: number; sides: { character: string; prompt: string }[] }
    ilSeed?: number
    negative?: string
  }

export type Line = ReturnType<typeof bubble> & { vertical?: boolean }

export type Page = Wardrobe &
  Omit<ReturnType<typeof page>, 'dialogue' | 'panels'> & {
    panels: Panel[]
    dialogue: Line[]
    sample?: boolean
    proof?: { base: string; delta: string; number: number; width: number; height: number; hash: string }
  }

export type Asset = { id: string; name: string }

export type Chat = { role: string; text: string; pageId?: string }

export type ArtStyle = {
  id: string
  name: string
  images: string[]
  parts: string[]
  enabled: boolean[]
  visual: boolean
  strength: number
}

export type Book = Wardrobe &
  Omit<ReturnType<typeof book>, 'pages' | 'cast' | 'assets' | 'messages'> & {
    pages: Page[]
    props?: Prop[]
    mossLoras?: Lora[]
    mossRedraw?: number
    savedIL?: {
      checkpoint: string
      artist: Lora
      styles?: Lora[]
      negative: string
      strength: number
      retainInk?: boolean
    }
    il?: {
      checkpoint: string
      artist: Lora
      styles?: Lora[]
      negative: string
      strength: number
      retainInk?: boolean
    }
    cast: Character[]
    assets: Asset[]
    messages: Chat[]
    applied?: string[]
    artStyle?: ArtStyle
  }

export type Edit = (label: string, fn: (d: Book, p: Page) => void) => void

export type Job = {
  mossLoras?: Lora[]
  post?: unknown
  il?: unknown
  detail?: boolean
  preview?: boolean
  images?: string[]
  model?: string
  id: string
  kind: string
  book: string
  pid: string
  label: string
  state: string
  phase: string
  fraction: number
  eta: number
  result: any
  error: string
  snapshot: string
  instruction: string
  seed: number
  attempt: number
  source: string
  box: number[]
  input: any
  character?: string
  created: number
}

export type Model = {
  key: string
  repo: string
  total: number
  have: number
  ready: boolean
  engine: boolean
  error: string
}

export type Models = { languageId: string; free: number; root: string; busy: any; items: Model[] }
