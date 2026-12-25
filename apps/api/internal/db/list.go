package db

// Paged, sorted and filtered admin lists.

import (
	"context"
	"net/url"
	"strconv"
	"strings"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
)

// ListParams is what an admin page may ask of a list.
type ListParams struct {
	Q             string
	From, To      time.Time // From inclusive, To exclusive; zero means open.
	Sort          string    // a key of the list's sort whitelist, or ""
	Asc           bool
	Limit, Offset int
	Filters       url.Values
}

// BadParamError is a filter value that cannot be read.
type BadParamError struct{ Field string }

func (e BadParamError) Error() string { return "bad list parameter " + e.Field }

// BadSortError is a sort column that is not on the list's whitelist.
type BadSortError struct{ Sort string }

func (e BadSortError) Error() string { return "unknown sort column " + strconv.Quote(e.Sort) }

type listQuery struct {
	cols, from string
	where      []string
	args       []any
	// sorts holds the only expressions that can reach ORDER BY. A number is a
	// position in cols.
	sorts            map[string]string
	defaultSort, tie string
}

// and adds a condition; each "?" in it stands for arg.
func (l *listQuery) and(cond string, arg any) {
	l.args = append(l.args, arg)
	l.where = append(l.where, strings.ReplaceAll(cond, "?", "$"+strconv.Itoa(len(l.args))))
}

var likeEscaper = strings.NewReplacer(`\`, `\\`, `%`, `\%`, `_`, `\_`)

func (l *listQuery) search(q string, cols ...string) {
	if q != "" {
		l.and("("+strings.Join(cols, " ILIKE ? OR ")+" ILIKE ?)", "%"+likeEscaper.Replace(q)+"%")
	}
}

// equal adds an exact filter when the request has it.
func (l *listQuery) equal(p ListParams, key, col string) {
	if v := p.Filters.Get(key); v != "" && v != "all" {
		l.and(col+" = ?", v)
	}
}

// orderStatus filters on a status or on one of the groups active and done.
func (l *listQuery) orderStatus(p ListParams, col string) {
	switch p.Filters.Get("status") {
	case "active":
		l.where = append(l.where, col+` IN ('placed','matched','picked_up','weight_dispute_pending','in_transit')`)
	case "done":
		l.where = append(l.where, col+` IN ('delivered','paid','closed')`)
	default:
		l.equal(p, "status", col+"::text")
	}
}

// run counts the matches and scans one page of them.
func (l *listQuery) run(ctx context.Context, pool *pgxpool.Pool, p ListParams, dateCol string, each func(pgx.Rows) error) (total int, err error) {
	key := p.Sort
	if key == "" {
		key = l.defaultSort
	}
	expr, ok := l.sorts[key]
	if !ok {
		return 0, BadSortError{key}
	}
	if !p.From.IsZero() {
		l.and(dateCol+" >= ?", p.From)
	}
	if !p.To.IsZero() {
		l.and(dateCol+" < ?", p.To)
	}
	from := " FROM " + l.from
	if len(l.where) > 0 {
		from += " WHERE " + strings.Join(l.where, " AND ")
	}
	if err := pool.QueryRow(ctx, "SELECT count(*)"+from, l.args...).Scan(&total); err != nil {
		return 0, err
	}
	dir := " DESC"
	if p.Asc {
		dir = " ASC"
	}
	n := len(l.args)
	sql := "SELECT " + l.cols + from + " ORDER BY " + expr + dir + " NULLS LAST, " + l.tie + dir +
		" LIMIT $" + strconv.Itoa(n+1) + " OFFSET $" + strconv.Itoa(n+2)
	rows, err := pool.Query(ctx, sql, append(l.args, p.Limit, p.Offset)...)
	if err != nil {
		return 0, err
	}
	defer rows.Close()
	for rows.Next() {
		if err := each(rows); err != nil {
			return 0, err
		}
	}
	return total, rows.Err()
}
