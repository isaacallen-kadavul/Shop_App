import { ApiError } from '../middleware/errors';

export type Position = [number, number];
export type Polygon = { type: 'Polygon'; coordinates: Position[][] };

export function validatePolygon(value: unknown): Polygon {
  const input = value as Partial<Polygon> | null;
  if (!input || input.type !== 'Polygon' || !Array.isArray(input.coordinates) || input.coordinates.length !== 1) {
    throw new ApiError(400, 'Provide a GeoJSON Polygon with one outer boundary ring.', 'INVALID_SERVICE_POLYGON');
  }
  const ring = input.coordinates[0];
  if (!Array.isArray(ring) || ring.length < 4 || ring.length > 1000) throw new ApiError(400, 'A service boundary needs 3 to 999 vertices.', 'INVALID_SERVICE_POLYGON');
  for (const point of ring) {
    if (!Array.isArray(point) || point.length !== 2 || !Number.isFinite(point[0]) || !Number.isFinite(point[1]) || point[0] < -180 || point[0] > 180 || point[1] < -90 || point[1] > 90) {
      throw new ApiError(400, 'Boundary coordinates must be valid longitude, latitude pairs.', 'INVALID_SERVICE_POLYGON');
    }
  }
  const first = ring[0]; const last = ring[ring.length - 1];
  if (first[0] !== last[0] || first[1] !== last[1]) throw new ApiError(400, 'The service boundary ring must be closed.', 'INVALID_SERVICE_POLYGON');
  let twiceArea = 0;
  for (let i = 0; i < ring.length - 1; i++) {
    twiceArea += ring[i][0] * ring[i + 1][1] - ring[i + 1][0] * ring[i][1];
    for (let j = i + 1; j < ring.length - 1; j++) {
      if (Math.abs(i - j) <= 1 || (i === 0 && j === ring.length - 2)) continue;
      if (segmentsIntersect(ring[i], ring[i + 1], ring[j], ring[j + 1])) throw new ApiError(400, 'The service boundary cannot cross itself.', 'INVALID_SERVICE_POLYGON');
    }
  }
  if (Math.abs(twiceArea) < 1e-12) throw new ApiError(400, 'The service boundary must enclose an area.', 'INVALID_SERVICE_POLYGON');
  return input as Polygon;
}

function orient(a: Position, b: Position, c: Position) { return (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]); }
function onSegment(a: Position, b: Position, p: Position) {
  return Math.abs(orient(a, b, p)) < 1e-10 && p[0] >= Math.min(a[0], b[0]) - 1e-10 && p[0] <= Math.max(a[0], b[0]) + 1e-10 && p[1] >= Math.min(a[1], b[1]) - 1e-10 && p[1] <= Math.max(a[1], b[1]) + 1e-10;
}
function segmentsIntersect(a: Position, b: Position, c: Position, d: Position) {
  const abC = orient(a, b, c); const abD = orient(a, b, d); const cdA = orient(c, d, a); const cdB = orient(c, d, b);
  return (abC * abD < 0 && cdA * cdB < 0) || onSegment(a, b, c) || onSegment(a, b, d) || onSegment(c, d, a) || onSegment(c, d, b);
}

export function pointInPolygon(polygon: Polygon, point: Position) {
  const ring = polygon.coordinates[0]; let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const a = ring[j]; const b = ring[i];
    if (onSegment(a, b, point)) return true;
    if ((b[1] > point[1]) !== (a[1] > point[1]) && point[0] < ((a[0] - b[0]) * (point[1] - b[1])) / (a[1] - b[1]) + b[0]) inside = !inside;
  }
  return inside;
}

function containsStrict(polygon: Polygon, point: Position) {
  const ring = polygon.coordinates[0]; let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const a = ring[j]; const b = ring[i];
    if (onSegment(a, b, point)) return false;
    if ((b[1] > point[1]) !== (a[1] > point[1]) && point[0] < ((a[0] - b[0]) * (point[1] - b[1])) / (a[1] - b[1]) + b[0]) inside = !inside;
  }
  return inside;
}

export function polygonsOverlap(a: Polygon, b: Polygon) {
  const ar = a.coordinates[0]; const br = b.coordinates[0];
  const sameRing = (left: Position[], right: Position[]) => {
    const l = left.slice(0, -1); const r = right.slice(0, -1);
    if (l.length !== r.length) return false;
    for (let start = 0; start < r.length; start++) {
      const forward = l.every((p, i) => p[0] === r[(start + i) % r.length][0] && p[1] === r[(start + i) % r.length][1]);
      const reverse = l.every((p, i) => p[0] === r[(start - i + r.length) % r.length][0] && p[1] === r[(start - i + r.length) % r.length][1]);
      if (forward || reverse) return true;
    }
    return false;
  };
  if (sameRing(ar, br)) return true;
  if (ar.slice(0, -1).some((p) => containsStrict(b, p)) || br.slice(0, -1).some((p) => containsStrict(a, p))) return true;
  for (let i = 0; i < ar.length - 1; i++) for (let j = 0; j < br.length - 1; j++) {
    const o1 = orient(ar[i], ar[i + 1], br[j]); const o2 = orient(ar[i], ar[i + 1], br[j + 1]);
    const o3 = orient(br[j], br[j + 1], ar[i]); const o4 = orient(br[j], br[j + 1], ar[i + 1]);
    if (o1 * o2 < 0 && o3 * o4 < 0) return true;
  }
  return false;
}
