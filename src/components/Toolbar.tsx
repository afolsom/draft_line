import React, { useState, useRef, useEffect } from 'react';
import {
  MousePointer2,
  Hand,
  Pen,
  Highlighter,
  Eraser,
  Square,
  Diamond,
  Circle,
  StickyNote,
  ArrowUpRight,
  Type,
  Undo2,
  Redo2,
  ChevronRight,
  RectangleHorizontal,
} from 'lucide-react';
import { ShapeKind, ToolType } from '../types/board';

interface ToolbarProps {
  activeTool: ToolType;
  lastShapeTool: ShapeKind;
  onSelectTool: (tool: ToolType) => void;
  canUndo: boolean;
  canRedo: boolean;
  onUndo: () => void;
  onRedo: () => void;
}

const SHAPE_OPTIONS: Array<{
  kind: ShapeKind;
  label: string;
  shortcut?: string;
  renderIcon: (cls: string) => React.ReactNode;
}> = [
  {
    kind: 'rectangle',
    label: 'Rectangle',
    shortcut: 'R',
    renderIcon: (cls) => <Square className={cls} />,
  },
  {
    kind: 'rounded-rect',
    label: 'Rounded Box',
    renderIcon: (cls) => <RectangleHorizontal className={cls} />,
  },
  {
    kind: 'diamond',
    label: 'Decision',
    shortcut: 'D',
    renderIcon: (cls) => <Diamond className={cls} />,
  },
  {
    kind: 'ellipse',
    label: 'Ellipse',
    shortcut: 'O',
    renderIcon: (cls) => <Circle className={cls} />,
  },
  {
    kind: 'pill',
    label: 'Terminal',
    renderIcon: (cls) => (
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className={cls}>
        <rect x="3" y="6" width="18" height="12" rx="6" />
      </svg>
    ),
  },
  {
    kind: 'parallelogram',
    label: 'Data I/O',
    renderIcon: (cls) => (
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className={cls}>
        <polygon points="6,6 21,6 18,18 3,18" strokeLinejoin="round" />
      </svg>
    ),
  },
  {
    kind: 'sticky',
    label: 'Sticky Note',
    shortcut: 'S',
    renderIcon: (cls) => <StickyNote className={cls} />,
  },
];

const SHAPE_KINDS = new Set<string>(SHAPE_OPTIONS.map((s) => s.kind));

export const Toolbar: React.FC<ToolbarProps> = ({
  activeTool,
  lastShapeTool,
  onSelectTool,
  canUndo,
  canRedo,
  onUndo,
  onRedo,
}) => {
  const [shapesOpen, setShapesOpen] = useState(false);
  const popoverRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handleOutside = (e: PointerEvent) => {
      if (popoverRef.current && !popoverRef.current.contains(e.target as Node)) {
        setShapesOpen(false);
      }
    };
    if (shapesOpen) {
      window.addEventListener('pointerdown', handleOutside);
      return () => window.removeEventListener('pointerdown', handleOutside);
    }
  }, [shapesOpen]);

  const isShapeActive = SHAPE_KINDS.has(activeTool);
  const currentShapeDef =
    SHAPE_OPTIONS.find((s) => s.kind === (isShapeActive ? activeTool : lastShapeTool)) ??
    SHAPE_OPTIONS[0];

  const toolButtonClass = (active: boolean) =>
    `relative flex h-9 w-9 sm:h-10 sm:w-10 [@media(max-height:560px)]:h-9 [@media(max-height:560px)]:w-9 items-center justify-center rounded-lg transition-colors shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 ${
      active
        ? 'bg-blue-600 text-white shadow-sm'
        : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-900 dark:hover:text-white'
    }`;

  return (
    <aside
      ref={popoverRef}
      aria-label="Drawing and flowchart tools"
      className="fixed left-[max(0.625rem,env(safe-area-inset-left))] sm:left-[max(1rem,env(safe-area-inset-left))] z-30 [@media(max-height:560px)]:top-14 [@media(max-height:560px)]:translate-y-0 [@media(min-height:561px)_and_(max-height:720px)]:top-[114px] [@media(min-height:561px)_and_(max-height:720px)]:translate-y-0 [@media(min-height:721px)]:top-1/2 [@media(min-height:721px)]:-translate-y-1/2"
    >
      <div className="flex flex-col items-center gap-1 rounded-xl bg-white/95 dark:bg-slate-900/95 backdrop-blur-md border border-slate-200 dark:border-slate-800 shadow-lg p-1.5 [@media(max-height:560px)]:grid [@media(max-height:560px)]:grid-cols-2 [@media(max-height:560px)]:gap-1 [@media(max-height:560px)]:max-h-[calc(100dvh-7.5rem)] [@media(min-height:561px)_and_(max-height:720px)]:max-h-[calc(100dvh-10.5rem)] [@media(min-height:721px)]:max-h-[calc(100dvh-10rem)] overflow-y-auto no-scrollbar">
        <button
          type="button"
          onClick={() => {
            setShapesOpen(false);
            onSelectTool('select');
          }}
          title="Select & Move (V)"
          aria-label="Select tool"
          aria-pressed={activeTool === 'select'}
          className={toolButtonClass(activeTool === 'select')}
        >
          <MousePointer2 className="h-[18px] w-[18px]" />
        </button>

        <button
          type="button"
          onClick={() => {
            setShapesOpen(false);
            onSelectTool('hand');
          }}
          title="Pan Canvas (H or Space)"
          aria-label="Pan hand tool"
          aria-pressed={activeTool === 'hand'}
          className={toolButtonClass(activeTool === 'hand')}
        >
          <Hand className="h-[18px] w-[18px]" />
        </button>

        <div className="my-1 h-px w-6 bg-slate-200 dark:bg-slate-700 [@media(max-height:560px)]:hidden" />

        <button
          type="button"
          onClick={() => {
            setShapesOpen(false);
            onSelectTool('pen');
          }}
          title="Stylus & Pen (P)"
          aria-label="Pen tool"
          aria-pressed={activeTool === 'pen'}
          className={toolButtonClass(activeTool === 'pen')}
        >
          <Pen className="h-[18px] w-[18px]" />
        </button>

        <button
          type="button"
          onClick={() => {
            setShapesOpen(false);
            onSelectTool('highlighter');
          }}
          title="Highlighter (M)"
          aria-label="Highlighter tool"
          aria-pressed={activeTool === 'highlighter'}
          className={toolButtonClass(activeTool === 'highlighter')}
        >
          <Highlighter className="h-[18px] w-[18px]" />
        </button>

        <button
          type="button"
          onClick={() => {
            setShapesOpen(false);
            onSelectTool('eraser');
          }}
          title="Eraser (E)"
          aria-label="Eraser tool"
          aria-pressed={activeTool === 'eraser'}
          className={toolButtonClass(activeTool === 'eraser')}
        >
          <Eraser className="h-[18px] w-[18px]" />
        </button>

        <div className="my-1 h-px w-6 bg-slate-200 dark:bg-slate-700 [@media(max-height:560px)]:hidden" />

        {/* Shapes tool trigger */}
        <button
          type="button"
          onClick={() => {
            if (isShapeActive) {
              setShapesOpen((prev) => !prev);
            } else {
              onSelectTool(lastShapeTool);
              setShapesOpen(true);
            }
          }}
          title={`Shapes: ${currentShapeDef.label} (R/D/O/S)`}
          aria-label="Flowchart shapes"
          aria-expanded={shapesOpen}
          aria-pressed={isShapeActive}
          className={toolButtonClass(isShapeActive)}
        >
          {currentShapeDef.renderIcon('h-[18px] w-[18px]')}
          <ChevronRight className="absolute right-0.5 bottom-0.5 h-2.5 w-2.5 opacity-70" />
        </button>

        <button
          type="button"
          onClick={() => {
            setShapesOpen(false);
            onSelectTool('arrow');
          }}
          title="Snapping Arrow Connector (A)"
          aria-label="Connector arrow tool"
          aria-pressed={activeTool === 'arrow'}
          className={toolButtonClass(activeTool === 'arrow')}
        >
          <ArrowUpRight className="h-[18px] w-[18px]" />
        </button>

        <button
          type="button"
          onClick={() => {
            setShapesOpen(false);
            onSelectTool('text');
          }}
          title="Standalone Text (T)"
          aria-label="Text tool"
          aria-pressed={activeTool === 'text'}
          className={toolButtonClass(activeTool === 'text')}
        >
          <Type className="h-[18px] w-[18px]" />
        </button>

        <div className="my-1 h-px w-6 bg-slate-200 dark:bg-slate-700 [@media(max-height:560px)]:hidden" />

        <button
          type="button"
          onClick={onUndo}
          disabled={!canUndo}
          title="Undo (Ctrl/Cmd+Z)"
          aria-label="Undo"
          className="flex h-9 w-9 sm:h-10 sm:w-10 [@media(max-height:560px)]:h-9 [@media(max-height:560px)]:w-9 items-center justify-center rounded-lg shrink-0 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-35 disabled:pointer-events-none transition-colors"
        >
          <Undo2 className="h-[17px] w-[17px]" />
        </button>

        <button
          type="button"
          onClick={onRedo}
          disabled={!canRedo}
          title="Redo (Ctrl/Cmd+Shift+Z)"
          aria-label="Redo"
          className="flex h-9 w-9 sm:h-10 sm:w-10 [@media(max-height:560px)]:h-9 [@media(max-height:560px)]:w-9 items-center justify-center rounded-lg shrink-0 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-35 disabled:pointer-events-none transition-colors"
        >
          <Redo2 className="h-[17px] w-[17px]" />
        </button>
      </div>

      {/* Shapes flyout rendered outside the scrollable container so it is never clipped */}
      {shapesOpen && (
        <div
          role="menu"
          className="absolute left-full ml-2 top-0 [@media(min-height:561px)]:top-1/2 [@media(min-height:561px)]:-translate-y-1/2 w-48 max-h-[calc(100dvh-6rem)] overflow-y-auto rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-xl p-1.5 flex flex-col gap-0.5 z-40"
        >
          <div className="px-2.5 py-1 text-[11px] font-medium text-slate-400 dark:text-slate-500">
            Flowchart Shapes
          </div>
          {SHAPE_OPTIONS.map((shape) => {
            const active = activeTool === shape.kind;
            return (
              <button
                key={shape.kind}
                type="button"
                role="menuitem"
                onClick={() => {
                  onSelectTool(shape.kind);
                  setShapesOpen(false);
                }}
                className={`flex items-center justify-between gap-2 rounded-lg px-2.5 py-2 text-sm transition-colors whitespace-nowrap ${
                  active
                    ? 'bg-blue-50 text-blue-700 dark:bg-blue-950/60 dark:text-blue-300 font-medium'
                    : 'text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800'
                }`}
              >
                <span className="flex items-center gap-2.5">
                  {shape.renderIcon('h-4 w-4 shrink-0')}
                  <span>{shape.label}</span>
                </span>
                {shape.shortcut && (
                  <span className="font-mono-tabular text-[11px] text-slate-400">
                    {shape.shortcut}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      )}
    </aside>
  );
};
