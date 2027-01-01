import * as React from "react"
import { useQuery } from "@tanstack/react-query"
import { Pause, Play, RefreshCcw } from "lucide-react"

import { request } from "@/lib/api"
import { uiText, useLanguage } from "@/lib/language"
import { formatBytes } from "@/lib/utils"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table"

type Maybe = number | null
type RequestStats = {
  route?: string
  count: number
  errors: number
  p50Ms: Maybe
  p95Ms: Maybe
}
type TaskStats = {
  running: number
  runs: number
  failures: number
  processed: number
  lastDurationMs: Maybe
  lastSuccess: string | null
}
type Sample = {
  at: string
  windowSeconds: Maybe
  uptimeSeconds: number
  os: {
    processRSSBytes: Maybe
    cpuPercentOneCore: Maybe
    cgroupCPUQuotaCores: Maybe
    cgroupCPUPercentOneCore: Maybe
    cgroupMemoryBytes: Maybe
    cgroupMemoryLimitBytes: Maybe
    diskUsedBytes: Maybe
    diskTotalBytes: Maybe
    diskAvailableBytes: Maybe
  }
  runtime: {
    goroutines: number
    heapInUseBytes: number
    heapReservedBytes: number
    heapReleasedBytes: number
    allocationBytesPerSecond: Maybe
    gcCycles: Maybe
    gcPauseMs: Maybe
  }
  db: {
    open: number
    inUse: number
    idle: number
    maxOpen: number
    waitCount: Maybe
    waitMs: Maybe
    slowCalls: Maybe
  }
  requests: RequestStats
  queue: { pending: number; oldestAgeSeconds: Maybe } | null
  maildirEnabled: boolean
  imapEnabled: boolean
  queueEnabled: boolean
  tasks: Record<string, TaskStats | undefined>
}
type Monitor = {
  enabled: boolean
  intervalSeconds: number
  retentionSeconds: number
  slowSQLThresholdMs: number
  stale: boolean
  latest: Sample | null
  history: Sample[]
  routes: RequestStats[]
}

function Metric({ label, value }: { label: string; value: string }) {
  return (
    <div className="min-w-0 rounded-md border p-3">
      <dt className="text-sm text-muted-foreground">{label}</dt>
      <dd className="mt-1 break-words font-medium tabular-nums">{value}</dd>
    </div>
  )
}

function MetricsCard({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <Card>
      <CardHeader>
        <CardTitle>{title}</CardTitle>
      </CardHeader>
      <CardContent>
        <dl className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3">{children}</dl>
      </CardContent>
    </Card>
  )
}

function Trend({
  label,
  samples,
  value,
  format,
}: {
  label: string
  samples: Sample[]
  value: (sample: Sample) => Maybe
  format: (v: Maybe) => string
}) {
  const series = samples.map(value)
  const known = series.filter((v): v is number => v !== null)
  const max = Math.max(1, ...known)
  const first = Date.parse(samples[0]?.at ?? "")
  const duration = Math.max(1, Date.parse(samples[samples.length - 1]?.at ?? "") - first)
  const segments: string[][] = []
  let segment: string[] = []
  const points: [number, number][] = []
  for (const [index, v] of series.entries()) {
    if (v === null) {
      if (segment.length) segments.push(segment)
      segment = []
      continue
    }
    const point: [number, number] = [
      4 + (312 * (Date.parse(samples[index].at) - first)) / duration,
      74 - (68 * v) / max,
    ]
    points.push(point)
    segment.push(point.join(","))
  }
  if (segment.length) segments.push(segment)
  return (
    <div className="min-w-0 rounded-md border p-3">
      <div className="flex flex-wrap justify-between gap-2 text-sm">
        <span>{label}</span>
        <span className="font-medium tabular-nums">
          {format(series[series.length - 1] ?? null)}
        </span>
      </div>
      {known.length ? (
        <svg
          className="mt-2 h-24 w-full text-foreground"
          viewBox="0 0 320 80"
          preserveAspectRatio="none"
          aria-hidden
        >
          <path d="M4 74 H316 M4 6 H316" className="stroke-border" fill="none" />
          {segments.map((line, index) => (
            <polyline
              key={index}
              points={line.join(" ")}
              className="stroke-current"
              fill="none"
              strokeWidth={1.5}
              vectorEffect="non-scaling-stroke"
            />
          ))}
          {points.map(([x, y], index) => (
            <circle key={index} cx={x} cy={y} r={1.5} fill="currentColor" />
          ))}
        </svg>
      ) : (
        <div className="mt-2 flex h-24 items-center text-sm text-muted-foreground">
          {uiText("暂无采样数据")}
        </div>
      )}
      <div className="mt-2 flex flex-wrap justify-between gap-2 text-xs text-muted-foreground">
        <span>
          {uiText("有效样本")} {known.length}
        </span>
        {known.length > 0 && (
          <span>
            {uiText("最大值")} {format(Math.max(...known))}
          </span>
        )}
      </div>
    </div>
  )
}

const taskNames = [
  ["sendQueue", "投递尝试"],
  ["maildirIncremental", "Maildir 增量扫描"],
  ["maildirFull", "Maildir 完整扫描"],
  ["externalIMAP", "外部 IMAP 同步"],
] as const

export function AdminResourceMonitor({ userId }: { userId: string }) {
  const [language] = useLanguage()
  const [paused, setPaused] = React.useState(false)
  const [range, setRange] = React.useState("15")
  const query = useQuery({
    queryKey: ["admin", "monitoring", userId],
    queryFn: ({ signal }) =>
      request<Monitor>("/api/admin/monitoring", { signal, cache: "no-store" }),
    retry: false,
    gcTime: 0,
    refetchOnWindowFocus: !paused,
    refetchInterval: paused ? false : 30_000,
    refetchIntervalInBackground: false,
  })
  const data = query.isError ? undefined : query.data
  const latest = data?.latest
  const number = (v: Maybe, digits = 1) =>
    v === null
      ? uiText("不可用")
      : new Intl.NumberFormat(language, { maximumFractionDigits: digits }).format(v)
  const numberWithUnit = (v: Maybe, unit: string) =>
    v === null ? uiText("不可用") : `${number(v)} ${unit}`
  const bytes = (v: Maybe) => (v === null ? uiText("不可用") : formatBytes(v))
  const date = (value: string | null) =>
    value
      ? new Intl.DateTimeFormat(language, { dateStyle: "short", timeStyle: "medium" }).format(
          new Date(value)
        )
      : uiText("暂无采样数据")
  const history =
    latest && data
      ? data.history.filter(
          (sample) => Date.parse(sample.at) >= Date.parse(latest.at) - Number(range) * 60_000
        )
      : []
  const [localStale, setLocalStale] = React.useState(false)
  const sampleAt = latest?.at
  const intervalSeconds = data?.intervalSeconds ?? 30
  React.useEffect(() => {
    if (!sampleAt) {
      setLocalStale(false)
      return
    }
    const untilStale = Date.parse(sampleAt) + 2 * intervalSeconds * 1000 - Date.now()
    setLocalStale(untilStale <= 0)
    if (untilStale <= 0) return
    const timer = window.setTimeout(() => setLocalStale(true), untilStale)
    return () => window.clearTimeout(timer)
  }, [sampleAt, intervalSeconds])
  const old = localStale
  const active = (kind: (typeof taskNames)[number][0], sample: Sample) =>
    kind === "sendQueue"
      ? sample.queueEnabled
      : kind === "externalIMAP"
        ? sample.imapEnabled
        : sample.maildirEnabled

  return (
    <div className="space-y-4" data-lanqin-i18n-ignore>
      <div className="flex flex-wrap items-center gap-2">
        <Select value={range} onValueChange={setRange}>
          <SelectTrigger className="w-40" aria-label={uiText("监控时间范围")}>
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="5">{uiText("最近 5 分钟")}</SelectItem>
            <SelectItem value="15">{uiText("最近 15 分钟")}</SelectItem>
            <SelectItem value="60">{uiText("最近 60 分钟")}</SelectItem>
          </SelectContent>
        </Select>
        <Button
          variant="outline"
          onClick={() => setPaused((value) => !value)}
          aria-pressed={paused}
        >
          {paused ? <Play aria-hidden /> : <Pause aria-hidden />}
          {uiText(paused ? "恢复自动刷新" : "暂停自动刷新")}
        </Button>
        <Button variant="outline" disabled={query.isFetching} onClick={() => void query.refetch()}>
          <RefreshCcw aria-hidden /> {uiText("刷新")}
        </Button>
        {data && (
          <Badge variant="outline">
            {uiText("采样间隔")} {data.intervalSeconds} s
          </Badge>
        )}
        {latest && (
          <Badge variant={data?.stale || old ? "destructive" : "secondary"}>
            {uiText(data?.stale || old ? "采样数据过期" : "最近采样")} {date(latest.at)}
          </Badge>
        )}
        {paused && <Badge variant="outline">{uiText("自动刷新已暂停")}</Badge>}
      </div>

      {query.isPending && <p role="status">{uiText("正在加载监控数据")}</p>}
      {query.isError && (
        <p role="alert" className="text-destructive">
          {uiText("监控数据加载失败，请刷新重试。")}
        </p>
      )}
      {data && !data.enabled && <p role="status">{uiText("资源监控未启用")}</p>}
      {data?.enabled && !latest && <p role="status">{uiText("暂无采样数据")}</p>}

      {data && latest && (
        <>
          <MetricsCard title={uiText("API 进程与数据卷")}>
            <Metric
              label={uiText("API CPU（单核 100%）")}
              value={numberWithUnit(latest.os.cpuPercentOneCore, "%")}
            />
            <Metric label={uiText("API 常驻内存")} value={bytes(latest.os.processRSSBytes)} />
            <Metric
              label={uiText("当前 cgroup CPU（单核 100%）")}
              value={numberWithUnit(latest.os.cgroupCPUPercentOneCore, "%")}
            />
            <Metric
              label={uiText("当前 cgroup CPU 配额（核）")}
              value={number(latest.os.cgroupCPUQuotaCores)}
            />
            <Metric label={uiText("当前 cgroup 内存")} value={bytes(latest.os.cgroupMemoryBytes)} />
            <Metric
              label={uiText("当前 cgroup 内存上限")}
              value={bytes(latest.os.cgroupMemoryLimitBytes)}
            />
            <Metric label={uiText("数据卷已用空间")} value={bytes(latest.os.diskUsedBytes)} />
            <Metric label={uiText("数据卷总空间")} value={bytes(latest.os.diskTotalBytes)} />
            <Metric label={uiText("数据卷可用空间")} value={bytes(latest.os.diskAvailableBytes)} />
            <Metric
              label={uiText("API 服务运行时间")}
              value={numberWithUnit(latest.uptimeSeconds, "s")}
            />
          </MetricsCard>

          <MetricsCard title={uiText("Go 运行时")}>
            <Metric label={uiText("Goroutine 数")} value={number(latest.runtime.goroutines, 0)} />
            <Metric label={uiText("堆在用内存")} value={bytes(latest.runtime.heapInUseBytes)} />
            <Metric label={uiText("堆保留内存")} value={bytes(latest.runtime.heapReservedBytes)} />
            <Metric
              label={uiText("堆已归还内存")}
              value={bytes(latest.runtime.heapReleasedBytes)}
            />
            <Metric
              label={uiText("内存分配速率")}
              value={
                latest.runtime.allocationBytesPerSecond === null
                  ? uiText("不可用")
                  : `${bytes(latest.runtime.allocationBytesPerSecond)}/s`
              }
            />
            <Metric label={uiText("窗口内 GC 次数")} value={number(latest.runtime.gcCycles, 0)} />
            <Metric
              label={uiText("窗口内 GC 暂停总耗时")}
              value={numberWithUnit(latest.runtime.gcPauseMs, "ms")}
            />
          </MetricsCard>

          <MetricsCard title={uiText("数据库与接口")}>
            <Metric
              label={uiText("连接池在用 / 空闲 / 上限")}
              value={`${latest.db.inUse} / ${latest.db.idle} / ${latest.db.maxOpen || uiText("不限")}`}
            />
            <Metric label={uiText("窗口内数据库等待次数")} value={number(latest.db.waitCount, 0)} />
            <Metric
              label={uiText("窗口内数据库等待总耗时")}
              value={numberWithUnit(latest.db.waitMs, "ms")}
            />
            <Metric
              label={uiText("窗口内慢 SQL 调用次数")}
              value={`${number(latest.db.slowCalls, 0)} (≥ ${data.slowSQLThresholdMs} ms)`}
            />
            <Metric label={uiText("窗口内请求数")} value={number(latest.requests.count, 0)} />
            <Metric
              label={uiText("窗口内 HTTP 错误率（4xx / 5xx）")}
              value={numberWithUnit(
                latest.requests.count
                  ? (latest.requests.errors / latest.requests.count) * 100
                  : null,
                "%"
              )}
            />
            <Metric
              label={uiText("P50 延迟分桶上界")}
              value={numberWithUnit(latest.requests.p50Ms, "ms")}
            />
            <Metric
              label={uiText("P95 延迟分桶上界")}
              value={numberWithUnit(latest.requests.p95Ms, "ms")}
            />
            <Metric label={uiText("统计窗口")} value={numberWithUnit(latest.windowSeconds, "s")} />
          </MetricsCard>

          <MetricsCard title={uiText("邮件任务")}>
            <Metric
              label={uiText("待处理投递任务")}
              value={
                latest.queueEnabled ? number(latest.queue?.pending ?? null, 0) : uiText("未启用")
              }
            />
            <Metric
              label={uiText("最老待处理投递等待时间")}
              value={
                latest.queueEnabled
                  ? numberWithUnit(latest.queue?.oldestAgeSeconds ?? null, "s")
                  : uiText("未启用")
              }
            />
            <Metric
              label={uiText("窗口内成功投递数")}
              value={(() => {
                const last = latest.tasks.sendQueue?.processed ?? 0
                const before =
                  data.history[data.history.length - 2]?.tasks.sendQueue?.processed ?? 0
                return latest.queueEnabled
                  ? number(
                      latest.windowSeconds !== null && last >= before ? last - before : null,
                      0
                    )
                  : uiText("未启用")
              })()}
            />
          </MetricsCard>

          <Card>
            <CardHeader>
              <CardTitle>{uiText("邮件任务明细（进程启动后累计）")}</CardTitle>
            </CardHeader>
            <CardContent className="overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    {[
                      "任务",
                      "运行中数量",
                      "累计次数",
                      "累计失败次数",
                      "累计处理邮件",
                      "最近耗时",
                      "最近成功时间",
                    ].map((key) => (
                      <TableHead key={key}>{uiText(key)}</TableHead>
                    ))}
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {taskNames.map(([kind, label]) => {
                    const task = latest.tasks[kind]
                    const enabled = active(kind, latest)
                    return (
                      <TableRow key={kind}>
                        <TableCell>{uiText(label)}</TableCell>
                        <TableCell>
                          {enabled ? number(task?.running ?? 0, 0) : uiText("未启用")}
                        </TableCell>
                        <TableCell>{enabled ? number(task?.runs ?? 0, 0) : "—"}</TableCell>
                        <TableCell>{enabled ? number(task?.failures ?? 0, 0) : "—"}</TableCell>
                        <TableCell>{enabled ? number(task?.processed ?? 0, 0) : "—"}</TableCell>
                        <TableCell>
                          {enabled ? numberWithUnit(task?.lastDurationMs ?? null, "ms") : "—"}
                        </TableCell>
                        <TableCell>{enabled ? date(task?.lastSuccess ?? null) : "—"}</TableCell>
                      </TableRow>
                    )
                  })}
                </TableBody>
              </Table>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>{uiText("资源趋势（内存历史）")}</CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3">
                <Trend
                  label={uiText("API CPU（单核 100%）")}
                  samples={history}
                  value={(s) => s.os.cpuPercentOneCore}
                  format={(v) => numberWithUnit(v, "%")}
                />
                <Trend
                  label={uiText("API 常驻内存")}
                  samples={history}
                  value={(s) => s.os.processRSSBytes}
                  format={bytes}
                />
                <Trend
                  label={uiText("窗口内数据库等待总耗时")}
                  samples={history}
                  value={(s) => s.db.waitMs}
                  format={(v) => numberWithUnit(v, "ms")}
                />
                <Trend
                  label={uiText("窗口内请求数")}
                  samples={history}
                  value={(s) => s.requests.count}
                  format={(v) => number(v, 0)}
                />
                <Trend
                  label={uiText("待处理投递任务")}
                  samples={history}
                  value={(s) => s.queue?.pending ?? null}
                  format={(v) => number(v, 0)}
                />
                <Trend
                  label={uiText("堆在用内存")}
                  samples={history}
                  value={(s) => s.runtime.heapInUseBytes}
                  format={bytes}
                />
              </div>
              <div className="max-h-64 overflow-auto">
                <Table>
                  <TableHeader>
                    <TableRow>
                      {[
                        "采样时间",
                        "API CPU（单核 100%）",
                        "API 常驻内存",
                        "窗口内请求数",
                        "窗口内数据库等待总耗时",
                        "待处理投递任务",
                      ].map((key) => (
                        <TableHead key={key}>{uiText(key)}</TableHead>
                      ))}
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {[...history].reverse().map((s) => (
                      <TableRow key={s.at}>
                        <TableCell>{date(s.at)}</TableCell>
                        <TableCell>{numberWithUnit(s.os.cpuPercentOneCore, "%")}</TableCell>
                        <TableCell>{bytes(s.os.processRSSBytes)}</TableCell>
                        <TableCell>{number(s.requests.count, 0)}</TableCell>
                        <TableCell>{numberWithUnit(s.db.waitMs, "ms")}</TableCell>
                        <TableCell>{number(s.queue?.pending ?? null, 0)}</TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
              <Badge variant="outline">{uiText("重启后清空历史")}</Badge>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>{uiText("接口路由（最近窗口）")}</CardTitle>
            </CardHeader>
            <CardContent className="overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    {[
                      "路由模板",
                      "窗口内请求数",
                      "窗口内 HTTP 错误率（4xx / 5xx）",
                      "P50 延迟分桶上界",
                      "P95 延迟分桶上界",
                    ].map((key) => (
                      <TableHead key={key}>{uiText(key)}</TableHead>
                    ))}
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {data.routes.map((route) => (
                    <TableRow key={route.route}>
                      <TableCell className="break-all font-mono text-xs">
                        {route.route === "other"
                          ? uiText("其他路由")
                          : route.route === "unmatched"
                            ? uiText("未匹配路由及非 API 请求")
                            : route.route}
                      </TableCell>
                      <TableCell>{number(route.count, 0)}</TableCell>
                      <TableCell>
                        {numberWithUnit(
                          route.count ? (route.errors / route.count) * 100 : null,
                          "%"
                        )}
                      </TableCell>
                      <TableCell>{numberWithUnit(route.p50Ms, "ms")}</TableCell>
                      <TableCell>{numberWithUnit(route.p95Ms, "ms")}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
              {data.routes.length === 0 && (
                <p role="status" className="p-3 text-muted-foreground">
                  {uiText("暂无采样数据")}
                </p>
              )}
            </CardContent>
          </Card>
        </>
      )}
    </div>
  )
}
