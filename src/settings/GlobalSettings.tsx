import { useEffect, useState } from 'react'
import { FolderOpen, RefreshCw, RotateCcw, Plus, X } from 'lucide-react'
import { api } from '../studio/api'
import { set, toast } from '../studio/store'
import { ModelPanel } from '../models/ModelPanel'
import { LoraCategories } from '../models/LoraCategories'
import { McpMode } from '../mcp/McpMode'
import type { Models } from '../studio/types'
import './global.css'

const names = {
  root: '模型数据根目录',
  models: 'MOSS 与编剧模型',
  checkpoints: 'SDXL 底模',
  loras: 'SDXL LoRA',
  moss: 'MOSS LoRA',
  config: 'SDXL 配置',
  python: 'SDXL Python',
}
type Row = {
  key: keyof typeof names
  path: string
  custom: boolean
  exists: boolean
  count?: number
  extra: string[]
}
type Report = { rows: Row[]; ready: boolean; warnings: string[]; models: Models }
export function GlobalSettings({ center }: { center: boolean }) {
  const [tab, select] = useState(center ? '本机模型中心' : '模型路径')
  const [report, show] = useState<Report>()
  const [busy, working] = useState(false)
  const [error, fail] = useState('')
  const [updated, stamp] = useState('')
  async function run(action = 'refresh', key?: Row['key'], index?: number) {
    working(true)
    fail('')
    try {
      const data: Report | undefined = await api.pathSettings(action, key, index)
      if (!data) return
      set({ models: data.models })
      show(data)
      stamp(new Date().toLocaleTimeString())
      window.dispatchEvent(new Event('il-library'))
      if (action !== 'refresh' && action !== 'open') toast('设置已保存，原文件未移动。')
    } catch (e) {
      fail(String(e))
    } finally {
      working(false)
    }
  }
  useEffect(() => {
    void run()
  }, [])
  return (
    <>
      <div className="row globalTabs">
        {['模型路径', '本机模型中心', 'LoRA 分类', '本地 MCP'].map((name) => (
          <button key={name} className={tab === name ? 'active' : ''} onClick={() => select(name)}>
            {name}
          </button>
        ))}
        <span className="grow" />
        <small role="status">{busy ? '读取中…' : updated && '已刷新 ' + updated}</small>
        <button className="outlined" disabled={busy} onClick={() => run()}>
          <RefreshCw size={15} />
          刷新
        </button>
      </div>
      {error && (
        <p role="alert" className="warn">
          {error}
        </p>
      )}
      {tab === '模型路径' && (
        <>
          <p>适用于本机所有漫画。默认路径跟随根目录，自定义路径单独保留。更改立即保存，不搬移文件。</p>
          {report?.rows.map(({ key, path, custom, exists, count, extra }) => {
            const name = names[key]
            return (
              <div className="pathGroup" key={key}>
                <div className="row">
                  <div className="pathLocation">
                    <b>{name}</b>{' '}
                    <small>
                      {custom ? '自定义' : '默认'}
                      {count != null ? ' · ' + count + ' 个可用' : ''}
                      {!exists ? ' · ' + (key === 'python' ? '未找到' : '目录不存在') : ''}
                    </small>
                    <div title={path}>{path}</div>
                  </div>
                  {custom && (
                    <button disabled={busy} title={'恢复默认 · ' + name} onClick={() => run('reset', key)}>
                      <RotateCcw size={14} />
                      恢复默认
                    </button>
                  )}
                  {count != null && (
                    <button
                      disabled={busy}
                      title={'添加扫描目录 · ' + name}
                      onClick={() => run('add', key)}
                    >
                      <Plus size={14} />
                      添加扫描目录
                    </button>
                  )}
                  <button
                    className="outlined"
                    disabled={busy}
                    title={'选择 · ' + name}
                    onClick={() => run('choose', key)}
                  >
                    {key === 'python' ? '选择文件' : '选择目录'}
                  </button>
                  <button
                    disabled={busy}
                    title={'打开所在文件夹 · ' + name}
                    onClick={() => run('open', key)}
                  >
                    <FolderOpen size={16} />
                    打开
                  </button>
                </div>
                {extra.map((dir, i) => (
                  <div className="row extraPath" key={dir}>
                    <div className="pathLocation">
                      <small>附加扫描目录</small>
                      <div>{dir}</div>
                    </div>
                    <button
                      disabled={busy}
                      title="仅移除扫描路径，保留文件"
                      onClick={() => run('remove', key, i)}
                    >
                      <X size={14} />
                      移除
                    </button>
                    <button disabled={busy} onClick={() => run('open', key, i)}>
                      <FolderOpen size={16} />
                      打开
                    </button>
                  </div>
                ))}
              </div>
            )
          })}
          {report?.warnings.map((w) => (
            <p className="warn" key={w}>
              {w}
            </p>
          ))}
          <p>
            导入写入各项主目录，附加目录仅扫描当前层。同名文件优先使用主目录中的版本。手动放入文件后点击刷新，MOSS
            与编剧模型需在「本机模型中心」校验。
          </p>
          <small>
            SDXL 环境文件{report?.ready ? '已找到' : '未齐备'}
            。打开尚不存在的主目录时会创建文件夹。安装目录无写入权限时，请选择可写位置。
          </small>
        </>
      )}
      {tab === '本机模型中心' && <ModelPanel />}
      {tab === 'LoRA 分类' && <LoraCategories />}
      {tab === '本地 MCP' && <McpMode />}
    </>
  )
}
