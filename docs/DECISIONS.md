# 技术决策

面向 AI agent 和维护者的长期决策记录。当某个选择需要指导后续工作时，补充到这里。

## D001 - Local-First 运行时

决策：应用保持 local-first。本地状态和偏好先渲染，认证后再异步进行云同步。

原因：用户应能在未登录、网络不可用或未配置 Supabase 的情况下使用 PWA。云同步提升跨设备能力，但不能阻塞核心产品。

影响：

- `AppState`、估值序列和关键偏好必须可从本地读取。
- Supabase 冲突必须在本地渲染后解决。
- 清理流程必须针对应用自有 key，不能清空全部浏览器存储。

## D002 - 集中刷新流程

决策：基金刷新由 `src/components/app-provider.tsx` 统一协调，刷新间隔由 `state.refreshMs` 驱动。

原因：页面级轮询会造成数据不一致、耗电和难以排查的刷新竞态。

影响：

- 页面应消费状态并调用共享刷新动作，而不是创建独立定时器。
- 新增数据刷新行为必须遵守 `src/lib/fund-api.ts` 中的数据源限流和超时规则。
- 估值缓存命中时跳过排队，官方净值与批量估值源查询并行。同轮结果分批合并到持仓和估值序列，历史预热让位于当前报价。

## D003 - 业务时间统一走 `time.ts`

决策：业务时间、交易时间和展示日期语义必须集中在 `src/lib/time.ts`。

原因：持仓收益、持有天数、官方净值确认和市场状态都依赖一致的时区处理。

影响：

- 避免在业务逻辑中直接使用裸日期 API。
- 缺少时间辅助方法时，应补充到 `time.ts`，不要在页面中复制逻辑。

## D004 - 官方净值稳定性

决策：当某基金已经到达预期最新官方净值日后，刷新不应因数据源失败或回退降级把它回滚到更旧的官方数据。

原因：官方确认后持仓汇总应保持稳定，盘中估值仍可继续更新。

影响：

- 保持 `officialConfirmedAt` 和 `officialConfirmedForDate` 语义。
- 修改官方抓取回退链路时，必须验证持仓展示和汇总。

## D005 - 偏好与核心业务数据分离

决策：UI 偏好属于应用自有偏好存储和选定同步 payload，不直接混入核心基金/交易实体。

原因：列显隐、列顺序、行情自选指数和未来行顺序描述的是展示方式，不是业务事实。

影响：

- 长期 UI 偏好持久化到 `localStorage`。
- 会话级视图状态持久化到 `sessionStorage`。
- 需要进入云同步的偏好使用 `src/lib/user-preferences.ts`。

## D006 - 持仓表格重构路径

决策：持仓表格应按小步、保持行为不变的方式重构。

原因：当前表格混合了承载密度很高的持仓计算、sticky 布局、列显隐/顺序持久化、滚动恢复、行导航和金融展示语义。

已接受路径：

1. 先把 `src/app/portfolio/page.tsx` 中当前内联表格渲染提取到独立组件，不改变行为。
2. 提取稳定后，再引入本地 `shadcn/ui` 风格 table primitive。
3. 使用现有 CSS 策略保持 sticky 表头和 sticky 首列行为。
4. 基金排序由独立路由 `/portfolio/reorder` 处理，具体见 D014。

约束：

- Sticky 表头和 sticky 首列单元格必须保持明确背景。
- 横向和纵向滚动保持在同一个 `overflow-auto` 容器中。手机单指滑动按起始方向锁轴，接近对角线时优先纵向，首列只允许上下浏览。纵向保留浏览器惯性，横向按松手前速度逐渐减速，再次触碰或到达边界时停止。

## D007 - Harness 文档结构

决策：面向 AI 的项目上下文拆分为 harness 结构：

- `AGENTS.md`：AI 入口规则和阅读顺序。
- `docs/SPEC.md`：产品与功能规格。
- `docs/ARCHITECTURE.md`：架构硬约束。
- `docs/DECISIONS.md`：长期技术决策。

原因：旧的单一 AI 指南混合了产品事实、实现规则和决策记录。拆分上下文可以减少 AI coding 会话中的歧义，并让长期决策更容易查找。

## D008 - Markdown 文档必须使用中文

决策：AI 生成或重构 Markdown 文档时，正文必须使用中文。

原因：项目文档主要面向中文协作语境，统一语言可以降低阅读成本，避免中英文混杂导致规则被遗漏。

约束：

- 专有名词、代码标识符、命令、路径、API 字段、库名和协议名可以保留英文。
- 新增或重构 `*.md` 时，应优先使用中文标题、中文段落和中文列表项。
- 如果引用外部英文资料，可保留原文链接或短语，但必须用中文解释其项目语义。

## D009 - 移动端页面与 shadcn Card

决策：主页面复用 `MobilePage`、`PageHeader` 和系统字体，以浅灰背景、深蓝标题、白色圆角卡片组织内容，统一处理顶部安全区、底部导航和单滚动区。交易历史按月分组，滚动时当前月份标题固定在筛选区下方，可随时折叠。卡片容器统一使用 `src/components/ui/card.tsx`（shadcn Card 组件），不再手写临时卡片样式。

原因：统一卡片模板可以保证圆角、边框、阴影和内边距策略在整个应用中一致，降低后续维护成本。

影响：

- 新增卡片类布局时，优先使用 `Card` / `CardHeader` / `CardContent` / `CardFooter` 等子组件。
- 外观差异通过 `className` 覆写，不另起裸 `div` 模拟卡片。
- 如有特殊需求需要独立卡片样式，须在 `DECISIONS.md` 中记录例外理由。

## D010 - 走势图复用 shadcn Chart 和 Recharts

决策：基金净值和指数折线图统一使用 `src/components/ui/series-chart.tsx`，基于 Recharts 3 的 `LineChart` 实现。基金净值图暂不显示持仓成本标注或成本线。`ReferenceLine` 用于指数区间 PE 中位数。净值图通过 `Tooltip` 查看报价，PE 图只在下方图例标注中位数。

面积图统一使用 `src/components/ui/area-chart.tsx`（基于 Recharts + shadcn Chart 封装），不再使用 `@ant-design/charts` 中的 `Area` 组件。

原因：统一图表组件可保证交互行为（tooltip、坐标轴、渐变填充）一致，同时复用 shadcn Chart 的深色模式与可访问性体系。Recharts 比 @ant-design/charts 更轻量、更易定制。

影响：

- 新增面积走势图时，引入 `AreaChart` 并传入 `data`、`color` 等 props。
- `data` 格式统一为 `{ label: string; value: number }[]`。
- 不再在业务页面中引入 `@ant-design/charts` 的 `Area`。

## D011 - 饼图统一使用 shadcn PieChart

决策：项目中饼图/环形图统一使用 `src/components/ui/pie-chart.tsx`（基于 Recharts + shadcn Chart 封装），不再使用 `@ant-design/charts` 的 `Pie` 组件。

原因：与面积走势图决策一致，统一图表组件可保证交互行为和色调体系一致。内置图例列表比 @ant-design/charts 的 legend 更适合移动端紧凑布局。

影响：

- 新增饼图时，引入 `PieChart` 并传入 `data`（`{ name: string; value: number }[]`）。
- 环形内径通过 `innerRadius`、`outerRadius` 控制，图例通过 `showLegend` 开关。
- 不再在业务页面中引入 `@ant-design/charts` 的 `Pie`。

## D012 - 基金级估值源配置进入核心状态

决策：每只基金的 `dataSource` 与 `autoSource` 进入核心 `FundSnapshot` 状态，并随本地持久化与云同步 payload 一起保存。

原因：上游估值链路已经不是单一 `fundgz` 回退模型，而是基金级别的多源选择：`fundgz`、新浪两种估值口径、QDII 特殊源，以及基于云端预计算结果的自动最佳源。仅把它当作 UI 偏好会导致跨设备、刷新和预览链路不一致。

影响：

- `src/lib/storage.ts` 必须对旧数据做兼容归一化，缺省回退到 `dataSource = 1`、`autoSource = false`。
- `src/lib/cloud-user-data.ts` 的 `coreState.funds` 需要同步 `code`、`name`、`dataSource`、`autoSource`。
- `src/lib/fund-api.ts` 在预览、添加和刷新基金时，应依据基金自身估值源配置决定实时估值抓取链路。
- `supabase/sql` 中需要配套 `gs_qdii`、`fund_best_source` 以及 `get_fund_best_source` RPC，供自动最佳源和 QDII 估值使用。

## D013 - 指数估值与基金估值分离

主导航第二项 `/market` 打开指数估值，原行情移至 `/market/quotes`，复用既有自选偏好。指数日线不参与持仓收益、交易结算和基金估值源选择。

`/api/market-monitor` 代理公开数据。Vercel 定时任务在北京时间每日 19:05 请求近期数据。页面按 `state.refreshMs` 检查是否跨过 19 点，打开或恢复时检查 12 小时有效期，支持手动刷新。日线增量回看两周，按日期覆盖。各序列独立存入 IndexedDB，失败保留旧值，不占用持仓存储配额，也不进入云同步或用户备份。Service Worker 不缓存该接口。

## D014 - 基金排序与搜索预览

持仓摘要和表格采用相同的通栏宽度，以页面背景留白分隔，避免卡片左右边距导致错位。排序页使用独立草稿，保存时仅按代码重排当前 `AppState.funds`，复用原有数据版本、备份与同步流程。行情刷新不覆盖草稿，用户取消不写入。列配置仍单独管理。

搜索结果附带的最近净值只用于展示。进入详情时沿用搜索快照和进行中或短期缓存的估值请求，官方报价、历史曲线与档案独立加载。搜索快照不写入持仓，不参与交易结算。

页面统一亮色。iOS 独立应用在已有顶部安全区绘制不透明固定背景，避免追加顶部间距或覆盖交互控件。
