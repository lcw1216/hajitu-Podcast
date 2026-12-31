# 哈基图的博客

早期做的实验性网站，有一些天马行空的想法，但是现在已经完全沦为vp的工具了。

题目集希望以后会有时间和动力整点比较适合国人体质的。  
我从来没觉得打cf开心过(

## 虚拟竞赛

管理员在 `virtual-contest.html` 创建比赛，按 A–Z 顺序添加题面及隐藏测试。每题可导入 1–30 组 JSON 数据，输入和输出均为字符串。判题按空白分隔的内容比较。比赛配置请求上限为 10 MB。

```json
[
  { "input": "1 2\n", "output": "3\n" },
  { "input": "3 5\n", "output": "8\n" }
]
```

榜单使用包含逐次提交记录的 SRK JSON。个人 VP 按开赛时的题目、测试和榜单快照计时，与历史队伍按相同进度排名。到期后可重新开始。Java 入口为 Main。每场限 300 次提交，每分钟最多 10 次，每人同时只能有一份待评测代码。

### 评测环境

部署时一并更新 `Podcast/server.js`、`Podcast/vp.js`、`Podcast/judge.js` 和前端构建产物。评测依赖 Linux systemd 系统服务、用户命名空间、Bubblewrap、GNU timeout、G++、Python 3.11 和 JDK 11。挂载路径按 Alibaba Cloud Linux 3 配置。运行服务需具备创建 transient unit 和写入 /run 的权限。隔离不可用时禁止回退到宿主机直接执行。评测与站点共享内核，面向不受信任的大规模公开比赛时建议使用独立评测主机。

在仓库根目录运行 `node --test Podcast/test/vp.test.js` 验证临时数据库和权限。在配置好沙箱的 Linux 环境中运行 `VP_SANDBOX_TEST=1 node --test Podcast/test/vp.test.js` 额外验证三种语言及判题结果。

