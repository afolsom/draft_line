import {
  ArrowElement,
  BoardDocument,
  BoardElement,
  ExportOptions,
  ShapeElement,
  StrokeElement,
  TextElement,
} from '../types/board';
import {
  Bounds,
  computeArrowGeometry,
  getArrowheadPath,
  getCombinedBounds,
  getFontFamilyCss,
  getFreehandSvgPath,
  getShapePathD,
} from './geometry';

function wrapLines(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number
): string[] {
  if (!text) return [];
  const paragraphs = text.split('\n');
  const lines: string[] = [];

  for (const para of paragraphs) {
    if (para === '') {
      lines.push('');
      continue;
    }
    const words = para.split(' ');
    let current = '';

    for (const word of words) {
      const test = current ? `${current} ${word}` : word;
      if (ctx.measureText(test).width <= maxWidth) {
        current = test;
      } else {
        if (current) {
          lines.push(current);
          current = word;
        } else {
          // Break long single word
          let chunk = '';
          for (const ch of word) {
            if (ctx.measureText(chunk + ch).width <= maxWidth) {
              chunk += ch;
            } else {
              if (chunk) lines.push(chunk);
              chunk = ch;
            }
          }
          current = chunk;
        }
      }
    }
    if (current) lines.push(current);
  }

  return lines;
}

function drawTextBlock(
  ctx: CanvasRenderingContext2D,
  text: string,
  box: Bounds,
  opts: {
    color: string;
    fontSize: number;
    fontFamily: 'sans' | 'mono' | 'hand';
    align: 'left' | 'center' | 'right';
    verticalCenter: boolean;
    paddingX: number;
    paddingY: number;
  }
) {
  if (!text.trim()) return;
  ctx.save();
  ctx.fillStyle = opts.color;
  ctx.font = `500 ${opts.fontSize}px ${getFontFamilyCss(opts.fontFamily)}`;
  ctx.textBaseline = 'middle';

  const usableWidth = Math.max(20, box.width - opts.paddingX * 2);
  const lines = wrapLines(ctx, text, usableWidth);
  const lineHeight = opts.fontSize * 1.35;
  const totalHeight = lines.length * lineHeight;

  let startY = opts.verticalCenter
    ? box.y + box.height / 2 - totalHeight / 2 + lineHeight / 2
    : box.y + opts.paddingY + lineHeight / 2;

  let textX = box.x + opts.paddingX;
  if (opts.align === 'center') {
    ctx.textAlign = 'center';
    textX = box.x + box.width / 2;
  } else if (opts.align === 'right') {
    ctx.textAlign = 'right';
    textX = box.x + box.width - opts.paddingX;
  } else {
    ctx.textAlign = 'left';
  }

  for (const line of lines) {
    ctx.fillText(line, textX, startY);
    startY += lineHeight;
  }
  ctx.restore();
}

function applyStrokeDash(
  ctx: CanvasRenderingContext2D,
  style: 'solid' | 'dashed' | 'dotted',
  strokeWidth: number
) {
  if (style === 'dashed') {
    ctx.setLineDash([Math.max(6, strokeWidth * 3), Math.max(4, strokeWidth * 2)]);
  } else if (style === 'dotted') {
    ctx.setLineDash([Math.max(1.5, strokeWidth), Math.max(4, strokeWidth * 2.2)]);
  } else {
    ctx.setLineDash([]);
  }
}

export function getExportBounds(
  doc: BoardDocument,
  area: ExportOptions['area'],
  viewportSize?: { width: number; height: number }
): Bounds {
  if (area === 'viewport' && viewportSize) {
    return {
      x: -doc.viewport.x / doc.viewport.zoom,
      y: -doc.viewport.y / doc.viewport.zoom,
      width: viewportSize.width / doc.viewport.zoom,
      height: viewportSize.height / doc.viewport.zoom,
    };
  }

  const map = new Map(doc.elements.map((e) => [e.id, e]));
  const combined = getCombinedBounds(doc.elements, map);
  if (!combined) {
    return { x: 0, y: 0, width: 1200, height: 800 };
  }
  const pad = 48;
  return {
    x: combined.x - pad,
    y: combined.y - pad,
    width: Math.max(320, combined.width + pad * 2),
    height: Math.max(240, combined.height + pad * 2),
  };
}

export function renderBoardToCanvas(
  doc: BoardDocument,
  options: ExportOptions,
  viewportSize?: { width: number; height: number }
): HTMLCanvasElement {
  const bounds = getExportBounds(doc, options.area, viewportSize);
  const scale = options.scale;

  // Cap max canvas dimension safely for browsers
  const maxDim = 8192;
  const rawW = Math.ceil(bounds.width * scale);
  const rawH = Math.ceil(bounds.height * scale);
  const clampRatio = Math.min(1, maxDim / Math.max(rawW, rawH, 1));
  const effScale = scale * clampRatio;

  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(bounds.width * effScale));
  canvas.height = Math.max(1, Math.round(bounds.height * effScale));

  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Could not acquire 2D canvas context for export.');
  }

  // Background
  if (options.includeBackground || options.format === 'jpeg' || options.format === 'pdf') {
    ctx.fillStyle = options.backgroundColor || '#F8FAFC';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
  }

  ctx.save();
  ctx.scale(effScale, effScale);
  ctx.translate(-bounds.x, -bounds.y);

  // Optional grid
  if (options.includeGrid && doc.gridStyle !== 'none') {
    const step = 28;
    const startX = Math.floor(bounds.x / step) * step;
    const startY = Math.floor(bounds.y / step) * step;
    const endX = bounds.x + bounds.width;
    const endY = bounds.y + bounds.height;

    if (doc.gridStyle === 'dots') {
      ctx.fillStyle = '#CBD5E1';
      for (let gx = startX; gx <= endX; gx += step) {
        for (let gy = startY; gy <= endY; gy += step) {
          ctx.beginPath();
          ctx.arc(gx, gy, 1.1, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    } else if (doc.gridStyle === 'lines') {
      ctx.strokeStyle = '#E2E8F0';
      ctx.lineWidth = 1;
      ctx.beginPath();
      for (let gx = startX; gx <= endX; gx += step) {
        ctx.moveTo(gx, bounds.y);
        ctx.lineTo(gx, endY);
      }
      for (let gy = startY; gy <= endY; gy += step) {
        ctx.moveTo(bounds.x, gy);
        ctx.lineTo(endX, gy);
      }
      ctx.stroke();
    }
  }

  const elementsById = new Map<string, BoardElement>(
    doc.elements.map((el) => [el.id, el])
  );
  const sorted = [...doc.elements].sort((a, b) => a.zIndex - b.zIndex);

  for (const el of sorted) {
    ctx.save();
    if (el.opacity !== undefined) {
      ctx.globalAlpha = el.opacity;
    }

    if (el.type === 'shape') {
      const shape = el as ShapeElement;
      const path = new Path2D(getShapePathD(shape));

      if (shape.shapeKind === 'sticky') {
        ctx.shadowColor = 'rgba(15, 23, 42, 0.12)';
        ctx.shadowBlur = 14;
        ctx.shadowOffsetY = 6;
      }

      if (shape.fillColor && shape.fillColor !== 'transparent') {
        ctx.fillStyle = shape.fillColor;
        ctx.fill(path);
      }

      ctx.shadowColor = 'transparent';
      ctx.shadowBlur = 0;
      ctx.shadowOffsetY = 0;

      if (shape.strokeWidth > 0 && shape.strokeColor !== 'transparent') {
        ctx.strokeStyle = shape.strokeColor;
        ctx.lineWidth = shape.strokeWidth;
        ctx.lineJoin = 'round';
        ctx.lineCap = 'round';
        applyStrokeDash(ctx, shape.strokeStyle, shape.strokeWidth);
        ctx.stroke(path);
      }

      ctx.setLineDash([]);
      const padX = shape.shapeKind === 'diamond' ? shape.width * 0.2 : 14;
      drawTextBlock(ctx, shape.text, shape, {
        color: shape.textColor,
        fontSize: shape.fontSize,
        fontFamily: shape.fontFamily,
        align: shape.textAlign,
        verticalCenter: shape.shapeKind !== 'sticky',
        paddingX: padX,
        paddingY: 14,
      });
    } else if (el.type === 'text') {
      const textEl = el as TextElement;
      drawTextBlock(ctx, textEl.text, textEl, {
        color: textEl.textColor,
        fontSize: textEl.fontSize,
        fontFamily: textEl.fontFamily,
        align: textEl.textAlign,
        verticalCenter: false,
        paddingX: 4,
        paddingY: 4,
      });
    } else if (el.type === 'arrow') {
      const arrow = el as ArrowElement;
      const geom = computeArrowGeometry(arrow, elementsById);

      ctx.strokeStyle = arrow.strokeColor;
      ctx.lineWidth = arrow.strokeWidth;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      applyStrokeDash(ctx, arrow.strokeStyle, arrow.strokeWidth);
      ctx.stroke(new Path2D(geom.path));
      ctx.setLineDash([]);

      const headSize = Math.max(10, arrow.strokeWidth * 3.8);
      if (arrow.endHead === 'arrow') {
        ctx.stroke(new Path2D(getArrowheadPath(geom.end, geom.endAngle, headSize)));
      }
      if (arrow.startHead === 'arrow') {
        ctx.stroke(new Path2D(getArrowheadPath(geom.start, geom.startAngle, headSize)));
      }

      if (arrow.label && arrow.label.trim()) {
        ctx.font = `500 13px ${getFontFamilyCss('sans')}`;
        const metrics = ctx.measureText(arrow.label.trim());
        const bw = metrics.width + 16;
        const bh = 24;
        ctx.fillStyle = '#FFFFFF';
        ctx.strokeStyle = '#E2E8F0';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.roundRect(geom.labelPos.x - bw / 2, geom.labelPos.y - bh / 2, bw, bh, 6);
        ctx.fill();
        ctx.stroke();

        ctx.fillStyle = '#0F172A';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(arrow.label.trim(), geom.labelPos.x, geom.labelPos.y);
      }
    } else if (el.type === 'stroke') {
      const stroke = el as StrokeElement;
      const d = getFreehandSvgPath(stroke.points, stroke.size, stroke.isHighlighter);
      if (d) {
        if (stroke.isHighlighter) {
          ctx.globalAlpha = 0.36;
        }
        ctx.fillStyle = stroke.color;
        ctx.fill(new Path2D(d));
      }
    }

    ctx.restore();
  }

  ctx.restore();
  return canvas;
}

export async function generateExportBlob(
  doc: BoardDocument,
  options: ExportOptions,
  viewportSize?: { width: number; height: number }
): Promise<{ blob: Blob; mimeType: string; extension: string }> {
  const canvas = renderBoardToCanvas(doc, options, viewportSize);

  if (options.format === 'png') {
    const blob = await new Promise<Blob>((resolve, reject) => {
      canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('PNG export failed'))), 'image/png');
    });
    return { blob, mimeType: 'image/png', extension: 'png' };
  }

  if (options.format === 'jpeg') {
    const blob = await new Promise<Blob>((resolve, reject) => {
      canvas.toBlob(
        (b) => (b ? resolve(b) : reject(new Error('JPEG export failed'))),
        'image/jpeg',
        0.95
      );
    });
    return { blob, mimeType: 'image/jpeg', extension: 'jpg' };
  }

  // PDF via dynamically loaded jsPDF matching canvas aspect ratio
  const { jsPDF } = await import('jspdf');
  const imgData = canvas.toDataURL('image/png');
  const pxW = canvas.width;
  const pxH = canvas.height;
  // Convert pixels at 96*scale DPI to points (72 pt/in)
  const ptW = Math.max(200, (pxW / options.scale) * 0.75);
  const ptH = Math.max(150, (pxH / options.scale) * 0.75);

  const pdf = new jsPDF({
    orientation: ptW >= ptH ? 'landscape' : 'portrait',
    unit: 'pt',
    format: [ptW, ptH],
    compress: true,
  });

  pdf.addImage(imgData, 'PNG', 0, 0, ptW, ptH, undefined, 'FAST');
  const blob = pdf.output('blob');
  return { blob, mimeType: 'application/pdf', extension: 'pdf' };
}

export function triggerBlobDownload(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
