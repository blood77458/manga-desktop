# 画序本地 MCP

在画序内打开「全局设置 → 本地 MCP」，可选择关闭、只读或读写当前作品。新设备默认关闭。只读允许读取所有作品及底图。读写模式额外允许修改画序当前打开的作品并提交绘制。切换模式会断开正在使用的本地连接。

## 连接

画序运行时，本地客户端通过标准输入输出与服务通信。服务使用当前 Windows 用户的本地连接，无须开放网络端口。只在可信环境启用。只读模式也能访问其他作品。客户端如使用远程模型，作品内容可能由客户端发送到远端。

### 配置客户端

1. 在项目根目录打开 PowerShell，执行以下命令安装依赖并显示两个绝对路径。已安装主程序依赖时可跳过第一行。

   ```powershell
   npm ci
   npm ci --prefix mcp
   (Get-Command node).Source
   (Resolve-Path mcp/server.mjs).Path
   ```

2. 在支持 MCP 的客户端添加本地服务，名称填 `huaxu`，传输方式选 `stdio`。命令填上一步输出的 Node 可执行文件路径，参数只填第二个路径。路径中有空格时也保持为单个参数。
3. 保持画序打开，在「全局设置 → 本地 MCP」选择「只读」，启动客户端连接并调用 `list_books`。核对当前作品后，按需改为「读写当前作品」并重新连接。
4. 移动项目后更新参数路径。停止使用时在画序内选择「关闭」，再从客户端移除服务配置。

## 工具

| 名称 | 用途 |
|---|---|
| list_books | 作品列表、当前作品、当前页和连接模式 |
| get_page | 分镜、对白、角色、物品、绑定和当前版本 |
| get_art | 指定页已保存底图 PNG，不含可编辑文字 |
| list_models | 绘图底模、LoRA 分类和引擎状态 |
| preview_draw | 核对整页生成参数、提示词、各阶段权重 |
| list_jobs | 最近 20 项任务，或按 jobId 查询 |
| edit_panel | 修改单格描述或第一条对白 |
| append_pages | 追加 1 到 16 页，每页 1 到 4 格 |
| bind_outfit | 绑定本格、本页或全书服装，propId 传 null 可移除对应范围的绑定 |
| draw_page | 提交整页绘制并返回 jobId，已有底图需显式传 replaceArt 为 true |

## 示例流程

1. 调用 get_page 读取 bookId、revision、cast、props。页码和格号从 1 开始。非当前作品的 revision 为空。
2. 调用 bind_outfit，传 bookId、revision、page、characterId、propId 和 scope。scope 可取本格、本页、全书。本格还需指定 panel。绑定保留原始分镜。
3. 调用 preview_draw 查看 mossLoras、input 或 il、post。MOSS 整页共享权重。SDXL 按画格或左右区域加载。
4. 仅在用户要求出图时调用 draw_page。使用上次写入返回的 revision。通过 list_jobs 查询任务，用 get_art 检查保存的底图。

分镜和服装编辑会进入画序撤销与版本历史，不自动出图。绘制沿用作品复核和自动返修设置。发生版本冲突或连接中断时，先重新读取作品与任务，确认操作是否已生效再决定是否重试。不要自动重放写入。

## 验证

在项目根目录先执行 npm run build，再执行 npm run test:mcp。该测试使用隔离配置和模拟推理。node mcp/test.mjs --live 仅验证运行中的正式版读取接口。
