import { describe, expect, it } from 'vitest';
import { pointInPolygon, polygonsOverlap, validatePolygon } from '../src/services/geometry';

const square = (west: number, south: number, east: number, north: number) => validatePolygon({
  type: 'Polygon',
  coordinates: [[[west, south], [east, south], [east, north], [west, north], [west, south]]],
});

describe('service area geometry', () => {
  it('accepts a closed polygon with area and includes its boundary', () => {
    const polygon = square(0, 0, 1, 1);
    expect(pointInPolygon(polygon, [0.5, 0.5])).toBe(true);
    expect(pointInPolygon(polygon, [0, 0.5])).toBe(true);
    expect(pointInPolygon(polygon, [2, 2])).toBe(false);
  });

  it('rejects unclosed, zero-area, invalid-coordinate and self-intersecting rings', () => {
    expect(() => validatePolygon({ type: 'Polygon', coordinates: [[[0, 0], [1, 0], [1, 1], [0, 1]]] })).toThrow(/closed/);
    expect(() => validatePolygon({ type: 'Polygon', coordinates: [[[0, 0], [1, 1], [2, 2], [0, 0]]] })).toThrow(/area/);
    expect(() => validatePolygon({ type: 'Polygon', coordinates: [[[0, 0], [1, 1], [0, 1], [1, 0], [0, 0]]] })).toThrow(/cross itself/);
    expect(() => validatePolygon({ type: 'Polygon', coordinates: [[[200, 0], [201, 0], [201, 1], [200, 0]]] })).toThrow(/longitude/);
  });

  it('rejects overlapping or identical polygons and allows adjacent edges', () => {
    const a = square(0, 0, 1, 1);
    expect(polygonsOverlap(a, square(0.5, 0.5, 1.5, 1.5))).toBe(true);
    expect(polygonsOverlap(a, square(0, 0, 1, 1))).toBe(true);
    expect(polygonsOverlap(a, square(1, 0, 2, 1))).toBe(false);
  });
});
