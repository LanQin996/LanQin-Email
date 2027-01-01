package app

import (
	"context"
	"database/sql"
	"net/http"
	"runtime"
	"sort"
	"strings"
	"sync"
	"sync/atomic"
	"time"

	"github.com/go-chi/chi/v5"
	"github.com/go-chi/chi/v5/middleware"
)

const (
	monitorInterval     = 30 * time.Second
	monitorHistoryLimit = 120
	monitorRouteLimit   = 128
	monitorSlowSQL      = 200 * time.Millisecond
)

// The histogram has fixed storage, independent of request volume. Quantiles are
// bucket upper bounds (milliseconds), not exact latencies or averages.
var monitorLatencyBuckets = [...]float64{1, 5, 10, 25, 50, 100, 200, 500, 1000, 2000, 5000, 10000, 30000, 60000}

type requestHistogram struct {
	count, errors uint64
	buckets       [len(monitorLatencyBuckets) + 1]uint64
}

func (h *requestHistogram) observe(elapsed time.Duration, status int) {
	h.count++
	if status >= 400 {
		h.errors++
	}
	ms := float64(elapsed) / float64(time.Millisecond)
	h.buckets[sort.SearchFloat64s(monitorLatencyBuckets[:], ms)]++
}
func (h requestHistogram) quantile(fraction float64, min uint64) *float64 {
	if h.count < min {
		return nil
	}
	var n uint64
	for i, count := range h.buckets {
		n += count
		if float64(n) >= float64(h.count)*fraction {
			if i == len(monitorLatencyBuckets) {
				return nil
			} // no finite upper bound
			v := monitorLatencyBuckets[i]
			return &v
		}
	}
	return nil
}

type monitorRequestStats struct {
	Route  string   `json:"route,omitempty"`
	Count  uint64   `json:"count"`
	Errors uint64   `json:"errors"`
	P50Ms  *float64 `json:"p50Ms"`
	P95Ms  *float64 `json:"p95Ms"`
}

func (h requestHistogram) stats(route string) monitorRequestStats {
	return monitorRequestStats{Route: route, Count: h.count, Errors: h.errors, P50Ms: h.quantile(.5, 10), P95Ms: h.quantile(.95, 20)}
}

type monitorOS struct {
	ProcessRSSBytes *uint64 `json:"processRSSBytes"`
	// CPUSeconds is local sampling state, never returned in API responses.
	CPUSeconds              *float64 `json:"-"`
	CPUPercentOneCore       *float64 `json:"cpuPercentOneCore"`
	CgroupCPUQuotaCores     *float64 `json:"cgroupCPUQuotaCores"`
	CgroupMemoryBytes       *uint64  `json:"cgroupMemoryBytes"`
	CgroupMemoryLimitBytes  *uint64  `json:"cgroupMemoryLimitBytes"`
	DiskTotalBytes          *uint64  `json:"diskTotalBytes"`
	DiskUsedBytes           *uint64  `json:"diskUsedBytes"`
	DiskAvailableBytes      *uint64  `json:"diskAvailableBytes"`
	CgroupCPUSeconds        *float64 `json:"-"`
	CgroupCPUPercentOneCore *float64 `json:"cgroupCPUPercentOneCore"`
}
type monitorRuntime struct {
	Goroutines               int      `json:"goroutines"`
	HeapInUseBytes           uint64   `json:"heapInUseBytes"`
	HeapReservedBytes        uint64   `json:"heapReservedBytes"`
	HeapReleasedBytes        uint64   `json:"heapReleasedBytes"`
	AllocationBytesPerSecond *float64 `json:"allocationBytesPerSecond"`
	GCCycles                 *uint64  `json:"gcCycles"`
	GCPauseMs                *float64 `json:"gcPauseMs"`
}
type monitorDBStats struct {
	Open      int      `json:"open"`
	InUse     int      `json:"inUse"`
	Idle      int      `json:"idle"`
	MaxOpen   int      `json:"maxOpen"`
	WaitCount *int64   `json:"waitCount"`
	WaitMs    *float64 `json:"waitMs"`
	SlowCalls *uint64  `json:"slowCalls"`
}
type monitorTask struct {
	Running        int        `json:"running"`
	Runs           uint64     `json:"runs"`
	Failures       uint64     `json:"failures"`
	Processed      uint64     `json:"processed"`
	LastDurationMs *float64   `json:"lastDurationMs"`
	LastSuccess    *time.Time `json:"lastSuccess"`
}
type monitorQueue struct {
	Pending          int64    `json:"pending"`
	OldestAgeSeconds *float64 `json:"oldestAgeSeconds"`
}
type monitorSample struct {
	At             time.Time              `json:"at"`
	WindowSeconds  *float64               `json:"windowSeconds"`
	UptimeSeconds  int64                  `json:"uptimeSeconds"`
	OS             monitorOS              `json:"os"`
	Runtime        monitorRuntime         `json:"runtime"`
	DB             monitorDBStats         `json:"db"`
	Requests       monitorRequestStats    `json:"requests"`
	Queue          *monitorQueue          `json:"queue"`
	MaildirEnabled bool                   `json:"maildirEnabled"`
	IMAPEnabled    bool                   `json:"imapEnabled"`
	QueueEnabled   bool                   `json:"queueEnabled"`
	Tasks          map[string]monitorTask `json:"tasks"`
}
type monitorResponse struct {
	Enabled            bool                  `json:"enabled"`
	IntervalSeconds    int                   `json:"intervalSeconds"`
	RetentionSeconds   int                   `json:"retentionSeconds"`
	SlowSQLThresholdMs int                   `json:"slowSQLThresholdMs"`
	Stale              bool                  `json:"stale"`
	Latest             *monitorSample        `json:"latest"`
	History            []monitorSample       `json:"history"`
	Routes             []monitorRequestStats `json:"routes"`
}
type resourceMonitor struct {
	started   time.Time
	mu        sync.Mutex
	history   []monitorSample
	routes    []monitorRequestStats
	window    map[string]requestHistogram
	total     requestHistogram
	tasks     map[string]monitorTask
	slowCalls atomic.Uint64
	// Only the single sampling worker reads/writes previous counters.
	priorAt               time.Time
	priorMemory           runtime.MemStats
	priorDB               sql.DBStats
	priorSlowCalls        uint64
	priorCPUSeconds       *float64
	dataDir               string
	flags                 atomic.Uint32
	priorCgroupCPUSeconds *float64
}

func newResourceMonitor() *resourceMonitor {
	return &resourceMonitor{started: time.Now(), window: make(map[string]requestHistogram), tasks: make(map[string]monitorTask), history: make([]monitorSample, 0, monitorHistoryLimit)}
}

// Configuration writes publish only non-sensitive enabled bits to the sampler.
const (
	monitorFlagMaildir uint32 = 1 << iota
	monitorFlagIMAP
	monitorFlagQueue
)

func (m *resourceMonitor) configure(cfg Config) {
	if m == nil {
		return
	}
	var flags uint32
	if strings.TrimSpace(cfg.MaildirRoot) != "" {
		flags |= monitorFlagMaildir
	}
	if cfg.ExternalIMAPEnabled {
		flags |= monitorFlagIMAP
	}
	if strings.TrimSpace(cfg.SMTPHost) != "" {
		flags |= monitorFlagQueue
	}
	m.flags.Store(flags)
}
func (m *resourceMonitor) recordSQL(start time.Time) {
	if m != nil && time.Since(start) >= monitorSlowSQL {
		m.slowCalls.Add(1)
	}
}
func (m *resourceMonitor) recordRequest(route string, elapsed time.Duration, status int) {
	if m == nil {
		return
	}
	m.mu.Lock()
	defer m.mu.Unlock()
	if route == "" {
		route = "unmatched"
	}
	if _, exists := m.window[route]; !exists && len(m.window) >= monitorRouteLimit-1 {
		route = "other"
	}
	h := m.window[route]
	h.observe(elapsed, status)
	m.window[route] = h
	m.total.observe(elapsed, status)
}
func (a *App) monitorRequests(next http.Handler) http.Handler {
	if a.monitor == nil {
		return next
	}
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		start := time.Now()
		writer := middleware.NewWrapResponseWriter(w, r.ProtoMajor)
		next.ServeHTTP(writer, r)
		route := ""
		if ctx := chi.RouteContext(r.Context()); ctx != nil {
			route = ctx.RoutePattern()
		}
		// RoutePattern comes from registered routes, never URL.Path or query.
		// Discard empty/unmatched and non-API endpoints and keep a fixed method set.
		if route == "/api/admin/monitoring" {
			return // dashboard polling must not inflate workload request metrics
		}
		if strings.HasPrefix(route, "/api/") {
			method := r.Method
			switch method {
			case "GET", "POST", "PUT", "PATCH", "DELETE", "HEAD", "OPTIONS":
			default:
				method = "OTHER"
			}
			route = method + " " + route
		} else {
			route = ""
		}
		status := writer.Status()
		if status == 0 {
			status = http.StatusOK
		}
		a.monitor.recordRequest(route, time.Since(start), status)
	})
}

// Each call uses one of a fixed set of internal names and does not retain any
// message identifiers, paths, errors, accounts or other untrusted strings.
func (m *resourceMonitor) startTask(kind string) func(bool, int) {
	if m == nil {
		return func(bool, int) {}
	}
	start := time.Now()
	m.mu.Lock()
	v := m.tasks[kind]
	v.Running++
	m.tasks[kind] = v
	m.mu.Unlock()
	return func(failed bool, processed int) {
		now := time.Now()
		duration := float64(now.Sub(start)) / float64(time.Millisecond)
		m.mu.Lock()
		defer m.mu.Unlock()
		v := m.tasks[kind]
		v.Running--
		v.Runs++
		if failed {
			v.Failures++
		} else {
			stamp := now.UTC()
			v.LastSuccess = &stamp
		}
		if processed > 0 {
			v.Processed += uint64(processed)
		}
		v.LastDurationMs = &duration
		m.tasks[kind] = v
	}
}

func (a *App) resourceMonitorWorker(ctx context.Context) {
	ticker := time.NewTicker(monitorInterval)
	defer ticker.Stop()
	for {
		a.sampleResourceMonitor(ctx, time.Now())
		select {
		case <-ctx.Done():
			return
		case <-ticker.C:
		}
	}
}

func (a *App) sampleResourceMonitor(ctx context.Context, now time.Time) {
	m := a.monitor
	if m == nil {
		return
	}
	osStats := readMonitorOS(m.dataDir)
	flags := m.flags.Load()
	var mem runtime.MemStats
	runtime.ReadMemStats(&mem)
	db := a.db.Stats()
	slow := m.slowCalls.Load()
	s := monitorSample{At: now.UTC(), UptimeSeconds: int64(now.Sub(m.started).Seconds()), OS: osStats,
		Runtime:        monitorRuntime{Goroutines: runtime.NumGoroutine(), HeapInUseBytes: mem.HeapInuse, HeapReservedBytes: mem.HeapSys, HeapReleasedBytes: mem.HeapReleased},
		DB:             monitorDBStats{Open: db.OpenConnections, InUse: db.InUse, Idle: db.Idle, MaxOpen: db.MaxOpenConnections},
		MaildirEnabled: flags&monitorFlagMaildir != 0, IMAPEnabled: flags&monitorFlagIMAP != 0, QueueEnabled: flags&monitorFlagQueue != 0}
	if elapsed := now.Sub(m.priorAt).Seconds(); !m.priorAt.IsZero() && elapsed > 0 {
		s.WindowSeconds = &elapsed
		if mem.TotalAlloc >= m.priorMemory.TotalAlloc {
			n := float64(mem.TotalAlloc-m.priorMemory.TotalAlloc) / elapsed
			s.Runtime.AllocationBytesPerSecond = &n
		}
		if mem.NumGC >= m.priorMemory.NumGC {
			n := uint64(mem.NumGC - m.priorMemory.NumGC)
			s.Runtime.GCCycles = &n
		}
		if mem.PauseTotalNs >= m.priorMemory.PauseTotalNs {
			n := float64(mem.PauseTotalNs-m.priorMemory.PauseTotalNs) / 1e6
			s.Runtime.GCPauseMs = &n
		}
		if db.WaitCount >= m.priorDB.WaitCount {
			n := db.WaitCount - m.priorDB.WaitCount
			s.DB.WaitCount = &n
		}
		if db.WaitDuration >= m.priorDB.WaitDuration {
			n := float64(db.WaitDuration-m.priorDB.WaitDuration) / float64(time.Millisecond)
			s.DB.WaitMs = &n
		}
		if slow >= m.priorSlowCalls {
			n := slow - m.priorSlowCalls
			s.DB.SlowCalls = &n
		}
		if osStats.CPUSeconds != nil && m.priorCPUSeconds != nil && *osStats.CPUSeconds >= *m.priorCPUSeconds {
			cpu := 100 * (*osStats.CPUSeconds - *m.priorCPUSeconds) / elapsed
			s.OS.CPUPercentOneCore = &cpu
		}
		if osStats.CgroupCPUSeconds != nil && m.priorCgroupCPUSeconds != nil && *osStats.CgroupCPUSeconds >= *m.priorCgroupCPUSeconds {
			cpu := 100 * (*osStats.CgroupCPUSeconds - *m.priorCgroupCPUSeconds) / elapsed
			s.OS.CgroupCPUPercentOneCore = &cpu
		}

	}
	m.priorAt = now
	m.priorMemory = mem
	m.priorDB = db
	m.priorSlowCalls = slow
	m.priorCPUSeconds = osStats.CPUSeconds
	m.priorCgroupCPUSeconds = osStats.CgroupCPUSeconds
	s.Queue = a.monitorQueue(ctx, now)
	m.mu.Lock()
	defer m.mu.Unlock()
	s.Requests = m.total.stats("")
	routes := make([]monitorRequestStats, 0, len(m.window))
	for route, h := range m.window {
		routes = append(routes, h.stats(route))
	}
	sort.Slice(routes, func(i, j int) bool {
		if routes[i].Count != routes[j].Count {
			return routes[i].Count > routes[j].Count
		}
		return routes[i].Route < routes[j].Route
	})
	s.Tasks = make(map[string]monitorTask, len(m.tasks))
	for kind, v := range m.tasks {
		s.Tasks[kind] = v
	}
	m.routes = routes
	m.total = requestHistogram{}
	m.window = make(map[string]requestHistogram)
	// Bound by both age and count, even if the worker stalls or restarts.
	cutoff := now.Add(-monitorInterval * monitorHistoryLimit)
	first := 0
	for first < len(m.history) && m.history[first].At.Before(cutoff) {
		first++
	}
	if first > 0 {
		m.history = append(m.history[:0], m.history[first:]...)
	}
	if len(m.history) == monitorHistoryLimit {
		copy(m.history, m.history[1:])
		m.history = m.history[:monitorHistoryLimit-1]
	}
	m.history = append(m.history, s)
}

func (a *App) monitorQueue(ctx context.Context, now time.Time) *monitorQueue {
	// Existing status/next-attempt index filters active queue items. One
	// bounded query per sample, never a query from the monitoring endpoint.
	if a.monitor == nil || a.monitor.flags.Load()&monitorFlagQueue == 0 {
		return nil
	}
	ctx, cancel := context.WithTimeout(ctx, 250*time.Millisecond)
	defer cancel()
	var count int64
	var oldest sql.NullString
	err := a.db.QueryRowContext(ctx, `SELECT COUNT(*),MIN(created_at) FROM send_queue WHERE status IN (?,?) OR (status=? AND attempt_count<max_attempts)`, sendQueueStatusQueued, sendQueueStatusSending, sendQueueStatusFailed).Scan(&count, &oldest)
	if err != nil {
		return nil
	}
	q := &monitorQueue{Pending: count}
	if oldest.Valid {
		if stamp, err := time.Parse(time.RFC3339Nano, oldest.String); err == nil {
			age := now.Sub(stamp).Seconds()
			if age < 0 {
				age = 0
			}
			q.OldestAgeSeconds = &age
		}
	}
	return q
}
func (a *App) handleResourceMonitor(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Cache-Control", "no-store")
	out := monitorResponse{Enabled: a.monitor != nil, IntervalSeconds: int(monitorInterval.Seconds()), RetentionSeconds: int((monitorInterval * monitorHistoryLimit).Seconds()), SlowSQLThresholdMs: int(monitorSlowSQL.Milliseconds()), History: []monitorSample{}, Routes: []monitorRequestStats{}}
	if m := a.monitor; m != nil {
		m.mu.Lock()
		out.History = append(out.History, m.history...)
		out.Routes = append(out.Routes, m.routes...)
		if n := len(out.History); n > 0 {
			out.Latest = &out.History[n-1]
			out.Stale = time.Since(out.Latest.At) > 2*monitorInterval
		}
		m.mu.Unlock()
	}
	respondJSON(w, http.StatusOK, out)
}
