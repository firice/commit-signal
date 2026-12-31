# CommitSignal

> 从公开 GitHub 提交里整理邮箱线索的纯前端分析台。打开就能用，不用后端，也不用注册。

[![build](https://github.com/firice/commit-signal/actions/workflows/ci.yml/badge.svg)](https://github.com/firice/commit-signal/actions/workflows/ci.yml)
[![stars](https://img.shields.io/github/stars/firice/commit-signal?style=flat-square&color=4f8cff&label=stars&v=1)](https://github.com/firice/commit-signal/stargazers)
[![forks](https://img.shields.io/github/forks/firice/commit-signal?style=flat-square&color=8b5cf6&label=forks&v=1)](https://github.com/firice/commit-signal/forks)
[![issues](https://img.shields.io/github/issues/firice/commit-signal?style=flat-square&label=issues&v=1)](https://github.com/firice/commit-signal/issues)
[![last commit](https://img.shields.io/github/last-commit/firice/commit-signal?style=flat-square&label=last%20commit&v=1)](https://github.com/firice/commit-signal/commits)
[![license](https://img.shields.io/github/license/firice/commit-signal?style=flat-square&color=34d399)](LICENSE)
[![image](https://img.shields.io/badge/ghcr.io-image-4f8cff?style=flat-square&logo=docker&logoColor=white)](https://github.com/firice/commit-signal/pkgs/container/commit-signal)
[![platform](https://img.shields.io/badge/platform-amd64%20%7C%20arm64-lightgrey?style=flat-square)](https://github.com/firice/commit-signal/pkgs/container/commit-signal)
[![linux.do](https://img.shields.io/badge/community-linux.do-0f172a?style=flat-square)](https://linux.do)
[![pages](https://img.shields.io/badge/demo-online-34d399?style=flat-square)](https://firice.github.io/commit-signal/)

![首页](docs/preview-home.jpg)

在线版：<https://firice.github.io/commit-signal/>，开箱就能查，不用自己部署。

五种数据入口：仓库提交、用户公开事件、提交搜索、Pull Request 提交、GraphQL 默认分支历史。
读到的邮箱会去重、按提交次数排序，标出来源和最近提交时间，GitHub 隐私邮箱单独打标。

## 跑起来

```bash
docker compose pull
docker compose up -d
```

打开 <http://localhost:8080> 就能用。换端口：`COMMIT_SIGNAL_PORT=9000 docker compose up -d`。

也可以直接拉镜像，镜像同时提供 amd64 和 arm64：

```bash
docker pull ghcr.io/firice/commit-signal:latest
```

从源码构建（不想用打包镜像时）：

```bash
docker compose -f docker-compose.yml -f docker-compose.build.yml up -d --build
```

它就是个静态站点，本地开发也简单：

```bash
pnpm install
pnpm dev        # 开发
pnpm build      # 产物在 dist/，丢到任何静态托管都行
```

`dist/` 用相对路径，放在域名根目录、子目录或者 GitHub Pages 项目页都能直接跑。

## 五种入口

![数据入口](docs/preview-sources.jpg)

| 入口 | 读的是什么 | 边界 |
| --- | --- | --- |
| 仓库提交 | `/repos/{owner}/{repo}/commits` 的 author 与 committer | 单页最多 100，可连续翻页 |
| 用户公开事件 | `/users/{user}/events/public` 里的 PushEvent | 只有近 30 天、最多 300 条事件 |
| 提交搜索 | `/search/commits`，默认补成 `author:` 查询 | 搜索索引约 1,000 条，限流更严 |
| Pull Request 提交 | 最近更新的 PR 及其提交 | 每个 PR 首页最多 100 个提交 |
| GraphQL 历史 | 默认分支历史 + 关联账号 | 需要 Token，按 points 限流 |

`per_page=100` 是单页上限，不是总量上限。界面上的「页数」决定实际读多少页，读得越多配额消耗越快。

## 结果长这样

![分析结果](docs/preview-result.jpg)

翻页读完后会给出邮箱线索数、去重后的提交数、隐私邮箱数，下面是逐条邮箱：

- 合并 author 与 committer 两个来源，按邮箱去重排序
- 每条带提交次数、最近时间、来自哪个入口、关联到的 GitHub 账号
- `noreply.github.com` 会单独标成「GitHub 隐私邮箱」，也能一键隐藏
- 支持筛选、复制单个邮箱、导出 JSON，最近 10 条查询留在本地历史里

> 上面的截图用的是虚构示例数据，真实结果只留在你浏览器的 localStorage 里。

## Token 和限流

不填 Token 也能读公开数据，只是 GitHub REST 未认证配额通常只有每小时 60 次；
填了个人访问令牌后一般有每小时 5,000 次，GraphQL 走独立 points 配额。

顶部会实时显示 `x-ratelimit-remaining` / `limit` / `reset`，撞到 401、403、404、422、429 会分别给提示。

Token 只写进当前浏览器的 `localStorage`，只发给 `api.github.com`，没有后端也没有统计脚本。
按最小权限创建，读公开仓库不需要任何写权限。

## 关于这些邮箱

提交里的邮箱来自提交创建时的 Git 配置，可能是个人邮箱、机器人地址或组织地址；
顶层的 `author` / `committer` 只表示 GitHub 能否把这个提交关联到账号，
既不代表邮箱已验证，也不代表这个地址现在还能收到信。

结果适合做公开数据审计、整理贡献者信息和核对历史身份。
请只用于合法用途，遵守 GitHub 条款和收件人的隐私预期——它不是用来群发邮件的名单。

## 自己部署

仓库自带的 `.github/workflows/deploy-pages.yml` 会在每次推 `main` 后自动发布到 GitHub Pages，
首次运行时还会自己把 Pages 站点建好（`configure-pages` 的 `enablement: true`），不用先去 Settings 点一遍。

想放到自己的域名或子目录，直接拿 `dist/` 丢过去就行——构建产物用的是相对路径。

## Star 曲线

<a href="https://www.star-history.com/#firice/commit-signal&Date">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="https://api.star-history.com/svg?repos=firice/commit-signal&type=Date&theme=dark">
    <img src="https://api.star-history.com/svg?repos=firice/commit-signal&type=Date" alt="commit-signal 的 Star 数量变化">
  </picture>
</a>

## 致谢

感谢 [LINUX DO](https://linux.do) 社区 —— 想法、测试和反馈都来自那里的讨论。

数据来自 [GitHub REST API](https://docs.github.com/en/rest) 与 [GraphQL API](https://docs.github.com/en/graphql)，
接口的 100 条单页上限、事件回溯窗口和搜索索引规则都以官方文档为准。

## 免责

本项目只读取 GitHub 已经公开的数据，不绕过任何权限，也拿不到别人的私有邮箱。
作者不对数据的完整性和时效性负责；如相关权利方有异议，停止使用并删除即可。

## 许可证

MITNC-1.1（MIT + No Capture）源码可用条款，不属于 OSI 开源许可证。详见 [LICENSE](LICENSE)。
