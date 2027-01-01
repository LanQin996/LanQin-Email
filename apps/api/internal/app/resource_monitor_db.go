package app

import (
	"context"
	"database/sql/driver"
	"errors"
	"time"
)

// The optional instrumentation measures driver method duration only, excluding
// time waiting for a pool connection and time spent consuming returned rows.
// It never stores SQL, parameters or errors. ErrSkip/ErrBadConn retries are
// excluded so database/sql's fallback paths aren't counted as slow work.
type monitoredConnector struct {
	inner   driver.Connector
	monitor *resourceMonitor
}

func (c monitoredConnector) Connect(ctx context.Context) (driver.Conn, error) {
	conn, err := c.inner.Connect(ctx)
	if err != nil {
		return nil, err
	}
	return &monitoredConn{Conn: conn, monitor: c.monitor}, nil
}
func (c monitoredConnector) Driver() driver.Driver { return c.inner.Driver() }

type monitorDSNConnector struct {
	d   driver.Driver
	dsn string
}

func (c monitorDSNConnector) Connect(context.Context) (driver.Conn, error) { return c.d.Open(c.dsn) }
func (c monitorDSNConnector) Driver() driver.Driver                        { return c.d }

type monitoredConn struct {
	driver.Conn
	monitor *resourceMonitor
}

func (c *monitoredConn) record(start time.Time, err error) {
	if !errors.Is(err, driver.ErrSkip) && !errors.Is(err, driver.ErrBadConn) {
		c.monitor.recordSQL(start)
	}
}
func (c *monitoredConn) Prepare(query string) (driver.Stmt, error) {
	return c.PrepareContext(context.Background(), query)
}
func (c *monitoredConn) PrepareContext(ctx context.Context, query string) (driver.Stmt, error) {
	var stmt driver.Stmt
	var err error
	if inner, ok := c.Conn.(driver.ConnPrepareContext); ok {
		stmt, err = inner.PrepareContext(ctx, query)
	} else {
		stmt, err = c.Conn.Prepare(query)
		if err == nil && ctx.Err() != nil {
			_ = stmt.Close()
			return nil, ctx.Err()
		}
	}
	if err != nil {
		return nil, err
	}
	return &monitoredStmt{Stmt: stmt, conn: c}, nil
}
func (c *monitoredConn) BeginTx(ctx context.Context, opts driver.TxOptions) (driver.Tx, error) {
	if inner, ok := c.Conn.(driver.ConnBeginTx); ok {
		return inner.BeginTx(ctx, opts)
	}
	if opts.Isolation != 0 || opts.ReadOnly {
		return nil, errors.New("sql driver does not support transaction options")
	}
	tx, err := c.Conn.Begin()
	if err == nil && ctx.Err() != nil {
		_ = tx.Rollback()
		return nil, ctx.Err()
	}
	return tx, err
}
func monitorLegacyValues(ctx context.Context, values []driver.NamedValue) ([]driver.Value, error) {
	args := make([]driver.Value, len(values))
	for i, v := range values {
		if v.Name != "" {
			return nil, errors.New("sql driver does not support named parameters")
		}
		args[i] = v.Value
	}
	if err := ctx.Err(); err != nil {
		return nil, err
	}
	return args, nil
}
func (c *monitoredConn) ExecContext(ctx context.Context, query string, args []driver.NamedValue) (result driver.Result, err error) {
	start := time.Now()
	defer func() { c.record(start, err) }()
	if inner, ok := c.Conn.(driver.ExecerContext); ok {
		return inner.ExecContext(ctx, query, args)
	}
	if inner, ok := c.Conn.(driver.Execer); ok {
		v, err := monitorLegacyValues(ctx, args)
		if err != nil {
			return nil, err
		}
		return inner.Exec(query, v)
	}
	return nil, driver.ErrSkip
}
func (c *monitoredConn) QueryContext(ctx context.Context, query string, args []driver.NamedValue) (rows driver.Rows, err error) {
	start := time.Now()
	defer func() { c.record(start, err) }()
	if inner, ok := c.Conn.(driver.QueryerContext); ok {
		return inner.QueryContext(ctx, query, args)
	}
	if inner, ok := c.Conn.(driver.Queryer); ok {
		v, err := monitorLegacyValues(ctx, args)
		if err != nil {
			return nil, err
		}
		return inner.Query(query, v)
	}
	return nil, driver.ErrSkip
}
func (c *monitoredConn) CheckNamedValue(v *driver.NamedValue) error {
	if inner, ok := c.Conn.(driver.NamedValueChecker); ok {
		return inner.CheckNamedValue(v)
	}
	return driver.ErrSkip
}
func (c *monitoredConn) Ping(ctx context.Context) error {
	if inner, ok := c.Conn.(driver.Pinger); ok {
		return inner.Ping(ctx)
	}
	return nil
}
func (c *monitoredConn) ResetSession(ctx context.Context) error {
	if inner, ok := c.Conn.(driver.SessionResetter); ok {
		return inner.ResetSession(ctx)
	}
	return nil
}
func (c *monitoredConn) IsValid() bool {
	if inner, ok := c.Conn.(driver.Validator); ok {
		return inner.IsValid()
	}
	return true
}

type monitoredStmt struct {
	driver.Stmt
	conn *monitoredConn
}

func (s *monitoredStmt) Exec(args []driver.Value) (result driver.Result, err error) {
	start := time.Now()
	defer func() { s.conn.record(start, err) }()
	return s.Stmt.Exec(args)
}
func (s *monitoredStmt) Query(args []driver.Value) (rows driver.Rows, err error) {
	start := time.Now()
	defer func() { s.conn.record(start, err) }()
	return s.Stmt.Query(args)
}
func (s *monitoredStmt) ExecContext(ctx context.Context, args []driver.NamedValue) (result driver.Result, err error) {
	if stmt, ok := s.Stmt.(driver.StmtExecContext); ok {
		start := time.Now()
		defer func() { s.conn.record(start, err) }()
		return stmt.ExecContext(ctx, args)
	}
	values, err := monitorLegacyValues(ctx, args)
	if err != nil {
		return nil, err
	}
	return s.Exec(values)
}
func (s *monitoredStmt) QueryContext(ctx context.Context, args []driver.NamedValue) (rows driver.Rows, err error) {
	if stmt, ok := s.Stmt.(driver.StmtQueryContext); ok {
		start := time.Now()
		defer func() { s.conn.record(start, err) }()
		return stmt.QueryContext(ctx, args)
	}
	values, err := monitorLegacyValues(ctx, args)
	if err != nil {
		return nil, err
	}
	return s.Query(values)
}
func (s *monitoredStmt) CheckNamedValue(v *driver.NamedValue) error {
	if stmt, ok := s.Stmt.(driver.NamedValueChecker); ok {
		return stmt.CheckNamedValue(v)
	}
	return s.conn.CheckNamedValue(v)
}
func (s *monitoredStmt) ColumnConverter(i int) driver.ValueConverter {
	if stmt, ok := s.Stmt.(driver.ColumnConverter); ok {
		return stmt.ColumnConverter(i)
	}
	return driver.DefaultParameterConverter
}
