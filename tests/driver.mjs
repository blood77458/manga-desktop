// Test-only app entry. The installer does not include this file.
import { Models } from '../desktop/models/models.mjs'
import { Queue } from '../desktop/storage/store.mjs'
import { setTimeout as delay } from 'node:timers/promises'
import path from 'node:path'
import fs from 'node:fs'
import { app } from 'electron'
const normal = Models.prototype.status
Models.prototype.status = function () {
  const s = normal.call(this)
  for (const i of s.items) i.ready = true
  return s
}
Models.prototype.run = async () => {
  throw Error('No downloads permitted in tests')
}
const add = Queue.prototype.add
Queue.prototype.add = function (spec) {
  this.run = async (j, signal, update) => {
    update('测试响应', 0.35, 1)
    await delay(j.instruction === '延迟' ? 1700 : 180, null, { signal })
    if (j.kind === 'style')
      return { parts: ['细线', '简洁', '平涂', '逆光', '淡墨', '排线'], reply: '测试' }
    if (j.kind === 'agent')
      return {
        reply: '已创建测试分镜',
        actions: [
          {
            type: 'create',
            title: '流程测试',
            story: '回信',
            cast: [{ name: '燕', look: '白色外衣' }],
            pages: [
              {
                scene: '窗边',
                shots: [{ description: '燕打开信件', text: '好久不见' }, { description: '窗外的列车' }],
              },
            ],
          },
        ],
      }
    if (j.kind === 'review')
      return {
        reply: '测试观察',
        issues: j.attempt ? [] : ['测试返修'],
        repair: j.attempt ? '' : '道具应为蓝色',
      }
    const art = crypto.randomUUID()
    fs.copyFileSync(
      path.resolve('public/letter.png'),
      path.join(app.getPath('userData'), 'art', art + '.png'),
    )
    return { art, warnings: [] }
  }
  return add.call(this, spec)
}
await import('../desktop/main.mjs')
