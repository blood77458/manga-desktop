import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js'
import { createConnection } from 'node:net'
import path from 'node:path'
import fs from 'node:fs'
import { tools } from '../desktop/mcp/mcp-tools.mjs'

const base = process.env.HUAXU_PROFILE || path.join(process.env.APPDATA, 'manga-desktop')
const server = new McpServer({ name: 'huaxu', version: '1.0.0' })
const offline = '请先打开画序，并在「全局设置 → 本地 MCP」启用本地 MCP。'
function request(name, args) {
  return new Promise((resolve, reject) => {
    const file = path.join(base, 'mcp-local.json')
    if (!fs.existsSync(file)) throw Error(offline)
    const { pipe, key } = JSON.parse(fs.readFileSync(file, 'utf8'))
    if (
      !pipe.startsWith('\\\\.\\pipe\\huaxu-') ||
      !/^[0-9a-f-]{36}$/.test(pipe.slice(-36)) ||
      pipe.length !== '\\\\.\\pipe\\huaxu-'.length + 36
    )
      throw Error(offline)
    const socket = createConnection(pipe, () => socket.write(JSON.stringify({ key, name, args }) + '\n'))
    socket.setEncoding('utf8')
    socket.setTimeout(20000, () => socket.destroy(Error('timeout')))
    let data = ''
    socket.on('data', (chunk) => {
      data += chunk
      if (data.length > 20000000) socket.destroy(Error('size'))
    })
    socket.on('error', () => reject(Error(offline + ' 若已提交修改，请先读取状态再重试。')))
    socket.on('end', () => {
      try {
        resolve(JSON.parse(data))
      } catch {
        reject(Error('连接中断，请先检查画序状态。'))
      }
    })
  })
}
for (const [name, { description, inputSchema, mutates }] of Object.entries(tools)) {
  server.registerTool(
    name,
    {
      description,
      inputSchema,
      annotations: {
        readOnlyHint: !mutates,
        destructiveHint: mutates && name !== 'append_pages',
        openWorldHint: false,
      },
    },
    async (args) => {
      try {
        const result = await request(name, args)
        if (result.error) throw Error(result.error)
        if (result.image) return { content: [{ type: 'image', mimeType: 'image/png', data: result.image }] }
        return { content: [{ type: 'text', text: JSON.stringify(result.value) }] }
      } catch (e) {
        return { isError: true, content: [{ type: 'text', text: e.message }] }
      }
    },
  )
}
await server.connect(new StdioServerTransport())
