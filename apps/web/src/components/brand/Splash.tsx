import { LOGO_PATH } from '@/components/icons/vehicles/art';

/**
 * Runs in <head>, before the first paint. The opening plays once each time the app is
 * opened (once per tab session), never on admin or on the way back from the bank.
 * Browsers too old to draw it (before 2021) go straight to the app.
 * `on`: the sky covers the app and the page's own entrance waits.
 * `open`: the ring is opening and the page starts to move.
 */
export const SPLASH_SCRIPT = `try{(function(){var d=document.documentElement;if(!(window.CSS&&CSS.supports('inset','0')&&CSS.supports('clip-path','path("M0 0")')))return;if(/^\\/(admin|payment|dev)(\\/|$)/.test(location.pathname)||sessionStorage.getItem('app.opened'))return;sessionStorage.setItem('app.opened','1');d.setAttribute('data-splash','on');function n(e){return e.animationName==='bx-splash-out'||e.animationName==='bx-splash-fade'}function end(){d.removeAttribute('data-splash');removeEventListener('animationstart',s);removeEventListener('animationend',f);removeEventListener('animationcancel',f)}function s(e){if(e.animationName==='bx-splash-out')d.setAttribute('data-splash','open')}function f(e){if(n(e))end()}addEventListener('animationstart',s);addEventListener('animationend',f);addEventListener('animationcancel',f);setTimeout(end,6000)})()}catch(e){}`;

/** Lines that jump off the ground when the truck is set down. */
const SPARKS = [-164, -146, -34, -16];
/** Parcels: where each lands on the ring. The ring is drawn from the first to the last. */
const PARCELS = Array.from({ length: 12 }, (_, i) => 68 - i * 18);
/** Streaks past the camera on the way through the ring: angle, distance, length. */
const STREAKS = Array.from({ length: 16 }, (_, i) => [i * 22.5 + (i % 3) * 5, 150 + (i % 4) * 26, 34 + (i % 3) * 22] as const);

/**
 * The opening: a wheel drops, the logo grows out of it, the truck is set down, and the
 * app appears through the logo's own ring. HTML and CSS only, so it does not wait for
 * React; without JavaScript it never shows.
 *
 * Every moving part is an HTML box that changes only transform or opacity, so the
 * browser's compositor plays it while the main thread is busy starting the app. Boxes sit
 * in the logo's own 512 x 512 drawing units. Timing is in styles/splash.css.
 */
export function Splash() {
  return (
    <div className="bx-splash" aria-hidden="true">
      <div className="bx-splash-stage">
        <div className="bx-splash-fly">
          <i className="bx-splash-sky" />
          <i className="bx-splash-plug" />
          <i className="bx-splash-flash" />
          <svg className="bx-splash-streaks" viewBox="-256 -256 512 512" focusable="false">
            {STREAKS.map(([angle, from, length]) => (
              <line key={angle} x1={from} x2={from + length} y1="0" y2="0" transform={`rotate(${angle})`} />
            ))}
          </svg>
          <i className="bx-splash-ripple" />
          <i className="bx-splash-ripple is-second" />
          {SPARKS.map((angle) => (
            <span key={angle} className="bx-splash-spark" style={{ transform: `rotate(${angle}deg)` }}>
              <i />
            </span>
          ))}
          <i className="bx-splash-wheel" />
          <div className="bx-splash-tilt">
            {PARCELS.map((angle, i) => (
              <span key={angle} className="bx-splash-parcel" style={{ transform: `rotate(${angle}deg)` }}>
                <span style={{ animationDelay: `${120 + i * 24}ms` }}>
                  <i style={{ animationDelay: `${120 + i * 24}ms` }} />
                </span>
              </span>
            ))}
            <div className="bx-splash-logo" style={{ clipPath: `path('${LOGO_PATH}')` }}>
              <span className="bx-splash-slab">
                <i />
              </span>
              <span className="bx-splash-ring">
                <i />
                <i />
              </span>
              <i className="bx-splash-full" />
              <i className="bx-splash-glint" />
            </div>
          </div>
        </div>
      </div>
      <i className="bx-splash-beams" />
      <i className="bx-splash-road" />
      <span className="bx-splash-name">
        <b>بارو</b>
      </span>
    </div>
  );
}
