# 07_WebUI — 可编辑的本地工作台

> 版本：v0.2.0（全领域结构化）｜ 更新：2026-12-25
>
> 定位：**用户与 Agent 共同的本地界面**。数据以结构化 JSON 存在后台（`store/`），前台直接编辑；保存后自动生成 Markdown 镜像、首页快照与 Agent 摘要。

## 1. 怎么打开

| 方式 | 效果 | 说明 |
|---|---|---|
| 双击 `start.cmd` | **可编辑**（推荐） | 启动 Python 标准库本地服务；只监听 `127.0.0.1:8765`；自动打开浏览器；关闭窗口或 `Ctrl+C` 即停止 |
| 终端 `python server.py [--port 8765] [--no-browser]` | **可编辑** | 需要本机 Python 3.10+；无第三方依赖 |
| 双击 `index.html` 或 `domains/*.html` | **只读快照** | 不启服务时用 `data.js` 里的 `records` 渲染；页面顶部提示只读，不显示编辑按钮 |

- 运行环境：Python 3.13（仅 `http.server`、`json`、`pathlib` 等标准库）；无 Node 依赖、无 pip 安装、无 CDN、无远程字体。
- 服务只绑定 `127.0.0.1`，不监听公网、不上传数据。静态服务白名单仅限 `index.html`、`domains/`、`assets/`，`store/`、`backups/`、`server.py` 不对外暴露。

## 2. 数据流（JSON 为事实源）

```text
你在 domains/*.html 里编辑（模态表单 / 勾选 / 收件箱快速写入）
        │  PUT /api/domains/<id>  { data, baseRev }
        ▼
07_WebUI/server.py
  校验 schema → 比对 baseRev（防覆盖 Agent 并发修改）→ 备份到 backups/
        │
        ├─▶ 写 store/<id>.json           ← 事实源（Agent 直接读写）
        ├─▶ 生成 19 份 Markdown 镜像      ← 00_收件箱.md、02_学业/*.md、04_生活/*.md、05_复盘/*/*.md …
        ├─▶ 生成 07_WebUI/data.js         ← 首页快照 + 离线只读用 records
        ├─▶ 生成 store/agent-context.json ← 给 AI 的精简结构化摘要
        └─▶ 追加 store/changes.jsonl      ← 保存审计日志
```

- **事实源**：`07_WebUI/store/<domain>.json`（另含 `meta.json`）。Markdown 文件是自动生成的镜像，直接手改会在下次保存时被覆盖。
- **Agent 推荐读取**：先读 `store/agent-context.json`（摘要），需要细节再读对应 `store/<domain>.json`；`data.js` 只是给页面/离线快照用。
- **用户在页面的编辑视为用户确认**：Agent 不必再追问“要不要保存”，但目标、规则类变更仍按 `Agent.md` 记入变更日志或 `memory.md`。
- **并发保护**：页面加载时记录 `rev`（文件内容指纹）。保存时若 `store` 已被 Agent 或其他页面改过，服务返回 `409` 并拒绝覆盖；前台自动切换到最新版本并提示重新编辑，不会静默丢失任何一方修改。Agent 直接写 JSON 后建议调用 `POST /api/regenerate` 同步镜像。

## 3. 文件

| 文件 / 目录 | 作用 |
|---|---|
| `server.py` | 本地服务：静态托管 + REST API + schema 校验 + 备份 + 生成器（Markdown / data.js / agent-context） |
| `seed.py` | 初始结构化数据（仅当 `store/` 不存在时写入，2026-12-25 快照） |
| `start.cmd` | Windows 双击启动入口 |
| `store/*.json` | **事实源**：19 个领域文件 + `meta.json`；生成物 `agent-context.json`、`changes.jsonl` |
| `backups/<时间戳>/<domain>.json` | 每次保存前的自动备份，保留最近 40 次 |
| `domains/*.html` | 19 个入口页面壳（样式 + 翻页 + 脚本入口），内容由 `assets/views.js` / `views2.js` / `views3.js` 渲染 |
| `assets/app.js` | 读取 `/api/state`、离线回退、保存、409 冲突处理、通用表单弹窗、增删改与嵌套子集合事件委托 |
| `assets/views.js` / `views2.js` / `views3.js` | 19 个领域的视图与字段 schema（各页可编辑字段、默认值、自定义动作、嵌套子集合） |
| `assets/ui.css` | 5 套主题变量 + 组件 + 编辑层样式（弹窗、编辑按钮、状态条） |
| `assets/ui.js` | 主题切换（`Alt+T`）、复制、轻提示 |
| `index.html` + `data.js` | 首页（今日驾驶舱）；`data.js` 由服务自动生成，含 19 个入口与 `records` |
| `README.md` | 本说明 |

## 4. 每个页面能编辑什么

所有编辑入口仅在线（本地服务）模式出现；每个页面顶部有状态条显示连接状态与上次保存时间。

| 页面 | 页面内可编辑内容 |
|---|---|
| 收件箱 | 快速记录直接写入；新增/编辑/删除待分拣与已处理；一键“移到已处理” |
| 课程表 | 点击周视图课程卡片直接编辑；新增/编辑/删除课程、备注课程、固定日程、临时变更；周视图/列表切换 |
| 作业清单 | 新增/编辑/删除作业；“完成并归档”一键移入归档；归档区“撤回到待办”一键恢复（原归档日期与结果写入备注）；编辑/删除归档；截止 D-3 自动统计 |
| 考试安排 | 新增/编辑/删除考试；勾选/编辑/删除物品清单；考后复盘增删改；编辑学期与校区 |
| 复习计划 | 队列项增删改（掌握度 0–5、下次复习、状态）；疑难清单与复习日志增删改 |
| 学期目标 | 关键词 / 学期 / 底线（弹窗）；G01–G03、H01–H02 逐项编辑（不增删位）；调整记录增删改 |
| 目标进度 | 5 个目标位进度环（百分比可留空）、里程碑、证据、周度流水增删改 |
| 阅读清单 | 书单增删改（状态、进度、评分）；阅读卡片增删改 |
| 灵感库 | 灵感增删改（类型/状态/复盘）；灵感偏好；灵感复盘 |
| 作息 | 目标作息与睡前时间；起床场景增删改；点击周一至周日卡片编辑映射；固定锚点、周汇总、调整记录 |
| 运动 | 目标与限制；运动日志、周汇总、最小启动与备用方案增删改 |
| 饮食 | 原则与条件（过敏/忌口高亮）；饮食记录、周汇总、备餐点子增删改 |
| 财务 | 周期预算与结转、分类信封余额（含静默）、每日额度与 80%/100% 预警、分摊成本与订阅展开、筛选搜索、SVG 图表、月度总览与结算、明细 CSV 导出、Budget-terminal CSV 导入转换器；金额与周期数字校验 |
| 社交 | 节奏与原则；社交记录、联系人清单增删改 |
| 家务 | 固定循环家务（含下次到期日，7 天内进入首页截止雷达）、临时家务、周家务清单增删改；一键完成并顺延 |
| 情绪 | 情绪记录、恢复办法、支持清单、周汇总增删改；强度/精力数字校验 |
| 每日记录 | 按日期新增/编辑/删除日卡；日卡内「今日三件事」「时间块与实际」子列表增删改；状态、关键词、生活摘要、收尾四段编辑 |
| 周复盘 | 按周新增/编辑/删除复盘；内部目标、指标、保留、问题、尝试、预算子列表增删改 |
| 月复盘 | 按月份新增/编辑/删除复盘；内部目标、指标、保留、问题、尝试、预算子列表增删改 |

- 日/周/月复盘按日期或月份生成独立的 Markdown 镜像文件，不覆盖 `_模板.md` 与手工 Markdown。
- 表单：`Ctrl+Enter` 或单行输入 `Enter` 提交，`Esc` / 点击遮罩取消；必填校验与数字校验在前端与后端各做一次。
- 所有勾选、弹窗保存都会立即 PUT 到本地服务并生成镜像；不写 `localStorage`、不联网。

## 5. store 目录与字段

| 文件 | 顶层字段 |
|---|---|
| `meta.json` | `version / date / weekday / dayState / keyword / reminderEnabled / reminderConfig / onboarding / baseline / today / reminders / prompts / rules / links / domainCatalog`（首页配置与 19 个入口目录） |
| `inbox.json` | `items[]`（`id/date/text/type/suggested/status`）、`archived[]`（`id/processedDate/text/target/result`）、`retentionDays` |
| `schedule.json` | `term / major / source / printWeek / updatedAt / todayDay`、`sections[]`、`courses[]`（`id/name/teacher/teacherShort/day/slot/span/start/end/weeks/location/short/note/tone`）、`noteCourses[]`、`fixedEvents[]`、`changes[]`、`openQuestions[]` |
| `homework.json` | `items[]`（`id/course/task/due/estimate/nextStep/priority/status/note`）、`archive[]` |
| `exams.json` | `term / campus / updatedAt`、`items[]`（`id/course/code/date/weekday/start/end/location/seat/teacher/status/note`）、`checklist[]`、`reviews[]`、`openQuestions[]` |
| `review.json` | `updatedAt`、`items[]`（`id/course/topic/examRef/examDate/examTime/location/mastery/lastReview/nextReview/d14/method/duration/status`）、`stuck[]`、`logs[]` |
| `goals.json` | `term / range / keywords[] / floor`、`core[]`（G01–G03）、`habits[]`（H01–H02）、`adjustments[]` |
| `progress.json` | `board[]`（`id/kind/title/milestone/percent/evidence/updated`）、`weekly[]`、`milestones[]` |
| `reading.json` | `books[]`、`cards[]` |
| `ideas.json` | `items[]`、`reviews[]`、`preferences{effective/dislike/budget/lowEnergy}` |
| `sleep.json` | `target{wakeScenarios[], bedWeekday, bedWeekend, preSleepWeekday, preSleepWeekend, sleepTime, nap, caffeine, latestStudy}`、`wakeMap[]`、`anchors[]`、`weekly[]`、`adjustments[]` |
| `exercise.json` | `goal{weekly/likes/dislikes/limits/places}`、`logs[]`、`weekly[]`、`starter{minimal/rainy}` |
| `diet.json` | `conditions{principle/allergies/dining/kitchen/budget}`、`logs[]`、`weekly[]`、`ideas[]` |
| `finance.json` | `updatedAt`、`settings{periodMode/monthStart/periodDays/periodAnchor/budget/dailyLimit/alertWarn/alertOver}`、`monthly[]`、`categories[]`（含 `silent`）、`transactions[]`（含 `amortDays/amortTotal/amortStart/created`）、`subscriptions[]`（含 `category/startDate/duration/split`）、`settlements[]` |
| `social.json` | `rhythm`、`logs[]`、`contacts[]` |
| `chores.json` | `recurring[]`（含 `nextDue`）、`oneoffs[]`、`weekly[]` |
| `mood.json` | `checkins[]`、`recovery[]`、`support[]`、`weekly[]` |
| `daily.json` | `days[]`（每份含 `date/status/keyword/top3[]/blocks[]/summary{}/closing{}`） |
| `weekly.json` | `items[]`（每份含 `weekStart/…/goals[]/metrics[]/keep[]/problems[]/tries[]/budget[]`） |
| `monthly.json` | `items[]`（每份含 `month/…/goals[]/metrics[]/keep[]/problems[]/tries[]/budget[]`） |

- 后端 `SCHEMA` 严格校验：顶层键必须完全一致（缺字段或未知字段都返回 400）；集合元素必须含声明的键；支持点分路径校验嵌套子集合（如 `daily.days.summary`、`weekly.items.goals`）；`schedule.courses[].slot` 限 1–5，金额/预算/强度/精力等数字字段做数值校验。新增字段需同时改 `server.py` 的 `SCHEMA/ITEM_KEYS/OBJECT_KEYS`、`seed.py` 与 `views*.js` 的字段 schema。
- `seed.py` 只在文件缺失时写入，不会覆盖已有数据。
- `meta.json` 目前由首页/Agent 维护，页面不提供编辑入口；改它后可重启服务或调 `POST /api/regenerate`。

## 6. API（仅 `127.0.0.1`）

| 方法与路径 | 说明 |
|---|---|
| `GET /api/health` | 服务状态与版本 |
| `GET /api/state` | `{meta, domains, revisions}` 全量状态；页面启动用 |
| `GET /api/domains/<id>` | `{data, rev}` 单个领域 |
| `PUT /api/domains/<id>` | 请求体 `{data, baseRev?}`；校验 → 冲突检测 → 备份 → 写入 → 重新生成；成功返回 `{data, rev, backup, generated[]}`；冲突 `409 {conflict:true}`；校验失败 `400` |
| `POST /api/regenerate` | 不改数据，仅按 `store` 重新生成 Markdown / `data.js` / `agent-context.json`（Agent 直接改 JSON 后调用） |
| `GET /api/context` | 读取 `store/agent-context.json` |
| `GET /api/mirror/<id>`、`/api/mirror/readme` | 只读查看自动生成的 Markdown 镜像或本说明（页脚链接用）；日/周/月复盘支持 `?file=<文件名>` 指定动态镜像 |

- Agent 直接写 `store/<id>.json` 时，须先读取该文件并**保留未改动的字段**（整文件覆盖式写入前请备份），写后调用 `POST /api/regenerate`；页面下次保存会用 `baseRev` 检测到变化并拒绝覆盖旧版本。
- 请求体上限 2 MB；只接受 JSON；API 响应 `Cache-Control: no-store`。

## 7. 隐私与边界

- 仅本机回环访问，无账号、无云同步、无第三方脚本、无外部字体/图片/CDN。
- 19 个领域全部为结构化可编辑页面；`store/agent-context.json` 对财务、社交、情绪只保留计数，不写入金额、社交细节或情绪明细，需要细节时按最小必要原则单独读取对应 `store/<domain>.json`。
- `backups/` 与 `store/` 都在本文件夹内；备份保留最近 40 次，可手动复制整个文件夹迁移。
- 当前限制：单用户、无登录鉴权（仅绑定回环地址）；以整个领域为单位提交，页面没有撤销栈（备份可恢复）；`meta.json` 无页面编辑入口。

## 8. 后续演进

1. ~~首页 `index.html` 实时读取 `/api/state`~~（已实现：首页与领域页均接入 `assets/live.js`；首页每 15 秒静默同步 `/api/state`，日期、今日日卡、截止雷达、领域摘要与时间块状态按真实时间自动重算）。
2. 备份恢复 / 版本历史界面；归档与迁移工具。
3. 服务改为随用随启的桌面快捷方式或用户级计划任务（需先确认，不默认自启）。
