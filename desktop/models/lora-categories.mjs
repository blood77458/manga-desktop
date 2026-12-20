const key = 'loraCategories.v1'
const groups = ['画风', '角色', '物品', '待分类']
const engines = ['loras', 'moss']
const id = (engine, file) => engine + ':' + file.toLowerCase()
function initial(engine, file) {
  const name = file.toLowerCase()
  if (engine === 'moss' && /^moss-(impasto-3485744|specularskin-3500655)\.safetensors$/.test(name))
    return '画风'
  if (engine === 'loras') {
    if (/^(hxink|wai-a4-v140)\.safetensors$/.test(name)) return '画风'
    if (
      /^(eva-asuka-2506364|eva-rei-2506981|hx(short|long)(-face)?|kamisaki hikaru_illus_ctian)\.safetensors$/.test(
        name,
      )
    )
      return '角色'
  }
  return '待分类'
}
export function categoryStore(store) {
  let saved = JSON.parse(store.pref(key) || 'null')
  if (!saved) {
    const seen = new Map()
    function collect(engine, category, layers) {
      for (const layer of layers) {
        if (!layer?.file) continue
        const name = id(engine, layer.file)
        if (!seen.has(name)) seen.set(name, new Set())
        seen.get(name).add(category)
      }
    }
    for (const { id: book } of store.list()) {
      const d = store.open(book)
      for (const il of [d.il, d.savedIL])
        if (il) collect('loras', '画风', [il.artist, ...(il.styles || [])])
      collect('moss', '画风', d.mossLoras || [])
      for (const [category, items] of [
        ['角色', d.cast],
        ['物品', d.props],
      ]) {
        for (const item of items || []) {
          collect('loras', category, [item.lora])
          collect('moss', category, [item.mossLora])
        }
      }
    }
    saved = Object.fromEntries(
      [...seen].map(([name, uses]) => [name, uses.size === 1 ? [...uses][0] : '待分类']),
    )
    store.pref(key, JSON.stringify(saved))
  }
  function get(engine, file) {
    return saved[id(engine, file)] ?? initial(engine, file)
  }
  function set(engine, file, category) {
    if (!engines.includes(engine) || !groups.includes(category)) throw Error('LoRA 分类无效')
    const next = { ...saved, [id(engine, file)]: category }
    store.pref(key, JSON.stringify(next))
    saved = next
  }
  function assign(engine, file, category, created = false) {
    const previous = get(engine, file)
    if (!created && previous !== '待分类' && previous !== category)
      throw Error('已属于「' + previous + '」，请在 LoRA 分类中调整')
    set(engine, file, category)
  }
  function catalog(status) {
    return {
      ...status,
      categories: Object.fromEntries(
        engines.map((e) => [e, Object.fromEntries(status[e].map((f) => [f, get(e, f)]))]),
      ),
    }
  }
  return { catalog, assign, set }
}
