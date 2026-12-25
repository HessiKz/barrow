package dispatch

import "math"

// weight is compared left to right: unmatched orders, total cost in
// milliseconds, then two tie-breaks. Tuples add and subtract like numbers, so
// the Hungarian method works on them without a "big M".
type weight [4]int64

func (a weight) add(b weight) weight {
	return weight{a[0] + b[0], a[1] + b[1], a[2] + b[2], a[3] + b[3]}
}
func (a weight) sub(b weight) weight {
	return weight{a[0] - b[0], a[1] - b[1], a[2] - b[2], a[3] - b[3]}
}
func (a weight) less(b weight) bool {
	for i := range a {
		if a[i] != b[i] {
			return a[i] < b[i]
		}
	}
	return false
}

var inf = weight{math.MaxInt32, 0, 0, 0}

// match pairs rows with columns: as many rows as possible, then the lowest
// total cost. NaN marks an infeasible pair. It returns the column of each row,
// or -1. At equal cost lower rows are matched first and lean to lower columns,
// so callers order rows and columns by priority. The same input always gives
// the same answer.
func match(cost [][]float64, cols int) []int {
	n := len(cost)
	m := cols + n // one "stay unmatched" column per row
	at := func(i, j int) weight {
		if j >= cols {
			return weight{1, 0, 0, 0}
		}
		c := cost[i][j]
		if math.IsNaN(c) {
			return inf
		}
		return weight{0, int64(math.Round(c * 1000)), int64(i), int64(n-i) * int64(j)}
	}
	// Shortest augmenting paths with potentials; index 0 is the virtual root.
	u, v := make([]weight, n+1), make([]weight, m+1)
	owner, way := make([]int, m+1), make([]int, m+1)
	for i := 1; i <= n; i++ {
		owner[0] = i
		j0 := 0
		slack := make([]weight, m+1)
		for j := range slack {
			slack[j] = inf
		}
		used := make([]bool, m+1)
		for owner[j0] != 0 {
			used[j0] = true
			i0, j1, delta := owner[j0], 0, inf
			for j := 1; j <= m; j++ {
				if used[j] {
					continue
				}
				if w := at(i0-1, j-1); w != inf {
					if cur := w.sub(u[i0]).sub(v[j]); cur.less(slack[j]) {
						slack[j], way[j] = cur, j0
					}
				}
				if slack[j].less(delta) {
					delta, j1 = slack[j], j
				}
			}
			for j := 0; j <= m; j++ {
				if used[j] {
					u[owner[j]] = u[owner[j]].add(delta)
					v[j] = v[j].sub(delta)
				} else if slack[j] != inf {
					slack[j] = slack[j].sub(delta)
				}
			}
			j0 = j1
		}
		for j0 != 0 {
			owner[j0] = owner[way[j0]]
			j0 = way[j0]
		}
	}
	out := make([]int, n)
	for i := range out {
		out[i] = -1
	}
	for j := 1; j <= cols; j++ {
		if owner[j] != 0 {
			out[owner[j]-1] = j - 1
		}
	}
	return out
}
