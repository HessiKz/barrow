package handlers

import (
	"errors"
	"log"
	"net/http"
	"os"
	"strings"
	"sync/atomic"

	"github.com/barrow/api/internal/db"
	"github.com/golang-jwt/jwt/v5"
	"github.com/jackc/pgx/v5"
)

type Claims struct {
	Sub   string `json:"sub"`
	Phone string `json:"phone"`
	Role  string `json:"role"`
}

var jwtSecretWarned atomic.Bool

func jwtSecret() ([]byte, error) {
	s := os.Getenv("JWT_SECRET")
	if s == "" {
		if jwtSecretWarned.CompareAndSwap(false, true) {
			log.Printf("auth: JWT_SECRET is not set — refusing to sign or verify tokens")
		}
		return nil, errors.New("JWT_SECRET not configured")
	}
	return []byte(s), nil
}

func currentUser(r *http.Request) (*Claims, error) {
	auth := r.Header.Get("Authorization")
	if !strings.HasPrefix(auth, "Bearer ") {
		return nil, nil
	}
	secret, err := jwtSecret()
	if err != nil {
		return nil, err
	}
	tokenStr := strings.TrimPrefix(auth, "Bearer ")
	claims := &Claims{}
	token, err := jwt.ParseWithClaims(tokenStr, jwt.MapClaims{}, func(t *jwt.Token) (interface{}, error) {
		return secret, nil
	}, jwt.WithValidMethods([]string{"HS256"}))
	if err != nil || !token.Valid {
		return nil, err
	}
	c := token.Claims.(jwt.MapClaims)
	claims.Sub, _ = c["sub"].(string)
	claims.Phone, _ = c["phone"].(string)
	claims.Role, _ = c["role"].(string)
	return claims, nil
}

// optionalUser is the signed-in, active user of a public request, or nil.
func optionalUser(r *http.Request) *Claims {
	c, err := currentUser(r)
	if err != nil || c == nil || dbPool() == nil {
		return nil
	}
	if _, active, err := db.UserState(r.Context(), dbPool(), c.Sub); err != nil || !active {
		return nil
	}
	return c
}

func requireAuth(w http.ResponseWriter, r *http.Request) (*Claims, bool) {
	c, err := currentUser(r)
	if err != nil || c == nil {
		writeErr(w, 401, "unauthorized")
		return nil, false
	}
	// Tokens live for a year, so deactivation and admin removal are read live.
	if pool := dbPool(); pool != nil {
		role, active, err := db.UserState(r.Context(), pool, c.Sub)
		switch {
		case errors.Is(err, pgx.ErrNoRows) || (err == nil && !active):
			writeErr(w, 401, "unauthorized")
			return nil, false
		case err != nil:
			log.Printf("auth: user state: %v", err)
			writeErr(w, 503, "سرویس موقتاً در دسترس نیست")
			return nil, false
		case c.Role == "admin" && role != "admin":
			c.Role = role
		}
	}
	return c, true
}
