package maps

import "strings"

var persian = strings.NewReplacer(
	"ي", "ی", "ى", "ی", "ك", "ک", "ـ", "",
	"0", "۰", "1", "۱", "2", "۲", "3", "۳", "4", "۴",
	"5", "۵", "6", "۶", "7", "۷", "8", "۸", "9", "۹",
	"٠", "۰", "١", "۱", "٢", "۲", "٣", "۳", "٤", "۴",
	"٥", "۵", "٦", "۶", "٧", "۷", "٨", "۸", "٩", "۹",
)

// NormalizeText unifies Arabic/Persian letter forms and digits, which is how
// Iranian names are mostly written in OpenStreetMap and how the app shows them.
func NormalizeText(s string) string {
	return strings.Join(strings.Fields(persian.Replace(s)), " ")
}
