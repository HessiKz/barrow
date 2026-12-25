package upstream

import (
	"sync"
	"time"
)

// Cache is a small, size-bounded TTL cache.
type Cache[V any] struct {
	ttl time.Duration
	max int
	mu  sync.Mutex
	m   map[string]entry[V]
}

type entry[V any] struct {
	v       V
	expires time.Time
}

// NewCache holds at most max entries for ttl each.
func NewCache[V any](ttl time.Duration, max int) *Cache[V] {
	return &Cache[V]{ttl: ttl, max: max, m: map[string]entry[V]{}}
}

// Get returns a fresh value.
func (c *Cache[V]) Get(key string) (V, bool) {
	c.mu.Lock()
	defer c.mu.Unlock()
	e, ok := c.m[key]
	if !ok || time.Now().After(e.expires) {
		var zero V
		delete(c.m, key)
		return zero, false
	}
	return e.v, true
}

// Put stores a value, evicting expired entries and then an arbitrary one.
func (c *Cache[V]) Put(key string, v V) {
	c.mu.Lock()
	defer c.mu.Unlock()
	if len(c.m) >= c.max {
		now := time.Now()
		for k, e := range c.m {
			if now.After(e.expires) {
				delete(c.m, k)
			}
		}
		for k := range c.m {
			if len(c.m) < c.max {
				break
			}
			delete(c.m, k)
		}
	}
	c.m[key] = entry[V]{v, time.Now().Add(c.ttl)}
}

// Clear empties the cache.
func (c *Cache[V]) Clear() {
	c.mu.Lock()
	defer c.mu.Unlock()
	c.m = map[string]entry[V]{}
}
