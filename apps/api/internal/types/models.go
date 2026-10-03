package types

import "time"

type User struct {
	ID            string    `json:"id"`
	Phone         string    `json:"phone"`
	Role          string    `json:"role"`
	FullName      *string   `json:"fullName,omitempty"`
	IsActive      bool      `json:"isActive"`
	PhoneVerified bool      `json:"phoneVerified"`
	AvatarURL     string    `json:"avatarUrl,omitempty"`
	CreatedAt     time.Time `json:"createdAt"`
}

type CourierProfile struct {
	ID                  string     `json:"id"`
	UserID              string     `json:"userId"`
	Tier                string     `json:"tier"`
	NationalIDPhotoURL  string     `json:"nationalIdPhotoUrl"`
	NationalIDBackURL   *string    `json:"nationalIdBackUrl,omitempty"`
	BirthCertPhotoURL   *string    `json:"birthCertPhotoUrl,omitempty"`
	SelfiePhotoURL      string     `json:"selfiePhotoUrl"`
	LivenessVideoURL    *string    `json:"livenessVideoUrl,omitempty"`
	VehiclePhotoURL     *string    `json:"vehiclePhotoUrl,omitempty"`
	VehicleNotes        *string    `json:"vehicleNotes,omitempty"`
	NationalIDNumber    *string    `json:"nationalIdNumber,omitempty"`
	ForeignNationalCode *string    `json:"foreignNationalCode,omitempty"`
	KycStatus           string     `json:"kycStatus"`
	InPersonVerified    bool       `json:"inPersonVerified"`
	ApprovedBy          *string    `json:"approvedBy,omitempty"`
	ApprovedAt          *time.Time `json:"approvedAt,omitempty"`
	RejectionReason     *string    `json:"rejectionReason,omitempty"`
	IsOnline            bool       `json:"isOnline"`
	CurrentLocation     *string    `json:"currentLocation,omitempty"`
	TotalTrips          int        `json:"totalTrips"`
	Rating              *float64   `json:"rating,omitempty"`
	CreatedAt           time.Time  `json:"createdAt"`
	UpdatedAt           time.Time  `json:"updatedAt"`
}

type PricingRule struct {
	ID                       string    `json:"id"`
	Tier                     string    `json:"tier"`
	BaseFee                  int       `json:"baseFee"`
	PerKmRate                int       `json:"perKmRate"`
	MinFee                   *int      `json:"minFee,omitempty"`
	WeightSurchargeThreshold *float64  `json:"weightSurchargeThreshold,omitempty"`
	WeightSurchargePerKg     *int      `json:"weightSurchargePerKg,omitempty"`
	EffectiveDate            time.Time `json:"effectiveDate"`
	IsActive                 bool      `json:"isActive"`
	SetByAdminID             string    `json:"setByAdminId"`
	CreatedAt                time.Time `json:"createdAt"`
}

type CommissionRule struct {
	ID              string    `json:"id"`
	Tier            string    `json:"tier"`
	CommissionType  string    `json:"commissionType"`
	CommissionValue int       `json:"commissionValue"`
	EffectiveDate   time.Time `json:"effectiveDate"`
	IsActive        bool      `json:"isActive"`
	SetByAdminID    string    `json:"setByAdminId"`
	CreatedAt       time.Time `json:"createdAt"`
}

type Transaction struct {
	ID          string    `json:"id"`
	WalletID    string    `json:"walletId"`
	Type        string    `json:"type"`
	Amount      int       `json:"amount"`
	Description *string   `json:"description,omitempty"`
	ReferenceID *string   `json:"referenceId,omitempty"`
	CreatedAt   time.Time `json:"createdAt"`
}

type Order struct {
	ID                 string        `json:"id"`
	OrderNumber        string        `json:"orderNumber"`
	CustomerID         string        `json:"customerId"`
	CourierID          *string       `json:"courierId,omitempty"`
	Tier               string        `json:"tier"`
	OriginAddress      string        `json:"originAddress"`
	OriginLat          float64       `json:"originLat"`
	OriginLng          float64       `json:"originLng"`
	DestAddress        string        `json:"destinationAddress"`
	DestLat            float64       `json:"destLat"`
	DestLng            float64       `json:"destLng"`
	WalkingDistanceM   *int          `json:"walkingDistanceM,omitempty"`
	ParcelDescription  string        `json:"parcelDescription"`
	DeclaredWeightKg   float64       `json:"declaredWeightKg"`
	QuotedPrice        int           `json:"quotedPrice"`
	FinalPrice         *int          `json:"finalPrice,omitempty"`
	Status             string        `json:"status"`
	PaymentMethod      *string       `json:"paymentMethod,omitempty"`
	PaymentStatus      string        `json:"paymentStatus"`
	PaymentRefID       *string       `json:"paymentRefId,omitempty"`
	PaidBy             string        `json:"paidBy,omitempty"`
	PricingRuleID      string        `json:"pricingRuleId"`
	CommissionRuleID   *string       `json:"commissionRuleId,omitempty"`
	CommissionAmount   *int          `json:"commissionAmount,omitempty"`
	CourierPayout      *int          `json:"courierPayout,omitempty"`
	MatchedAt          *time.Time    `json:"matchedAt,omitempty"`
	PickedUpAt         *time.Time    `json:"pickedUpAt,omitempty"`
	DeliveredAt        *time.Time    `json:"deliveredAt,omitempty"`
	CancelledAt        *time.Time    `json:"cancelledAt,omitempty"`
	CancellationReason *string       `json:"cancellationReason,omitempty"`
	RecipientName      *string       `json:"recipientName,omitempty"`
	RecipientPhone     *string       `json:"recipientPhone,omitempty"`
	Sender             *OrderParty   `json:"sender,omitempty"`
	Recipient          *OrderParty   `json:"recipient,omitempty"`
	Courier            *OrderCourier `json:"courier,omitempty"`
	Dispute            *WeightDispute `json:"dispute,omitempty"`
	CreatedAt          time.Time     `json:"createdAt"`
	UpdatedAt          time.Time     `json:"updatedAt"`
}

type OrderParty struct {
	Name  string `json:"name"`
	Phone string `json:"phone,omitempty"`
	Photo string `json:"photo,omitempty"`
}

type OrderCourier struct {
	Name   string   `json:"name"`
	Phone  string   `json:"phone,omitempty"`
	Photo  string   `json:"photo,omitempty"`
	Tier   string   `json:"tier,omitempty"`
	Rating *float64 `json:"rating,omitempty"`
}

type OrderMessage struct {
	ID         string    `json:"id"`
	OrderID    string    `json:"orderId"`
	SenderID   string    `json:"senderId"`
	SenderRole string    `json:"senderRole"`
	Message    string    `json:"message"`
	CreatedAt  time.Time `json:"createdAt"`
	Mine       bool      `json:"mine,omitempty"`
}

type WeightDispute struct {
	ID               string     `json:"id"`
	OrderID          string     `json:"orderId"`
	OriginalWeightKg float64    `json:"originalWeightKg"`
	FlaggedWeightKg  float64    `json:"flaggedWeightKg"`
	OriginalPrice    int        `json:"originalPrice"`
	RevisedPrice     int        `json:"revisedPrice"`
	CustomerDecision string     `json:"customerDecision"`
	DecidedAt        *time.Time `json:"decidedAt,omitempty"`
	FlaggedBy        string     `json:"flaggedBy"`
	CreatedAt        time.Time  `json:"createdAt"`
}

type CourierLocation struct {
	ID           string    `json:"id"`
	CourierID    string    `json:"courierId"`
	OrderID      *string   `json:"orderId,omitempty"`
	Lat          float64   `json:"lat"`
	Lng          float64   `json:"lng"`
	Heading      *float64  `json:"heading,omitempty"`
	Speed        *float64  `json:"speed,omitempty"`
	Accuracy     *float64  `json:"accuracy,omitempty"`
	BatteryLevel *int      `json:"batteryLevel,omitempty"`
	RecordedAt   time.Time `json:"recordedAt"`
}

type Notification struct {
	ID             string    `json:"id"`
	Category       string    `json:"category"`
	TargetAudience string    `json:"targetAudience"`
	Title          string    `json:"title"`
	Message        string    `json:"message"`
	SentBy         string    `json:"sentBy"`
	SentAt         time.Time `json:"sentAt"`
}

type UserNotification struct {
	ID             string     `json:"id"`
	NotificationID string     `json:"notificationId"`
	UserID         string     `json:"userId"`
	IsRead         bool       `json:"isRead"`
	ReadAt         *time.Time `json:"readAt,omitempty"`
	DeliveredAt    time.Time  `json:"deliveredAt"`
}

type SupportTicket struct {
	ID        string    `json:"id"`
	UserID    string    `json:"userId"`
	Subject   string    `json:"subject"`
	Status    string    `json:"status"`
	Priority  string    `json:"priority"`
	CreatedAt time.Time `json:"createdAt"`
	UpdatedAt time.Time `json:"updatedAt"`
}

type TicketMessage struct {
	ID            string    `json:"id"`
	TicketID      string    `json:"ticketId"`
	SenderID      string    `json:"senderId"`
	SenderRole    string    `json:"senderRole"`
	Message       string    `json:"message"`
	AttachmentURL *string   `json:"attachmentUrl,omitempty"`
	CreatedAt     time.Time `json:"createdAt"`
}

type TermsVersion struct {
	ID          string     `json:"id"`
	Role        string     `json:"role"`
	Version     string     `json:"version"`
	Content     string     `json:"content"`
	IsPublished bool       `json:"isPublished"`
	PublishedAt *time.Time `json:"publishedAt,omitempty"`
	CreatedBy   string     `json:"createdBy"`
	CreatedAt   time.Time  `json:"createdAt"`
}

type TermsAcceptance struct {
	ID             string    `json:"id"`
	UserID         string    `json:"userId"`
	TermsVersionID string    `json:"termsVersionId"`
	AcceptedAt     time.Time `json:"acceptedAt"`
	IPAddress      *string   `json:"ipAddress,omitempty"`
}

type OtpCode struct {
	ID        string    `json:"id"`
	Phone     string    `json:"phone"`
	Code      string    `json:"code"`
	Purpose   string    `json:"purpose"`
	Attempts  int       `json:"attempts"`
	ExpiresAt time.Time `json:"expiresAt"`
	Consumed  bool      `json:"consumed"`
	CreatedAt time.Time `json:"createdAt"`
}

type Wallet struct {
	ID        string    `json:"id"`
	UserID    string    `json:"userId"`
	Balance   int       `json:"balance"`
	CreatedAt time.Time `json:"createdAt"`
}

type WalletTransaction struct {
	ID          string    `json:"id"`
	WalletID    string    `json:"walletId"`
	Type        string    `json:"type"`
	Amount      int       `json:"amount"`
	Description *string   `json:"description,omitempty"`
	OrderID     *string   `json:"orderId,omitempty"`
	ReferenceID *string   `json:"referenceId,omitempty"`
	CreatedAt   time.Time `json:"createdAt"`
}
