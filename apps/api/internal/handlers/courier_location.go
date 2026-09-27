package handlers

import (
	"context"
	"encoding/json"
	"net/http"

	"github.com/barrow/api/internal/db"
)

type courierLocationRequest struct {
	OrderID  string   `json:"orderId"`
	Lat      float64  `json:"lat"`
	Lng      float64  `json:"lng"`
	Heading  *float64 `json:"heading"`
	Speed    *float64 `json:"speed"`
	Accuracy *float64 `json:"accuracy"`
	Battery  *int     `json:"battery"`
}

func UpdateCourierAvailability(w http.ResponseWriter, r *http.Request) {
	claims, ok := requireCourierActor(w, r)
	if !ok {
		return
	}
	var body struct {
		Online bool `json:"online"`
	}
	if err := json.NewDecoder(r.Body).Decode(&body); err != nil {
		writeErr(w, http.StatusBadRequest, "invalid request")
		return
	}
	if body.Online {
		profile, err := courierProfileFor(r.Context(), claims)
		if err != nil {
			writeErr(w, http.StatusForbidden, "courier profile required")
			return
		}
		if !canAcceptOrders(claims.Role, profile.KycStatus) {
			writeJSON(w, http.StatusForbidden, map[string]string{"error": "kyc_not_approved", "kycStatus": profile.KycStatus})
			return
		}
	}
	if err := db.SetCourierOnline(context.Background(), dbPool(), claims.Sub, body.Online); err != nil {
		writeErr(w, http.StatusInternalServerError, "could not update availability")
		return
	}
	writeJSON(w, http.StatusOK, map[string]bool{"online": body.Online})
}

func UpdateCourierLocation(w http.ResponseWriter, r *http.Request) {
	claims, ok := requireCourierActor(w, r)
	if !ok {
		return
	}
	if _, err := courierProfileFor(r.Context(), claims); err != nil {
		writeErr(w, http.StatusForbidden, "courier profile required")
		return
	}
	var body courierLocationRequest
	if err := json.NewDecoder(r.Body).Decode(&body); err != nil {
		writeErr(w, http.StatusBadRequest, "invalid request")
		return
	}
	if !courierLocationValid(body.OrderID, body.Lat, body.Lng) {
		writeErr(w, http.StatusBadRequest, "invalid location payload")
		return
	}

	ctx := context.Background()
	var orderID *string
	if body.OrderID != "" {
		order, err := db.GetOrder(ctx, dbPool(), body.OrderID)
		if err != nil {
			writeErr(w, http.StatusNotFound, "order not found")
			return
		}
		if order.CourierID == nil || *order.CourierID != claims.Sub {
			writeErr(w, http.StatusForbidden, "order is not assigned to this courier")
			return
		}
		switch order.Status {
		case "matched", "picked_up", "weight_dispute_pending", "in_transit":
		default:
			writeErr(w, http.StatusConflict, "order is not active")
			return
		}
		orderID = &body.OrderID
	}

	if err := db.SaveCourierLocation(ctx, dbPool(), db.LocationInput{
		CourierID: claims.Sub,
		OrderID:   orderID,
		Lat:       body.Lat,
		Lng:       body.Lng,
		Heading:   body.Heading,
		Speed:     body.Speed,
		Accuracy:  body.Accuracy,
		Battery:   body.Battery,
	}); err != nil {
		writeErr(w, http.StatusInternalServerError, "could not save courier location")
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"status": "recorded", "lat": body.Lat, "lng": body.Lng})
}
