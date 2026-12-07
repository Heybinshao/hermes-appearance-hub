# hermes-appearance-hub · agent 工作约定

**这是什么**：外观整合插件的唯一源码仓，默认分支 `main` 即主线，运行现场由它生成。

## 两条路径别搞混

| 路径 | 角色 |
|---|---|
| `~/Projects/catalog-prep/hermes-appearance-hub/desktop/plugin.js` | **源**（改这里，`main` 分支） |
| `~/.hermes/desktop-plugins/hermes-appearance-hub/plugin.js` | **运行现场**（只由脚本写，不手改） |

## 产物落点与构建

改完源文件后，**唯一入口**：

```bash
node scripts/build-live.mjs
```

脚本做三件事：读仓库版 → 原样写现场 → 逐字节对账 + `node --check` 硬门禁。仓库自 2026-12 起是唯一真源（含 composer 输入框字体覆盖的过渡补丁，源码内注释「过渡补丁（官方修好 :lang() 分支即退役）」；该补丁退役时同步改脚本里的 `composerDecl` 计数断言）。现场不再有独有段，不要再引入 LIVE-ONLY 分叉。

## 怎么算完

1. `node scripts/build-live.mjs` 退出码 0，`node --check` 通过。
2. 桌面端重载插件，状态栏入口还在（语法坏掉会让整个插件加载失败、入口直接消失——踩过一次）。
3. 涉及主题/字体/缩放的改动，实际看一眼效果再算完。
4. `git diff` 只含目标改动。

## 不能动

- **不手跑裸 `cp`**——绕过语法门禁与逐字节对账；现场语法坏 = 整插件加载失败。同步只走 `node scripts/build-live.mjs`。
- **不原地手改现场**——仓库与现场会双向分叉，越迭代越乱。
- 判现场身份用 **blob 哈希对位**，不凭分支名新旧。

## 分支说明

- `main`：唯一主线与默认分支，同时供本地构建与 GitHub 首页 / 官方目录读取。

> 历史分支说明：旧 `line` worktree 已合并进 `main` 并清理；`v4` 合规迁移分支已于 2026-12 废弃删除（原 commit 保留在 tag `archive/v4-spike`，需要时 `git checkout archive/v4-spike` 可回溯）。

细节 → 参考库 `Hermes/07｜桌面插件开发实战.md`「外观插件仓 hermes-appearance-hub 工作流」节
