const valid = /^[a-zA-Z0-9_\-\p{Script=Han}]{1,40}$/u
export function entries(d) {
  const rows = [
    ...d.cast.map((item) => ({ item, kind: '角色' })),
    ...(d.props || []).map((item) => ({ item, kind: '物品' })),
  ]
  const used = new Set()
  for (const { item } of rows) {
    if (!item.alias) continue
    const key = item.alias.toLowerCase()
    if (!valid.test(key) || used.has(key))
      throw Error('引用名须唯一，仅支持中英文、数字、短横线和下划线（最多 40 字）')
    used.add(key)
  }
  return rows.map(({ item, kind }) => {
    let alias = item.alias
    if (!alias) {
      const base =
        (kind === '角色' && /明日香|asuka/i.test(item.name)
          ? 'asuka'
          : kind === '角色' && /绫波丽|綾波レイ|ayanami rei/i.test(item.name)
            ? 'rei'
            : item.name
                .toLowerCase()
                .replace(/[^a-z0-9_\-\p{Script=Han}]/gu, '')
                .slice(0, 32)) || (kind === '角色' ? 'cast' : 'item')
      alias = base
      for (let i = 2; used.has(alias); i++) alias = base + i
      used.add(alias)
    }
    return { item, kind, alias }
  })
}
export function expand(d, text, strict = false) {
  if (!text?.includes('/')) return text
  const rows = entries(d).sort((a, b) => b.alias.length - a.alias.length)
  return text.replace(/(?<![a-zA-Z0-9_:/.])\/([a-zA-Z0-9_\-\p{Script=Han}]+)/gu, (token, key) => {
    const row = rows.find(
      (r) =>
        key.toLowerCase().startsWith(r.alias.toLowerCase()) &&
        !/^[a-zA-Z0-9_-]/.test(key.slice(r.alias.length)),
    )
    if (!row) {
      if (strict && /^[a-zA-Z_]/.test(key)) throw Error('本作没有 ' + token + '，请从 / 列表选择角色或物品')
      return token
    }
    return row.item.name + key.slice(row.alias.length)
  })
}
export function matches(items, text) {
  const result = new Set()
  const sorted = [...items].filter((c) => c.name.trim()).sort((a, b) => b.name.length - a.name.length)
  for (const item of sorted) {
    if (text.includes(item.name)) {
      result.add(item)
      text = text.replaceAll(item.name, ' ')
    }
  }
  return items.filter((c) => result.has(c))
}
export function storyRequest(d, text) {
  const resolved = expand(d, text, true)
  if (text === resolved) return text
  const list = entries(d).filter((r) => resolved.includes(r.item.name))
  return (
    resolved +
    '\n已指定本作设定。出镜的画格描述须逐字使用以下名称，不要另建同名角色或把物品当成人物。' +
    list.map(({ kind, item }) => kind + '「' + item.name + '」' + item.look).join('；')
  )
}
export function uniqueLayers(layers) {
  const seen = new Map()
  for (const l of layers) {
    if (!l?.file || !l.weight) continue
    const key = l.file.toLowerCase()
    if (!seen.has(key)) seen.set(key, l)
    else {
      const first = seen.get(key)
      const trigger = [...new Set([first.trigger, l.trigger].filter(Boolean))].join(', ')
      seen.set(key, { ...first, trigger })
    }
  }
  return [...seen.values()]
}
export function pageBindings(d, p, extra = '') {
  const text = expand(d, [p.scene, ...p.panels.map((s) => s.description), extra].join('\n'))
  const worn = p.panels.flatMap((s) => outfits(d, p, s))
  const cast = [...new Set([...matches(d.cast, text), ...worn.map((w) => w.character)])]
  const props = [...new Set([...matches(d.props || [], text), ...worn.map((w) => w.prop)])]
  const layers = uniqueLayers([...(d.mossLoras || []), ...[...cast, ...props].map((c) => c.mossLora)])
  return { cast, props, layers }
}

// A narrower assignment overrides the same character's inherited wardrobe.
/** @returns {Array<{character: import('./entities').Character, prop: import('./entities').Prop}>} */
export function outfits(d, p, s) {
  const assigned = new Map()
  for (const node of [d, p, s])
    for (const link of node.outfits || []) assigned.set(link.character, link.prop)
  if (!assigned.size) return []
  const present = matches(d.cast, expand(d, s.description))
  return d.cast.flatMap((c) => {
    const prop = d.props?.find((o) => o.id === assigned.get(c.id))
    if (
      !prop ||
      !(
        present.includes(c) ||
        s.duo?.sides.some((side) => side.character === c.id) ||
        s.outfits?.some((o) => o.character === c.id)
      )
    )
      return []
    return [{ character: c, prop }]
  })
}
export function checkOutfits(d, node) {
  const links = node.outfits
  if (links === undefined) return
  if (
    !Array.isArray(links) ||
    links.some(
      (l) => !l || !d.cast.some((c) => c.id === l.character) || !d.props?.some((o) => o.id === l.prop),
    ) ||
    new Set(links.map((l) => l.character)).size !== links.length
  )
    throw Error('角色服装绑定无效')
}
export function removeOutfits(d, id) {
  for (const node of [d, ...d.pages, ...d.pages.flatMap((p) => p.panels)])
    if (node.outfits) node.outfits = node.outfits.filter((l) => l.character !== id && l.prop !== id)
}
export function setOutfit(d, p, panelId, scope, character, prop) {
  const node =
    scope === '全书'
      ? d
      : scope === '本页'
        ? p
        : scope === '本格'
          ? p.panels.find((s) => s.id === panelId)
          : null
  if (!node) throw Error('请先选中画格')
  if (node.locked) throw Error('请先解锁画格')
  const links = (node.outfits || []).filter((l) => l.character !== character)
  if (prop) links.push({ character, prop })
  checkOutfits(d, { outfits: links })
  node.outfits = links
}
export function outfitRequest(d, text) {
  const m = text
    .trim()
    .match(
      /^(?:(本格|本页|全书|整本|全本)[，：:\s]*)?(?:请)?(?:把|让|给|将)?\s*(.*?)\s*(?:的)?(?:衣服|服装|衣着|装扮|造型)?\s*(?:换成|换上|穿上|穿着|改穿|换为)\s*([/][a-zA-Z0-9_\-\p{Script=Han}]+)[。！!]?$/u,
    )
  if (!m) return null
  const item = entries(d).find(
    (r) => r.kind === '物品' && r.alias.toLowerCase() === m[3].slice(1).toLowerCase(),
  )
  if (
    !item &&
    entries(d).some((r) => r.kind === '角色' && r.alias.toLowerCase() === m[3].slice(1).toLowerCase())
  )
    return null
  if (!item) throw Error('未找到服装，请从 / 列表选择本作物品')
  const name = expand(d, m[2].trim(), true)
  if (/[，。！？、,!?]|不要|不想|别让|取消/.test(name)) return null
  const exact = d.cast.filter((c) => c.name === name)
  const candidates = exact.length
    ? exact
    : d.cast.filter((c) => !name || (name.length >= 2 && c.name.startsWith(name)))
  if (candidates.length !== 1) throw Error('请明确指定一个角色，例如 /asuka 换上 /战斗服')
  return {
    character: candidates[0],
    prop: item.item,
    scope: ['整本', '全本'].includes(m[1]) ? '全书' : m[1],
  }
}
