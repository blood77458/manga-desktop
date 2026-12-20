import { z } from 'zod'
const id = z.string().uuid()
const page = z.number().int().min(1)
const read = { bookId: id.optional(), page: page.optional() }
const write = { bookId: id, revision: id }
const desc = z.string().trim().min(1).max(600)
const shot = z.strictObject({
  description: desc,
  text: z.string().max(100).optional(),
  kind: z.enum(['对白', '旁白', '音效']).optional(),
})
const tool = (description, schema = {}, mutates = false) => ({
  description,
  inputSchema: z.strictObject(schema),
  mutates,
})
export const tools = {
  list_books: tool('列出画序作品、当前作品 ID 和本机 MCP 模式。'),
  get_page: tool(
    '读取指定漫画和页的分镜、对白、角色、物品、服装及绘制配置。默认当前作品当前页。只可修改当前作品，写操作需携带此处返回的 bookId 和 revision。页码格号从 1 开始。',
    read,
  ),
  get_art: tool('查看已保存的本页底图 PNG，不含可编辑对白。不会触发生成。', read),
  list_models: tool('列出本机绘图底模、引擎状态及按用途分类的 LoRA。'),
  preview_draw: tool('预览整页绘制使用的提示词、种子、LoRA、权重及二次重绘参数，不生成图片。', read),
  list_jobs: tool('查询作品最近的任务或单个任务及其状态、警告、实际 LoRA。', {
    bookId: id.optional(),
    jobId: id.optional(),
  }),
  edit_panel: tool(
    '修改当前作品的一格镜头描述或首条对白，不自动绘制。支持 /角色 和 /物品。',
    {
      ...write,
      page,
      panel: page,
      description: desc.optional(),
      text: z.string().trim().min(1).max(160).optional(),
    },
    true,
  ),
  append_pages: tool(
    '向当前作品书末追加 1 至 16 页分镜，保留原页，不自动绘制。',
    {
      ...write,
      pages: z
        .array(
          z.strictObject({
            scene: desc,
            chapter: z.string().trim().min(1).max(80).optional(),
            shots: z.array(shot).min(1).max(4),
          }),
        )
        .min(1)
        .max(16),
    },
    true,
  ),
  bind_outfit: tool(
    '为当前作品角色绑定服装物品。scope 为本格时必须指定 panel，propId 为 null 时移除此范围的绑定。不自动绘制。',
    {
      ...write,
      page,
      panel: page.optional(),
      scope: z.enum(['本格', '本页', '全书']),
      characterId: id,
      propId: id.nullable(),
    },
    true,
  ),
  draw_page: tool(
    '仅在用户要求绘制时调用。提交当前作品整页绘制，返回 jobId，使用画序的本地队列和复核设置。已有底图时必须明确传 replaceArt=true 才能重新绘制。',
    { ...write, page, replaceArt: z.boolean().optional() },
    true,
  ),
}
