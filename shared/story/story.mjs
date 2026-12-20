import { entries, expand, pageBindings, outfits, checkOutfits } from '../models/bindings.mjs'
import { validateIL, ilPlan, mossLayers, secondPass } from '../models/illustrious.mjs'
import { styleText, validateStyle } from '../models/styles.mjs'
import { compilePage } from './layout.mjs'
export const uid = () => crypto.randomUUID()
export const styles = ['青蓝电影感', '黑白网点', '明快赛璐璐', '柔光水彩', '复古彩印']
export const looks = [
  '深蓝与琥珀色光影，细腻日漫线条，电影级透视',
  '黑白墨线，细腻网点，明暗对照',
  '清晰轮廓，平涂色块，明快的动画感',
  '透明水彩，纸张纹理，柔和光线',
  '复古套色印刷，有限色板，手绘线条',
]
export const presets = ['单幅', '双镜', '主镜＋双格', '四格', '纵向三格', '错落四格']
const grid = [
  [[0, 0, 1, 1]],
  [
    [0, 0, 1, 0.59],
    [0, 0.59, 1, 1],
  ],
  [
    [0, 0, 1, 0.55],
    [0, 0.55, 0.43, 1],
    [0.43, 0.55, 1, 1],
  ],
  [
    [0, 0, 0.5, 0.5],
    [0.5, 0, 1, 0.5],
    [0, 0.5, 0.5, 1],
    [0.5, 0.5, 1, 1],
  ],
  [
    [0, 0, 1, 0.34],
    [0, 0.34, 1, 0.66],
    [0, 0.66, 1, 1],
  ],
  [
    [0, 0, 0.65, 0.38],
    [0.65, 0, 1, 0.38],
    [0, 0.38, 1, 0.7],
    [0, 0.7, 1, 1],
  ],
]
export const panelCount = (template) => grid[template].length
export function page(template = 2, scene = '新场景', shots = [], chapter = '第一章') {
  const panels = grid[template].map(([a, b, c, d], i) => ({
    id: uid(),
    description:
      shots[i]?.description ||
      ['远景，建立环境', '近景，人物反应', '特写，展示关键细节', '中景，动作结果'][i],
    box: [
      40 + Math.round(a * 960),
      40 + Math.round(b * 1472),
      24 + Math.round(c * 960),
      24 + Math.round(d * 1472),
    ],
    slant: 0,
    locked: false,
    effect: '无',
  }))
  return {
    id: uid(),
    width: 1024,
    height: 1536,
    scene,
    chapter,
    panels,
    dialogue: panels.flatMap((p, i) => (shots[i]?.text ? [bubble(p, shots[i].text)] : [])),
    art: '',
    stamp: '',
    notes: '',
  }
}
export function bubble(p, text = '输入对白', kind = '对白') {
  const [l, t, r, b] = p.box,
    w = Math.min(300, r - l - 20)
  return {
    id: uid(),
    panelId: p.id,
    x: l + 12,
    y: t + 14,
    w,
    h: Math.min(140, b - t - 20),
    tailX: l + w * 0.7,
    tailY: t + Math.min(200, b - t - 10),
    size: 30,
    kind,
    text,
    locked: false,
  }
}
export function book(title = '未命名作品') {
  return {
    id: uid(),
    title,
    story: '',
    style: styles[0],
    custom: '',
    cast: [],
    assets: [],
    pages: [page()],
    messages: [],
    steps: 32,
    seed: 42,
    quality: 'balanced',
    auto: false,
    review: false,
  }
}
export function sample() {
  const doc = book('末班车之后')
  doc.story = '雨停了。错过末班车的夏禾在空站台捡到一封写给自己的信。'
  doc.cast = [
    { id: uid(), name: '夏禾', look: '成年女性，深棕短发，芥末黄风衣，墨绿单肩包', variant: '', ref: '' },
  ]
  doc.pages = [
    page(2, '雨后的月台', [
      { description: '远景，夏禾独自站在湿润的月台，远处列车驶离', text: '末班车，还是错过了。' },
      { description: '特写，长椅上有一封淡蓝色信件' },
      { description: '近景，夏禾惊讶地低头', text: '我的名字？' },
    ]),
    page(1, '长椅旁的信', [
      { description: '手部特写，夏禾轻轻拆开信封' },
      { description: '中景，她迎着晨光读信', text: '写给明天的我。' },
    ]),
  ]
  doc.pages[0].dialogue[0].kind = '旁白'
  return doc
}
export function frameHint([l, t, r, b], width, height) {
  const w = r - l,
    h = b - t
  const x = (l + r) / (2 * width),
    y = (t + b) / (2 * height)
  const pos = (y < 0.38 ? '上' : y > 0.62 ? '下' : '中') + (x < 0.38 ? '左' : x > 0.62 ? '右' : '部')
  return pos + (w > h * 1.2 ? '横幅' : h > w * 1.2 ? '竖幅' : '近方形')
}
export function renderInput(doc, p, detailed = true, extra = '') {
  const bound = pageBindings(doc, p, extra)
  const notes = bound.props.map((o) => o.name + '：' + o.look)
  const owner = doc
  if (
    !doc.il &&
    (doc.cast.some((c) => c.mossLora || c.alias) ||
      bound.props.length ||
      p.panels.some((s) => s.description.includes('/')))
  )
    doc = { ...doc, cast: bound.cast }
  p = {
    ...p,
    scene: expand(owner, p.scene),
    panels: p.panels.map((s) => ({
      ...s,
      description: [
        expand(owner, s.description),
        ...outfits(owner, p, s).map(
          ({ character, prop }) =>
            character.name + '穿着' + prop.name + '，仅替换服装，保持原动作、景别与构图',
        ),
      ].join('。'),
    })),
  }
  const triggers = doc.il
    ? ''
    : bound.layers
        .map((l) => l.trigger)
        .filter(Boolean)
        .join(', ')
  const single = detailed && doc.artStyle && p.panels.length === 1
  if (single) {
    const subject = p.panels[0].description
    const prompt = [
      '单幅竖版插画，连续完整的场景。' + p.scene,
      subject,
      ...doc.cast
        .filter((c) => subject.includes(c.name))
        .map((c) => c.name + '，' + c.look + ' ' + c.variant),
      ...notes,
      triggers,
      doc.custom,
      '画面技法：' + styleText(doc.artStyle),
      doc.artStyle.visual && '参考图仅供笔触和配色参考，所有主体和场景以本次描述为准。',
      '整个画面只表现上述一个瞬间，满版无字插画。',
    ]
      .filter(Boolean)
      .join('。')
    return { width: p.width, height: p.height, prompt, dialogue: [], illustration: true }
  }
  const scene = [
    doc.artStyle &&
      '原创分镜：' +
        p.scene +
        '。' +
        p.panels.map((s, i) => '第' + (i + 1) + '格 ' + s.description).join('；'),
    doc.artStyle ? styleText(doc.artStyle) : doc.style,
    doc.artStyle
      ? doc.artStyle.visual &&
        '参考图片只借鉴绘画技法。以以下新故事的角色和分镜为准，不沿用参考图的人物、场景、文字或构图。'
      : looks[styles.indexOf(doc.style)],
    ...notes,
    triggers,
    doc.custom,
    !doc.artStyle && p.scene,
    detailed && `本页共${p.panels.length}格，每个框只画一个独立镜头，不再细分画格，不跨框重复人物。`,
    '从左到右、从上到下阅读，画格之间保留纯白间隔，按框裁切镜头。只画镜头中明确出现的人物。',
    ...doc.cast.map((c) => c.name + '：' + c.look + ' ' + c.variant),
  ]
    .filter(Boolean)
    .join('。')
  return compilePage({
    ...p,
    scene,
    panels: p.panels.map((s, i) => ({
      ...s,
      description:
        '第' +
        (i + 1) +
        '格，' +
        (detailed ? frameHint(s.box, p.width, p.height) + '，' : '') +
        s.description +
        (s.slant ? '，斜边构图' : ''),
    })),
    dialogue: [],
  })
}
export function stamp(d, p) {
  if (d.il) return JSON.stringify(ilPlan(d, p))
  const prompt = renderInput(d, p).prompt
  const layers = pageBindings(d, p).layers,
    post = secondPass(d, p)
  if (layers.length || post)
    return JSON.stringify([
      prompt,
      layers,
      post,
      d.artStyle?.visual ? [d.artStyle.images, d.artStyle.strength] : null,
    ])
  return d.artStyle?.visual ? JSON.stringify([prompt, d.artStyle.images, d.artStyle.strength]) : prompt
}
export function reshape(p, i) {
  const next = page(i, p.scene, p.panels, p.chapter)
  if (p.panels.some((x) => x.locked) || p.dialogue.some((x) => x.locked)) throw Error('请先解锁画格和文字')
  const old = p.panels
  p.panels = next.panels.map((s, k) => ({
    ...s,
    ...(old[k]?.outfits ? { outfits: old[k].outfits } : {}),
    id: old[k]?.id || s.id,
    effect: old[k]?.effect || '无',
  }))
  const slots = new Map()
  p.dialogue = p.dialogue.map((t) => {
    const s = p.panels.find((s) => s.id === t.panelId) || p.panels.at(-1)
    const item = bubble(s, t.text, t.kind)
    const offset = slots.get(s.id) || 0
    const dy = Math.min(s.box[3] - item.y - item.h - 10, offset)
    slots.set(s.id, offset + item.h + 12)
    return { ...item, y: item.y + dy, tailY: item.tailY + dy, size: t.size, id: t.id }
  })
}
export function validate(d) {
  if (d.artStyle != null) validateStyle(d.artStyle)
  const text = (s) => typeof s === 'string' && s.length < 100000
  const ref = (s) => text(s) && (!s || /^[a-f0-9-]{36}$/.test(s))
  if (
    !ref(d.id) ||
    !d.id ||
    ![d.title, d.story, d.style, d.custom].every(text) ||
    ![d.pages, d.assets, d.cast, d.messages].every(Array.isArray) ||
    !Number.isInteger(d.steps) ||
    d.steps < 1 ||
    d.steps > 100 ||
    !Number.isSafeInteger(d.seed) ||
    !['min_memory', 'balanced', 'max_speed'].includes(d.quality)
  )
    throw Error('工程信息不完整')
  if (
    d.cast.some((c) => !ref(c.id) || !ref(c.ref) || ![c.name, c.look, c.variant].every(text)) ||
    d.assets.some((a) => !ref(a.id) || !text(a.name)) ||
    d.messages.some((m) => !text(m.text) || !['user', 'ai'].includes(m.role))
  )
    throw Error('角色、素材或会话记录无效')
  if (!d.title.trim() || !d.pages.length || d.pages.length > 128)
    throw Error('每部作品需有标题和 1 至 128 页')
  if (
    d.props !== undefined &&
    (!Array.isArray(d.props) ||
      d.props.length > 200 ||
      d.props.some((o) => !o || !ref(o.id) || !o.id || !text(o.name) || !o.name.trim() || !text(o.look)))
  )
    throw Error('物品设定无效')
  if ([...d.cast, ...(d.props || [])].some((c) => c.alias !== undefined && typeof c.alias !== 'string'))
    throw Error('引用名无效')
  entries(d)
  checkOutfits(d, d)
  validateIL(d)
  mossLayers(d)
  if (
    d.mossRedraw !== undefined &&
    (!Number.isFinite(d.mossRedraw) || d.mossRedraw < 0 || d.mossRedraw > 1)
  )
    throw Error('二次重绘强度无效')
  const ids = new Set()
  for (const p of d.pages) {
    const proof = p.proof
    if (
      proof != null &&
      (!proof.base ||
        !ref(proof.base) ||
        !ref(proof.delta) ||
        !Number.isSafeInteger(proof.number) ||
        proof.number < 1 ||
        !Number.isSafeInteger(proof.width) ||
        !Number.isSafeInteger(proof.height) ||
        proof.width < 1 ||
        proof.height < 1 ||
        proof.width * proof.height > 24000000 ||
        typeof proof.hash !== 'string' ||
        !/^[a-f0-9]{64}$/.test(proof.hash))
    )
      throw Error('原尺寸校对记录无效')
    if (
      !ref(p.art) ||
      ![p.chapter, p.notes, p.scene, p.stamp].every(text) ||
      !Array.isArray(p.dialogue) ||
      p.dialogue.length > 128 ||
      !Array.isArray(p.panels) ||
      p.panels.some((s) => !Number.isInteger(s.slant) || Math.abs(s.slant) > 100)
    )
      throw Error('页面信息不完整')
    if (p.width !== 1024 || p.height !== 1536 || p.panels.length > 32) throw Error('页面尺寸或画格数量异常')
    for (const o of [p, ...p.panels, ...p.dialogue]) {
      if (!ref(o.id) || !o.id || ids.has(o.id)) throw Error('对象编号重复')
      ids.add(o.id)
    }
    checkOutfits(d, p)
    for (const s of p.panels) checkOutfits(d, s)
    compilePage(p)
    for (const t of p.dialogue)
      if (
        ![t.x, t.y, t.w, t.h, t.tailX, t.tailY, t.size].every(Number.isFinite) ||
        t.w < 30 ||
        t.h < 30 ||
        t.w > 1024 ||
        t.h > 1536 ||
        t.size < 10 ||
        t.size > 150 ||
        (t.vertical !== undefined && typeof t.vertical !== 'boolean') ||
        !text(t.kind)
      )
        throw Error('气泡尺寸异常')
  }
  return d
}
export function checkPage(d, p) {
  const warnings = []
  if (!p.art) warnings.push('尚未绘制底图')
  else if (
    p.stamp !== stamp(d, p) &&
    (d.artStyle || d.mossRedraw || mossLayers(d).length || p.stamp !== renderInput(d, p, false).prompt)
  )
    warnings.push('分镜或角色设定已更新，底图待重绘')
  for (const [i, s] of p.panels.entries()) {
    const [a, b, c, e] = s.box
    if (p.panels.slice(i + 1).some((t) => a < t.box[2] && b < t.box[3] && c > t.box[0] && e > t.box[1]))
      warnings.push('第 ' + (i + 1) + ' 格与其他画格重叠')
  }
  for (const [i, t] of p.dialogue.entries()) {
    if (
      p.dialogue
        .slice(i + 1)
        .some((o) => o.x < t.x + t.w && o.x + o.w > t.x && o.y < t.y + t.h && o.y + o.h > t.y)
    )
      warnings.push('文字区域重叠：' + t.text.slice(0, 10))
    if (t.x < 0 || t.y < 0 || t.x + t.w > 1024 || t.y + t.h > 1536) warnings.push('文字超出页面')
    if (
      t.vertical
        ? t.text.split('\n').some((l) => Array.from(l).length * t.size * 1.08 > t.h - 12) ||
          t.text.split('\n').length * t.size * 1.18 > t.w - 12
        : t.text
            .split('\n')
            .reduce(
              (n, l) => n + Math.max(1, Math.ceil(l.length / Math.max(1, Math.floor((t.w - 32) / t.size)))),
              0,
            ) *
            t.size *
            1.2 >
          t.h - 16
    )
      warnings.push('文字可能溢出：' + t.text.slice(0, 10))
  }
  return warnings
}
