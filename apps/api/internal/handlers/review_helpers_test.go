package handlers

import "github.com/barrow/api/internal/services/otp"

type otpStore = otp.Store

func newMemoryOTP() otp.Store { return &otp.MemoryStore{} }

func otpKey(phone, purpose string) otp.Key { return otp.Key{Phone: phone, Purpose: purpose} }
