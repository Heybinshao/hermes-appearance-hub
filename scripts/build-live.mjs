#!/usr/bin/env node
// 仓库 → 运行现场：单向同步 desktop/plugin.js（原样写入 + 校验）。
//
// 为什么不再有 LIVE-ONLY 拼接
//   早期运行现场带着一段仓库没有的代码（composer 输入框字体覆盖，绕官方
//   :lang(zh) 把 --dt-font-sans 挤到 fallback 末尾的 bug），脚本负责把它
//   插回仓库版再写现场。2026-12 该段已并入仓库 desktop/plugin.js 本体
//   （源码内注释「过渡补丁（官方修好 :lang() 分支即退役）」），仓库自此是
//   唯一真源、现场不再有独有内容，拼接逻辑随之退役。官方修好 :lang()
//   分支、删除该过渡段时，同步改掉下方 composerDecl 计数断言。
//
// 不手改现场、不手跑裸 cp：手改会让仓库与现场双向分叉；裸 cp 绕过语法
// 门禁——现场语法坏掉不是局部降级，是整插件加载失败、状态栏入口直接
// 消失（踩过一次）。固定走本脚本：读仓库版 → 写现场 → 逐字节对账 +
// node --check。
//
// 用法
//   node scripts/build-live.mjs                     # 用默认路径
//   node scripts/build-live.mjs <仓库plugin.js> <现场plugin.js>
//
// 依赖：仅 Node 内置模块（无 npm 依赖）。

import fs from 'node:fs'
import path from 'node:path'
import os from 'node:os'
import { execFileSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'

const HERE = path.dirname(fileURLToPath(import.meta.url))
const REPO_ROOT = path.resolve(HERE, '..')

const REPO = process.argv[2] || path.join(REPO_ROOT, 'desktop', 'plugin.js')
const LIVE = process.argv[3] || path.join(
  process.env.HOME || os.homedir(), '.hermes', 'desktop-plugins', 'hermes-appearance-hub', 'plugin.js'
)

function must(cond, msg) {
  if (!cond) {
    console.error('✗ 中止: ' + msg)
    process.exit(1)
  }
}

must(fs.existsSync(REPO), '找不到仓库文件: ' + REPO)
must(fs.existsSync(LIVE), '找不到运行现场: ' + LIVE + '\n  现场目录由宿主创建；若路径变了请显式传第二个参数')

const src = fs.readFileSync(REPO, 'utf8')

// 过渡补丁形状断言：声明 + 拼接共 2 处 composerDecl。退役该补丁时一并改这里。
must((src.match(/composerDecl/g) || []).length === 2,
  'composerDecl 出现次数异常（期望 2：声明 + 拼接）——过渡补丁形状变了，先核对再同步')
must(!src.includes('LIVE-ONLY（未进仓库'), '源码里出现已退役的 LIVE-ONLY 标记——真源已在仓库，不要再分叉')

fs.writeFileSync(LIVE, src)

// 写盘后对账：现场必须与仓库逐字一致，再过语法门禁
const check = fs.readFileSync(LIVE, 'utf8')
must(check === src, '写盘后对账失败：现场与仓库不一致')
const tmp = path.join(os.tmpdir(), 'hub-live-check-' + process.pid + '.mjs')
fs.writeFileSync(tmp, check.split('\n').filter((l) => !/^import /.test(l)).join('\n'))
try {
  execFileSync(process.execPath, ['--check', tmp], { stdio: 'pipe' })
} catch (e) {
  console.error('✗ 中止：生成结果语法不通过，现场已写入但不可用，请从备份恢复')
  console.error(String(e.stderr || e.message).split('\n').slice(0, 6).join('\n'))
  process.exit(1)
} finally {
  try { fs.unlinkSync(tmp) } catch {}
}

console.log('✓ 已生成运行现场')
console.log('  仓库源: ' + REPO)
console.log('  现场:   ' + LIVE)
console.log('  与仓库一致: 是（逐字节）')
console.log('  composerDecl 计数: ' + (check.match(/composerDecl/g) || []).length)
console.log('  行数: ' + check.split('\n').length)
console.log('\n提示：磁盘插件 5s 热加载，重开浮窗即可生效（改桌面端自身才需要 ⌘Q）。')
