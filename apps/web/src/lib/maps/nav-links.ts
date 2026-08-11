/** Deep links for Iranian navigation apps (Neshan / Balad). */

export type NavVehicle = 'd' | 'm' | 'b' | 'w';

export function vehicleForTier(tier?: string | null): NavVehicle {
  switch (tier) {
    case 'four_wheel':
    case 'hand_cart':
      return 'd';
    case 'two_wheel':
      return 'm';
    case 'on_foot':
    default:
      return 'w';
  }
}

/** Navigate to a point from the user's current GPS (omit origin). */
export function neshanNavigateUrl(lat: number, lng: number, vehicle: NavVehicle = 'w'): string {
  return `https://nshn.ir/?destination=${lat},${lng}&vehicle=${vehicle}`;
}

/** Show a point on Neshan (fallback if directions scheme fails). */
export function neshanPlaceUrl(lat: number, lng: number): string {
  return `https://nshn.ir/?lat=${lat}&lng=${lng}`;
}

/** Open a point in Balad. */
export function baladPlaceUrl(lat: number, lng: number): string {
  return `https://balad.ir/location?latitude=${lat}&longitude=${lng}`;
}

/** Route between two points in Neshan. */
export function neshanRouteUrl(
  originLat: number,
  originLng: number,
  destLat: number,
  destLng: number,
  vehicle: NavVehicle = 'w',
): string {
  return `https://nshn.ir/?origin=${originLat},${originLng}&destination=${destLat},${destLng}&vehicle=${vehicle}`;
}
