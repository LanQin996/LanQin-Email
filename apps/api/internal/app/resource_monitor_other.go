//go:build !linux

package app

// Go runtime/database/application metrics remain available on all platforms.
// System-specific statistics are intentionally unavailable rather than guessed.
func readMonitorOS(_ string) monitorOS { return monitorOS{} }
