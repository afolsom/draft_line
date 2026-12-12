import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Plus } from 'lucide-react';
import {
  AnchorSide,
  ArrowBinding,
  ArrowElement,
  BoardElement,
  GridStyle,
  Point,
  ShapeElement,
  ShapeKind,
  StrokeElement,
  TextElement,
  ToolDefaults,
  ToolType,
  Viewport,
} from '../types/board';
import {
  AlignmentGuide,
  Bounds,
  boundsIntersect,
  computeAlignmentGuides,
  computeArrowGeometry,
  computeStrokeBounds,
  findNearestAnchor,
  getAllShapeAnchors,
  getArrowheadPath,
  getElementBounds,
  getFontFamilyCss,
  getFreehandSvgPath,
  getShapeAnchorPoint,
  getShapePathD,
  hitTestElement,
  screenToWorld,
} from '../utils/geometry';

interface BoardCanvasProps {
  elements: BoardElement[];
  selectedIds: string[];
  activeTool: ToolType;
  viewport: Viewport;
  gridStyle: GridStyle;
  snapToShapes: boolean;
  stylusOnly: boolean;
  toolDefaults: ToolDefaults;
  darkCanvas: boolean;
  editingArrowLabelId: string | null;
  onRequestEditArrowLabel: (arrowId: string) => void;
  onStopEditingArrowLabel: () => void;
  onChangeViewport: (vp: Viewport) => void;
  onSelectIds: (ids: string[]) => void;
  onCommitElements: (
    updater: (prev: BoardElement[]) => BoardElement[],
    recordHistory?: boolean
  ) => void;
  onPreviewElements: (updater: (prev: BoardElement[]) => BoardElement[]) => void;
  onRequestSelectTool: (tool: ToolType) => void;
}

type ResizeHandle = 'nw' | 'n' | 'ne' | 'e' | 'se' | 's' | 'sw' | 'w';

type InteractionState =
  | { type: 'idle' }
  | {
      type: 'pan';
      startScreen: Point;
      startViewport: Viewport;
    }
  | {
      type: 'draw-stroke';
      points: Point[];
      isHighlighter: boolean;
      color: string;
      size: number;
    }
  | {
      type: 'erase';
      erasedIds: Set<string>;
      snapshotTaken: boolean;
    }
  | {
      type: 'create-shape';
      shapeKind: ShapeKind;
      startWorld: Point;
      currentWorld: Point;
    }
  | {
      type: 'create-arrow';
      startWorld: Point;
      startBinding: ArrowBinding | null;
      currentWorld: Point;
      endBinding: ArrowBinding | null;
      quickSourceShapeId?: string;
      quickSide?: AnchorSide;
    }
  | {
      type: 'drag-arrow-endpoint';
      arrowId: string;
      endpoint: 'start' | 'end';
      initialElements: BoardElement[];
    }
  | {
      type: 'move-elements';
      startWorld: Point;
      initialElements: BoardElement[];
      movingIds: Set<string>;
      hasMoved: boolean;
    }
  | {
      type: 'resize-element';
      elementId: string;
      handle: ResizeHandle;
      startWorld: Point;
      initialBounds: Bounds;
      initialElements: BoardElement[];
      hasResized: boolean;
    }
  | {
      type: 'marquee';
      startWorld: Point;
      currentWorld: Point;
      additive: boolean;
      initialSelectedIds: string[];
    };

const SHAPE_TOOLS = new Set<string>([
  'rectangle',
  'rounded-rect',
  'diamond',
  'ellipse',
  'parallelogram',
  'pill',
  'sticky',
]);

function makeId(prefix: string): string {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
}

function getDefaultShapeDims(kind: ShapeKind): { width: number; height: number } {
  switch (kind) {
    case 'diamond':
      return { width: 150, height: 110 };
    case 'sticky':
      return { width: 170, height: 150 };
    case 'ellipse':
      return { width: 150, height: 96 };
    case 'pill':
      return { width: 160, height: 64 };
    default:
      return { width: 180, height: 88 };
  }
}

export const BoardCanvas: React.FC<BoardCanvasProps> = ({
  elements,
  selectedIds,
  activeTool,
  viewport,
  gridStyle,
  snapToShapes,
  stylusOnly,
  toolDefaults,
  darkCanvas,
  editingArrowLabelId,
  onRequestEditArrowLabel,
  onStopEditingArrowLabel,
  onChangeViewport,
  onSelectIds,
  onCommitElements,
  onPreviewElements,
  onRequestSelectTool,
}) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const [interaction, setInteraction] = useState<InteractionState>({ type: 'idle' });
  const [spacePressed, setSpacePressed] = useState(false);
  const [hoverSnap, setHoverSnap] = useState<{
    point: Point;
    shapeId: string;
    side: AnchorSide;
  } | null>(null);
  const [alignmentGuides, setAlignmentGuides] = useState<AlignmentGuide[]>([]);
  const [editingTextId, setEditingTextId] = useState<string | null>(null);
  const [editingValue, setEditingValue] = useState('');
  const [editingArrowValue, setEditingArrowValue] = useState('');
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const arrowInputRef = useRef<HTMLInputElement>(null);
  const activeTouchesRef = useRef<Map<number, Point>>(new Map());
  const pinchStateRef = useRef<{ dist: number; mid: Point; viewport: Viewport } | null>(null);
  const lastTapRef = useRef<{ elementId: string; time: number; point: Point } | null>(null);

  const elementsById = useMemo(
    () => new Map<string, BoardElement>(elements.map((e) => [e.id, e])),
    [elements]
  );

  const sortedElements = useMemo(
    () => [...elements].sort((a, b) => a.zIndex - b.zIndex),
    [elements]
  );

  const nextZIndex = useMemo(
    () => elements.reduce((max, el) => Math.max(max, el.zIndex), 0) + 1,
    [elements]
  );

  const selectedSet = useMemo(() => new Set(selectedIds), [selectedIds]);

  // Sync arrow label editing
  useEffect(() => {
    if (editingArrowLabelId) {
      const el = elementsById.get(editingArrowLabelId);
      if (el && el.type === 'arrow') {
        setEditingArrowValue(el.label ?? '');
        setTimeout(() => {
          arrowInputRef.current?.focus();
          arrowInputRef.current?.select();
        }, 10);
      } else {
        onStopEditingArrowLabel();
      }
    }
  }, [editingArrowLabelId, elementsById, onStopEditingArrowLabel]);

  // Spacebar temporary pan
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (
        e.code === 'Space' &&
        !editingTextId &&
        !editingArrowLabelId &&
        !(e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement)
      ) {
        e.preventDefault();
        setSpacePressed(true);
      }
    };
    const onKeyUp = (e: KeyboardEvent) => {
      if (e.code === 'Space') {
        setSpacePressed(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
    };
  }, [editingTextId, editingArrowLabelId]);

  // Wheel pan & zoom
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    const handleWheel = (e: WheelEvent) => {
      e.preventDefault();
      const rect = el.getBoundingClientRect();
      const sx = e.clientX - rect.left;
      const sy = e.clientY - rect.top;

      if (e.ctrlKey || e.metaKey) {
        const zoomFactor = Math.exp(-e.deltaY * 0.0025);
        const nextZoom = Math.min(4, Math.max(0.15, viewport.zoom * zoomFactor));
        const worldX = (sx - viewport.x) / viewport.zoom;
        const worldY = (sy - viewport.y) / viewport.zoom;
        onChangeViewport({
          x: sx - worldX * nextZoom,
          y: sy - worldY * nextZoom,
          zoom: nextZoom,
        });
      } else {
        onChangeViewport({
          ...viewport,
          x: viewport.x - e.deltaX,
          y: viewport.y - e.deltaY,
        });
      }
    };

    el.addEventListener('wheel', handleWheel, { passive: false });
    return () => el.removeEventListener('wheel', handleWheel);
  }, [viewport, onChangeViewport]);

  const getLocalScreenPoint = useCallback((clientX: number, clientY: number): Point => {
    const rect = containerRef.current?.getBoundingClientRect();
    if (!rect) return { x: clientX, y: clientY };
    return { x: clientX - rect.left, y: clientY - rect.top };
  }, []);

  const startTextEditing = useCallback((el: ShapeElement | TextElement) => {
    setEditingTextId(el.id);
    setEditingValue(el.text);
    setTimeout(() => {
      textareaRef.current?.focus();
      textareaRef.current?.select();
    }, 10);
  }, []);

  const commitTextEdit = useCallback(() => {
    if (!editingTextId) return;
    const target = elementsById.get(editingTextId);
    if (!target) {
      setEditingTextId(null);
      return;
    }

    if (target.type === 'text') {
      if (editingValue.trim() === '') {
        onCommitElements((prev) => prev.filter((e) => e.id !== editingTextId));
        onSelectIds([]);
      } else if (editingValue !== target.text) {
        const lines = editingValue.split('\n');
        const longestLine = Math.max(...lines.map((l) => l.length), 6);
        const estWidth = Math.max(target.width, Math.min(520, longestLine * target.fontSize * 0.58 + 20));
        const estHeight = Math.max(target.height, lines.length * target.fontSize * 1.4 + 14);
        onCommitElements((prev) =>
          prev.map((e) =>
            e.id === editingTextId && e.type === 'text'
              ? { ...e, text: editingValue, width: estWidth, height: estHeight }
              : e
          )
        );
      }
    } else if (target.type === 'shape') {
      if (editingValue !== target.text) {
        onCommitElements((prev) =>
          prev.map((e) =>
            e.id === editingTextId && e.type === 'shape' ? { ...e, text: editingValue } : e
          )
        );
      }
    }
    setEditingTextId(null);
  }, [editingTextId, editingValue, elementsById, onCommitElements, onSelectIds]);

  const commitArrowLabelEdit = useCallback(() => {
    if (!editingArrowLabelId) return;
    onCommitElements((prev) =>
      prev.map((e) =>
        e.id === editingArrowLabelId && e.type === 'arrow'
          ? { ...e, label: editingArrowValue.trim() }
          : e
      )
    );
    onStopEditingArrowLabel();
  }, [editingArrowLabelId, editingArrowValue, onCommitElements, onStopEditingArrowLabel]);

  const createShapeElement = useCallback(
    (kind: ShapeKind, x: number, y: number, width: number, height: number, text = ''): ShapeElement => {
      const isSticky = kind === 'sticky';
      return {
        id: makeId('shape'),
        type: 'shape',
        shapeKind: kind,
        x,
        y,
        width,
        height,
        fillColor: isSticky ? '#FEF3C7' : toolDefaults.fillColor,
        strokeColor: isSticky ? '#D97706' : toolDefaults.strokeColor,
        strokeWidth: isSticky ? 1.5 : toolDefaults.strokeWidth,
        strokeStyle: toolDefaults.strokeStyle,
        text,
        textColor: '#0F172A',
        fontSize: toolDefaults.fontSize,
        fontFamily: isSticky ? 'hand' : toolDefaults.fontFamily,
        textAlign: isSticky ? 'left' : toolDefaults.textAlign,
        zIndex: nextZIndex,
      };
    },
    [nextZIndex, toolDefaults]
  );

  // Quick-add connected node when clicking a "+" port on a selected shape
  const handleQuickAddConnectedShape = useCallback(
    (sourceShape: ShapeElement, side: AnchorSide) => {
      const gap = 90;
      const w = sourceShape.width;
      const h = sourceShape.height;
      let nx = sourceShape.x;
      let ny = sourceShape.y;
      let endSide: AnchorSide = 'left';

      if (side === 'right') {
        nx = sourceShape.x + w + gap;
        endSide = 'left';
      } else if (side === 'left') {
        nx = sourceShape.x - w - gap;
        endSide = 'right';
      } else if (side === 'bottom') {
        ny = sourceShape.y + h + gap;
        endSide = 'top';
      } else {
        ny = sourceShape.y - h - gap;
        endSide = 'bottom';
      }

      const newShape: ShapeElement = {
        ...sourceShape,
        id: makeId('shape'),
        x: nx,
        y: ny,
        text: '',
        zIndex: nextZIndex,
      };

      const startPt = getShapeAnchorPoint(sourceShape, side);
      const endPt = getShapeAnchorPoint(newShape, endSide);

      const newArrow: ArrowElement = {
        id: makeId('arrow'),
        type: 'arrow',
        start: startPt,
        end: endPt,
        startBinding: { elementId: sourceShape.id, side, offset: 0 },
        endBinding: { elementId: newShape.id, side: endSide, offset: 0 },
        routing: toolDefaults.arrowRouting,
        strokeColor: toolDefaults.strokeColor,
        strokeWidth: toolDefaults.strokeWidth,
        strokeStyle: toolDefaults.strokeStyle,
        startHead: toolDefaults.arrowStartHead,
        endHead: toolDefaults.arrowEndHead === 'none' ? 'arrow' : toolDefaults.arrowEndHead,
        zIndex: nextZIndex + 1,
      };

      onCommitElements((prev) => [...prev, newShape, newArrow]);
      onSelectIds([newShape.id]);
      startTextEditing(newShape);
    },
    [nextZIndex, onCommitElements, onSelectIds, startTextEditing, toolDefaults]
  );

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (editingTextId) {
      commitTextEdit();
    }
    if (editingArrowLabelId) {
      commitArrowLabelEdit();
    }

    // Track multi-touch for pinch zoom
    if (e.pointerType === 'touch') {
      const sp = getLocalScreenPoint(e.clientX, e.clientY);
      activeTouchesRef.current.set(e.pointerId, sp);
      if (activeTouchesRef.current.size === 2) {
        const pts = Array.from(activeTouchesRef.current.values());
        const dist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
        const mid = { x: (pts[0].x + pts[1].x) / 2, y: (pts[0].y + pts[1].y) / 2 };
        pinchStateRef.current = { dist, mid, viewport };
        setInteraction({ type: 'idle' });
        return;
      }
    }

    const screenPt = getLocalScreenPoint(e.clientX, e.clientY);
    const worldPt = screenToWorld(screenPt, viewport);

    // Middle click, Space+drag, Hand tool, or Touch-while-stylusOnly => Pan
    const isDrawingTool = activeTool === 'pen' || activeTool === 'highlighter';
    const shouldPalmRejectPan = stylusOnly && isDrawingTool && e.pointerType === 'touch';

    if (e.button === 1 || spacePressed || activeTool === 'hand' || shouldPalmRejectPan) {
      e.currentTarget.setPointerCapture(e.pointerId);
      setInteraction({
        type: 'pan',
        startScreen: screenPt,
        startViewport: viewport,
      });
      return;
    }

    if (e.button !== 0) return;

    // Stylus / Pen / Highlighter
    if (activeTool === 'pen' || activeTool === 'highlighter') {
      e.currentTarget.setPointerCapture(e.pointerId);
      const isHighlighter = activeTool === 'highlighter';
      const pressure = e.pointerType === 'pen' ? Math.max(0.08, e.pressure || 0.5) : 0.5;
      onSelectIds([]);
      setInteraction({
        type: 'draw-stroke',
        points: [{ x: worldPt.x, y: worldPt.y, pressure }],
        isHighlighter,
        color: isHighlighter ? toolDefaults.highlighterColor : toolDefaults.penColor,
        size: isHighlighter ? toolDefaults.highlighterSize : toolDefaults.penSize,
      });
      return;
    }

    // Eraser
    if (activeTool === 'eraser') {
      e.currentTarget.setPointerCapture(e.pointerId);
      const hit = [...sortedElements]
        .reverse()
        .find((el) => hitTestElement(worldPt, el, elementsById, 10 / viewport.zoom));
      const erasedIds = new Set<string>();
      if (hit) {
        erasedIds.add(hit.id);
        onCommitElements((prev) => prev.filter((el) => el.id !== hit.id), true);
      }
      setInteraction({
        type: 'erase',
        erasedIds,
        snapshotTaken: Boolean(hit),
      });
      return;
    }

    // Shape creation
    if (SHAPE_TOOLS.has(activeTool)) {
      e.currentTarget.setPointerCapture(e.pointerId);
      setInteraction({
        type: 'create-shape',
        shapeKind: activeTool as ShapeKind,
        startWorld: worldPt,
        currentWorld: worldPt,
      });
      return;
    }

    // Standalone Text creation
    if (activeTool === 'text') {
      const newText: TextElement = {
        id: makeId('text'),
        type: 'text',
        x: worldPt.x,
        y: worldPt.y - 12,
        width: 220,
        height: 40,
        text: '',
        textColor: toolDefaults.textColor,
        fontSize: toolDefaults.fontSize,
        fontFamily: toolDefaults.fontFamily,
        textAlign: toolDefaults.textAlign,
        zIndex: nextZIndex,
      };
      onCommitElements((prev) => [...prev, newText]);
      onSelectIds([newText.id]);
      onRequestSelectTool('select');
      startTextEditing(newText);
      return;
    }

    // Arrow creation
    if (activeTool === 'arrow') {
      e.currentTarget.setPointerCapture(e.pointerId);
      const snap = snapToShapes
        ? findNearestAnchor(worldPt, elements, 28 / viewport.zoom)
        : null;
      setInteraction({
        type: 'create-arrow',
        startWorld: snap ? snap.point : worldPt,
        startBinding: snap ? snap.binding : null,
        currentWorld: snap ? snap.point : worldPt,
        endBinding: null,
      });
      return;
    }

    // Select mode
    if (activeTool === 'select') {
      const hit = [...sortedElements]
        .reverse()
        .find((el) => hitTestElement(worldPt, el, elementsById, 8 / viewport.zoom));

      if (hit) {
        e.currentTarget.setPointerCapture(e.pointerId);
        let nextSelected = selectedIds;
        if (e.shiftKey) {
          nextSelected = selectedSet.has(hit.id)
            ? selectedIds.filter((id) => id !== hit.id)
            : [...selectedIds, hit.id];
          onSelectIds(nextSelected);
        } else if (!selectedSet.has(hit.id)) {
          nextSelected = [hit.id];
          onSelectIds(nextSelected);
        }

        setInteraction({
          type: 'move-elements',
          startWorld: worldPt,
          initialElements: elements,
          movingIds: new Set(nextSelected),
          hasMoved: false,
        });
      } else {
        e.currentTarget.setPointerCapture(e.pointerId);
        if (!e.shiftKey) {
          onSelectIds([]);
        }
        setInteraction({
          type: 'marquee',
          startWorld: worldPt,
          currentWorld: worldPt,
          additive: e.shiftKey,
          initialSelectedIds: selectedIds,
        });
      }
    }
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const screenPt = getLocalScreenPoint(e.clientX, e.clientY);

    // Pinch zoom
    if (e.pointerType === 'touch' && activeTouchesRef.current.has(e.pointerId)) {
      activeTouchesRef.current.set(e.pointerId, screenPt);
      if (activeTouchesRef.current.size === 2 && pinchStateRef.current) {
        const pts = Array.from(activeTouchesRef.current.values());
        const dist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
        const mid = { x: (pts[0].x + pts[1].x) / 2, y: (pts[0].y + pts[1].y) / 2 };
        const scale = dist / (pinchStateRef.current.dist || 1);
        const startVp = pinchStateRef.current.viewport;
        const nextZoom = Math.min(4, Math.max(0.15, startVp.zoom * scale));
        const worldMidX = (pinchStateRef.current.mid.x - startVp.x) / startVp.zoom;
        const worldMidY = (pinchStateRef.current.mid.y - startVp.y) / startVp.zoom;
        onChangeViewport({
          x: mid.x - worldMidX * nextZoom,
          y: mid.y - worldMidY * nextZoom,
          zoom: nextZoom,
        });
        return;
      }
    }

    const worldPt = screenToWorld(screenPt, viewport);

    // Hover snap preview when arrow tool is active
    if (interaction.type === 'idle') {
      if (activeTool === 'arrow' && snapToShapes) {
        const snap = findNearestAnchor(worldPt, elements, 32 / viewport.zoom);
        setHoverSnap(
          snap
            ? {
                point: snap.point,
                shapeId: snap.binding.elementId,
                side: snap.binding.side,
              }
            : null
        );
      } else if (hoverSnap) {
        setHoverSnap(null);
      }
      return;
    }

    if (interaction.type === 'pan') {
      onChangeViewport({
        ...interaction.startViewport,
        x: interaction.startViewport.x + (screenPt.x - interaction.startScreen.x),
        y: interaction.startViewport.y + (screenPt.y - interaction.startScreen.y),
      });
      return;
    }

    if (interaction.type === 'draw-stroke') {
      const coalesced = e.nativeEvent.getCoalescedEvents?.() ?? [e.nativeEvent];
      const newPts: Point[] = [];
      for (const ce of coalesced) {
        const sp = getLocalScreenPoint(ce.clientX, ce.clientY);
        const wp = screenToWorld(sp, viewport);
        const pressure = ce.pointerType === 'pen' ? Math.max(0.08, ce.pressure || 0.5) : 0.5;
        newPts.push({ x: wp.x, y: wp.y, pressure });
      }
      setInteraction((prev) =>
        prev.type === 'draw-stroke'
          ? { ...prev, points: [...prev.points, ...newPts] }
          : prev
      );
      return;
    }

    if (interaction.type === 'erase') {
      const hit = [...sortedElements]
        .reverse()
        .find((el) => hitTestElement(worldPt, el, elementsById, 10 / viewport.zoom));
      if (hit && !interaction.erasedIds.has(hit.id)) {
        interaction.erasedIds.add(hit.id);
        if (!interaction.snapshotTaken) {
          interaction.snapshotTaken = true;
          onCommitElements((prev) => prev.filter((el) => el.id !== hit.id), true);
        } else {
          onPreviewElements((prev) => prev.filter((el) => el.id !== hit.id));
        }
      }
      return;
    }

    if (interaction.type === 'create-shape') {
      setInteraction((prev) =>
        prev.type === 'create-shape' ? { ...prev, currentWorld: worldPt } : prev
      );
      return;
    }

    if (interaction.type === 'create-arrow') {
      const snap = snapToShapes
        ? findNearestAnchor(worldPt, elements, 28 / viewport.zoom)
        : null;
      setHoverSnap(
        snap
          ? { point: snap.point, shapeId: snap.binding.elementId, side: snap.binding.side }
          : null
      );
      setInteraction((prev) =>
        prev.type === 'create-arrow'
          ? {
              ...prev,
              currentWorld: snap ? snap.point : worldPt,
              endBinding: snap ? snap.binding : null,
            }
          : prev
      );
      return;
    }

    if (interaction.type === 'drag-arrow-endpoint') {
      const snap = snapToShapes
        ? findNearestAnchor(worldPt, interaction.initialElements, 28 / viewport.zoom)
        : null;
      setHoverSnap(
        snap
          ? { point: snap.point, shapeId: snap.binding.elementId, side: snap.binding.side }
          : null
      );
      onPreviewElements(() =>
        interaction.initialElements.map((el) => {
          if (el.id !== interaction.arrowId || el.type !== 'arrow') return el;
          if (interaction.endpoint === 'start') {
            return {
              ...el,
              start: snap ? snap.point : worldPt,
              startBinding: snap ? snap.binding : null,
            };
          }
          return {
            ...el,
            end: snap ? snap.point : worldPt,
            endBinding: snap ? snap.binding : null,
          };
        })
      );
      return;
    }

    if (interaction.type === 'move-elements') {
      let dx = worldPt.x - interaction.startWorld.x;
      let dy = worldPt.y - interaction.startWorld.y;

      if (Math.hypot(dx, dy) > 1.5) {
        interaction.hasMoved = true;
      }

      // Smart alignment snapping when dragging a single shape/text
      if (snapToShapes && interaction.movingIds.size === 1) {
        const singleId = Array.from(interaction.movingIds)[0];
        const orig = interaction.initialElements.find((el) => el.id === singleId);
        if (orig && (orig.type === 'shape' || orig.type === 'text')) {
          const movedBox: Bounds = {
            x: orig.x + dx,
            y: orig.y + dy,
            width: orig.width,
            height: orig.height,
          };
          const others = interaction.initialElements.filter(
            (el) => !interaction.movingIds.has(el.id)
          );
          const snapRes = computeAlignmentGuides(movedBox, others, 6 / viewport.zoom);
          dx += snapRes.dx;
          dy += snapRes.dy;
          setAlignmentGuides(snapRes.guides);
        }
      } else {
        setAlignmentGuides([]);
      }

      onPreviewElements(() =>
        interaction.initialElements.map((el) => {
          if (!interaction.movingIds.has(el.id)) return el;
          if (el.type === 'shape' || el.type === 'text') {
            return { ...el, x: el.x + dx, y: el.y + dy };
          }
          if (el.type === 'stroke') {
            return {
              ...el,
              x: el.x + dx,
              y: el.y + dy,
              points: el.points.map((p) => ({ ...p, x: p.x + dx, y: p.y + dy })),
            };
          }
          if (el.type === 'arrow') {
            return {
              ...el,
              start: el.startBinding ? el.start : { x: el.start.x + dx, y: el.start.y + dy },
              end: el.endBinding ? el.end : { x: el.end.x + dx, y: el.end.y + dy },
            };
          }
          return el;
        })
      );
      return;
    }

    if (interaction.type === 'resize-element') {
      interaction.hasResized = true;
      const dx = worldPt.x - interaction.startWorld.x;
      const dy = worldPt.y - interaction.startWorld.y;
      const b = interaction.initialBounds;
      let { x, y, width, height } = b;
      const minW = 36;
      const minH = 28;

      if (interaction.handle.includes('e')) {
        width = Math.max(minW, b.width + dx);
      }
      if (interaction.handle.includes('s')) {
        height = Math.max(minH, b.height + dy);
      }
      if (interaction.handle.includes('w')) {
        const nextW = Math.max(minW, b.width - dx);
        x = b.x + (b.width - nextW);
        width = nextW;
      }
      if (interaction.handle.includes('n')) {
        const nextH = Math.max(minH, b.height - dy);
        y = b.y + (b.height - nextH);
        height = nextH;
      }

      onPreviewElements(() =>
        interaction.initialElements.map((el) => {
          if (el.id !== interaction.elementId) return el;
          if (el.type === 'shape' || el.type === 'text') {
            return { ...el, x, y, width, height };
          }
          return el;
        })
      );
      return;
    }

    if (interaction.type === 'marquee') {
      setInteraction((prev) =>
        prev.type === 'marquee' ? { ...prev, currentWorld: worldPt } : prev
      );
    }
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.pointerType === 'touch') {
      activeTouchesRef.current.delete(e.pointerId);
      if (activeTouchesRef.current.size < 2) {
        pinchStateRef.current = null;
      }
    }

    if (interaction.type === 'idle') return;

    if (interaction.type === 'draw-stroke') {
      if (interaction.points.length >= 1) {
        const bounds = computeStrokeBounds(interaction.points, interaction.size);
        const newStroke: StrokeElement = {
          id: makeId('stroke'),
          type: 'stroke',
          points: interaction.points,
          color: interaction.color,
          size: interaction.size,
          isHighlighter: interaction.isHighlighter,
          x: bounds.x,
          y: bounds.y,
          width: bounds.width,
          height: bounds.height,
          zIndex: nextZIndex,
        };
        onCommitElements((prev) => [...prev, newStroke]);
      }
    } else if (interaction.type === 'create-shape') {
      const dx = interaction.currentWorld.x - interaction.startWorld.x;
      const dy = interaction.currentWorld.y - interaction.startWorld.y;
      let shape: ShapeElement;
      if (Math.hypot(dx, dy) < 12) {
        const dims = getDefaultShapeDims(interaction.shapeKind);
        shape = createShapeElement(
          interaction.shapeKind,
          interaction.startWorld.x - dims.width / 2,
          interaction.startWorld.y - dims.height / 2,
          dims.width,
          dims.height
        );
      } else {
        const x = Math.min(interaction.startWorld.x, interaction.currentWorld.x);
        const y = Math.min(interaction.startWorld.y, interaction.currentWorld.y);
        const width = Math.max(48, Math.abs(dx));
        const height = Math.max(36, Math.abs(dy));
        shape = createShapeElement(interaction.shapeKind, x, y, width, height);
      }
      onCommitElements((prev) => [...prev, shape]);
      onSelectIds([shape.id]);
      onRequestSelectTool('select');
    } else if (interaction.type === 'create-arrow') {
      const dist = Math.hypot(
        interaction.currentWorld.x - interaction.startWorld.x,
        interaction.currentWorld.y - interaction.startWorld.y
      );
      if (dist < 16 && interaction.quickSourceShapeId && interaction.quickSide) {
        const src = elementsById.get(interaction.quickSourceShapeId);
        if (src && src.type === 'shape') {
          handleQuickAddConnectedShape(src, interaction.quickSide);
        }
      } else if (dist >= 16) {
        const arrow: ArrowElement = {
          id: makeId('arrow'),
          type: 'arrow',
          start: interaction.startWorld,
          end: interaction.currentWorld,
          startBinding: interaction.startBinding,
          endBinding: interaction.endBinding,
          routing: toolDefaults.arrowRouting,
          strokeColor: toolDefaults.strokeColor,
          strokeWidth: toolDefaults.strokeWidth,
          strokeStyle: toolDefaults.strokeStyle,
          startHead: toolDefaults.arrowStartHead,
          endHead: toolDefaults.arrowEndHead === 'none' ? 'arrow' : toolDefaults.arrowEndHead,
          zIndex: nextZIndex,
        };
        onCommitElements((prev) => [...prev, arrow]);
        onSelectIds([arrow.id]);
        onRequestSelectTool('select');
      }
    } else if (interaction.type === 'drag-arrow-endpoint') {
      // Commit snapshot from initialElements -> current elements
      onCommitElements((curr) => curr, true);
    } else if (interaction.type === 'move-elements') {
      setAlignmentGuides([]);
      if (interaction.hasMoved) {
        // Restore initial state into history and commit current moved state
        const currentSnapshot = elements;
        onPreviewElements(() => interaction.initialElements);
        onCommitElements(() => currentSnapshot, true);
        lastTapRef.current = null;
      } else if (e.pointerType !== 'mouse' && interaction.movingIds.size === 1) {
        const elId = Array.from(interaction.movingIds)[0];
        const sp = getLocalScreenPoint(e.clientX, e.clientY);
        const now = Date.now();
        const prevTap = lastTapRef.current;
        if (
          prevTap &&
          prevTap.elementId === elId &&
          now - prevTap.time < 380 &&
          Math.hypot(sp.x - prevTap.point.x, sp.y - prevTap.point.y) < 32
        ) {
          lastTapRef.current = null;
          const target = elementsById.get(elId);
          if (target) {
            if (target.type === 'shape' || target.type === 'text') {
              startTextEditing(target);
            } else if (target.type === 'arrow') {
              onRequestEditArrowLabel(target.id);
            }
          }
        } else {
          lastTapRef.current = { elementId: elId, time: now, point: sp };
        }
      }
    } else if (interaction.type === 'resize-element') {
      if (interaction.hasResized) {
        const currentSnapshot = elements;
        onPreviewElements(() => interaction.initialElements);
        onCommitElements(() => currentSnapshot, true);
      }
    } else if (interaction.type === 'marquee') {
      const box: Bounds = {
        x: Math.min(interaction.startWorld.x, interaction.currentWorld.x),
        y: Math.min(interaction.startWorld.y, interaction.currentWorld.y),
        width: Math.abs(interaction.currentWorld.x - interaction.startWorld.x),
        height: Math.abs(interaction.currentWorld.y - interaction.startWorld.y),
      };
      if (box.width > 4 || box.height > 4) {
        const matched = elements
          .filter((el) => boundsIntersect(box, getElementBounds(el, elementsById)))
          .map((el) => el.id);
        if (interaction.additive) {
          onSelectIds(Array.from(new Set([...interaction.initialSelectedIds, ...matched])));
        } else {
          onSelectIds(matched);
        }
      }
    }

    setHoverSnap(null);
    setInteraction({ type: 'idle' });
  };

  // Grid CSS styling synchronized with infinite viewport
  const gridBackgroundStyle = useMemo<React.CSSProperties>(() => {
    const step = 28 * viewport.zoom;
    const offsetX = ((viewport.x % step) + step) % step;
    const offsetY = ((viewport.y % step) + step) % step;

    if (gridStyle === 'dots') {
      const dotColor = darkCanvas ? 'rgba(148, 163, 184, 0.22)' : 'rgba(148, 163, 184, 0.45)';
      return {
        backgroundImage: `radial-gradient(circle, ${dotColor} ${Math.max(1, 1.15 * viewport.zoom)}px, transparent 1px)`,
        backgroundSize: `${step}px ${step}px`,
        backgroundPosition: `${offsetX}px ${offsetY}px`,
      };
    }
    if (gridStyle === 'lines') {
      const lineColor = darkCanvas ? 'rgba(148, 163, 184, 0.1)' : 'rgba(203, 213, 225, 0.55)';
      return {
        backgroundImage: `linear-gradient(to right, ${lineColor} 1px, transparent 1px), linear-gradient(to bottom, ${lineColor} 1px, transparent 1px)`,
        backgroundSize: `${step}px ${step}px`,
        backgroundPosition: `${offsetX}px ${offsetY}px`,
      };
    }
    return {};
  }, [viewport, gridStyle, darkCanvas]);

  const cursorClass = useMemo(() => {
    if (interaction.type === 'pan' || spacePressed || activeTool === 'hand') {
      return interaction.type === 'pan' ? 'cursor-grabbing' : 'cursor-grab';
    }
    if (activeTool === 'pen' || activeTool === 'highlighter' || activeTool === 'arrow' || SHAPE_TOOLS.has(activeTool)) {
      return 'cursor-crosshair';
    }
    if (activeTool === 'text') return 'cursor-text';
    if (activeTool === 'eraser') return 'cursor-cell';
    return 'cursor-default';
  }, [activeTool, interaction.type, spacePressed]);

  // Single selected element helpers
  const singleSelected =
    selectedIds.length === 1 ? elementsById.get(selectedIds[0]) ?? null : null;

  const editingTarget = editingTextId ? elementsById.get(editingTextId) ?? null : null;
  const editingArrowTarget = editingArrowLabelId
    ? (elementsById.get(editingArrowLabelId) as ArrowElement | undefined) ?? null
    : null;
  const editingArrowGeom = useMemo(
    () => (editingArrowTarget ? computeArrowGeometry(editingArrowTarget, elementsById) : null),
    [editingArrowTarget, elementsById]
  );

  // Determine shapes near pointer during arrow drag to reveal anchor ports
  const anchorVisibleShapeIds = useMemo(() => {
    const ids = new Set<string>();
    if (hoverSnap) ids.add(hoverSnap.shapeId);
    if (activeTool === 'arrow' || interaction.type === 'create-arrow' || interaction.type === 'drag-arrow-endpoint') {
      for (const el of elements) {
        if (el.type === 'shape') ids.add(el.id);
      }
    }
    return ids;
  }, [activeTool, elements, hoverSnap, interaction.type]);

  return (
    <div
      ref={containerRef}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      onPointerCancel={handlePointerUp}
      className={`canvas-surface relative h-full w-full overflow-hidden transition-colors duration-150 ${
        darkCanvas ? 'bg-slate-950' : 'bg-[#F8FAFC]'
      } ${cursorClass}`}
      style={gridBackgroundStyle}
    >
      {/* Infinite World SVG Layer */}
      <svg
        className="pointer-events-none absolute inset-0 h-full w-full"
        xmlns="http://www.w3.org/2000/svg"
      >
        <defs>
          <filter id="sticky-shadow" x="-15%" y="-15%" width="130%" height="140%">
            <feDropShadow dx="0" dy="6" stdDeviation="6" floodColor="#0F172A" floodOpacity="0.12" />
          </filter>
        </defs>

        <g transform={`translate(${viewport.x}, ${viewport.y}) scale(${viewport.zoom})`}>
          {sortedElements.map((el) => {
            const isSelected = selectedSet.has(el.id);
            const isEditingThis = editingTextId === el.id;

            if (el.type === 'shape') {
              const dashArray =
                el.strokeStyle === 'dashed'
                  ? `${Math.max(6, el.strokeWidth * 3)} ${Math.max(4, el.strokeWidth * 2)}`
                  : el.strokeStyle === 'dotted'
                    ? `${Math.max(1.5, el.strokeWidth)} ${Math.max(4, el.strokeWidth * 2.2)}`
                    : undefined;

              const padX = el.shapeKind === 'diamond' ? Math.round(el.width * 0.16) : 12;

              return (
                <g
                  key={el.id}
                  onDoubleClick={(e) => {
                    e.stopPropagation();
                    startTextEditing(el);
                  }}
                  className="pointer-events-auto"
                >
                  <path
                    d={getShapePathD(el)}
                    fill={el.fillColor}
                    stroke={el.strokeColor}
                    strokeWidth={el.strokeWidth}
                    strokeDasharray={dashArray}
                    strokeLinejoin="round"
                    strokeLinecap="round"
                    filter={el.shapeKind === 'sticky' ? 'url(#sticky-shadow)' : undefined}
                  />
                  {!isEditingThis && el.text && (
                    <foreignObject
                      x={el.x + padX}
                      y={el.y + 8}
                      width={Math.max(10, el.width - padX * 2)}
                      height={Math.max(10, el.height - 16)}
                      className="pointer-events-none overflow-hidden"
                    >
                      <div
                        style={{
                          color: el.textColor,
                          fontSize: `${el.fontSize}px`,
                          fontFamily: getFontFamilyCss(el.fontFamily),
                          textAlign: el.textAlign,
                          lineHeight: 1.35,
                          fontWeight: 500,
                          width: '100%',
                          height: '100%',
                          display: 'flex',
                          alignItems: el.shapeKind === 'sticky' ? 'flex-start' : 'center',
                          justifyContent:
                            el.textAlign === 'left'
                              ? 'flex-start'
                              : el.textAlign === 'right'
                                ? 'flex-end'
                                : 'center',
                          whiteSpace: 'pre-wrap',
                          wordBreak: 'break-word',
                        }}
                      >
                        {el.text}
                      </div>
                    </foreignObject>
                  )}
                  {isSelected && (
                    <rect
                      x={el.x - 3}
                      y={el.y - 3}
                      width={el.width + 6}
                      height={el.height + 6}
                      fill="none"
                      stroke="#2563EB"
                      strokeWidth={1.5 / viewport.zoom}
                      strokeDasharray={`${4 / viewport.zoom} ${3 / viewport.zoom}`}
                      rx={4}
                      className="pointer-events-none"
                    />
                  )}
                </g>
              );
            }

            if (el.type === 'text') {
              return (
                <g
                  key={el.id}
                  onDoubleClick={(e) => {
                    e.stopPropagation();
                    startTextEditing(el);
                  }}
                  className="pointer-events-auto"
                >
                  <rect
                    x={el.x}
                    y={el.y}
                    width={el.width}
                    height={el.height}
                    fill="transparent"
                    stroke={isSelected ? '#2563EB' : 'transparent'}
                    strokeWidth={1.25 / viewport.zoom}
                    strokeDasharray={`${4 / viewport.zoom} ${3 / viewport.zoom}`}
                    rx={4}
                  />
                  {!isEditingThis && (
                    <foreignObject
                      x={el.x + 4}
                      y={el.y + 4}
                      width={Math.max(16, el.width - 8)}
                      height={Math.max(16, el.height - 8)}
                      className="pointer-events-none overflow-visible"
                    >
                      <div
                        style={{
                          color: darkCanvas && el.textColor === '#0F172A' ? '#F8FAFC' : el.textColor,
                          fontSize: `${el.fontSize}px`,
                          fontFamily: getFontFamilyCss(el.fontFamily),
                          textAlign: el.textAlign,
                          lineHeight: 1.35,
                          fontWeight: 500,
                          whiteSpace: 'pre-wrap',
                          wordBreak: 'break-word',
                        }}
                      >
                        {el.text}
                      </div>
                    </foreignObject>
                  )}
                </g>
              );
            }

            if (el.type === 'arrow') {
              const geom = computeArrowGeometry(el, elementsById);
              const headSize = Math.max(10, el.strokeWidth * 3.8);
              const dashArray =
                el.strokeStyle === 'dashed'
                  ? `${Math.max(6, el.strokeWidth * 3)} ${Math.max(4, el.strokeWidth * 2)}`
                  : el.strokeStyle === 'dotted'
                    ? `${Math.max(1.5, el.strokeWidth)} ${Math.max(4, el.strokeWidth * 2.2)}`
                    : undefined;

              const strokeCol =
                darkCanvas && el.strokeColor === '#0F172A' ? '#E2E8F0' : el.strokeColor;

              return (
                <g
                  key={el.id}
                  onDoubleClick={(e) => {
                    e.stopPropagation();
                    onSelectIds([el.id]);
                    onRequestEditArrowLabel(el.id);
                  }}
                  className="pointer-events-auto"
                >
                  {/* Invisible wider hit target */}
                  <path
                    d={geom.path}
                    fill="none"
                    stroke="transparent"
                    strokeWidth={Math.max(14, el.strokeWidth + 10)}
                  />
                  {isSelected && (
                    <path
                      d={geom.path}
                      fill="none"
                      stroke="rgba(37, 99, 235, 0.28)"
                      strokeWidth={el.strokeWidth + 6 / viewport.zoom}
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    />
                  )}
                  <path
                    d={geom.path}
                    fill="none"
                    stroke={strokeCol}
                    strokeWidth={el.strokeWidth}
                    strokeDasharray={dashArray}
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                  {el.endHead === 'arrow' && (
                    <path
                      d={getArrowheadPath(geom.end, geom.endAngle, headSize)}
                      fill="none"
                      stroke={strokeCol}
                      strokeWidth={el.strokeWidth}
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    />
                  )}
                  {el.startHead === 'arrow' && (
                    <path
                      d={getArrowheadPath(geom.start, geom.startAngle, headSize)}
                      fill="none"
                      stroke={strokeCol}
                      strokeWidth={el.strokeWidth}
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    />
                  )}
                  {el.label && el.label.trim() && editingArrowLabelId !== el.id && (
                    <g
                      transform={`translate(${geom.labelPos.x}, ${geom.labelPos.y})`}
                      onDoubleClick={(e) => {
                        e.stopPropagation();
                        onSelectIds([el.id]);
                      }}
                    >
                      <rect
                        x={-(el.label.trim().length * 4 + 10)}
                        y={-12}
                        width={el.label.trim().length * 8 + 20}
                        height={24}
                        rx={6}
                        fill={darkCanvas ? '#0F172A' : '#FFFFFF'}
                        stroke={darkCanvas ? '#334155' : '#E2E8F0'}
                        strokeWidth={1}
                      />
                      <text
                        x={0}
                        y={1}
                        textAnchor="middle"
                        dominantBaseline="middle"
                        fontSize={12}
                        fontWeight={500}
                        fill={darkCanvas ? '#F8FAFC' : '#0F172A'}
                        style={{ fontFamily: getFontFamilyCss('sans') }}
                      >
                        {el.label.trim()}
                      </text>
                    </g>
                  )}
                </g>
              );
            }

            if (el.type === 'stroke') {
              const d = getFreehandSvgPath(el.points, el.size, el.isHighlighter);
              const strokeFill =
                darkCanvas && el.color === '#0F172A' && !el.isHighlighter ? '#F8FAFC' : el.color;
              return (
                <g key={el.id} className="pointer-events-auto">
                  <path
                    d={d}
                    fill={strokeFill}
                    opacity={el.isHighlighter ? 0.36 : 1}
                  />
                  {isSelected && (
                    <rect
                      x={el.x}
                      y={el.y}
                      width={el.width}
                      height={el.height}
                      fill="none"
                      stroke="#2563EB"
                      strokeWidth={1.25 / viewport.zoom}
                      strokeDasharray={`${4 / viewport.zoom} ${3 / viewport.zoom}`}
                      rx={4}
                    />
                  )}
                </g>
              );
            }

            return null;
          })}

          {/* Live freehand stroke preview */}
          {interaction.type === 'draw-stroke' && (
            <path
              d={getFreehandSvgPath(
                interaction.points,
                interaction.size,
                interaction.isHighlighter
              )}
              fill={
                darkCanvas && interaction.color === '#0F172A' && !interaction.isHighlighter
                  ? '#F8FAFC'
                  : interaction.color
              }
              opacity={interaction.isHighlighter ? 0.36 : 1}
            />
          )}

          {/* Live shape creation preview */}
          {interaction.type === 'create-shape' && (
            <path
              d={getShapePathD(
                createShapeElement(
                  interaction.shapeKind,
                  Math.min(interaction.startWorld.x, interaction.currentWorld.x),
                  Math.min(interaction.startWorld.y, interaction.currentWorld.y),
                  Math.max(12, Math.abs(interaction.currentWorld.x - interaction.startWorld.x)),
                  Math.max(12, Math.abs(interaction.currentWorld.y - interaction.startWorld.y))
                )
              )}
              fill={
                interaction.shapeKind === 'sticky' ? '#FEF3C7' : toolDefaults.fillColor
              }
              fillOpacity={0.75}
              stroke="#2563EB"
              strokeWidth={1.75 / viewport.zoom}
              strokeDasharray={`${5 / viewport.zoom} ${4 / viewport.zoom}`}
            />
          )}

          {/* Live arrow creation preview */}
          {interaction.type === 'create-arrow' && (() => {
            const previewArrow: ArrowElement = {
              id: 'preview',
              type: 'arrow',
              start: interaction.startWorld,
              end: interaction.currentWorld,
              startBinding: interaction.startBinding,
              endBinding: interaction.endBinding,
              routing: toolDefaults.arrowRouting,
              strokeColor: '#2563EB',
              strokeWidth: toolDefaults.strokeWidth,
              strokeStyle: 'solid',
              startHead: toolDefaults.arrowStartHead,
              endHead: 'arrow',
              zIndex: 9999,
            };
            const geom = computeArrowGeometry(previewArrow, elementsById);
            return (
              <g>
                <path
                  d={geom.path}
                  fill="none"
                  stroke="#2563EB"
                  strokeWidth={toolDefaults.strokeWidth}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
                <path
                  d={getArrowheadPath(geom.end, geom.endAngle, 12)}
                  fill="none"
                  stroke="#2563EB"
                  strokeWidth={toolDefaults.strokeWidth}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </g>
            );
          })()}

          {/* Magnetic shape anchor ports when connecting arrows */}
          {Array.from(anchorVisibleShapeIds).map((shapeId) => {
            const shape = elementsById.get(shapeId);
            if (!shape || shape.type !== 'shape') return null;
            return getAllShapeAnchors(shape).map((anchor) => {
              const isSnapped =
                hoverSnap?.shapeId === shape.id && hoverSnap?.side === anchor.side;
              const r = (isSnapped ? 7 : 4.5) / viewport.zoom;
              return (
                <circle
                  key={`${shape.id}-${anchor.side}`}
                  cx={anchor.point.x}
                  cy={anchor.point.y}
                  r={r}
                  fill={isSnapped ? '#2563EB' : '#FFFFFF'}
                  stroke="#2563EB"
                  strokeWidth={1.8 / viewport.zoom}
                />
              );
            });
          })}

          {/* Alignment snap guides */}
          {alignmentGuides.map((g, i) =>
            g.axis === 'x' ? (
              <line
                key={`gx-${i}`}
                x1={g.value}
                y1={g.start}
                x2={g.value}
                y2={g.end}
                stroke="#2563EB"
                strokeWidth={1 / viewport.zoom}
                strokeDasharray={`${4 / viewport.zoom} ${3 / viewport.zoom}`}
              />
            ) : (
              <line
                key={`gy-${i}`}
                x1={g.start}
                y1={g.value}
                x2={g.end}
                y2={g.value}
                stroke="#2563EB"
                strokeWidth={1 / viewport.zoom}
                strokeDasharray={`${4 / viewport.zoom} ${3 / viewport.zoom}`}
              />
            )
          )}

          {/* Marquee selection box */}
          {interaction.type === 'marquee' && (
            <rect
              x={Math.min(interaction.startWorld.x, interaction.currentWorld.x)}
              y={Math.min(interaction.startWorld.y, interaction.currentWorld.y)}
              width={Math.abs(interaction.currentWorld.x - interaction.startWorld.x)}
              height={Math.abs(interaction.currentWorld.y - interaction.startWorld.y)}
              fill="rgba(37, 99, 235, 0.08)"
              stroke="#2563EB"
              strokeWidth={1.25 / viewport.zoom}
            />
          )}

          {/* Resize handles for single selected shape or text */}
          {singleSelected &&
            (singleSelected.type === 'shape' || singleSelected.type === 'text') &&
            !editingTextId && (() => {
              const { x, y, width: w, height: h } = singleSelected;
              const handles: Array<{ id: ResizeHandle; cx: number; cy: number; cursor: string }> = [
                { id: 'nw', cx: x, cy: y, cursor: 'nwse-resize' },
                { id: 'n', cx: x + w / 2, cy: y, cursor: 'ns-resize' },
                { id: 'ne', cx: x + w, cy: y, cursor: 'nesw-resize' },
                { id: 'e', cx: x + w, cy: y + h / 2, cursor: 'ew-resize' },
                { id: 'se', cx: x + w, cy: y + h, cursor: 'nwse-resize' },
                { id: 's', cx: x + w / 2, cy: y + h, cursor: 'ns-resize' },
                { id: 'sw', cx: x, cy: y + h, cursor: 'nesw-resize' },
                { id: 'w', cx: x, cy: y + h / 2, cursor: 'ew-resize' },
              ];
              const size = 8 / viewport.zoom;
              return handles.map((hd) => (
                <rect
                  key={hd.id}
                  x={hd.cx - size / 2}
                  y={hd.cy - size / 2}
                  width={size}
                  height={size}
                  rx={1.5 / viewport.zoom}
                  fill="#FFFFFF"
                  stroke="#2563EB"
                  strokeWidth={1.5 / viewport.zoom}
                  style={{ cursor: hd.cursor }}
                  className="pointer-events-auto"
                  onPointerDown={(e) => {
                    e.stopPropagation();
                    containerRef.current?.setPointerCapture(e.pointerId);
                    const sp = getLocalScreenPoint(e.clientX, e.clientY);
                    setInteraction({
                      type: 'resize-element',
                      elementId: singleSelected.id,
                      handle: hd.id,
                      startWorld: screenToWorld(sp, viewport),
                      initialBounds: { x, y, width: w, height: h },
                      initialElements: elements,
                      hasResized: false,
                    });
                  }}
                />
              ));
            })()}

          {/* Draggable endpoints for single selected arrow */}
          {singleSelected && singleSelected.type === 'arrow' && (() => {
            const geom = computeArrowGeometry(singleSelected, elementsById);
            const r = 6 / viewport.zoom;
            return (
              <>
                <circle
                  cx={geom.start.x}
                  cy={geom.start.y}
                  r={r}
                  fill="#FFFFFF"
                  stroke="#2563EB"
                  strokeWidth={2 / viewport.zoom}
                  style={{ cursor: 'move' }}
                  className="pointer-events-auto"
                  onPointerDown={(e) => {
                    e.stopPropagation();
                    containerRef.current?.setPointerCapture(e.pointerId);
                    setInteraction({
                      type: 'drag-arrow-endpoint',
                      arrowId: singleSelected.id,
                      endpoint: 'start',
                      initialElements: elements,
                    });
                  }}
                />
                <circle
                  cx={geom.end.x}
                  cy={geom.end.y}
                  r={r}
                  fill="#FFFFFF"
                  stroke="#2563EB"
                  strokeWidth={2 / viewport.zoom}
                  style={{ cursor: 'move' }}
                  className="pointer-events-auto"
                  onPointerDown={(e) => {
                    e.stopPropagation();
                    containerRef.current?.setPointerCapture(e.pointerId);
                    setInteraction({
                      type: 'drag-arrow-endpoint',
                      arrowId: singleSelected.id,
                      endpoint: 'end',
                      initialElements: elements,
                    });
                  }}
                />
              </>
            );
          })()}
        </g>
      </svg>

      {/* Quick-connect "+" handles around single selected shape */}
      {singleSelected &&
        singleSelected.type === 'shape' &&
        activeTool === 'select' &&
        interaction.type === 'idle' &&
        !editingTextId &&
        getAllShapeAnchors(singleSelected).map((anchor) => {
          const offset = 22;
          const dir =
            anchor.side === 'top'
              ? { x: 0, y: -offset }
              : anchor.side === 'right'
                ? { x: offset, y: 0 }
                : anchor.side === 'bottom'
                  ? { x: 0, y: offset }
                  : { x: -offset, y: 0 };

          const screenX = anchor.point.x * viewport.zoom + viewport.x + dir.x;
          const screenY = anchor.point.y * viewport.zoom + viewport.y + dir.y;

          return (
            <button
              key={`quick-${anchor.side}`}
              type="button"
              title="Click to add connected node, or drag to connect to another shape"
              aria-label={`Connect from ${anchor.side}`}
              onPointerDown={(e) => {
                e.stopPropagation();
                containerRef.current?.setPointerCapture(e.pointerId);
                setInteraction({
                  type: 'create-arrow',
                  startWorld: anchor.point,
                  startBinding: { elementId: singleSelected.id, side: anchor.side, offset: 0 },
                  currentWorld: anchor.point,
                  endBinding: null,
                  quickSourceShapeId: singleSelected.id,
                  quickSide: anchor.side,
                });
              }}
              style={{
                left: `${screenX}px`,
                top: `${screenY}px`,
              }}
              className="absolute -translate-x-1/2 -translate-y-1/2 flex h-7 w-7 sm:h-6 sm:w-6 items-center justify-center rounded-full bg-white dark:bg-slate-800 border border-blue-400 text-blue-600 dark:text-blue-300 shadow-sm hover:bg-blue-600 hover:text-white hover:scale-110 transition-all z-20"
            >
              <Plus className="h-3.5 w-3.5" />
            </button>
          );
        })}

      {/* Inline Textarea Editor for Shape or Standalone Text */}
      {editingTarget && (editingTarget.type === 'shape' || editingTarget.type === 'text') && (
        <textarea
          ref={textareaRef}
          value={editingValue}
          onChange={(e) => setEditingValue(e.target.value)}
          onBlur={commitTextEdit}
          onKeyDown={(e) => {
            if (e.key === 'Escape' || ((e.metaKey || e.ctrlKey) && e.key === 'Enter')) {
              e.preventDefault();
              commitTextEdit();
            }
            e.stopPropagation();
          }}
          placeholder={editingTarget.type === 'text' ? 'Type text...' : 'Add label...'}
          style={{
            left: `${(editingTarget.x + (editingTarget.type === 'shape' ? 10 : 0)) * viewport.zoom + viewport.x}px`,
            top: `${(editingTarget.y + (editingTarget.type === 'shape' ? 10 : 0)) * viewport.zoom + viewport.y}px`,
            width: `${Math.max(80, (editingTarget.width - (editingTarget.type === 'shape' ? 20 : 0)) * viewport.zoom)}px`,
            height: `${Math.max(40, (editingTarget.height - (editingTarget.type === 'shape' ? 20 : 0)) * viewport.zoom)}px`,
            fontSize: `${editingTarget.fontSize * viewport.zoom}px`,
            fontFamily: getFontFamilyCss(editingTarget.fontFamily),
            textAlign: editingTarget.textAlign,
            color:
              darkCanvas && editingTarget.textColor === '#0F172A' && editingTarget.type === 'text'
                ? '#F8FAFC'
                : editingTarget.textColor,
          }}
          className="absolute z-40 resize-none rounded-md bg-white/85 dark:bg-slate-900/85 backdrop-blur-xs border-2 border-blue-500 p-1.5 leading-snug font-medium focus:outline-none shadow-md"
        />
      )}

      {/* Inline Label Editor for Arrow */}
      {editingArrowTarget && editingArrowGeom && (
        <input
          ref={arrowInputRef}
          type="text"
          value={editingArrowValue}
          onChange={(e) => setEditingArrowValue(e.target.value)}
          onBlur={commitArrowLabelEdit}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === 'Escape') {
              e.preventDefault();
              commitArrowLabelEdit();
            }
            e.stopPropagation();
          }}
          placeholder="Connector label..."
          style={{
            left: `${editingArrowGeom.labelPos.x * viewport.zoom + viewport.x}px`,
            top: `${editingArrowGeom.labelPos.y * viewport.zoom + viewport.y}px`,
          }}
          className="absolute z-40 -translate-x-1/2 -translate-y-1/2 w-40 rounded-lg bg-white dark:bg-slate-900 border-2 border-blue-500 px-2.5 py-1 text-xs font-medium text-slate-900 dark:text-slate-100 text-center shadow-lg focus:outline-none"
        />
      )}
    </div>
  );
};
