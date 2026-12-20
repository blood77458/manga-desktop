import { net, app } from 'electron'
import { createServer } from 'node:http'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { transfer, verify } from '../desktop/models/models.mjs'
app.whenReady().then(async () => {
  const data = Buffer.alloc(2 * 1024 * 1024, 73),
    file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'hx-net-')), '测试.bin')
  const spec = { bytes: data.length, hash: createHash('sha256').update(data).digest('hex') }
  let range = ''
  const server = createServer((req, res) => {
    if (req.url === '/redirect') {
      res.writeHead(302, { Location: '/file' })
      res.end()
      return
    }
    range = req.headers.range
    const at = Number(range?.slice(6, -1) || 0)
    res.writeHead(at ? 206 : 200, {
      'Content-Length': data.length - at,
      ...(at ? { 'Content-Range': 'bytes ' + at + '-' + (data.length - 1) + '/' + data.length } : {}),
    })
    res.end(data.subarray(at))
  })
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
  const url = 'http://127.0.0.1:' + server.address().port + '/redirect'
  const fetcher = (url, options) => net.fetch(url, { ...options, cache: 'no-store', credentials: 'omit' })
  try {
    fs.writeFileSync(file + '.part', data.subarray(0, 1234))
    await transfer(file, spec, url, AbortSignal.timeout(10000), () => {}, fetcher)
    assert.equal(range, 'bytes=1234-')
    assert.ok(await verify(file, spec))
    console.log('PASS Electron network stream / redirects / Range / SHA256')
    server.close()
    app.exit(0)
  } catch (e) {
    console.error(e)
    server.close()
    app.exit(1)
  }
})
