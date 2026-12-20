export type Lora = { file: string; weight: number; trigger: string }

export type Prop = { id: string; name: string; alias?: string; look: string; lora?: Lora; mossLora?: Lora }

export type Character = {
  alias?: string
  mossLora?: Lora
  lora?: Lora
  negative?: string
  name: string
  look: string
  variant: string
  ref: string
  id: string
}
