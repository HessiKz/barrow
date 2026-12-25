package testdb

import "testing"

func TestCheck(t *testing.T) {
	for _, v := range []string{"PGHOST", "PGPORT", "PGSERVICE", "PGSERVICEFILE"} {
		t.Setenv(v, "")
	}
	for name, dsn := range map[string]string{
		"no port":                   "postgres://u:p@127.0.0.1/db",
		"no port, key words":        "host=localhost user=u dbname=db",
		"port=5432":                 "host=127.0.0.1 port=5432 user=u dbname=db",
		"port as a query parameter": "postgres://u@127.0.0.1:55432/db?port=5432",
		"live port in the URL":      "postgres://u@localhost:5432/db",
		"fallback to the live port": "postgres://u@127.0.0.1:55432,127.0.0.1:5432/db",
		"fallback to another host":  "host=127.0.0.1,db.example.com port=55432 user=u",
		"another host":              "postgres://u@10.0.0.5:55432/db",
		"host as a query parameter": "postgres://u@127.0.0.1:55432/db?host=10.0.0.5",
		"a unix socket":             "host=/var/run/postgresql port=55432 user=u",
		"nothing":                   "",
		"not a DSN":                 "postgres://u@127.0.0.1:port/db",
	} {
		if Check(dsn) == nil {
			t.Errorf("%s: accepted %q", name, dsn)
		}
	}
	for _, dsn := range []string{
		"postgres://u:p@127.0.0.1:55432/db?sslmode=disable",
		"postgres://u:p@localhost:55432/db",
		"host=127.0.0.1 port=55432 user=u dbname=db",
	} {
		if err := Check(dsn); err != nil {
			t.Errorf("refused %q: %v", dsn, err)
		}
	}
	// Variables fill in what the DSN leaves out.
	t.Setenv("PGPORT", "5432")
	if Check("host=127.0.0.1 user=u") == nil {
		t.Error("accepted PGPORT=5432")
	}
}
