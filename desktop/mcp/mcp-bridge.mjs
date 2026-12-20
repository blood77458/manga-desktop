import { createServer } from 'node:net'
import { randomUUID } from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import { tools } from './mcp-tools.mjs'

export function startBridge(base, win, api, store, asset) {
  const config = path.join(base, 'mcp-mode.txt')
  const endpoint = path.join(base, 'mcp-local.json')
  let mode = fs.existsSync(config) ? fs.readFileSync(config, 'utf8').trim() : 'off'
  if (!['read', 'write'].includes(mode)) mode = 'off'
  let current,
    error = ''
  const pending = new Map()
  api('mcpResult', (id, result) => pending.get(id)?.(result))
  function stop() {
    if (!current) return
    const old = current
    current = null
    old.server.close()
    for (const socket of old.connections) socket.destroy()
    for (const resolve of pending.values()) resolve({ error: '画序 MCP 已关闭' })
    try {
      fs.rmSync(endpoint, { force: true })
    } catch (e) {
      error = e.message
    }
  }
  async function invoke(request, state) {
    if (state !== current || mode === 'off' || request.key !== state.key) throw Error('连接已失效')
    const { name, args } = request
    if (typeof name !== 'string' || !Object.hasOwn(tools, name)) throw Error('接口不存在')
    const tool = tools[name]
    if (tool.mutates && mode !== 'write') throw Error('画序 MCP 处于只读模式')
    const data = tool.inputSchema.parse(args)
    if (pending.size >= 12) throw Error('画序繁忙，请稍后重试')
    const id = randomUUID()
    const response = await new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        pending.delete(id)
        reject(Error('画序响应超时，请先检查实际状态再重试'))
      }, 15000)
      pending.set(id, (value) => {
        clearTimeout(timer)
        pending.delete(id)
        resolve(value)
      })
      if (win.isDestroyed() || win.webContents.isLoading()) pending.get(id)({ error: '画序正在启动或关闭' })
      else win.webContents.send('mcp', { id, name, args: data })
    })
    if (response.error) throw Error(response.error)
    if (name === 'get_art') {
      const { bookId, page, art } = response.value
      if (!art || store.open(bookId)?.pages[page - 1]?.art !== art) throw Error('无已保存底图或页面已变化')
      return { image: fs.readFileSync(asset(art), 'base64') }
    }
    if (name === 'list_books') response.value.mode = mode
    return response
  }
  function start() {
    error = ''
    if (mode === 'off') return
    const state = { key: randomUUID(), pipe: '\\\\.\\pipe\\huaxu-' + randomUUID(), connections: new Set() }
    current = state
    const server = (state.server = createServer((socket) => {
      state.connections.add(socket)
      socket.on('close', () => state.connections.delete(socket))
      socket.on('error', () => socket.destroy())
      socket.setTimeout(20000, () => socket.destroy())
      socket.setEncoding('utf8')
      let buffer = '',
        done = false
      socket.on('data', async (chunk) => {
        if (done) return
        buffer += chunk
        if (buffer.length > 262144) return socket.destroy()
        if (!buffer.includes('\n')) return
        done = true
        try {
          socket.end(JSON.stringify(await invoke(JSON.parse(buffer), state)) + '\n')
        } catch (e) {
          socket.end(JSON.stringify({ error: String(e.message).slice(0, 600) }) + '\n')
        }
      })
    }))
    server.maxConnections = 20
    server.on('error', (e) => {
      if (current === state) error = e.message
    })
    server.listen(state.pipe, () => {
      if (current !== state) return
      try {
        fs.writeFileSync(endpoint, JSON.stringify({ pipe: state.pipe, key: state.key }), { mode: 0o600 })
      } catch (e) {
        error = e.message
        stop()
      }
    })
  }
  api('mcpMode', (next) => {
    if (next !== undefined) {
      if (!['off', 'read', 'write'].includes(next)) throw Error('模式无效')
      fs.writeFileSync(config, next)
      stop()
      mode = next
      start()
    }
    return { mode, error }
  })
  start()
  return stop
}
