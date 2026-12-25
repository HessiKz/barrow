package push

import "testing"

func TestValidateEndpointBlocksInternalTargets(t *testing.T) {
	for _, ok := range []string{"https://fcm.googleapis.com/fcm/send/x", "https://web.push.apple.com/x", "https://updates.push.services.mozilla.com:443/w"} {
		if err := ValidateEndpoint(ok); err != nil {
			t.Errorf("%s rejected", ok)
		}
	}
	for _, bad := range []string{"", "http://fcm.googleapis.com/x", "https://localhost/x", "https://db/x", "https://a.internal/x",
		"https://127.0.0.1/x", "https://169.254.169.254/latest", "https://192.168.1.1/x", "https://100.64.0.1/x",
		"https://[::ffff:127.0.0.1]/x", "https://[fd00::1]/x", "https://u:p@fcm.googleapis.com/x", "https://fcm.googleapis.com:8080/x"} {
		if err := ValidateEndpoint(bad); err == nil {
			t.Errorf("%s accepted", bad)
		}
	}
}

func TestDialGuardBlocksResolvedInternalAddress(t *testing.T) {
	if guardedDial("tcp", "127.0.0.1:443", nil) == nil || guardedDial("tcp", "10.1.2.3:443", nil) == nil {
		t.Fatal("internal address dialled")
	}
	if err := guardedDial("tcp", "142.250.1.1:443", nil); err != nil {
		t.Fatal(err)
	}
}
