/**
 * Greedy screen-space clustering, so overlapping couriers stay readable. Works
 * in world pixels, so the result only changes with zoom, never with panning.
 */
export type ClusterPoint = { key: string; lat: number; lng: number };

export type Cluster<T> = { lat: number; lng: number; members: T[] };

function worldPixels(lat: number, lng: number, zoom: number): [number, number] {
  const size = 512 * 2 ** zoom; // MapLibre zoom levels
  const sin = Math.sin((lat * Math.PI) / 180);
  return [((lng + 180) / 360) * size, (0.5 - Math.log((1 + sin) / (1 - sin)) / (4 * Math.PI)) * size];
}

export function clusterPoints<T extends ClusterPoint>(points: T[], zoom: number, radiusPx = 44): Cluster<T>[] {
  const out: Array<Cluster<T> & { x: number; y: number }> = [];
  // A grid of radius-sized cells keeps this linear for hundreds of markers.
  const grid = new Map<string, number[]>();
  for (const point of points) {
    const [x, y] = worldPixels(point.lat, point.lng, zoom);
    const cx = Math.floor(x / radiusPx);
    const cy = Math.floor(y / radiusPx);
    let found: (typeof out)[number] | undefined;
    for (let dx = -1; dx <= 1 && !found; dx += 1) {
      for (let dy = -1; dy <= 1 && !found; dy += 1) {
        const hit = grid.get(`${cx + dx},${cy + dy}`)?.find((i) => Math.hypot(out[i].x - x, out[i].y - y) <= radiusPx);
        if (hit !== undefined) found = out[hit];
      }
    }
    if (found) {
      const n = found.members.push(point);
      found.lat += (point.lat - found.lat) / n;
      found.lng += (point.lng - found.lng) / n;
      continue;
    }
    const cell = `${cx},${cy}`;
    grid.set(cell, [...(grid.get(cell) ?? []), out.length]);
    out.push({ x, y, lat: point.lat, lng: point.lng, members: [point] });
  }
  return out;
}
