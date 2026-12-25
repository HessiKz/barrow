package push

import "testing"

func TestEndpointRejectsMoreInwardAddresses(t *testing.T) {
	for _, u := range []string{"https://[fec0::1]/x", "https://[::7f00:1]/x", "https://[64:ff9b:1::a00:1]/x", "https://[2001::1]/x"} {
		if ValidateEndpoint(u) == nil {
			t.Errorf("accepted %s", u)
		}
	}
}
