import { expand, matches, uniqueLayers, outfits } from './bindings.mjs'
export const maxStyles = 14
export const defaults = {
  checkpoint: 'novaAnimeXL_ilV160.safetensors',
  artist: {
    file: 'hxink.safetensors',
    weight: 0.48,
    trigger: 'hxink, monochrome, greyscale, manga, screentones',
  },
  negative:
    'worst quality, low quality, blurry, text, watermark, bad hands, extra fingers, bad anatomy, nsfw, nude',
  strength: 0,
}
export function validateIL(d) {
  const il = d.il
  if (d.savedIL != null) validateIL({ il: d.savedIL, cast: [] })
  const file = (f) => typeof f === 'string' && /^[^\\/:*?"<>|\x00-\x1f]+\.safetensors$/i.test(f)
  const check = (l) =>
    l &&
    (!l.file || file(l.file)) &&
    typeof l.file === 'string' &&
    typeof l.trigger === 'string' &&
    l.trigger.length < 2000 &&
    Number.isFinite(l.weight) &&
    l.weight >= 0 &&
    l.weight <= 2
  if (
    il != null &&
    (!file(il.checkpoint) ||
      !check(il.artist) ||
      typeof il.negative !== 'string' ||
      il.negative.length > 3000 ||
      (il.retainInk !== undefined && typeof il.retainInk !== 'boolean') ||
      !Number.isFinite(il.strength) ||
      il.strength < 0 ||
      il.strength > 1)
  )
    throw Error('Illustrious 设置无效')
  if (il?.styles !== undefined) {
    if (!Array.isArray(il.styles) || il.styles.length > maxStyles || !il.styles.every(check))
      throw Error('画风 LoRA 参数无效，最多添加 14 个')
    const names = new Set(
      [il.artist, ...d.cast.map((c) => c.lora)]
        .filter((l) => l?.file && l.weight)
        .map((l) => l.file.toLowerCase()),
    )
    for (const l of il.styles) {
      if (!l.file || !l.weight) continue
      const key = l.file.toLowerCase()
      if (names.has(key)) throw Error('请勿重复启用同一个 LoRA · ' + l.file)
      names.add(key)
    }
  }
  if (
    [...(d.props || []), ...d.cast].some((c) => c.mossLora != null && !check(c.mossLora)) ||
    (d.props || []).some((o) => o.lora != null && !check(o.lora))
  )
    throw Error('角色或物品 LoRA 无效')
  const invalidNeg = (v) => v !== undefined && (typeof v !== 'string' || v.length > 2000)
  if (d.cast.some((c) => invalidNeg(c.negative))) throw Error('角色反向提示词无效')
  if (
    d.pages?.some((p) =>
      p.panels?.some(
        (s) =>
          invalidNeg(s.negative) ||
          (s.duo !== undefined &&
            (!s.duo ||
              !Number.isFinite(s.duo.split) ||
              s.duo.split < 0.25 ||
              s.duo.split > 0.75 ||
              !Array.isArray(s.duo.sides) ||
              s.duo.sides.length !== 2 ||
              s.duo.sides.some(
                (side) =>
                  !side ||
                  typeof side.prompt !== 'string' ||
                  side.prompt.length > 2000 ||
                  !d.cast.some((c) => c.id === side.character),
              ) ||
              s.duo.sides[0].character === s.duo.sides[1].character)) ||
          (s.ilSeed !== undefined &&
            (!Number.isSafeInteger(s.ilSeed) || s.ilSeed < 0 || s.ilSeed >= 2147483648)),
      ),
    )
  )
    throw Error('画格种子或反向提示词无效')
  if (d.cast.some((c) => c.lora != null && !check(c.lora))) throw Error('角色 LoRA 无效')
}
/** @param {any} [portrait] @param {number[] | null} [region] */
export function ilPlan(d, p, portrait = null, region = null, instruction = '') {
  if (!d.il) return undefined
  validateIL(d)
  const { checkpoint, artist, negative, strength } = d.il
  const shared = [artist, ...(d.il.styles || [])].filter((l) => l?.file && l.weight > 0)
  const shots = portrait
    ? [
        {
          box: [0, 0, 1024, 1536],
          description:
            'solo, waist up, looking at viewer, gentle smile, soft round face, bright expressive eyes, small mouth, white background, fully clothed',
        },
      ]
    : region
      ? [
          {
            box: region,
            description: p.panels
              .filter(
                (s) =>
                  s.box[0] < region[2] &&
                  s.box[2] > region[0] &&
                  s.box[1] < region[3] &&
                  s.box[3] > region[1],
              )
              .map((s) => s.description)
              .join(', '),
          },
        ]
      : p.panels
  instruction = expand(d, instruction)
  const scene = expand(d, p.scene)
  const frames = shots.map((s) => {
    s = { ...s, description: expand(d, s.description) }
    const worn = portrait
      ? []
      : region
        ? p.panels
            .filter(
              (t) =>
                t.box[0] < region[2] &&
                t.box[2] > region[0] &&
                t.box[1] < region[3] &&
                t.box[3] > region[1],
            )
            .flatMap((t) => outfits(d, p, t))
        : outfits(d, p, s)
    const props = portrait ? [] : matches(d.props || [], [s.description, scene, instruction].join(' '))
    const common = uniqueLayers([...shared, ...props.map((o) => o.lora)])
    const details = props.map((o) => o.look)
    if (s.duo && !strength && !portrait && !region) {
      const layers = common
      const prompt = [
        ...layers.map((l) => l.trigger),
        ...details,
        s.description,
        scene,
        d.custom,
        instruction,
      ]
        .filter(Boolean)
        .join(', ')
      const regions = s.duo.sides.map((side) => {
        const c = d.cast.find((c) => c.id === side.character)
        const active = c.lora?.file && c.lora.weight
        const pose = expand(d, side.prompt)
        const clothes = worn.filter((w) => w.character === c).map((w) => w.prop)
        const items = [...new Set([...matches(d.props || [], pose), ...clothes])].filter(
          (o) => !props.includes(o),
        )
        return {
          layers: uniqueLayers([...layers, c.lora, ...items.map((o) => o.lora)]),
          prompt: [
            prompt,
            active && c.lora.trigger,
            c.look,
            c.variant,
            pose,
            ...clothes.map((o) => 'wearing ' + o.name),
            ...items.flatMap((o) => [o.look, o.lora?.weight && o.lora.file && o.lora.trigger]),
          ]
            .filter(Boolean)
            .join(', '),
          exclude: c.negative || '',
        }
      })
      return {
        box: s.box,
        prompt,
        layers,
        regions,
        split: s.duo.split,
        exclude: s.negative || '',
        ...(s.ilSeed !== undefined ? { seed: s.ilSeed } : {}),
      }
    }
    const cast = portrait
      ? [portrait]
      : [
          ...new Set([
            ...matches(d.cast, [s.description, instruction].join(' ')),
            ...worn.map((w) => w.character),
          ]),
        ]
    const layers = uniqueLayers([...common, ...cast.map((c) => c.lora), ...worn.map((w) => w.prop.lora)])
    let desc = s.description
    for (const c of cast)
      if (c.look || c.variant || (c.lora?.weight && c.lora.file)) desc = desc.replaceAll(c.name, '')
    const prompt = [
      ...layers.map((l) => l.trigger),
      ...cast.map((c) => [c.look, c.variant].join(', ')),
      ...worn.map((w) => w.character.name + ' wearing ' + w.prop.name + ', ' + w.prop.look),
      instruction,
      desc,
      ...details,
      !portrait && scene,
      d.custom,
      'masterpiece, best quality',
    ]
      .filter(Boolean)
      .join(', ')
    const exclude = [cast.length === 1 && cast[0].negative, s.negative].filter(Boolean).join(', ')
    return {
      box: s.box,
      prompt,
      layers,
      ...(exclude ? { exclude } : {}),
      ...(s.ilSeed !== undefined ? { seed: s.ilSeed } : {}),
    }
  })
  return {
    checkpoint,
    negative: portrait
      ? negative +
        ', reference sheet, multiple views, multiple girls, panel layout, character sheet, signature, speech bubble, text, letters'
      : negative,
    ...(!portrait && d.il.retainInk && (region || strength) ? { retainInk: true } : {}),
    strength: region ? strength || 0.55 : portrait ? 0 : strength,
    frames,
  }
}
export function mossLayers(d) {
  const layers = d.mossLoras ?? []
  if (
    !Array.isArray(layers) ||
    layers.length > 16 ||
    layers.some(
      (l) =>
        !l ||
        typeof l.file !== 'string' ||
        !/^[^\\/:*?"<>|\x00-\x1f]+\.safetensors$/i.test(l.file) ||
        !Number.isFinite(l.weight) ||
        l.weight < 0 ||
        l.weight > 2 ||
        typeof l.trigger !== 'string' ||
        l.trigger.length >= 2000,
    )
  )
    throw Error('MOSS LoRA 参数无效')
  if (new Set(layers.map((l) => l.file.toLowerCase())).size !== layers.length)
    throw Error('请勿重复选择 MOSS LoRA')
  return layers.filter((l) => l.weight > 0)
}
export function secondPass(d, p) {
  if (d.il || !d.mossRedraw) return undefined
  const settings = d.savedIL || defaults
  return ilPlan({ ...d, il: { ...settings, strength: d.mossRedraw } }, p)
}
