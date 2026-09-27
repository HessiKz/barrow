'use client';

/**
 * Fixed center pin for Snapp-style picking. The bubble and head are one
 * button: tapping the pin confirms the point under it.
 */
export function MapCenterPin({
  label,
  kind = 'origin',
  moving = false,
  onConfirm,
}: {
  label: string;
  kind?: 'origin' | 'dest';
  moving?: boolean;
  onConfirm?: () => void;
}) {
  return (
    <div className={`map-center-pin is-${kind}${moving ? ' is-moving' : ''}`}>
      <button
        type="button"
        className="map-center-pin-hit"
        onClick={onConfirm}
        disabled={moving || !onConfirm}
        aria-label={label}
      >
        <span className="map-center-pin-label">
          {label}
          {onConfirm ? (
            <span className="map-center-pin-ok" aria-hidden="true">
              <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round">
                <path d="m5 12.5 4.5 4.5L19 7.5" />
              </svg>
            </span>
          ) : null}
        </span>
        <span className="map-center-pin-stem">
          <span className="map-center-pin-head" />
        </span>
      </button>
      <span className="map-center-pin-shadow" aria-hidden="true" />
    </div>
  );
}

export default MapCenterPin;
