# hermes-appearance-hub-line · agent 工作约定

**这是什么**：外观整合插件的**工作副本**。`line` 分支是自用主线，运行现场由它生成。

## 三条路径别搞混

| 路径 | 角色 |
|---|---|
| `~/Projects/hermes-appearance-hub-line/desktop/plugin.js` | **源**（改这里） |
| `~/.hermes/desktop-plugins/hermes-appearance-hub/plugin.js` | **运行现场**（只由脚本写，不手改） |
| `~/Projects/catalog-prep/hermes-appearance-hub` | **主仓**（默认分支检出；本目录是它的 linked worktree） |

## 产物落点与构建

改完源文件后，**唯一入口**：

```bash
node scripts/build-live.mjs
```

脚本做三件事：读仓库版 → 把现场独有的 **LIVE-ONLY 段**（当前是 composer 输入框字体覆盖，绕官方 `:lang(zh)` 把 `--dt-font-sans` 挤到 fallback 末尾的 bug）插回去 → 写现场，每步带 assert。写盘后硬门禁 `node --check`。

## 怎么算完

1. `node scripts/build-live.mjs` 退出码 0，`node --check` 通过。
2. 桌面端重载插件，状态栏入口还在（语法坏掉会让整个插件加载失败、入口直接消失——踩过一次）。
3. 涉及主题/字体/缩放的改动，实际看一眼效果再算完。
4. `git diff` 只含目标改动。

## 不能动

- **不直接 `cp` 仓库文件到现场**——会抹掉 LIVE-ONLY 段，输入框字体立刻失效。
- **不原地手改现场**——仓库与现场会双向分叉，越迭代越乱。
- 不在 `catalog-prep/hermes-appearance-hub`（主仓）里改功能，那边是主仓检出，改功能一律在本目录。
- 判现场身份用 **blob 哈希对位**，不凭分支名新旧。

## 分支分工

| 分支 | 用途 |
|---|---|
| `line` | 自用主线，现场跑的就是它（当前所在） |
| `main` | 与 line 同步（同一 commit），仓库默认分支，供 GitHub 首页与官方目录读取 |

> `v4` 合规迁移分支已于 2026-12 废弃删除——官方 portal 壳字体改由 `--dt-font-chosen` 派生（`type.css` 里 `--portal-font-display: var(--dt-font-chosen, 'Oswald')`），line 已覆盖该能力。原 commit 保留在 tag `archive/v4-spike`，需要时 `git checkout archive/v4-spike` 可回溯。

细节 → 参考库 `Hermes/07｜桌面插件开发实战.md`「外观插件仓 hermes-appearance-hub 工作流」节
