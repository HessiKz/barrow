'use client';

import { memo, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useOptionalLocation } from '@/components/geo/LocationProvider';
import { LocateIcon, MinusIcon, PlusIcon, UserIcon } from '@/components/icons/v2';
import { VehicleIcon } from '@/components/ui/vehicle-icon';
import { clusterPoints } from '@/lib/maps/cluster';
import { requestPosition } from '@/lib/geo/location';
import type { LatLng, MapEngine, MarkerHandle, Padding } from '@/lib/maps/engine';
import { createGlEngine } from '@/lib/maps/gl-engine';
import { insetVars, type MapInsets } from '@/lib/maps/insets';
import { MAP_COLORS, MAP_FONT } from '@/lib/maps/theme';
import { MapSkeleton } from '@/components/shared/MapSkeleton';

export type { MapInsets };

export type MapCameraCommand = {
  /** Monotonic sequence id so recentering to the exact same coordinates always runs. */
  id: number;
  center: [number, number];
  zoom?: number;
};

export type MapController = {
  /** Exact coordinates currently under the map centre. */
  center: () => { lat: number; lng: number } | null;
  /** Stops any running inertia or camera animation immediately. */
  stop: () => void;
};

export type MapMarker = {
  lat: number;
  lng: number;
  label?: string;
  icon?: 'start' | 'end' | 'courier';
  /** Stable identity: needed to be clickable and to glide instead of jumping. */
  id?: string;
  /** Courier markers: draws this vehicle (on_foot, two_wheel, hand_cart, four_wheel). */
  tier?: string;
  selected?: boolean;
};

interface MapProps {
  center?: [number, number];
  /** Explicit camera command (replaces coordinate nudging when recentering). */
  cameraCommand?: MapCameraCommand | null;
  /** Live handle for reading the exact point under the centre pin without waiting for debounce. */
  controllerRef?: React.MutableRefObject<MapController | null>;
  zoom?: number;
  className?: string;
  markers?: MapMarker[];
  /** Makes markers that have an `id` buttons, reachable by keyboard. */
  onMarkerClick?: (id: string) => void;
  /**
   * Pixels of the map covered by floating panels on each side. Controls,
   * attribution, the loading state and route framing stay clear of them.
   */
  insets?: MapInsets;
  polyline?: [number, number][];
  distanceMeters?: number;
  durationSec?: number;
  onMapClick?: (lat: number, lng: number) => void;
  onMoveEnd?: (lat: number, lng: number) => void;
  onMoveStart?: () => void;
  picking?: boolean;
  fitPaddingBottom?: number;
  interactive?: boolean;
  /** Soft-pan map when courier marker moves */
  followCourier?: boolean;
  /** Zoom tighter on the route (courier overview) */
  fitTight?: boolean;
  /** Rotate camera so the route reads left–right (courier overview) */
  orientRouteHorizontal?: boolean;
  maxFitZoom?: number;
  showRouteChip?: boolean;
  /** Show a control that pans to the device location. Defaults to interactive maps. */
  showLocate?: boolean;
  /** Opt-in live traffic overlay and toggle (off by default so admin maps stay untouched). */
  showTraffic?: boolean;
  onLocate?: (lat: number, lng: number) => void;
  /** Shaded search radius around a point (courier radar). */
  circle?: { lat: number; lng: number; radiusM: number } | null;
  /** Smoothly frame these [lat, lng] points whenever the set changes. */
  fitPoints?: [number, number][];
}

type LiveMarker = { handle: MarkerHandle; at: LatLng; frame: number; host: HTMLElement };

/** A marker drawn by React into an element the engine positions. */
type View =
  | { key: string; host: HTMLElement; kind: 'courier'; marker: MapMarker }
  | { key: string; host: HTMLElement; kind: 'cluster'; at: LatLng; count: number; noun: string };

type Wanted = { key: string; at: LatLng } & (
  | { kind: 'pin' | 'courier'; marker: MapMarker }
  | { kind: 'cluster'; count: number; noun: string }
);

const COURIER_MOVE_MS = 900;
const TEHRAN: LatLng = [35.6892, 51.389];
/** Past this zoom couriers are shown one by one even if they overlap. */
const CLUSTER_MAX_ZOOM = 17;
const TRAFFIC_PREF_KEY = 'barrow.map.traffic';
const TRAFFIC_REFRESH_MS = 2 * 60_000;
const TRAFFIC_ERROR_RECHECK_MS = 5_000;

function readTrafficPref(): boolean {
  if (typeof window === 'undefined') return true;
  try {
    const raw = localStorage.getItem(TRAFFIC_PREF_KEY);
    if (raw === '0' || raw === 'false') return false;
    return true;
  } catch {
    return true;
  }
}

function writeTrafficPref(on: boolean) {
  try {
    localStorage.setItem(TRAFFIC_PREF_KEY, on ? '1' : '0');
  } catch {
    /* storage blocked */
  }
}

/** v2 icon style: 24 grid, 2.25 stroke, butt caps, mitred joins. */
function TrafficIcon({ size = 22 }: { size?: number }) {
  return (
    <svg
      viewBox="0 0 24 24"
      width={size}
      height={size}
      fill="none"
      stroke="currentColor"
      strokeWidth={2.25}
      strokeLinecap="butt"
      strokeLinejoin="miter"
      aria-hidden="true"
      focusable="false"
    >
      <path d="M7.5 3H16.5V21H7.5Z" />
      <path d="M4 7.5H7.5M16.5 7.5H20M4 12H7.5M16.5 12H20" />
      <circle cx="12" cy="7.5" r="1.65" fill="currentColor" stroke="none" />
      <circle cx="12" cy="12" r="1.65" fill="currentColor" stroke="none" />
      <circle cx="12" cy="16.5" r="1.65" fill="currentColor" stroke="none" />
    </svg>
  );
}

const reducedMotion = () =>
  typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

const motion = (ms: number) => (reducedMotion() ? 0 : ms);

function node(tag: string, className: string, ...children: Array<Node | string>) {
  const el = document.createElement(tag);
  el.className = className;
  // The map canvas is laid out left to right; our own text is Persian.
  if (className === 'bx-marker-host') el.dir = 'rtl';
  el.append(...children);
  return el;
}

/* Origin is the open ring, destination the pin (fixed markup; labels never go through innerHTML). */
const RING_SVG =
  '<svg width="28" height="28" viewBox="0 0 24 24" aria-hidden="true"><path d="M8.87 5.29A7.4 7.4 0 1 1 5.29 8.87" fill="none" stroke="#0B2B45" stroke-width="5.2"/></svg>';
const PIN_SVG =
  '<svg width="32" height="32" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 23 4.7 14.2A9 9 0 1 1 19.3 14.2ZM12 5.7A3.3 3.3 0 1 0 12 12.3 3.3 3.3 0 0 0 12 5.7Z" fill="#0B2B45" fill-rule="evenodd"/></svg>';

function glyph(svg: string) {
  const el = node('div', 'bx-pin-glyph');
  el.innerHTML = svg;
  return el;
}

/** Text goes in as text nodes, so a label can never inject markup. */
function pinElement(m: MapMarker, onPick?: () => void) {
  const start = m.icon === 'start';
  const text = m.label || (start ? 'مبدأ' : 'مقصد');
  const pin = node(
    onPick ? 'button' : 'div',
    `bx-pin ${start ? 'is-start' : 'is-end'}${m.selected ? ' is-selected' : ''}`,
    node('div', 'bx-pin-bubble', text),
    glyph(start ? RING_SVG : PIN_SVG),
  );
  if (onPick) {
    pin.setAttribute('type', 'button');
    pin.addEventListener('click', (e) => {
      e.stopPropagation(); // not also a click on the map
      onPick();
    });
  }
  return node('div', 'bx-marker-host', pin);
}

function CourierFace({
  marker,
  moving,
  showLabel,
  onPick,
}: {
  marker: MapMarker;
  moving: boolean;
  showLabel: boolean;
  onPick?: () => void;
}) {
  const name = marker.label || 'سفیر';
  const className = `bx-courier-marker${marker.selected ? ' is-selected' : ''}${moving || marker.selected ? ' is-big' : ''}`;
  const inner = (
    <>
      {moving || marker.selected ? <span className="bx-courier-marker-pulse" aria-hidden="true" /> : null}
      <span className="bx-courier-marker-core" aria-hidden="true">
        {marker.tier ? (
          <VehicleIcon
            tier={marker.tier}
            tone="sky"
            size={moving || marker.selected ? 33 : 27}
            state={moving ? 'moving' : marker.selected ? 'selected' : 'idle'}
          />
        ) : (
          <UserIcon size={24} />
        )}
      </span>
      {showLabel || marker.selected ? <span className="bx-courier-marker-label">{name}</span> : null}
    </>
  );
  if (!onPick) {
    return (
      <div className={className} role="img" aria-label={name}>
        {inner}
      </div>
    );
  }
  return (
    <button
      type="button"
      className={className}
      aria-label={name}
      aria-pressed={Boolean(marker.selected)}
      onClick={(e) => {
        e.stopPropagation();
        onPick();
      }}
    >
      {inner}
    </button>
  );
}

/** Keeps route framing inside what the panels leave visible. */
function fitPadding(base: Padding, insets: MapInsets | undefined, box: HTMLElement | null): Padding {
  // Room a marker and its label take around their point, plus 36px at the bottom
  // edge for the attribution and the control buttons on the right.
  const margin = { top: 88, right: 92, bottom: 96, left: 48 };
  const pad = { ...base, bottom: Math.max(base.bottom, margin.bottom) };
  for (const side of ['top', 'right', 'bottom', 'left'] as const) {
    const inset = insets?.[side];
    if (inset !== undefined) pad[side] = inset + margin[side];
  }
  // The engine refuses padding that leaves no room at all.
  const limit = (a: keyof Padding, b: keyof Padding, size: number) => {
    const room = Math.max(0, size - 80);
    if (!size || pad[a] + pad[b] <= room) return;
    const scale = room / (pad[a] + pad[b]);
    pad[a] = Math.floor(pad[a] * scale);
    pad[b] = Math.floor(pad[b] * scale);
  };
  limit('top', 'bottom', box?.clientHeight ?? 0);
  limit('left', 'right', box?.clientWidth ?? 0);
  return pad;
}

function near(a: number, b: number, eps = 1e-7) {
  return Math.abs(a - b) < eps;
}

/** Halfway along the line; vertices bunch up at bends, so not the middle one. */
function midpoint(line: LatLng[]): LatLng {
  const scale = Math.cos((line[0][0] * Math.PI) / 180);
  const lengths = line.slice(1).map((p, i) => Math.hypot(p[0] - line[i][0], (p[1] - line[i][1]) * scale));
  let left = lengths.reduce((a, b) => a + b, 0) / 2;
  for (let i = 0; i < lengths.length; i += 1) {
    if (lengths[i] >= left && lengths[i] > 0) {
      const t = left / lengths[i];
      return [line[i][0] + (line[i + 1][0] - line[i][0]) * t, line[i][1] + (line[i + 1][1] - line[i][1]) * t];
    }
    left -= lengths[i];
  }
  return line[0];
}

function polylineKey(polyline?: LatLng[]) {
  if (!polyline || polyline.length < 2) return '';
  const points = [polyline[0], polyline[Math.floor(polyline.length / 2)], polyline[polyline.length - 1]];
  return `${polyline.length}:${points.map(([a, b]) => `${a.toFixed(5)},${b.toFixed(5)}`).join(':')}`;
}

/** Geographic bearing 0–360 clockwise from north. */
function bearingDeg(a: LatLng, b: LatLng) {
  const toRad = (d: number) => (d * Math.PI) / 180;
  const φ1 = toRad(a[0]);
  const φ2 = toRad(b[0]);
  const Δλ = toRad(b[1] - a[1]);
  const y = Math.sin(Δλ) * Math.cos(φ2);
  const x = Math.cos(φ1) * Math.sin(φ2) - Math.sin(φ1) * Math.cos(φ2) * Math.cos(Δλ);
  return ((Math.atan2(y, x) * 180) / Math.PI + 360) % 360;
}

/**
 * Map bearing that lays the route horizontally.
 * Bearing = compass direction that points "up" on screen.
 */
function horizontalMapBearing(polyline: LatLng[]) {
  const travel = bearingDeg(polyline[0], polyline[polyline.length - 1]);
  // Travel to screen-right ⇒ up = travel − 90°; to screen-left ⇒ up = travel + 90°.
  const toRight = ((travel - 90) % 360 + 360) % 360;
  const toLeft = ((travel + 90) % 360 + 360) % 360;
  const norm = (d: number) => ((d + 540) % 360) - 180;
  return Math.abs(norm(toRight)) <= Math.abs(norm(toLeft)) ? toRight : toLeft;
}

/** Draws the route from origin to destination instead of popping it in. */
function revealRoute(engine: MapEngine, line: LatLng[]) {
  const duration = motion(700);
  if (!duration) {
    engine.setRoute(line);
    return () => {};
  }
  const started = performance.now();
  let frame = 0;
  const step = (now: number) => {
    const t = Math.min(1, Math.max(0, (now - started) / duration));
    const upto = Math.max(2, Math.ceil(line.length * (1 - Math.pow(1 - t, 3))));
    engine.setRoute(line.slice(0, upto));
    if (t < 1) frame = requestAnimationFrame(step);
  };
  frame = requestAnimationFrame(step);
  return () => cancelAnimationFrame(frame);
}

function moveMarker(live: LiveMarker, to: LatLng, duration: number) {
  cancelAnimationFrame(live.frame);
  const from = live.at;
  if (!duration) {
    live.at = to;
    live.handle.move(to);
    return;
  }
  const started = performance.now();
  const step = (now: number) => {
    const t = Math.min(1, Math.max(0, (now - started) / duration));
    live.at = [from[0] + (to[0] - from[0]) * t, from[1] + (to[1] - from[1]) * t];
    live.handle.move(live.at);
    if (t < 1) live.frame = requestAnimationFrame(step);
  };
  live.frame = requestAnimationFrame(step);
}

const MAP_STYLES = `
  .map-shell {
    overflow: hidden;
    position: relative;
    background: var(--bxm-land);
    isolation: isolate;
  }
  .map-shell,
  .map-shell .map-root {
    height: 100% !important;
    width: 100% !important;
    font-family: var(--bxm-font) !important;
  }
  .map-shell .maplibregl-canvas-container,
  .map-shell canvas.maplibregl-canvas {
    height: 100% !important;
    width: 100% !important;
  }
  .map-shell .map-root {
    isolation: isolate;
    opacity: 0;
    transition: opacity 320ms cubic-bezier(0.22, 1, 0.36, 1);
  }
  .map-shell.is-ready .map-root { opacity: 1; }
  .map-shell .leaflet-container { background: var(--bxm-land); font-family: var(--bxm-font); }
  .map-shell .leaflet-tile-pane { filter: saturate(0.45) hue-rotate(185deg) contrast(0.92) brightness(1.06); }
  .map-shell.is-locked,
  .map-shell.is-locked .maplibregl-canvas {
    pointer-events: none !important;
    touch-action: none !important;
    cursor: default !important;
  }
  .map-shell.is-picking .maplibregl-canvas {
    cursor: grab !important;
  }
  .map-shell.is-picking .maplibregl-canvas:active {
    cursor: grabbing !important;
  }
  .bx-map-attrib {
    position: absolute;
    z-index: 5;
    left: calc(var(--bxm-inset-left, 0px) + 8px);
    bottom: calc(var(--bxm-inset-bottom, 0px) + 6px);
    padding: 2px 8px;
    border-radius: 8px;
    background: color-mix(in srgb, var(--bxm-paper) 88%, transparent);
    color: var(--bxm-ink);
    font: 500 11px/1.5 var(--bxm-font);
    letter-spacing: normal;
    pointer-events: auto;
  }
  .bx-map-attrib a { color: inherit; text-decoration: none; }
  @media (hover: hover) {
    .bx-map-attrib a:hover { text-decoration: underline; }
  }
  .bx-map-offline {
    position: absolute;
    z-index: 6;
    left: calc(50% + (var(--bxm-inset-left, 0px) - var(--bxm-inset-right, 0px)) / 2);
    top: calc(50% + (var(--bxm-inset-top, 0px) - var(--bxm-inset-bottom, 0px)) / 2);
    transform: translate(-50%, -50%);
    display: flex;
    align-items: center;
    gap: 10px;
    padding: 8px 8px 8px 14px;
    border-radius: var(--r-surface, 20px);
    white-space: nowrap;
    background: var(--bxm-paper);
    color: var(--bxm-ink);
    font: 700 13px/1.5 var(--bxm-font);
    box-shadow: var(--shadow-float, 0 1px 2px rgb(11 43 69 / 0.1), 0 10px 28px -6px rgb(11 43 69 / 0.22));
    animation: bxMapIn 240ms var(--ease-out, ease) both;
  }
  .bx-map-error {
    position: absolute;
    inset: 0;
    display: grid;
    place-items: center;
    align-content: center;
    gap: 12px;
    background: var(--bxm-land);
    color: var(--bxm-ink);
    font-family: var(--bxm-font);
    font-weight: 700;
    font-size: 15px;
    z-index: 5;
    text-align: center;
    padding: 20px;
  }
  .bx-map-error p { margin: 0; }
  .bx-map-retry {
    border: none;
    border-radius: var(--r-control, 14px);
    min-height: 44px;
    padding: 0 18px;
    background: var(--bxm-ink);
    color: var(--bxm-paper);
    font-family: inherit;
    font-weight: 700;
    font-size: 14px;
    cursor: pointer;
    transition: transform 140ms var(--ease-out, ease);
  }
  .bx-map-retry:active { transform: scale(0.97); }
  .bx-map-retry:focus-visible,
  .bx-map-tool:focus-visible {
    outline: 3px solid var(--bxm-ink);
    outline-offset: 2px;
  }
  .bx-map-tools {
    position: absolute;
    z-index: 6;
    right: calc(var(--bxm-inset-right, 0px) + 12px);
    bottom: calc(var(--bxm-inset-bottom, 0px) + 18px + env(safe-area-inset-bottom, 0px));
    display: flex;
    flex-direction: column;
    align-items: flex-end;
    gap: 8px;
  }
  .bx-map-zoom {
    display: flex;
    flex-direction: column;
    overflow: hidden;
    border-radius: var(--r-control, 14px);
    box-shadow: var(--shadow-float, 0 1px 2px rgb(11 43 69 / 0.1), 0 10px 28px -6px rgb(11 43 69 / 0.22));
  }
  .bx-map-zoom .bx-map-tool + .bx-map-tool {
    border-top: 1.5px solid var(--bxm-line);
  }
  .bx-map-tool {
    width: 44px;
    height: 44px;
    border: none;
    border-radius: var(--r-control, 14px);
    background: var(--bxm-paper);
    color: var(--bxm-ink);
    box-shadow: var(--shadow-float, 0 1px 2px rgb(11 43 69 / 0.1), 0 10px 28px -6px rgb(11 43 69 / 0.22));
    display: grid;
    place-items: center;
    cursor: pointer;
    touch-action: manipulation;
    transition: transform 140ms var(--ease-out, ease), background-color 160ms ease, color 160ms ease;
  }
  .bx-map-tool:active { transform: scale(0.94); }
  @media (hover: hover) {
    .bx-map-tool:hover { background: var(--bxm-sky-tint); }
  }
  .bx-map-zoom .bx-map-tool {
    box-shadow: none;
    border-radius: 0;
  }
  .bx-map-traffic {
    border-radius: 50%;
  }
  .bx-map-traffic.is-active {
    background: var(--bxm-accent);
    color: var(--bxm-ink);
  }
  @media (hover: hover) {
    .bx-map-traffic.is-active:hover { background: var(--bxm-accent); }
  }
  .bx-map-locate:disabled { opacity: 0.6; cursor: wait; }
  .bx-map-locate.is-busy { animation: bxLocatePulse 0.9s ease-in-out infinite; }
  @keyframes bxLocatePulse { 50% { transform: scale(0.94); } }
  .bx-map-locate-hint {
    position: absolute;
    z-index: 6;
    right: calc(var(--bxm-inset-right, 0px) + 64px);
    bottom: calc(var(--bxm-inset-bottom, 0px) + 24px);
    padding: 6px 12px;
    border-radius: var(--r-control, 14px);
    background: var(--bxm-ink);
    color: var(--bxm-paper);
    font-size: 13px;
    font-weight: 700;
    font-family: var(--bxm-font);
    box-shadow: var(--shadow-float, 0 1px 2px rgb(11 43 69 / 0.1), 0 10px 28px -6px rgb(11 43 69 / 0.22));
    animation: bxMapIn 200ms var(--ease-out, ease) both;
  }
  .bx-pin {
    border: 0;
    padding: 0;
    background: none;
    width: 58px;
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 2px;
    font-family: var(--bxm-font);
    pointer-events: none;
  }
  .bx-pin-bubble {
    padding: 2px 12px;
    border-radius: 10px;
    background: var(--bxm-ink);
    color: var(--bxm-paper);
    font-size: 13px;
    font-weight: 700;
    line-height: 1.75;
    white-space: nowrap;
    box-shadow: var(--shadow-float, 0 1px 2px rgb(11 43 69 / 0.1), 0 10px 28px -6px rgb(11 43 69 / 0.22));
  }
  .bx-pin-glyph { display: flex; line-height: 0; transition: transform 180ms var(--ease-out, ease); transform-origin: bottom; }
  .bx-pin.is-selected .bx-pin-glyph { transform: scale(1.3); }
  .bx-courier-marker {
    position: relative;
    width: 52px;
    height: 52px;
    display: grid;
    place-items: center;
    padding: 0;
    border: 0;
    background: none;
    pointer-events: none;
    font-family: var(--bxm-font);
  }
  .bx-courier-marker.is-big { width: 62px; height: 62px; }
  /* The chosen pickup stays on top of its neighbours. */
  .bx-marker-host:has(.bx-pin.is-selected) { z-index: 3; }
  button.bx-courier-marker,
  button.bx-pin,
  .bx-cluster { pointer-events: auto; cursor: pointer; }
  .bx-courier-marker-pulse {
    position: absolute;
    inset: 0;
    border-radius: 50%;
    background: color-mix(in srgb, var(--bxm-accent) 45%, transparent);
    animation: bxCourierPulse 2s ease-out infinite;
  }
  .bx-courier-marker-core {
    position: relative;
    width: 100%;
    height: 100%;
    border-radius: 50%;
    display: grid;
    place-items: center;
    background: var(--bxm-accent);
    color: var(--bxm-ink);
    border: 4px solid var(--bxm-paper);
    box-shadow: var(--shadow-float, 0 1px 2px rgb(11 43 69 / 0.1), 0 10px 28px -6px rgb(11 43 69 / 0.22));
  }
  .bx-courier-marker.is-selected { z-index: 2; }
  .bx-courier-marker.is-selected .bx-courier-marker-core { border-color: var(--bxm-ink); }
  button.bx-courier-marker:focus-visible .bx-courier-marker-core,
  button.bx-pin:focus-visible .bx-pin-bubble,
  .bx-cluster:focus-visible {
    outline: 3px solid var(--bxm-ink);
    outline-offset: 2px;
  }
  button.bx-courier-marker:focus-visible { outline: none; }
  .bx-courier-marker-label {
    position: absolute;
    top: calc(100% + 4px);
    padding: 2px 10px;
    border-radius: 10px;
    background: var(--bxm-ink);
    color: var(--bxm-paper);
    font-size: 12px;
    font-weight: 700;
    line-height: 1.5;
    white-space: nowrap;
    max-width: 140px;
    overflow: hidden;
    text-overflow: ellipsis;
    box-shadow: var(--shadow-float, 0 1px 2px rgb(11 43 69 / 0.1), 0 10px 28px -6px rgb(11 43 69 / 0.22));
  }
  .bx-cluster {
    width: 44px;
    height: 44px;
    border-radius: 50%;
    border: 4px solid var(--bxm-paper);
    background: var(--bxm-ink);
    color: var(--bxm-paper);
    font: 800 15px/1 var(--bxm-font);
    box-shadow: var(--shadow-float, 0 1px 2px rgb(11 43 69 / 0.1), 0 10px 28px -6px rgb(11 43 69 / 0.22));
    transition: transform 140ms var(--ease-out, ease);
  }
  .bx-cluster:active { transform: scale(0.94); }
  @keyframes bxCourierPulse {
    0% { transform: scale(0.8); opacity: 0.9; }
    100% { transform: scale(1.9); opacity: 0; }
  }
  .bx-route-chip {
    background: var(--bxm-ink);
    color: var(--bxm-paper);
    padding: 2px 12px;
    border-radius: 10px;
    font-family: var(--bxm-font);
    font-size: 13px;
    font-weight: 700;
    line-height: 1.75;
    white-space: nowrap;
    box-shadow: var(--shadow-float, 0 1px 2px rgb(11 43 69 / 0.1), 0 10px 28px -6px rgb(11 43 69 / 0.22));
    /* Sits above the line, clear of a courier who is halfway. */
    translate: 0 -30px;
  }
  .bx-marker-host { pointer-events: none; }
  .bx-marker-host > * { animation: bxMapIn 320ms cubic-bezier(0.22, 1, 0.36, 1) both; }
  .bx-me-dot {
    display: block;
    width: 16px;
    height: 16px;
    border-radius: 50%;
    background: var(--bxm-me);
    border: 3px solid var(--bxm-paper);
    box-shadow: 0 0 0 7px color-mix(in srgb, var(--bxm-me) 20%, transparent);
  }
  /* "translate" rather than "transform", which positions some of these. */
  @keyframes bxMapIn { from { opacity: 0; translate: 0 6px; } }
  @media (prefers-reduced-motion: reduce) {
    .map-shell, .map-shell * { animation: none !important; transition: none !important; }
  }
`;

export const Map = memo(function Map({
  center,
  cameraCommand,
  controllerRef,
  zoom = 15,
  className,
  markers,
  polyline,
  distanceMeters,
  durationSec,
  onMapClick,
  onMoveEnd,
  onMoveStart,
  picking = false,
  fitPaddingBottom = 40,
  interactive = true,
  followCourier = false,
  fitTight = false,
  orientRouteHorizontal = false,
  maxFitZoom = 15,
  showRouteChip = true,
  showLocate,
  showTraffic = false,
  onLocate,
  circle,
  fitPoints,
  onMarkerClick,
  insets,
}: MapProps) {
  const mapRef = useRef<HTMLDivElement>(null);
  const engineRef = useRef<MapEngine | null>(null);
  // Callbacks and first-paint values are read through a ref so that changing
  // props never recreates the map.
  const latest = useRef({ center, zoom, interactive, onMapClick, onMoveEnd, onMoveStart, onLocate, onMarkerClick, insets });
  latest.current = { center, zoom, interactive, onMapClick, onMoveEnd, onMoveStart, onLocate, onMarkerClick, insets };

  const loc = useOptionalLocation();
  const locateEnabled = showLocate ?? interactive;
  const [locBusy, setLocBusy] = useState(false);
  const [locHint, setLocHint] = useState('');
  const [located, setLocated] = useState<{ lat: number; lng: number } | null>(null);
  const [bootKey, setBootKey] = useState(0);
  const [useDom, setUseDom] = useState(false);
  const [ready, setReady] = useState(0);
  const [painted, setPainted] = useState(false);
  const [basemap, setBasemap] = useState<'vector' | 'raster'>('vector');
  const [offline, setOffline] = useState(false);
  const [failed, setFailed] = useState(false);
  const [views, setViews] = useState<View[]>([]);
  const [zoomLevel, setZoomLevel] = useState(zoom);
  const [trafficAvailable, setTrafficAvailable] = useState(false);
  const [trafficAttribution, setTrafficAttribution] = useState('');
  const [trafficOn, setTrafficOn] = useState<boolean>(readTrafficPref);
  const [trafficVersion, setTrafficVersion] = useState(0);
  const lastTrafficRefresh = useRef(0);
  const trafficAvailableRef = useRef(false);
  trafficAvailableRef.current = trafficAvailable;
  const trafficCheckRef = useRef<(opts?: { refreshTiles?: boolean; fromError?: boolean }) => void>(() => undefined);
  const controllerTargetRef = useRef(controllerRef);
  controllerTargetRef.current = controllerRef;
  const insetKey = `${insets?.top}|${insets?.right}|${insets?.bottom}|${insets?.left}`;

  const skipNextCenter = useRef(false);
  /** Middle of the uncovered part of the map, relative to the middle of the map. */
  const visibleOffset = (): [number, number] => {
    const i = latest.current.insets;
    const padding = fitPaddingRef.current;
    const bottom = i?.bottom ?? (padding >= 200 && !fitTight ? padding - 24 : 0);
    return [((i?.left ?? 0) - (i?.right ?? 0)) / 2, ((i?.top ?? 0) - bottom) / 2];
  };
  const fitPointsRef = useRef(fitPoints);
  fitPointsRef.current = fitPoints;
  const fitPaddingRef = useRef(fitPaddingBottom);
  fitPaddingRef.current = fitPaddingBottom;

  const live = useRef(new globalThis.Map<string, LiveMarker>());
  const chip = useRef<MarkerHandle | null>(null);
  const lastPolylineKey = useRef('');
  const lastFittedPolylineKey = useRef('');
  const lastCenterRef = useRef<LatLng | null>(null);
  const lastZoomRef = useRef(zoom);
  const lastFitPointsKey = useRef('');
  const lastCommandId = useRef(0);

  useEffect(() => {
    const container = mapRef.current;
    if (!container) return;
    let cancelled = false;
    let engine: MapEngine | null = null;
    let observer: ResizeObserver | null = null;
    setReady(0);
    setPainted(false);
    setOffline(false);
    setFailed(false);

    const start = latest.current;
    const options = {
      container,
      center: start.center ?? TEHRAN,
      zoom: start.zoom,
      interactive: start.interactive,
      events: {
        ready: () => {
          if (cancelled) return;
          setReady((n) => n + 1);
          setZoomLevel(start.zoom);
          if (start.interactive && !start.center) {
            queueMicrotask(() => {
              const c = engine?.center();
              if (c && !cancelled) latest.current.onMoveEnd?.(c.lat, c.lng);
            });
          }
        },
        painted: () => !cancelled && setPainted(true),
        basemap: (kind: 'vector' | 'raster') => !cancelled && setBasemap(kind),
        offline: (value: boolean) => !cancelled && setOffline(value),
        dead: () => !cancelled && setUseDom(true),
        // Half steps: clusters need not be redone for every wheel tick.
        zoomEnd: (z: number) => !cancelled && setZoomLevel(Math.round(z * 2) / 2),
        click: (lat: number, lng: number) => latest.current.onMapClick?.(lat, lng),
        moveStart: () => latest.current.onMoveStart?.(),
        moveEnd: (lat: number, lng: number) => latest.current.onMoveEnd?.(lat, lng),
        trafficError: () => {
          if (!cancelled) trafficCheckRef.current({ fromError: true });
        },
      },
    };
    const adopt = (created: MapEngine) => {
      engine = created;
      engineRef.current = created;
      if (controllerTargetRef.current) {
        controllerTargetRef.current.current = {
          center: () => {
            const c = created.center();
            return { lat: c.lat, lng: c.lng };
          },
          stop: () => created.stop(),
        };
      }
      lastCenterRef.current = start.center ?? null;
      observer = new ResizeObserver(() => created.resize());
      observer.observe(container);
    };

    if (useDom) {
      import('@/lib/maps/raster-engine')
        .then(({ createRasterEngine }) => {
          if (!cancelled) adopt(createRasterEngine(options));
        })
        .catch(() => !cancelled && setFailed(true));
    } else {
      try {
        adopt(createGlEngine(options));
      } catch (err) {
        console.warn('map: WebGL unavailable, using the DOM renderer', err);
        setUseDom(true);
      }
    }

    // Never leave the loading cover up: the error banner takes over from here.
    const giveUp = window.setTimeout(() => setPainted(true), 20_000);
    const onStageSettled = () => engine?.resize();
    window.addEventListener('barrow:stage-settled', onStageSettled);
    const markersNow = live.current;

    return () => {
      cancelled = true;
      window.clearTimeout(giveUp);
      window.removeEventListener('barrow:stage-settled', onStageSettled);
      observer?.disconnect();
      markersNow.forEach((m) => {
        cancelAnimationFrame(m.frame);
        m.handle.remove();
      });
      markersNow.clear();
      setViews([]);
      chip.current?.remove();
      chip.current = null;
      engine?.destroy();
      engineRef.current = null;
      if (controllerTargetRef.current) controllerTargetRef.current.current = null;
      lastPolylineKey.current = '';
      lastFittedPolylineKey.current = '';
      lastFitPointsKey.current = '';
      lastCenterRef.current = null;
      lastCommandId.current = 0;
    };
  }, [bootKey, useDom]);

  // Poll /api/maps/traffic/status on boot, after any traffic tile error, and every 2 minutes
  // (including while unavailable so the toggle and lines come back when the server recovers).
  useEffect(() => {
    if (!showTraffic || useDom) {
      trafficCheckRef.current = () => undefined;
      setTrafficAvailable(false);
      setTrafficAttribution('');
      return;
    }
    const ctrl = new AbortController();
    let inFlight = false;
    let lastErrorCheck = 0;

    const checkStatus = async ({ refreshTiles = false, fromError = false } = {}) => {
      if (ctrl.signal.aborted || inFlight) return;
      const now = Date.now();
      if (fromError && now - lastErrorCheck < TRAFFIC_ERROR_RECHECK_MS) return;
      if (fromError) lastErrorCheck = now;
      inFlight = true;
      try {
        const res = await fetch('/api/maps/traffic/status', { cache: 'no-store', signal: ctrl.signal });
        if (ctrl.signal.aborted) return;
        lastTrafficRefresh.current = Date.now();
        if (!res.ok) {
          setTrafficAvailable(false);
          return;
        }
        const data = (await res.json()) as { available?: boolean; attribution?: string };
        if (ctrl.signal.aborted) return;
        const avail = data?.available === true;
        const attr = typeof data?.attribution === 'string' ? data.attribution.trim() : '';
        if (attr) setTrafficAttribution(attr);
        if (avail) {
          const recovered = !trafficAvailableRef.current;
          setTrafficAvailable(true);
          if (refreshTiles || recovered) setTrafficVersion((v) => v + 1);
        } else {
          setTrafficAvailable(false);
        }
      } catch {
        /* network hiccup or abort: keep current state until next check */
      } finally {
        inFlight = false;
      }
    };

    trafficCheckRef.current = (opts) => {
      void checkStatus(opts);
    };
    void checkStatus({ refreshTiles: false });

    const onTick = () => {
      if (typeof document !== 'undefined' && document.hidden) return;
      void checkStatus({ refreshTiles: true });
    };
    const id = window.setInterval(onTick, TRAFFIC_REFRESH_MS);
    const onVisibility = () => {
      if (!document.hidden && Date.now() - lastTrafficRefresh.current >= TRAFFIC_REFRESH_MS) {
        onTick();
      }
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      ctrl.abort();
      trafficCheckRef.current = () => undefined;
      window.clearInterval(id);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [showTraffic, useDom, bootKey]);

  // Push traffic visibility and refresh version into the MapLibre engine.
  useEffect(() => {
    if (!ready || useDom) return;
    engineRef.current?.setTraffic?.(showTraffic && trafficAvailable && trafficOn, trafficVersion);
  }, [ready, useDom, showTraffic, trafficAvailable, trafficOn, trafficVersion]);

  // Tiles that failed while offline are fetched again once back online.
  useEffect(() => {
    if (!offline) return;
    const retry = () => setBootKey((k) => k + 1);
    window.addEventListener('online', retry);
    return () => window.removeEventListener('online', retry);
  }, [offline]);

  useEffect(() => {
    if (ready) engineRef.current?.setInteractive(interactive, picking);
  }, [picking, interactive, ready]);

  // Explicit camera command: always honours the exact point, even if equal to last center.
  useEffect(() => {
    const engine = engineRef.current;
    if (!ready || !engine || !cameraCommand || cameraCommand.id === lastCommandId.current) return;
    lastCommandId.current = cameraCommand.id;
    lastCenterRef.current = cameraCommand.center;
    if (cameraCommand.zoom !== undefined) lastZoomRef.current = cameraCommand.zoom;
    engine.easeTo({
      center: cameraCommand.center,
      ...(cameraCommand.zoom !== undefined ? { zoom: cameraCommand.zoom } : {}),
      duration: motion(engine.contains(cameraCommand.center) ? 450 : 700),
    });
  }, [cameraCommand, ready]);

  useEffect(() => {
    const engine = engineRef.current;
    if (!engine || !center) return;
    if (skipNextCenter.current) {
      skipNextCenter.current = false;
      lastCenterRef.current = center;
      return;
    }
    const prev = lastCenterRef.current;
    if (prev && near(prev[0], center[0], 1e-5) && near(prev[1], center[1], 1e-5)) return;
    if (picking && engine.contains(center)) {
      const cur = engine.center();
      if (near(cur.lat, center[0], 1.5e-4) && near(cur.lng, center[1], 1.5e-4)) {
        lastCenterRef.current = center;
        return;
      }
    }
    lastCenterRef.current = center;
    const zoomChanged = lastZoomRef.current !== zoom;
    lastZoomRef.current = zoom;
    // Keep the user's zoom unless the caller explicitly asks for a new one.
    engine.easeTo({
      center,
      ...(zoomChanged ? { zoom } : {}),
      duration: motion(engine.contains(center) ? 450 : 700),
    });
  }, [center, zoom, picking, ready]);

  useEffect(() => {
    if (ready) engineRef.current?.setCircle(circle ?? null);
  }, [circle, ready]);

  useEffect(() => {
    const engine = engineRef.current;
    if (!ready || !engine || !fitPoints || fitPoints.length === 0) return;
    const key = `${insetKey}|${fitPoints.map(([a, b]) => `${a.toFixed(5)},${b.toFixed(5)}`).join('|')}`;
    if (key === lastFitPointsKey.current) return;
    lastFitPointsKey.current = key;
    if (fitPoints.length === 1) {
      engine.easeTo({ center: fitPoints[0], zoom: Math.max(engine.zoom(), 15), duration: motion(650) });
      return;
    }
    engine.fit(fitPoints, {
      padding: fitPadding(
        { top: 90, bottom: Math.max(60, fitPaddingRef.current), left: 48, right: 48 },
        latest.current.insets,
        mapRef.current,
      ),
      maxZoom: maxFitZoom,
      duration: motion(750),
    });
  }, [fitPoints, ready, maxFitZoom, insetKey]);

  const clickable = Boolean(onMarkerClick);
  useEffect(() => {
    const engine = engineRef.current;
    if (!ready || !engine) return;

    const counts: Record<string, number> = {};
    const wanted: Wanted[] = [];
    const couriers: Array<{ key: string; lat: number; lng: number; marker: MapMarker }> = [];
    // Clickable pickup pins (the radar's offers) group like couriers; the selected one never does.
    const offers: Array<{ key: string; lat: number; lng: number; marker: MapMarker }> = [];
    markers?.forEach((m) => {
      const courier = m.icon === 'courier';
      // A pin's text is baked into its element, so it is part of its identity.
      const group = courier
        ? m.id ?? `courier|${m.label ?? ''}`
        : `${m.icon ?? 'end'}|${m.id ?? ''}|${m.label ?? ''}|${m.selected ? 1 : 0}|${clickable ? 1 : 0}`;
      counts[group] = (counts[group] ?? 0) + 1;
      const key = `${group}#${counts[group]}`;
      if (!courier && clickable && m.icon === 'start' && m.id && !m.selected && zoomLevel < CLUSTER_MAX_ZOOM) {
        offers.push({ key, lat: m.lat, lng: m.lng, marker: m });
      } else if (!courier) wanted.push({ key, at: [m.lat, m.lng], kind: 'pin', marker: m });
      else if (m.selected || zoomLevel >= CLUSTER_MAX_ZOOM) wanted.push({ key, at: [m.lat, m.lng], kind: 'courier', marker: m });
      else couriers.push({ key, lat: m.lat, lng: m.lng, marker: m });
    });
    for (const group of clusterPoints(couriers, zoomLevel)) {
      const [first] = group.members;
      if (group.members.length === 1) {
        wanted.push({ key: first.key, at: [first.lat, first.lng], kind: 'courier', marker: first.marker });
      } else {
        wanted.push({ key: `cluster:${first.key}`, at: [group.lat, group.lng], kind: 'cluster', count: group.members.length, noun: 'سفیر' });
      }
    }
    // Wider than the courier radius: a price bubble is about 56px across.
    for (const group of clusterPoints(offers, zoomLevel, 56)) {
      const [first] = group.members;
      if (group.members.length === 1) {
        wanted.push({ key: first.key, at: [first.lat, first.lng], kind: 'pin', marker: first.marker });
      } else {
        wanted.push({ key: `offers:${first.key}`, at: [group.lat, group.lng], kind: 'cluster', count: group.members.length, noun: 'سفارش' });
      }
    }

    const seen = new Set<string>();
    const nextViews: View[] = [];
    let courierMoved: LatLng | null = null;
    for (const item of wanted) {
      seen.add(item.key);
      let existing = live.current.get(item.key);
      if (!existing) {
        const id = item.kind === 'pin' ? item.marker.id : undefined;
        const host =
          item.kind === 'pin'
            ? pinElement(item.marker, id && clickable ? () => latest.current.onMarkerClick?.(id) : undefined)
            : node('div', 'bx-marker-host');
        const handle = engine.addMarker(host, item.at, item.kind === 'pin' ? 'bottom' : 'center');
        existing = { handle, host, at: item.at, frame: 0 };
        live.current.set(item.key, existing);
        if (item.kind === 'courier') courierMoved ??= item.at;
      } else if (!near(existing.at[0], item.at[0], 1e-6) || !near(existing.at[1], item.at[1], 1e-6)) {
        moveMarker(existing, item.at, item.kind === 'courier' ? motion(COURIER_MOVE_MS) : 0);
        if (item.kind === 'courier') courierMoved ??= item.at;
      }
      if (item.kind === 'courier') nextViews.push({ key: item.key, host: existing.host, kind: 'courier', marker: item.marker });
      if (item.kind === 'cluster') {
        nextViews.push({ key: item.key, host: existing.host, kind: 'cluster', at: item.at, count: item.count, noun: item.noun });
      }
    }

    live.current.forEach((m, key) => {
      if (seen.has(key)) return;
      cancelAnimationFrame(m.frame);
      m.handle.remove();
      live.current.delete(key);
    });
    setViews(nextViews);

    if (followCourier && courierMoved && interactive) {
      skipNextCenter.current = true;
      engine.easeTo({ center: courierMoved, duration: motion(COURIER_MOVE_MS), offset: visibleOffset() });
    }
  }, [markers, ready, followCourier, interactive, zoomLevel, clickable]);

  // The user's own position, only when the device has actually reported it.
  const me = located ?? loc?.coords ?? null;
  const meLat = me?.lat;
  const meLng = me?.lng;
  useEffect(() => {
    const engine = engineRef.current;
    if (!ready || !engine || !locateEnabled || meLat === undefined || meLng === undefined) return;
    const dot = engine.addMarker(node('div', 'bx-marker-host', node('span', 'bx-me-dot')), [meLat, meLng], 'center');
    return () => dot.remove();
  }, [meLat, meLng, ready, locateEnabled]);

  const routeKey = polylineKey(polyline);
  const lineRef = useRef(polyline);
  lineRef.current = polyline;

  useEffect(() => {
    const engine = engineRef.current;
    const line = lineRef.current;
    if (!ready || !engine) return;
    if (!routeKey || !line) {
      if (lastPolylineKey.current) engine.setRoute(null);
      lastPolylineKey.current = '';
      lastFittedPolylineKey.current = '';
      return;
    }
    if (routeKey === lastPolylineKey.current) return;
    lastPolylineKey.current = routeKey;
    const stop = revealRoute(engine, line);
    return () => {
      stop();
      lastPolylineKey.current = '';
    };
  }, [routeKey, ready]);

  useEffect(() => {
    const engine = engineRef.current;
    const line = lineRef.current;
    chip.current?.remove();
    chip.current = null;
    if (!ready || !engine || !routeKey || !line || !distanceMeters || !showRouteChip) return;
    const km = Number((distanceMeters / 1000).toFixed(1)).toLocaleString('fa-IR');
    const mins =
      typeof durationSec === 'number' && Number.isFinite(durationSec)
        ? Math.max(1, Math.round(durationSec / 60)).toLocaleString('fa-IR')
        : null;
    const text = `${km} کیلومتر${mins ? ` · ${mins} دقیقه` : ''}`;
    chip.current = engine.addMarker(
      node('div', 'bx-marker-host', node('div', 'bx-route-chip', text)),
      midpoint(line),
      'center',
    );
  }, [routeKey, distanceMeters, durationSec, showRouteChip, ready]);

  useEffect(() => {
    const engine = engineRef.current;
    const line = lineRef.current;
    if (!ready || !engine || !routeKey || !line) return;
    const oriented = orientRouteHorizontal && !interactive;
    const fitKey = `${routeKey}|h:${oriented ? '1' : '0'}|${fitPaddingBottom}|${insetKey}`;
    if (fitKey === lastFittedPolylineKey.current) return;

    const timer = window.setTimeout(() => {
      lastFittedPolylineKey.current = fitKey;
      engine.resize();
      const height = mapRef.current?.clientHeight || 600;
      const bottom = fitTight
        ? Math.max(0, fitPaddingRef.current)
        : Math.min(fitPaddingRef.current, Math.max(120, Math.round(height * 0.36)));
      const side = fitTight ? (oriented ? 48 : 40) : 24;
      const top = fitTight ? (oriented ? 72 : 80) : 88;
      skipNextCenter.current = true;
      try {
        // Markers the caller wants seen (the courier himself) are framed with the route.
        engine.fit(oriented || !fitPointsRef.current?.length ? line : [...line, ...fitPointsRef.current], {
          padding: fitPadding({ top, bottom, left: side, right: side }, latest.current.insets, mapRef.current),
          maxZoom: fitTight ? Math.min(maxFitZoom, oriented ? 16.5 : 17) : maxFitZoom,
          bearing: oriented ? horizontalMapBearing(line) : 0,
          duration: interactive ? motion(550) : 0,
        });
      } catch {
        /* padding larger than a collapsed container */
      }
    }, 120);
    return () => window.clearTimeout(timer);
  }, [routeKey, ready, fitPaddingBottom, fitTight, orientRouteHorizontal, interactive, maxFitZoom, insetKey]);

  useEffect(() => {
    if (!locHint) return;
    const t = window.setTimeout(() => setLocHint(''), 4000);
    return () => window.clearTimeout(t);
  }, [locHint]);

  const retry = () => setBootKey((k) => k + 1);

  const zoomBy = (delta: number) => {
    const engine = engineRef.current;
    if (engine) engine.easeTo({ zoom: engine.zoom() + delta, duration: motion(220) });
  };

  // Without `insets`, a large bottom padding still means a sheet covers that much.
  const bottomInset =
    insets?.bottom ?? (fitPaddingBottom >= 200 && !fitTight ? fitPaddingBottom - 24 : undefined);
  const vars = {
    '--bxm-land': MAP_COLORS.land,
    '--bxm-ink': MAP_COLORS.ink,
    '--bxm-paper': MAP_COLORS.paper,
    '--bxm-line': MAP_COLORS.line,
    '--bxm-sky-tint': MAP_COLORS.skyTint,
    '--bxm-accent': MAP_COLORS.accent,
    '--bxm-accent-deep': MAP_COLORS.accentDeep,
    '--bxm-start': MAP_COLORS.pinStart,
    '--bxm-end': MAP_COLORS.pinEnd,
    '--bxm-me': MAP_COLORS.userDot,
    '--bxm-font': MAP_FONT,
    ...insetVars({ ...insets, bottom: bottomInset }),
  } as React.CSSProperties;

  const trafficVisible = showTraffic && trafficAvailable && trafficOn && !useDom;
  const showTrafficToggle = showTraffic && trafficAvailable && !useDom && interactive;

  return (
    <>
      <div
        className={`map-shell h-full w-full ${picking ? 'is-picking' : ''} ${!interactive ? 'is-locked' : ''} ${painted ? 'is-ready' : ''} ${className ?? ''}`}
        style={{ height: '100%', width: '100%', ...vars }}
        role="region"
        aria-label="نقشه"
      >
        {/* A fresh element per renderer: neither one can reuse the other's DOM. */}
        <div key={useDom ? 'dom' : 'gl'} ref={mapRef} className="map-root" dir="ltr" />
        {!painted && !failed ? <MapSkeleton belowPin={picking} /> : null}
        {failed ? (
          <div className="bx-map-error" role="alert">
            <p>نقشه بارگذاری نشد</p>
            <button type="button" className="bx-map-retry" onClick={retry}>
              تلاش دوباره
            </button>
          </div>
        ) : null}
        {offline && !failed ? (
          <div className="bx-map-offline" role="status">
            <span>تصویر نقشه بارگذاری نشد</span>
            <button type="button" className="bx-map-retry" onClick={retry}>
              تلاش دوباره
            </button>
          </div>
        ) : null}
        <div className="bx-map-attrib" dir="ltr">
          <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer" tabIndex={interactive ? 0 : -1} data-no-transition="true">
            © OpenStreetMap
          </a>
          {basemap === 'vector' && !useDom ? <span> · OpenMapTiles · OpenFreeMap</span> : null}
          {trafficVisible && trafficAttribution ? (
            <>
              <span> · </span>
              <bdi dir="rtl">{`ترافیک: ${trafficAttribution}`}</bdi>
            </>
          ) : null}
        </div>
        {views.map((view) =>
          createPortal(
            view.kind === 'courier' ? (
              <CourierFace
                marker={view.marker}
                moving={followCourier}
                showLabel={views.length <= 3}
                onPick={
                  onMarkerClick && view.marker.id ? () => onMarkerClick(view.marker.id as string) : undefined
                }
              />
            ) : (
              <button
                type="button"
                className="bx-cluster"
                aria-label={`${view.count.toLocaleString('fa-IR')} ${view.noun}، بزرگنمایی`}
                onClick={(e) => {
                  e.stopPropagation();
                  const engine = engineRef.current;
                  engine?.easeTo({ center: view.at, zoom: engine.zoom() + 2, duration: motion(450), offset: visibleOffset() });
                }}
              >
                {view.count.toLocaleString('fa-IR')}
              </button>
            ),
            view.host,
            view.key,
          ),
        )}
        {locateEnabled || interactive ? (
          <div className="bx-map-tools">
            {showTrafficToggle ? (
              <button
                type="button"
                className={`bx-map-tool bx-map-traffic${trafficOn ? ' is-active' : ''}`}
                aria-label="ترافیک"
                aria-pressed={trafficOn}
                title="ترافیک"
                onClick={() => {
                  const next = !trafficOn;
                  setTrafficOn(next);
                  writeTrafficPref(next);
                }}
              >
                <TrafficIcon size={22} />
              </button>
            ) : null}
            {interactive ? (
              <div className="bx-map-zoom" role="group" aria-label="بزرگنمایی نقشه">
                <button type="button" className="bx-map-tool" aria-label="بزرگنمایی" onClick={() => zoomBy(1)}>
                  <PlusIcon size={22} />
                </button>
                <button type="button" className="bx-map-tool" aria-label="کوچک‌نمایی" onClick={() => zoomBy(-1)}>
                  <MinusIcon size={22} />
                </button>
              </div>
            ) : null}
            {locateEnabled ? (
              <button
                type="button"
                className={`bx-map-tool bx-map-locate${locBusy ? ' is-busy' : ''}`}
                aria-label="موقعیت من"
                title="موقعیت من"
                disabled={locBusy}
                onClick={async () => {
                  setLocHint('');
                  setLocBusy(true);
                  try {
                    const coords = loc ? await loc.request() : await requestPosition();
                    if (!coords) {
                      setLocHint('دسترسی موقعیت داده نشد');
                      return;
                    }
                    setLocated(coords);
                    const engine = engineRef.current;
                    if (engine) {
                      skipNextCenter.current = true;
                      engine.easeTo({
                        center: [coords.lat, coords.lng],
                        zoom: Math.max(engine.zoom(), 16),
                        duration: motion(650),
                        offset: visibleOffset(),
                      });
                    }
                    latest.current.onLocate?.(coords.lat, coords.lng);
                  } catch {
                    setLocHint('دسترسی موقعیت داده نشد');
                  } finally {
                    setLocBusy(false);
                  }
                }}
              >
                <LocateIcon size={24} />
              </button>
            ) : null}
          </div>
        ) : null}
        {locHint ? <div className="bx-map-locate-hint">{locHint}</div> : null}
      </div>
      <style>{MAP_STYLES}</style>
    </>
  );
});

export default Map;
