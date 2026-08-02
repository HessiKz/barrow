package handlers

import (
	"net/http"
	"os"
	"strings"

	"github.com/golang-jwt/jwt/v5"
)

type Claims struct {
	Sub   string `json:"sub"`
	Phone string `json:"phone"`
	Role  string `json:"role"`
}

func jwtSecret() []byte {
	s := os.Getenv("JWT_SECRET")
	if s == "" {
		s = "dev-secret-do-not-use-in-production"
	}
	return []byte(s)
}

func currentUser(r *http.Request) (*Claims, error) {
	auth := r.Header.Get("Authorization")
	if !strings.HasPrefix(auth, "Bearer ") {
		return nil, nil
	}
	tokenStr := strings.TrimPrefix(auth, "Bearer ")
	claims := &Claims{}
	token, err := jwt.ParseWithClaims(tokenStr, jwt.MapClaims{}, func(t *jwt.Token) (interface{}, error) {
		return jwtSecret(), nil
	})
	if err != nil || !token.Valid {
		return nil, err
	}
	c := token.Claims.(jwt.MapClaims)
	claims.Sub, _ = c["sub"].(string)
	claims.Phone, _ = c["phone"].(string)
	claims.Role, _ = c["role"].(string)
	return claims, nil
}

func requireAuth(w http.ResponseWriter, r *http.Request) (*Claims, bool) {
	c, err := currentUser(r)
	if err != nil || c == nil {
		writeErr(w, 401, "unauthorized")
		return nil, false
	}
	return c, true
}
