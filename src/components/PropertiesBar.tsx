import React from 'react';
import {
  AlignCenter,
  AlignLeft,
  AlignRight,
  ArrowUp,
  ArrowDown,
  Copy,
  PenTool,
  Trash2,
  CornerDownRight,
  Spline,
  Minus,
  Tag,
} from 'lucide-react';
import {
  ArrowElement,
  ArrowRouting,
  BoardElement,
  FontFamilyOption,
  ShapeElement,
  ShapeKind,
  StrokeStyle,
  TextAlignOption,
  ToolDefaults,
  ToolType,
} from '../types/board';

interface PropertiesBarProps {
  activeTool: ToolType;
  selectedElements: BoardElement[];
  toolDefaults: ToolDefaults;
  stylusOnly: boolean;
  onToggleStylusOnly: () => void;
  onUpdateDefaults: (patch: Partial<ToolDefaults>) => void;
  onUpdateSelected: (updater: (el: BoardElement) => BoardElement) => void;
  onDeleteSelected: () => void;
  onDuplicateSelected: () => void;
  onMoveLayer: (dir: 'up' | 'down') => void;
  onEditArrowLabel: (arrowId: string) => void;
}

const STROKE_COLORS = [
  { label: 'Slate', value: '#0F172A' },
  { label: 'Blue', value: '#2563EB' },
  { label: 'Emerald', value: '#059669' },
  { label: 'Amber', value: '#D97706' },
  { label: 'Rose', value: '#E11D48' },
  { label: 'Violet', value: '#7C3AED' },
];

const FILL_COLORS = [
  { label: 'White', value: '#FFFFFF' },
  { label: 'Soft Slate', value: '#F1F5F9' },
  { label: 'Soft Blue', value: '#DBEAFE' },
  { label: 'Soft Emerald', value: '#D1FAE5' },
  { label: 'Soft Amber', value: '#FEF3C7' },
  { label: 'Soft Rose', value: '#FFE4E6' },
  { label: 'Soft Violet', value: '#EDE9FE' },
  { label: 'Transparent', value: 'transparent' },
];

const HIGHLIGHTER_COLORS = [
  { label: 'Yellow', value: '#FACC15' },
  { label: 'Mint', value: '#34D399' },
  { label: 'Sky', value: '#38BDF8' },
  { label: 'Pink', value: '#FB7185' },
];

const SHAPE_KINDS: Array<{ kind: ShapeKind; label: string }> = [
  { kind: 'rectangle', label: 'Rect' },
  { kind: 'rounded-rect', label: 'Round' },
  { kind: 'diamond', label: 'Diamond' },
  { kind: 'ellipse', label: 'Ellipse' },
  { kind: 'pill', label: 'Pill' },
  { kind: 'parallelogram', label: 'Data' },
  { kind: 'sticky', label: 'Sticky' },
];

export const PropertiesBar: React.FC<PropertiesBarProps> = ({
  activeTool,
  selectedElements,
  toolDefaults,
  stylusOnly,
  onToggleStylusOnly,
  onUpdateDefaults,
  onUpdateSelected,
  onDeleteSelected,
  onDuplicateSelected,
  onMoveLayer,
  onEditArrowLabel,
}) => {
  const hasSelection = selectedElements.length > 0;
  const first = selectedElements[0];

  const isPenMode = !hasSelection && activeTool === 'pen';
  const isHighlighterMode = !hasSelection && activeTool === 'highlighter';
  const isArrowMode = !hasSelection && activeTool === 'arrow';
  const isTextMode = !hasSelection && activeTool === 'text';
  const isShapeMode =
    !hasSelection &&
    ['rectangle', 'rounded-rect', 'diamond', 'ellipse', 'parallelogram', 'pill', 'sticky'].includes(
      activeTool
    );

  if (
    !hasSelection &&
    !isPenMode &&
    !isHighlighterMode &&
    !isArrowMode &&
    !isTextMode &&
    !isShapeMode
  ) {
    return null;
  }

  const shapeSelected = selectedElements.filter((e): e is ShapeElement => e.type === 'shape');
  const arrowSelected = selectedElements.filter((e): e is ArrowElement => e.type === 'arrow');
  const hasShapeSel = shapeSelected.length > 0;
  const hasArrowSel = arrowSelected.length > 0 && shapeSelected.length === 0;
  const hasTextSel =
    selectedElements.some((e) => e.type === 'text') && !hasShapeSel && !hasArrowSel;
  const hasStrokeSel =
    selectedElements.some((e) => e.type === 'stroke') && !hasShapeSel && !hasArrowSel && !hasTextSel;

  const activeStrokeColor = hasShapeSel
    ? shapeSelected[0].strokeColor
    : hasArrowSel
      ? arrowSelected[0].strokeColor
      : isPenMode
        ? toolDefaults.penColor
        : isHighlighterMode
          ? toolDefaults.highlighterColor
          : toolDefaults.strokeColor;

  const activeFillColor = hasShapeSel ? shapeSelected[0].fillColor : toolDefaults.fillColor;
  const activeStrokeWidth = hasShapeSel
    ? shapeSelected[0].strokeWidth
    : hasArrowSel
      ? arrowSelected[0].strokeWidth
      : toolDefaults.strokeWidth;

  const activeRouting: ArrowRouting = hasArrowSel
    ? arrowSelected[0].routing
    : toolDefaults.arrowRouting;

  const activeStrokeStyle: StrokeStyle = hasShapeSel
    ? shapeSelected[0].strokeStyle
    : hasArrowSel
      ? arrowSelected[0].strokeStyle
      : toolDefaults.strokeStyle;

  const activeFontSize =
    first && (first.type === 'shape' || first.type === 'text')
      ? first.fontSize
      : toolDefaults.fontSize;

  const activeFontFamily: FontFamilyOption =
    first && (first.type === 'shape' || first.type === 'text')
      ? first.fontFamily
      : toolDefaults.fontFamily;

  const activeTextAlign: TextAlignOption =
    first && (first.type === 'shape' || first.type === 'text')
      ? first.textAlign
      : toolDefaults.textAlign;

  const handleStrokeColorPick = (color: string) => {
    if (isPenMode) {
      onUpdateDefaults({ penColor: color });
    } else if (isHighlighterMode) {
      onUpdateDefaults({ highlighterColor: color });
    } else if (hasSelection) {
      onUpdateSelected((el) => {
        if (el.type === 'shape' || el.type === 'arrow') {
          return { ...el, strokeColor: color };
        }
        if (el.type === 'stroke') {
          return { ...el, color };
        }
        if (el.type === 'text') {
          return { ...el, textColor: color };
        }
        return el;
      });
    } else {
      onUpdateDefaults({ strokeColor: color });
    }
  };

  const handleFillColorPick = (color: string) => {
    if (hasSelection) {
      onUpdateSelected((el) => (el.type === 'shape' ? { ...el, fillColor: color } : el));
    } else {
      onUpdateDefaults({ fillColor: color });
    }
  };

  return (
    <div
      role="region"
      aria-label="Element and tool properties"
      className="fixed z-30 flex items-center gap-2 rounded-xl bg-white/95 dark:bg-slate-900/95 backdrop-blur-md border border-slate-200 dark:border-slate-800 shadow-lg px-2.5 sm:px-3 py-1.5 overflow-x-auto no-scrollbar top-[58px] [@media(min-height:560px)]:top-[64px] left-1/2 -translate-x-1/2 max-w-[calc(100vw-1.25rem)] sm:max-w-[92vw] [@media(max-height:560px)]:top-[54px] [@media(max-height:560px)]:left-[calc(max(0.625rem,env(safe-area-inset-left))+6.25rem)] [@media(max-height:560px)]:right-[max(0.625rem,env(safe-area-inset-right))] [@media(max-height:560px)]:translate-x-0 [@media(max-height:560px)]:w-fit [@media(max-height:560px)]:max-w-full [@media(max-height:560px)]:mx-auto"
    >
      {/* Ink / Stroke / Text Color Swatches */}
      <div className="flex items-center gap-1.5 shrink-0">
        <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400 mr-0.5 whitespace-nowrap">
          {isHighlighterMode
            ? 'Ink'
            : hasTextSel || isTextMode
              ? 'Text'
              : hasShapeSel || isShapeMode
                ? 'Border'
                : 'Stroke'}
        </span>
        {(isHighlighterMode ? HIGHLIGHTER_COLORS : STROKE_COLORS).map((c) => {
          const isCurrent =
            (hasTextSel && first.type === 'text' && first.textColor === c.value) ||
            (!hasTextSel && activeStrokeColor === c.value) ||
            (hasStrokeSel && first.type === 'stroke' && first.color === c.value);
          return (
            <button
              key={c.value}
              type="button"
              title={c.label}
              aria-label={`Color ${c.label}`}
              onClick={() => {
                if (isTextMode) {
                  onUpdateDefaults({ textColor: c.value });
                } else {
                  handleStrokeColorPick(c.value);
                }
              }}
              className={`h-6 w-6 sm:h-5 sm:w-5 rounded-full border transition-transform ${
                isCurrent
                  ? 'scale-110 ring-2 ring-blue-500 ring-offset-1 dark:ring-offset-slate-900 border-white'
                  : 'border-slate-300 dark:border-slate-600 hover:scale-105'
              }`}
              style={{ backgroundColor: c.value }}
            />
          );
        })}
      </div>

      {/* Fill Color Swatches for Shapes */}
      {(hasShapeSel || isShapeMode) && (
        <>
          <div className="h-5 w-px bg-slate-200 dark:bg-slate-700 shrink-0" />
          <div className="flex items-center gap-1.5 shrink-0">
            <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400 mr-0.5 whitespace-nowrap">
              Fill
            </span>
            {FILL_COLORS.map((c) => {
              const isCurrent = activeFillColor === c.value;
              return (
                <button
                  key={c.value}
                  type="button"
                  title={c.label}
                  aria-label={`Fill ${c.label}`}
                  onClick={() => handleFillColorPick(c.value)}
                  className={`h-6 w-6 sm:h-5 sm:w-5 rounded-md border transition-transform ${
                    isCurrent
                      ? 'scale-110 ring-2 ring-blue-500 ring-offset-1 dark:ring-offset-slate-900 border-slate-400'
                      : 'border-slate-300 dark:border-slate-600 hover:scale-105'
                  }`}
                  style={{
                    backgroundColor: c.value === 'transparent' ? 'transparent' : c.value,
                    backgroundImage:
                      c.value === 'transparent'
                        ? 'linear-gradient(135deg, transparent 45%, #ef4444 45%, #ef4444 55%, transparent 55%)'
                        : undefined,
                  }}
                />
              );
            })}
          </div>
        </>
      )}

      {/* Pen / Highlighter size + Stylus Palm Rejection */}
      {(isPenMode || isHighlighterMode) && (
        <>
          <div className="h-5 w-px bg-slate-200 dark:bg-slate-700 shrink-0" />
          <div className="flex items-center gap-1 shrink-0">
            <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400 mr-1 whitespace-nowrap">
              Size
            </span>
            {(isPenMode ? [2.5, 4.5, 7.5, 12] : [14, 22, 32]).map((sz) => {
              const active = isPenMode
                ? toolDefaults.penSize === sz
                : toolDefaults.highlighterSize === sz;
              return (
                <button
                  key={sz}
                  type="button"
                  onClick={() =>
                    onUpdateDefaults(isPenMode ? { penSize: sz } : { highlighterSize: sz })
                  }
                  className={`flex h-7 w-7 items-center justify-center rounded-md transition-colors ${
                    active
                      ? 'bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900'
                      : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                  }`}
                  title={`Stroke size ${sz}`}
                >
                  <span
                    className="rounded-full bg-current"
                    style={{
                      width: Math.min(14, Math.max(4, isPenMode ? sz * 1.1 : sz * 0.45)),
                      height: Math.min(14, Math.max(4, isPenMode ? sz * 1.1 : sz * 0.45)),
                    }}
                  />
                </button>
              );
            })}
          </div>
          <div className="h-5 w-px bg-slate-200 dark:bg-slate-700 shrink-0" />
          <button
            type="button"
            onClick={onToggleStylusOnly}
            aria-pressed={stylusOnly}
            title="When enabled, only a stylus draws and finger touch pans/zooms"
            className={`flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
              stylusOnly
                ? 'bg-blue-600 text-white'
                : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700'
            }`}
          >
            <PenTool className="h-3.5 w-3.5" />
            <span>Stylus Only</span>
          </button>
        </>
      )}

      {/* Stroke width & style for Shapes / Arrows */}
      {(hasShapeSel || isShapeMode || hasArrowSel || isArrowMode) && (
        <>
          <div className="h-5 w-px bg-slate-200 dark:bg-slate-700 shrink-0" />
          <div className="flex items-center gap-1 shrink-0">
            {[1.5, 2, 3, 4].map((w) => (
              <button
                key={w}
                type="button"
                onClick={() => {
                  if (hasSelection) {
                    onUpdateSelected((el) =>
                      el.type === 'shape' || el.type === 'arrow' ? { ...el, strokeWidth: w } : el
                    );
                  } else {
                    onUpdateDefaults({ strokeWidth: w });
                  }
                }}
                className={`px-2 py-1 rounded-md text-xs font-mono-tabular transition-colors whitespace-nowrap ${
                  activeStrokeWidth === w
                    ? 'bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900'
                    : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                }`}
              >
                {w}px
              </button>
            ))}
          </div>

          <div className="flex items-center gap-0.5 bg-slate-100 dark:bg-slate-800 rounded-lg p-0.5 shrink-0">
            {(['solid', 'dashed', 'dotted'] as StrokeStyle[]).map((st) => (
              <button
                key={st}
                type="button"
                onClick={() => {
                  if (hasSelection) {
                    onUpdateSelected((el) =>
                      el.type === 'shape' || el.type === 'arrow' ? { ...el, strokeStyle: st } : el
                    );
                  } else {
                    onUpdateDefaults({ strokeStyle: st });
                  }
                }}
                className={`px-2 py-1 rounded-md text-xs capitalize transition-colors whitespace-nowrap ${
                  activeStrokeStyle === st
                    ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-white shadow-xs font-medium'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900'
                }`}
              >
                {st}
              </button>
            ))}
          </div>
        </>
      )}

      {/* Shape converter when shape is selected */}
      {hasShapeSel && (
        <>
          <div className="h-5 w-px bg-slate-200 dark:bg-slate-700 shrink-0" />
          <select
            aria-label="Shape geometry"
            value={shapeSelected[0].shapeKind}
            onChange={(e) => {
              const kind = e.target.value as ShapeKind;
              onUpdateSelected((el) => (el.type === 'shape' ? { ...el, shapeKind: kind } : el));
            }}
            className="rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-2 py-1 text-xs font-medium text-slate-700 dark:text-slate-200 focus:outline-none focus:ring-2 focus:ring-blue-500"
          >
            {SHAPE_KINDS.map((s) => (
              <option key={s.kind} value={s.kind}>
                {s.label}
              </option>
            ))}
          </select>
        </>
      )}

      {/* Connector routing + heads */}
      {(hasArrowSel || isArrowMode) && (
        <>
          <div className="h-5 w-px bg-slate-200 dark:bg-slate-700 shrink-0" />
          <div className="flex items-center gap-0.5 bg-slate-100 dark:bg-slate-800 rounded-lg p-0.5 shrink-0">
            <button
              type="button"
              title="Elbow / Orthogonal"
              onClick={() => {
                if (hasSelection) {
                  onUpdateSelected((el) =>
                    el.type === 'arrow' ? { ...el, routing: 'elbow' } : el
                  );
                } else {
                  onUpdateDefaults({ arrowRouting: 'elbow' });
                }
              }}
              className={`flex items-center gap-1 px-2 py-1 rounded-md text-xs whitespace-nowrap ${
                activeRouting === 'elbow'
                  ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-white shadow-xs font-medium'
                  : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              <CornerDownRight className="h-3.5 w-3.5" />
              <span>Elbow</span>
            </button>
            <button
              type="button"
              title="Curved Bezier"
              onClick={() => {
                if (hasSelection) {
                  onUpdateSelected((el) =>
                    el.type === 'arrow' ? { ...el, routing: 'curved' } : el
                  );
                } else {
                  onUpdateDefaults({ arrowRouting: 'curved' });
                }
              }}
              className={`flex items-center gap-1 px-2 py-1 rounded-md text-xs whitespace-nowrap ${
                activeRouting === 'curved'
                  ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-white shadow-xs font-medium'
                  : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              <Spline className="h-3.5 w-3.5" />
              <span>Curved</span>
            </button>
            <button
              type="button"
              title="Straight Line"
              onClick={() => {
                if (hasSelection) {
                  onUpdateSelected((el) =>
                    el.type === 'arrow' ? { ...el, routing: 'straight' } : el
                  );
                } else {
                  onUpdateDefaults({ arrowRouting: 'straight' });
                }
              }}
              className={`flex items-center gap-1 px-2 py-1 rounded-md text-xs whitespace-nowrap ${
                activeRouting === 'straight'
                  ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-white shadow-xs font-medium'
                  : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              <Minus className="h-3.5 w-3.5" />
              <span>Straight</span>
            </button>
          </div>

          {hasArrowSel && arrowSelected.length === 1 && (
            <>
              <button
                type="button"
                onClick={() =>
                  onUpdateSelected((el) =>
                    el.type === 'arrow'
                      ? { ...el, startHead: el.startHead === 'arrow' ? 'none' : 'arrow' }
                      : el
                  )
                }
                className={`px-2 py-1 rounded-md text-xs font-medium whitespace-nowrap ${
                  arrowSelected[0].startHead === 'arrow'
                    ? 'bg-blue-50 text-blue-700 dark:bg-blue-950/60 dark:text-blue-300'
                    : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                }`}
              >
                Start Arrow
              </button>
              <button
                type="button"
                onClick={() =>
                  onUpdateSelected((el) =>
                    el.type === 'arrow'
                      ? { ...el, endHead: el.endHead === 'arrow' ? 'none' : 'arrow' }
                      : el
                  )
                }
                className={`px-2 py-1 rounded-md text-xs font-medium whitespace-nowrap ${
                  arrowSelected[0].endHead === 'arrow'
                    ? 'bg-blue-50 text-blue-700 dark:bg-blue-950/60 dark:text-blue-300'
                    : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                }`}
              >
                End Arrow
              </button>
              <button
                type="button"
                onClick={() => onEditArrowLabel(arrowSelected[0].id)}
                className="flex items-center gap-1 px-2 py-1 rounded-md text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 whitespace-nowrap"
              >
                <Tag className="h-3.5 w-3.5" />
                <span>Label</span>
              </button>
            </>
          )}
        </>
      )}

      {/* Typography controls for Shapes and Text */}
      {(hasShapeSel || hasTextSel || isTextMode) && (
        <>
          <div className="h-5 w-px bg-slate-200 dark:bg-slate-700 shrink-0" />
          <select
            aria-label="Font family"
            value={activeFontFamily}
            onChange={(e) => {
              const ff = e.target.value as FontFamilyOption;
              if (hasSelection) {
                onUpdateSelected((el) =>
                  el.type === 'shape' || el.type === 'text' ? { ...el, fontFamily: ff } : el
                );
              } else {
                onUpdateDefaults({ fontFamily: ff });
              }
            }}
            className="rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-2 py-1 text-xs font-medium text-slate-700 dark:text-slate-200 focus:outline-none focus:ring-2 focus:ring-blue-500"
          >
            <option value="sans">Sans</option>
            <option value="mono">Mono</option>
            <option value="hand">Hand</option>
          </select>

          <select
            aria-label="Font size"
            value={activeFontSize}
            onChange={(e) => {
              const fs = Number(e.target.value);
              if (hasSelection) {
                onUpdateSelected((el) =>
                  el.type === 'shape' || el.type === 'text' ? { ...el, fontSize: fs } : el
                );
              } else {
                onUpdateDefaults({ fontSize: fs });
              }
            }}
            className="rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-2 py-1 text-xs font-mono-tabular text-slate-700 dark:text-slate-200 focus:outline-none focus:ring-2 focus:ring-blue-500"
          >
            {[13, 15, 18, 22, 28, 36].map((s) => (
              <option key={s} value={s}>
                {s}px
              </option>
            ))}
          </select>

          <div className="flex items-center gap-0.5 bg-slate-100 dark:bg-slate-800 rounded-lg p-0.5 shrink-0">
            {(
              [
                { align: 'left', icon: <AlignLeft className="h-3.5 w-3.5" /> },
                { align: 'center', icon: <AlignCenter className="h-3.5 w-3.5" /> },
                { align: 'right', icon: <AlignRight className="h-3.5 w-3.5" /> },
              ] as const
            ).map((a) => (
              <button
                key={a.align}
                type="button"
                aria-label={`Align ${a.align}`}
                onClick={() => {
                  if (hasSelection) {
                    onUpdateSelected((el) =>
                      el.type === 'shape' || el.type === 'text'
                        ? { ...el, textAlign: a.align }
                        : el
                    );
                  } else {
                    onUpdateDefaults({ textAlign: a.align });
                  }
                }}
                className={`p-1 rounded-md transition-colors ${
                  activeTextAlign === a.align
                    ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-white shadow-xs'
                    : 'text-slate-500 dark:text-slate-400 hover:text-slate-900'
                }`}
              >
                {a.icon}
              </button>
            ))}
          </div>
        </>
      )}

      {/* Selection Actions */}
      {hasSelection && (
        <>
          <div className="h-5 w-px bg-slate-200 dark:bg-slate-700 shrink-0" />
          <div className="flex items-center gap-1 shrink-0">
            <button
              type="button"
              onClick={() => onMoveLayer('up')}
              title="Bring Forward"
              aria-label="Bring Forward"
              className="p-1.5 rounded-lg text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
            >
              <ArrowUp className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={() => onMoveLayer('down')}
              title="Send Backward"
              aria-label="Send Backward"
              className="p-1.5 rounded-lg text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
            >
              <ArrowDown className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={onDuplicateSelected}
              title="Duplicate (Ctrl/Cmd+D)"
              aria-label="Duplicate selection"
              className="p-1.5 rounded-lg text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
            >
              <Copy className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={onDeleteSelected}
              title="Delete (Backspace)"
              aria-label="Delete selection"
              className="p-1.5 rounded-lg text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/50 transition-colors"
            >
              <Trash2 className="h-4 w-4" />
            </button>
          </div>
        </>
      )}
    </div>
  );
};
