import React, { useEffect, useMemo, useState } from 'react';
import { Download, FolderUp, X } from 'lucide-react';
import {
  BoardDocument,
  ExportArea,
  ExportFormat,
  ExportOptions,
} from '../types/board';
import {
  generateExportBlob,
  getExportBounds,
  renderBoardToCanvas,
  triggerBlobDownload,
} from '../utils/exportCanvas';

interface ExportModalProps {
  open: boolean;
  onClose: () => void;
  document: BoardDocument;
  darkCanvas: boolean;
  hasLocalFolder: boolean;
  localFolderName: string | null;
  onSaveExportToLocalFolder: (blob: Blob, filename: string) => Promise<void>;
  onOpenLocalFolderConnect: () => void;
  onNotify: (msg: string, tone?: 'info' | 'error') => void;
}

export const ExportModal: React.FC<ExportModalProps> = ({
  open,
  onClose,
  document: doc,
  darkCanvas,
  hasLocalFolder,
  localFolderName,
  onSaveExportToLocalFolder,
  onOpenLocalFolderConnect,
  onNotify,
}) => {
  const [format, setFormat] = useState<ExportFormat>('png');
  const [scale, setScale] = useState<1 | 2 | 3>(2);
  const [area, setArea] = useState<ExportArea>('content');
  const [includeBackground, setIncludeBackground] = useState(true);
  const [includeGrid, setIncludeGrid] = useState(false);
  const [previewUrl, setPreviewUrl] = useState<string>('');
  const [busyAction, setBusyAction] = useState<'download' | 'folder' | null>(null);

  const options: ExportOptions = useMemo(
    () => ({
      format,
      scale,
      area,
      includeBackground: format === 'png' ? includeBackground : true,
      includeGrid,
      backgroundColor: darkCanvas ? '#020617' : '#F8FAFC',
    }),
    [format, scale, area, includeBackground, includeGrid, darkCanvas]
  );

  const viewportSize = useMemo(
    () => ({
      width: typeof window !== 'undefined' ? window.innerWidth : 1440,
      height: typeof window !== 'undefined' ? window.innerHeight : 900,
    }),
    [open]
  );

  const exportBounds = useMemo(
    () => getExportBounds(doc, area, viewportSize),
    [doc, area, viewportSize]
  );

  useEffect(() => {
    if (!open) return;
    try {
      const canvas = renderBoardToCanvas(
        doc,
        { ...options, scale: 1 },
        viewportSize
      );
      setPreviewUrl(canvas.toDataURL('image/png'));
    } catch {
      setPreviewUrl('');
    }
  }, [open, doc, options, viewportSize]);

  if (!open) return null;

  const safeBaseName = (doc.title || 'Draftline-Board')
    .trim()
    .replace(/[^a-zA-Z0-9._-]+/g, '-');

  const handleDownload = async () => {
    setBusyAction('download');
    try {
      const { blob, extension } = await generateExportBlob(doc, options, viewportSize);
      triggerBlobDownload(blob, `${safeBaseName}.${extension}`);
      onNotify(`Exported ${safeBaseName}.${extension}.`);
      onClose();
    } catch (err: unknown) {
      onNotify(err instanceof Error ? err.message : 'Export failed.', 'error');
    } finally {
      setBusyAction(null);
    }
  };

  const handleSaveToLocalFolder = async () => {
    if (!hasLocalFolder) {
      onOpenLocalFolderConnect();
      return;
    }
    setBusyAction('folder');
    try {
      const { blob, extension } = await generateExportBlob(doc, options, viewportSize);
      const filename = `${safeBaseName}.${extension}`;
      await onSaveExportToLocalFolder(blob, filename);
      onClose();
    } catch (err: unknown) {
      onNotify(
        err instanceof Error ? err.message : 'Failed to save export to local folder.',
        'error'
      );
    } finally {
      setBusyAction(null);
    }
  };

  const outW = Math.round(exportBounds.width * scale);
  const outH = Math.round(exportBounds.height * scale);

  return (
    <div
      className="fixed inset-0 z-40 flex items-center justify-center bg-slate-900/45 backdrop-blur-[2px] p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="export-modal-title"
    >
      <div className="w-full max-w-2xl max-h-[92dvh] flex flex-col rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-2xl overflow-hidden">
        <div className="flex items-center justify-between px-4 sm:px-6 py-3 sm:py-4 border-b border-slate-200 dark:border-slate-800 shrink-0">
          <div>
            <h2
              id="export-modal-title"
              className="font-display text-lg font-semibold text-slate-900 dark:text-slate-100"
            >
              Export Board
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Download as PNG, JPEG, or PDF — or save directly to your local folder
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close export modal"
            className="rounded-lg p-2 text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200 transition-colors"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto grid grid-cols-1 md:grid-cols-2 gap-4 sm:gap-6 p-4 sm:p-6">
          {/* Preview Box */}
          <div className="flex flex-col">
            <div
              className="flex-1 min-h-[150px] sm:min-h-[210px] rounded-lg border border-slate-200 dark:border-slate-700 flex items-center justify-center p-3 overflow-hidden"
              style={{
                backgroundImage:
                  !includeBackground && format === 'png'
                    ? 'linear-gradient(45deg, #e2e8f0 25%, transparent 25%), linear-gradient(-45deg, #e2e8f0 25%, transparent 25%), linear-gradient(45deg, transparent 75%, #e2e8f0 75%), linear-gradient(-45deg, transparent 75%, #e2e8f0 75%)'
                    : undefined,
                backgroundSize: '16px 16px',
                backgroundPosition: '0 0, 0 8px, 8px -8px, -8px 0px',
                backgroundColor: includeBackground || format !== 'png' ? (darkCanvas ? '#020617' : '#F8FAFC') : '#FFFFFF',
              }}
            >
              {previewUrl ? (
                <img
                  src={previewUrl}
                  alt="Export preview"
                  className="max-h-52 max-w-full object-contain rounded shadow-xs"
                />
              ) : (
                <span className="text-xs text-slate-400">Generating preview...</span>
              )}
            </div>
            <div className="mt-2.5 flex items-center justify-between text-xs text-slate-500 dark:text-slate-400 font-mono-tabular">
              <span>{outW} × {outH} px</span>
              <span>{doc.elements.length} elements</span>
            </div>
          </div>

          {/* Options */}
          <div className="space-y-4">
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1.5">
                File Format
              </label>
              <div className="grid grid-cols-3 gap-1.5 bg-slate-100 dark:bg-slate-800 p-1 rounded-lg">
                {(['png', 'jpeg', 'pdf'] as ExportFormat[]).map((fmt) => (
                  <button
                    key={fmt}
                    type="button"
                    onClick={() => setFormat(fmt)}
                    className={`py-1.5 rounded-md text-xs font-semibold uppercase tracking-wide transition-colors ${
                      format === fmt
                        ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-white shadow-xs'
                        : 'text-slate-600 dark:text-slate-400 hover:text-slate-900'
                    }`}
                  >
                    {fmt}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1.5">
                Resolution Scale
              </label>
              <div className="grid grid-cols-3 gap-1.5 bg-slate-100 dark:bg-slate-800 p-1 rounded-lg">
                {([1, 2, 3] as const).map((sc) => (
                  <button
                    key={sc}
                    type="button"
                    onClick={() => setScale(sc)}
                    className={`py-1.5 rounded-md text-xs font-mono-tabular font-medium transition-colors ${
                      scale === sc
                        ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-white shadow-xs'
                        : 'text-slate-600 dark:text-slate-400 hover:text-slate-900'
                    }`}
                  >
                    {sc}x
                  </button>
                ))}
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1.5">
                Export Area
              </label>
              <div className="grid grid-cols-2 gap-1.5 bg-slate-100 dark:bg-slate-800 p-1 rounded-lg">
                <button
                  type="button"
                  onClick={() => setArea('content')}
                  className={`py-1.5 rounded-md text-xs font-medium transition-colors ${
                    area === 'content'
                      ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-white shadow-xs'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900'
                  }`}
                >
                  All Content
                </button>
                <button
                  type="button"
                  onClick={() => setArea('viewport')}
                  className={`py-1.5 rounded-md text-xs font-medium transition-colors ${
                    area === 'viewport'
                      ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-white shadow-xs'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900'
                  }`}
                >
                  Current View
                </button>
              </div>
            </div>

            <div className="space-y-2 pt-1">
              {format === 'png' && (
                <label className="flex items-center justify-between text-xs text-slate-700 dark:text-slate-300 cursor-pointer">
                  <span>Include canvas background</span>
                  <input
                    type="checkbox"
                    checked={includeBackground}
                    onChange={(e) => setIncludeBackground(e.target.checked)}
                    className="h-4 w-4 rounded border-slate-300 text-blue-600 focus:ring-blue-500"
                  />
                </label>
              )}
              <label className="flex items-center justify-between text-xs text-slate-700 dark:text-slate-300 cursor-pointer">
                <span>Include grid pattern</span>
                <input
                  type="checkbox"
                  checked={includeGrid}
                  onChange={(e) => setIncludeGrid(e.target.checked)}
                  className="h-4 w-4 rounded border-slate-300 text-blue-600 focus:ring-blue-500"
                />
              </label>
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2.5 sm:gap-3 px-4 sm:px-6 py-3 sm:py-4 bg-slate-50 dark:bg-slate-800/50 border-t border-slate-200 dark:border-slate-800 shrink-0">
          <button
            type="button"
            onClick={handleSaveToLocalFolder}
            disabled={busyAction !== null}
            className="inline-flex items-center gap-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-4 py-2 text-sm font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700 transition-colors whitespace-nowrap disabled:opacity-50"
          >
            <FolderUp className="h-4 w-4 text-blue-600" />
            <span>
              {busyAction === 'folder'
                ? 'Saving...'
                : hasLocalFolder && localFolderName
                  ? `Save to "${localFolderName}"`
                  : 'Choose Local Folder'}
            </span>
          </button>

          <button
            type="button"
            onClick={handleDownload}
            disabled={busyAction !== null}
            className="inline-flex items-center gap-2 rounded-lg bg-blue-600 px-5 py-2 text-sm font-medium text-white hover:bg-blue-700 transition-colors whitespace-nowrap disabled:opacity-50"
          >
            <Download className="h-4 w-4" />
            <span>
              {busyAction === 'download'
                ? 'Exporting...'
                : `Download ${format.toUpperCase()}`}
            </span>
          </button>
        </div>
      </div>
    </div>
  );
};
