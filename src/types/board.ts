export type ToolType =
  | 'select'
  | 'hand'
  | 'pen'
  | 'highlighter'
  | 'eraser'
  | 'rectangle'
  | 'rounded-rect'
  | 'diamond'
  | 'ellipse'
  | 'parallelogram'
  | 'pill'
  | 'sticky'
  | 'arrow'
  | 'text';

export type ShapeKind =
  | 'rectangle'
  | 'rounded-rect'
  | 'diamond'
  | 'ellipse'
  | 'parallelogram'
  | 'pill'
  | 'sticky';

export type AnchorSide = 'top' | 'right' | 'bottom' | 'left';

export type ArrowRouting = 'elbow' | 'curved' | 'straight';
export type ArrowHeadStyle = 'none' | 'arrow';
export type StrokeStyle = 'solid' | 'dashed' | 'dotted';
export type FontFamilyOption = 'sans' | 'mono' | 'hand';
export type TextAlignOption = 'left' | 'center' | 'right';
export type GridStyle = 'dots' | 'lines' | 'none';

export interface Point {
  x: number;
  y: number;
  pressure?: number;
}

export interface ArrowBinding {
  elementId: string;
  side: AnchorSide;
  /** Normalized offset along the side (-0.5..0.5, 0 is center) */
  offset?: number;
}

export interface BaseElement {
  id: string;
  type: 'shape' | 'text' | 'arrow' | 'stroke';
  zIndex: number;
  opacity?: number;
}

export interface ShapeElement extends BaseElement {
  type: 'shape';
  shapeKind: ShapeKind;
  x: number;
  y: number;
  width: number;
  height: number;
  fillColor: string;
  strokeColor: string;
  strokeWidth: number;
  strokeStyle: StrokeStyle;
  text: string;
  textColor: string;
  fontSize: number;
  fontFamily: FontFamilyOption;
  textAlign: TextAlignOption;
}

export interface TextElement extends BaseElement {
  type: 'text';
  x: number;
  y: number;
  width: number;
  height: number;
  text: string;
  textColor: string;
  fontSize: number;
  fontFamily: FontFamilyOption;
  textAlign: TextAlignOption;
}

export interface ArrowElement extends BaseElement {
  type: 'arrow';
  start: Point;
  end: Point;
  startBinding: ArrowBinding | null;
  endBinding: ArrowBinding | null;
  routing: ArrowRouting;
  strokeColor: string;
  strokeWidth: number;
  strokeStyle: StrokeStyle;
  startHead: ArrowHeadStyle;
  endHead: ArrowHeadStyle;
  label?: string;
}

export interface StrokeElement extends BaseElement {
  type: 'stroke';
  points: Point[];
  color: string;
  size: number;
  isHighlighter: boolean;
  /** Bounds cached for fast culling and hit-testing */
  x: number;
  y: number;
  width: number;
  height: number;
}

export type BoardElement = ShapeElement | TextElement | ArrowElement | StrokeElement;

export interface Viewport {
  x: number;
  y: number;
  zoom: number;
}

export interface ToolDefaults {
  strokeColor: string;
  fillColor: string;
  textColor: string;
  strokeWidth: number;
  strokeStyle: StrokeStyle;
  penSize: number;
  penColor: string;
  highlighterColor: string;
  highlighterSize: number;
  arrowRouting: ArrowRouting;
  arrowEndHead: ArrowHeadStyle;
  arrowStartHead: ArrowHeadStyle;
  fontSize: number;
  fontFamily: FontFamilyOption;
  textAlign: TextAlignOption;
}

export interface BoardDocument {
  version: number;
  title: string;
  elements: BoardElement[];
  viewport: Viewport;
  gridStyle: GridStyle;
  updatedAt: string;
  driveFileId?: string | null;
  driveFileName?: string | null;
  driveFolderId?: string | null;
  driveFolderName?: string | null;
}

export interface DriveFolder {
  id: string;
  name: string;
  parents?: string[];
  modifiedTime?: string;
}

export interface DriveFileItem {
  id: string;
  name: string;
  mimeType: string;
  modifiedTime?: string;
  size?: string;
  webViewLink?: string;
  parents?: string[];
}

export type ExportFormat = 'png' | 'jpeg' | 'pdf';
export type ExportArea = 'content' | 'viewport';

export interface ExportOptions {
  format: ExportFormat;
  scale: 1 | 2 | 3;
  area: ExportArea;
  includeBackground: boolean;
  includeGrid: boolean;
  backgroundColor: string;
}
