import { app, net } from 'electron'
import catalog from '../desktop/models/catalog.json' with { type: 'json' }
app.whenReady().then(async () => {
  let failed = 0
  const list = Object.values(catalog).flatMap((c) =>
    c.files.map((f) => ({
      f,
      url: 'https://huggingface.co/' + c.repo + '/resolve/' + c.revision + '/' + f.name,
    })),
  )
  async function worker() {
    while (list.length) {
      const { f, url } = list.shift()
      try {
        const res = await net.fetch(url, {
          method: 'HEAD',
          cache: 'no-store',
          credentials: 'omit',
          signal: AbortSignal.timeout(20000),
        })
        const bytes = Number(res.headers.get('content-length'))
        console.log(f.name, res.status, bytes)
        if (!res.ok || (bytes && bytes !== f.bytes)) failed++
      } catch (err) {
        console.log(f.name, err.message)
        failed++
      }
    }
  }
  await Promise.all(Array.from({ length: 4 }, worker))
  app.exit(failed ? 1 : 0)
})
