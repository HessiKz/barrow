/** Deep links for opening a point in an outside navigation app. */

/** Open a point in Balad. */
export function baladPlaceUrl(lat: number, lng: number): string {
  return `https://balad.ir/location?latitude=${lat}&longitude=${lng}`;
}
