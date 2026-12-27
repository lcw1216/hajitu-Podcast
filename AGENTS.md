# 项目协作与发布约定

## 子代理（用户已长期授权）
- 用户明确允许调用 Kimi CLI 作为子代理，模型使用其所说的 **`k3.2f`**（对应本机模型别名 **`kimi-code/k3.2-flash`**，直接传 `k3.2f` 会报未配置）。
- 非交互命令：`kimi -m kimi-code/k3.2-flash -p "<任务提示>"`（需要自动改文件时加 `--auto`；输出含思考摘要行，取最终结果部分）。

## 改动后默认动作（用户已长期授权，无需每次询问）
- 每次代码功能改动完成后，先在本地构建并用临时隔离数据库测试通过，然后**自动部署上线并推送 GitHub**，不用再等用户单独说“上线”或“提交”。
- 本地 git 操作：`git add` 仅暂存本次相关源码/配置文件，随后 `git commit` 并推送到 GitHub：
  `git push git@github.com:lcw1216/hajitu-Podcast.git main`
  （远端 `origin` 配的是 HTTPS 地址，本机直连可能超时；GitHub SSH 22 端口已验证可用。推送前先用 `git ls-remote` 确认远端无分叉，禁止强制推送覆盖他人提交。）
- 禁止提交密钥（`*.pem`）、`.env`、`acm.db*`、临时预览文件；这些已在 `.gitignore` 中，不要强行 `git add -f`。

## 前端文案约定
- 界面只保留标题、标签、按钮等必要文字，不要额外添加解释性说明段落或提示小字，除非用户明确要求。

## 项目结构
- `Podcast-web/`：React 19 + Vite 6 + Tailwind 4 + shadcn/ui 前端。多页入口在 `main.tsx` 按文件名切换（`index.html`、`probelm-set.html`、`acm-groupwork.html`、`admin.html`、`board.html`），新增页面需同步 `vite.config.ts` 的 `rollupOptions.input`。
- `board.html`（排行榜回放）：纯前端功能（`src/pages/board-page.tsx` + `src/lib/srk.ts`），解析 `srk 0.3.x` JSON（XCPCIO/algoUX 格式），默认 fetch 相对路径 `playground.srk.json`（在 `Podcast-web/public/` 随构建进入 `dist/`），支持本地文件选择/拖拽覆盖。计分规则取 `sorter.config`（`AC`/`FB` 为通过，`noPenaltyResults` 不计罚，`timePrecision`/`timeRounding` 取整），终榜名次排序为 `题数降序 → 罚时升序 → 原行序`。
  - 构建命令：`cd Podcast-web && npm run build`（含 `tsc -b`）。
- `Podcast/server.js`：Express + `better-sqlite3`（WAL 模式，开启外键约束）后端，监听 `PORT`（线上 3000）。数据库表结构迁移需幂等（先 `PRAGMA table_info` 检查再加列）。
- 管理员功能：`users.is_admin` 标识管理员；`/api/admin/*` 统一由 `requireAdmin` 校验；前端 `admin.html` 为独立后台，管理员在前台登录后导航栏显示“管理后台”入口并可免二次登录进入。
- 权限规则：只有管理员可以创建和删除比赛（`POST /api/contests`、`DELETE /api/contests/:id` 以及后台对应接口，前台大厅对非管理员隐藏按钮）；重置密码时管理员只能改自己的密码或普通用户的密码，不能重置其他管理员的密码（管理员目标非本人返回 403）。
- 比赛预约与信息修改：后台比赛管理走 `/api/admin/contests`（`POST` 新建并预约、`PUT` 修改名称与 `scheduled_at`、`POST /:id/start` 立即开始）。`contests.scheduled_at` 存 UTC `'YYYY-MM-DD HH:MM:SS'`，后端每 3 秒检查到点且 `started_at IS NULL` 的比赛并自动把 `started_at` 设为 `scheduled_at`。

## 线上部署拓扑（阿里云 47.103.145.220）
- SSH 连接：`ssh -i hajitu.pem -o BatchMode=yes -o StrictHostKeyChecking=no root@47.103.145.220`（或用 `ssh.md` 中的 `SSH_ASKPASS` 方式）。
- 线上有两套同名 PM2 记录，**只能重启 id 1**（`pm2 restart 1 --update-env`），id 0 是已停用的 `/root/hajitu-Podcast` 进程，不要执行 `pm2 restart acm-groupwork` 把 id 0 拉起来抢占端口。
- 运行中的后端与数据库：`/root/hajitu-podcast/Podcast/server.js`、`/root/hajitu-podcast/Podcast/acm.db`（Express 目录 `/root/hajitu-podcast/Podcast/` 也放了一份静态构建产物）。
- Nginx（`/www/server/panel/vhost/nginx/hajitu.conf`）静态目录：`/www/wwwroot/hajitu-podcast/Podcast/`，对外真实访问前缀是 `http://47.103.145.220/Podcast/`（站点根 `/` 返回 403 是原有状态）。
- 注意服务器 80 端口另有 `server_name 127.0.0.1` 的 `phpfpm_status.conf` 块，所以在服务器本机 `curl http://127.0.0.1/Podcast/...` 测不到本站点；测 Nginx 请带 `-H 'Host: 47.103.145.220'` 或直接用公网 IP。

## 部署步骤（服务器上）
1. 本地 `npm run build` 后，将 `Podcast/server.js` 和 `Podcast-web/dist` 上传到服务器 `/tmp/admin-deploy*` 临时目录。
2. 备份到 `/root/backup-admin*-时间戳/`：
   - 数据库用 `VACUUM INTO '<备份路径>'`（`better-sqlite3` 执行，单引号字符串字面量，不能用双引号）；
   - 备份当前 `server.js` 与各静态目录的 `*.html`。
3. 服务器上 `node --check` 校验 `server.js` 后覆盖运行目录文件；先复制 `dist/assets/*` 与 `problem-set-data.json`，再复制 `dist/*.html` 并 `chmod 644`。
4. 只重启 `pm2 restart 1 --update-env`。
5. 健康检查：`/api/contests` 返回 200、`/api/admin/me` 返回 `{"user":null}`、未登录 `/api/admin/overview` 返回 401，并对比部署前后用户/比赛/提交等行数不变。失败则自动用备份恢复 `server.js` 与 HTML 并重启 id 1。
6. 清理 `/tmp/admin-deploy*`，最后从本机 curl `http://47.103.145.220/Podcast/...` 做外网验证。

## 本地测试注意事项
- 不要在本地真实 `Podcast/acm.db` 上跑写测试；把 `server.js` 和 `dist` 复制到系统临时目录，用 `NODE_PATH=<仓库绝对路径>/Podcast/node_modules` 启动隔离实例，结束后关闭进程并清理。
- Windows Git Bash 下 `curl -d` 直接写中文容易变乱码，构造中文 JSON 测试数据请用 Node `fetch`（默认 UTF-8）。
