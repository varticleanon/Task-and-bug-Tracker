package auth

import (
	"strings"
	"testing"
)

func TestValidatePassword(t *testing.T) {
	cases := []struct {
		name string
		pass string
		ok   bool
	}{
		{"all classes and 8 chars", "Abcdef1!", true},
		{"seven chars", "Abcde1!", false},
		{"no uppercase", "abcdef1!", false},
		{"no lowercase", "ABCDEF1!", false},
		{"no digit", "Abcdefg!", false},
		{"no symbol", "Abcdefg1", false},
		{"over 128", "Aa1!" + strings.Repeat("x", 125), false},
	}

	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			err := ValidatePassword(tc.pass)
			if (err == nil) != tc.ok {
				t.Fatalf("ValidatePassword(%q) error = %v, want ok=%v", tc.pass, err, tc.ok)
			}
		})
	}
}
