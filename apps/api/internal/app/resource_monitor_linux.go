//go:build linux

package app

import (
	"os"
	"path/filepath"
	"strconv"
	"strings"

	"golang.org/x/sys/unix"
)

func readMonitorOS(dataDir string) monitorOS {
	var out monitorOS
	var usage unix.Rusage
	if unix.Getrusage(unix.RUSAGE_SELF, &usage) == nil {
		secs := float64(usage.Utime.Sec+usage.Stime.Sec) + float64(usage.Utime.Usec+usage.Stime.Usec)/1e6
		out.CPUSeconds = &secs
	}
	if b, err := os.ReadFile("/proc/self/statm"); err == nil {
		fields := strings.Fields(string(b))
		if len(fields) >= 2 {
			if n, err := strconv.ParseUint(fields[1], 10, 64); err == nil {
				n *= uint64(os.Getpagesize())
				out.ProcessRSSBytes = &n
			}
		}
	}
	var fs unix.Statfs_t
	if unix.Statfs(dataDir, &fs) == nil && fs.Bsize > 0 && fs.Blocks >= fs.Bfree {
		total := fs.Blocks * uint64(fs.Bsize)
		used := (fs.Blocks - fs.Bfree) * uint64(fs.Bsize)
		available := fs.Bavail * uint64(fs.Bsize)
		out.DiskTotalBytes = &total
		out.DiskUsedBytes = &used
		out.DiskAvailableBytes = &available
	}
	// Report only the process's visible cgroup-v2 scope, not host memory.
	// No privileged mount or socket is needed. v1 or unavailable files remain null.
	if b, err := os.ReadFile("/proc/self/cgroup"); err == nil {
		for _, line := range strings.Split(string(b), "\n") {
			if !strings.HasPrefix(line, "0::") {
				continue
			}
			rel := strings.TrimPrefix(line, "0::")
			// Reject malformed/non-local paths; the kernel can expose a path
			// outside a container's visible cgroup mount namespace.
			if !strings.HasPrefix(rel, "/") || strings.Contains(rel, "..") {
				break
			}
			dir := filepath.Join("/sys/fs/cgroup", rel)
			out.CgroupMemoryBytes = monitorReadUint(filepath.Join(dir, "memory.current"))
			if data, err := os.ReadFile(filepath.Join(dir, "cpu.stat")); err == nil {
				for _, line := range strings.Split(string(data), "\n") {
					f := strings.Fields(line)
					if len(f) == 2 && f[0] == "usage_usec" {
						if n, err := strconv.ParseUint(f[1], 10, 64); err == nil {
							v := float64(n) / 1e6
							out.CgroupCPUSeconds = &v
						}
						break
					}
				}
			}

			out.CgroupMemoryLimitBytes = monitorReadUint(filepath.Join(dir, "memory.max"))
			if data, err := os.ReadFile(filepath.Join(dir, "cpu.max")); err == nil {
				f := strings.Fields(string(data))
				if len(f) == 2 {
					quota, e1 := strconv.ParseUint(f[0], 10, 64)
					period, e2 := strconv.ParseUint(f[1], 10, 64)
					if e1 == nil && e2 == nil && period > 0 && quota > 0 {
						v := float64(quota) / float64(period)
						out.CgroupCPUQuotaCores = &v
					}
				}
			}
			break
		}
	}
	return out
}
func monitorReadUint(path string) *uint64 {
	b, err := os.ReadFile(path)
	if err != nil {
		return nil
	}
	v, err := strconv.ParseUint(strings.TrimSpace(string(b)), 10, 64)
	if err != nil {
		return nil
	}
	return &v
}
