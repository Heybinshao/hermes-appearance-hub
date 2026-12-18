/**
 * Hermes Appearance Hub — 外观整合面板。
 *
 * 用法：
 *   - 状态栏「外观」按钮 → 标准状态栏弹窗（DropdownMenu，与核心工具一致），
 *     主题（自动跟随官方）/语言/字体/纸纹/界面缩放/聊天文字大小/标签栏/密度/
 *     聊天背景/消息气泡/窗口透明/开场标识即时生效。
 *   - 「界面缩放」直接驱动 Hermes 原生缩放（window.hermesDesktop.zoom.setPercent）
 *     —— 与 Settings → Appearance → 界面缩放、View 菜单同一套机制，互相实时同步。
 *   - 状态栏右键菜单可勾选显示/隐藏本入口（toggleLabel）。
 *
 * 机制：注入/移除均用本插件专属 DOM id；
 *       插件被禁用/重载时 onDispose 清理全部注入，不留残留。
 *       状态栏入口用 declarative data 通道（variant:'menu' + menuContent），
 *       不自定义 Popover —— 与核心状态栏工具同一条渲染路径，最稳。
 */
import { haptic, host, icons, SegmentedControl, Input, Textarea, DropdownMenu, DropdownMenuTrigger, DropdownMenuContent, DropdownMenuItem, usePluginI18n, useI18n, useTheme, requestTheme, THEMES_AREA } from '@hermes/plugin-sdk'
import { useState, useEffect, useRef, useMemo } from 'react'
import { jsx, jsxs } from 'react/jsx-runtime'

// ── i18n 文案树（跟随 app 的 display.language，解析链：当前 locale → en → 键名）──
// 与官方设置页用词对齐（i18n/en.ts、zh.ts、zh-hant.ts appearance 段）；
// 仅插件特有概念（纸纹配方档位、单双栏布局）为自有翻译。主题名不翻译。
export const LOCALES = {
  en: {
    statusbar: { label: 'Appearance', title: 'Appearance Settings', toggleLabel: 'Appearance Settings' },
    language: { title: 'Language', desc: 'Choose the language for the desktop interface.' },
    theme: {
      title: 'Appearance',
      titleDesc: 'Pick a fixed mode or let Hermes follow your system setting.',
      modeLight: 'Light', modeDark: 'Dark', modeSystem: 'System',
      gridTitle: 'Theme',
      gridDesc: 'Desktop palettes only. The selected mode is applied on top.'
    },
    font: { title: 'LXGW Fonts', desc: 'UI font · latest action wins vs official chat font', yieldNote: 'LXGW takes over; edit the chat font in Settings to hand control back.' },
    paper: {
      title: 'Paper Texture', desc: 'Fine paper grain · stays neutral in light and dark (active row highlighted)',
      recipeLight: 'Light', recipeDark: 'Dark',
      tiers: { faint: 'Faint', soft: 'Light', medium: 'Medium', rich: 'Rich' }
    },
    tabstrip: { title: 'Tab Strip', desc: 'Show tabs above a zone. Auto hides them when a zone holds a single pane.', auto: 'Auto', always: 'Always', never: 'Never' },
    density: { title: 'Session List Density', desc: 'Choose how much context appears beneath session titles in the sidebar.', compact: 'Compact', comfortable: 'Comfortable', detailed: 'Detailed' },
    bubble: { title: 'Message Bubbles', desc: 'How transparent your own messages are. 0 is solid, 100 keeps only the outline.' },
    backdrop: { title: 'Chat Backdrop', desc: 'The faint statue image behind the conversation.', off: 'Off', on: 'On' },
    artwork: {
      title: 'Backdrop Art', desc: 'Theme artwork behind the redesigned desktop (Hermes Portal theme).', off: 'Off', on: 'On',
      rotate: 'Rotate', rotateNote: 'Rotating swaps the picture on the next launch, not right away.', faint: 'Very faint'
    },
    portal: { title: 'Redesigned interface', desc: 'Uses the new navigation, sidebar and conversation layout. Turn off to return to the classic interface.', classic: 'Classic', portal: 'New', unavailable: 'Needs a newer Hermes Desktop — nothing is broken' },
    accent: {
      title: 'Accent', desc: 'Brand accent colour for the redesigned desktop.',
      colors: { blue: 'Blue', violet: 'Violet', pink: 'Pink', red: 'Red', orange: 'Orange', yellow: 'Yellow', green: 'Green', cyan: 'Cyan' }
    },
    spacing: { title: 'Spacing', desc: 'How much room rows take in lists and the sidebar.', comfortable: 'Comfortable', compact: 'Compact' },
    sidebarView: { title: 'Sidebar view', desc: 'How agent cards appear in the chat sidebar.', cards: 'Default', slim: 'Compact', rows: 'Extra compact' },
    readingWidth: { title: 'Reading Width', desc: 'How wide chat messages and the composer stretch on large monitors.', comfortable: 'Normal', wide: 'Wide', full: 'Full' },
    interfaceMode: { title: 'Interface Mode', desc: 'Simple keeps only the conversation; Developer shows full panels and tools.', simple: 'Simple', advanced: 'Developer' },
    composerWidth: {
      title: 'New chat width', desc: 'Widens the centered composer on a new chat only. Once a conversation starts, width follows Reading width.',
      comfortable: 'Normal', wide: 'Wide', wider: 'Wider', full: 'Full'
    },
    polish: { title: 'Composer Polish', desc: 'Drops the line along the bottom of the new desktop composer and rounds its bottom corners. Off leaves the stock look untouched.', off: 'Off', on: 'On' },
    logo: { title: 'Logo Swap', desc: 'Replaces the wing badge at the top-left with the Hermes app icon (the girl mark). Off leaves the stock badge untouched.', off: 'Off', on: 'On' },
    translucency: {
      title: 'Window Translucency', desc: 'See your desktop through the whole window, text and all. Tuned separately for light and dark.',
      clear: 'Clear', glass: 'Glass',
      tint: 'Tint', intensityLabel: 'Intensity', fade: 'Fade',
      materialTitle: 'Frost',
      materials: { 'under-window': 'Deep', popover: 'Soft', titlebar: 'Bright', header: 'Glare' },
      scopeTitle: 'Area',
      scopes: { window: 'Whole window', sidebar: 'Sidebar only' }
    },
    intro: {
      title: 'Welcome screen', desc: 'Wordmark and prompt on an empty chat.', off: 'Off', on: 'On',
      classicShellTitle: 'Intro Splash', classicShellDesc: 'The logo and prompt shown on an empty chat.',
      native: 'Native', classic: 'Classic', custom: 'Custom',
      classicDesc: 'The original splash: "HERMES AGENT" set in the Collapse Bold display face (font embedded in this plugin).',
      headlinePlaceholder: 'Wordmark, e.g. BINSHAO', taglinePlaceholder: 'Prompt (leave empty to follow native random copy)'
    },
    behavior: {
      title: 'Chat Behavior',
      toolView: 'Tool Call Display', toolViewDesc: 'Product hides raw tool payloads; Technical shows full input/output.', product: 'Product', technical: 'Technical',
      hideDiffs: 'Hide Code Diffs', hideDiffsDesc: 'Show file edits as a one-line summary of lines added and removed.',
      reasoning: 'Collapse Thinking by Default', reasoningDesc: 'Keep streamed reasoning available without expanding it until you open it.',
      timeline: 'Thread timeline', timelineDesc: 'Navigation bars along the right edge of a conversation.',
      classicTimeline: 'Hide thread timeline bars', classicTimelineDesc: 'Hide the navigation bars along the right edge of each conversation.',
      embeds: 'Inline Embeds', embedsDesc: 'Rich previews from third-party sites (YouTube, X, …). Ask shows a placeholder; Always auto-loads; Off keeps plain links.', ask: 'Ask', always: 'Always', offEmbed: 'Off',
      reactions: 'Message Reactions', reactionsDesc: 'Emoji tapbacks on messages, both ways.',
      vibeHearts: 'Vibe hearts', vibeHeartsDesc: 'Floating hearts when you say thanks.',
      classicVibeHearts: 'Vibe Hearts',
      popout: 'Floating Composer', popoutDesc: 'Allow dragging the composer out of its dock. Off locks it at the bottom.',
      autopredict: 'Composer autopredict', autopredictDesc: 'Show inline ghost-text completions from past prompts and next-message suggestions while typing.',
      edgeReveal: 'Reveal Hidden Sidebars on Edge Hover', edgeRevealDesc: 'Pressing the pointer against a window edge slides in a hidden sidebar or files pane. Off keeps them closed until you use its toggle or shortcut.',
      appActions: 'App Actions', appActionsDesc: 'Where Settings, Layout, and HUD sit in the titlebar. Right leaves room for tabs.', left: 'Left', right: 'Right'
    },
    textDirection: {
      title: 'Text direction', desc: 'Auto follows each paragraph’s first letter. Code stays left-to-right.', auto: 'Auto', ltr: 'LTR', rtl: 'RTL',
      classicTitle: 'Text direction', classicLtr: 'Left-to-right', classicRtl: 'Right-to-left',
      classicDesc: 'How chat messages and the composer choose their direction. Auto follows the first letter of each paragraph; pick a direction when mixed text lines up the wrong way. Code always stays left-to-right.'
    },
    desktop: {
      pet: 'Desktop Pet', petDesc: 'Show or hide your floating mascot on screen.', petUnavailable: 'Gateway not connected — open a session first.', petNone: 'No pet installed yet — adopt one in Settings → Appearance → Desktop Pet.',
      pricing: 'Model Pricing', pricingDesc: 'Show per-million-token prices in the model picker.',
      tips: 'Tips & guided tours', tipsDesc: 'Occasional hints as you get familiar with the app. Turns off after 30 days.',
      classicTips: 'In-App Tips', classicTipsDesc: 'Occasional hints from the app and Hermes. Each tip appears once. Turns off automatically after your first 30 days; you can turn it back on.',
      classicTours: 'Guided Tours', classicToursDesc: 'Let Hermes spotlight each step as it guides you through the app. Turns off automatically after your first 30 days; you can turn it back on.',
      keepAwake: 'Keep Awake', keepAwakeDesc: 'Stop the computer from sleeping during long runs.', keepAwakeOff: 'Off', keepAwakeWorking: 'Working', keepAwakeAlways: 'Always',
      tray: 'Minimize to Tray', trayDesc: 'Keep Hermes running in the system tray when closing the window.'
    },
    zoom: { title: 'UI Scale', desc: 'Native scaling · synced with Settings/View menu' },
    chatScale: { title: 'Chat Text Size', desc: 'Adjusts chat text and composer font size relative to UI scale. Sidebar and controls keep their size.' },
    footer: { tip: 'Hover any setting for details · Changes apply instantly · Desktop-wide' },
    notify: { ready: 'Appearance Hub ready — use the Appearance toggle in the status bar', failed: 'Appearance Hub injection failed: ' }
  },
  zh: {
    statusbar: { label: '外观', title: '外观设置', toggleLabel: '外观设置' },
    language: { title: '语言', desc: '选择桌面界面的语言。' },
    theme: {
      title: '外观',
      titleDesc: '选择固定模式，或让 Hermes 跟随系统设置。',
      modeLight: '明亮', modeDark: '暗色', modeSystem: '跟随系统',
      gridTitle: '主题',
      gridDesc: '仅桌面端调色板。所选模式叠加其上。'
    },
    font: { title: '霞鹜文楷', desc: '界面字体 · 与官方聊天字体按最后操作优先', yieldNote: '霞鹜文楷已接管界面字体；在官方设置页改聊天字体即可切回。' },
    paper: {
      title: '纸纹模拟', desc: '细颗粒纸纹 · 浅不发灰、暗不泛白 · 高亮行为当前生效模式',
      recipeLight: '明亮质感', recipeDark: '暗色质感',
      tiers: { faint: '极轻', soft: '轻柔', medium: '适中', rich: '浓郁' }
    },
    tabstrip: { title: '标签栏', desc: '在分区上方显示标签。自动模式会在分区只有一个面板时隐藏标签。', auto: '自动', always: '始终', never: '从不' },
    density: { title: '会话列表密度', desc: '选择侧边栏会话标题下方显示的信息量。', compact: '紧凑', comfortable: '舒适', detailed: '详细' },
    bubble: { title: '消息气泡', desc: '你自己的消息有多透明。0 为不透明，100 时只保留边框。' },
    backdrop: { title: '聊天背景', desc: '对话后方那张淡淡的雕像图片', off: '关', on: '开' },
    artwork: {
      title: '背景图案', desc: '在应用背景中显示图案；轮换会在每次启动时换一张。', off: '关', on: '开',
      rotate: '轮换', rotateNote: '轮换在下次启动才换图，点了当场不变。', faint: '极淡'
    },
    portal: { title: '全新界面', desc: '使用全新的导航、侧边栏和对话布局。关闭后恢复经典界面。', classic: '经典', portal: '全新', unavailable: '需搭载新版桌面端 — 非故障' },
    accent: {
      title: '强调色', desc: '全新界面的品牌强调色（8 色可选，即时生效）。',
      colors: { blue: '蓝', violet: '紫', pink: '粉', red: '红', orange: '橙', yellow: '黄', green: '绿', cyan: '青' }
    },
    spacing: { title: '间距', desc: '列表和侧边栏中每行占用的空间。', comfortable: '舒适', compact: '紧凑' },
    sidebarView: { title: '侧边栏视图', desc: '聊天侧栏的形态：双行卡片或更高密度的单行列表。', cards: '默认', slim: '紧凑', rows: '超紧凑' },
    readingWidth: { title: '阅读宽度', desc: '在大屏幕上对话消息与输入框可展开的宽度。', comfortable: '舒适', wide: '宽屏', full: '全宽' },
    interfaceMode: { title: '界面模式', desc: '简洁模式专注对话，隐藏状态栏与开发工具；开发者模式保留全部面板与控制。', simple: '简洁', advanced: '开发者' },
    composerWidth: {
      title: '新建会话输入框宽度', desc: '只加宽新建会话时居中的输入框。进入对话后宽度由「阅读宽度」决定。',
      comfortable: '标准', wide: '宽', wider: '更宽', full: '全宽'
    },
    polish: { title: '输入框优化', desc: '收掉新桌面输入框底部的横线、把底部改成圆角；关掉即完全回到官方原样。', off: '关', on: '开' },
    logo: { title: 'Logo 替换', desc: '把左上角那个蓝底翅膀徽标换成 Hermes 的应用图标（女孩头像）；关掉即官方原样。', off: '关', on: '开' },
    translucency: {
      title: '窗口透明', desc: '让整个窗口（包括文字）透出桌面。明暗模式分别调节。',
      clear: '透明', glass: '玻璃',
      tint: '色调', intensityLabel: '强度', fade: '淡出',
      materialTitle: '磨砂质感',
      materials: { 'under-window': '深邃', popover: '柔和', titlebar: '明亮', header: '透亮' },
      scopeTitle: '应用范围',
      scopes: { window: '整个窗口', sidebar: '仅侧边栏' }
    },
    intro: {
      title: '欢迎界面', desc: '空白对话中的标志和提示。', off: '关', on: '开',
      // 经典界面官方名（zh.ts:824）
      classicShellTitle: '开场标识', classicShellDesc: '空白对话中显示的标志和提示语。',
      native: '原生文案', classic: '经典字标', custom: '自定义',
      classicDesc: '官方旧版样式：「HERMES AGENT」以 Collapse Bold 显示字体呈现（字体文件已内嵌本插件，离线可用）。',
      headlinePlaceholder: '字标，如 BINSHAO', taglinePlaceholder: '提示语（留空跟随原生随机文案）'
    },
    behavior: {
      title: '对话行为',
      toolView: '工具调用显示', toolViewDesc: '产品模式隐藏原始工具数据；技术模式显示完整输入/输出。', product: '产品', technical: '技术',
      hideDiffs: '隐藏代码差异', hideDiffsDesc: '将文件编辑显示为新增和删除行数的一行摘要。',
      reasoning: '默认折叠推理过程', reasoningDesc: '保留流式推理内容，但在你打开前保持折叠。',
      timeline: '对话时间线', timelineDesc: '对话右侧边缘的导航条。',
      // 经典界面官方名（zh.ts:764）：隐藏语义
      classicTimeline: '隐藏对话时间线条', classicTimelineDesc: '隐藏每个对话右侧边缘的导航条。',
      embeds: '内嵌预览', embedsDesc: '富预览会从第三方网站（YouTube、X 等）加载。询问会在你允许前显示占位符；总是会自动加载；关闭则保留纯链接。', ask: '询问', always: '总是', offEmbed: '关闭',
      reactions: '消息回应', reactionsDesc: 'iMessage 风格的表情回应 — 你可以给消息添加回应，Hermes 也能回应你的消息。',
      vibeHearts: '爱心特效', vibeHeartsDesc: '当你说谢谢、爱你、good bot 或发送爱心时飘出的爱心。与上方的消息回应是两回事。',
      // 经典界面官方名（zh.ts:839）
      classicVibeHearts: '心情爱心',
          classicVibeHeartsDesc: '当你说谢谢、爱你、good bot 或发送爱心时飘出的爱心。与上方的消息回应是两回事。',
      popout: '悬浮输入框', popoutDesc: '允许将输入框拖出底部停靠区。关闭后，输入框会锁定在底部。',
      autopredict: '输入框自动预测', autopredictDesc: '输入时以内联幽灵文字显示来自历史提示的补全和下一条消息建议。',
      edgeReveal: '悬停窗口边缘时展开隐藏侧边栏', edgeRevealDesc: '将指针移到窗口边缘时会滑出隐藏的侧边栏或文件面板。关闭后，只有使用切换按钮或快捷键才会打开。',
      appActions: '应用操作', appActionsDesc: '设置、布局和 HUD 放在标题栏左侧还是右侧。选右侧可给标签留出左边空间。', left: '左侧', right: '右侧'
    },
    textDirection: {
      title: '文字方向', desc: '设置聊天消息和输入框的文字方向。“自动”根据每段的第一个字母判断；混合文本排列不对时，可手动选择方向。代码始终从左到右显示。', auto: '自动', ltr: '左到右', rtl: '右到左',
      // 经典界面官方名（zh.ts:820/823）：全新界面用上面这套（advanced-copy.ts:147）
      classicTitle: '文本方向', classicLtr: '从左到右', classicRtl: '从右到左',
      classicDesc: '设置聊天消息和输入框的文字方向。“自动”根据每段的第一个字母判断；混合文本排列不对时，可手动选择方向。代码始终从左到右显示。'
    },
    desktop: {
      pet: '桌面宠物', petDesc: '控制屏幕浮空小宠物的显示与隐藏（按当前 profile 生效）。', petUnavailable: '网关未就绪，暂不可切换宠物。', petNone: '尚未领养宠物，请先到「设置 → 外观 → 桌面宠物」挑选一只。',
      pricing: '模型价格', pricingDesc: '在模型选择器中显示每百万 token 的输入、输出和缓存读取价格。',
      tips: '提示与引导导览', tipsDesc: '在熟悉应用时偶尔显示提示。30 天后自动关闭。',
      // 经典界面官方拆成两行（zh.ts:832/836）
      classicTips: '应用内提示', classicTipsDesc: '偶尔显示来自应用和 Hermes 的提示，每条提示只出现一次。开始使用满30天后自动关闭，你可以重新开启。',
      classicTours: '引导导览', classicToursDesc: '让 Hermes 逐步高亮每个位置，带你熟悉应用。开始使用满30天后自动关闭，你可以重新开启。',
      keepAwake: '保持电脑唤醒', keepAwakeDesc: '阻止本机休眠。“运行期间”仅在有回合进行时生效，通宵运行得以继续，又不会让笔记本整周保持唤醒。屏幕仍可变暗。', keepAwakeOff: '关闭', keepAwakeWorking: '工作中', keepAwakeAlways: '始终',
      tray: '最小化到托盘', trayDesc: '关闭窗口时让 Hermes 留在系统托盘继续运行。'
    },
    zoom: { title: '界面缩放', desc: '缩放整个应用的文字和界面，与系统设置/View 菜单同步。' },
    chatScale: { title: '聊天文字大小', desc: '相对于界面缩放调整对话文字和消息输入框的字号。侧边栏和控件大小保持不变。' },
    footer: { tip: '悬停任一设置项查看说明 · 改动即时生效 · 全桌面生效' },
    notify: { ready: '外观 Hub 已就绪 — 状态栏「外观」开关', failed: '外观 Hub 注入失败: ' }
  },
  'zh-hant': {
    statusbar: { label: '外觀', title: '外觀設定', toggleLabel: '外觀設定' },
    language: { title: '語言', desc: '選擇桌面介面的語言。' },
    theme: {
      title: '外觀',
      titleDesc: '選擇固定模式，或讓 Hermes 跟隨系統設定。',
      modeLight: '明亮', modeDark: '深色', modeSystem: '跟隨系統',
      gridTitle: '主題',
      gridDesc: '僅限桌面端的調色盤。所選模式會套用在其上。'
    },
    font: { title: '霞鶩文楷', desc: '介面字型 · 與官方聊天字型按最後操作優先', yieldNote: '霞鶩文楷已接管介面字型；在官方設定頁改聊天字型即可切回。' },
    paper: {
      title: '紙紋模擬', desc: '細顆粒紙紋 · 淺不發灰、暗不泛白 · 高亮列為目前生效模式',
      recipeLight: '明亮質感', recipeDark: '暗色質感',
      tiers: { faint: '極輕', soft: '輕柔', medium: '適中', rich: '濃郁' }
    },
    tabstrip: { title: '分頁列', desc: '在分區上方顯示分頁。自動模式會在分區只有一個面板時隱藏分頁。', auto: '自動', always: '一律', never: '永不' },
    density: { title: '工作階段列表密度', desc: '選擇側邊欄工作階段標題下方顯示的資訊量。', compact: '緊湊', comfortable: '舒適', detailed: '詳細' },
    bubble: { title: '訊息氣泡', desc: '你自己的訊息有多透明。0 為不透明，100 時只保留邊框。' },
    backdrop: { title: '聊天背景', desc: '對話後方那張淡淡的雕像圖片。', off: '關閉', on: '開啟' },
    artwork: {
      title: '背景圖案', desc: '在應用程式背景中顯示圖案；輪換會在每次啟動時換一張。', off: '關閉', on: '開啟',
      rotate: '輪換', rotateNote: '輪換在下次啟動才換圖，點了當場不變。', faint: '極淡'
    },
    portal: { title: '全新介面', desc: '使用全新的導覽、側邊欄和對話版面。關閉後恢復經典介面。', classic: '經典', portal: '全新', unavailable: '需搭載新版桌面端 — 非故障' },
    accent: {
      title: '強調色', desc: '全新介面的品牌強調色（8 色可選，即時生效）。',
      colors: { blue: '藍', violet: '紫', pink: '粉', red: '紅', orange: '橙', yellow: '黃', green: '綠', cyan: '青' }
    },
    spacing: { title: '間距', desc: '清單和側邊欄中每列佔用的空間。', comfortable: '舒適', compact: '緊湊' },
    sidebarView: { title: '側邊欄檢視', desc: '聊天側欄的形態：雙行卡片或更高密度的單行列表。', cards: '預設', slim: '緊湊', rows: '超緊湊' },
    readingWidth: { title: '閱讀寬度', desc: '在大螢幕上對話訊息與輸入框可展開的寬度。', comfortable: '舒適', wide: '寬螢幕', full: '全寬' },
    interfaceMode: { title: '介面模式', desc: '簡潔模式專注對話，隱藏狀態列與開發工具；開發者模式保留全部面板與控制。', simple: '簡潔', advanced: '開發者' },
    composerWidth: {
      title: '新建對話輸入框寬度', desc: '只加寬新建對話時居中的輸入框。進入對話後寬度由「閱讀寬度」決定。',
      comfortable: '標準', wide: '寬', wider: '更寬', full: '全寬'
    },
    polish: { title: '輸入框優化', desc: '收掉新桌面輸入框底部的橫線、把底部改成圓角；關閉即完全回到官方原樣。', off: '關閉', on: '開啟' },
    logo: { title: 'Logo 替換', desc: '把左上角那個藍底翅膀徽標換成 Hermes 的應用程式圖示（女孩頭像）；關閉即官方原樣。', off: '關閉', on: '開啟' },
    translucency: {
      title: '視窗透明', desc: '讓整個視窗（包括文字）透出桌面。明暗模式分別調節。',
      clear: '透明', glass: '玻璃',
      tint: '色調', intensityLabel: '強度', fade: '淡出',
      materialTitle: '磨砂質感',
      materials: { 'under-window': '深邃', popover: '柔和', titlebar: '明亮', header: '透亮' },
      scopeTitle: '套用範圍',
      scopes: { window: '整個視窗', sidebar: '僅側邊欄' }
    },
    intro: {
      title: '歡迎介面', desc: '空白對話中的標誌和提示。', off: '關閉', on: '開啟',
      // 經典介面官方名
      classicShellTitle: '開場標識', classicShellDesc: '空白對話中顯示的字標和提示語。',
      native: '原生文案', classic: '經典字標', custom: '自訂',
      classicDesc: '官方舊版樣式：「HERMES AGENT」以 Collapse Bold 顯示字體呈現（字體檔案已內嵌本外掛，離線可用）。',
      headlinePlaceholder: '字標，例如 BINSHAO', taglinePlaceholder: '提示語（留空跟隨原生隨機文案）'
    },
    behavior: {
      title: '對話行為',
      toolView: '工具呼叫顯示', toolViewDesc: '產品模式會隱藏原始工具 payload；技術模式會顯示完整輸入/輸出。', product: '產品', technical: '技術',
      hideDiffs: '隱藏程式碼差異', hideDiffsDesc: '將檔案編輯顯示為新增與刪除行數的一行摘要。',
      reasoning: '預設摺疊推理過程', reasoningDesc: '保留串流推理內容，但在您開啟前維持摺疊。',
      timeline: '對話時間軸', timelineDesc: '對話右側邊緣的導覽列。',
      classicTimeline: '隱藏對話時間軸線', classicTimelineDesc: '隱藏每個對話右側邊緣的導覽列。',
      embeds: '內嵌預覽', embedsDesc: '豐富預覽會從第三方網站（YouTube、X 等）載入。詢問會在你允許前顯示佔位符；一律會自動載入；關閉則保留純連結。', ask: '詢問', always: '一律', offEmbed: '關閉',
      reactions: '訊息回應', reactionsDesc: '雙向的訊息表情回應。',
      vibeHearts: '愛心特效', vibeHeartsDesc: '道謝時飄出浮空愛心。',
      classicVibeHearts: '心情愛心',
      popout: '懸浮輸入框', popoutDesc: '允許將輸入框拖出底部停靠區。關閉後，輸入框會鎖定在底部。',
      autopredict: '輸入框自動預測', autopredictDesc: '輸入時以內聯幽靈文字顯示來自歷史提示的補全與下一則訊息建議。',
      edgeReveal: '游標停在視窗邊緣時展開隱藏側邊欄', edgeRevealDesc: '將指標移到視窗邊緣時會滑出隱藏的側邊欄或檔案面板。關閉後，只有使用切換按鈕或快速鍵才會開啟。',
      appActions: '應用操作', appActionsDesc: '設定、版面與 HUD 放在標題列左側或右側。選右側可把左側留給分頁。', left: '左側', right: '右側'
    },
    textDirection: {
      title: '文字方向', desc: '自動會依據每段的第一個字母；程式碼一律由左至右。', auto: '自動', ltr: '左到右', rtl: '右到左',
      classicTitle: '文字方向', classicLtr: '由左至右', classicRtl: '由右至左',
      classicDesc: '設定聊天訊息與輸入框的文字方向。「自動」依每段第一個字母判斷；混合文字排列不對時可手動選擇。程式碼一律由左至右顯示。'
    },
    desktop: {
      pet: '桌面寵物', petDesc: '控制螢幕浮空小寵物的顯示與隱藏（依目前 profile 生效）。', petUnavailable: '閘道未就緒，暫不可切換寵物。', petNone: '尚未領養寵物，請先至「設定 → 外觀 → 桌面寵物」挑選一隻。',
      pricing: '模型價格', pricingDesc: '在模型選擇器中顯示每百萬 token 的參考價格。',
      tips: '提示與導覽', tipsDesc: '熟悉應用程式時偶爾顯示提示。30 天後自動關閉。',
      classicTips: '應用程式內提示', classicTipsDesc: '偶爾顯示來自應用程式和 Hermes 的提示，每則提示只出現一次。開始使用滿 30 天後自動關閉，你可以重新開啟。',
      classicTours: '引導導覽', classicToursDesc: '讓 Hermes 逐步標示每個位置，帶你熟悉應用程式。開始使用滿 30 天後自動關閉，你可以重新開啟。',
      keepAwake: '保持電腦喚醒', keepAwakeDesc: '在長時間任務執行期間阻止電腦自動休眠。', keepAwakeOff: '關閉', keepAwakeWorking: '工作中', keepAwakeAlways: '一律',
      tray: '最小化至系統列', trayDesc: '關閉視窗時讓 Hermes 留在系統列繼續執行。'
    },
    zoom: { title: '介面縮放', desc: '縮放整個應用程式的文字與介面，與設定/檢視選單同步。' },
    chatScale: { title: '聊天文字大小', desc: '相對於介面縮放調整對話文字和訊息輸入框的字級。側邊欄與控制項大小保持不變。' },
    footer: { tip: '懸停任一設定項查看說明 · 變更即時生效 · 全桌面生效' },
    notify: { ready: '外觀 Hub 已就緒 — 狀態列「外觀」開關', failed: '外觀 Hub 注入失敗: ' }
  }
}

const ID = 'hermes-appearance-hub'
const PAPER_KEY = 'paper.enabled'
const FONT_KEY = 'font.enabled'
// 字体归属仲裁（最后动作胜）：'hub'=文楷接管（注入 sans），'official'=官方聊天字体在场。
// 仅在文楷开关开着时有意义；关=无注入，天然官方接管，不需要记。默认 hub=v3.0.0 前行为，老用户零打扰。
const FONT_WINNER_KEY = 'font.winner'
const WELCOME_KEY = 'welcome-v1'

// 界面缩放档位：直接复用 Hermes 原生预设（90/100/110/125/150/175 均为原生支持值）。
// 与官方 Settings UI_SCALE_PRESETS 对齐（appearance-settings.tsx）——90% 是官方
// 「实际大小」基准（Cmd+0 落点，electron/zoom.ts DEFAULT_ZOOM_LEVEL），缺了它
// Cmd+0 后没有任何按钮高亮。
// id 用字符串（SegmentedControl<T extends string> 要求），percent 用于调原生接口。
const ZOOM_OPTIONS = [
  { id: '90', label: '90%', percent: 90 },
  { id: '100', label: '100%', percent: 100 },
  { id: '110', label: '110%', percent: 110 },
  { id: '125', label: '125%', percent: 125 },
  { id: '150', label: '150%', percent: 150 },
  { id: '175', label: '175%', percent: 175 }
]

// 聊天文字大小档位：与官方 CHAT_TEXT_SCALE_PRESETS 对齐（store/chat-text-scale.ts，
// 官方默认 110%）。走 host.settings 网关的 chatTextScale 键——写即官方 setter，
// 落盘归官方，与 Settings → Appearance → 聊天文字大小双向同步。
// id 用字符串（SegmentedControl<T extends string> 要求），写入时转 Number。
const CHAT_SCALE_OPTIONS = [
  { id: '90', label: '90%' },
  { id: '100', label: '100%' },
  { id: '110', label: '110%' },
  { id: '125', label: '125%' },
  { id: '150', label: '150%' },
  { id: '175', label: '175%' }
]

const PAPER_LAYER_ID = ID + '-paper'
const FONT_STYLE_ID = ID + '-font-style'

// ── 开场标识（intro splash）─────────────────────────────────────────
// 原生机制：src/store/intro-splash.ts 用 localStorage 键 hermes.desktop.intro-splash.v1
// （storedBoolean 只在模块加载读一次，无 storage 监听 → 写键仅重启后生效，
//   即时生效全靠本插件的 CSS 注入层）。渲染钩子：[data-slot="aui_intro"]，
//   字标 = p.fit-text（双 span 测量结构），提示语 = p.fit-text 相邻的 p。
const INTRO_MODE_KEY = 'intro.mode'            // 'native' | 'custom' | 'off'
const INTRO_HEADLINE_KEY = 'intro.headline'    // 自定义字标
const INTRO_TAGLINE_KEY = 'intro.tagline'      // 自定义提示语（空 = 跟随原生随机文案）
const INTRO_STYLE_ID = ID + '-intro-style'
const INTRO_NATIVE_KEY = 'hermes.desktop.intro-splash.v1'  // 只写不改名，与原生设置页保持一致

// ── 纸纹配方（四档平滑递增：极轻 → 轻柔 → 适中 → 浓郁）──────────────
// 均匀细噪点方案（各向同性单层 fractalNoise，无云斑、无拉丝），纹理由 alpha 承载：
//   RGB 恒定（浅色=黑走 multiply / 暗色=白走 screen），chroma 恒为 0，浅不发灰、暗不泛白。
//   baseFreq = 均匀细颗粒密度（配合 1:1 256px 平铺，避免缩放锯齿）
//   gain / offset = 温和 alpha 曲线（替代旧版 2.5/-1.2 硬截断，消除尖锐盐椒噪点）
//   blur     = 微量柔化（0.3 刚好磨平 1px 生硬毛刺，同时保持颗粒细腻均匀）
//   opacity  = 克制的非线性四档（暗色对暗底亮点敏感度做衰减补偿）
const PAPER_RECIPE_MIGRATE = { light: 'faint', subtle: 'soft', classic: 'medium', top: 'rich', ground: 'rich' }
const normalizePaperRecipe = (v, table) => {
  const mapped = PAPER_RECIPE_MIGRATE[v] || v
  return table[mapped] ? mapped : 'faint'
}
const DARK_RECIPES = {
  faint:  { labelKey: 'paper.tiers.faint',  baseFreq: 0.65, octaves: 3, gain: 1.45, offset: -0.58, blur: 0.3, opacity: 0.025 },
  soft:   { labelKey: 'paper.tiers.soft',   baseFreq: 0.65, octaves: 3, gain: 1.45, offset: -0.58, blur: 0.3, opacity: 0.05 },
  medium: { labelKey: 'paper.tiers.medium', baseFreq: 0.65, octaves: 3, gain: 1.45, offset: -0.58, blur: 0.3, opacity: 0.085 },
  rich:   { labelKey: 'paper.tiers.rich',   baseFreq: 0.65, octaves: 3, gain: 1.45, offset: -0.58, blur: 0.3, opacity: 0.13 }
}
const LIGHT_RECIPES = {
  faint:  { labelKey: 'paper.tiers.faint',  baseFreq: 0.65, octaves: 4, gain: 1.45, offset: -0.58, blur: 0.3, opacity: 0.035 },
  soft:   { labelKey: 'paper.tiers.soft',   baseFreq: 0.65, octaves: 4, gain: 1.45, offset: -0.58, blur: 0.3, opacity: 0.065 },
  medium: { labelKey: 'paper.tiers.medium', baseFreq: 0.65, octaves: 4, gain: 1.45, offset: -0.58, blur: 0.3, opacity: 0.11 },
  rich:   { labelKey: 'paper.tiers.rich',   baseFreq: 0.65, octaves: 4, gain: 1.45, offset: -0.58, blur: 0.3, opacity: 0.17 }
}
const DARK_RECIPE_KEY = 'paper.darkRecipe'
const LIGHT_RECIPE_KEY = 'paper.lightRecipe'

// ── 移植：密度 / 标签栏 / 聊天背景 / 窗口透明 ────────────────────────
const DENSITY_KEY = 'hermes.desktop.sessionListDensity'
const DENSITY_OPTIONS = [
  { id: 'compact', labelKey: 'density.compact' },
  { id: 'comfortable', labelKey: 'density.comfortable' },
  { id: 'detailed', labelKey: 'density.detailed' }
]
const TABSTRIP_KEY = 'hermes.desktop.tabStripDefault'
const TABSTRIP_OPTIONS = [
  { id: 'auto', labelKey: 'tabstrip.auto' },
  { id: 'always', labelKey: 'tabstrip.always' },
  { id: 'never', labelKey: 'tabstrip.never' }
]
const BACKDROP_KEY = 'hermes.desktop.backdrop.v1'
// 全新界面：官方 portal 新壳的持久档（宿主 store/shell-variant.ts 的 $shellChoice）。
// 语义与官方设置页「全新界面」开关同一份：缺省(null) / 'true' = 新壳，'false' = 经典壳。
const SHELL_KEY = 'hermes.desktop.agentShell.v1'
// Portal 新壳专属外观键（官方均用 persistentAtom + SHARED_KEYS，走 uiPreferences 桥即实时+跨窗口）
const PORTAL_ACCENT_KEY = 'hermes.desktop.portalAccent.v1'
const PORTAL_ACCENTS = [
  { id: 'blue',   color: 'var(--portal-raw-blue, #0000f2)' },
  { id: 'violet', color: 'var(--portal-raw-violet, #6d28d9)' },
  { id: 'pink',   color: 'var(--portal-raw-pink, #b0124f)' },
  { id: 'red',    color: 'var(--portal-raw-red, #c40d0d)' },
  { id: 'orange', color: 'var(--portal-raw-orange-deep, #a33f00)' },
  { id: 'yellow', color: 'var(--portal-raw-yellow, #f2f200)' },
  { id: 'green',  color: 'var(--portal-raw-green, #00f279)' },
  { id: 'cyan',   color: 'var(--portal-raw-cyan, #00f2f2)' }
]
const PORTAL_DENSITY_KEY = 'hermes.desktop.portalDensity.v1'
const PORTAL_DENSITY_OPTIONS = [
  { id: 'comfortable', labelKey: 'spacing.comfortable' },
  { id: 'compact', labelKey: 'spacing.compact' }
]
// 官方 portal-sidebar-style.ts：cards 缺省（data-portal-sidebar 缺省时删除该属性）
const PORTAL_SIDEBAR_KEY = 'hermes.desktop.portalSidebarStyle.v1'
const PORTAL_SIDEBAR_OPTIONS = [
  { id: 'cards', labelKey: 'sidebarView.cards' },
  { id: 'slim', labelKey: 'sidebarView.slim' },
  { id: 'rows', labelKey: 'sidebarView.rows' }
]
const PORTAL_WIDTH_KEY = 'hermes.desktop.portalReadingWidth.v1'
const PORTAL_WIDTH_OPTIONS = [
  { id: 'comfortable', labelKey: 'readingWidth.comfortable' },
  { id: 'wide', labelKey: 'readingWidth.wide' },
  { id: 'full', labelKey: 'readingWidth.full' }
]
const PORTAL_ARTWORK_KEY = 'hermes.desktop.portalArtwork.v1'
const PORTAL_ARTWORK_LAST_KEY = 'portalArtwork.last'
const PORTAL_ARTWORKS_DARK = [
  { id: 'ascend', label: 'Ascend' },
  { id: 'cathedral', label: 'Cathedral' },
  { id: 'forest', label: 'Forest' },
  { id: 'angel', label: 'Angel' },
  { id: 'sword', label: 'Sword' },
  { id: 'throne', label: 'Throne' },
  { id: 'lattice', label: 'Lattice' },
  { id: 'wing', label: 'Wing' },
  { id: 'karborn', label: 'Karborn' },
  { id: 'vanilla', label: 'Vanilla' }
]
const PORTAL_ARTWORKS_LIGHT = [
  { id: 'vanilla', label: 'Vanilla' },
  { id: 'ascend', label: 'Ascend' }
]
const INTERFACE_MODE_KEY = 'hermes.desktop.interfaceMode.v1'
const INTERFACE_MODE_OPTIONS = [
  { id: 'simple', labelKey: 'interfaceMode.simple' },
  { id: 'advanced', labelKey: 'interfaceMode.advanced' }
]
const TEXT_DIR_KEY = 'hermes.desktop.textDirection'
const TEXT_DIR_OPTIONS = [
  { id: 'auto', labelKey: 'textDirection.auto' },
  { id: 'ltr', labelKey: 'textDirection.ltr' },
  { id: 'rtl', labelKey: 'textDirection.rtl' }
]
const TIPS_KEY = 'hermes.desktop.tips.rotation.v1'
const TOURS_KEY = 'hermes.desktop.tours.v1'
const REACTIONS_KEY = 'hermes.desktop.reactions.v1'
const VIBE_HEARTS_KEY = 'hermes.desktop.vibeHearts.v1'
const MODEL_PRICING_KEY = 'hermes.desktop.model-pricing.v1'
const KEEP_AWAKE_KEY = 'hermes.desktop.keepAwakeMode.v1'
const KEEP_AWAKE_LEGACY_KEY = 'hermes.desktop.keepAwake.v1'
const KEEP_AWAKE_OPTIONS = [
  { id: 'off', labelKey: 'desktop.keepAwakeOff' },
  { id: 'while-working', labelKey: 'desktop.keepAwakeWorking' },
  { id: 'always', labelKey: 'desktop.keepAwakeAlways' }
]
const PET_LAST_SLUG_KEY = 'pet.lastSlug'
// 消息气泡：官方 store/user-bubble-transparency.ts 的 subscribe 副作用等价实现——
// 根节点 CSS 变量 + 同键持久化。0=不透明(默认，移除变量)，v>0 保留 (100-v)% 填充。
const USER_BUBBLE_KEY = 'hermes.desktop.user-bubble-transparency.v1'

// ── 对话行为（官方存储键，语义以官方源码为准）────────────────────────
// toolView.technical / toolView.hideCodeDiffs / reasoning.collapsedByDefault /
// hideThreadTimeline / composerPopout.gesturesEnabled = boolean 键（'true'/'false'）；
// embed-mode = 'ask'|'always'|'off'（默认 ask）；titlebarAppActions = 'left'|'right'（默认 right）。
const TOOL_VIEW_KEY = 'hermes.desktop.toolView.technical'
const HIDE_DIFFS_KEY = 'hermes.desktop.toolView.hideCodeDiffs'
const REASONING_KEY = 'hermes.desktop.reasoning.collapsedByDefault'
const HIDE_TIMELINE_KEY = 'hermes.desktop.hideThreadTimeline'
const EMBED_MODE_KEY = 'hermes.desktop.embed-mode'
const POPOUT_KEY = 'hermes.desktop.composerPopout.gesturesEnabled'
const COMPOSER_AUTOPREDICT_KEY = 'hermes.desktop.composerAutopredict.v1'
const EDGE_HOVER_REVEAL_KEY = 'hermes.desktop.edgeHoverReveal.v1'
const APP_ACTIONS_KEY = 'hermes.desktop.titlebarAppActions'
const CHAT_SCALE_KEY = 'hermes.desktop.chat-text-scale.v1'

// ── 官方 settings 网关（host.settings）优先层 ──────────────────────
// 官方已开门的键走网关：写即走官方 setter（persist 归官方）、subscribe 实时，
// 与官方设置页双向同步零自建。未开门 / 旧桌面端回落下面的反解层。
// 键名映射：网关用短名（#116338 白名单），插件内部用 localStorage 长键名。
// 探测式：网关对未入白名单的键同步抛 Unsupported desktop setting，结果按名
// 缓存（名单是构建期静态表，会话内不变）——官方扩名单后自动启用，零改码。
const GATE_KEYS = {
  [DENSITY_KEY]: 'sessionListDensity',
  [TABSTRIP_KEY]: 'tabStripDefault',
  [BACKDROP_KEY]: 'backdrop.v1',
  [INTRO_NATIVE_KEY]: 'intro-splash.v1',
  [REASONING_KEY]: 'reasoning.collapsedByDefault',
  [POPOUT_KEY]: 'composerPopout.gesturesEnabled',
  [CHAT_SCALE_KEY]: 'chatTextScale',
  // 以下键在官方扩名单请求（PR #122673）中：合并后自动启用，无需改码
  [TOOL_VIEW_KEY]: 'toolView.technical',
  [EMBED_MODE_KEY]: 'embed-mode',
  [APP_ACTIONS_KEY]: 'titlebarAppActions',
  [USER_BUBBLE_KEY]: 'user-bubble-transparency.v1'
}

const _gateOk = new Map()

function settingsGateway() {
  const s = host && host.settings
  return s && typeof s.get === 'function' && typeof s.set === 'function' ? s : null
}

// 返回网关短名（该键已开门）或 null（未开门/旧桌面端 → 走反解层）
function gateName(key) {
  const name = GATE_KEYS[key]
  if (!name) return null
  if (_gateOk.has(name)) return _gateOk.get(name) ? name : null
  const sg = settingsGateway()
  let ok = false
  if (sg) {
    try { sg.get(name); ok = true } catch { ok = false }
  }
  _gateOk.set(name, ok)
  return ok ? name : null
}

// 官方键的读：已开门 → 网关（权威值，与官方设置页同一份）；否则反解 atom；
// 反解失败回落 localStorage —— 三者读出的值相同，差别只在「有没有订阅能力」。
function readOfficial(key, fallback) {
  const name = gateName(key)
  if (name) {
    try {
      const v = settingsGateway().get(name)
      return v === undefined || v === null ? fallback : v
    } catch {}
  }
  const v = OFFICIAL_CHANNEL.read(key, undefined)
  if (v !== undefined) return v
  return fallback
}

// 官方键的写：已开门 → 网关（实时 + 落盘都归官方）；否则反解 atom/setter。
// 返回 false = 两条通道都没接住，调用方必须自己落 localStorage，否则改动会丢。
function writeOfficial(key, value) {
  const name = gateName(key)
  if (name) {
    try { settingsGateway().set(name, value); return true } catch {}
  }
  return OFFICIAL_CHANNEL.write(key, value)
}

// 官方键的订阅：已开门 → 网关 subscribe（官方设置页改动实时推来）；
// 否则反解 atom 的订阅（含冷启动 ensure 完成后的延迟补挂）；都不可用返回 noop。
function subscribeOfficial(key, cb) {
  const name = gateName(key)
  if (name) {
    try {
      const sg = settingsGateway()
      if (typeof sg.subscribe === 'function') return sg.subscribe(name, cb)
    } catch {}
  }
  if (OFFICIAL_CHANNEL.has(key)) return OFFICIAL_CHANNEL.subscribe(key, cb)
  let disposed = false
  let innerOff = null
  OFFICIAL_CHANNEL.ensure().then(() => {
    if (disposed || !OFFICIAL_CHANNEL.has(key)) return
    innerOff = OFFICIAL_CHANNEL.subscribe(key, cb)
  }).catch(() => {})
  return () => {
    disposed = true
    if (typeof innerOff === 'function') innerOff()
  }
}

// 机器级共享偏好桥（官方 lib/ui-preferences/keys.ts 的 SHARED_KEYS）：
// 写入后主进程落盘并广播全窗口 + 补发 storage 事件，官方所有 persistentAtom
// （agentShell / portalAccent / portalDensity / portalReadingWidth / portalSidebarStyle / portalArtwork /
//  interfaceMode / titlebarAppActions / translucency）都会即时响应、跨窗口同步、重启不丢。
function sharedPrefBridge() {
  const b = typeof window !== 'undefined' && window.hermesDesktop && window.hermesDesktop.uiPreferences
  return b && typeof b.write === 'function' ? b : null
}

async function writeSharedPref(key, encodedValue) {
  const bridge = sharedPrefBridge()
  if (bridge) {
    try {
      await bridge.write({ values: { [key]: encodedValue } })
      return true
    } catch {}
  }
  try {
    const prev = localStorage.getItem(key)
    if (encodedValue === null || encodedValue === undefined) localStorage.removeItem(key)
    else localStorage.setItem(key, String(encodedValue))
    window.dispatchEvent(new StorageEvent('storage', {
      key,
      newValue: encodedValue === null || encodedValue === undefined ? null : String(encodedValue),
      oldValue: prev
    }))
  } catch {}
  return false
}

function readBoolKey(key, fallback) {
  const v = readOfficial(key, undefined)
  if (typeof v === 'boolean') return v
  try {
    const raw = localStorage.getItem(key)
    return raw === 'true' ? true : raw === 'false' ? false : fallback
  } catch { return fallback }
}

function writeBoolKey(key, on) {
  // atom 已认领：写它即落盘并叫醒所有订阅者，不要再直写（重复写会双触发）
  if (writeOfficial(key, on)) return
  void writeSharedPref(key, String(on))
}

// 工具调用显示：官方 $toolViewMode 的值域是 'product' | 'technical'（不是 boolean），
// localStorage/共享存储键 hermes.desktop.toolView.technical 才存 'true' | 'false'。
function readToolViewMode() {
  const v = readOfficial(TOOL_VIEW_KEY, undefined)
  if (v === 'technical' || v === 'product') return v
  if (typeof v === 'boolean') return v ? 'technical' : 'product'
  try { return localStorage.getItem(TOOL_VIEW_KEY) === 'true' ? 'technical' : 'product' } catch { return 'product' }
}

function writeToolViewMode(mode) {
  const normalized = mode === 'technical' ? 'technical' : 'product'
  if (writeOfficial(TOOL_VIEW_KEY, normalized)) return
  void writeSharedPref(TOOL_VIEW_KEY, String(normalized === 'technical'))
}

function clampBubble(value) {
  const n = Math.round(Number(value))
  return Number.isFinite(n) ? Math.min(100, Math.max(0, n)) : 0
}

function applyUserBubble(value) {
  const v = clampBubble(value)
  // atom 已认领：官方 $userBubble 的 subscribe 自己会打 CSS 变量 + 落盘
  // （含 v=0 时 removeProperty + 删键），写它即可，不要再叠一遍直写。
  if (writeOfficial(USER_BUBBLE_KEY, v)) return
  try {
    if (v === 0) {
      document.documentElement.style.removeProperty('--user-bubble-keep')
    } else {
      document.documentElement.style.setProperty('--user-bubble-keep', (100 - v) + '%')
    }
  } catch {}
  void writeSharedPref(USER_BUBBLE_KEY, v === 0 ? null : String(v))
}
const TRANSLUCENCY_KEY = 'hermes.desktop.translucency.v2'
const GLASS_MATERIALS = ['under-window', 'popover', 'titlebar', 'header']
const GLASS_SCOPES = ['window', 'sidebar']
const FROST_LABELS = { 'under-window': 'translucency.materials.under-window', popover: 'translucency.materials.popover', titlebar: 'translucency.materials.titlebar', header: 'translucency.materials.header' }
const SCOPE_LABELS = { window: 'translucency.scopes.window', sidebar: 'translucency.scopes.sidebar' }
const SLIDER_STYLE = {
  height: '4px',
  WebkitAppearance: 'none',
  background: 'var(--ui-stroke-tertiary)',
  borderRadius: '9999px',
  accentColor: 'var(--dt-primary)'
}

// 嵌套行：左标签定宽(内联样式，宿主CSS不编译插件的tailwind类) + 右控件吃满。
// 必须定义在模块顶层——放组件函数体内会每帧产生新函数引用，React 视为不同组件类型
// 而卸载重挂子树，拖动滑杆的原生手势会被打断（表现为拖不动）。
const ControlRow = ({ label, active, children }) =>
  jsxs('div', {
    className: 'flex items-center gap-2',
    children: [
      jsx('span', {
        style: { width: '52px', flexShrink: 0 },
        className: 'text-[0.625rem] leading-tight ' + (active ? 'font-medium text-(--ui-text-secondary)' : 'text-(--ui-text-quaternary)'),
        children: label
      }),
      jsx('div', { className: 'min-w-0 flex-1', children })
    ]
  })

// 行为/设置行（工具调用显示/折叠推理/内嵌预览/悬浮输入框/应用操作/密度等共用）：
// 无图标无简介——单行标题 + 右侧定宽控件；stacked=en 纵向通栏。
// onEnter 由面板注入（hover→底部说明带联动）。
// 必须模块级定义——放组件体内每次渲染新引用，React 卸载重挂子树。
const BehaviorRow = ({ title, options, value, onChange, stacked, onEnter, disabled }) =>
  jsxs('div', {
    onMouseEnter: onEnter,
    className: stacked
      ? 'flex flex-col gap-1.5 rounded-md px-2 py-1.5 hover:bg-(--chrome-action-hover)'
      : 'flex items-center gap-2.5 rounded-md px-2 py-1.5 hover:bg-(--chrome-action-hover)',
    children: [
      jsx('div', {
        className: 'flex min-w-0 flex-1 items-center gap-2.5',
        children: jsx('div', { className: 'min-w-0 text-[0.75rem] leading-tight', children: title })
      }),
      jsx(SegmentedControl, {
        options,
        value,
        onChange,
        disabled: Boolean(disabled),
        className: stacked ? 'w-full' : 'ml-auto',
        style: stacked ? undefined : { width: '160px', flexShrink: 0 }
      })
    ]
  })

const SectionDivider = () =>
  jsx('div', {
    style: { margin: '3px 8px', borderTop: '1px solid var(--ui-stroke-secondary)', opacity: 0.7 }
  })

const INTRO_OPTIONS = [
  { id: 'native', labelKey: 'intro.native' },
  { id: 'classic', labelKey: 'intro.classic' },
  { id: 'custom', labelKey: 'intro.custom' }
]

let ctxRef = null
// ── 统一 <html /> 属性观测器（合并纸纹 / 字体 / 语言 3 个 MutationObserver）──
const rootAttrSubs = { mode: new Set(), style: new Set(), lang: new Set() }
let rootAttrObserver = null
function ensureRootAttrObserver() {
  if (rootAttrObserver) return
  rootAttrObserver = new MutationObserver((records) => {
    let mode = false, style = false, lang = false
    for (let i = 0; i < records.length; i++) {
      const a = records[i].attributeName
      if (a === 'class' || a === 'data-hermes-mode') mode = true
      else if (a === 'style') style = true
      else if (a === 'lang') lang = true
    }
    if (mode) rootAttrSubs.mode.forEach((fn) => fn())
    if (style) rootAttrSubs.style.forEach((fn) => fn())
    if (lang) rootAttrSubs.lang.forEach((fn) => fn())
  })
  rootAttrObserver.observe(document.documentElement, {
    attributes: true,
    attributeFilter: ['class', 'data-hermes-mode', 'style', 'lang']
  })
}
function subRootAttr(channel, fn) {
  rootAttrSubs[channel].add(fn)
  ensureRootAttrObserver()
  return () => {
    rootAttrSubs[channel].delete(fn)
    if (!rootAttrSubs.mode.size && !rootAttrSubs.style.size && !rootAttrSubs.lang.size && rootAttrObserver) {
      rootAttrObserver.disconnect()
      rootAttrObserver = null
    }
  }
}

let unsubPaperMode = null
let lastPaperSig = ''
const PAPER_TEX_CACHE = new Map()

// ── 纸纹 ────────────────────────────────────────────────────────
// feTurbulence 默认输出彩色噪声（RGB 三通道各自独立），逐通道乘 gain 会把颜色一起
// 放大 —— 这就是「浓郁档彩噪很重」的根因（实测旧版 rich 档平均色度 65.6、最大 255，
// 即存在纯饱和色像素；暗色更重，142.3）。
// 纸纹不需要任何色相，所以让纹理由 ALPHA 承载、RGB 恒定：
//   浅色 → RGB=0（黑），配合 multiply 压暗纸面
//   暗色 → RGB=1（白），配合 screen 提亮
//   alpha = gain × luma + offset（暗部截断为 0 ⇒ 只剩细纤维，不成灰雾）
// 这样 chroma 恒为 0（实测 ≤1 的亚像素抗锯齿噪声），且纹理强度只由 alpha 曲线决定，
// 可以精确调到目标强度，不会出现「改完几乎看不见」。
const LUMA = [0.2126, 0.7152, 0.0722]

function makeTexture(r, inkMode) {
  const cacheKey = (inkMode ? 'L' : 'D') + ':' + r.baseFreq + ':' + r.octaves + ':' + r.gain + ':' + r.offset + ':' + (r.blur ?? '')
  const cached = PAPER_TEX_CACHE.get(cacheKey)
  if (cached) return cached
  // inkMode=true（浅色）→ 黑颗粒；false（暗色）→ 白颗粒
  const rgb = inkMode ? 0 : 1
  const [wr, wg, wb] = LUMA.map((w) => (r.gain * w).toFixed(5))
  // 前三行：R'=G'=B'=rgb（恒定，无色相）；第四行：A'=gain*luma+offset
  const colorMatrix =
    `<feColorMatrix type='matrix' values='0 0 0 0 ${rgb} 0 0 0 0 ${rgb} 0 0 0 0 ${rgb} ${wr} ${wg} ${wb} 0 ${r.offset}'/>`
  const blurFilter =
    r.blur != null ? "<feGaussianBlur stdDeviation='" + r.blur + "' edgeMode='duplicate'/>" : ''
  const svg =
    "<svg viewBox='0 0 256 256' xmlns='http://www.w3.org/2000/svg'>" +
    "<filter id='n' x='0%' y='0%' width='100%' height='100%'>" +
    "<feTurbulence type='fractalNoise' baseFrequency='" + r.baseFreq +
    "' numOctaves='" + r.octaves + "' stitchTiles='stitch'/>" +
    colorMatrix + blurFilter +
    '</filter>' +
    "<rect width='100%' height='100%' filter='url(#n)'/>" +
    '</svg>'
  const url = 'url("data:image/svg+xml,' + encodeURIComponent(svg) + '")'
  PAPER_TEX_CACHE.set(cacheKey, url)
  return url
}

function applyPaperMode(force) {
  const layer = document.getElementById(PAPER_LAYER_ID)
  if (!layer) return
  const html = document.documentElement
  const dark =
    html.classList.contains('dark') || html.dataset.hermesMode === 'dark'
  const recipes = dark ? DARK_RECIPES : LIGHT_RECIPES
  const key = normalizePaperRecipe(ctxRef ? ctxRef.storage.get(dark ? DARK_RECIPE_KEY : LIGHT_RECIPE_KEY, 'faint') : 'faint', recipes)
  const sig = (dark ? 'D:' : 'L:') + key
  if (!force && sig === lastPaperSig) return
  lastPaperSig = sig
  const r = recipes[key] || recipes.faint
  // 暗色：白色纤维 + screen（inkMode=false）；浅色：黑色纤维 + multiply（inkMode=true）
  layer.style.backgroundImage = makeTexture(r, !dark)
  layer.style.opacity = String(r.opacity)
  layer.style.mixBlendMode = dark ? 'screen' : 'multiply'
}

function injectPaper() {
  // 清理 nous-theme-kit 时代的历史残留（原纸纹插件同样处理）
  const oldLayer = document.getElementById('nous-paper-texture')
  if (oldLayer) oldLayer.remove()
  const oldStyle = document.getElementById('nous-paper-style')
  if (oldStyle) oldStyle.remove()

  let layer = document.getElementById(PAPER_LAYER_ID)
  if (!layer) {
    layer = document.createElement('div')
    layer.id = PAPER_LAYER_ID
    document.body.prepend(layer)
  }
  layer.style.cssText = [
    'position:fixed',
    'inset:0',
    'z-index:2147483647',
    'pointer-events:none',
    'background-size:256px 256px'
  ].join(';')

  applyPaperMode(true)

  if (!unsubPaperMode) {
    unsubPaperMode = subRootAttr('mode', () => applyPaperMode(false))
  }
}

function removePaper() {
  const layer = document.getElementById(PAPER_LAYER_ID)
  if (layer) layer.remove()
  lastPaperSig = ''
  if (unsubPaperMode) {
    unsubPaperMode()
    unsubPaperMode = null
  }
}

// ── 字体 ────────────────────────────────────────────────────────
const FONT_SANS =
  '"LXGW WenKai", -apple-system, BlinkMacSystemFont, "SF Pro Text", "SF Pro Display", system-ui, sans-serif, "Apple Color Emoji", "Segoe UI Emoji", "Noto Color Emoji", emoji'
const FONT_MONO =
  '"LXGW WenKai Mono", Menlo, Monaco, "SF Mono", monospace, "Apple Color Emoji", "Segoe UI Emoji", "Noto Color Emoji", emoji'
// 只用本机已装的 LXGW WenKai；未安装则 CSS 回退到后面的系统字体栈。不走 CDN。

// 官方聊天字体的「用户字体段」提取：
// 新版 Hermes Desktop 把用户设置的聊天字体直接写进 root.style inline 的 --dt-font-chosen
// （空时移除），优先读它——精准无正则盲区、支持任意多字体 CSS 栈；
// 旧版桌面端再回退到 --dt-font-sans 的单引号前缀提取（quoteSingleFamily 格式）。
function officialUserFont() {
  try {
    const chosen = document.documentElement.style.getPropertyValue('--dt-font-chosen').trim()
    if (chosen) return chosen
    const v = document.documentElement.style.getPropertyValue('--dt-font-sans')
    const m = /^\s*'((?:[^'\\]|\\.)*)'/.exec(v)
    return m ? m[1] : ''
  } catch { return '' }
}

// 上一次观测到的官方用户字体段（模块级真相，冷启动播种当前值）
let officialUserFontLast = null

function applyFont() {
  let style = document.getElementById(FONT_STYLE_ID)
  if (!style) {
    style = document.createElement('style')
    style.id = FONT_STYLE_ID
    document.head.appendChild(style)
  }
  // 字体归属=最后动作胜（font.winner）：
  //   hub      → 注入 sans + --dt-font-chosen（打通 Classic 与 Portal 标题/正文，保留系统/Emoji 回退）
  //   official → 省略 sans 与 --dt-font-chosen，让官方 inline 聊天字体接管；官方清空时自动交还 hub
  // 默认 hub：等价 v3.0.0 前行为，老用户零打扰。mono/kbd/tooltip 恒随开关（官方链不碰）。
  const winner = ctxRef ? ctxRef.storage.get(FONT_WINNER_KEY, 'hub') : 'hub'
  const sansDecl = winner === 'hub' ? '--dt-font-sans:' + FONT_SANS + ' !important;' : ''
  // 过渡补丁（官方修好 :lang() 分支即退役）——composer 输入框字体覆盖
  const composerDecl = winner === 'hub'
    ? '[data-slot="composer-rich-input"]{font-family:var(--hub-ui-font) !important}'
    : ''
  const chosenDecl = winner === 'hub' ? '--dt-font-chosen:"LXGW WenKai" !important;' : ''
  style.textContent =
    ':root{' + sansDecl + chosenDecl +
    '--dt-font-mono:' + FONT_MONO + ' !important;' +
    '--dt-font-kbd:' + FONT_SANS + ' !important;' +
    '--hub-ui-font:' + FONT_SANS + '}' +
    '[data-slot="tooltip-content"] > span{font-family:var(--hub-ui-font) !important}' +
    composerDecl
}

// 官方聊天字体编辑监听（常驻，register 挂、dispose 摘）：只认「用户字体段」变化——
// 非空出现/改值 = 官方被编辑 → winner=official 让位；
// 由非空变空 = 官方被清空 → winner=hub 恢复文楷；
// 段不变（仅主题栈随切主题重绘）→ 不动 winner，hub 的接管不被误夺。
// 冷启动：register 可能早于官方首绘，首次观测只播种基线不裁决（否则首绘被当成
// 编辑，误夺默认 hub 的所有权）；关态也持续维护基线，保证开关联动判定有参照。
let unsubFontStyle = null
let officialFontSeeded = false
function watchOfficialChatFont() {
  if (unsubFontStyle) return
  officialFontSeeded = false
  officialUserFontLast = null
  unsubFontStyle = subRootAttr('style', () => {
    const cur = officialUserFont()
    if (!officialFontSeeded) { officialUserFontLast = cur; officialFontSeeded = true; return }
    if (cur === officialUserFontLast) return
    const wasSet = officialUserFontLast !== ''
    officialUserFontLast = cur
    if (!ctxRef || !ctxRef.storage.get(FONT_KEY, false)) return
    if (cur !== '') {
      ctxRef.storage.set(FONT_WINNER_KEY, 'official')
      applyFont()
    } else if (wasSet) {
      // 官方清空 → 交还文楷（仅在开关开着时；否则本就没有注入）
      ctxRef.storage.set(FONT_WINNER_KEY, 'hub')
      applyFont()
    }
  })
}
function unwatchOfficialChatFont() {
  if (unsubFontStyle) { unsubFontStyle(); unsubFontStyle = null }
}

function removeFont() {
  const style = document.getElementById(FONT_STYLE_ID)
  if (style) style.remove()
}

// ── 输入框优化（自建功能，默认关）──────────────────────────────────
// 官方 portal 输入框：卡片底边一条 2px 光谱横线（.portal-composer-edge /
// [data-room-composer-edge]），旧式/群聊卡片底角直角。
// 开 = 仅在视觉上隐去光谱线（opacity:0 + visibility:hidden）并把底角补圆，
// **不动任何 padding-bottom 占位**，避免改内边距导致输入框内容上下偏移；
// 底背景层（+ [aria-hidden]）拉齐到底边以防留出 2px 缝隙。
// 关 = 整段样式摘除，回到官方原样。
// 只作用聊天主区与群聊输入框；HUD 那条本来就是圆角，不碰。
const POLISH_KEY = 'composerPolish.enabled'
const POLISH_STYLE_ID = ID + '-composer-polish'
const POLISH_CSS =
  ":root[data-shell='portal'] [data-chat-surface] [data-redesigned-composer]:not(:has([data-portal-composer])) [data-slot='composer-surface']{border-radius:var(--portal-radius-panel,9px) !important}" +
  ":root[data-shell='portal'] [data-chat-surface] .portal-composer-edge{opacity:0 !important;visibility:hidden !important}" +
  ":root[data-shell='portal'] [data-chat-surface] .portal-composer-edge + [aria-hidden]{bottom:0 !important}" +
  ":root[data-shell='portal'] [data-room-composer-surface]{border-radius:var(--portal-radius-panel,9px) !important}" +
  ":root[data-shell='portal'] [data-room-composer-surface] > [data-room-composer-edge]{opacity:0 !important;visibility:hidden !important}"

function injectComposerPolish() {
  let el = document.getElementById(POLISH_STYLE_ID)
  if (!el) {
    el = document.createElement('style')
    el.id = POLISH_STYLE_ID
    document.head.appendChild(el)
  }
  el.textContent = POLISH_CSS
}

function removeComposerPolish() {
  const el = document.getElementById(POLISH_STYLE_ID)
  if (el) el.remove()
}

// ── 输入框宽度（自建功能，只作用于新建会话的居中输入框）──────────────
// 官方新会话输入框宽度 = --portal-landing-composer-width（tokens/space.css 的
// --portal-column-landing: 40rem，经 app/chat/stage.css 的
// [data-chat-landing='true'] 规则生效）。本项只在 landing 态改写这个变量；
// 进入对话后宽度由官方「阅读宽度」(--portal-column-conversation) 决定，不受影响。
// 默认档 = 不注入任何样式（官方 40rem 原样）。
const COMPOSER_WIDTH_KEY = 'composerWidth.landing'
const COMPOSER_WIDTH_STYLE_ID = ID + '-composer-width'
const COMPOSER_WIDTH_VALUES = { comfortable: '', wide: '48rem', wider: '56rem', full: '60rem' }
const COMPOSER_WIDTH_OPTIONS = [
  { id: 'comfortable', labelKey: 'composerWidth.comfortable' },
  { id: 'wide', labelKey: 'composerWidth.wide' },
  { id: 'wider', labelKey: 'composerWidth.wider' },
  { id: 'full', labelKey: 'composerWidth.full' }
]

function readComposerWidth() {
  const v = ctxRef ? ctxRef.storage.get(COMPOSER_WIDTH_KEY, 'comfortable') : 'comfortable'
  return COMPOSER_WIDTH_VALUES.hasOwnProperty(v) ? v : 'comfortable'
}

function writeComposerWidth(value) {
  if (ctxRef) ctxRef.storage.set(COMPOSER_WIDTH_KEY, value)
}

function composerWidthCss(value) {
  const w = COMPOSER_WIDTH_VALUES[value]
  if (!w) return ''
  return ":root[data-shell='portal'] [data-chat-surface][data-chat-landing='true']{--portal-landing-composer-width:" + w + '}'
}

function applyComposerWidth(value) {
  const css = composerWidthCss(value)
  let el = document.getElementById(COMPOSER_WIDTH_STYLE_ID)
  if (!css) {
    if (el) el.remove()
    return
  }
  if (!el) {
    el = document.createElement('style')
    el.id = COMPOSER_WIDTH_STYLE_ID
    document.head.appendChild(el)
  }
  el.textContent = css
}

function removeComposerWidth() {
  const el = document.getElementById(COMPOSER_WIDTH_STYLE_ID)
  if (el) el.remove()
}

// ── 面板控件配色（仅全新界面）───────────────────────────────────────
// 根因：SDK 的 SegmentedControl 用 bg-(--ui-bg-tertiary) 做轨道、选中态
// bg-background shadow-sm（白色药丸）；而 --ui-accent 是经典主题的中景色，
// 不是 portal 的品牌色。官方 portal 的分段控件样式全部限定在 [data-page-surface]
// 下（portal-controls.css:298 起），本面板挂在 [data-slot='dropdown-menu-content']，
// 一条都匹配不到 —— 这就是「选中高亮不跟新主题」的原因。
// 这里只补配色，不改变控件形态（保留现有两档「关/开」分段样式）。
// 选择器带 [data-shell='portal']，经典界面零影响。
const PANEL_STYLE_ID = ID + '-panel-style'
const PANEL_CSS =
  ":root[data-shell='portal'] .hub-appearance-panel [data-slot='segmented-control']{" +
    'background-color:var(--portal-surface-field);' +
    'box-shadow:inset 0 0 0 1px var(--portal-stroke-field);' +
  '}' +
  ":root[data-shell='portal'] .hub-appearance-panel [data-slot='segmented-control'] > button{" +
    'color:var(--ui-text-secondary);' +
  '}' +
  ":root[data-shell='portal'] .hub-appearance-panel [data-slot='segmented-control'] > button:hover:not([aria-pressed='true']):not(:disabled){" +
    'background-color:var(--portal-surface-control);color:var(--ui-text-primary);' +
  '}' +
  ":root[data-shell='portal'] .hub-appearance-panel [data-slot='segmented-control'] > button[aria-pressed='true']{" +
    'background-color:var(--portal-surface-brand-selected);' +
    'box-shadow:inset 0 0 0 0.5px var(--portal-text-brand);' +
    'color:var(--ui-text-primary);' +
  '}' +
  // 行悬停也跟随 portal 的浮层悬停色，而不是经典主题的 chrome-action-hover
  ":root[data-shell='portal'] .hub-appearance-panel [class*='hover:bg-(--chrome-action-hover)']:hover{" +
    'background-color:var(--portal-surface-floating-hover);' +
  '}'

function injectPanelStyle() {
  let el = document.getElementById(PANEL_STYLE_ID)
  if (!el) {
    el = document.createElement('style')
    el.id = PANEL_STYLE_ID
    document.head.appendChild(el)
  }
  el.textContent = PANEL_CSS
}

function removePanelStyle() {
  const el = document.getElementById(PANEL_STYLE_ID)
  if (el) el.remove()
}

// ── Logo 替换（自建功能，默认关）────────────────────────────────────
// 左上角那颗蓝底翅膀徽标 → Hermes 应用图标（app 自己的 BrandMark 资源 nous-girl，
// 明/暗两版；原图 256×256 缩到 64×64 内嵌，徽标显示 20px，够 3 倍屏）。
// 关 = 不注入任何样式，官方蓝底翅膀原样。
const LOGO_KEY = 'logoSwap.enabled'
const LOGO_STYLE_ID = ID + '-logo-swap'
const LOGO_LIGHT_B64 = "iVBORw0KGgoAAAANSUhEUgAAAEAAAABACAYAAACqaXHeAAAAAXNSR0IArs4c6QAAAERlWElmTU0AKgAAAAgAAYdpAAQAAAABAAAAGgAAAAAAA6ABAAMAAAABAAEAAKACAAQAAAABAAAAQKADAAQAAAABAAAAQAAAAABGUUKwAAAPoUlEQVR4Ad2bd/AURRbHG8QIghkzmMUIKoiWShBjlQJycIIBC9AylqHMOf5jKC21TAWcUAoKGDAnJJgxoaiY/WHGTDJL3/fzjh57Zmd3ZhesO+9V9U5PT8fXr1/sbebqAO99e1XvqNRbqbtSO6VmSv9N8Bp8ttIUpYlKM5o1a9akZykonLwW3Uo99VcapNRFqbXS/zLM0+SmK41RGidkLGx4slr8AKWZSn9XYO5sXn2gRm2URvxdV50zb9bSJg8LFUdAFduq4lilHnkN/sZlkzX3gToSc+I1pBCwGEswkm5xpf+j/FStpbeQMDesKUGAFk9+uNKQ8PGvei5atMgtXLjQ/fDDD+7XX391zZs3d23atHGrrLKK5f+qcRf3O1LPYUIC0uNPESYE/EPv4ylc2jB//nw3Z84cN2vWLPfyyy+7F1980b3++uvuq6++cssss4xr0aKFa9mypdtggw3cdttt57p16+b22GMP165du6U9ldBffyFgAi9GAVo8og7R0YHCpQG//fab+/jjj22RGsytueaarnXr1rbD8+bNM2Tcf//9bvz48e7bb7+tGBJq6N69uxsyZIjbf//9DVEVlRovmKWmnTWv/4hIIWCw0lKBL7/80l9xxRV+zz339FtuuaXfcMMN/frrr+87duzoBw4c6MeOHet//PHHZKyPPvrIDx48GHKsmoQI/8wzzyRtllJmsOFPnTVXmrSknX7zzTf+sssus8XWWgzfROb+3nvvTQ159dVXex2HqkhYYYUV/MUXX+x///33VLsleGHNzZ1+2ivNX4KO/B133OE333zzqpPPQ4gYnz/77LNTC7rhhhs85Xn1Q9lhhx2WoqAlmDdrbg8C+jTaiZhYIfmGiVd7Hn300SkknHnmmTURQD+0+emnnxqddtyuDwgYFZeUzYub+2222aZwstUWvtJKK1lbSPuMM85Ihv3555/9brvtltuvmKhfY401fPv27f3DDz/s//jjj6Rdg5lRIKCp3sZPPPGEX2eddVKThHSXXXbZVFl28bQRd7ez3rt3b3/ttdf65557zu+www7+7rvvTqbx/PPPexATt19++eU9SDvwwAN9nz59DAEzZsxI2jSYaQIBi+ppPHXqVN+5c2e/1lprpZhW165d/corr+xRMKoxM3bukksu8euuu65///33bdhXX33VH3XUUYYEKUbJVDjrIABJIj3B8tINPOMjaUDckUce6aGYJYBFLTRIog0qXxOQ67fccotr1aqV0yIc8v2XX35xG2+8sdPuOu2cW3XVVZ0m7T7//HNTfuhQk7R+adO/f3+31VZbuU022cTKPvjgAydydkOHDnXvvfee22mnnaz8pJNOcnzbe++9re+JEyeaPoCCBEybNs2NGjXKykQRVtbATzMQUApQX1944QUnrDvtmtNOOIk+U1+PPfZY9/bbb7utt97aVNyDDz7Y7bLLLoYMNL9LL73UMUnSFltsYUpNv379TDFCO/zss89MMUL5kb5gmuH222/v9tprL6vTq1cvp2PnVlxxRXfWWWdZ3xMmTHDLLbecbQiKEvmGoCz5vPvuu54zF0juqaee8hdccIG/+eab/UsvvWTdSL/31IOsb7rpJi/113/44YcpJUYaonFwLSo540H0aRH+zTffTKYEj9Ci/KBBg7wow/IcL44HDJgjJWr02pikTb2ZZjQog7krr7zSdenSxWlQJ2ZkKq20MyekuHfeecdJ43NSUoxKVlttNTd9+nQnUeVWX311owSogzpilE4Mzo0ePdrNnDmzYmgt2p1wwglWDmVAMRhOO+64o1GJtEjXoUMHJ35j486dO9eddtpp7vLLL6/oq1RBGYw1NTV5mBy7IEPFSz83+S/93hhflmNrYC9ekOww7yEhBWiX14Y6AwYM8F9//bWfPHmyF5mb1kg54k/IsH6QCNtuu62XAWXv4ilePKfMUirqIAUKYeTIkTY4cljMywYNZBsWln2i+4cJZr/VekdNPv74420M7brHDqA+0gXpEyQMEifkkRJ33nln4TryKjRX54UwZcoUs+ykeDjtjtWHKdYCIchJPa5VJfcbTBGpgWnMkZHIs3qavMOKXHvtte0dE5v5ABy9Rx991PL1/hQigM6x3TnPnD8mUQY+/fRTs+nL1I3rgDhZiGYiP/7444YI7bzxnC+++MLe4/ohD8/57rvvwmvpZyECYEA4MwB2IQ+YdBZwdrBbMKx6AMfIW2+9Zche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"
const LOGO_DARK_B64 = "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"
const LOGO_CSS =
  ":root[data-shell='portal'] [data-slot='global-nav-badge']{background-color:transparent !important;background-image:url(data:image/png;base64," + LOGO_LIGHT_B64 + ") !important;background-size:contain !important;background-position:center !important;background-repeat:no-repeat !important}" +
  ":root[data-shell='portal'] [data-slot='global-nav-badge'] .portal-nav-wing-glyph{display:none !important}" +
  ":root.dark[data-shell='portal'] [data-slot='global-nav-badge']{background-image:url(data:image/png;base64," + LOGO_DARK_B64 + ") !important}"

function injectLogoSwap() {
  let el = document.getElementById(LOGO_STYLE_ID)
  if (!el) {
    el = document.createElement('style')
    el.id = LOGO_STYLE_ID
    document.head.appendChild(el)
  }
  el.textContent = LOGO_CSS
}

function removeLogoSwap() {
  const el = document.getElementById(LOGO_STYLE_ID)
  if (el) el.remove()
}

// ── 经典字标：官方 2026-12-01 23d976f8a6e 把开场字标换成了翼标并删掉 Collapse
// @font-face；本层把它接回来。字体源 @nous-research/ui dist/fonts/Collapse-Bold.woff2
// （59KB），base64 内嵌——不依赖宿主 pnpm 哈希目录、离线可用、零网络请求。字体名用
// 独立命名 'Collapse Hub'，避免与上游未来恢复的 'Collapse' 声明互相覆盖。
// DOM 手法沿用本插件既有口径：翼标只隐藏（inline display:none）不摘除——React 仍持有
// 它的引用，卸载/重渲染照常工作；换回原生档时恢复显示即可。.wordmark/.fit-text 规则
// 官方仍在（bot 空会话继续使用），字号自适应照旧成立。
const INTRO_CLASSIC_STYLE_ID = ID + '-classic-intro-style'
const CLASSIC_WORDMARK = 'HERMES AGENT'
const COLLAPSE_FONT_B64 = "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"
const introClassicHiddenWings = new Set()

function ensureCollapseFont() {
  let el = document.getElementById(INTRO_CLASSIC_STYLE_ID)
  if (!el) {
    el = document.createElement('style')
    el.id = INTRO_CLASSIC_STYLE_ID
    el.textContent =
      "@font-face{font-family:'Collapse Hub';font-style:normal;font-weight:700;font-display:swap;" +
      'src:url(data:font/woff2;base64,' + COLLAPSE_FONT_B64 + ") format('woff2');}" +
      "[data-hub-classic]{font-family:'Collapse Hub',var(--font-sans);font-weight:700;}"
    document.head.appendChild(el)
  }
  return el
}

function removeCollapseFont() {
  const el = document.getElementById(INTRO_CLASSIC_STYLE_ID)
  if (el) el.remove()
}

// 旧版 Wordmark 的真实结构：p.wordmark.fit-text + 双 span 测量（aria-hidden 副本撑宽）。
// 类名全部来自官方现有标记（bot 空会话在用，宿主 Tailwind 已编译），不自造 arbitrary 类。
function introBuildClassicHeadline(text = CLASSIC_WORDMARK) {
  const p = document.createElement('p')
  p.className = 'wordmark fit-text mx-auto text-midground mix-blend-plus-lighter dark:text-foreground/90 mb-1'
  p.setAttribute('aria-label', text)
  p.dataset.hubClassic = 'classic'
  p.style.setProperty('--fit-min', '2.75rem')
  p.style.width = 'calc(100% - 1rem)'
  const outer = document.createElement('span')
  const inner = document.createElement('span')
  inner.textContent = text
  outer.appendChild(inner)
  const twin = document.createElement('span')
  twin.setAttribute('aria-hidden', 'true')
  twin.textContent = text
  p.appendChild(outer)
  p.appendChild(twin)
  return p
}

function introApplyClassic(headline) {
  let touched = false
  document.querySelectorAll(INTRO_SLOT).forEach((root) => {
    const marked = root.querySelector('[data-hub-classic]')
    const wing = root.querySelector('div.brand-wing')
    if (marked) {
      // 已注入：只需保证翼标保持隐藏（React 重渲染可能重置样式）
      if (wing && wing.style.display !== 'none') {
        wing.style.display = 'none'
        introClassicHiddenWings.add(wing)
      }
      // custom 档复用注入层：headline 传入且文本不一致时直接改叶子 span
      if (headline) {
        for (const leaf of introLeafSpans(marked)) {
          if (leaf.textContent !== headline) leaf.textContent = headline
        }
      }
      touched = true
      return
    }
    if (!wing) return
    ensureCollapseFont()
    wing.style.display = 'none'
    introClassicHiddenWings.add(wing)
    wing.parentNode.insertBefore(introBuildClassicHeadline(headline), wing)
    touched = true
  })
  return touched
}

function introClearClassic() {
  document.querySelectorAll('[data-hub-classic]').forEach((el) => el.remove())
  for (const wing of introClassicHiddenWings) {
    if (wing.isConnected) wing.style.removeProperty('display')
  }
  introClassicHiddenWings.clear()
  removeCollapseFont()
}

// ── 开场标识：DOM 文本替换层（即时生效）+ 原生键落盘（重启后一致）──────────
// 原生 Intro 结构：[data-slot="aui_intro"] 内
//   字标 = p.fit-text（双 span 测量结构，叶子 span 持文字）
//   提示语 = 容器内非 fit-text 的那个 p
// 直接替换叶子文本：fit-text 的自适应字号按真实文本测量，替换后缩放依旧正确。
// ⚠️ 勿回退 CSS 伪元素方案：font-size:0 隐藏原生文字后，::before 继承 0 号字，
//    自定义文字永远不可见（2026-08-23 实测踩坑）。
// MutationObserver 兜两种情况：弹窗打开后才新渲染的 intro、React 重渲染写回的原生文案。
const INTRO_SLOT = '[data-slot="aui_intro"]'
let introObserver = null
const introOriginalTexts = new Map()   // 叶子元素 → 原始文本（切回原生/禁用时恢复）
let introModeSubscribers = new Set()   // 面板订阅者（v3.3.0 起仅 register 初始化时推送一次对齐）

function writeIntroNative(value) {
  // 记账必须【先于】写：atom.set 会同步触发订阅回调，回调里靠这个值区分
  // 「自己写的」与「官方页改的」。顺序反了会把自己的写误判成外部改动，
  // 导致注入层被多余地重置一次（v3.2 当年踩过这个次序，v3.4.0 别改回去）。
  introNativeLastWritten = value
  // atom 已认领：走官方 $introSplash 写入 = 落盘 + 官方设置页开关实时跟平，
  // 不再需要下面的程序化 click 去对齐（那是 atom 缺席时的兜底）。
  if (writeOfficial(INTRO_NATIVE_KEY, value === 'true')) return
  try {
    localStorage.setItem(INTRO_NATIVE_KEY, value)
  } catch {
    // storage 不可用时静默跳过，注入层不受影响
  }
}

// 反向同步：官方设置页切开关 → 注入层跟平。订阅官方 atom（v3.4.0 新增；
// v3.3.0 删掉了 Storage.prototype.setItem 钩子，反向要重启才对账）。
// 记账防自激：本插件自己写 atom 也会触发回调，靠 lastWritten 区分。
let introNativeLastWritten = null
function watchIntroNative(onChange) {
  return subscribeOfficial(INTRO_NATIVE_KEY, (on) => {
    const value = on ? 'true' : 'false'
    if (value === introNativeLastWritten) return   // 自己刚写的，账已同步
    introNativeLastWritten = value
    onChange(value)
  })
}

// ── 与原生设置页双向同步 ──────────────────────────────────────────
// 设置页开关 = 真实 DOM 按钮：#setting-field-appearance.intro-splash 内的
// button[role=switch]（Radix Switch，aria-label=「开场标识」）。
// 读状态 → aria-checked；写状态 → 程序化 click（走原生 onCheckedChange，
// atom/滑块/落盘全部真实更新，与手点等价）。
function findIntroSettingSwitch() {
  const field =
    document.getElementById('setting-field-appearance.intro-splash') ||
    Array.from(document.querySelectorAll('[id^="setting-field-"]')).find((el) =>
      el.querySelector('button[role="switch"][aria-label="开场标识"]')
    )
  return field ? field.querySelector('button[role="switch"]') : null
}

function readIntroSettingState() {
  const btn = findIntroSettingSwitch()
  return btn ? btn.getAttribute('aria-checked') === 'true' : null
}

// hub 档位变化时，若设置页开关可见且状态不一致，程序化点击对齐
function syncIntroSettingSwitch(mode) {
  const btn = findIntroSettingSwitch()
  if (!btn) return
  const wantOn = mode !== 'off'
  if ((btn.getAttribute('aria-checked') === 'true') !== wantOn) {
    btn.click()
  }
}

function unsubscribeIntroMode(cb) {
  introModeSubscribers.delete(cb)
}

// 面板实例订阅（弹窗开时加入）：v3.4.0 起推送源是官方 $introSplash atom 订阅，
// 官方设置页切开关 → 这里实时推给面板（v3.3.0 那阵无推送源，降级为重启后跟平）。
function subscribeIntroMode(cb) {
  introModeSubscribers.add(cb)
  return unsubscribeIntroMode
}

function introLeafSpans(root) {
  // 字标叶子 span：没有元素子节点的 span（外层 span 只包内层 span，不算叶子）
  return Array.from(root.querySelectorAll('p.fit-text span')).filter((s) => !s.querySelector('*'))
}

function introWrite(headline, tagline) {
  const root = document.querySelector(INTRO_SLOT)
  if (!root) return
  // 上游 23d976f8a6e 翼标化后 p.fit-text 不存在：headline 借 classic 注入层写入
  // （introApplyClassic 同帧完成注入+文本，随后下方既有叶子替换照常收尾，无闪烁）。
  if (headline) {
    const wing = root.querySelector('div.brand-wing')
    if (wing && (wing.style.display !== 'none' || !root.querySelector('p.fit-text'))) {
      introApplyClassic(headline)
    }
    for (const el of introLeafSpans(root)) {
      if (!introOriginalTexts.has(el)) introOriginalTexts.set(el, el.textContent)
      if (el.textContent !== headline) el.textContent = headline
    }
  }
  const p = root.querySelector('p:not(.fit-text)')
  if (p) {
    if (tagline) {
      if (!introOriginalTexts.has(p)) introOriginalTexts.set(p, p.textContent)
      if (p.textContent !== tagline) p.textContent = tagline
    } else if (introOriginalTexts.has(p)) {
      // 清空自定义提示语 → 立即还原为原生随机提示语
      const orig = introOriginalTexts.get(p)
      if (p.textContent !== orig) p.textContent = orig
      introOriginalTexts.delete(p)
    }
  }
}

function introRestore() {
  for (const [el, text] of introOriginalTexts) {
    // classic 档的标记节点不是文本替换产物，不在恢复范围（由 introClearClassic 处置）
    if (el.dataset && el.dataset.hubClassic) continue
    if (el.isConnected && el.textContent !== text) el.textContent = text
  }
  introOriginalTexts.clear()
}

function startIntroObserver() {
  if (introObserver) return
  let scheduled = false
  introObserver = new MutationObserver(() => {
    if (scheduled) return
    scheduled = true
    queueMicrotask(() => {
      scheduled = false
      if (!ctxRef) return
      const mode = ctxRef.storage.get(INTRO_MODE_KEY, 'native')
      if (mode === 'custom') {
        introWrite(
          String(ctxRef.storage.get(INTRO_HEADLINE_KEY, '')).trim(),
          String(ctxRef.storage.get(INTRO_TAGLINE_KEY, '')).trim()
        )
      } else if (mode === 'classic') {
        introApplyClassic()
      }
    })
  })
  introObserver.observe(document.body, { childList: true, subtree: true, characterData: true })
}

function stopIntroObserver() {
  if (introObserver) {
    introObserver.disconnect()
    introObserver = null
  }
}

function applyIntroMode(mode) {
  // v3.3.0：官方 atom 通道与 setItem 钩子已移除（规则 8 合规），唯一路径 =
  // CSS 注入即时显隐 + 原生键落盘（重启后一致）+ 程序化点击同步官方设置页。
  let style = document.getElementById(INTRO_STYLE_ID)
  if (mode === 'off') {
    if (!style) {
      style = document.createElement('style')
      style.id = INTRO_STYLE_ID
      document.head.appendChild(style)
    }
    style.textContent = INTRO_SLOT + '{display:none !important}'
  } else if (style) {
    style.remove()
  }

  if (mode === 'custom') {
    introClearClassic()             // 档位互斥：先摘 classic 注入层再进文本替换
    const headline = ctxRef ? String(ctxRef.storage.get(INTRO_HEADLINE_KEY, '')).trim() : ''
    const tagline = ctxRef ? String(ctxRef.storage.get(INTRO_TAGLINE_KEY, '')).trim() : ''
    introWrite(headline, tagline)   // 当前已在渲染的 intro 立即替换
    startIntroObserver()            // 之后新渲染 / 被写回的交给 observer
  } else {
    stopIntroObserver()
    introRestore()
    if (mode === 'classic') {
      introApplyClassic()           // 已渲染的翼标立即换成经典字标
      startIntroObserver()          // React 重渲染重建翼标时由 observer 重新替换
    } else {
      introClearClassic()           // native/off：摘掉 classic 注入层，翼标回归
    }
  }

  // 原生键落盘：原生/经典/自定义 = 开；关闭 = 关
  writeIntroNative(mode === 'off' ? 'false' : 'true')
  // 设置页开关若正开着，程序化点击对齐（走原生 onCheckedChange，atom+滑块真实更新）
  syncIntroSettingSwitch(mode)
}

function resetIntroOnDispose() {
  // 卸载/重载只清理本插件的 DOM/CSS 注入层，绝不覆写用户原本的原生 intro-splash 开关
  introModeSubscribers.clear()
  stopIntroObserver()
  introRestore()
  introClearClassic()
  const style = document.getElementById(INTRO_STYLE_ID)
  if (style) style.remove()
}

// ── 界面缩放（直接驱动 Hermes 原生缩放，不另起 DOM 层）──────────────
// 与 Settings → Appearance → 界面缩放、View 菜单同一套机制（main process 拥有并持久化）。
// 通过 window.hermesDesktop.zoom 读写，onChanged 让原生侧改动（View 菜单 / Cmd±）实时回灌 UI。
function getNativeZoom() {
  const z = window.hermesDesktop && window.hermesDesktop.zoom
  if (!z) return null
  return z.get().then((r) => r && typeof r.percent === 'number' ? r.percent : null)
    .catch(() => null)
}

function setNativeZoom(percent) {
  const z = window.hermesDesktop && window.hermesDesktop.zoom
  if (!z) return
  z.setPercent(percent)
}

// ── 模块级常驻监听：缩放变化无论如何都回灌 ──────────────────────────
// 关键修复：原生 onChanged 是 per-renderer 的 ipcRenderer.on，主进程每次缩放
// 都会广播给「当前挂了监听的渲染进程」。若只在面板挂载时注册，则弹窗关闭期间
// （尤其在 Settings 里改缩放时）收不到广播 → 反向同步断。故在插件加载时注册常驻
// 监听，缓存到 liveZoom，面板打开时再 seed + 订阅模块级更新。
let liveZoom = null                         // 当前原生缩放 percent（模块级单一真相）
let zoomSubscribers = new Set()             // 面板实例订阅者（弹窗开时加入）
let zoomUnsubscribeNative = null            // 原生常驻监听的退订函数

function handleNativeZoomChange(percent) {
  if (typeof percent !== 'number') return
  liveZoom = percent
  zoomSubscribers.forEach((cb) => cb(percent))
}

// 插件加载时调用：挂原生常驻监听（与弹窗开关无关）
function startNativeZoomWatch() {
  if (zoomUnsubscribeNative) return
  const z = window.hermesDesktop && window.hermesDesktop.zoom
  if (!z) return
  // 立即拉一次当前值，保证 liveZoom 有初始真相
  if (typeof z.get === 'function') {
    z.get().then((r) => { if (r && typeof r.percent === 'number') liveZoom = r.percent }).catch(() => {})
  }
  if (typeof z.onChanged === 'function') {
    zoomUnsubscribeNative = z.onChanged((payload) => {
      if (payload && typeof payload.percent === 'number') handleNativeZoomChange(payload.percent)
    })
  }
}

// 面板实例订阅模块级变化（弹窗开时调用，关时退订）
function subscribeNativeZoom(cb) {
  zoomSubscribers.add(cb)
  // 订阅即刻同步一次当前缓存值，避免弹窗打开时与 liveZoom 脱节
  if (liveZoom != null) cb(liveZoom)
  return () => { zoomSubscribers.delete(cb) }
}

// ── 主题模式（明亮/暗色/跟随系统）─────────────────────────────────
// 官方机制（themes/context.tsx）：mode 存 per-profile localStorage——
//   default profile 写全局键 hermes-desktop-mode-v1；命名 profile 写
//   hermes-desktop-profile-modes-v1 record。官方监听 storage 事件
// （APPEARANCE_KEYS），setItem 即全窗口实时生效——与 zoom 同款官方管道。
const THEME_MODES = [
  { id: 'light', labelKey: 'theme.modeLight' },
  { id: 'dark', labelKey: 'theme.modeDark' },
  { id: 'system', labelKey: 'theme.modeSystem' }
]

// 模式读写交给官方 ThemeProvider（useTheme 的 mode / setMode）：插件不再自维
// localStorage 直写 + 手动补发 storage 事件。原 MODE_GLOBAL_KEY /
// MODE_RECORD_KEY 那套实现随之下线——写的就是这两个键，走官方 setter 更全
// （跨窗口广播、设置页滑块同步都由官方负责）。

function resolvedDark() {
  return document.documentElement.classList.contains('dark') ||
    document.documentElement.dataset.hermesMode === 'dark'
}

// ── 移植项读写 ────────────────────────────────────────────────────
// 枚举类官方键：atom 认领后读 atom（权威值），未认领回落 localStorage。
function readSimpleKey(key, fallback, valid) {
  const v = readOfficial(key, undefined)
  if (typeof v === 'string' && valid.includes(v)) return v
  try {
    const raw = localStorage.getItem(key)
    return raw && valid.includes(raw) ? raw : fallback
  } catch { return fallback }
}

function writeSimpleKey(key, value) {
  // atom 已认领后写它即落盘 + 实时；未认领回落共享偏好桥（对 persistentAtom 仍即时生效）
  if (writeOfficial(key, value)) return
  void writeSharedPref(key, value)
}

// ── 官方 atom 实时通道（静态指纹反解 · 名字无关 · 零翻转）────────────
//
// v3.3.0 为过官方目录规则 8 把这段删了，9 个设置项退化成「重启才生效」。
// 现在恢复实时能力，并且不重踩 v3.2 那版的两个坑：
//   ① v3.2 按 chunk 名正则（session-list-density-*.js）找模块。官方一次重打包
//      把 store 并进别的 chunk，正则就永匹配不到 → 整块静默跳过、零报错。
//      （实证：当前构建里已无此 chunk 名，v3.2 的第一道正则当场扑空。）
//      这里改从主 bundle 的 __vite__mapDeps 拿完整 chunk 依赖表（名字无关），
//      逐个定位「源码里含该键字面量」的 chunk。
//   ② v3.2 用 boolean 值域翻转探测认领 atom。当前构建里一次能命中 7~17 个
//      boolean 候选，指纹多义必错。这里改纯静态：从键字面量（chunk 内唯一）
//      沿变量消费链反解出持有该键的 atom 及其 export 别名，运行期只做
//      「候选里哪个真有 get/set」的最小探测，不做值域猜测。
//
// 已知变量形态（minify 后）与各自解法：
//   KEY=`k`, VAR=se(KEY,`fb`,{...})      persistentAtom        直接可写
//   KEY=`k`, VAR=t(le(KEY,!1))           atom(storedBoolean)   直接可写
//   VAR=se(`k`,`fb`,{...})                键内联首参            直接可写
//   KEY=`k`, BASE=ut(`n`,VAR,e=>VAR.set)  modeBound 包装        BASE 可写
//   KEY=`k`, VAR=t(cond(KEY)?a:b),ATOM=t(派生)  派生 computed   内存态，落盘在官方 setter
//   KEY=`k`, function S(v){A.set(v),persist(KEY,v)}            S 是唯一可写通道
//
// 反解失败一律不猜：读写回落到 localStorage 直写（= v3.3.0 的重启生效行为），
// 面板照常可用、只是该行不实时。绝不为了「看起来实时」而写错 atom。

const OFFICIAL_CHANNEL = (() => {
  const ID = '[A-Za-z_$][\\w$]*'
  const reEsc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

  // 要认领的官方持久化键。走 persistentAtom + SHARED_KEYS 的键（agentShell / portal* /
  // interfaceMode / titlebarAppActions）通过 uiPreferences.write + storage 即可实时同步，
  // 无需反解；这里覆盖未走 persistentAtom 的键以及旧桌面端兜底。
  const CLAIM_KEYS = [
    DENSITY_KEY, TABSTRIP_KEY, TOOL_VIEW_KEY, HIDE_DIFFS_KEY, HIDE_TIMELINE_KEY,
    EMBED_MODE_KEY, REACTIONS_KEY, VIBE_HEARTS_KEY, MODEL_PRICING_KEY, KEEP_AWAKE_KEY,
    APP_ACTIONS_KEY, USER_BUBBLE_KEY, BACKDROP_KEY, INTRO_NATIVE_KEY,
    REASONING_KEY, POPOUT_KEY, CHAT_SCALE_KEY
  ]

  let officialStores = null      // key -> {atom} | {setter}
  let loadPromise = null

  // 花括号配平取函数真实体。不能用固定字符窗口：窗口会溢出到后面的代码里，
  // 让不相干的函数体「看起来」含了键名 → 认领到隔壁函数（已实证）。
  function functionBody(src, braceIdx) {
    let depth = 0
    for (let i = braceIdx; i < src.length; i++) {
      if (src[i] === '{') depth++
      else if (src[i] === '}') { depth--; if (depth === 0) return src.slice(braceIdx + 1, i) }
    }
    return ''
  }

  function matchParen(src, openIdx) {
    let depth = 0
    for (let i = openIdx; i < src.length; i++) {
      const c = src[i]
      if (c === '(' || c === '[' || c === '{') depth++
      else if (c === ')' || c === ']' || c === '}') { depth--; if (depth === 0) return i }
    }
    return -1
  }

  // 实参区间内对某标识符的引用。排除 obj.prop 形式（`$` 与 `.` 都不算边界），
  // 否则 `Xn.poppedOut` 会被误判成引用了 `Xn` 的键。
  function argRefs(src, needle, s, e) {
    const hits = []
    const re = new RegExp('(^|[^\\w$.])' + reEsc(needle) + '(?![\\w$])', 'g')
    const seg = src.slice(s, e)
    let m
    while ((m = re.exec(seg))) { hits.push(s + m.index); if (hits.length > 8) break }
    return hits
  }

  const DECL_SRC = '(?:^|[;,{(]|\\s)\\s*(' + ID + ')\\s*=\\s*(' + ID + ')\\s*\\('
  const VARDEF_SRC = 'function\\s+(' + ID + ')\\s*\\(([^)]*)\\)\\s*\\{'

  // 变量声明 VAR=CALL(...) —— 用 sticky 正则走 lastIndex，绝不 src.slice(from)：
  // chunk 几十万字符，在扫描循环里 slice 会变成 GB 级拷贝把进程拖死（已踩过）。
  function readVarDecl(src, from, re) {
    re.lastIndex = from
    const m = re.exec(src)
    if (!m) return null
    const openIdx = m.index + m[0].length - 1
    const closeIdx = matchParen(src, openIdx)
    if (closeIdx < 0) return null
    return { varName: m[1], argsStart: openIdx + 1, argsEnd: closeIdx }
  }

  function exportMap(src) {
    const m = /export\s*\{/.exec(src)
    if (!m) return {}
    const j = src.indexOf('{', m.index)
    const k = src.indexOf('}', j)
    if (k < 0) return {}
    const nm = {}
    for (const pair of src.slice(j + 1, k).split(',')) {
      const pr = pair.trim().split(/\s+/)
      if (pr.length === 1) nm[pr[0]] = pr[0]
      else if (pr.length === 3 && pr[1] === 'as') nm[pr[0]] = pr[2]
    }
    return nm
  }

  // 从键字面量位置反解候选 export 名。
  // persists = 候选自身是否直接持有该键的持久化通道（写它即落盘）：
  //   直接（persistentAtom / atom(storedBoolean) / modeBound 包装）→ true
  //   派生（VAR=atom(派生变量)）→ false，落盘在官方 setter 里
  //   setter-fn（函数体同含 .set( 与 persist(KEY)）→ true
  function resolveFrom(src, at, key) {
    const nm = exportMap(src)
    const emitted = []
    const seen = new Set()
    const push = (varName, why, persists) => {
      const ex = nm[varName]
      if (!ex || seen.has(ex)) return
      seen.add(ex)
      emitted.push({ exportName: ex, via: why, persists: persists !== false })
    }
    const DECL_RE = new RegExp(DECL_SRC, 'g')
    const VARDEF_RE = new RegExp(VARDEF_SRC, 'g')

    // 情况 1：键先被赋给具名变量 KEYVAR（`var On=`k``）
    const before = src.slice(Math.max(0, at - 90), at)
    const keyvarM = new RegExp('(' + ID + ')\\s*=\\s*`\\s*$').exec(before)
    const keyvar0 = keyvarM ? keyvarM[1] : null

    if (keyvar0) {
      const winEnd = Math.min(src.length, at + 6000)
      let keyvar = keyvar0
      const visited = new Set()
      for (let hop = 0; hop < 3 && !visited.has(keyvar); hop++) {
        visited.add(keyvar)
        // 收集窗口内所有「实参引用了 keyvar」的声明。不能只取第一个：popout 键
        // 的源码里 `Xn=t({…poppedOut:Yn&&…})` 排在真正的 atom `Zn=t(Yn)` 之前，
        // 只取首个会认领到错的那个（已实证）。
        const consumers = []
        DECL_RE.lastIndex = at
        let dm
        while ((dm = DECL_RE.exec(src))) {
          if (dm.index > winEnd) break
          const d = readVarDecl(src, dm.index, DECL_RE)
          if (!d || d.argsEnd > winEnd) continue
          if (argRefs(src, keyvar, d.argsStart, d.argsEnd).length) consumers.push(d)
          if (consumers.length >= 8) break
        }
        if (!consumers.length) {
          // 兜底：部分 store 先把读键逻辑封在初始化 helper（如 function Bn(){...KEYVAR...}），
          // 再由 VAR=atom(Bn()) 消费——把该 helper 名作为下一跳继续追。
          let hm
          VARDEF_RE.lastIndex = at
          let helperName = null
          while ((hm = VARDEF_RE.exec(src))) {
            if (hm.index > winEnd) break
            const body = functionBody(src, hm.index + hm[0].length - 1)
            if (body && !body.includes('.set(') && new RegExp('(^|[^\\w$.])' + reEsc(keyvar) + '(?![\\w$])').test(body)) {
              if (!visited.has(hm[1])) { helperName = hm[1]; break }
            }
          }
          if (helperName) { keyvar = helperName; continue }
          break
        }

        const nexts = []
        for (const c of consumers) {
          // 实参直接引用【原始键变量】= 持有持久化通道；只引用派生变量 = 内存态
          const direct = argRefs(src, keyvar0, c.argsStart, c.argsEnd).length > 0
          push(c.varName, direct ? 'keyvar' : 'derived', direct)
          const after = src.slice(c.argsEnd, Math.min(src.length, c.argsEnd + 4000))
          // modeBound 包装 BASE=ut(`name`,VAR,e=>VAR.set(e))：BASE 才是可写的
          const wrapped = new RegExp('(?:^|[;,{(]|\\s)\\s*(' + ID + ')\\s*=\\s*' + ID + '\\s*\\((?=[^)]*' + reEsc(c.varName) + '\\s*\\.set\\()').exec(after)
          if (wrapped) push(wrapped[1], 'modeBound', true)
          // 只读 computed：args 内无 .set( 时找持有 VAR.set 的包装层
          if (!src.slice(c.argsStart, c.argsEnd).includes('.set(')) {
            const setter = new RegExp('(' + ID + ')\\s*=\\s*' + ID + '\\s*\\([^)]*' + reEsc(c.varName) + '\\s*\\.set\\(').exec(after)
            if (setter) push(setter[1], 'setter-wrapper', true)
          }
          nexts.push(c.varName)
        }

        // 官方 setter：function S(v){ATOM.set(v),persist(KEY,v),…}
        // 硬条件=函数体【自身】同时含 .set( 与原始键变量。条件写松会认领到隔壁
        // 的同类 setter（popout 的 $n 管的是 poppedOut，不是 gestures；已实证认错）。
        let fm
        VARDEF_RE.lastIndex = at
        while ((fm = VARDEF_RE.exec(src))) {
          if (fm.index > winEnd) break
          const body = functionBody(src, fm.index + fm[0].length - 1)
          if (!body) break
          if (!body.includes('.set(')) continue
          if (!new RegExp('(^|[^\\w$.])' + reEsc(keyvar0) + '(?![\\w$])').test(body)) continue
          push(fm[1], 'setter-fn', true)
          break
        }

        // 下一跳跟进任一未访问过的消费者。不能只跟非首个：popout 键的首个消费者
        // Yn=le(Ln,…) 是派生读取，真正的 atom Zn=t(Yn) 在它下游（已实证断链）。
        keyvar = nexts.find((v) => !visited.has(v)) || null
        if (!keyvar) break
      }
    }

    // 情况 2：键内联在调用首参 / 嵌在实参里
    if (!emitted.length) {
      const winStart = Math.max(0, at - 120)
      const win = src.slice(winStart, at + 4000)
      const direct = new RegExp('(?:^|[;,{(]|\\s)\\s*(' + ID + ')\\s*=\\s*' + ID + '\\s*\\(\\s*`' + reEsc(key) + '`').exec(win)
      if (direct) push(direct[1], 'literal-arg', true)
      else {
        const re2 = new RegExp(DECL_SRC, 'g')
        let nd, nested = null
        while ((nd = re2.exec(win))) {
          const d = readVarDecl(win, nd.index, re2)
          if (d && win.slice(d.argsStart, d.argsEnd).includes(key)) { nested = d; break }
        }
        if (nested) push(nested.varName, 'literal-nested', true)
      }
    }
    return emitted
  }

  // chunk 清单 = 主 bundle 的 __vite__mapDeps（完整依赖表，名字无关）
  async function assetsBase() {
    try {
      const scriptEl = document.querySelector('script[src*="index-"]')
      if (!scriptEl) return null
      const mainUrl = new URL(scriptEl.src, location.href)
      const mainSrc = await (await fetch(mainUrl.href)).text()
      const i = mainSrc.indexOf('__vite__mapDeps')
      if (i < 0) return null
      const j = mainSrc.indexOf('[', i)
      let depth = 0, end = -1
      for (let k = j; k < mainSrc.length; k++) {
        if (mainSrc[k] === '[') depth++
        else if (mainSrc[k] === ']') { depth--; if (depth === 0) { end = k + 1; break } }
      }
      if (end < 0) return null
      return { list: JSON.parse(mainSrc.slice(j, end)).map((s) => s.replace(/^\.\//, '')), base: new URL('./', mainUrl).href }
    } catch { return null }
  }

  async function load() {
    officialStores = officialStores || {}
    const env = await assetsBase()
    if (!env) return officialStores
    const srcCache = new Map()
    const readChunk = async (name) => {
      if (!srcCache.has(name)) {
        try { srcCache.set(name, await (await fetch(env.base + name)).text()) }
        catch { srcCache.set(name, null) }
      }
      return srcCache.get(name)
    }

    for (const key of CLAIM_KEYS) {
      if (officialStores[key]) continue
      // 官方新增 lib/ui-preferences/keys.ts（SHARED_KEYS 清单）后，许多键会先出现在
      // 无消费者的 storage chunk 里。这里遍历全部含该键的 chunk，跳过无消费者/多义项，
      // 直到真正认领到导出的 atom 或官方 setter，绝不在清单 chunk 处过早放弃。
      let claimed = false
      let sawChunk = false
      let lastReason = 'no chunk'
      for (const name of env.list) {
        const s = await readChunk(name)
        if (!s || !s.includes(key)) continue
        sawChunk = true
        // 键字面量在该 chunk 内必须唯一，否则无从判断哪个是它的 atom
        if ([...s.matchAll(new RegExp(reEsc(key), 'g'))].length !== 1) {
          lastReason = 'key not unique'; continue
        }
        const at = s.indexOf(key)
        const cands = resolveFrom(s, at, key)
        if (!cands.length) { lastReason = 'no consumer'; continue }
        cands.sort((a, b) => (b.persists ? 1 : 0) - (a.persists ? 1 : 0))

        let mod = null
        try { mod = await import(/* @vite-ignore */ env.base + name) } catch (e) {
          lastReason = 'import ' + e.message; continue
        }
        // 择优顺序（顺序本身就是语义，别随手调）：
        //   ① 持持久化通道的 atom  ← 写它即落盘 + 叫醒订阅
        //   ② 官方 setter 函数        ← atom 未导出时的唯一落盘通道
        //   ③ 任意可写 atom          ← 兜底：可能只改内存态
        const pick = (pred) => { for (const c of cands) { const v = mod[c.exportName]; if (pred(v, c)) return { c, v } } return null }
        let got = pick((v, c) => c.persists && v && typeof v.get === 'function' && typeof v.set === 'function')
          || pick((v, c) => c.via === 'setter-fn' && typeof v === 'function')
          || pick((v) => v && typeof v.get === 'function' && typeof v.set === 'function')
          || pick((v) => typeof v === 'function')
        if (!got) { lastReason = 'no usable export'; continue }
        // setter-fn 走函数通道，其余走 atom 通道
        officialStores[key] = got.c.via === 'setter-fn' ? { setter: got.v } : { atom: got.v }
        // 探针必须 error 级：renderer 只有 error 落盘，info/warn 事后 grep 不到
        console.error('[appearance-hub] ✅ ' + key + ' ← ' + name + ' via ' + got.c.via +
          ' export=' + got.c.exportName)
        claimed = true
        break
      }
      if (!claimed) {
        console.error('[appearance-hub] claim fail (' + (sawChunk ? lastReason : 'no chunk') + '): ' + key)
      }
    }
    return officialStores
  }

  function ensure() {
    if (!loadPromise) loadPromise = load().catch((e) => {
      console.error('[appearance-hub] atom load failed: ' + e.message)
      return officialStores
    })
    return loadPromise
  }

  const api = {
    ensure,
    // 读：认领到 atom 就走 atom（权威值），否则回落调用方的 localStorage 读
    read(key, fallback) {
      const s = officialStores && officialStores[key]
      if (s && s.atom) { try { const v = s.atom.get(); if (v !== undefined && v !== null) return v } catch {} }
      return fallback
    },
    // 写：atom / 官方 setter 优先（落盘与界面刷新都归官方）；都没有则返回 false，
    // 由调用方落回 localStorage 直写（= 重启生效，不实时但正确）
    write(key, value) {
      const s = officialStores && officialStores[key]
      if (s && s.atom) { try { s.atom.set(value); return true } catch {} }
      if (s && s.setter) { try { s.setter(value); return true } catch {} }
      return false
    },
    // 订阅：面板高亮跟随官方设置页的改动。setter 路线无 atom 可订阅 → noop
    subscribe(key, cb) {
      const s = officialStores && officialStores[key]
      if (s && s.atom && typeof s.atom.subscribe === 'function') {
        try { return s.atom.subscribe(cb) } catch {}
      }
      return () => {}
    },
    has(key) { return !!(officialStores && officialStores[key]) }
  }
  return api
})()

function readBackdrop() {
  const v = readOfficial(BACKDROP_KEY, undefined)
  if (typeof v === 'boolean') return v
  try { return localStorage.getItem(BACKDROP_KEY) === 'true' } catch { return false }
}

function writeBackdrop(on) {
  if (writeOfficial(BACKDROP_KEY, on)) return
  void writeSharedPref(BACKDROP_KEY, String(on))
}

// ── 全新界面与 Portal 共享偏好（均走官方 preload uiPreferences 桥）────
// 官方这些键全部是 persistentAtom + SHARED_KEYS：经 uiPreferences.write 落本机共享存储，
// 同步层自动落盘、通知主进程并向各窗口广播 storage 事件，官方 atom 实时接管切态。
function shellGateOk() {
  return sharedPrefBridge() !== null
}

// 读侧以本窗口共享偏好缓存为准（同步层在 app 启动前已从机器存储灌满）
function readEnumShared(key, fallback, valid) {
  try {
    const raw = localStorage.getItem(key)
    return valid.includes(raw) ? raw : fallback
  } catch { return fallback }
}
const writeEnumShared = (key, value, defaultVal) =>
  writeSharedPref(key, value === defaultVal ? null : value)

const PORTAL_ACCENT_IDS = PORTAL_ACCENTS.map((a) => a.id)
const readShellPortal = () => { try { return localStorage.getItem(SHELL_KEY) !== 'false' } catch { return true } }
const writeShellPortal = (on) => writeSharedPref(SHELL_KEY, String(on))
const readPortalAccent = () => readEnumShared(PORTAL_ACCENT_KEY, 'blue', PORTAL_ACCENT_IDS)
const writePortalAccent = (v) => writeEnumShared(PORTAL_ACCENT_KEY, v, 'blue')
const readPortalDensity = () => readEnumShared(PORTAL_DENSITY_KEY, 'comfortable', ['compact'])
const writePortalDensity = (v) => writeEnumShared(PORTAL_DENSITY_KEY, v, 'comfortable')
const readPortalSidebarStyle = () => readEnumShared(PORTAL_SIDEBAR_KEY, 'cards', ['slim', 'rows'])
const writePortalSidebarStyle = (v) => writeEnumShared(PORTAL_SIDEBAR_KEY, v, 'cards')
const readPortalWidth = () => readEnumShared(PORTAL_WIDTH_KEY, 'comfortable', ['wide', 'full'])
const writePortalWidth = (v) => writeEnumShared(PORTAL_WIDTH_KEY, v, 'comfortable')
const readInterfaceMode = () => readEnumShared(INTERFACE_MODE_KEY, 'advanced', ['simple'])
const writeInterfaceMode = (v) => writeEnumShared(INTERFACE_MODE_KEY, v, 'advanced')
const readTextDirection = () => readEnumShared(TEXT_DIR_KEY, 'auto', ['ltr', 'rtl'])
const writeTextDirection = (v) => writeEnumShared(TEXT_DIR_KEY, v, 'auto')

function readPortalArtworkChoice() {
  try { return localStorage.getItem(PORTAL_ARTWORK_KEY) || 'none' } catch { return 'none' }
}

function writePortalArtworkChoice(choice) {
  if (choice && choice !== 'none' && choice !== 'rotate' && ctxRef) {
    ctxRef.storage.set(PORTAL_ARTWORK_LAST_KEY, choice)
  }
  return writeSharedPref(PORTAL_ARTWORK_KEY, choice || 'none')
}

function writePortalArtworkOn(on) {
  if (!on) {
    const cur = readPortalArtworkChoice()
    if (cur && cur !== 'none' && cur !== 'rotate' && ctxRef) {
      ctxRef.storage.set(PORTAL_ARTWORK_LAST_KEY, cur)
    }
    return writeSharedPref(PORTAL_ARTWORK_KEY, 'none')
  }
  const saved = ctxRef ? ctxRef.storage.get(PORTAL_ARTWORK_LAST_KEY, '') : ''
  return writeSharedPref(PORTAL_ARTWORK_KEY, saved && saved !== 'none' ? saved : 'rotate')
}

function readTipsAndTours() {
  try {
    const tips = localStorage.getItem(TIPS_KEY) !== 'false'
    const tours = localStorage.getItem(TOURS_KEY) !== 'false'
    return tips || tours
  } catch { return true }
}

// 单键读：官方两个键独立（经典界面「应用内提示」与「引导导览」各占一行），
// 合并成 OR 会让任意一边关闭都误判成关。
function readBoolShared(key, fallback) {
  const v = readOfficial(key, undefined)
  if (typeof v === 'boolean') return v
  if (v === 'true') return true
  if (v === 'false') return false
  try {
    const raw = localStorage.getItem(key)
    if (raw === 'true') return true
    if (raw === 'false') return false
  } catch {}
  return fallback
}

function writeBoolShared(key, on) {
  const val = String(Boolean(on))
  const bridge = sharedPrefBridge()
  if (bridge) return bridge.write({ values: { [key]: val } }).then(() => true).catch(() => false)
  return writeSharedPref(key, val)
}

function writeTipsAndTours(on) {
  const val = String(on)
  const bridge = sharedPrefBridge()
  if (bridge) {
    return bridge.write({ values: { [TIPS_KEY]: val, [TOURS_KEY]: val } }).then(() => true).catch(() => false)
  }
  void writeSharedPref(TIPS_KEY, val)
  return writeSharedPref(TOURS_KEY, val)
}

// reactions / vibeHearts 在官方存储里用 'on'|'off'，atom 持有 boolean
function readOnOffKey(key, fallback) {
  const v = readOfficial(key, undefined)
  if (typeof v === 'boolean') return v
  try {
    const raw = localStorage.getItem(key)
    if (raw === 'on') return true
    if (raw === 'off') return false
    return fallback
  } catch { return fallback }
}

function writeOnOffKey(key, on) {
  if (writeOfficial(key, on)) return
  try {
    localStorage.setItem(key, on ? 'on' : 'off')
    window.dispatchEvent(new StorageEvent('storage', { key }))
  } catch {}
}

// 保持电脑唤醒（设备级偏好，三档：off / while-working / always；同步原生主进程 power-save blocker）
const KEEP_AWAKE_VALID = ['off', 'while-working', 'always']
function keepAwakeSupported() {
  return Boolean(typeof window !== 'undefined' && window.hermesDesktop && typeof window.hermesDesktop.setKeepAwake === 'function')
}

function readKeepAwakeMode() {
  const v = readOfficial(KEEP_AWAKE_KEY, undefined)
  if (typeof v === 'string' && KEEP_AWAKE_VALID.includes(v)) return v
  try {
    const raw = localStorage.getItem(KEEP_AWAKE_KEY)
    if (raw && KEEP_AWAKE_VALID.includes(raw)) return raw
    const legacy = localStorage.getItem(KEEP_AWAKE_LEGACY_KEY)
    if (legacy !== null) return legacy === 'true' ? 'always' : 'off'
  } catch {}
  return 'while-working'
}

function writeKeepAwakeMode(mode) {
  const next = KEEP_AWAKE_VALID.includes(mode) ? mode : 'while-working'
  if (writeOfficial(KEEP_AWAKE_KEY, next)) return
  try {
    localStorage.setItem(KEEP_AWAKE_KEY, next)
    window.hermesDesktop?.setKeepAwake?.(next)
    window.dispatchEvent(new StorageEvent('storage', { key: KEEP_AWAKE_KEY }))
  } catch {}
}

// ── 桌面宠物（走官方 host.request 网关 RPC：pet.info / pet.select / pet.disable）──
function currentPetProfile() {
  try {
    const p = host && host.state && host.state.profile && typeof host.state.profile.get === 'function'
      ? host.state.profile.get()
      : ''
    const norm = String(p || '').trim()
    return norm || 'default'
  } catch { return 'default' }
}

async function fetchPetStatus() {
  if (!host || typeof host.request !== 'function') return { available: false, enabled: false, slug: '' }
  try {
    const info = await host.request('pet.info', { profile: currentPetProfile() })
    const enabled = Boolean(info && info.enabled)
    const slug = (info && typeof info.slug === 'string' && info.slug) ? info.slug : ''
    if (slug && ctxRef) ctxRef.storage.set(PET_LAST_SLUG_KEY, slug)
    return { available: true, enabled, slug }
  } catch {
    return { available: false, enabled: false, slug: '' }
  }
}

async function togglePetViaGateway(on, knownSlug) {
  if (!host || typeof host.request !== 'function') return { ok: false, reason: 'unavailable' }
  const profile = currentPetProfile()
  if (!on) {
    try {
      await host.request('pet.disable', { profile })
      return { ok: true, enabled: false }
    } catch { return { ok: false, reason: 'error' } }
  }
  let slug = knownSlug || (ctxRef ? ctxRef.storage.get(PET_LAST_SLUG_KEY, '') : '')
  if (!slug) {
    try {
      const g = await host.request('pet.gallery', { profile })
      if (g) {
        slug = g.active || (Array.isArray(g.pets) ? (g.pets.find((p) => p && p.installed)?.slug || '') : '')
      }
    } catch {}
  }
  if (!slug) return { ok: false, reason: 'none' }
  try {
    await host.request('pet.select', { slug, profile })
    if (ctxRef) ctxRef.storage.set(PET_LAST_SLUG_KEY, slug)
    return { ok: true, enabled: true, slug }
  } catch { return { ok: false, reason: 'error' } }
}

function readTranslucencyBook() {
  try {
    const raw = JSON.parse(localStorage.getItem(TRANSLUCENCY_KEY) || 'null')
    if (raw && typeof raw === 'object') {
      return {
        mode: raw.mode === 'glass' || raw.mode === 'clear' ? raw.mode : 'clear',
        base: raw.base || {}, light: raw.light || {}, dark: raw.dark || {}
      }
    }
  } catch {}
  return { mode: 'clear', base: {}, light: {}, dark: {} }
}

// 明暗空槽镜像读取：当前模式槽没显式设置的字段，借用另一槽的显式值，
// 再回落 base、最后出厂默认。只影响读取/推送，不写回落盘数据（不污染官方设置页账本）。
// 解决「暗色调好参数、切回明亮却回落出厂默认（fade=1≈不透明）」的跟随体感问题。
function resolveBookField(book, field, dark) {
  const slot = book[dark ? 'dark' : 'light'] || {}
  const other = book[dark ? 'light' : 'dark'] || {}
  const base = book.base || {}
  const fallback = dark ? { intensity: 22, fade: 0, material: 'titlebar', scope: 'window' }
                        : { intensity: 66, fade: 1, material: 'header', scope: 'window' }
  return slot[field] ?? other[field] ?? base[field] ?? fallback[field]
}

function currentIntensity() {
  const dark = resolvedDark()
  const book = readTranslucencyBook()
  return resolveBookField(book, 'intensity', dark)
}

function persistTranslucencyBook(book, dark) {
  // 经共享偏好桥写盘（同键进机器级存储 + 广播 storage 事件让官方 $translucency 实时同步）
  void writeSharedPref(TRANSLUCENCY_KEY, JSON.stringify(book))
  pushTranslucencyIpc(book, dark)
}

function writeIntensity(intensity) {
  const dark = resolvedDark()
  const book = readTranslucencyBook()
  const slot = dark ? 'dark' : 'light'
  book[slot] = { ...book[slot], intensity }
  persistTranslucencyBook(book, dark)
}

function pushTranslucencyIpc(book, dark) {
  // 实时驱动原生窗口透明效果（官方 IPC 通道）；取值走明暗空槽镜像
  const defaults = dark ? { intensity: 22, fade: 0, material: 'titlebar', scope: 'window' }
                        : { intensity: 66, fade: 1, material: 'header', scope: 'window' }
  try {
    window.hermesDesktop?.setTranslucency?.({
      mode: book.mode,
      intensity: resolveBookField(book, 'intensity', dark),
      fade: resolveBookField(book, 'fade', dark),
      material: resolveBookField(book, 'material', dark),
      scope: resolveBookField(book, 'scope', dark),
      glassSupported: true
    })
  } catch {}
}


// ── 主题（皮肤）───────────────────────────────────────────────────
// 模式/皮肤/清单全部交给官方 ThemeProvider（useTheme）：mode/setMode 切明暗，
// themeName/setTheme 切皮肤，availableThemes = 官方内置 + 用户安装 + 贡献主题。
// 本插件不再自维 localStorage 直写与 storage 监听（那是 v3.4.0 及以前的路径）。
// ── Binshao 主题（Obsidian Primary 移植）──────────────────────────
// 种子值由混合链反解生成（solve-seeds.mjs，正向验证 0 偏差）。
// 交付走官方 THEMES_AREA 贡献（v4 同款）：data 即 DesktopTheme 本体，官方
// listAllThemes() 把 contributedThemes() 并进 availableThemes —— 注册即进面板
// 网格，卸载时随插件 retire。取代 v3.x 直写 hermes-desktop-user-themes-v1 安装位：
// 那条路写的是 localStorage，而官方 $userThemes atom 只在模块初始化时读一次，
// 插件 register 时写进去的值本会话看不到（要重启才进列表）。
const BINSHAO_PATCH_ID = 'hub-binshao-patch'
const USER_THEMES = 
{
  "binshao": {
    "name": "binshao",
    "label": "Binshao",
    "description": "Primary 2.11 暖纸与包豪斯四色体系，明暗双模式；保留原版红蓝黄绿语义配色，不响应强调色设置。",
    "colors": {
      "background": "#f8f5f1",
      "foreground": "#432e14",
      "card": "#f2ece3",
      "cardForeground": "#432e14",
      "muted": "#eee7dd",
      "mutedForeground": "#655134",
      "popover": "#fcfaf8",
      "popoverForeground": "#432e14",
      "primary": "#22729b",
      "primaryForeground": "#fcfaf8",
      "secondary": "#eee7dd",
      "secondaryForeground": "#432e14",
      "accent": "#f2ece3",
      "accentForeground": "#432e14",
      "border": "#e4d7c3",
      "input": "#cfb696",
      "ring": "#22729b",
      "midground": "#22729b",
      "midgroundForeground": "#fcfaf8",
      "composerRing": "#22729b",
      "destructive": "#bf3f36",
      "destructiveForeground": "#fcfaf8",
      "sidebarBackground": "#eee7dd",
      "sidebarBorder": "#e4d7c3",
      "userBubble": "#ebe3d6",
      "userBubbleBorder": "#e4d7c3"
    },
    "darkColors": {
      "background": "#342b23",
      "foreground": "#f0e4d5",
      "card": "#3a3127",
      "cardForeground": "#f0e4d5",
      "muted": "#2a231d",
      "mutedForeground": "#c7b194",
      "popover": "#41352a",
      "popoverForeground": "#f0e4d5",
      "primary": "#4db2d1",
      "primaryForeground": "#1f1a14",
      "secondary": "#2a231d",
      "secondaryForeground": "#f0e4d5",
      "accent": "#ddcab1",
      "accentForeground": "#1f1a14",
      "border": "#6b563d",
      "input": "#51402f",
      "ring": "#4db2d1",
      "midground": "#4197b9",
      "midgroundForeground": "#1f1a14",
      "composerRing": "#4db2d1",
      "destructive": "#e02f29",
      "destructiveForeground": "#fcfaf8",
      "sidebarBackground": "#2a231d",
      "sidebarBorder": "#51402f",
      "userBubble": "#4a3b2c",
      "userBubbleBorder": "#6b563d"
    },
    "terminal": {
      "foreground": "#432e14",
      "cursor": "#22729b",
      "selectionBackground": "rgba(248, 197, 46, 0.28)",
      "black": "#432e14",
      "red": "#bf3f36",
      "green": "#1a7a4f",
      "yellow": "#8c5d00",
      "blue": "#22729b",
      "magenta": "#6c3f8a",
      "cyan": "#1d6373",
      "white": "#655134",
      "brightBlack": "#7b6242",
      "brightRed": "#9a2219",
      "brightGreen": "#146340",
      "brightYellow": "#754d00",
      "brightBlue": "#0a4976",
      "brightMagenta": "#593075",
      "brightCyan": "#144e5c",
      "brightWhite": "#432e14"
    },
    "darkTerminal": {
      "foreground": "#f0e4d5",
      "cursor": "#4db2d1",
      "selectionBackground": "rgba(249, 207, 81, 0.24)",
      "black": "#2a231d",
      "red": "#f7685e",
      "green": "#2ea873",
      "yellow": "#e5aa1f",
      "blue": "#4db2d1",
      "magenta": "#a79ef0",
      "cyan": "#74cbe0",
      "white": "#f0e4d5",
      "brightBlack": "#a88d67",
      "brightRed": "#fc887f",
      "brightGreen": "#54c995",
      "brightYellow": "#f2cc68",
      "brightBlue": "#78c8e2",
      "brightMagenta": "#c2bbf7",
      "brightCyan": "#96dce8",
      "brightWhite": "#faf2e6"
    },
    "customCSS": `
/* ── Binshao: Portal redesigned shell alignment (Primary 2.11.0-beta faithful) ───────
   Preserves Primary 2.11.0-beta's warm sunlit paper & chestnut ink alongside its iconic
   Bauhaus red/blue/yellow/green semantic accents (inline code, toggles, nav, typography). */
:root[data-shell="portal"][data-custom-skin][data-hermes-theme="binshao"] {
  /* Authentic Primary 2.11 light paper ladder:
     window (#e6dccb) < sidebar l-gray-40 (#eee7dd) < card l-gray-30 (#f2ece3)
     < stage l-gray-20 (#f8f5f1) < composer/chip l-gray-10 (#fcfaf8), bubble l-gray-50 (#ebe3d6). */
  --portal-skin-window: #e6dccb;
  --portal-sidebar-background: #eee7dd;
  --portal-page-sidebar-background: #eee7dd;
  --portal-sidebar-panel-background: #eee7dd;
  --portal-surface-stage: #f8f5f1;
  --portal-page-background: #f8f5f1;
  --portal-surface-stage-veil: #f8f5f1;
  --portal-surface-stage-veil-conversation: #f8f5f1;
  --portal-composer-fill: #fcfaf8;
  --portal-surface-elevated: #fcfaf8;
  --portal-welcome-card: #fcfaf8;
  --portal-surface-card: #f2ece3;
  --portal-surface-alert: var(--portal-surface-card);
  --portal-stroke-alert: var(--portal-stroke-edge);
  --portal-surface-keycap: var(--portal-surface-control);
  --portal-stroke-keycap: var(--portal-stroke-control);
  --portal-stroke-floating-menu: var(--portal-stroke-edge);
  --portal-surface-canvas: var(--portal-surface-stage);
  --portal-surface-floating: var(--portal-surface-elevated);
  --portal-text-primary: #432e14;
  --portal-composer-cta-fill: var(--portal-surface-brand);
  --portal-composer-cta-ink: var(--portal-text-on-brand);
  --portal-pr-open-ink: var(--portal-status-online);
  --portal-pr-closed-ink: var(--portal-text-danger);
  --portal-settings-card: #f2ece3;
  --portal-surface-collection: #f2ece3;
  --portal-surface-card-inline: #f2ece3;
  --portal-surface-chrome: #f0e9de;
  --portal-surface-chrome-hover: #e7decb;
  --portal-surface-chrome-pressed: #dfd2bd;
  --portal-status-chip-fill: #fcfaf8;
  --portal-surface-control: #efe8dc;
  --portal-surface-control-hover: #e6dccb;
  --portal-surface-control-pressed: #ddd0ba;
  --portal-surface-field: #fcfaf8;
  --portal-surface-select: #efe8dc;
  --portal-surface-row-hover: #ece3d4;
  --portal-surface-selected: #e1d4bf;
  --portal-surface-floating-hover: #ebe2d3;
  --portal-rail-fill-hover: #f2ece3;
  --portal-rail-fill-selected: #fcfaf8;
  --portal-rail-ink-selected: #22729b;
  --portal-nav-brand-ink: #432e14;
  --portal-nav-ink-active: #432e14;
  /* Crisp warm-cream hover & selection visible on both stage (#f8f5f1) and sidebar (#eee7dd) */
  --portal-nav-fill-hover: #ebe2d3;
  --portal-nav-fill-selected: #e4d7c3;
  --portal-nav-handle-hover: #22729b;
  --portal-nav-collapse-outline: color-mix(in srgb, #22729b 40%, transparent);
  --portal-nav-collapse-tint: color-mix(in srgb, #22729b 10%, transparent);
  --portal-sidebar-hover: #dfd2be;
  --portal-sidebar-row-selected: #d2c0a4;
  --portal-sidebar-action: #f5f0e8;
  --portal-sidebar-action-key: #ebe3d6;
  --portal-sidebar-action-rim: #dfd1bc;
  --portal-sidebar-machine-fill: #ebe3d6;
  --portal-sidebar-card: #f5f0e8;
  --portal-panel-action: #f2ece3;
  --portal-panel-action-hover: #e2d6c3;
  --portal-settings-link: #f2ece3;
  --portal-settings-divider: #e4d7c3;
  --portal-settings-section-ink: #655134;
  --portal-sidebar-agent-fill: linear-gradient(#f6f1ea, #f6f1ea);
  --portal-sidebar-agent-fill-open: linear-gradient(#fcfaf8, #fcfaf8);
  --portal-sidebar-agent-rule: #e4d7c3;
  --portal-sidebar-agent-rule-open: #cfb696;
  --portal-sidebar-count-fill: #e4d7c3;
  /* Primary Bauhaus Cerulean Blue interactive brand (l-blue-30 #22729b / l-blue-40 #0a4976) */
  --portal-surface-brand: #22729b;
  --portal-surface-brand-hover: #185e82;
  --portal-surface-brand-pressed: #0a4976;
  --portal-surface-brand-tile-hover: #185e82;
  --portal-surface-brand-tile-pressed: #0a4976;
  --portal-surface-brand-chip-hover: #185e82;
  --portal-text-on-brand: #fcfaf8;
  --portal-text-brand: #1c6287;
  --portal-surface-brand-selected: #f2ece3;
  --portal-raw-brand-60: color-mix(in srgb, #22729b 50%, transparent);
  --portal-surface-brand-card: #f2ece3;
  --portal-surface-control-toggled: #e8f1f6;
  --portal-focus-ring-color: #22729b;
  /* Primary Bauhaus Red & Yellow spectrum */
  --portal-spectrum-red: #bf3f36;
  --portal-spectrum-yellow: #ecb936;
  /* Authentic Primary warm-cream borders (l-gray-60 #e4d7c3 & l-gray-70 #cfb696) */
  --portal-stroke-hairline: color-mix(in srgb, #cfb696 46%, transparent);
  --portal-stroke-divider: color-mix(in srgb, #cfb696 48%, transparent);
  --portal-stroke-edge: #dfd1bc;
  --portal-stroke-control: #d9c8b0;
  --portal-stroke-field: #cfb696;
  --portal-stroke-strong: #b79d7b;
  --portal-stroke-floating: #dfd1bc;
  --portal-stroke-selected: color-mix(in srgb, #22729b 42%, transparent);
  --portal-surface-scrim: rgb(67 46 20 / 0.28);
  --ui-sidebar-surface-background: #eee7dd;
  --ui-chat-surface-background: #f8f5f1;
  --ui-editor-surface-background: #f8f5f1;
  --ui-green: #1a7a4f;
  /* Authentic Primary warm chestnut ink ladder: l-gray-140 (#432e14) -> l-gray-120 (#655134) -> l-gray-110 (#7b6242) */
  --portal-text-secondary: #655134;
  --portal-text-tertiary: #7b6242;
  --portal-text-quaternary: #7f6645;
  --portal-nav-ink: #655134;
  --portal-nav-count-ink: #7b6242;
  --portal-breadcrumb-ink: #7b6242;
  --portal-breadcrumb-link-ink: #432e14;
  --portal-page-description-ink: #655134;
  --portal-tab-ink: #655134;
  --portal-tab-ink-active: #432e14;
  --portal-tab-count-ink: #7b6242;
  --portal-tab-underline-hover: color-mix(in srgb, #22729b 35%, transparent);
  --portal-tab-underline-active: #22729b;
  --portal-text-chrome: #655134;
  --portal-rail-ink: #655134;
  --portal-text-quiet-opacity: 0.72;
  --portal-composer-prompt-ink: #7b6242;
  /* Authentic Primary Bauhaus semantic palette (l-red / l-green / l-yellow / l-orange / l-blue) */
  --portal-surface-danger-solid: #bf3f36;
  --portal-text-on-danger: #fcfaf8;
  --portal-text-danger: #9a2219;
  --portal-surface-danger: #f7e4e2;
  --portal-surface-danger-hover: #f1d5d2;
  --portal-surface-danger-pressed: #eac5c1;
  --portal-stroke-danger: color-mix(in srgb, #bf3f36 42%, transparent);
  --portal-status-online: #1a7a4f;
  --portal-status-pending: #af3704;
  --portal-status-attention: #8c5d00;
  --portal-status-error-ink: #9a2219;
  --portal-badge-ok-fill: #e3f1e9;
  --portal-badge-ok-ink: #1a7a4f;
  --portal-badge-error-fill: #f7e4e2;
  --portal-badge-error-ink: #9a2219;
  --portal-badge-warn-fill: #faf0d4;
  --portal-badge-warn-ink: #8c5d00;
  --portal-badge-neutral-fill: #ebe3d6;
  --portal-badge-neutral-ink: #432e14;
  --msg-chip-good-fill: #e3f1e9;
  --msg-chip-good-ink: #1a7a4f;
  --msg-chip-warn-fill: #faf0d4;
  --msg-chip-warn-ink: #8c5d00;
  --msg-chip-attention-fill: #faf0d4;
  --msg-chip-attention-ink: #8c5d00;
  --msg-chip-danger-fill: #f7e4e2;
  --msg-chip-danger-ink: #9a2219;
  --msg-chip-neutral-fill: #ebe3d6;
  --msg-chip-neutral-ink: #432e14;
  --msg-chip-brand-fill: #e6f1f7;
  --msg-chip-brand-ink: #0a4976;
}

:root.dark[data-shell="portal"][data-custom-skin][data-hermes-theme="binshao"] {
  /* Authentic Primary 2.11 dark chocolate ladder with crisper stage (#312820) vs card (#3c3228):
     window (#1f1a14) < sidebar (#29221c) < stage (#312820) < card (#3c3228) < composer (#43372c) < bubble (#4d3e30). */
  --portal-skin-window: #1f1a14;
  --portal-sidebar-background: #29221c;
  --portal-page-sidebar-background: #29221c;
  --portal-sidebar-panel-background: #29221c;
  --portal-surface-stage: #312820;
  --portal-page-background: #312820;
  --portal-surface-stage-veil: #312820;
  --portal-surface-stage-veil-conversation: #312820;
  --portal-composer-fill: #43372c;
  --portal-surface-elevated: #43372c;
  --portal-surface-card: #3c3228;
  --portal-surface-alert: var(--portal-surface-card);
  --portal-stroke-alert: var(--portal-stroke-edge);
  --portal-surface-keycap: var(--portal-surface-control);
  --portal-stroke-keycap: var(--portal-stroke-control);
  --portal-stroke-floating-menu: var(--portal-stroke-edge);
  --portal-surface-canvas: var(--portal-surface-stage);
  --portal-surface-floating: var(--portal-surface-elevated);
  --portal-text-primary: #f0e4d5;
  --portal-composer-cta-fill: var(--portal-surface-brand);
  --portal-composer-cta-ink: var(--portal-text-on-brand);
  --portal-pr-open-ink: var(--portal-status-online);
  --portal-pr-closed-ink: var(--portal-text-danger);
  --portal-settings-card: #3c3228;
  --portal-surface-collection: #3a3026;
  --portal-welcome-card: #3e342a;
  --portal-surface-card-inline: #3c3228;
  --portal-surface-chrome: #2f2720;
  --portal-surface-chrome-hover: #3c3228;
  --portal-surface-chrome-pressed: #483c30;
  --portal-status-chip-fill: #332a22;
  --portal-surface-control: #3e3429;
  --portal-surface-control-hover: #493d30;
  --portal-surface-control-pressed: #544536;
  --portal-surface-field: #43372c;
  --portal-surface-select: #3e3429;
  --portal-surface-row-hover: #3e3329;
  --portal-surface-selected: #4b3e31;
  --portal-surface-floating-hover: #524436;
  --portal-rail-fill-hover: #2f2720;
  --portal-rail-fill-selected: #3c3228;
  --portal-rail-ink-selected: #4db2d1;
  --portal-nav-brand-ink: #f0e4d5;
  --portal-nav-ink-active: #f0e4d5;
  --portal-nav-fill-hover: #3f342a;
  --portal-nav-fill-selected: #4b3e31;
  --portal-nav-handle-hover: #4db2d1;
  --portal-nav-collapse-outline: color-mix(in srgb, #4db2d1 42%, transparent);
  --portal-nav-collapse-tint: color-mix(in srgb, #4db2d1 12%, transparent);
  --portal-sidebar-hover: #3c3228;
  --portal-sidebar-row-selected: #493c2f;
  --portal-sidebar-action: #322a22;
  --portal-sidebar-action-key: #3e3429;
  --portal-sidebar-action-rim: #51402f;
  --portal-sidebar-machine-fill: #2f2720;
  --portal-sidebar-card: #322a22;
  --portal-panel-action: #3a3026;
  --portal-panel-action-hover: #45392d;
  --portal-settings-link: #3c3228;
  --portal-settings-divider: #483b2e;
  --portal-settings-section-ink: #ddcab1;
  --portal-sidebar-agent-fill: linear-gradient(#322a22, #322a22);
  --portal-sidebar-agent-fill-open: linear-gradient(#41352a, #41352a);
  --portal-sidebar-agent-rule: #483b2e;
  --portal-sidebar-agent-rule-open: #6b563d;
  --portal-sidebar-count-fill: #3e3429;
  /* Primary Dark Bauhaus Sky-Blue interactive brand (d-blue-20 #4db2d1) */
  --portal-surface-brand: #4db2d1;
  --portal-surface-brand-hover: #69c3de;
  --portal-surface-brand-pressed: #3b9cb9;
  --portal-surface-brand-tile-hover: #69c3de;
  --portal-surface-brand-tile-pressed: #3b9cb9;
  --portal-surface-brand-chip-hover: #69c3de;
  --portal-text-on-brand: #1f1a14;
  --portal-text-brand: #69c3de;
  --portal-surface-brand-selected: #3e3429;
  --portal-raw-brand-60: color-mix(in srgb, #4db2d1 55%, transparent);
  --portal-surface-brand-card: #3c3228;
  --portal-surface-control-toggled: #2a3f4a;
  --portal-focus-ring-color: #4db2d1;
  --portal-spectrum-red: #f7685e;
  --portal-spectrum-yellow: #e5aa1f;
  --portal-stroke-hairline: color-mix(in srgb, #ddcab1 11%, transparent);
  --portal-stroke-divider: color-mix(in srgb, #ddcab1 11%, transparent);
  --portal-stroke-edge: color-mix(in srgb, #ddcab1 15%, transparent);
  --portal-stroke-control: #51402f;
  --portal-stroke-field: #6b563d;
  --portal-stroke-strong: #856d50;
  --portal-stroke-floating: #51402f;
  --portal-stroke-selected: color-mix(in srgb, #4db2d1 40%, transparent);
  --portal-surface-scrim: rgb(16 12 8 / 0.62);
  --ui-sidebar-surface-background: #29221c;
  --ui-chat-surface-background: #312820;
  --ui-editor-surface-background: #312820;
  --ui-green: #2ea873;
  /* Authentic Primary dark cream ink ladder: d-gray-10 (#f0e4d5) -> d-gray-20 (#ddcab1) -> d-gray-30 (#c7b194) */
  --portal-text-secondary: #ddcab1;
  --portal-text-tertiary: #c7b194;
  --portal-text-quaternary: #b59d7e;
  --portal-nav-ink: #ddcab1;
  --portal-nav-count-ink: #c7b194;
  --portal-breadcrumb-ink: #c7b194;
  --portal-breadcrumb-link-ink: #f0e4d5;
  --portal-page-description-ink: #ddcab1;
  --portal-tab-ink: #ddcab1;
  --portal-tab-ink-active: #f0e4d5;
  --portal-tab-count-ink: #c7b194;
  --portal-tab-underline-hover: color-mix(in srgb, #4db2d1 38%, transparent);
  --portal-tab-underline-active: #4db2d1;
  --portal-text-chrome: #c7b194;
  --portal-rail-ink: #c7b194;
  --portal-text-quiet-opacity: 0.72;
  --portal-composer-prompt-ink: #c7b194;
  --portal-surface-danger-solid: #b8332a;
  --portal-text-on-danger: #fcfaf8;
  --portal-text-danger: #f7877e;
  --portal-surface-danger: color-mix(in srgb, #f54e42 14%, #312820);
  --portal-surface-danger-hover: color-mix(in srgb, #f54e42 22%, #312820);
  --portal-surface-danger-pressed: color-mix(in srgb, #f54e42 28%, #312820);
  --portal-stroke-danger: color-mix(in srgb, #f7877e 42%, transparent);
  --portal-status-online: #54c995;
  --portal-status-pending: #eea359;
  --portal-status-attention: #e5aa1f;
  --portal-status-error-ink: #f7877e;
  --portal-badge-ok-fill: #24573d;
  --portal-badge-ok-ink: #f0e4d5;
  --portal-badge-error-fill: #992922;
  --portal-badge-error-ink: #fcfaf8;
  --portal-badge-warn-fill: #5c4012;
  --portal-badge-warn-ink: #f5d37f;
  --portal-badge-neutral-fill: #45382c;
  --portal-badge-neutral-ink: #f0e4d5;
  --msg-chip-good-fill: #24573d;
  --msg-chip-good-ink: #f0e4d5;
  --msg-chip-warn-fill: #5c4012;
  --msg-chip-warn-ink: #f5d37f;
  --msg-chip-attention-fill: #5c4012;
  --msg-chip-attention-ink: #f5d37f;
  --msg-chip-danger-fill: #992922;
  --msg-chip-danger-ink: #fcfaf8;
  --msg-chip-neutral-fill: #45382c;
  --msg-chip-neutral-ink: #f0e4d5;
  --msg-chip-brand-fill: #4db2d1;
  --msg-chip-brand-ink: #1f1a14;
}

/* Keep composer dock curtain & sticky-prompt edge pixel-identical to stage (no darker canvas bleed block). */
:root[data-shell="portal"][data-custom-skin][data-hermes-theme="binshao"]
  :is([data-slot="composer-dock"][data-redesigned-composer]:not([data-popped-out])::before, [data-slot="aui_sticky-prompt-edge"]) {
  background: var(--portal-surface-stage);
  background-color: var(--portal-surface-stage);
}

/* Soften Portal light composer's 60% ink ring to match Primary's warm l-gray-60/70 hairline. */
:root[data-shell="portal"][data-custom-skin][data-hermes-theme="binshao"]:not(.dark)
  [data-redesigned-composer] [data-slot="composer-surface"] {
  box-shadow: 0 0 0 1px var(--portal-stroke-control), 0 1px 2px var(--portal-raw-shadow-4);
}

:root[data-shell="portal"][data-custom-skin][data-hermes-theme="binshao"] :is([data-slot="aui_thread-content"], [data-room-transcript]) {
  --portal-conversation-fill: #ebe3d6;
  --portal-conversation-done: var(--portal-status-online);
}

:root.dark[data-shell="portal"][data-custom-skin][data-hermes-theme="binshao"] :is([data-slot="aui_thread-content"], [data-room-transcript]) {
  --portal-conversation-fill: #4d3e30;
  --portal-conversation-done: var(--portal-status-online);
}

/* Primary 2.11 signature emerald-green enabled switches & checkboxes */
:root[data-hermes-theme="binshao"]:not(.dark) :is([data-slot="switch"][data-state="checked"], button[role="switch"][aria-checked="true"]) {
  background-color: #329562;
}
:root.dark[data-hermes-theme="binshao"] :is([data-slot="switch"][data-state="checked"], button[role="switch"][aria-checked="true"]) {
  background-color: #108454;
}

/* Primary 2.11 editorial Markdown typography tuned for AI chat:
   bold -> deep warm chestnut/cream (avoiding red overload), italic -> cerulean blue,
   blockquote -> lifted paper card with warm left rule. */
:root[data-hermes-theme="binshao"]:not(.dark) :is([data-slot="aui_thread-content"], [data-room-transcript]) strong {
  color: #432e14;
}
:root.dark[data-hermes-theme="binshao"] :is([data-slot="aui_thread-content"], [data-room-transcript]) strong {
  color: #faf2e6;
}
:root[data-hermes-theme="binshao"]:not(.dark) :is([data-slot="aui_thread-content"], [data-room-transcript]) em {
  color: #22729b;
}
:root.dark[data-hermes-theme="binshao"] :is([data-slot="aui_thread-content"], [data-room-transcript]) em {
  color: #4db2d1;
}
:root[data-hermes-theme="binshao"]:not(.dark) :is([data-slot="aui_thread-content"], [data-room-transcript]) blockquote {
  background-color: #fcfaf8;
  border-left-color: #cfb696;
}
:root.dark[data-hermes-theme="binshao"] :is([data-slot="aui_thread-content"], [data-room-transcript]) blockquote {
  background-color: #29221c;
  border-left-color: #6b563d;
}

/* Right-sidebar toggles: pin the open highlight to this theme — the host ring reads
   --portal-raw-brand-60 (portal accent), taken over in the root blocks above; this
   element layer keeps both toggle buttons locked regardless of variable chains. */
:root[data-shell="portal"][data-custom-skin][data-hermes-theme="binshao"] [data-slot="portal-side-panel-toggle"]:is([aria-pressed="true"]) {
  background-color: var(--portal-surface-brand-selected);
  box-shadow: inset 0 0 0 1px var(--portal-raw-brand-60);
  color: var(--ui-text-primary);
}
:root[data-shell="portal"][data-custom-skin][data-hermes-theme="binshao"] .portal-simple-panel-toggle[data-active="true"] {
  border-color: var(--portal-focus-ring-color);
  background-color: var(--portal-surface-brand-selected);
  color: var(--portal-text-brand);
}

/* Composer editor scrollbar (main + edit share this slot): theme-coloured thumb via the
   standard scrollbar-color channel, which the Portal editor's scrollbar-width makes
   Chromium prefer over ::-webkit-scrollbar. Width/geometry untouched. */
:root[data-shell="portal"][data-custom-skin][data-hermes-theme="binshao"]:not(.dark) [data-slot="composer-rich-input"] {
  scrollbar-color: color-mix(in srgb, #7b6242 36%, transparent) transparent;
}
:root.dark[data-shell="portal"][data-custom-skin][data-hermes-theme="binshao"] [data-slot="composer-rich-input"] {
  scrollbar-color: color-mix(in srgb, #c7b194 36%, transparent) transparent;
}
:root[data-shell="portal"][data-custom-skin][data-hermes-theme="binshao"]:not(.dark) [data-slot="composer-rich-input"]::-webkit-scrollbar-thumb {
  background: color-mix(in srgb, #7b6242 36%, transparent);
  background-clip: padding-box;
  border-radius: 9999rem;
}
:root.dark[data-shell="portal"][data-custom-skin][data-hermes-theme="binshao"] [data-slot="composer-rich-input"]::-webkit-scrollbar-thumb {
  background: color-mix(in srgb, #c7b194 36%, transparent);
  background-clip: padding-box;
  border-radius: 9999rem;
}
`
  }
}
// 层2配色补丁：选中黄/输入框底/行内代码（Primary 2.11 标志性红字白底行内代码与荧光黄选中），
// 作用域锁 [data-hermes-theme="binshao"]，不泄漏其他主题。
const BINSHAO_PATCH_CSS = `[data-hermes-theme="binshao"] {
  --ui-selection-background: rgba(248, 197, 46, 0.28);
  --ui-bg-input: #fcfaf8;
  --ui-inline-code-background: #fcfaf8;
  --ui-inline-code-foreground: #bf3f36;
}
[data-hermes-theme="binshao"].dark {
  --ui-selection-background: rgba(249, 207, 81, 0.24);
  --ui-bg-input: #41352a;
  --ui-inline-code-background: #231e1a;
  --ui-inline-code-foreground: #f7685e;
}
`

// 层2 补丁（官方主题色覆盖不到的变量）仍走 style 注入；主题本体走上面的
// THEMES_AREA 贡献。
function injectBinshaoPatchCss() {
  document.getElementById(BINSHAO_PATCH_ID)?.remove()
  const style = document.createElement('style')
  style.id = BINSHAO_PATCH_ID
  style.textContent = BINSHAO_PATCH_CSS
  document.head.appendChild(style)
}

const BINSHAO_THEME = USER_THEMES.binshao

// Ink & Paper：灰阶纸墨主题，固定排在 Binshao 前、列表末尾。
const INK_PAPER_THEME = {
  "name": "ink-paper",
  "label": "Ink & Paper",
  "description": "灰阶纸墨，极简中性；锁定黑白灰阶配色，不响应强调色设置。",
  "colors": {
    "background": "#fcfcfd",
    "foreground": "#141619",
    "card": "#ffffff",
    "cardForeground": "#141619",
    "muted": "#e6e9ec",
    "mutedForeground": "#3d4249",
    "popover": "#ffffff",
    "popoverForeground": "#141619",
    "primary": "#1c1f23",
    "primaryForeground": "#ffffff",
    "secondary": "#e2e6ea",
    "secondaryForeground": "#141619",
    "accent": "#e6e9ec",
    "accentForeground": "#141619",
    "border": "#3d4249",
    "input": "#3d4249",
    "ring": "#1c1f23",
    "midground": "#1c1f23",
    "midgroundForeground": "#ffffff",
    "composerRing": "#1c1f23",
    "destructive": "#9e2b25",
    "destructiveForeground": "#ffffff",
    "sidebarBackground": "#e6e9ec",
    "sidebarBorder": "#3d4249",
    "userBubble": "#f1f3f6",
    "userBubbleBorder": "#3d4249"
  },
  "darkColors": {
    "background": "#1c1e21",
    "foreground": "#f2f4f7",
    "card": "#26292e",
    "cardForeground": "#f2f4f7",
    "muted": "#22252a",
    "mutedForeground": "#c2c7cf",
    "popover": "#26292e",
    "popoverForeground": "#f2f4f7",
    "primary": "#e8eaed",
    "primaryForeground": "#141619",
    "secondary": "#2d3136",
    "secondaryForeground": "#f2f4f7",
    "accent": "#2d3136",
    "accentForeground": "#f2f4f7",
    "border": "#aeb4bd",
    "input": "#aeb4bd",
    "ring": "#d8dce2",
    "midground": "#d8dce2",
    "midgroundForeground": "#141619",
    "composerRing": "#d8dce2",
    "destructive": "#7a2520",
    "destructiveForeground": "#ffffff",
    "sidebarBackground": "#22252a",
    "sidebarBorder": "#aeb4bd",
    "userBubble": "#2d3136",
    "userBubbleBorder": "#aeb4bd"
  },
  "terminal": {
    "foreground": "#141619",
    "cursor": "#1c1f23",
    "selectionBackground": "#c9cdd2cc",
    "black": "#141619",
    "red": "#9e2b25",
    "green": "#4f6354",
    "yellow": "#6b4e00",
    "blue": "#4a5560",
    "magenta": "#5b4a6a",
    "cyan": "#4f6b6b",
    "white": "#565c64",
    "brightBlack": "#3d4249",
    "brightRed": "#8a1f1a",
    "brightGreen": "#3f5144",
    "brightYellow": "#7a5a00",
    "brightBlue": "#5a6673",
    "brightMagenta": "#6d5a7d",
    "brightCyan": "#4b6868",
    "brightWhite": "#141619"
  },
  "darkTerminal": {
    "foreground": "#f2f4f7",
    "cursor": "#e8eaed",
    "selectionBackground": "#4a5058b3",
    "black": "#2d3136",
    "red": "#f0a8a2",
    "green": "#a7b8a8",
    "yellow": "#d6a45a",
    "blue": "#a9b1bb",
    "magenta": "#c3b2d4",
    "cyan": "#8fb3b3",
    "white": "#f2f4f7",
    "brightBlack": "#8f959e",
    "brightRed": "#ffc4be",
    "brightGreen": "#c3d1c3",
    "brightYellow": "#e8c682",
    "brightBlue": "#c3c9d1",
    "brightMagenta": "#d8cbe5",
    "brightCyan": "#b2cfcf",
    "brightWhite": "#ffffff"
  },
  "customCSS": "\n/* ── Ink & Paper tokens ─────────────────────────────────────────── */\nhtml[data-hermes-theme=\"ink-paper\"] {\n  --hc-surface: #fcfcfd;\n  --hc-surface-muted: #e6e9ec;\n  --hc-surface-inset: #f1f3f6;\n  --hc-surface-overlay: #ffffff;\n  --hc-surface-emphasis: #1c1f23;\n  --hc-card-surface: #ffffff;\n  --hc-bubble: #f1f3f6;\n  --hc-line: #3d4249;\n  --hc-fg: #141619;\n  --hc-fg-muted: #3d4249;\n  --hc-fg-subtle: #50565e;\n  --hc-fg-quaternary: #50565e;\n  --hc-accent: #1c1f23;\n  --hc-accent-strong: #0b0d0f;\n  --hc-on-accent: #ffffff;\n  --hc-accent-soft: #e6e9ec;\n  --hc-primary: #1c1f23;\n  --hc-primary-text: #1c1f23;\n  --hc-primary-border: #0b0d0f;\n  --hc-primary-foreground: #ffffff;\n  --hc-danger: #9e2b25;\n  --hc-danger-fg: #8a1f1a;\n  --hc-danger-soft: #f5e7e5;\n  --hc-success: #4f6354;\n  --hc-success-fg: #3f5144;\n  --hc-success-soft: #e8eee8;\n  --hc-success-dot: #4f6354;\n  --hc-attention: #7a5a00;\n  --hc-attention-fg: #6b4e00;\n  --hc-attention-soft: #f5edd8;\n  --hc-done: #5b4a6a;\n  --hc-done-fg: #4c3d5a;\n  --hc-done-soft: #efeaf4;\n  --hc-control: #e2e6ea;\n  --hc-control-hover: #d6dbe0;\n  --hc-control-active: #cbd1d7;\n  --hc-row-hover: #dae0e7;\n  --hc-row-active: #ced4da;\n  --hc-selection-fg: #141619;\n  --hc-shadow: 0 1px 2px color-mix(in srgb, #141619 8%, transparent), 0 10px 28px -14px color-mix(in srgb, #141619 26%, transparent);\n  --hc-tooltip-line: color-mix(in srgb, var(--hc-line) 70%, transparent);\n  --hc-menu-border: color-mix(in srgb, var(--hc-line) 58%, transparent);\n  --hc-switch-thumb: #ffffff;\n  --hc-switch-thumb-checked: #ffffff;\n  --hc-chip-sent: #ffffff;\n  --hc-chip-sent-line: color-mix(in srgb, var(--hc-line) 30%, transparent);\n  --hc-chip-input-line: color-mix(in srgb, var(--hc-line) 22%, transparent);\n\n  /* surfaces */\n  --ui-base: var(--hc-fg);\n  --ui-bg-chrome: var(--hc-surface);\n  --ui-bg-sidebar: var(--hc-surface-muted);\n  --ui-bg-editor: var(--hc-card-surface);\n  --ui-bg-elevated: var(--hc-surface-overlay);\n  --ui-bg-input: var(--hc-card-surface);\n  --ui-bg-card: var(--hc-surface-inset);\n  --ui-bg-primary: var(--hc-control-hover);\n  --ui-bg-secondary: var(--hc-control);\n  --ui-bg-tertiary: var(--hc-surface-muted);\n  --ui-bg-quaternary: var(--hc-control);\n  --ui-bg-quinary: var(--hc-card-surface);\n  --ui-row-hover-background: var(--hc-row-hover);\n  --ui-row-active-background: var(--hc-row-active);\n  --ui-row-open-background: var(--hc-row-active);\n  --ui-control-hover-background: var(--hc-control-hover);\n  --ui-control-active-background: var(--hc-control-active);\n  --ui-surface-background: var(--hc-surface);\n  --ui-sidebar-surface-background: var(--hc-surface-muted);\n  --ui-chat-surface-background: var(--hc-surface);\n  --ui-editor-surface-background: var(--hc-card-surface);\n  --ui-terminal-surface-background: var(--hc-surface);\n  --ui-widget-surface-background: var(--hc-surface-inset);\n  --ui-chat-bubble-background: var(--hc-card-surface);\n  --ui-chat-bubble-opaque-background: var(--hc-card-surface);\n  --ui-inline-code-background: var(--hc-control);\n  --ui-inline-code-foreground: var(--hc-fg);\n  --composer-fill: var(--hc-card-surface);\n\n  /* text */\n  --ui-text-primary: var(--hc-fg);\n  --ui-text-secondary: var(--hc-fg-muted);\n  --ui-text-tertiary: var(--hc-fg-subtle);\n  --ui-text-quaternary: var(--hc-fg-quaternary);\n  --conversation-scaffold-text: var(--hc-fg-muted);\n  --conversation-scaffold-meta: var(--hc-fg-subtle);\n\n  /* lines */\n  --ui-stroke-primary: var(--hc-line);\n  --ui-stroke-secondary: var(--hc-line);\n  --ui-stroke-tertiary: color-mix(in srgb, var(--hc-line) 65%, transparent);\n  --ui-stroke-quaternary: color-mix(in srgb, var(--hc-line) 40%, transparent);\n  --ui-sash-hover-border: var(--hc-accent);\n  --ui-sash-hover-background: color-mix(in srgb, var(--hc-accent) 10%, transparent);\n  --sidebar-edge-border: var(--hc-line);\n  --stroke-nous: var(--hc-line);\n  --dt-border: var(--hc-line) !important;\n  --dt-input: var(--hc-line) !important;\n  --dt-ring: var(--hc-accent) !important;\n  --dt-sidebar-border: var(--hc-line) !important;\n  --dt-user-bubble-border: var(--hc-line) !important;\n  --dt-composer-ring: var(--hc-accent) !important;\n  --dt-card: var(--hc-card-surface);\n  --dt-popover: var(--hc-surface-overlay);\n  --dt-background: var(--hc-surface);\n  --dt-foreground: var(--hc-fg);\n  --dt-card-foreground: var(--hc-fg);\n  --dt-popover-foreground: var(--hc-fg);\n  --dt-muted: var(--hc-control) !important;\n  --dt-muted-foreground: var(--hc-fg-muted);\n  --dt-primary: var(--hc-primary);\n  --dt-primary-foreground: var(--hc-primary-foreground) !important;\n  --dt-primary-solid: var(--hc-primary) !important;\n  --dt-primary-solid-foreground: var(--hc-primary-foreground) !important;\n  --dt-secondary: var(--hc-control);\n  --dt-secondary-foreground: var(--hc-fg) !important;\n  --dt-accent: var(--hc-accent-soft);\n  --dt-accent-foreground: var(--hc-fg) !important;\n  --dt-destructive: var(--hc-danger) !important;\n  --dt-destructive-foreground: #ffffff !important;\n  --dt-user-bubble: color-mix(in srgb, var(--hc-bubble) var(--user-bubble-keep, 100%), transparent);\n  --dt-input-border: 100%;\n  --dt-input-bg: 100%;\n  --dt-input-inset: none;\n\n  /* semantic + chrome */\n  --ui-accent: var(--hc-accent);\n  --ui-accent-secondary: var(--hc-accent);\n  --ui-warm: var(--hc-fg-muted);\n  /* Ink text and ink fill are separate roles; no hue is used for either. */\n  --theme-primary: var(--hc-primary-text) !important;\n  --ui-red: var(--hc-danger-fg);\n  --ui-green: var(--hc-success-fg);\n  --ui-blue: #3d4249;\n  --ui-yellow: var(--hc-attention-fg);\n  --ui-orange: color-mix(in srgb, var(--hc-attention-fg) 55%, var(--hc-danger-fg));\n  --ui-purple: var(--hc-done-fg);\n  --ui-cyan: #4f6b6b;\n  --ui-success: var(--hc-success-dot) !important;\n  --ui-diff-add-border: var(--hc-success-fg);\n  --ui-diff-add-background: var(--hc-success-soft);\n  --ui-diff-add-foreground: var(--hc-success-fg);\n  --ui-diff-remove-border: var(--hc-danger-fg);\n  --ui-diff-remove-background: var(--hc-danger-soft);\n  --ui-diff-remove-foreground: var(--hc-danger-fg);\n  --ui-tab-hover-darken: 4%;\n  --pane-tab-active-accent: var(--hc-accent);\n  --shadow-xs: none;\n  --shadow-sm: none;\n  --shadow-md: var(--hc-shadow);\n  --shadow-lg: var(--hc-shadow);\n  --shadow-nous: var(--hc-shadow);\n  --shadow-composer: none;\n  --noise-opacity-mul: 0 !important;\n}\n\nhtml.dark[data-hermes-theme=\"ink-paper\"] {\n  --hc-surface: #1c1e21;\n  --hc-surface-muted: #22252a;\n  --hc-surface-inset: #15171a;\n  --hc-surface-overlay: #26292e;\n  --hc-surface-emphasis: #e8eaed;\n  --hc-card-surface: #26292e;\n  --hc-bubble: #2d3136;\n  --hc-line: #aeb4bd;\n  --hc-fg: #f2f4f7;\n  --hc-fg-muted: #c5cbd3;\n  --hc-fg-subtle: #b0b6bf;\n  --hc-fg-quaternary: #b0b6bf;\n  --hc-accent: #d8dce2;\n  --hc-accent-strong: #eef0f3;\n  --hc-on-accent: #141619;\n  --hc-accent-soft: #2d3136;\n  --hc-primary: #e8eaed;\n  --hc-primary-text: #e8eaed;\n  --hc-primary-border: #c3c8cf;\n  --hc-primary-foreground: #141619;\n  --hc-danger: #7a2520;\n  --hc-danger-fg: #f0a8a2;\n  --hc-danger-soft: #3a2321;\n  --hc-success: #3f4f43;\n  --hc-success-fg: #a7b8a8;\n  --hc-success-soft: #24322a;\n  --hc-success-dot: #a7b8a8;\n  --hc-attention: #6b4e00;\n  --hc-attention-fg: #d6a45a;\n  --hc-attention-soft: #3a3020;\n  --hc-done: #4c3d5a;\n  --hc-done-fg: #c3b2d4;\n  --hc-done-soft: #2e2738;\n  --hc-control: #2d3136;\n  --hc-control-hover: #34383e;\n  --hc-control-active: #3d4249;\n  --hc-row-hover: #34383e;\n  --hc-row-active: #3a3f46;\n  --hc-selection-fg: #f2f4f7;\n  --hc-shadow: 0 1px 2px rgb(0 0 0 / 0.5), 0 12px 32px -14px rgb(0 0 0 / 0.8);\n  --hc-tooltip-line: color-mix(in srgb, var(--hc-line) 60%, transparent);\n  --hc-menu-border: color-mix(in srgb, var(--hc-line) 58%, transparent);\n  --hc-switch-thumb: #e8eaed;\n  --hc-switch-thumb-checked: #141619;\n  --hc-chip-sent: #34383e;\n  --ui-blue: #c3c9d1;\n  --ui-cyan: #8fb3b3;\n  --ui-tab-hover-darken: 10%;\n}\n\n/* Keep the app's Mono-style yellow selection band. Force the foreground:\n   gradient titles set color: transparent important, which otherwise leaves\n   selected text as a bare colored bar. */\nhtml[data-hermes-theme=\"ink-paper\"] ::selection {\n  color: var(--hc-selection-fg) !important;\n}\n\n/* Form fields ship selection:bg-primary, so their band is ink while the rule\n   above forces ink selection text — selected text vanishes. Keep the app's\n   yellow band inside inputs and textareas too. */\nhtml[data-hermes-theme=\"ink-paper\"] :is(input, textarea)::selection {\n  background-color: var(--ui-selection-background) !important;\n  color: var(--hc-selection-fg) !important;\n}\n\n/* Links are ink with an underline; no hue is needed to identify them. */\nhtml[data-hermes-theme=\"ink-paper\"] .aui-md a {\n  text-decoration: underline;\n  text-decoration-thickness: 1px;\n  text-underline-offset: 2px;\n  text-decoration-color: color-mix(in srgb, currentColor 55%, transparent);\n}\n\n/* ── L0: window regions ─────────────────────────────────────────── */\nhtml[data-hermes-theme=\"ink-paper\"] [data-slot=\"statusbar\"],\nhtml[data-hermes-theme=\"ink-paper\"] [data-slot=\"sidebar-footer\"] {\n  box-shadow: inset 0 1px 0 var(--hc-line);\n}\n\nhtml[data-hermes-theme=\"ink-paper\"] [data-slot=\"statusbar\"] {\n  color: var(--ui-text-secondary);\n}\n\n/* A status item's hover fill paints over the bar's inset top line. Repaint the\n   line on the item so the bar edge survives hover and open menus. */\nhtml[data-hermes-theme=\"ink-paper\"] [data-slot=\"statusbar\"]\n  [class*=\"hover:bg-(--chrome-action-hover)\"]:is(:hover, [data-state=\"open\"]) {\n  box-shadow: inset 0 1px 0 var(--hc-line);\n}\n\n/* Approval mode \"off\" ships a persistent full-height hover fill. Keep the\n   filled icon + label as the off signal, not a permanent chrome slab. */\nhtml[data-hermes-theme=\"ink-paper\"] [data-slot=\"statusbar\"]\n  [class~=\"bg-(--chrome-action-hover)\"]:not(:hover):not([data-state=\"open\"]) {\n  background-color: transparent;\n}\n\n/* Without a hue, the local-setup action needs the link underline. */\nhtml[data-hermes-theme=\"ink-paper\"] [data-slot=\"model-menu-local-setup\"] [class*=\"text-(--ui-accent)\"] {\n  text-decoration: underline;\n  text-decoration-thickness: 1px;\n  text-underline-offset: 2px;\n  text-decoration-color: color-mix(in srgb, currentColor 50%, transparent);\n}\n\nhtml[data-hermes-theme=\"ink-paper\"] [role=\"separator\"][data-sash-overlap=\"trailing\"] > span[class*=\"ui-stroke-secondary\"] {\n  opacity: 1 !important;\n}\n\n/* text-primary is a text role; the action fill uses --hc-primary. */\nhtml[data-hermes-theme=\"ink-paper\"] .text-primary {\n  color: var(--hc-primary-text);\n}\n\n/* Sidebar meta text sits on several active/hover bands whose exact\n   utility class varies (row-active, control-active, open). One step\n   more ink keeps every one of those combinations above 4.5:1. */\nhtml[data-hermes-theme=\"ink-paper\"] [data-slot=\"sidebar\"]\n  [class*=\"text-(--ui-text-tertiary)\"]:not(button):not([data-slot=\"button\"]) {\n  color: var(--ui-text-secondary);\n}\n\n/* Hover-revealed row actions are chrome, not resting content. A 20px kebab\n   should not inherit the full control-active fill or the text lift. */\nhtml[data-hermes-theme=\"ink-paper\"] :is([data-slot=\"sidebar\"], [data-panel-row])\n  [data-slot=\"button\"][data-variant=\"ghost\"]:not(:focus-visible):hover {\n  background-color: color-mix(in srgb, var(--hc-control-active) 45%, transparent);\n}\n\n/* ── L1: containers without a native border ─────────────────────── */\nhtml[data-hermes-theme=\"ink-paper\"] :is(\n  [data-slot=\"code-card\"],\n  [data-slot=\"aui_artifact-card\"],\n  [data-slot=\"aui_embed-card\"],\n  [data-slot=\"aui_listing-card\"],\n  [data-slot=\"connector-card\"],\n  [data-slot=\"clarify-inline\"],\n  [data-slot=\"tooltip-content\"]\n) {\n  box-shadow: inset 0 0 0 1px var(--hc-line);\n}\n\n/* The card stack already ships a real 1px border; only recolor it. */\nhtml[data-hermes-theme=\"ink-paper\"] [data-slot=\"card-stack-surface\"] {\n  border-color: var(--hc-line);\n  box-shadow: var(--hc-shadow);\n}\n\n/* Floating surfaces are solid ink-on-paper, not glass. */\nhtml[data-hermes-theme=\"ink-paper\"] :is(\n  [data-slot=\"dropdown-menu-content\"],\n  [data-slot=\"dropdown-menu-sub-content\"],\n  [data-slot=\"context-menu-content\"],\n  [data-slot=\"context-menu-sub-content\"],\n  [data-slot=\"select-content\"],\n  [data-slot=\"popover-content\"],\n  [data-slot=\"command\"],\n  [data-slot=\"dialog-content\"],\n  [data-slot=\"sheet-content\"]\n) {\n  background-color: var(--hc-surface-overlay);\n  border-color: var(--hc-line);\n  box-shadow: var(--hc-shadow);\n  backdrop-filter: none;\n  -webkit-backdrop-filter: none;\n}\n\nhtml[data-hermes-theme=\"ink-paper\"] [data-glass-raised]:not([data-page-surface] *) {\n  box-shadow: var(--hc-shadow);\n}\n\n/* ── L3: menu rows — neutral fill + 1px ink border ──────────────── */\n/* Menu hover is a neutral band with a border, not an accent wash.\n   Focus rings, links and text selection use ink; a hovered row never\n   recolors its children. Sub-triggers and custom row slots are included:\n   the model rows are SubTriggers and the local-setup row replaces\n   data-slot with model-menu-local-setup. */\nhtml[data-hermes-theme=\"ink-paper\"] :is(\n  [data-slot=\"dropdown-menu-item\"]:not([data-variant=\"destructive\"]):not([data-disabled=\"true\"]):not([data-disabled=\"\"]),\n  [data-slot=\"dropdown-menu-checkbox-item\"]:not([data-disabled=\"true\"]):not([data-disabled=\"\"]),\n  [data-slot=\"dropdown-menu-radio-item\"]:not([data-disabled=\"true\"]):not([data-disabled=\"\"]),\n  [data-slot=\"dropdown-menu-sub-trigger\"]:not([data-disabled=\"true\"]):not([data-disabled=\"\"]),\n  [data-slot=\"context-menu-item\"]:not([data-variant=\"destructive\"]):not([data-disabled=\"true\"]):not([data-disabled=\"\"]),\n  [data-slot=\"context-menu-checkbox-item\"]:not([data-disabled=\"true\"]):not([data-disabled=\"\"]),\n  [data-slot=\"context-menu-sub-trigger\"]:not([data-disabled=\"true\"]):not([data-disabled=\"\"]),\n  [data-slot=\"select-item\"]:not([data-disabled=\"true\"]):not([data-disabled=\"\"]),\n  [data-slot=\"command-item\"]:not([data-disabled=\"true\"]):not([data-disabled=\"\"]),\n  [data-slot=\"model-menu-local-setup\"]:not([data-variant=\"destructive\"]):not([data-disabled=\"true\"]):not([data-disabled=\"\"])\n):is(:hover, :focus, :focus-visible, [data-highlighted], [data-state=\"open\"], [data-kb-active], [data-selected=\"true\"], [aria-selected=\"true\"]) {\n  background-color: var(--hc-row-hover);\n  box-shadow: inset 0 0 0 1px var(--hc-menu-border);\n  color: var(--hc-fg);\n}\n\nhtml[data-hermes-theme=\"ink-paper\"] :is(\n  [data-slot=\"dropdown-menu-item\"][data-variant=\"destructive\"]:not([data-disabled=\"true\"]):not([data-disabled=\"\"]),\n  [data-slot=\"context-menu-item\"][data-variant=\"destructive\"]:not([data-disabled=\"true\"]):not([data-disabled=\"\"])\n):is(:hover, :focus, :focus-visible, [data-highlighted], [data-state=\"open\"], [data-kb-active], [data-selected=\"true\"], [aria-selected=\"true\"]) {\n  background-color: color-mix(in srgb, var(--hc-danger) 8%, var(--hc-surface-overlay));\n  box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--hc-danger-fg) 55%, transparent);\n  color: var(--hc-danger-fg);\n}\n\n/* Provider group headers force bg-transparent even on focus, which left\n   them with only a border while every other row got the neutral band.\n   The same band belongs here too. */\nhtml[data-hermes-theme=\"ink-paper\"] [data-slot=\"dropdown-menu-item\"][class*=\"!bg-transparent\"]:not([data-variant=\"destructive\"]):not([data-disabled=\"true\"]):not([data-disabled=\"\"]):is(:hover, :focus, :focus-visible, [data-highlighted], [data-kb-active]) {\n  box-shadow: inset 0 0 0 100vmax var(--hc-row-hover), inset 0 0 0 1px var(--hc-menu-border);\n}\n\n/* Active rows keep their own colors; lift only the meta tier so it\n   clears AA on the neutral band. Accent actions (\"设置\") stay accent. */\nhtml[data-hermes-theme=\"ink-paper\"] :is(\n  [data-slot=\"dropdown-menu-item\"]:not([data-disabled=\"true\"]):not([data-disabled=\"\"]),\n  [data-slot=\"dropdown-menu-checkbox-item\"]:not([data-disabled=\"true\"]):not([data-disabled=\"\"]),\n  [data-slot=\"dropdown-menu-radio-item\"]:not([data-disabled=\"true\"]):not([data-disabled=\"\"]),\n  [data-slot=\"dropdown-menu-sub-trigger\"]:not([data-disabled=\"true\"]):not([data-disabled=\"\"]),\n  [data-slot=\"context-menu-item\"]:not([data-disabled=\"true\"]):not([data-disabled=\"\"]),\n  [data-slot=\"context-menu-checkbox-item\"]:not([data-disabled=\"true\"]):not([data-disabled=\"\"]),\n  [data-slot=\"context-menu-sub-trigger\"]:not([data-disabled=\"true\"]):not([data-disabled=\"\"]),\n  [data-slot=\"select-item\"]:not([data-disabled=\"true\"]):not([data-disabled=\"\"]),\n  [data-slot=\"command-item\"]:not([data-disabled=\"true\"]):not([data-disabled=\"\"]),\n  [data-slot=\"model-menu-local-setup\"]:not([data-disabled=\"true\"]):not([data-disabled=\"\"])\n):is(:hover, :focus, :focus-visible, [data-highlighted], [data-state=\"open\"], [data-kb-active], [data-selected=\"true\"], [aria-selected=\"true\"])\n  :is([class*=\"text-(--ui-text-tertiary)\"], [class*=\"text-(--ui-text-quaternary)\"]) {\n  color: var(--ui-text-secondary);\n}\n\n/* Destructive rows keep their red semantics. */\nhtml[data-hermes-theme=\"ink-paper\"] :is(\n  [data-slot=\"dropdown-menu-item\"][data-variant=\"destructive\"]:not([data-disabled=\"true\"]):not([data-disabled=\"\"]),\n  [data-slot=\"context-menu-item\"][data-variant=\"destructive\"]:not([data-disabled=\"true\"]):not([data-disabled=\"\"])\n):is(:hover, :focus, :focus-visible, [data-highlighted], [data-kb-active])\n  :is(span, svg, button) {\n  color: var(--hc-danger-fg);\n}\n\nhtml[data-hermes-theme=\"ink-paper\"] :is(\n  [data-slot=\"dropdown-menu-item\"][data-variant=\"destructive\"],\n  [data-slot=\"context-menu-item\"][data-variant=\"destructive\"]\n):is(:hover, :focus, :focus-visible, [data-highlighted], [data-kb-active])\n  svg {\n  color: var(--hc-danger-fg) !important;\n}\n\n/* The full model picker repeats the same neutral row language. */\nhtml[data-hermes-theme=\"ink-paper\"] [data-slot=\"dialog-content\"]\n  :is(label, button)[class*=\"hover:bg-(--ui-control-active-background)\"]:is(:hover, :focus-visible, :focus-within) {\n  background-color: var(--hc-row-hover);\n  box-shadow: inset 0 0 0 1px var(--hc-menu-border);\n  color: var(--hc-fg);\n}\n\nhtml[data-hermes-theme=\"ink-paper\"] [data-slot=\"dialog-content\"]\n  :is(label, button)[class*=\"hover:bg-(--ui-control-active-background)\"]:is(:hover, :focus-visible, :focus-within)\n  :is([class*=\"text-(--ui-text-tertiary)\"], [class*=\"text-(--ui-text-quaternary)\"]) {\n  color: var(--ui-text-secondary);\n}\n\n/* ── L2: controls ───────────────────────────────────────────────── */\nhtml[data-hermes-theme=\"ink-paper\"] [data-slot=\"button\"][data-variant=\"secondary\"]:not(:focus-visible),\nhtml[data-hermes-theme=\"ink-paper\"] [data-slot=\"button\"][data-variant=\"chip\"]:not(:focus-visible) {\n  box-shadow: inset 0 0 0 1px var(--hc-line);\n}\n\nhtml[data-hermes-theme=\"ink-paper\"] [data-slot=\"button\"][data-variant=\"outline\"]:not(:focus-visible) {\n  box-shadow: inset 0 0 0 1px var(--hc-line);\n}\n\n/* A few outline buttons (language trigger) also carry a real border;\n   keep that one line instead of stacking an inset ring on top. */\nhtml[data-hermes-theme=\"ink-paper\"] [data-slot=\"button\"][data-variant=\"outline\"][class*=\"border-(--ui-stroke-tertiary)\"]:not(:focus-visible) {\n  box-shadow: none;\n  border-color: var(--hc-line);\n}\n\nhtml[data-hermes-theme=\"ink-paper\"] [data-slot=\"button\"][data-variant=\"default\"]:not(:focus-visible) {\n  box-shadow: inset 0 0 0 1px var(--hc-primary-border);\n}\n\nhtml[data-hermes-theme=\"ink-paper\"] [data-slot=\"button\"][data-variant=\"destructive\"]:not(:focus-visible) {\n  box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--hc-danger) 72%, #000);\n}\n\nhtml[data-hermes-theme=\"ink-paper\"] .desktop-input-chrome {\n  border-color: var(--hc-line);\n  background-color: var(--hc-card-surface);\n  box-shadow: none;\n}\n\nhtml[data-hermes-theme=\"ink-paper\"] .desktop-input-chrome:hover {\n  border-color: var(--hc-fg-muted);\n}\n\nhtml[data-hermes-theme=\"ink-paper\"] .desktop-input-chrome:focus,\nhtml[data-hermes-theme=\"ink-paper\"] .desktop-input-chrome:focus-within,\nhtml[data-hermes-theme=\"ink-paper\"] .desktop-input-chrome[data-state=\"open\"] {\n  border-color: var(--hc-accent);\n  box-shadow: 0 0 0 1px var(--hc-accent);\n}\n\nhtml[data-hermes-theme=\"ink-paper\"] .desktop-input-chrome[aria-invalid=\"true\"] {\n  border-color: var(--hc-danger-fg);\n  box-shadow: 0 0 0 1px var(--hc-danger-fg);\n}\n\nhtml[data-hermes-theme=\"ink-paper\"] [data-slot=\"switch\"]:not(:focus-visible) {\n  background-color: var(--hc-control);\n  border-color: var(--hc-line);\n  box-shadow: none;\n}\n\nhtml[data-hermes-theme=\"ink-paper\"] [data-slot=\"switch\"][data-state=\"checked\"]:not(:focus-visible) {\n  background-color: var(--hc-primary);\n  border-color: var(--hc-line);\n}\n\nhtml[data-hermes-theme=\"ink-paper\"] [data-slot=\"switch-thumb\"] {\n  background-color: var(--hc-switch-thumb);\n  box-shadow: inset 0 0 0 1px var(--hc-menu-border);\n}\n\nhtml[data-hermes-theme=\"ink-paper\"] [data-slot=\"switch\"][data-state=\"checked\"] [data-slot=\"switch-thumb\"] {\n  background-color: var(--hc-switch-thumb-checked);\n}\n\nhtml[data-hermes-theme=\"ink-paper\"] [data-slot=\"checkbox\"]:not(:focus-visible),\nhtml[data-hermes-theme=\"ink-paper\"] [data-slot=\"checkbox-mark\"] {\n  border-color: var(--hc-line);\n}\n\nhtml[data-hermes-theme=\"ink-paper\"] [data-slot=\"slider\"] {\n  background-color: var(--hc-control);\n  box-shadow: inset 0 0 0 1px var(--hc-line);\n}\n\n/* Portal mirrors: upstream portal rules go borderless/shadowless on these, keep Ink hairlines. */\n:root[data-shell=\"portal\"][data-custom-skin][data-hermes-theme=\"ink-paper\"] [data-slot=\"switch-thumb\"] {\n  box-shadow: inset 0 0 0 1px var(--hc-menu-border);\n}\n:root[data-shell=\"portal\"][data-custom-skin][data-hermes-theme=\"ink-paper\"] [data-slot=\"card-stack-surface\"] {\n  border-color: var(--hc-line);\n  box-shadow: var(--hc-shadow);\n}\n:root[data-shell=\"portal\"][data-custom-skin][data-hermes-theme=\"ink-paper\"] :is([data-slot=\"aui_artifact-card\"], [data-slot=\"clarify-inline\"]) {\n  box-shadow: inset 0 0 0 1px var(--hc-line);\n}\n\n/* Segmented controls: one box around the group, one around the chosen\n   segment — the tab/segmented shape rather than a bare fill. */\nhtml[data-hermes-theme=\"ink-paper\"] [class*=\"grid-flow-col\"][class*=\"bg-(--ui-bg-tertiary)\"] {\n  box-shadow: inset 0 0 0 1px var(--hc-menu-border);\n}\n\nhtml[data-hermes-theme=\"ink-paper\"] [class*=\"grid-flow-col\"][class*=\"bg-(--ui-bg-tertiary)\"]\n  button[aria-pressed=\"true\"]:not(:focus-visible) {\n  box-shadow: inset 0 0 0 1px var(--hc-line);\n}\n\n/* The search field inside a menu is a boxed control, not an underline. */\nhtml[data-hermes-theme=\"ink-paper\"] [data-slot=\"dropdown-menu-search\"] {\n  box-shadow: inset 0 0 0 1px var(--hc-menu-border);\n  background-color: var(--hc-surface-overlay);\n}\n\n/* Language / searchable-select popovers use CommandInput instead of\n   DropdownMenuSearch; give their search the same box. */\nhtml[data-hermes-theme=\"ink-paper\"] [data-slot=\"popover-content\"] [data-slot=\"command-input-wrapper\"] {\n  box-shadow: inset 0 0 0 1px var(--hc-menu-border);\n  background-color: var(--hc-surface-overlay);\n  border-bottom-color: transparent;\n}\n\n/* The kbd already carries a real border; an inset ring would double it. */\nhtml[data-hermes-theme=\"ink-paper\"] [data-slot=\"kbd\"] {\n  border-color: var(--hc-line);\n  box-shadow: none;\n}\n\n/* The card's own 1px border is the selection edge; drop the app's 2px ring\n   instead of stacking an inset ring on top of it. */\nhtml[data-hermes-theme=\"ink-paper\"] button[class~=\"ring-2\"][class*=\"border-primary\"] {\n  border-color: var(--hc-line);\n  background-color: var(--hc-row-hover);\n  box-shadow: none;\n}\n\nhtml[data-hermes-theme=\"ink-paper\"] button[class~=\"ring-2\"][class*=\"border-primary\"]:focus-visible {\n  outline: 2px solid var(--hc-accent);\n  outline-offset: 2px;\n}\n\nhtml[data-hermes-theme=\"ink-paper\"] button[class~=\"ring-2\"][class*=\"border-primary\"]\n  [class*=\"text-(--ui-text-tertiary)\"] {\n  color: var(--ui-text-secondary);\n}\n\n/* ── Composer ───────────────────────────────────────────────────── */\nhtml[data-hermes-theme=\"ink-paper\"] [data-slot=\"composer-root\"],\nhtml[data-hermes-theme=\"ink-paper\"] [data-slot=\"composer-surface\"] {\n  --composer-fill: var(--hc-card-surface);\n}\n\nhtml[data-hermes-theme=\"ink-paper\"] [data-slot=\"composer-surface\"] {\n  border-color: var(--hc-line);\n  background-color: var(--hc-card-surface);\n  box-shadow: none;\n}\n\nhtml[data-hermes-theme=\"ink-paper\"] :is(\n  [data-slot=\"composer-dock\"]:not([data-redesigned-composer]),\n  [data-slot=\"composer-status-stack\"],\n  [data-slot=\"composer-completion-drawer\"]\n) {\n  border-color: var(--hc-line);\n  background-color: var(--hc-card-surface);\n  backdrop-filter: none;\n  -webkit-backdrop-filter: none;\n}\n\n/* Portal redesigned composer dock is a transparent fade wrapper (stage.css),\n   not the card itself. Keep the wrapper transparent and paint its top fade\n   in Ink & Paper's exact stage surface so there is no hard gradient block. */\nhtml[data-hermes-theme=\"ink-paper\"][data-shell=\"portal\"] [data-slot=\"composer-dock\"][data-redesigned-composer]:not([data-popped-out]) {\n  background-color: transparent;\n}\n\nhtml[data-hermes-theme=\"ink-paper\"][data-shell=\"portal\"] :is([data-slot=\"composer-dock\"][data-redesigned-composer]:not([data-popped-out])::before, [data-slot=\"aui_sticky-prompt-edge\"]) {\n  background: var(--portal-surface-stage);\n  background-color: var(--portal-surface-stage);\n}\n\n:root[data-shell=\"portal\"][data-custom-skin][data-hermes-theme=\"ink-paper\"]:not(.dark) [data-redesigned-composer] [data-slot=\"composer-surface\"] {\n  box-shadow: 0 0 0 1px var(--portal-stroke-control), 0 1px 2px var(--portal-raw-shadow-4);\n}\n\nhtml[data-hermes-theme=\"ink-paper\"] [data-slot=\"composer-attachments\"] {\n  border-color: var(--hc-line);\n  background-color: var(--hc-card-surface);\n  backdrop-filter: none;\n  -webkit-backdrop-filter: none;\n}\n\n/* Sent slash-skill chips sit on the gray user bubble; invert them to a raised\n   paper tag with a hairline edge so the token survives without a hue. */\nhtml[data-hermes-theme=\"ink-paper\"] [data-slot=\"aui_slash-chip\"][data-ref=\"skill\"] {\n  background-color: var(--hc-chip-sent);\n  border-radius: 4px;\n  margin-inline: 0.25em;\n  padding: 0.08em 0.4em;\n  box-shadow: inset 0 0 0 1px var(--hc-chip-sent-line);\n  color: var(--hc-fg);\n}\n\n/* ── Chat surfaces ──────────────────────────────────────────────── */\nhtml[data-hermes-theme=\"ink-paper\"] [data-slot=\"code-card\"] {\n  background-color: var(--hc-surface-inset);\n  --expandable-fade-from: var(--hc-surface-inset);\n}\n\nhtml[data-hermes-theme=\"ink-paper\"] [data-slot=\"aui_user-message-root\"] .composer-human-message {\n  border-color: var(--hc-line);\n  background-color: var(--dt-user-bubble);\n}\n\n/* Translucent --dt-border utilities (border-border/40-70, divide-border/40) wash\n   the ink out; the theme language is solid lines. Upstream has no hover-only\n   variants of these, so blanket matches are safe. */\nhtml[data-hermes-theme=\"ink-paper\"]:not([data-shell=\"portal\"]) [class*=\"border-border/\"] {\n  border-color: var(--hc-line);\n}\n\nhtml[data-hermes-theme=\"ink-paper\"][data-shell=\"portal\"] [class*=\"border-border/\"] {\n  border-color: var(--portal-stroke-hairline);\n}\n\n\n/* The docked status/queue card (composerDockCard) is an mx-2-inset floating\n   hairline card; the blanket border-border/ rule paints it at full ink\n   strength, which reads harsh over the stage. Keep its edge at the theme's\n   hairline level and give it the opaque paper fill directly. */\nhtml[data-hermes-theme=\"ink-paper\"] [data-slot=\"composer-status-stack\"] > div[class*=\"border-b-transparent\"] {\n  border-color: color-mix(in srgb, var(--hc-line) 18%, transparent);\n  background-color: color-mix(in srgb, var(--hc-card-surface) 90%, var(--hc-surface));\n  backdrop-filter: none;\n  -webkit-backdrop-filter: none;\n}\n\n/* The status-stack slot is an invisible flex wrapper in the current DOM; the\n   composer rule above paints it opaque, which peeks out around the inset card.\n   Keep the wrapper bare in the portal shell. */\nhtml[data-hermes-theme=\"ink-paper\"][data-shell=\"portal\"] [data-slot=\"composer-status-stack\"] {\n  background-color: transparent;\n  border-color: transparent;\n}\n\nhtml[data-hermes-theme=\"ink-paper\"]:not([data-shell=\"portal\"]) [class*=\"divide-border/\"] > * + * {\n  border-color: var(--hc-line);\n}\n\nhtml[data-hermes-theme=\"ink-paper\"][data-shell=\"portal\"] [class*=\"divide-border/\"] > * + * {\n  border-color: var(--portal-stroke-divider);\n}\n\n/* ── Tooltip ────────────────────────────────────────────────────── */\nhtml[data-hermes-theme=\"ink-paper\"] [data-slot=\"tooltip-content\"] {\n  box-shadow: inset 0 0 0 1px var(--hc-tooltip-line);\n}\n\n/* ── Modal scrim: dim, never blur ───────────────────────────────── */\nhtml[data-hermes-theme=\"ink-paper\"] [data-slot=\"dialog-overlay\"] {\n  background-color: #393f4666;\n  backdrop-filter: none;\n  -webkit-backdrop-filter: none;\n}\n\nhtml.dark[data-hermes-theme=\"ink-paper\"] [data-slot=\"dialog-overlay\"] {\n  background-color: rgb(0 0 0 / 0.56);\n}\n\nhtml[data-hermes-theme=\"ink-paper\"] [data-overlay-surface]:not([data-page-surface]) {\n  background-color: #393f4666;\n  backdrop-filter: none;\n  -webkit-backdrop-filter: none;\n}\n\nhtml.dark[data-hermes-theme=\"ink-paper\"] [data-overlay-surface]:not([data-page-surface]) {\n  background-color: rgb(0 0 0 / 0.56);\n}\n\n/* ── Portal redesigned shell alignment (light + dark) ───────────── */\n:root[data-shell=\"portal\"][data-custom-skin][data-hermes-theme=\"ink-paper\"] {\n  --portal-skin-window: #d8dde3;\n  --portal-sidebar-background: var(--hc-surface-muted);\n  --portal-page-sidebar-background: var(--hc-surface-muted);\n  --portal-sidebar-panel-background: var(--hc-surface-muted);\n  --portal-surface-stage: var(--hc-surface);\n  --portal-page-background: var(--hc-surface);\n  --portal-surface-stage-veil: var(--hc-surface);\n  --portal-surface-stage-veil-conversation: var(--hc-surface);\n  --portal-composer-fill: var(--hc-card-surface);\n  --portal-composer-cta-fill: var(--hc-primary);\n  --portal-composer-cta-ink: var(--hc-primary-foreground);\n  --portal-surface-elevated: var(--hc-surface-overlay);\n  --portal-surface-card: #eceff3;\n  --portal-surface-alert: var(--portal-surface-card);\n  --portal-stroke-alert: var(--portal-stroke-edge);\n  --portal-surface-keycap: var(--portal-surface-control);\n  --portal-stroke-keycap: var(--hc-line);\n  --portal-stroke-floating-menu: var(--portal-stroke-edge);\n  --portal-surface-canvas: var(--portal-surface-stage);\n  --portal-surface-floating: var(--portal-surface-elevated);\n  --portal-pr-open-ink: var(--portal-status-online);\n  --portal-pr-merged-ink: var(--portal-status-pending);\n  --portal-pr-closed-ink: var(--portal-text-danger);\n  --portal-settings-card: #eceff3;\n  --portal-surface-collection: #eceff3;\n  --portal-welcome-card: var(--hc-card-surface);\n  --portal-surface-card-inline: #eceff3;\n  /* Off-white (#f0f2f5) instead of pure #ffffff so portal-sidebar.css CRT color-dodge texture stays visible */\n  --portal-sidebar-agent-fill: linear-gradient(#f0f2f5, #f0f2f5);\n  --portal-sidebar-agent-fill-open: linear-gradient(#cfd5dc, #cfd5dc);\n  --portal-sidebar-agent-rule: var(--hc-menu-border);\n  --portal-sidebar-agent-rule-open: var(--hc-line);\n  --portal-sidebar-hover: #cdd4dc;\n  --portal-sidebar-row-selected: #bfc7d1;\n  --portal-sidebar-action: var(--hc-control);\n  --portal-sidebar-action-key: var(--hc-control-hover);\n  --portal-sidebar-action-rim: var(--hc-menu-border);\n  --portal-sidebar-machine-fill: #dce1e7;\n  --portal-sidebar-card: #eceff3;\n  --portal-panel-action: var(--hc-control);\n  --portal-panel-action-hover: var(--hc-control-hover);\n  --portal-settings-link: var(--hc-control);\n  --portal-settings-divider: var(--portal-stroke-divider);\n  --portal-settings-section-ink: var(--hc-fg);\n  --portal-surface-control: var(--hc-control);\n  --portal-surface-control-hover: var(--hc-control-hover);\n  --portal-surface-control-pressed: var(--hc-control-active);\n  --portal-surface-field: var(--hc-card-surface);\n  --portal-surface-select: var(--hc-control);\n  --portal-surface-row-hover: var(--hc-row-hover);\n  --portal-surface-selected: var(--hc-row-active);\n  --portal-surface-floating-hover: var(--hc-row-hover);\n  --portal-surface-chrome: #f7f8fa;\n  --portal-surface-chrome-hover: #ffffff;\n  --portal-surface-chrome-pressed: #e2e6ea;\n  --portal-text-chrome: var(--hc-fg-muted);\n  --portal-status-chip-fill: #f7f8fa;\n  --portal-rail-fill-hover: var(--hc-row-hover);\n  --portal-rail-fill-selected: var(--hc-row-active);\n  --portal-rail-ink: var(--hc-fg-muted);\n  --portal-rail-ink-selected: var(--hc-fg);\n  --portal-nav-ink: var(--hc-fg-muted);\n  --portal-nav-ink-active: var(--hc-fg);\n  --portal-nav-count-ink: var(--hc-fg-subtle);\n  --portal-nav-fill-hover: var(--hc-row-hover);\n  --portal-nav-fill-selected: var(--hc-row-active);\n  --portal-text-primary: var(--hc-fg);\n  --portal-text-secondary: var(--hc-fg-muted);\n  --portal-text-tertiary: var(--hc-fg-subtle);\n  --portal-text-quaternary: var(--hc-fg-quaternary);\n  --portal-breadcrumb-ink: var(--hc-fg-subtle);\n  --portal-breadcrumb-link-ink: var(--hc-fg);\n  --portal-page-description-ink: var(--hc-fg-muted);\n  --portal-composer-prompt-ink: var(--hc-fg-subtle);\n  --portal-stroke-strong: var(--hc-line);\n  --portal-stroke-field: var(--hc-line);\n  --portal-stroke-control: var(--hc-menu-border);\n  --portal-stroke-floating: var(--hc-line);\n  --portal-stroke-edge: var(--hc-menu-border);\n  --portal-stroke-hairline: color-mix(in srgb, var(--hc-line) 35%, transparent);\n  --portal-stroke-divider: color-mix(in srgb, var(--hc-line) 35%, transparent);\n  --portal-stroke-selected: var(--hc-menu-border);\n  /* Pure monochrome grayscale brand, focus, tabs, badges & status in Portal */\n  --portal-surface-brand: var(--hc-primary);\n  --portal-surface-brand-hover: var(--hc-accent-strong);\n  --portal-surface-brand-pressed: var(--hc-accent-strong);\n  --portal-surface-brand-tile-hover: var(--hc-accent-strong);\n  --portal-surface-brand-tile-pressed: var(--hc-accent-strong);\n  --portal-surface-brand-chip-hover: var(--hc-accent-strong);\n  --portal-text-on-brand: var(--hc-primary-foreground);\n  --portal-text-brand: var(--hc-fg);\n  --portal-surface-brand-selected: var(--hc-row-active);\n  --portal-raw-brand-60: color-mix(in srgb, var(--hc-accent) 60%, transparent);\n  --portal-surface-brand-card: var(--hc-surface-inset);\n  --portal-surface-control-toggled: var(--hc-row-active);\n  --portal-focus-ring-color: var(--hc-accent);\n  --portal-sidebar-count-fill: var(--hc-control);\n  --portal-nav-brand-ink: var(--hc-fg);\n  --portal-nav-handle-hover: var(--hc-line);\n  --portal-nav-collapse-outline: var(--hc-menu-border);\n  --portal-nav-collapse-tint: var(--hc-row-hover);\n  --portal-tab-ink: var(--hc-fg-muted);\n  --portal-tab-ink-active: var(--hc-fg);\n  --portal-tab-count-ink: var(--hc-fg-subtle);\n  --portal-tab-underline-hover: var(--hc-menu-border);\n  --portal-tab-underline-active: var(--hc-fg);\n  --portal-text-quiet-opacity: 0.72;\n  --portal-badge-ok-fill: var(--hc-control);\n  --portal-badge-ok-ink: var(--hc-fg);\n  --portal-badge-warn-fill: var(--hc-control);\n  --portal-badge-warn-ink: var(--hc-fg);\n  --portal-badge-error-fill: var(--hc-primary);\n  --portal-badge-error-ink: var(--hc-primary-foreground);\n  --portal-badge-neutral-fill: var(--hc-control);\n  --portal-badge-neutral-ink: var(--hc-fg);\n  --msg-chip-good-fill: var(--hc-control);\n  --msg-chip-good-ink: var(--hc-fg);\n  --msg-chip-warn-fill: var(--hc-control);\n  --msg-chip-warn-ink: var(--hc-fg);\n  --msg-chip-attention-fill: var(--hc-control);\n  --msg-chip-attention-ink: var(--hc-fg);\n  --msg-chip-danger-fill: var(--hc-primary);\n  --msg-chip-danger-ink: var(--hc-primary-foreground);\n  --msg-chip-neutral-fill: var(--hc-control);\n  --msg-chip-neutral-ink: var(--hc-fg);\n  --msg-chip-brand-fill: var(--hc-primary);\n  --msg-chip-brand-ink: var(--hc-primary-foreground);\n  --portal-spectrum-red: var(--hc-fg-muted);\n  --portal-spectrum-yellow: var(--hc-line);\n  --portal-surface-danger-solid: var(--hc-danger);\n  --portal-text-on-danger: #ffffff;\n  --portal-text-danger: var(--hc-danger-fg);\n  --portal-surface-danger: var(--hc-danger-soft);\n  --portal-surface-danger-hover: color-mix(in srgb, var(--hc-danger) 14%, var(--hc-surface));\n  --portal-surface-danger-pressed: color-mix(in srgb, var(--hc-danger) 22%, var(--hc-surface));\n  --portal-stroke-danger: color-mix(in srgb, var(--hc-danger-fg) 55%, transparent);\n  --portal-status-online: var(--hc-fg);\n  --portal-status-pending: var(--hc-fg-muted);\n  --portal-status-attention: var(--hc-fg-muted);\n  --portal-status-error-ink: var(--hc-fg);\n  --portal-surface-scrim: #393f4666;\n  /* Re-assert Ink & Paper's UI bridge tokens above bridge.css (:root[data-shell='portal']). */\n  --ui-text-primary: var(--hc-fg);\n  --ui-text-secondary: var(--hc-fg-muted);\n  --ui-text-tertiary: var(--hc-fg-subtle);\n  --ui-text-quaternary: var(--hc-fg-quaternary);\n  --ui-bg-card: var(--portal-surface-card);\n  --ui-stroke-primary: var(--hc-line);\n  --ui-stroke-secondary: var(--hc-line);\n  --ui-stroke-tertiary: color-mix(in srgb, var(--hc-line) 65%, transparent);\n  --ui-stroke-quaternary: color-mix(in srgb, var(--hc-line) 40%, transparent);\n  --sidebar-edge-border: var(--hc-menu-border);\n  --ui-sidebar-surface-background: var(--hc-surface-muted);\n  --ui-chat-surface-background: var(--hc-surface);\n  --ui-editor-surface-background: var(--hc-surface);\n  --ui-green: var(--hc-success-fg);\n}\n\n:root.dark[data-shell=\"portal\"][data-custom-skin][data-hermes-theme=\"ink-paper\"] {\n  --portal-skin-window: #101215;\n  --portal-sidebar-background: #181b1f;\n  --portal-page-sidebar-background: #181b1f;\n  --portal-sidebar-panel-background: #181b1f;\n  --portal-surface-stage: #202328;\n  --portal-page-background: #202328;\n  --portal-surface-stage-veil: #202328;\n  --portal-surface-stage-veil-conversation: #202328;\n  --portal-composer-fill: #2e333b;\n  --portal-surface-elevated: #2e333b;\n  --portal-welcome-card: #2c3139;\n  --portal-surface-card: #2a2e35;\n  --portal-surface-alert: var(--portal-surface-card);\n  --portal-stroke-alert: var(--portal-stroke-edge);\n  --portal-surface-keycap: var(--portal-surface-control);\n  --portal-stroke-keycap: var(--hc-line);\n  --portal-stroke-floating-menu: var(--portal-stroke-edge);\n  --portal-surface-canvas: var(--portal-surface-stage);\n  --portal-surface-floating: var(--portal-surface-elevated);\n  --portal-pr-open-ink: var(--portal-status-online);\n  --portal-pr-merged-ink: var(--portal-status-pending);\n  --portal-pr-closed-ink: var(--portal-text-danger);\n  --portal-settings-card: #2a2e35;\n  --portal-surface-collection: #282c33;\n  --portal-surface-card-inline: #2a2e35;\n  --portal-surface-chrome: #282c33;\n  --portal-surface-chrome-hover: #323740;\n  --portal-surface-chrome-pressed: #3b414c;\n  --portal-status-chip-fill: #282c33;\n  --portal-sidebar-machine-fill: #1f2329;\n  --portal-sidebar-card: #24282f;\n  --portal-sidebar-agent-fill: linear-gradient(#24282f, #24282f);\n  --portal-sidebar-agent-fill-open: linear-gradient(#363c46, #363c46);\n  --portal-sidebar-hover: var(--hc-row-hover);\n  --portal-sidebar-row-selected: var(--hc-row-active);\n  --portal-sidebar-agent-texture-opacity: 0.08;\n  --ui-sidebar-surface-background: #181b1f;\n  --ui-chat-surface-background: #202328;\n  --ui-editor-surface-background: #202328;\n  --portal-surface-scrim: rgb(0 0 0 / 0.56);\n}\n\n/* Status-bar chips & toggle wear a crisp hairline edge so they pop cleanly off the window frame. */\n:root[data-shell=\"portal\"][data-custom-skin][data-hermes-theme=\"ink-paper\"]\n  :is([data-slot=\"portal-status-bar-chip\"] > *, [data-slot=\"portal-status-bar-toggle\"]) {\n  box-shadow: inset 0 0 0 1px var(--portal-stroke-edge);\n}\n\n:root[data-shell=\"portal\"][data-custom-skin][data-hermes-theme=\"ink-paper\"] :is([data-slot=\"aui_thread-content\"], [data-room-transcript]) {\n  --portal-conversation-fill: #e4e8ee;\n  --portal-conversation-done: var(--hc-fg-muted);\n}\n\n:root.dark[data-shell=\"portal\"][data-custom-skin][data-hermes-theme=\"ink-paper\"] :is([data-slot=\"aui_thread-content\"], [data-room-transcript]) {\n  --portal-conversation-fill: #353b44;\n  --portal-conversation-done: var(--hc-fg-muted);\n}\n\n\n/* Right-sidebar toggles + composer scrollbar: pin to Ink & Paper (no portal accent). The host toggle ring reads --portal-raw-brand-60, taken over in the portal root block above. */\n:root[data-shell=\"portal\"][data-custom-skin][data-hermes-theme=\"ink-paper\"] [data-slot=\"portal-side-panel-toggle\"]:is([aria-pressed=\"true\"]) {\n  background-color: var(--portal-surface-brand-selected);\n  box-shadow: inset 0 0 0 1px var(--portal-raw-brand-60);\n  color: var(--ui-text-primary);\n}\n:root[data-shell=\"portal\"][data-custom-skin][data-hermes-theme=\"ink-paper\"] .portal-simple-panel-toggle[data-active=\"true\"] {\n  border-color: var(--portal-focus-ring-color);\n  background-color: var(--portal-surface-brand-selected);\n  color: var(--portal-text-brand);\n}\n:root[data-shell=\"portal\"][data-custom-skin][data-hermes-theme=\"ink-paper\"] [data-slot=\"composer-rich-input\"] {\n  scrollbar-color: color-mix(in srgb, var(--hc-line) 45%, transparent) transparent;\n}\n:root[data-shell=\"portal\"][data-custom-skin][data-hermes-theme=\"ink-paper\"] [data-slot=\"composer-rich-input\"]::-webkit-scrollbar-thumb {\n  background: color-mix(in srgb, var(--hc-line) 45%, transparent);\n  background-clip: padding-box;\n  border-radius: 9999rem;\n}\n"
}

// 皮肤清单/读写全部交给官方 ThemeProvider（useTheme 的 availableThemes /
// themeName / setTheme）：清单 = 官方内置 + 用户安装 + THEMES_AREA 贡献，
// 官方的 classic 等主题自动在列，Binshao（下方注入的 user theme）同样在列。
// 官方 availableThemes 的内置序与 hub 旧网格序不同（nous-alt 位置、slate/
// cyberpunk 互换），这里保序：官方内置 11 项按老网格序排前，其余（官方后加的内置项、
// 用户安装、其他贡献）按官方序缀后。**Binshao 是本插件自带主题，恒排最后**——用户
// 拍板，不让它们跟着官方清单顺序漂到中间；Ink & Paper 固定在 Binshao 前。
const THEME_ORDER = ['portal', 'nous', 'nous-alt', 'github', 'catppuccin', 'everforest',
  'solarized', 'classic', 'midnight', 'ember', 'mono', 'noir', 'cyberpunk', 'slate']
const themeRank = (n) => { const i = THEME_ORDER.indexOf(n); return i < 0 ? Infinity : i }
const PINNED_THEMES = [INK_PAPER_THEME.name, 'binshao']
const sortedThemes = (list) => {
  const arr = [...(list || [])]
  const tail = PINNED_THEMES.map((name) => arr.find((t) => t.name === name)).filter(Boolean)
  const rest = arr.filter((t) => !PINNED_THEMES.includes(t.name)).sort((a, b) => themeRank(a.name) - themeRank(b.name))
  return [...rest, ...tail]
}

// Contributed themes are dropped when their name matches a built-in. The theme
// used to be called github-contrast; rewrite stored choices so an existing
// activation survives the rename to ink-paper.
const RETIRED_THEME_IDS = { 'github-contrast': INK_PAPER_THEME.name }
const THEME_STORE_KEY = 'hermes-desktop-theme-v2'
const PROFILE_THEMES_KEY = 'hermes-desktop-profile-themes-v1'
function migrateRetiredThemeChoice() {
  let activeWasRetired = false
  try {
    const active = localStorage.getItem(THEME_STORE_KEY)
    if (active && RETIRED_THEME_IDS[active]) {
      localStorage.setItem(THEME_STORE_KEY, RETIRED_THEME_IDS[active])
      activeWasRetired = true
    }
    const raw = localStorage.getItem(PROFILE_THEMES_KEY)
    if (raw) {
      const record = JSON.parse(raw)
      if (record && typeof record === 'object' && !Array.isArray(record)) {
        let changed = false
        for (const [profile, name] of Object.entries(record)) {
          if (typeof name === 'string' && RETIRED_THEME_IDS[name]) {
            record[profile] = RETIRED_THEME_IDS[name]
            changed = true
          }
        }
        if (changed) localStorage.setItem(PROFILE_THEMES_KEY, JSON.stringify(record))
      }
    }
  } catch {}
  if (!activeWasRetired) return
  let attempts = 0
  const apply = () => {
    if (requestTheme(INK_PAPER_THEME.name)) return
    if (attempts++ < 20) setTimeout(apply, 100)
    else window.dispatchEvent(new StorageEvent('storage', { key: PROFILE_THEMES_KEY }))
  }
  apply()
}

// ── 面板 ──────────────────────────────────────────────────────────
// 底部说明带独立组件：悬停各行只重绘这 1 行文字，避免整张面板 1400 行全量重渲染
function FooterBar({ bus, t }) {
  const [hovered, setHovered] = useState(null)
  useEffect(() => {
    bus.current.sub = setHovered
    return () => { bus.current.sub = null }
  }, [bus])
  const text = hovered && typeof hovered === 'object' ? hovered.raw : t(hovered || 'footer.tip')
  return jsx('div', {
    className: 'mt-1 flex items-center gap-2 border-t border-(--ui-stroke-secondary) px-2 pt-2',
    children: jsx('div', {
      style: { minHeight: '2rem', lineHeight: 1.25, display: 'flex', alignItems: 'center' },
      className: 'min-w-0 flex-1 text-[0.625rem] leading-tight text-(--ui-text-quaternary)',
      children: text
    })
  })
}

function SliderControl({ value, onChange, disabled, peekProps, ariaLabel }) {
  return jsxs('div', {
    className: 'flex min-w-0 items-center gap-2',
    children: [
      jsx('input', {
        type: 'range',
        min: 0,
        max: 100,
        step: 1,
        value,
        disabled,
        onChange: (e) => onChange(Number(e.target.value)),
        ...peekProps,
        style: SLIDER_STYLE,
        className: 'min-w-0 flex-1 cursor-pointer',
        'aria-label': ariaLabel
      }),
      jsx('span', {
        style: { width: '32px', flexShrink: 0 },
        className: 'text-right text-[0.625rem] tabular-nums text-(--ui-text-tertiary)',
        children: value + '%'
      })
    ]
  })
}

function AppearancePanel() {
  // 响应式翻译器：locale 切换即重渲染（模块级 OPTIONS 的 labelKey 也在此统一取词）
  const t = usePluginI18n(ID)
  const label = (o) => (o.labelKey ? t(o.labelKey) : o.label)
  // setLocale/isSavingLocale 来自官方 I18nProvider（useI18n 即官方 context），语言三键走同一官方通道
  const { locale, setLocale: setNativeLocale, isSavingLocale } = useI18n()
  // 全线统一「左标题右控件」横排
  const stackedLayout = false
  const [paper, setPaper] = useState(() => ctxRef.storage.get(PAPER_KEY, true))
  const [darkRecipe, setDarkRecipeState] = useState(() =>
    normalizePaperRecipe(ctxRef.storage.get(DARK_RECIPE_KEY, 'faint'), DARK_RECIPES))
  const [lightRecipe, setLightRecipeState] = useState(() =>
    normalizePaperRecipe(ctxRef.storage.get(LIGHT_RECIPE_KEY, 'faint'), LIGHT_RECIPES))
  // 主题模式/皮肤直读官方 ThemeProvider（useTheme 即官方 context）：清单 =
  // 官方内置 + 用户安装 + THEMES_AREA 贡献（含 Ink & Paper / Binshao）自动在列；
  // resolvedMode 供明暗切换时刷新窗口透明滑杆与纸纹高亮行；defaultThemeName 判 Portal 背景画归属。
  const { mode: themeMode, resolvedMode, defaultThemeName, setMode: setNativeMode, themeName: theme, setTheme: setNativeTheme, availableThemes } = useTheme()
  const isDarkNow = resolvedMode ? resolvedMode === 'dark' : resolvedDark()
  const [density, setDensityState] = useState(() =>
    readSimpleKey(DENSITY_KEY, 'compact', ['compact', 'comfortable', 'detailed']))
  const [bubble, setBubbleState] = useState(() =>
    clampBubble(readOfficial(USER_BUBBLE_KEY, (() => { try { return localStorage.getItem(USER_BUBBLE_KEY) || 0 } catch { return 0 } })())))
  const changeBubble = (v) => {
    setBubbleState(v)
    applyUserBubble(v)
  }
  const [tabStrip, setTabStripState] = useState(() =>
    readSimpleKey(TABSTRIP_KEY, 'auto', ['auto', 'always', 'never']))
  const [backdrop, setBackdropState] = useState(() => readBackdrop())
  // 全新界面与 Portal 专属外观项（共享偏好桥驱动，实时+跨窗口）
  const [shellPortal, setShellPortalState] = useState(() => readShellPortal())
  // 壳感知取词：官方在经典界面与全新界面用的是两套中文名（经典走 i18n/zh.ts，
  // 全新界面走 appearance-advanced-copy.ts / appearance-overview-copy.ts）。
  // key 传「经典侧」的别名键，当前是全新界面就用默认键，经典界面才用别名。
  const tShell = (key, classicKey) => {
    if (shellPortal) return t(key)
    const v = t(classicKey)
    return v === classicKey ? t(key) : v
  }
  const [portalAccent, setPortalAccentState] = useState(() => readPortalAccent())
  const [portalDensity, setPortalDensityState] = useState(() => readPortalDensity())
  const [portalSidebarStyle, setPortalSidebarStyleState] = useState(() => readPortalSidebarStyle())
  const [portalWidth, setPortalWidthState] = useState(() => readPortalWidth())
  const [portalArtworkChoice, setPortalArtworkChoiceState] = useState(() => readPortalArtworkChoice())
  const portalArtworkOn = portalArtworkChoice !== 'none'
  const [interfaceMode, setInterfaceModeState] = useState(() => readInterfaceMode())
  const [textDirection, setTextDirectionState] = useState(() => readTextDirection())
  // ── 对话显示与桌面体验 ──────────────────────────────────────────
  const [toolViewMode, setToolViewModeState] = useState(() => readToolViewMode())
  const [hideDiffs, setHideDiffsState] = useState(() => readBoolKey(HIDE_DIFFS_KEY, false))
  const [reasoningCollapsed, setReasoningState] = useState(() => readBoolKey(REASONING_KEY, false))
  const [hideTimeline, setHideTimelineState] = useState(() => readBoolKey(HIDE_TIMELINE_KEY, false))
  const [embedMode, setEmbedModeState] = useState(() =>
    readSimpleKey(EMBED_MODE_KEY, 'ask', ['ask', 'always', 'off']))
  const [reactionsEnabled, setReactionsState] = useState(() => readOnOffKey(REACTIONS_KEY, false))
  const [vibeHeartsEnabled, setVibeHeartsState] = useState(() => readOnOffKey(VIBE_HEARTS_KEY, true))
  const [modelPricing, setModelPricingState] = useState(() => readBoolKey(MODEL_PRICING_KEY, false))
  // 提示与导览是两个独立官方键（hermes.desktop.tips.v1 / tours.v1），必须分开读写；
  // 全新界面那一行把两个都写（照抄官方 overview），经典界面各占一行。
  const [tipsEnabled, setTipsEnabledState] = useState(() => readBoolShared(TIPS_KEY, true))
  const [toursEnabled, setToursEnabledState] = useState(() => readBoolShared(TOURS_KEY, true))
  const [keepAwakeMode, setKeepAwakeModeState] = useState(() => readKeepAwakeMode())
  const [popoutEnabled, setPopoutState] = useState(() => readBoolKey(POPOUT_KEY, true))
  const [composerAutopredict, setComposerAutopredictState] = useState(() => readBoolShared(COMPOSER_AUTOPREDICT_KEY, true))
  const [edgeHoverReveal, setEdgeHoverRevealState] = useState(() => readBoolShared(EDGE_HOVER_REVEAL_KEY, true))
  const [appActionsSide, setAppActionsState] = useState(() =>
    readSimpleKey(APP_ACTIONS_KEY, 'right', ['left', 'right']))
  // 桌面宠物（走 host.request 网关 RPC）
  const [petState, setPetState] = useState({ available: false, enabled: false, slug: '', busy: false })
  // 最小化到托盘（走官方原生 IPC window.hermesDesktop.minimizeToTray）
  const trayBridge = typeof window !== 'undefined' && window.hermesDesktop && window.hermesDesktop.minimizeToTray
  const [trayState, setTrayState] = useState({ available: false, enabled: false, busy: false })
  // 滑杆拖动实时透视（对齐官方 translucency-peek：拖气泡/透明滑杆时浮窗淡成 0.25，松手复原）
  const [peeking, setPeeking] = useState(false)
  useEffect(() => {
    if (!peeking) return
    const end = () => setPeeking(false)
    window.addEventListener('pointerup', end, true)
    window.addEventListener('pointercancel', end, true)
    window.addEventListener('blur', end)
    return () => {
      window.removeEventListener('pointerup', end, true)
      window.removeEventListener('pointercancel', end, true)
      window.removeEventListener('blur', end)
    }
  }, [peeking])
  const peekProps = {
    onPointerDown: () => setPeeking(true),
    onPointerUp: () => setPeeking(false),
    onPointerCancel: () => setPeeking(false),
    onLostPointerCapture: () => setPeeking(false),
    onBlur: () => setPeeking(false)
  }

  const tap = (setter, writer) => (v) => { setter(v); writer(v); haptic('tap') }
  const changeToolViewMode = tap(setToolViewModeState, writeToolViewMode)
  const changeHideDiffs = tap(setHideDiffsState, (on) => writeBoolKey(HIDE_DIFFS_KEY, on))
  const changeReasoning = tap(setReasoningState, (on) => writeBoolKey(REASONING_KEY, on))
  const changeTimelineVisible = (visible) => {
    setHideTimelineState(!visible)
    writeBoolKey(HIDE_TIMELINE_KEY, !visible)
    haptic('tap')
  }
  const changeEmbedMode = tap(setEmbedModeState, (id) => writeSimpleKey(EMBED_MODE_KEY, id))
  const changeReactions = tap(setReactionsState, (on) => writeOnOffKey(REACTIONS_KEY, on))
  const changeVibeHearts = tap(setVibeHeartsState, (on) => writeOnOffKey(VIBE_HEARTS_KEY, on))
  const changeModelPricing = tap(setModelPricingState, (on) => writeBoolKey(MODEL_PRICING_KEY, on))
  const changeTipsEnabled = tap(setTipsEnabledState, (on) => { void writeBoolShared(TIPS_KEY, on) })
  const changeToursEnabled = tap(setToursEnabledState, (on) => { void writeBoolShared(TOURS_KEY, on) })
  const changeKeepAwake = tap(setKeepAwakeModeState, writeKeepAwakeMode)
  const changeTextDirection = tap(setTextDirectionState, (dir) => { void writeTextDirection(dir) })
  const changePopout = tap(setPopoutState, (on) => writeBoolKey(POPOUT_KEY, on))
  const changeComposerAutopredict = tap(setComposerAutopredictState, (on) => { void writeBoolShared(COMPOSER_AUTOPREDICT_KEY, on) })
  const changeEdgeHoverReveal = tap(setEdgeHoverRevealState, (on) => { void writeBoolShared(EDGE_HOVER_REVEAL_KEY, on) })
  const changeAppActions = tap(setAppActionsState, (id) => writeSimpleKey(APP_ACTIONS_KEY, id))
  const changePortalAccent = tap(setPortalAccentState, (a) => { void writePortalAccent(a) })
  const changePortalDensity = tap(setPortalDensityState, (id) => { void writePortalDensity(id) })
  const changePortalSidebarStyle = tap(setPortalSidebarStyleState, (id) => { void writePortalSidebarStyle(id) })
  const changePortalWidth = tap(setPortalWidthState, (id) => { void writePortalWidth(id) })
  const togglePortalArtwork = (on) => {
    const saved = ctxRef ? ctxRef.storage.get(PORTAL_ARTWORK_LAST_KEY, '') : ''
    const next = on ? (saved && saved !== 'none' ? saved : 'rotate') : 'none'
    setPortalArtworkChoiceState(next)
    void writePortalArtworkOn(on)
    haptic('tap')
  }
  const pickPortalArtwork = tap(setPortalArtworkChoiceState, (c) => { void writePortalArtworkChoice(c) })
  const changeInterfaceMode = tap(setInterfaceModeState, (id) => { void writeInterfaceMode(id) })
  const togglePet = (on) => {
    if (!petState.available || petState.busy) return
    const prev = petState
    setPetState((s) => ({ ...s, enabled: on, busy: true }))
    haptic('tap')
    togglePetViaGateway(on, petState.slug).then((res) => {
      if (res.ok) {
        setPetState((s) => ({ ...s, enabled: res.enabled, slug: res.slug || s.slug, busy: false }))
      } else {
        setPetState({ ...prev, busy: false })
        if (res.reason === 'none') {
          host.notify({ kind: 'info', message: t('desktop.petNone') })
        }
      }
    }).catch(() => setPetState({ ...prev, busy: false }))
  }
  const toggleTray = (on) => {
    if (!trayBridge || trayState.busy) return
    const prev = trayState
    setTrayState((s) => ({ ...s, enabled: on, busy: true }))
    haptic('tap')
    Promise.resolve(trayBridge.set(on)).then((next) => {
      setTrayState({
        available: Boolean(next && next.available !== false),
        enabled: Boolean(next ? next.enabled : on),
        busy: false
      })
    }).catch(() => setTrayState({ ...prev, busy: false }))
  }

  const readTranslucencyState = (dark) => {
    const book = readTranslucencyBook()
    return {
      mode: book.mode === 'glass' ? 'glass' : 'clear',
      intensity: resolveBookField(book, 'intensity', dark),
      fade: resolveBookField(book, 'fade', dark),
      material: resolveBookField(book, 'material', dark),
      scope: resolveBookField(book, 'scope', dark)
    }
  }
  const initTrans = useRef(null)
  if (!initTrans.current) initTrans.current = readTranslucencyState(resolvedDark())
  const [translucencyMode, setTranslucencyModeState] = useState(initTrans.current.mode)
  const [intensity, setIntensityState] = useState(initTrans.current.intensity)
  const [fade, setFadeState] = useState(initTrans.current.fade)
  const [glassMaterial, setGlassMaterialState] = useState(initTrans.current.material)
  const [glassScope, setGlassScopeState] = useState(initTrans.current.scope)
  const intensityTimer = useRef(null)
  const fadeTimer = useRef(null)
  useEffect(() => () => { clearTimeout(intensityTimer.current); clearTimeout(fadeTimer.current) }, [])

  const [font, setFont] = useState(() => ctxRef.storage.get(FONT_KEY, false))
  // 输入框优化：自建功能开关，默认关；关着时页面里没有任何插件样式
  const [composerPolish, setComposerPolishState] = useState(() => ctxRef.storage.get(POLISH_KEY, false))
  const [composerWidth, setComposerWidthState] = useState(() => readComposerWidth())
  // Logo 替换：自建功能开关，默认关
  const [logoSwap, setLogoSwapState] = useState(() => ctxRef.storage.get(LOGO_KEY, false))
  const [zoom, setZoomState] = useState(() => '90')
  const [chatScale, setChatScaleState] = useState(() => String(readOfficial(CHAT_SCALE_KEY, 110)))
  const [introOn, setIntroOn] = useState(() => {
    try { return localStorage.getItem(INTRO_NATIVE_KEY) !== 'false' } catch { return true }
  })
  const [introMode, setIntroModeState] = useState(() => {
    const v = ctxRef.storage.get(INTRO_MODE_KEY, 'native')
    return v === 'custom' ? 'custom' : v === 'classic' ? 'classic' : 'native'
  })
  // 订阅回调里读最新档位用（避免闭包过期）
  const introModeRef = useRef(introMode)
  useEffect(() => { introModeRef.current = introMode }, [introMode])
  const [introHeadline, setIntroHeadline] = useState(() => ctxRef.storage.get(INTRO_HEADLINE_KEY, 'HERMES AGENT'))
  const [introTagline, setIntroTagline] = useState(() => ctxRef.storage.get(INTRO_TAGLINE_KEY, ''))

  // ── 底部说明带联动（独立 FooterBar 订阅，悬停不触发整张面板重渲染）──
  const hoverBus = useRef({ sub: null, timer: null })
  useEffect(() => () => clearTimeout(hoverBus.current.timer), [])
  const hover = (target) => {
    clearTimeout(hoverBus.current.timer)
    hoverBus.current.timer = setTimeout(() => {
      if (hoverBus.current.sub) hoverBus.current.sub(target)
    }, 120)
  }

  // 面板挂载后拉取宠物状态与托盘状态
  useEffect(() => {
    let alive = true
    fetchPetStatus().then((s) => { if (alive) setPetState({ ...s, busy: false }) }).catch(() => {})
    if (trayBridge && typeof trayBridge.get === 'function') {
      Promise.resolve(trayBridge.get()).then((s) => {
        if (alive && s) setTrayState({ available: true, enabled: Boolean(s.enabled), busy: false })
      }).catch(() => {})
      const off = typeof trayBridge.onChanged === 'function'
        ? trayBridge.onChanged((s) => { if (alive && s) setTrayState((prev) => ({ ...prev, available: true, enabled: Boolean(s.enabled) })) })
        : null
      return () => { alive = false; if (typeof off === 'function') off() }
    }
    return () => { alive = false }
  }, [])

  // 面板挂载后建立同步：优先用模块级 liveZoom 缓存，未缓存则回退原生读取；
  // 订阅模块级变化（弹窗关闭即退订，但原生常驻监听在 register 时已挂，故反向永不断）
  useEffect(() => {
    if (liveZoom != null) {
      setZoomState(String(liveZoom))
    } else {
      const init = getNativeZoom()
      if (init && typeof init.then === 'function') {
        init.then((p) => { if (p != null) { liveZoom = p; setZoomState(String(p)) } }).catch(() => {})
      }
    }
    const off = subscribeNativeZoom((p) => setZoomState(String(p)))
    return typeof off === 'function' ? off : undefined
  }, [])

  // 官方网关 / atom 双向订阅：官方设置页改任一项 → 浮窗高亮即时跟平
  useEffect(() => {
    const offs = [
      subscribeOfficial(CHAT_SCALE_KEY, (v) => setChatScaleState(String(v))),
      subscribeOfficial(DENSITY_KEY, (v) => { if (typeof v === 'string') setDensityState(v) }),
      subscribeOfficial(TABSTRIP_KEY, (v) => { if (typeof v === 'string') setTabStripState(v) }),
      subscribeOfficial(BACKDROP_KEY, (v) => { if (typeof v === 'boolean') setBackdropState(v) }),
      subscribeOfficial(TOOL_VIEW_KEY, (v) => setToolViewModeState(v === 'technical' || v === true ? 'technical' : 'product')),
      subscribeOfficial(HIDE_DIFFS_KEY, (v) => { if (typeof v === 'boolean') setHideDiffsState(v) }),
      subscribeOfficial(REASONING_KEY, (v) => { if (typeof v === 'boolean') setReasoningState(v) }),
      subscribeOfficial(HIDE_TIMELINE_KEY, (v) => { if (typeof v === 'boolean') setHideTimelineState(v) }),
      subscribeOfficial(EMBED_MODE_KEY, (v) => { if (typeof v === 'string') setEmbedModeState(v) }),
      subscribeOfficial(REACTIONS_KEY, (v) => { if (typeof v === 'boolean') setReactionsState(v) }),
      subscribeOfficial(VIBE_HEARTS_KEY, (v) => { if (typeof v === 'boolean') setVibeHeartsState(v) }),
      subscribeOfficial(MODEL_PRICING_KEY, (v) => { if (typeof v === 'boolean') setModelPricingState(v) }),
      subscribeOfficial(KEEP_AWAKE_KEY, (v) => { if (typeof v === 'string' && KEEP_AWAKE_VALID.includes(v)) setKeepAwakeModeState(v) }),
      subscribeOfficial(POPOUT_KEY, (v) => { if (typeof v === 'boolean') setPopoutState(v) }),
      subscribeOfficial(APP_ACTIONS_KEY, (v) => { if (typeof v === 'string') setAppActionsState(v) }),
      subscribeOfficial(USER_BUBBLE_KEY, (v) => setBubbleState(clampBubble(v)))
    ]
    return () => { offs.forEach((off) => { if (typeof off === 'function') off() }) }
  }, [])

  // 共享偏好 storage 订阅：官方设置页 / 另一窗口改壳、强调色、间距、阅读宽度、背景画、
  // 界面模式、文字方向、提示引导、应用操作、窗口透明 → 面板即时跟平。
  useEffect(() => {
    const syncTranslucency = () => {
      const s = readTranslucencyState(resolvedDark())
      setTranslucencyModeState(s.mode)
      setIntensityState(s.intensity)
      setFadeState(s.fade)
      setGlassMaterialState(s.material)
      setGlassScopeState(s.scope)
    }
    const onStorage = (e) => {
      if (e.key === SHELL_KEY) setShellPortalState(readShellPortal())
      else if (e.key === PORTAL_ACCENT_KEY) setPortalAccentState(readPortalAccent())
      else if (e.key === PORTAL_DENSITY_KEY) setPortalDensityState(readPortalDensity())
      else if (e.key === PORTAL_SIDEBAR_KEY) setPortalSidebarStyleState(readPortalSidebarStyle())
      else if (e.key === PORTAL_WIDTH_KEY) setPortalWidthState(readPortalWidth())
      else if (e.key === PORTAL_ARTWORK_KEY) setPortalArtworkChoiceState(readPortalArtworkChoice())
      else if (e.key === INTERFACE_MODE_KEY) setInterfaceModeState(readInterfaceMode())
      else if (e.key === TEXT_DIR_KEY) setTextDirectionState(readTextDirection())
      else if (e.key === TIPS_KEY) setTipsEnabledState(readBoolShared(TIPS_KEY, true))
      else if (e.key === TOURS_KEY) setToursEnabledState(readBoolShared(TOURS_KEY, true))
      else if (e.key === KEEP_AWAKE_KEY) setKeepAwakeModeState(readKeepAwakeMode())
      else if (e.key === APP_ACTIONS_KEY) setAppActionsState(readSimpleKey(APP_ACTIONS_KEY, 'right', ['left', 'right']))
      else if (e.key === COMPOSER_AUTOPREDICT_KEY) setComposerAutopredictState(readBoolShared(COMPOSER_AUTOPREDICT_KEY, true))
      else if (e.key === EDGE_HOVER_REVEAL_KEY) setEdgeHoverRevealState(readBoolShared(EDGE_HOVER_REVEAL_KEY, true))
      else if (e.key === TRANSLUCENCY_KEY) syncTranslucency()
    }
    window.addEventListener('storage', onStorage)
    return () => window.removeEventListener('storage', onStorage)
  }, [])

  // 明暗模式切换时刷新窗口透明滑杆到对应模式的存档槽
  useEffect(() => {
    const dark = resolvedMode ? resolvedMode === 'dark' : resolvedDark()
    const s = readTranslucencyState(dark)
    setTranslucencyModeState(s.mode)
    setIntensityState(s.intensity)
    setFadeState(s.fade)
    setGlassMaterialState(s.material)
    setGlassScopeState(s.scope)
  }, [resolvedMode, themeMode])

  // 开场标识档位订阅：设置页切开关时，浮窗高亮即时跟平（推送模型，与 zoom 同款）
  useEffect(() => {
    const off = subscribeIntroMode((mode) => {
      setIntroOn(mode !== 'off')
      setIntroModeState(mode === 'off' ? introModeRef.current : mode)
      if (mode !== 'off') {
        ctxRef && applyIntroMode(mode)
      }
    })
    return typeof off === 'function' ? off : undefined
  }, [])

  const togglePaper = (next) => {
    setPaper(next)
    ctxRef.storage.set(PAPER_KEY, next)
    if (next) injectPaper()
    else removePaper()
    haptic('tap')
  }

  const setThemeMode = (mode) => {
    setNativeMode(mode)
    haptic('tap')
  }

  const setDarkRecipe = (id) => {
    setDarkRecipeState(id)
    ctxRef.storage.set(DARK_RECIPE_KEY, id)
    applyPaperMode()
    haptic('tap')
  }

  const setLightRecipe = (id) => {
    setLightRecipeState(id)
    ctxRef.storage.set(LIGHT_RECIPE_KEY, id)
    applyPaperMode()
    haptic('tap')
  }

  const setTheme = (id) => {
    setNativeTheme(id)
    haptic('tap')
  }

  const setDensity = (id) => {
    setDensityState(id)
    writeSimpleKey(DENSITY_KEY, id)
    haptic('tap')
  }

  const setTabStrip = (id) => {
    setTabStripState(id)
    writeSimpleKey(TABSTRIP_KEY, id)
    haptic('tap')
  }

  const toggleBackdrop = (on) => {
    setBackdropState(on)
    writeBackdrop(on)
    haptic('tap')
  }

  const toggleComposerPolish = (on) => {
    setComposerPolishState(on)
    ctxRef.storage.set(POLISH_KEY, on)
    if (on) injectComposerPolish()
    else removeComposerPolish()
    haptic('tap')
  }

  const toggleLogoSwap = (on) => {
    setLogoSwapState(on)
    ctxRef.storage.set(LOGO_KEY, on)
    if (on) injectLogoSwap()
    else removeLogoSwap()
    haptic('tap')
  }

  const changeComposerWidth = (value) => {
    setComposerWidthState(value)
    writeComposerWidth(value)
    applyComposerWidth(value)
    haptic('tap')
  }

  const toggleShellPortal = (on) => {
    setShellPortalState(on)
    void writeShellPortal(on)
    haptic('tap')
  }

  const changeTranslucencyMode = (mode) => {
    setTranslucencyModeState(mode)
    try {
      const dark = resolvedDark()
      const book = readTranslucencyBook()
      book.mode = mode
      persistTranslucencyBook(book, dark)
    } catch {}
    setTimeout(() => setIntensityState(currentIntensity()), 0)
    haptic('tap')
  }

  const changeIntensity = (value) => {
    setIntensityState(value)
    clearTimeout(intensityTimer.current)
    intensityTimer.current = setTimeout(() => writeIntensity(value), 250)
  }

  const writeGlassField = (field, value) => {
    const dark = resolvedDark()
    try {
      const book = readTranslucencyBook()
      const slot = dark ? 'dark' : 'light'
      book[slot] = { ...(book[slot] || {}), [field]: value }
      persistTranslucencyBook(book, dark)
    } catch {}
  }

  const changeFade = (value) => {
    setFadeState(value)
    clearTimeout(fadeTimer.current)
    fadeTimer.current = setTimeout(() => writeGlassField('fade', value), 250)
  }

  const setGlassMaterial = (m3) => {
    setGlassMaterialState(m3)
    writeGlassField('material', m3)
    haptic('tap')
  }

  const setGlassScope = (s3) => {
    setGlassScopeState(s3)
    writeGlassField('scope', s3)
    haptic('tap')
  }

  const toggleFont = (next) => {
    setFont(next)
    ctxRef.storage.set(FONT_KEY, next)
    if (next) {
      ctxRef.storage.set(FONT_WINNER_KEY, 'hub')
      if (officialUserFont() !== '') {
        host.notify({ kind: 'info', message: ctxRef.i18n.t('font.yieldNote') })
      }
      applyFont()
    } else {
      removeFont()
    }
    haptic('tap')
  }

  const setZoom = (id) => {
    setZoomState(id)
    setNativeZoom(Number(id))
    haptic('tap')
  }

  const setChatScale = (id) => {
    setChatScaleState(id)
    writeOfficial(CHAT_SCALE_KEY, Number(id))
    haptic('tap')
  }

  const toggleIntro = (on) => {
    setIntroOn(on)
    if (!on) {
      applyIntroMode('off')
    } else {
      const mode = ctxRef.storage.get(INTRO_MODE_KEY, 'native')
      applyIntroMode(mode === 'custom' ? 'custom' : mode === 'classic' ? 'classic' : 'native')
    }
    haptic('tap')
  }

  const setIntroMode = (mode) => {
    setIntroModeState(mode)
    ctxRef.storage.set(INTRO_MODE_KEY, mode)
    applyIntroMode(mode)
    haptic('tap')
  }

  // 边输入边生效：停手 400ms 防抖落盘 + 重刷替换层，无需失焦/按回车确认
  useEffect(() => {
    if (introMode !== 'custom') return
    const timer = setTimeout(() => {
      if (!ctxRef) return
      const headline = String(introHeadline).trim() || 'HERMES AGENT'
      const tagline = String(introTagline).trim()
      ctxRef.storage.set(INTRO_HEADLINE_KEY, headline)
      ctxRef.storage.set(INTRO_TAGLINE_KEY, tagline)
      applyIntroMode('custom')
    }, 400)
    return () => clearTimeout(timer)
  }, [introHeadline, introTagline, introMode])

  // Portal 默认主题下背景画生效；非 Portal 皮肤或 Classic 态回落聊天背景
  const ownsArtwork = shellPortal && theme === (defaultThemeName || 'portal')
  const modeArtworks = isDarkNow ? PORTAL_ARTWORKS_DARK : PORTAL_ARTWORKS_LIGHT

  // ── 顶栏（元开关：经典/全新 × 语言 × 明暗模式）────────────────────
  const secTitle = jsxs('div', {
    className: 'mb-1 flex items-center gap-2 border-b border-(--ui-stroke-secondary) px-2 pb-2',
    children: [
      jsx('span', {
        className: 'flex size-7 shrink-0 items-center justify-center rounded-md border border-(--ui-stroke-secondary) bg-(--ui-bg-elevated)',
        children: jsx(icons.Palette, { className: 'size-3.5 text-(--ui-text-secondary)' })
      }),
      jsx('div', { className: 'min-w-0 flex-1 text-[0.75rem] leading-tight font-medium', children: t('theme.title') }),
      jsxs('div', {
        style: { display: 'flex', alignItems: 'center', gap: '8px', flexShrink: 0, transform: 'scale(0.9)', transformOrigin: 'right center' },
        children: [
          jsx('div', {
            style: { flexShrink: 0 },
            onMouseEnter: () => hover(shellGateOk() ? 'portal.desc' : 'portal.unavailable'),
            children: jsx(SegmentedControl, {
              options: [
                { id: 'classic', label: t('portal.classic') },
                { id: 'portal', label: t('portal.portal') }
              ],
              value: shellPortal ? 'portal' : 'classic',
              onChange: (id) => toggleShellPortal(id === 'portal'),
              disabled: !shellGateOk(),
              'aria-label': t('portal.title')
            })
          }),
          jsx('div', {
            style: { flexShrink: 0 },
            onMouseEnter: () => hover('language.desc'),
            children: jsx(SegmentedControl, {
              options: [
                { id: 'zh', label: '简' },
                { id: 'zh-hant', label: '繁' },
                { id: 'en', label: 'EN' }
              ],
              value: locale,
              onChange: (id) => { setNativeLocale(id); haptic('tap') },
              disabled: isSavingLocale,
              'aria-label': t('language.title')
            })
          }),
          jsx('div', {
            style: { flexShrink: 0 },
            onMouseEnter: () => hover('theme.titleDesc'),
            children: jsx(SegmentedControl, {
              options: THEME_MODES.map((m) => ({ ...m, label: label(m) })),
              value: themeMode,
              onChange: setThemeMode
            })
          })
        ]
      })
    ]
  })

  const orderedThemes = useMemo(() => sortedThemes(availableThemes), [availableThemes])
  const OFF_ON = useMemo(() => [{ id: 'off', label: t('intro.off') }, { id: 'on', label: t('intro.on') }], [t])
  const onOffRow = (title, value, onToggle, descKey, extra) => jsx(BehaviorRow, {
    title,
    options: (extra && extra.options) || OFF_ON,
    value: value ? 'on' : 'off',
    onChange: (id) => onToggle(id === 'on'),
    disabled: extra && extra.disabled,
    stacked: extra && extra.stacked != null ? extra.stacked : stackedLayout,
    onEnter: () => hover(descKey)
  })
  const segRow = (title, opts, value, onChange, descKey, stacked) => jsx(BehaviorRow, {
    title,
    options: opts.map((o) => ({ ...o, label: label(o) })),
    value,
    onChange,
    stacked: stacked != null ? stacked : stackedLayout,
    onEnter: () => hover(descKey)
  })

  // 主题（4×4 满行网格：纯文字完整全名，无多余圆点；悬停底部直出该主题简介）
  const secTheme = jsxs('div', {
    onMouseEnter: () => hover('theme.gridDesc'),
    className: 'flex flex-col gap-1.5 rounded-md px-2 py-1.5 hover:bg-(--chrome-action-hover)',
    children: [
      jsx('div', { className: 'min-w-0 text-[0.75rem] leading-tight', children: t('theme.gridTitle') }),
      jsx('div', {
        style: { display: 'grid', gridTemplateColumns: 'repeat(4, minmax(0, 1fr))', gap: '4px', padding: '0' },
        children: orderedThemes.map((th) =>
          jsx('button', {
            type: 'button',
            title: th.label + (th.description ? ' — ' + th.description : ''),
            onMouseEnter: (e) => {
              e.stopPropagation()
              hover(th.description ? { raw: th.label + ' · ' + th.description } : 'theme.gridDesc')
            },
            onClick: () => setTheme(th.name),
            style: { padding: '4px 4px', whiteSpace: 'nowrap' },
            className:
              'min-w-0 truncate rounded-md border text-center text-[0.625rem] leading-tight transition-colors ' +
              (th.name === theme
                ? 'border-(--ui-accent) bg-(--ui-control-active-background) font-medium text-(--ui-text-primary)'
                : 'border-(--ui-stroke-secondary) text-(--ui-text-secondary) hover:bg-(--chrome-action-hover)'),
            children: th.label
          }, th.name)
        )
      })
    ]
  })

  // Portal 强调色（仅全新界面显示）：8 色圆点，右侧严格 150px 对齐
  const secAccent = jsxs('div', {
    onMouseEnter: () => hover('accent.desc'),
    className: 'flex items-center gap-2.5 rounded-md px-2 py-1.5 hover:bg-(--chrome-action-hover)',
    children: [
      jsx('div', { className: 'min-w-0 flex-1 text-[0.75rem] leading-tight', children: t('accent.title') }),
      jsx('div', {
        style: { width: '160px', flexShrink: 0, display: 'flex', alignItems: 'center', justifyContent: 'space-between' },
        role: 'group',
        'aria-label': t('accent.title'),
        children: PORTAL_ACCENTS.map((a) => {
          const active = portalAccent === a.id
          const name = t('accent.colors.' + a.id)
          return jsx('button', {
            type: 'button',
            title: name,
            'aria-label': name,
            'aria-pressed': active,
            onClick: () => changePortalAccent(a.id),
            style: {
              width: '14px',
              height: '14px',
              borderRadius: '9999px',
              backgroundColor: a.color,
              border: '1px solid rgba(128, 128, 128, 0.28)',
              boxShadow: active ? '0 0 0 1.5px var(--ui-bg-elevated), 0 0 0 3px var(--ui-text-primary)' : 'none',
              cursor: 'pointer',
              padding: 0,
              flexShrink: 0,
              transition: 'box-shadow 120ms ease'
            }
          }, a.id)
        })
      })
    ]
  })

  // Portal 布局项
  const secPortalSidebarView = segRow(t('sidebarView.title'), PORTAL_SIDEBAR_OPTIONS, portalSidebarStyle, changePortalSidebarStyle, 'sidebarView.desc')
  const secPortalSpacing = segRow(t('spacing.title'), PORTAL_DENSITY_OPTIONS, portalDensity, changePortalDensity, 'spacing.desc')
  const secReadingWidth = segRow(t('readingWidth.title'), PORTAL_WIDTH_OPTIONS, portalWidth, changePortalWidth, 'readingWidth.desc')

  // Portal 背景画：开关 + 开启时展开紧凑选画胶囊（轮换 + 当前明暗全部可用画作）
  const secArtwork = jsxs('div', {
    onMouseEnter: () => hover('artwork.desc'),
    className: 'flex flex-col gap-1.5 rounded-md px-2 py-1.5 hover:bg-(--chrome-action-hover)',
    children: [
      jsxs('div', {
        className: 'flex items-center gap-2.5',
        children: [
          jsx('div', { className: 'min-w-0 flex-1 text-[0.75rem] leading-tight', children: t('artwork.title') }),
          jsx(SegmentedControl, {
            options: [
              { id: 'off', label: t('artwork.off') },
              { id: 'on', label: t('artwork.on') }
            ],
            value: portalArtworkOn ? 'on' : 'off',
            onChange: (id) => togglePortalArtwork(id === 'on'),
            style: { width: '160px', flexShrink: 0 },
            'aria-label': t('artwork.title')
          })
        ]
      }),
      portalArtworkOn &&
        jsx('div', {
          style: { display: 'flex', flexWrap: 'wrap', gap: '4px' },
          children: [{ id: 'rotate', label: t('artwork.rotate'), note: t('artwork.rotateNote') }, ...modeArtworks].map((art) => {
            const active = portalArtworkChoice === art.id
            // Vanilla 在亮色下是官方标注的「极淡水印」（5% 可见度），单独标出来
            const isFaint = art.id === 'vanilla'
            return jsx('button', {
              type: 'button',
              onClick: () => pickPortalArtwork(art.id),
              title: art.note || undefined,
              style: { padding: '2px 7px' },
              className:
                'rounded-md border text-[0.625rem] leading-tight transition-colors ' +
                (active
                  ? 'border-(--ui-accent) bg-(--ui-control-active-background) font-medium text-(--ui-text-primary)'
                  : 'border-(--ui-stroke-secondary) text-(--ui-text-secondary) hover:bg-(--chrome-action-hover)'),
              children: isFaint ? art.label + ' · ' + t('artwork.faint') : art.label
            }, art.id)
          })
        })
    ]
  })

  const secInterfaceMode = segRow(t('interfaceMode.title'), INTERFACE_MODE_OPTIONS, interfaceMode, changeInterfaceMode, 'interfaceMode.desc')

  const secTextDirection = jsx(BehaviorRow, {
    title: tShell('textDirection.title', 'textDirection.classicTitle'),
    options: TEXT_DIR_OPTIONS.map((o) => ({
      ...o,
      label:
        o.id === 'ltr'
          ? tShell('textDirection.ltr', 'textDirection.classicLtr')
          : o.id === 'rtl'
            ? tShell('textDirection.rtl', 'textDirection.classicRtl')
            : label(o)
    })),
    value: textDirection,
    onChange: changeTextDirection,
    stacked: stackedLayout,
    onEnter: () => hover('textDirection.desc')
  })

  // Classic 布局项
  const secBackdrop = onOffRow(t('backdrop.title'), backdrop, toggleBackdrop, 'backdrop.desc', {
    options: [{ id: 'off', label: t('backdrop.off') }, { id: 'on', label: t('backdrop.on') }],
    stacked: false
  })
  const secTabStrip = segRow(t('tabstrip.title'), TABSTRIP_OPTIONS, tabStrip, setTabStrip, 'tabstrip.desc')
  const secAppActions = jsx(BehaviorRow, {
    title: t('behavior.appActions'),
    options: [{ id: 'left', label: t('behavior.left') }, { id: 'right', label: t('behavior.right') }],
    value: appActionsSide,
    onChange: changeAppActions,
    stacked: stackedLayout,
    onEnter: () => hover('behavior.appActionsDesc')
  })
  const secDensity = segRow(t('density.title'), DENSITY_OPTIONS, density, setDensity, 'density.desc', locale === 'en')
  const secPopout = onOffRow(t('behavior.popout'), popoutEnabled, changePopout, 'behavior.popoutDesc')
  const secComposerAutopredict = onOffRow(t('behavior.autopredict'), composerAutopredict, changeComposerAutopredict, 'behavior.autopredictDesc')
  const secEdgeReveal = onOffRow(t('behavior.edgeReveal'), edgeHoverReveal, changeEdgeHoverReveal, 'behavior.edgeRevealDesc')

  // 对话显示（双壳通用）
  const secToolView = jsx(BehaviorRow, {
    title: t('behavior.toolView'),
    options: [{ id: 'product', label: t('behavior.product') }, { id: 'technical', label: t('behavior.technical') }],
    value: toolViewMode,
    onChange: changeToolViewMode,
    stacked: stackedLayout,
    onEnter: () => hover('behavior.toolViewDesc')
  })
  const secHideDiffs = onOffRow(t('behavior.hideDiffs'), hideDiffs, changeHideDiffs, 'behavior.hideDiffsDesc')
  const secReasoning = onOffRow(t('behavior.reasoning'), reasoningCollapsed, changeReasoning, 'behavior.reasoningDesc')
  const secTimeline = onOffRow(tShell('behavior.timeline', 'behavior.classicTimeline'), !hideTimeline, changeTimelineVisible, 'behavior.timelineDesc')
  const secEmbeds = jsx(BehaviorRow, {
    title: t('behavior.embeds'),
    options: [
      { id: 'ask', label: t('behavior.ask') },
      { id: 'always', label: t('behavior.always') },
      { id: 'off', label: t('behavior.offEmbed') }
    ],
    value: embedMode,
    onChange: changeEmbedMode,
    stacked: stackedLayout,
    onEnter: () => hover('behavior.embedsDesc')
  })
  const secReactions = onOffRow(t('behavior.reactions'), reactionsEnabled, changeReactions, 'behavior.reactionsDesc')
  const secVibeHearts = onOffRow(
    tShell('behavior.vibeHearts', 'behavior.classicVibeHearts'),
    vibeHeartsEnabled,
    changeVibeHearts,
    shellPortal ? 'behavior.vibeHeartsDesc' : 'behavior.classicVibeHeartsDesc'
  )

  // 右列：消息气泡 / 窗口透明 / 霞鹜文楷 / 纸纹模拟 / 开场标识 / Portal 定制 / 桌面体验
  const secBubble = jsxs('div', {
    onMouseEnter: () => hover('bubble.desc'),
    className: 'flex items-center gap-2.5 rounded-md px-2 py-1.5 hover:bg-(--chrome-action-hover)',
    children: [
      jsx('div', { className: 'min-w-0 flex-1 text-[0.75rem] leading-tight', children: t('bubble.title') }),
      jsx('div', {
        className: 'ml-auto min-w-0',
        style: { width: '160px', flexShrink: 0 },
        children: jsx(SliderControl, { value: bubble, onChange: changeBubble, peekProps, ariaLabel: t('bubble.title') })
      })
    ]
  })

  const secTranslucency = jsxs('div', {
    onMouseEnter: () => hover('translucency.desc'),
    className: 'flex flex-col gap-1.5 rounded-md px-2 py-1.5 hover:bg-(--chrome-action-hover)',
    children: [
      jsxs('div', {
        className: 'flex items-center gap-2.5',
        children: [
          jsx('div', { className: 'min-w-0 flex-1 text-[0.75rem] leading-tight', children: t('translucency.title') }),
          jsx(SegmentedControl, {
            options: [{ id: 'clear', label: t('translucency.clear') }, { id: 'glass', label: t('translucency.glass') }],
            value: translucencyMode,
            onChange: changeTranslucencyMode,
            style: { width: '160px', flexShrink: 0 }
          })
        ]
      }),
      jsx(ControlRow, {
        label: translucencyMode === 'glass' ? t('translucency.tint') : t('translucency.intensityLabel'),
        children: jsx(SliderControl, { value: intensity, onChange: changeIntensity, peekProps, ariaLabel: '透明强度' })
      }),
      // 玻璃专属三行常驻（与纸纹配方、开场标识同一防跳动原则）：
      // 切到「透明」时置灰锁定但不卸载，窗口透明模式切换永远 0px 高度抖动。
      jsxs('div', {
        className: 'flex flex-col gap-1',
        style: translucencyMode === 'glass' ? undefined : { opacity: 0.4, pointerEvents: 'none' },
        children: [
          jsx(ControlRow, {
            label: t('translucency.fade'),
            children: jsx(SliderControl, { value: fade, onChange: changeFade, disabled: translucencyMode !== 'glass', peekProps, ariaLabel: '淡出' })
          }),
          jsx(ControlRow, {
            label: t('translucency.materialTitle'),
            children: jsx(SegmentedControl, {
              options: GLASS_MATERIALS.map((m3) => ({ id: m3, label: t(FROST_LABELS[m3]) })),
              value: glassMaterial,
              onChange: setGlassMaterial,
              disabled: translucencyMode !== 'glass',
              className: 'w-full'
            })
          }),
          jsx(ControlRow, {
            label: t('translucency.scopeTitle'),
            children: jsx(SegmentedControl, {
              options: GLASS_SCOPES.map((s3) => ({ id: s3, label: t(SCOPE_LABELS[s3]) })),
              value: glassScope,
              onChange: setGlassScope,
              disabled: translucencyMode !== 'glass',
              className: 'w-full'
            })
          })
        ]
      })
    ]
  })

  const secFont = onOffRow(t('font.title'), font, toggleFont, 'font.desc')

  // 纸纹（子行统一走 ControlRow 52px 对齐 + 当前明暗生效行标签提亮）
  const secPaper = jsxs('div', {
    onMouseEnter: () => hover('paper.desc'),
    className: 'flex flex-col gap-1 rounded-md px-2 py-1.5 hover:bg-(--chrome-action-hover)',
    children: [
      jsxs('div', {
        className: 'flex items-center gap-2.5',
        children: [
          jsx('div', { className: 'min-w-0 flex-1 text-[0.75rem] leading-tight', children: t('paper.title') }),
          jsx(SegmentedControl, {
            options: [
              { id: 'off', label: t('intro.off') },
              { id: 'on', label: t('intro.on') }
            ],
            value: paper ? 'on' : 'off',
            onChange: (id) => togglePaper(id === 'on'),
            style: { width: '160px', flexShrink: 0 },
            'aria-label': t('paper.title')
          })
        ]
      }),
      jsx('div', {
        style: { pointerEvents: paper ? undefined : 'none' },
        children: jsx(ControlRow, {
          label: t('paper.recipeLight'),
          active: paper && !isDarkNow,
          children: jsx(SegmentedControl, {
            options: Object.entries(LIGHT_RECIPES).map(([id, r]) => ({ id, label: t(r.labelKey) })),
            value: lightRecipe,
            onChange: setLightRecipe,
            disabled: !paper,
            className: 'w-full'
          })
        })
      }),
      jsx('div', {
        style: { pointerEvents: paper ? undefined : 'none' },
        children: jsx(ControlRow, {
          label: t('paper.recipeDark'),
          active: paper && isDarkNow,
          children: jsx(SegmentedControl, {
            options: Object.entries(DARK_RECIPES).map(([id, r]) => ({ id, label: t(r.labelKey) })),
            value: darkRecipe,
            onChange: setDarkRecipe,
            disabled: !paper,
            className: 'w-full'
          })
        })
      })
    ]
  })

  // 开场标识（三档：原生文案 / 经典字标 / 自定义）
  // flex-1：右列比左列矮，多出来的高度全部给开场标识块，
  // 底部的「界面缩放 / 聊天文字大小」因此被顶到与左列底边齐平。
  const secIntro = jsxs('div', {
    onMouseEnter: () => hover(introOn && introMode === 'classic' ? 'intro.classicDesc' : 'intro.desc'),
    className: 'flex min-h-0 flex-1 flex-col gap-1.5 rounded-md px-2 py-1.5 hover:bg-(--chrome-action-hover)',
    children: [
      jsxs('div', {
        className: 'flex items-center gap-2.5',
        children: [
          jsx('div', { className: 'min-w-0 flex-1 text-[0.75rem] leading-tight', children: tShell('intro.title', 'intro.classicShellTitle') }),
          jsx(SegmentedControl, {
            options: [
              { id: 'off', label: t('intro.off') },
              { id: 'on', label: t('intro.on') }
            ],
            value: introOn ? 'on' : 'off',
            onChange: (id2) => toggleIntro(id2 === 'on'),
            className: 'ml-auto',
            style: { width: '160px', flexShrink: 0 }
          })
        ]
      }),
      jsxs('div', {
        style: { pointerEvents: introOn ? undefined : 'none' },
        className: 'flex min-h-0 flex-1 flex-col gap-1.5',
        children: [
          jsx('div', {
            onMouseEnter: () => { if (introOn && introMode === 'classic') hover('intro.classicDesc') },
            children: jsx(SegmentedControl, {
              options: INTRO_OPTIONS.map((o) => ({ ...o, label: label(o) })),
              value: introMode,
              onChange: setIntroMode,
              disabled: !introOn,
              className: 'w-full'
            })
          }),
          jsxs('div', {
            style: { pointerEvents: introOn && introMode === 'custom' ? undefined : 'none' },
            className: 'flex min-h-0 flex-1 flex-col gap-1.5',
            children: [
              jsx(Input, {
                value: introHeadline,
                onChange: (e) => setIntroHeadline(e.target.value),
                placeholder: t('intro.headlinePlaceholder'),
                disabled: !introOn || introMode !== 'custom',
                className: 'h-7 text-[0.6875rem]',
                'aria-label': '自定义字标'
              }),
              jsx(Textarea, {
                value: introTagline,
                onChange: (e) => setIntroTagline(e.target.value),
                placeholder: t('intro.taglinePlaceholder'),
                disabled: !introOn || introMode !== 'custom',
                // 高度自适应：吃掉右列多余空间，2.75rem 是下限
                style: { minHeight: '2.75rem', flex: '1 1 auto', resize: 'none' },
                className: 'min-h-0 flex-1 text-[0.6875rem]',
                'aria-label': '自定义提示语'
              })
            ]
          })
        ]
      })
    ]
  })

  // Portal 专属自建美化开关（仅全新界面显示）
  const secPolish = onOffRow(t('polish.title'), composerPolish, toggleComposerPolish, 'polish.desc', {
    options: [{ id: 'off', label: t('polish.off') }, { id: 'on', label: t('polish.on') }]
  })
  const secComposerWidth = shellPortal && segRow(t('composerWidth.title'), COMPOSER_WIDTH_OPTIONS, composerWidth, changeComposerWidth, 'composerWidth.desc')
  const secLogo = onOffRow(t('logo.title'), logoSwap, toggleLogoSwap, 'logo.desc', {
    options: [{ id: 'off', label: t('logo.off') }, { id: 'on', label: t('logo.on') }]
  })

  // 桌面体验（宠物 / 模型价格 / 提示与引导 / 最小化到托盘）
  const secPet = onOffRow(t('desktop.pet'), petState.enabled, togglePet, petState.available ? 'desktop.petDesc' : 'desktop.petUnavailable', {
    disabled: !petState.available || petState.busy
  })
  const secModelPricing = onOffRow(t('desktop.pricing'), modelPricing, changeModelPricing, 'desktop.pricingDesc')

  // 提示与导览：官方两壳不同。全新界面是一行「提示与引导导览」，
  // 一个开关同时写 tips 和 tours 两个键；经典界面拆成「应用内提示」+「引导导览」两行。
  const secTips = shellPortal
    ? onOffRow(t('desktop.tips'), tipsEnabled || toursEnabled, (on) => { changeTipsEnabled(on); changeToursEnabled(on) }, 'desktop.tipsDesc')
    : jsxs('div', {
        className: 'flex flex-col',
        children: [
          onOffRow(t('desktop.classicTips'), tipsEnabled, changeTipsEnabled, 'desktop.classicTipsDesc'),
          onOffRow(t('desktop.classicTours'), toursEnabled, changeToursEnabled, 'desktop.classicToursDesc')
        ]
      })

  const secKeepAwake = keepAwakeSupported() && segRow(t('desktop.keepAwake'), KEEP_AWAKE_OPTIONS, keepAwakeMode, changeKeepAwake, 'desktop.keepAwakeDesc')
  const secTray = trayBridge && onOffRow(t('desktop.tray'), trayState.enabled, toggleTray, 'desktop.trayDesc', {
    disabled: !trayState.available || trayState.busy
  })

  // 缩放：竖排两行（界面缩放 / 聊天文字大小），flexShrink:0 保底不被压缩
  const scaleRow = (titleKey, descKey, options, value, onChange) => jsxs('div', {
    onMouseEnter: () => hover(descKey),
    className: 'flex items-center gap-2 rounded-md px-2 py-1.5 hover:bg-(--chrome-action-hover)',
    children: [
      jsx('div', { className: 'min-w-0 flex-1 text-[0.75rem] leading-tight', children: t(titleKey) }),
      jsx('div', {
        style: { flexShrink: 0, transform: 'scale(0.9)', transformOrigin: 'right center' },
        children: jsx(SegmentedControl, { options, value, onChange, 'aria-label': t(titleKey) })
      })
    ]
  })
  const secScale = jsxs('div', {
    className: 'flex flex-col',
    style: { flexShrink: 0, marginTop: '4px', paddingTop: '4px', borderTop: '1px solid var(--ui-stroke-secondary)' },
    children: [
      scaleRow('zoom.title', 'zoom.desc', ZOOM_OPTIONS, zoom, setZoom),
      scaleRow('chatScale.title', 'chatScale.desc', CHAT_SCALE_OPTIONS, chatScale, setChatScale)
    ]
  })

  // 底部说明带：独立组件，悬停零整面板重绘
  const secFooter = jsx(FooterBar, { bus: hoverBus, t })

  // 两栏平衡：左列放「外观 + 布局」的重块（主题网格、强调色、背景图案胶囊），
  // 右列放「对话 + 设备 + 自建」的轻行（单行开关、滑杆）。
  // 主题网格 4×4 约 220px，左列天然更高，所以单行项尽量往右列挪。
  return jsxs('div', {
    className: 'hub-appearance-panel flex flex-col p-3',
    style: {
      width: 'min(54rem, calc(100vw - 24px))',
      opacity: peeking ? 0.25 : 1,
      transition: 'opacity 140ms ease'
    },
    children: [
      secTitle,
      jsxs('div', {
        className: 'flex flex-row',
        children: [
          // ── 左列：外观（主题/强调色/背景）→ 布局 → 对话显示 ──
          jsxs('div', {
            className: 'flex min-w-0 flex-1 flex-col',
            style: { paddingRight: '12px' },
            children: [
              secTheme,
              shellPortal && secAccent,
              jsx(SectionDivider, {}),
              ...(shellPortal
                ? [secPortalSidebarView, secPortalSpacing, secReadingWidth, secInterfaceMode, secPopout, secEdgeReveal]
                : [secInterfaceMode, secAppActions, secPopout, secEdgeReveal, secTabStrip, secDensity]),
              secTextDirection,
              secEmbeds,
              jsx(SectionDivider, {}),
              secToolView,
              secHideDiffs,
              secReasoning,
              secTimeline,
              secComposerAutopredict,
              secReactions,
              !shellPortal && secVibeHearts,
              jsx(SectionDivider, {}),
              // 桌面体验整组放左列
              secPet,
              secModelPricing,
              secTips,
              secTray,
              // 保持电脑唤醒单独压左列最下方
              secKeepAwake
            ]
          }),
          // ── 右列：透明度 → 自建功能 → 欢迎界面 + 缩放 ──
          jsxs('div', {
            className: 'flex min-w-0 flex-1 flex-col border-l border-(--ui-stroke-secondary)',
            style: { paddingLeft: '12px' },
            children: [
              // 背景图案与聊天背景按官方口径各自独立，不再互斥：
              // 官方 overview 的「背景图案」看 ownsArtwork（仅默认主题），
              // 高级页的「聊天背景」无条件（appearance-settings.tsx:1383）。
              shellPortal && ownsArtwork && secArtwork,
              secBackdrop,
              jsx(SectionDivider, {}),
              secBubble,
              secTranslucency,
              jsx(SectionDivider, {}),
              // 自建功能：与官方项以分隔线分开
              ...(shellPortal ? [secFont, secPaper, secPolish, secComposerWidth, secLogo] : [secFont, secPaper]),
              jsx(SectionDivider, {}),
              // 欢迎界面 + 缩放接在末尾（去掉紧贴底部的 marginTop:auto）
              secIntro,
              secScale
            ]
          })
        ]
      }),
      secFooter
    ]
  })
}

// ── 插件入口 ──────────────────────────────────────────────────────
export default {
  id: ID,
  name: 'Hermes Appearance Hub',
  description: '外观整合浮窗：双栏面板 · 悬停即见简介 · 主题（自动跟随官方）/界面缩放与聊天文字大小/纸纹模拟/霞鹜文楷/窗口透明/开场标识/对话行为，状态栏一键设置。',
  register(ctx) {
    try {
      ctxRef = ctx

      // 官方 settings 网关优先：density/tabStrip/backdrop/introSplash/reasoning/
      // popout/chatScale 这 7 键官方已开门（host.settings 白名单），读写与订阅
      // 全走网关，与官方设置页双向同步。其余键（toolView/embedMode/appActions/
      // bubble）官方未开门，走下面的反解通道。
      // 反解通道（OFFICIAL_CHANNEL.ensure）：认领这 11 个键的官方 atom —— 网关
      // 缺席（旧桌面端）时的兜底。认领成功 = 面板改动即时生效且与官方设置页双向
      // 同步；失败（桌面端结构变了）= 各读写函数自动回落 localStorage 直写，行为
      // 退回 v3.3.0 的重启生效，不会报错也不会写错 atom。探针是 console.error 级，
      // 可事后 grep 核对。
      OFFICIAL_CHANNEL.ensure()

      // 插件级 i18n：注册 locale bundles，跟随 app 语言设置；卸载时随 disposer 摘除
      const disposeI18n = ctx.i18n.register(LOCALES)
      // 非响应式翻译器（register 时求值一次；语言切换后需重启更新状态栏文字）
      const ti18n = ctx.i18n.t

      // 按持久化状态初始化。纸纹默认开（原插件继承），字体默认关（v3.1：官方已有
      // 聊天字体自定义，一键策展不默认劫持；老用户存档不受影响，仅新装机默认翻转）
      if (ctx.storage.get(PAPER_KEY, true)) injectPaper()
      if (ctx.storage.get(FONT_KEY, false)) applyFont()
      // 输入框优化：默认关；开着才挂样式，关着不往页面写任何东西
      if (ctx.storage.get(POLISH_KEY, false)) injectComposerPolish()
      // Logo 替换：默认关；开着才挂样式
      if (ctx.storage.get(LOGO_KEY, false)) injectLogoSwap()
      // 面板控件配色（仅全新界面）：官方 portal 分段控件样式只挂在 [data-page-surface] 下
      injectPanelStyle()
      // 输入框宽度：默认档不注入任何东西
      applyComposerWidth(readComposerWidth())
      // 官方聊天字体编辑监听常驻：开关开着时官方 inline 变化 → applyFont 让位/恢复
      watchOfficialChatFont()
      // 消息气泡：兜插件重载场景，按官方键恢复 CSS 变量（官方 app 启动已自恢复，幂等）
      applyUserBubble(clampBubble(readOfficial(USER_BUBBLE_KEY, (() => { try { return localStorage.getItem(USER_BUBBLE_KEY) || 0 } catch { return 0 } })())))
      // Binshao 主题走官方 THEMES_AREA 贡献（进 availableThemes，随卸载 retire）；
      // 层2 补丁 CSS 单独注入。
      // Ink & Paper 与 Binshao 都是本插件自带主题；sortedThemes 把两者钉在末尾，Ink & Paper 在前。
      ctx.register({ id: 'theme-ink-paper', area: THEMES_AREA, data: INK_PAPER_THEME })
      ctx.register({ id: 'theme-binshao', area: THEMES_AREA, data: BINSHAO_THEME })
      // 首帧防闪（临时方案，宿主修好启动动画预涂后退役）：启动动画 overlay 首帧
      // 只能解析到宿主默认主题——贡献主题要等运行时加载器 blob import + register
      // 完成才进注册表（实测 renderer.boot 后 ~400-500ms），这段画的是默认色。
      // 宿主 $userThemes 在模块初始化同步读 hermes-desktop-user-themes-v1（先于
      // React 首帧），且 resolveTheme 用户主题优先于贡献主题，首帧即命中。
      // ⚠️ 该 key 是机器级共享偏好（#145213）：每次启动 ui-preferences 注水会
      // 先把 localStorage 洗成机器存储的旧值再加载 app（boot.ts 先于模块图），
      // 裸写 localStorage 活不过一次冷启动（v3.9.1 踩过）。必须走 preload 官方
      // 写通道 hermesDesktop.uiPreferences.write（与设置 UI 同一条 IPC）进机器
      // 存储，注水才会把主题带回首帧。代价：会话内 atom 不回读，主题改版要
      // 重启一次收敛；卸载本插件后机器存储里的快照残留（可在外观设置移除）。
      // ⚠️ 对账基准是机器存储而非 localStorage：注水只在冷启动洗 localStorage，
      // 会话内热重载时 localStorage 可能仍是本会话早前写的（无法反映存储实况）。
      // 主题一致性以 bridge.read() 回读的 store 值为准，不一致才写。
      try {
        const KEY = 'hermes-desktop-user-themes-v1'
        const bootSeeds = [INK_PAPER_THEME, BINSHAO_THEME]
        const bridge = window.hermesDesktop && window.hermesDesktop.uiPreferences
        const useStore = Boolean(bridge && typeof bridge.read === 'function' && typeof bridge.write === 'function')
        const localRaw = localStorage.getItem(KEY)
        const stored = JSON.parse(localRaw && localRaw.trim().startsWith('{') ? localRaw : '{}')
        const seeded = []
        for (const theme of bootSeeds) {
          if (JSON.stringify(stored[theme.name]) !== JSON.stringify(theme)) {
            stored[theme.name] = theme
            seeded.push(theme.name)
          }
        }
        if (seeded.length) {
          const record = JSON.stringify(stored)
          localStorage.setItem(KEY, record)
          if (useStore) {
            if (record.length <= 200 * 1024) {
              Promise.resolve(bridge.write({ values: { [KEY]: record } }))
                .then(() => console.error('[appearance-hub] boot theme preseed → machine store: ' + seeded.join(', ')))
                .catch(err => console.error('[appearance-hub] boot theme preseed store write failed:', err))
            } else {
              console.error('[appearance-hub] boot theme preseed skipped: record too large for machine store (' + record.length + ' chars)')
            }
          } else {
            console.error('[appearance-hub] boot theme preseed (localStorage only) → ' + seeded.join(', '))
          }
        } else if (useStore) {
          // localStorage 已一致（本会话早前写过、或注水已带回）：仍要核对机器存储
          // 实况——不一致就补写，否则下次冷启动注水又把旧值洗回来。
          Promise.resolve(bridge.read())
            .then(snap => {
              const current = snap && snap.values && typeof snap.values === 'object' ? snap.values[KEY] : undefined
              if (current === undefined || current === null) {
                return bridge.write({ values: { [KEY]: JSON.stringify(stored) } })
                  .then(() => console.error('[appearance-hub] boot theme preseed → machine store (was missing): ' + bootSeeds.map(t => t.name).join(', ')))
              }
              const rec = JSON.parse(current)
              const stale = bootSeeds.some(t => JSON.stringify(rec[t.name]) !== JSON.stringify(t))
              if (stale) {
                return bridge.write({ values: { [KEY]: localStorage.getItem(KEY) } })
                  .then(() => console.error('[appearance-hub] boot theme preseed → machine store (stale): ' + bootSeeds.map(t => t.name).join(', ')))
              }
            })
            .catch(err => console.error('[appearance-hub] boot theme preseed store check failed:', err))
        }
      } catch (err) {
        console.error('[appearance-hub] boot theme preseed failed:', err)
      }
      migrateRetiredThemeChoice()
      injectBinshaoPatchCss()
      // 开场标识：先与原生键对账，再按最终状态恢复注入
      try {
        // 'off' 不作为持久档位（开/关由原生键承载）：历史遗留的 off 存档还原为
        // native，native/custom 存档必须保留——否则 hub 关闭后重启，「开」无从恢复原档位
        if (ctx.storage.get(INTRO_MODE_KEY, 'native') === 'off') {
          ctx.storage.set(INTRO_MODE_KEY, 'native')
        }
      } catch {}
      const introInitialOn = readOfficial(INTRO_NATIVE_KEY, (() => { try { return localStorage.getItem(INTRO_NATIVE_KEY) !== 'false' } catch { return true } })())
      introNativeLastWritten = introInitialOn ? 'true' : 'false'
      applyIntroMode(
        (() => {
          if (!introInitialOn) return 'off'
          const saved = ctx.storage.get(INTRO_MODE_KEY, 'native')
          return saved === 'custom' ? 'custom' : saved === 'classic' ? 'classic' : 'native'
        })()
      )
      // 反向同步常驻：官方设置页切「开场标识」开关 → 注入层实时跟平
      // （v3.3.0 删掉 setItem 钩子后这条要重启才对账，v3.4.0 改订阅官方 atom）。
      // 语义：false = 暂时隐藏注入层；true = 按 hub 当前档位恢复。
      const unwatchIntro = watchIntroNative((value) => {
        if (value === 'false') {
          stopIntroObserver()
          introRestore()
          introClearClassic()
          const style = document.getElementById(INTRO_STYLE_ID)
          if (style) style.remove()
        } else {
          applyIntroMode(ctxRef ? String(ctxRef.storage.get(INTRO_MODE_KEY, 'native')) : 'native')
        }
        // 推给面板：官方页切关 → 面板跟平到「关」；切开 → 跟平到存档档位
        const current = ctxRef ? String(ctxRef.storage.get(INTRO_MODE_KEY, 'native')) : 'native'
        introModeSubscribers.forEach((cb) => cb(value === 'false' ? 'off' : current))
      })
      // 界面缩放走原生机制（window.hermesDesktop.zoom）。
      // 挂模块级常驻监听：与弹窗开关无关，保证 Settings / View 菜单 / Cmd± 改缩放时
      // 反向同步（哪怕 hub 弹窗此刻没开，下次打开也已是最新值）。
      startNativeZoomWatch()

      let unsubLang = null
      // 卸载/重载时清理注入，不留残留
      ctx.onDispose(() => {
        if (typeof unwatchIntro === 'function') unwatchIntro()
        if (unsubLang) unsubLang()
        removePaper()
        removeFont()
        removeComposerPolish()
        removeComposerWidth()
        removeLogoSwap()
        removePanelStyle()
        unwatchOfficialChatFont()
        resetIntroOnDispose()
        if (typeof zoomUnsubscribeNative === 'function') zoomUnsubscribeNative()
        zoomUnsubscribeNative = null
        zoomSubscribers.clear()
        disposeI18n()
        ctxRef = null
      })

      if (!ctx.storage.get(WELCOME_KEY, false)) {
        ctx.storage.set(WELCOME_KEY, true)
        host.notify({ kind: 'info', message: ti18n('notify.ready') })
      }

      // 标准状态栏条目：variant:'menu' + menuContent = 核心 DropdownMenu 弹窗，
      // 与 gateway / 命令中心等核心工具同一渲染路径；toggleLabel 使其出现在
      // 状态栏右键菜单（可勾选显隐）。
      //
      // 冷启动 locale 竞态修复：register 在模块加载时同步执行，而 app 的
      // display.language 走异步 IPC（I18nProvider 初始恒为 en），此刻求值的
      // label/title/toggleLabel 会卡在英文。declarative data 不响应 locale 变化，
      // 故挂 MutationObserver 监听 <html lang>（I18nProvider 每次 setLocale 都会
      // 同步写它）：lang 变化即用同 id 重注册，registry 按 id 原子替换 + invalidate，
      // 按钮文字随之刷新。弹窗内容走 React hook 本就响应式，不受此影响。
      const statusbarData = () => ({
        id: 'hub',
        area: 'statusBar.right',
        order: 120,
        data: {
          id: 'hub',                                    // 必填：右键显隐按此 id 持久化，缺了会存成 null 被过滤
          variant: 'menu',                              // → 核心 DropdownMenu
          label: ti18n('statusbar.label'),
          icon: jsx(icons.Palette, { className: 'size-3.5' }),
          title: ti18n('statusbar.title'),
          menuAlign: 'end',
          menuContent: jsx(AppearancePanel, {}),
          menuClassName: 'w-auto border-(--ui-stroke-secondary) p-0',
          toggleLabel: ti18n('statusbar.toggleLabel')
        }
      })
      ctx.register(statusbarData())

      let lastStatusbarLang = document.documentElement.lang
      unsubLang = subRootAttr('lang', () => {
        const lang = document.documentElement.lang
        if (!lang || lang === lastStatusbarLang) return
        lastStatusbarLang = lang
        ctx.register(statusbarData())
      })
    } catch (e) {
      host.notify({ kind: 'error', message: ti18n('notify.failed') + (e && e.message) })
    }
  }
}
