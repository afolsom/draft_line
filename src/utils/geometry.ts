import { getStroke } from 'perfect-freehand';
import {
  AnchorSide,
  ArrowBinding,
  ArrowElement,
  BoardElement,
  Point,
  ShapeElement,
  StrokeElement,
  TextElement,
  Viewport,
} from '../types/board';

export interface Bounds {
  x: number;
  y: number;
  width: number;
  height: number;
}

export function screenToWorld(screen: Point, viewport: Viewport): Point {
  return {
    x: (screen.x - viewport.x) / viewport.zoom,
    y: (screen.y - viewport.y) / viewport.zoom,
  };
}

export function worldToScreen(world: Point, viewport: Viewport): Point {
  return {
    x: world.x * viewport.zoom + viewport.x,
    y: world.y * viewport.zoom + viewport.y,
  };
}

export function getShapeAnchorPoint(shape: ShapeElement, side: AnchorSide, offset = 0): Point {
  const { x, y, width, height } = shape;
  const skew = shape.shapeKind === 'parallelogram' ? Math.min(width * 0.18, 28) : 0;

  switch (side) {
    case 'top':
      return { x: x + width * (0.5 + offset), y };
    case 'bottom':
      return { x: x + width * (0.5 + offset), y: y + height };
    case 'left':
      return {
        x: shape.shapeKind === 'parallelogram' ? x + skew * 0.5 : x,
        y: y + height * (0.5 + offset),
      };
    case 'right':
      return {
        x: shape.shapeKind === 'parallelogram' ? x + width - skew * 0.5 : x + width,
        y: y + height * (0.5 + offset),
      };
  }
}

export function getAllShapeAnchors(shape: ShapeElement): Array<{ side: AnchorSide; point: Point }> {
  return [
    { side: 'top', point: getShapeAnchorPoint(shape, 'top') },
    { side: 'right', point: getShapeAnchorPoint(shape, 'right') },
    { side: 'bottom', point: getShapeAnchorPoint(shape, 'bottom') },
    { side: 'left', point: getShapeAnchorPoint(shape, 'left') },
  ];
}

export interface SnapTarget {
  binding: ArrowBinding;
  point: Point;
  shape: ShapeElement;
  distance: number;
}

export function findNearestAnchor(
  worldPoint: Point,
  elements: BoardElement[],
  snapRadius = 28,
  excludeShapeId?: string
): SnapTarget | null {
  let best: SnapTarget | null = null;

  for (const el of elements) {
    if (el.type !== 'shape' || el.id === excludeShapeId) continue;
    const anchors = getAllShapeAnchors(el);

    const insideShape =
      worldPoint.x >= el.x - 10 &&
      worldPoint.x <= el.x + el.width + 10 &&
      worldPoint.y >= el.y - 10 &&
      worldPoint.y <= el.y + el.height + 10;

    for (const a of anchors) {
      const dist = Math.hypot(worldPoint.x - a.point.x, worldPoint.y - a.point.y);
      if (dist <= snapRadius || insideShape) {
        if (!best || dist < best.distance) {
          best = {
            binding: { elementId: el.id, side: a.side, offset: 0 },
            point: a.point,
            shape: el,
            distance: dist,
          };
        }
      }
    }
  }

  return best;
}

export function resolveArrowEndpoints(
  arrow: ArrowElement,
  elementsById: Map<string, BoardElement>
): {
  start: Point;
  end: Point;
  startSide: AnchorSide | null;
  endSide: AnchorSide | null;
} {
  let start = arrow.start;
  let end = arrow.end;
  let startSide: AnchorSide | null = null;
  let endSide: AnchorSide | null = null;

  if (arrow.startBinding) {
    const target = elementsById.get(arrow.startBinding.elementId);
    if (target && target.type === 'shape') {
      start = getShapeAnchorPoint(target, arrow.startBinding.side, arrow.startBinding.offset ?? 0);
      startSide = arrow.startBinding.side;
    }
  }

  if (arrow.endBinding) {
    const target = elementsById.get(arrow.endBinding.elementId);
    if (target && target.type === 'shape') {
      end = getShapeAnchorPoint(target, arrow.endBinding.side, arrow.endBinding.offset ?? 0);
      endSide = arrow.endBinding.side;
    }
  }

  return { start, end, startSide, endSide };
}

function sideNormal(side: AnchorSide | null, fallbackVec: Point): Point {
  switch (side) {
    case 'top':
      return { x: 0, y: -1 };
    case 'right':
      return { x: 1, y: 0 };
    case 'bottom':
      return { x: 0, y: 1 };
    case 'left':
      return { x: -1, y: 0 };
    default: {
      const len = Math.hypot(fallbackVec.x, fallbackVec.y) || 1;
      return { x: fallbackVec.x / len, y: fallbackVec.y / len };
    }
  }
}

function inferSide(from: Point, to: Point): AnchorSide {
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  if (Math.abs(dx) >= Math.abs(dy)) {
    return dx >= 0 ? 'right' : 'left';
  }
  return dy >= 0 ? 'bottom' : 'top';
}

function buildRoundedPolylinePath(points: Point[], radius = 10): string {
  if (points.length === 0) return '';
  if (points.length === 1) return `M ${points[0].x} ${points[0].y}`;
  if (points.length === 2) {
    return `M ${points[0].x} ${points[0].y} L ${points[1].x} ${points[1].y}`;
  }

  let d = `M ${points[0].x} ${points[0].y}`;

  for (let i = 1; i < points.length - 1; i++) {
    const prev = points[i - 1];
    const curr = points[i];
    const next = points[i + 1];

    const v1x = curr.x - prev.x;
    const v1y = curr.y - prev.y;
    const v2x = next.x - curr.x;
    const v2y = next.y - curr.y;

    const len1 = Math.hypot(v1x, v1y);
    const len2 = Math.hypot(v2x, v2y);

    if (len1 < 0.5 || len2 < 0.5) {
      d += ` L ${curr.x} ${curr.y}`;
      continue;
    }

    const r = Math.min(radius, len1 / 2, len2 / 2);
    const p1x = curr.x - (v1x / len1) * r;
    const p1y = curr.y - (v1y / len1) * r;
    const p2x = curr.x + (v2x / len2) * r;
    const p2y = curr.y + (v2y / len2) * r;

    d += ` L ${p1x} ${p1y} Q ${curr.x} ${curr.y} ${p2x} ${p2y}`;
  }

  const last = points[points.length - 1];
  d += ` L ${last.x} ${last.y}`;
  return d;
}

function computeElbowPoints(
  start: Point,
  end: Point,
  startSide: AnchorSide | null,
  endSide: AnchorSide | null
): Point[] {
  const sSide = startSide ?? inferSide(start, end);
  const eSide = endSide ?? inferSide(end, start);
  const stub = 26;

  const sN = sideNormal(sSide, { x: 1, y: 0 });
  const eN = sideNormal(eSide, { x: -1, y: 0 });

  const p1 = { x: start.x + sN.x * stub, y: start.y + sN.y * stub };
  const p2 = { x: end.x + eN.x * stub, y: end.y + eN.y * stub };

  const sHoriz = sSide === 'left' || sSide === 'right';
  const eHoriz = eSide === 'left' || eSide === 'right';

  const pts: Point[] = [start];

  if (sHoriz && eHoriz) {
    // Both horizontal
    const facing = (sSide === 'right' && end.x >= start.x + 8) || (sSide === 'left' && end.x <= start.x - 8);
    if (facing && sSide !== eSide) {
      const midX = (start.x + end.x) / 2;
      pts.push({ x: midX, y: start.y }, { x: midX, y: end.y });
    } else if (sSide === eSide) {
      const extremeX = sSide === 'right' ? Math.max(p1.x, p2.x) : Math.min(p1.x, p2.x);
      pts.push({ x: extremeX, y: start.y }, { x: extremeX, y: end.y });
    } else {
      const midY = (p1.y + p2.y) / 2;
      pts.push(p1, { x: p1.x, y: midY }, { x: p2.x, y: midY }, p2);
    }
  } else if (!sHoriz && !eHoriz) {
    // Both vertical
    const facing = (sSide === 'bottom' && end.y >= start.y + 8) || (sSide === 'top' && end.y <= start.y - 8);
    if (facing && sSide !== eSide) {
      const midY = (start.y + end.y) / 2;
      pts.push({ x: start.x, y: midY }, { x: end.x, y: midY });
    } else if (sSide === eSide) {
      const extremeY = sSide === 'bottom' ? Math.max(p1.y, p2.y) : Math.min(p1.y, p2.y);
      pts.push({ x: start.x, y: extremeY }, { x: end.x, y: extremeY });
    } else {
      const midX = (p1.x + p2.x) / 2;
      pts.push(p1, { x: midX, y: p1.y }, { x: midX, y: p2.y }, p2);
    }
  } else if (sHoriz && !eHoriz) {
    // Start horizontal, end vertical
    const canSimpleCorner =
      ((sSide === 'right' && end.x >= start.x + 8) || (sSide === 'left' && end.x <= start.x - 8)) &&
      ((eSide === 'top' && end.y >= start.y) || (eSide === 'bottom' && end.y <= start.y));
    if (canSimpleCorner) {
      pts.push({ x: end.x, y: start.y });
    } else {
      pts.push(p1, { x: p1.x, y: p2.y }, p2);
    }
  } else {
    // Start vertical, end horizontal
    const canSimpleCorner =
      ((sSide === 'bottom' && end.y >= start.y + 8) || (sSide === 'top' && end.y <= start.y - 8)) &&
      ((eSide === 'left' && end.x >= start.x) || (eSide === 'right' && end.x <= start.x));
    if (canSimpleCorner) {
      pts.push({ x: start.x, y: end.y });
    } else {
      pts.push(p1, { x: p2.x, y: p1.y }, p2);
    }
  }

  pts.push(end);

  // Deduplicate adjacent identical points
  const cleaned: Point[] = [];
  for (const p of pts) {
    const prev = cleaned[cleaned.length - 1];
    if (!prev || Math.hypot(p.x - prev.x, p.y - prev.y) > 0.5) {
      cleaned.push(p);
    }
  }
  return cleaned;
}

export interface ArrowGeometry {
  path: string;
  samplePoints: Point[];
  labelPos: Point;
  startAngle: number;
  endAngle: number;
  start: Point;
  end: Point;
}

export function computeArrowGeometry(
  arrow: ArrowElement,
  elementsById: Map<string, BoardElement>
): ArrowGeometry {
  const { start, end, startSide, endSide } = resolveArrowEndpoints(arrow, elementsById);

  if (arrow.routing === 'straight') {
    const angle = Math.atan2(end.y - start.y, end.x - start.x);
    return {
      path: `M ${start.x} ${start.y} L ${end.x} ${end.y}`,
      samplePoints: [start, end],
      labelPos: { x: (start.x + end.x) / 2, y: (start.y + end.y) / 2 },
      startAngle: angle + Math.PI,
      endAngle: angle,
      start,
      end,
    };
  }

  if (arrow.routing === 'curved') {
    const dist = Math.hypot(end.x - start.x, end.y - start.y);
    const handleLen = Math.max(36, Math.min(180, dist * 0.45));
    const sN = sideNormal(startSide, { x: end.x - start.x, y: end.y - start.y });
    const eN = sideNormal(endSide, { x: start.x - end.x, y: start.y - end.y });

    const c1 = { x: start.x + sN.x * handleLen, y: start.y + sN.y * handleLen };
    const c2 = { x: end.x + eN.x * handleLen, y: end.y + eN.y * handleLen };

    const samplePoints: Point[] = [];
    const steps = 16;
    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      const mt = 1 - t;
      samplePoints.push({
        x: mt * mt * mt * start.x + 3 * mt * mt * t * c1.x + 3 * mt * t * t * c2.x + t * t * t * end.x,
        y: mt * mt * mt * start.y + 3 * mt * mt * t * c1.y + 3 * mt * t * t * c2.y + t * t * t * end.y,
      });
    }

    const mid = samplePoints[Math.floor(steps / 2)];
    const startAngle = Math.atan2(start.y - c1.y, start.x - c1.x);
    const endAngle = Math.atan2(end.y - c2.y, end.x - c2.x);

    return {
      path: `M ${start.x} ${start.y} C ${c1.x} ${c1.y}, ${c2.x} ${c2.y}, ${end.x} ${end.y}`,
      samplePoints,
      labelPos: mid,
      startAngle,
      endAngle,
      start,
      end,
    };
  }

  // Elbow / orthogonal routing
  const pts = computeElbowPoints(start, end, startSide, endSide);
  const path = buildRoundedPolylinePath(pts, 10);

  // Midpoint along total polyline length
  let totalLen = 0;
  const segLens: number[] = [];
  for (let i = 0; i < pts.length - 1; i++) {
    const l = Math.hypot(pts[i + 1].x - pts[i].x, pts[i + 1].y - pts[i].y);
    segLens.push(l);
    totalLen += l;
  }
  let labelPos = { x: (start.x + end.x) / 2, y: (start.y + end.y) / 2 };
  if (totalLen > 0) {
    let acc = 0;
    const half = totalLen / 2;
    for (let i = 0; i < segLens.length; i++) {
      if (acc + segLens[i] >= half) {
        const ratio = (half - acc) / (segLens[i] || 1);
        labelPos = {
          x: pts[i].x + (pts[i + 1].x - pts[i].x) * ratio,
          y: pts[i].y + (pts[i + 1].y - pts[i].y) * ratio,
        };
        break;
      }
      acc += segLens[i];
    }
  }

  const firstSeg = pts.length >= 2 ? pts[1] : end;
  const lastPrev = pts.length >= 2 ? pts[pts.length - 2] : start;

  return {
    path,
    samplePoints: pts,
    labelPos,
    startAngle: Math.atan2(start.y - firstSeg.y, start.x - firstSeg.x),
    endAngle: Math.atan2(end.y - lastPrev.y, end.x - lastPrev.x),
    start,
    end,
  };
}

export function getArrowheadPath(tip: Point, angle: number, size = 11): string {
  const spread = Math.PI / 6.5;
  const x1 = tip.x - size * Math.cos(angle - spread);
  const y1 = tip.y - size * Math.sin(angle - spread);
  const x2 = tip.x - size * Math.cos(angle + spread);
  const y2 = tip.y - size * Math.sin(angle + spread);
  return `M ${x1} ${y1} L ${tip.x} ${tip.y} L ${x2} ${y2}`;
}

export function getFreehandSvgPath(points: Point[], size: number, isHighlighter: boolean): string {
  if (points.length === 0) return '';
  if (points.length === 1) {
    const r = Math.max(1.2, size / 2);
    const p = points[0];
    return `M ${p.x - r} ${p.y} a ${r} ${r} 0 1 0 ${r * 2} 0 a ${r} ${r} 0 1 0 ${-r * 2} 0`;
  }

  const inputPoints = points.map((p) => [p.x, p.y, p.pressure ?? 0.5]);
  const hasRealPressure = points.some((p) => p.pressure !== undefined && p.pressure !== 0.5);

  const outline = getStroke(inputPoints, {
    size: isHighlighter ? size * 1.4 : size,
    thinning: isHighlighter ? 0.05 : 0.55,
    smoothing: 0.5,
    streamline: 0.45,
    simulatePressure: !hasRealPressure,
    last: true,
  });

  if (outline.length === 0) return '';

  const d: string[] = [];
  for (let i = 0; i < outline.length; i++) {
    const [x0, y0] = outline[i];
    const [x1, y1] = outline[(i + 1) % outline.length];
    if (i === 0) {
      d.push(`M ${x0.toFixed(2)} ${y0.toFixed(2)}`);
    }
    const mx = ((x0 + x1) / 2).toFixed(2);
    const my = ((y0 + y1) / 2).toFixed(2);
    d.push(`Q ${x0.toFixed(2)} ${y0.toFixed(2)} ${mx} ${my}`);
  }
  d.push('Z');
  return d.join(' ');
}

export function computeStrokeBounds(points: Point[], pad = 6): Bounds {
  if (points.length === 0) return { x: 0, y: 0, width: 0, height: 0 };
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const p of points) {
    if (p.x < minX) minX = p.x;
    if (p.y < minY) minY = p.y;
    if (p.x > maxX) maxX = p.x;
    if (p.y > maxY) maxY = p.y;
  }
  return {
    x: minX - pad,
    y: minY - pad,
    width: Math.max(4, maxX - minX + pad * 2),
    height: Math.max(4, maxY - minY + pad * 2),
  };
}

export function getElementBounds(
  el: BoardElement,
  elementsById: Map<string, BoardElement>
): Bounds {
  if (el.type === 'shape' || el.type === 'text' || el.type === 'stroke') {
    return { x: el.x, y: el.y, width: el.width, height: el.height };
  }
  const geom = computeArrowGeometry(el, elementsById);
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const p of geom.samplePoints) {
    if (p.x < minX) minX = p.x;
    if (p.y < minY) minY = p.y;
    if (p.x > maxX) maxX = p.x;
    if (p.y > maxY) maxY = p.y;
  }
  const pad = Math.max(8, el.strokeWidth * 2);
  return {
    x: minX - pad,
    y: minY - pad,
    width: Math.max(16, maxX - minX + pad * 2),
    height: Math.max(16, maxY - minY + pad * 2),
  };
}

export function getCombinedBounds(
  elements: BoardElement[],
  elementsById: Map<string, BoardElement>
): Bounds | null {
  if (elements.length === 0) return null;
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const el of elements) {
    const b = getElementBounds(el, elementsById);
    if (b.x < minX) minX = b.x;
    if (b.y < minY) minY = b.y;
    if (b.x + b.width > maxX) maxX = b.x + b.width;
    if (b.y + b.height > maxY) maxY = b.y + b.height;
  }
  return {
    x: minX,
    y: minY,
    width: maxX - minX,
    height: maxY - minY,
  };
}

export function distPointToSegment(p: Point, a: Point, b: Point): number {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const lenSq = dx * dx + dy * dy;
  if (lenSq === 0) return Math.hypot(p.x - a.x, p.y - a.y);
  let t = ((p.x - a.x) * dx + (p.y - a.y) * dy) / lenSq;
  t = Math.max(0, Math.min(1, t));
  return Math.hypot(p.x - (a.x + t * dx), p.y - (a.y + t * dy));
}

export function hitTestShape(p: Point, shape: ShapeElement, tolerance = 4): boolean {
  const { x, y, width, height } = shape;
  if (
    p.x < x - tolerance ||
    p.x > x + width + tolerance ||
    p.y < y - tolerance ||
    p.y > y + height + tolerance
  ) {
    return false;
  }
  if (shape.shapeKind === 'diamond') {
    const cx = x + width / 2;
    const cy = y + height / 2;
    const nx = Math.abs(p.x - cx) / (width / 2 + tolerance);
    const ny = Math.abs(p.y - cy) / (height / 2 + tolerance);
    return nx + ny <= 1.05;
  }
  if (shape.shapeKind === 'ellipse') {
    const cx = x + width / 2;
    const cy = y + height / 2;
    const rx = width / 2 + tolerance;
    const ry = height / 2 + tolerance;
    return ((p.x - cx) ** 2) / (rx ** 2) + ((p.y - cy) ** 2) / (ry ** 2) <= 1;
  }
  return true;
}

export function hitTestElement(
  p: Point,
  el: BoardElement,
  elementsById: Map<string, BoardElement>,
  tolerance = 8
): boolean {
  if (el.type === 'shape') {
    return hitTestShape(p, el, tolerance);
  }
  if (el.type === 'text') {
    return (
      p.x >= el.x - tolerance &&
      p.x <= el.x + el.width + tolerance &&
      p.y >= el.y - tolerance &&
      p.y <= el.y + el.height + tolerance
    );
  }
  if (el.type === 'stroke') {
    if (
      p.x < el.x - tolerance - el.size ||
      p.x > el.x + el.width + tolerance + el.size ||
      p.y < el.y - tolerance - el.size ||
      p.y > el.y + el.height + tolerance + el.size
    ) {
      return false;
    }
    const pts = el.points;
    const r = tolerance + el.size * 0.6;
    if (pts.length === 1) {
      return Math.hypot(p.x - pts[0].x, p.y - pts[0].y) <= r;
    }
    for (let i = 0; i < pts.length - 1; i++) {
      if (distPointToSegment(p, pts[i], pts[i + 1]) <= r) return true;
    }
    return false;
  }
  if (el.type === 'arrow') {
    const geom = computeArrowGeometry(el, elementsById);
    const pts = geom.samplePoints;
    const r = tolerance + el.strokeWidth;
    for (let i = 0; i < pts.length - 1; i++) {
      if (distPointToSegment(p, pts[i], pts[i + 1]) <= r) return true;
    }
    if (el.label && el.label.trim()) {
      if (
        Math.abs(p.x - geom.labelPos.x) <= Math.max(40, el.label.length * 4) &&
        Math.abs(p.y - geom.labelPos.y) <= 16
      ) {
        return true;
      }
    }
    return false;
  }
  return false;
}

export function boundsIntersect(a: Bounds, b: Bounds): boolean {
  return !(
    a.x + a.width < b.x ||
    b.x + b.width < a.x ||
    a.y + a.height < b.y ||
    b.y + b.height < a.y
  );
}

export interface AlignmentGuide {
  axis: 'x' | 'y';
  value: number;
  start: number;
  end: number;
}

export function computeAlignmentGuides(
  movingBounds: Bounds,
  otherElements: BoardElement[],
  threshold = 6
): { dx: number; dy: number; guides: AlignmentGuide[] } {
  const mCx = movingBounds.x + movingBounds.width / 2;
  const mCy = movingBounds.y + movingBounds.height / 2;
  const mRight = movingBounds.x + movingBounds.width;
  const mBottom = movingBounds.y + movingBounds.height;

  let bestDx: number | null = null;
  let bestDy: number | null = null;
  let bestXDist = threshold;
  let bestYDist = threshold;

  let snapXTarget: number | null = null;
  let snapYTarget: number | null = null;

  for (const el of otherElements) {
    if (el.type !== 'shape' && el.type !== 'text') continue;
    const oCx = el.x + el.width / 2;
    const oCy = el.y + el.height / 2;
    const oRight = el.x + el.width;
    const oBottom = el.y + el.height;

    const xPairs: Array<[number, number]> = [
      [mCx, oCx],
      [movingBounds.x, el.x],
      [mRight, oRight],
      [movingBounds.x, oRight],
      [mRight, el.x],
    ];
    for (const [mVal, oVal] of xPairs) {
      const dist = Math.abs(mVal - oVal);
      if (dist < bestXDist) {
        bestXDist = dist;
        bestDx = oVal - mVal;
        snapXTarget = oVal;
      }
    }

    const yPairs: Array<[number, number]> = [
      [mCy, oCy],
      [movingBounds.y, el.y],
      [mBottom, oBottom],
      [movingBounds.y, oBottom],
      [mBottom, el.y],
    ];
    for (const [mVal, oVal] of yPairs) {
      const dist = Math.abs(mVal - oVal);
      if (dist < bestYDist) {
        bestYDist = dist;
        bestDy = oVal - mVal;
        snapYTarget = oVal;
      }
    }
  }

  const guides: AlignmentGuide[] = [];
  const dx = bestDx ?? 0;
  const dy = bestDy ?? 0;

  if (snapXTarget !== null) {
    guides.push({
      axis: 'x',
      value: snapXTarget,
      start: movingBounds.y + dy - 160,
      end: movingBounds.y + dy + movingBounds.height + 160,
    });
  }
  if (snapYTarget !== null) {
    guides.push({
      axis: 'y',
      value: snapYTarget,
      start: movingBounds.x + dx - 160,
      end: movingBounds.x + dx + movingBounds.width + 160,
    });
  }

  return { dx, dy, guides };
}

export function getShapePathD(shape: ShapeElement): string {
  const { x, y, width: w, height: h, shapeKind } = shape;
  switch (shapeKind) {
    case 'rectangle':
      return `M ${x} ${y} H ${x + w} V ${y + h} H ${x} Z`;
    case 'rounded-rect':
    case 'sticky': {
      const r = Math.min(shapeKind === 'sticky' ? 6 : 12, w / 2, h / 2);
      return `M ${x + r} ${y} H ${x + w - r} Q ${x + w} ${y} ${x + w} ${y + r} V ${y + h - r} Q ${x + w} ${y + h} ${x + w - r} ${y + h} H ${x + r} Q ${x} ${y + h} ${x} ${y + h - r} V ${y + r} Q ${x} ${y} ${x + r} ${y} Z`;
    }
    case 'pill': {
      const r = Math.min(w, h) / 2;
      return `M ${x + r} ${y} H ${x + w - r} A ${r} ${r} 0 0 1 ${x + w - r} ${y + h} H ${x + r} A ${r} ${r} 0 0 1 ${x + r} ${y} Z`;
    }
    case 'diamond':
      return `M ${x + w / 2} ${y} L ${x + w} ${y + h / 2} L ${x + w / 2} ${y + h} L ${x} ${y + h / 2} Z`;
    case 'parallelogram': {
      const skew = Math.min(w * 0.18, 28);
      return `M ${x + skew} ${y} L ${x + w} ${y} L ${x + w - skew} ${y + h} L ${x} ${y + h} Z`;
    }
    case 'ellipse': {
      const cx = x + w / 2;
      const cy = y + h / 2;
      const rx = w / 2;
      const ry = h / 2;
      return `M ${cx - rx} ${cy} A ${rx} ${ry} 0 1 0 ${cx + rx} ${cy} A ${rx} ${ry} 0 1 0 ${cx - rx} ${cy} Z`;
    }
  }
}

export function getFontFamilyCss(family: 'sans' | 'mono' | 'hand'): string {
  switch (family) {
    case 'mono':
      return "'JetBrains Mono', ui-monospace, monospace";
    case 'hand':
      return "'Caveat', cursive";
    default:
      return "'DM Sans', system-ui, -apple-system, sans-serif";
  }
}
