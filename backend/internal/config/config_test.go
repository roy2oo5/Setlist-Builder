package config

import (
	"strings"
	"testing"
)

func TestLoadProxyTrust(t *testing.T) {
	tests := []struct {
		name       string
		secret     string
		flyApp     string
		wantSecret string
		wantOnFly  bool
		wantErr    string
	}{
		{name: "neither in development"},
		{name: "a long secret is kept", secret: strings.Repeat("s", 32), wantSecret: strings.Repeat("s", 32)},
		{name: "a short secret is refused", secret: "short", wantErr: "TRUSTED_PROXY_SECRET"},
		{name: "Fly is detected from FLY_APP_NAME", flyApp: "bandbook-api", wantOnFly: true},
	}
	for _, tc := range tests {
		t.Run(tc.name, func(t *testing.T) {
			t.Setenv("MONGODB_URI", "mongodb://localhost:27017")
			t.Setenv("TEAM_CODE_ENCRYPTION_KEY", strings.Repeat("ab", 32))
			t.Setenv("TRUSTED_PROXY_SECRET", tc.secret)
			t.Setenv("FLY_APP_NAME", tc.flyApp)

			cfg, err := Load()
			if tc.wantErr != "" {
				if err == nil || !strings.Contains(err.Error(), tc.wantErr) {
					t.Fatalf("Load() error = %v, want one naming %s", err, tc.wantErr)
				}
				return
			}
			if err != nil {
				t.Fatalf("Load() error = %v", err)
			}
			if cfg.TrustedProxySecret != tc.wantSecret || cfg.OnFly != tc.wantOnFly {
				t.Errorf("Load() = secret %q, onFly %v; want %q, %v", cfg.TrustedProxySecret, cfg.OnFly, tc.wantSecret, tc.wantOnFly)
			}
		})
	}
}

func TestLoadPhoneRegion(t *testing.T) {
	tests := []struct {
		name    string
		region  string
		want    string
		wantErr bool
	}{
		{name: "India when not set", want: "IN"},
		{name: "a region in any case", region: " us ", want: "US"},
		{name: "an unknown region is refused", region: "XX", wantErr: true},
	}
	for _, tc := range tests {
		t.Run(tc.name, func(t *testing.T) {
			t.Setenv("MONGODB_URI", "mongodb://localhost:27017")
			t.Setenv("TEAM_CODE_ENCRYPTION_KEY", strings.Repeat("ab", 32))
			t.Setenv("DEFAULT_PHONE_REGION", tc.region)

			cfg, err := Load()
			if tc.wantErr {
				if err == nil || !strings.Contains(err.Error(), "DEFAULT_PHONE_REGION") {
					t.Fatalf("Load() error = %v, want one naming DEFAULT_PHONE_REGION", err)
				}
				return
			}
			if err != nil {
				t.Fatalf("Load() error = %v", err)
			}
			if cfg.PhoneRegion != tc.want {
				t.Errorf("Load() PhoneRegion = %q, want %q", cfg.PhoneRegion, tc.want)
			}
		})
	}
}
