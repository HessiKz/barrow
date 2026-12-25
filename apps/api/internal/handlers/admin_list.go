package handlers

import (
	"context"
	"errors"
	"log"
	"net/http"
	"strconv"
	"strings"
	"time"

	"github.com/barrow/api/internal/db"
	"github.com/jackc/pgx/v5/pgxpool"
)

const (
	maxPageSize     = 200
	defaultPageSize = 25
	maxPage         = 1_000_000
)

func badListParam(w http.ResponseWriter, field string) {
	writeJSON(w, 400, map[string]string{"error": "پارامتر فهرست نامعتبر است", "field": field})
}

// listParams reads paging, sorting and filters. Without page or pageSize the
// list keeps the cap it had before paging existed.
func listParams(w http.ResponseWriter, r *http.Request, oldCap int) (p db.ListParams, page int, ok bool) {
	q := r.URL.Query()
	p = db.ListParams{Q: strings.TrimSpace(q.Get("q")), Sort: q.Get("sort"), Limit: oldCap, Filters: q}
	bad := ""
	number := func(key string, fallback, most int) int {
		if q.Get(key) == "" {
			return fallback
		}
		n, err := strconv.Atoi(q.Get(key))
		if err != nil || n < 1 || n > most {
			bad = key
			return fallback
		}
		return n
	}
	day := func(key string) time.Time {
		if q.Get(key) == "" {
			return time.Time{}
		}
		t, err := time.ParseInLocation("2006-01-02", q.Get(key), tehran)
		if err != nil {
			bad = key
		}
		return t
	}
	page = number("page", 1, maxPage)
	if q.Get("page") != "" {
		p.Limit = defaultPageSize
	}
	p.Limit = number("pageSize", p.Limit, maxPageSize)
	p.Offset = (page - 1) * p.Limit
	p.From, p.To = day("from"), day("to")
	if !p.To.IsZero() {
		p.To = p.To.AddDate(0, 0, 1)
	}
	switch q.Get("order") {
	case "", "desc":
	case "asc":
		p.Asc = true
	default:
		bad = "order"
	}
	if bad != "" {
		badListParam(w, bad)
		return p, page, false
	}
	return p, page, true
}

func writeListError(w http.ResponseWriter, label string, err error) {
	var param db.BadParamError
	if errors.As(err, &param) {
		badListParam(w, param.Field)
		return
	}
	var sort db.BadSortError
	if errors.As(err, &sort) {
		badListParam(w, "sort")
		return
	}
	log.Printf("admin %s: %v", label, err)
	writeErr(w, 500, "query failed")
}

// adminList serves one page of an admin list.
func adminList[T any](w http.ResponseWriter, r *http.Request, label string, oldCap int,
	load func(context.Context, *pgxpool.Pool, db.ListParams) ([]T, int, error)) {
	if _, ok := requireAdmin(w, r); !ok {
		return
	}
	p, page, ok := listParams(w, r, oldCap)
	if !ok {
		return
	}
	items, total, err := load(r.Context(), dbPool(), p)
	if err != nil {
		writeListError(w, label, err)
		return
	}
	writeJSON(w, 200, map[string]any{"items": items, "total": total, "page": page, "pageSize": p.Limit})
}
