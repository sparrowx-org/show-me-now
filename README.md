# Show Me Now

内网用的轻量分享站：贴一段代码/文本、丢一个文件、粘一份 HTML，生成短链，对方打开就能预览。

- 单个 Go 二进制（前端资源内嵌），一个容器 + 一个数据卷即可运行
- SQLite 存元数据，内容按 sha256 去重落盘，备份只需拷走数据卷
- 前端 React 19 + Vite + Tailwind + shadcn/ui，代码高亮用 Shiki（按需加载，无 CDN 依赖）

## 能力

- 代码 / 文本：自动识别语言，语法高亮、行号、一键复制
- Markdown：渲染预览 + 源码切换（DOMPurify 消毒）
- HTML：沙箱 iframe 渲染预览 + 源码切换
- 文件：图片 / 音视频 / PDF 直接预览，其余走下载
- 其它：过期时间（默认 1 天，可选 1 小时 / 7 天 / 30 天 / 永不过期 / 自定义）、访问密码、自定义短链别名、创建时返回删除令牌

## 快速开始

```bash
cp .env.example .env        # 可选，按需调整
docker compose up -d --build
open http://localhost:8080
```

查看日志 / 停止：

```bash
docker compose logs -f
docker compose down
```

部署后可以跑一遍冒烟测试（默认打 `http://localhost:8080`）：

```bash
./scripts/smoke.sh
BASE_URL=http://10.0.0.12:8080 ./scripts/smoke.sh
```

数据保存在命名卷 `smn-data`（容器内 `/data`）。想改用宿主机目录，把 compose 里的 volume 换成
`./data:/data`，并保证目录对容器内 uid `10001` 可写（`sudo chown -R 10001:10001 ./data`）。

## 配置

全部通过环境变量，均可留空：

- `PORT`：监听端口，默认 `8080`
- `DATA_DIR`：SQLite 与内容文件目录，默认 `data`
- `BASE_URL`：生成短链用的对外地址，留空则取请求的 Host
- `UPLOAD_TOKEN`：非空时，创建分享必须带 `X-Upload-Token`
- `MAX_UPLOAD_BYTES`：单个内容大小上限，默认 `52428800`（50 MiB）
- `DEFAULT_TTL_SECONDS`：客户端未指定有效期时的默认值，默认 `86400`，`0` 表示永不过期
- `MAX_TTL_DAYS`：客户端可指定的最长有效期，默认 `365`
- `CLEANUP_INTERVAL_SECONDS`：过期内容清理间隔，默认 `600`
- `SECRET`：解锁 Cookie 的签名密钥，留空则自动生成并存在 `DATA_DIR/secret`

## 接口

- `POST /api/shares`：创建。支持 `multipart/form-data`（字段 `file` / `content` / `title` / `kind` / `lang` / `password` / `ttl` / `alias`）或 JSON
- `GET /api/shares/{id}`：元信息；带密码且未解锁时返回 `locked: true`
- `POST /api/shares/{id}/unlock`：提交访问密码，成功后写入解锁 Cookie
- `DELETE /api/shares/{id}`：凭 `X-Delete-Token` 删除
- `GET /raw/{id}`：原始文本（`text/plain`）
- `GET /p/{id}`：内联预览（原始 MIME）
- `GET /d/{id}`：下载
- `GET /api/health`：健康检查

```bash
curl -X POST localhost:8080/api/shares \
  -H 'Content-Type: application/json' \
  -d '{"content":"package main","kind":"code","lang":"go","ttl":3600}'
```

## 本地开发

```bash
mise install                 # go / node / pnpm
cd web && pnpm install
pnpm dev                     # http://localhost:5173，API 代理到 :8080
go run ./cmd/server          # 另开一个终端
```

改完前端后 `cd web && pnpm build`，产物会写到 `internal/webui/dist` 并被 `go:embed` 打进二进制；
只跑 `go build` 时也能编译（仓库里保留了一个 `.gitkeep` 占位）。

## 目录结构

```
cmd/server          入口：配置、存储、优雅退出、过期清理
internal/api        路由、创建/读取/删除、预览安全头
internal/store      SQLite + 内容寻址的 blob 文件
internal/auth       bcrypt 密码、删除令牌哈希、解锁 Cookie 签名
internal/config     环境变量
internal/webui      内嵌前端产物
web                 Vite + React + shadcn/ui 源码
```

## 安全说明

- HTML / SVG 等可执行内容在内联预览时带 `Content-Security-Policy: sandbox`，前端 iframe 也不给 `allow-same-origin`，因此无法读取本站 Cookie、存储或 DOM
- 访问密码用 bcrypt 存储；删除令牌只存 sha256；解锁 Cookie 为 HMAC 签名且 2 小时过期
- 解锁接口按「分享 ID + 来源 IP」限流，5 分钟内最多 10 次失败
- 仅供内网使用，不要直接暴露到公网；需要外网访问时请在前面加一层反向代理并启用 HTTPS
