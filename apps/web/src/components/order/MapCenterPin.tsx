'use client';

/** Fixed center pin for Snapp-style map picking (HTML overlay, not a Leaflet marker). */
export function MapCenterPin({ label }: { label: string }) {
  return (
    <div className="map-center-pin" aria-hidden>
      <div className="map-center-pin-label">{label}</div>
      <div className="map-center-pin-stem">
        <span className="map-center-pin-head" />
        <span className="map-center-pin-shadow" />
      </div>
    </div>
  );
}

export default MapCenterPin;
