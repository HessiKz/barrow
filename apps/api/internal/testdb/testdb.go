// Package testdb guards tests that wipe their database. This host also runs
// the live database, so only the staging cluster is accepted.
package testdb

import (
	"fmt"

	"github.com/jackc/pgx/v5/pgxpool"
)

const stagingPort = 55432

// Check allows a DSN only if every address it may connect to, after defaults,
// PG* variables and fallback hosts, is the staging cluster on this machine.
func Check(dsn string) error {
	cfg, err := pgxpool.ParseConfig(dsn)
	if err != nil {
		// The error may quote the DSN and with it the password.
		return fmt.Errorf("refusing a test database URL that cannot be parsed")
	}
	allow := func(host string, port uint16) error {
		if (host != "127.0.0.1" && host != "localhost") || port != stagingPort {
			return fmt.Errorf("refusing test database %s:%d: only 127.0.0.1:%d or localhost:%d", host, port, stagingPort, stagingPort)
		}
		return nil
	}
	c := cfg.ConnConfig
	if err := allow(c.Host, c.Port); err != nil {
		return err
	}
	for _, f := range c.Fallbacks {
		if err := allow(f.Host, f.Port); err != nil {
			return err
		}
	}
	return nil
}
