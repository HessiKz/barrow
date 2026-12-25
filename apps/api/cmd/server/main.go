package main

import (
	"encoding/json"
	"net/http"
	"os"
	"strings"

	"github.com/barrow/api/internal/handlers"
	"github.com/barrow/api/internal/services/maps"
	"github.com/go-chi/chi/v5"
	"github.com/go-chi/cors"
)

func corsAllowedOrigins() []string {
	if v := os.Getenv("CORS_ALLOWED_ORIGINS"); v != "" {
		parts := strings.Split(v, ",")
		origins := make([]string, 0, len(parts))
		for _, p := range parts {
			if p = strings.TrimSpace(p); p != "" {
				origins = append(origins, p)
			}
		}
		return origins
	}
	return []string{"http://localhost:3000"}
}

func main() {
	serve(newRouter())
}

// newRouter holds every route, so that the access tests cover exactly what is served.
func newRouter() *chi.Mux {
	r := chi.NewRouter()

	r.Use(cors.Handler(cors.Options{
		AllowedOrigins:   corsAllowedOrigins(),
		AllowedMethods:   []string{"GET", "HEAD", "POST", "PUT", "DELETE", "OPTIONS"},
		AllowedHeaders:   []string{"Content-Type", "Authorization"},
		AllowCredentials: true,
	}))

	r.Get("/ping", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json")
		w.Write([]byte(`{"message":"pong"}`))
	})
	r.Get("/api/health", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json")
		_ = json.NewEncoder(w).Encode(map[string]any{
			"status": "ok",
			"maps":   maps.ProviderStates(),
		})
	})
	r.Get("/api/auth/me", handlers.GetProfile)
	r.Put("/api/auth/profile", handlers.UpdateProfile)
	r.Get("/api/auth/avatar", handlers.GetOwnAvatar)
	r.Post("/api/auth/avatar", handlers.UploadAvatar)
	r.Post("/api/auth/password-login", handlers.PasswordLogin)
	r.Put("/api/auth/password", handlers.SetPassword)
	r.Post("/api/otp/request", handlers.RequestOTP)
	r.Post("/api/otp/verify", handlers.VerifyOTP)
	r.Get("/api/maps/search", handlers.LimitByClient(handlers.MapsSearchLimit, handlers.SearchAddress))
	r.Get("/api/maps/reverse", handlers.LimitByClient(handlers.MapsSearchLimit, handlers.ReverseGeocode))
	r.Get("/api/maps/direction", handlers.LimitByClient(handlers.MapsRouteLimit, handlers.WalkingRoute))
	r.Get("/api/admin/live-locations", handlers.ListActiveCourierLocations)
	r.Get("/api/admin/kyc", handlers.ListKYCQueue)
	r.Post("/api/admin/kyc/{userId}/decision", handlers.DecideKYC)
	r.Get("/api/admin/overview", handlers.AdminOverview)
	r.Get("/api/admin/orders", handlers.AdminListOrders)
	r.Get("/api/admin/orders/{id}", handlers.AdminGetOrder)
	r.Post("/api/admin/orders/{id}/cancel", handlers.AdminCancelOrder)
	r.Get("/api/admin/chats", handlers.AdminListChats)
	r.Get("/api/admin/couriers", handlers.AdminListCouriers)
	r.Get("/api/admin/couriers/{id}", handlers.AdminGetCourier)
	r.Get("/api/admin/customers", handlers.AdminListCustomers)
	r.Get("/api/admin/users", handlers.AdminListUsers)
	r.Post("/api/admin/users/{id}/active", handlers.AdminSetUserActive)
	r.Delete("/api/admin/users/{id}", handlers.AdminDeleteUser)
	r.Post("/api/admin/tickets/{id}/resolve", handlers.AdminResolveTicket)
	r.Get("/api/admin/payments", handlers.AdminListPayments)
	r.Get("/api/admin/wallets", handlers.AdminListWallets)
	r.Get("/api/admin/wallets/{id}", handlers.AdminWalletTxns)
	r.Get("/api/admin/disputes", handlers.AdminListDisputes)
	r.Post("/api/admin/disputes/{id}/decision", handlers.AdminDecideDispute)
	r.Get("/api/admin/tickets", handlers.AdminListTickets)
	r.Get("/api/admin/tickets/{id}", handlers.AdminGetTicket)
	r.Post("/api/admin/tickets/{id}/messages", handlers.AdminReplyTicket)
	r.Post("/api/admin/tickets/{id}/status", handlers.AdminTicketStatus)
	r.Get("/api/admin/pricing", handlers.AdminListPricing)
	r.Post("/api/admin/pricing", handlers.AdminSavePricing)
	r.Get("/api/admin/commissions", handlers.AdminListCommissions)
	r.Post("/api/admin/commissions", handlers.AdminSaveCommission)
	r.Get("/api/admin/notifications", handlers.AdminListNotifications)
	r.Post("/api/admin/notifications", handlers.AdminSendNotification)
	r.Get("/api/admin/terms", handlers.AdminListTerms)
	r.Post("/api/admin/terms", handlers.AdminPublishTerms)
	r.Get("/api/admin/settings", handlers.AdminGetSettings)
	r.Put("/api/admin/settings", handlers.AdminSaveSettings)

	r.Route("/api/orders", func(r chi.Router) {
		r.Post("/", handlers.CreateOrder)
		r.Get("/", handlers.ListOrders)
		r.Get("/available", handlers.ListAvailableOrders)
		r.Get("/pricing", handlers.GetPricing)
		r.Get("/{id}", handlers.GetOrder)
		r.Get("/{id}/messages", handlers.ListOrderMessages)
		r.Post("/{id}/messages", handlers.PostOrderMessage)
		r.Get("/{id}/photo/{party}", handlers.GetOrderPartyPhoto)
		r.Post("/{id}/accept", handlers.AcceptOrder)
		r.Post("/{id}/status", handlers.UpdateOrderStatus)
		r.Post("/{id}/dispute", handlers.CreateDispute)
		r.Post("/{id}/dispute/decision", handlers.ResolveDispute)
		r.Post("/{id}/payment", handlers.ChooseOrderPayment)
	})

	r.Get("/api/wallet", handlers.GetWallet)
	r.Get("/api/referral", handlers.GetReferral)
	r.Get("/api/referral/check", handlers.CheckReferralPhone)
	r.Post("/api/referral", handlers.ApplyReferral)
	r.Get("/api/transactions", handlers.ListTransactions)
	r.Get("/api/courier/orders", handlers.ListCourierOrders)
	r.Get("/api/courier/stats", handlers.GetCourierStats)
	r.Get("/api/courier/profile", handlers.GetCourierProfile)
	r.Get("/api/courier/bank", handlers.GetCourierBank)
	r.Put("/api/courier/bank", handlers.SaveCourierBank)
	r.Post("/api/courier/payout", handlers.RequestPayout)
	r.Put("/api/courier/availability", handlers.UpdateCourierAvailability)
	r.Post("/api/courier/location", handlers.UpdateCourierLocation)
	r.Post("/api/courier/kyc/identity", handlers.SaveCourierIdentity)
	r.Post("/api/courier/kyc/upload", handlers.UploadCourierDocument)
	r.Post("/api/courier/kyc/guardian-letter", handlers.UploadGuardianLetter)
	r.Post("/api/courier/kyc/submit", handlers.SubmitCourierKYC)
	r.Get("/api/courier/media/*", handlers.ServeCourierMedia)
	r.Head("/api/courier/media/*", handlers.ServeCourierMedia)
	r.Get("/api/courier/vehicles", handlers.ListCourierVehicles)
	r.Post("/api/courier/vehicles", handlers.CreateCourierVehicle)
	r.Get("/api/courier/vehicles/{id}", handlers.GetCourierVehicle)
	r.Put("/api/courier/vehicles/{id}", handlers.UpdateCourierVehicle)
	r.Delete("/api/courier/vehicles/{id}", handlers.DeleteCourierVehicle)
	r.Post("/api/courier/vehicles/{id}/activate", handlers.ActivateCourierVehicle)
	r.Post("/api/courier/vehicles/{id}/photos", handlers.UploadCourierVehiclePhoto)
	r.Delete("/api/courier/vehicles/{id}/photos/{photoId}", handlers.DeleteCourierVehiclePhoto)
	r.Get("/api/courier/preferences", handlers.GetCourierPreferences)
	r.Put("/api/courier/preferences", handlers.SaveCourierPreferences)
	r.Get("/api/courier/offer", handlers.GetCourierOffer)
	r.Post("/api/courier/offers/{id}/accept", handlers.AcceptCourierOffer)
	r.Post("/api/courier/offers/{id}/decline", handlers.DeclineCourierOffer)
	r.Get("/api/admin/dispatch/metrics", handlers.DispatchMetrics)
	r.Get("/api/notifications", handlers.ListNotifications)
	r.Get("/api/notifications/unread", handlers.UnreadNotifications)
	r.Post("/api/notifications/read-all", handlers.ReadAllNotifications)
	r.Post("/api/notifications/{id}/read", handlers.ReadNotification)
	r.Get("/api/tickets", handlers.ListTickets)
	r.Post("/api/tickets", handlers.CreateTicket)
	r.Get("/api/tickets/{id}/messages", handlers.TicketMessages)
	r.Post("/api/tickets/{id}/messages", handlers.TicketMessages)
	r.Get("/api/terms", handlers.GetTerms)
	r.Get("/api/support", handlers.GetSupportContact)
	r.Post("/api/terms/accept", handlers.AcceptTerms)

	r.Post("/api/payments/zarinpal/request", handlers.ZarinpalRequest)
	r.Get("/api/payments/zarinpal/verify", handlers.ZarinpalVerify)

	r.Get("/api/sse/orders/{id}/location", handlers.OrderLocationSSE)
	r.Get("/api/push/key", handlers.PushPublicKey)
	r.Post("/api/push/subscribe", handlers.PushSubscribe)
	r.Delete("/api/push/subscribe", handlers.PushUnsubscribe)
	r.Post("/api/push/send", handlers.PushSend)

	return r
}
