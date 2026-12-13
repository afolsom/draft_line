import React, { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Download,
  FilePlus2,
  FolderOpen,
  Grid3X3,
  HelpCircle,
  Magnet,
  Maximize2,
  Minus,
  Moon,
  Plus,
  Save,
  Sun,
  X,
} from 'lucide-react';
import {
  BoardDocument,
  BoardElement,
  GridStyle,
  ShapeKind,
  ToolDefaults,
  ToolType,
  Viewport,
} from './types/board';
import { BoardCanvas } from './components/BoardCanvas';
import { Toolbar } from './components/Toolbar';
import { PropertiesBar } from './components/PropertiesBar';
import { ConfirmDialog } from './components/ConfirmDialog';
import { PWAInstallButton } from './components/PWAInstallButton';
import { OfflineIndicator } from './components/OfflineIndicator';

const LocalFolderModal = lazy(() =>
  import('./components/LocalFolderModal').then((m) => ({ default: m.LocalFolderModal }))
);
const ExportModal = lazy(() =>
  import('./components/ExportModal').then((m) => ({ default: m.ExportModal }))
);
import {
  checkFileExistsInDirectory,
  clearSavedDirectoryHandle,
  ensureFolderPermission,
  FSDirectoryHandle,
  loadSavedDirectoryHandle,
  pickDesktopDirectory,
  queryFolderPermission,
  readTextFileFromDirectory,
  saveDirectoryHandle,
  writeFileToDirectory,
} from './services/localFolder';
import { triggerBlobDownload } from './utils/exportCanvas';
import { getCombinedBounds } from './utils/geometry';

const LOCAL_STORAGE_KEY = 'draftline_board_v1';

const DEFAULT_TOOL_DEFAULTS: ToolDefaults = {
  strokeColor: '#0F172A',
  fillColor: '#FFFFFF',
  textColor: '#0F172A',
  strokeWidth: 2,
  strokeStyle: 'solid',
  penSize: 4.5,
  penColor: '#0F172A',
  highlighterColor: '#FACC15',
  highlighterSize: 22,
  arrowRouting: 'elbow',
  arrowEndHead: 'arrow',
  arrowStartHead: 'none',
  fontSize: 15,
  fontFamily: 'sans',
  textAlign: 'center',
};

function createStarterElements(): BoardElement[] {
  return [
    {
      id: 'starter_title',
      type: 'text',
      x: 160,
      y: 90,
      width: 340,
      height: 44,
      text: 'Product Launch Flowchart',
      textColor: '#0F172A',
      fontSize: 24,
      fontFamily: 'sans',
      textAlign: 'left',
      zIndex: 1,
    },
    {
      id: 'starter_start',
      type: 'shape',
      shapeKind: 'pill',
      x: 160,
      y: 185,
      width: 170,
      height: 64,
      fillColor: '#DBEAFE',
      strokeColor: '#2563EB',
      strokeWidth: 2,
      strokeStyle: 'solid',
      text: 'Kickoff Brief',
      textColor: '#0F172A',
      fontSize: 15,
      fontFamily: 'sans',
      textAlign: 'center',
      zIndex: 2,
    },
    {
      id: 'starter_decision',
      type: 'shape',
      shapeKind: 'diamond',
      x: 420,
      y: 162,
      width: 160,
      height: 110,
      fillColor: '#FEF3C7',
      strokeColor: '#D97706',
      strokeWidth: 2,
      strokeStyle: 'solid',
      text: 'Specs Approved?',
      textColor: '#0F172A',
      fontSize: 15,
      fontFamily: 'sans',
      textAlign: 'center',
      zIndex: 3,
    },
    {
      id: 'starter_ship',
      type: 'shape',
      shapeKind: 'rounded-rect',
      x: 680,
      y: 173,
      width: 180,
      height: 88,
      fillColor: '#D1FAE5',
      strokeColor: '#059669',
      strokeWidth: 2,
      strokeStyle: 'solid',
      text: 'Build & Release',
      textColor: '#0F172A',
      fontSize: 15,
      fontFamily: 'sans',
      textAlign: 'center',
      zIndex: 4,
    },
    {
      id: 'starter_revise',
      type: 'shape',
      shapeKind: 'sticky',
      x: 415,
      y: 350,
      width: 170,
      height: 120,
      fillColor: '#FEF3C7',
      strokeColor: '#D97706',
      strokeWidth: 1.5,
      strokeStyle: 'solid',
      text: 'Use pen or stylus to sketch ideas anywhere on the canvas.',
      textColor: '#0F172A',
      fontSize: 16,
      fontFamily: 'hand',
      textAlign: 'left',
      zIndex: 5,
    },
    {
      id: 'starter_arrow_1',
      type: 'arrow',
      start: { x: 330, y: 217 },
      end: { x: 420, y: 217 },
      startBinding: { elementId: 'starter_start', side: 'right', offset: 0 },
      endBinding: { elementId: 'starter_decision', side: 'left', offset: 0 },
      routing: 'elbow',
      strokeColor: '#0F172A',
      strokeWidth: 2,
      strokeStyle: 'solid',
      startHead: 'none',
      endHead: 'arrow',
      zIndex: 6,
    },
    {
      id: 'starter_arrow_2',
      type: 'arrow',
      start: { x: 580, y: 217 },
      end: { x: 680, y: 217 },
      startBinding: { elementId: 'starter_decision', side: 'right', offset: 0 },
      endBinding: { elementId: 'starter_ship', side: 'left', offset: 0 },
      routing: 'elbow',
      strokeColor: '#059669',
      strokeWidth: 2,
      strokeStyle: 'solid',
      startHead: 'none',
      endHead: 'arrow',
      label: 'Yes',
      zIndex: 7,
    },
    {
      id: 'starter_arrow_3',
      type: 'arrow',
      start: { x: 500, y: 272 },
      end: { x: 500, y: 350 },
      startBinding: { elementId: 'starter_decision', side: 'bottom', offset: 0 },
      endBinding: { elementId: 'starter_revise', side: 'top', offset: 0 },
      routing: 'elbow',
      strokeColor: '#D97706',
      strokeWidth: 2,
      strokeStyle: 'dashed',
      startHead: 'none',
      endHead: 'arrow',
      label: 'Iterate',
      zIndex: 8,
    },
  ];
}

function loadInitialBoard(): {
  title: string;
  elements: BoardElement[];
  viewport: Viewport;
  gridStyle: GridStyle;
} {
  try {
    const raw = localStorage.getItem(LOCAL_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<BoardDocument>;
      if (Array.isArray(parsed.elements)) {
        return {
          title: parsed.title || 'Untitled Board',
          elements: parsed.elements,
          viewport: parsed.viewport || { x: 0, y: 0, zoom: 1 },
          gridStyle: parsed.gridStyle || 'dots',
        };
      }
    }
  } catch {
    // fallback to starter board
  }
  return {
    title: 'Product Launch Flowchart',
    elements: createStarterElements(),
    viewport: { x: 80, y: 40, zoom: 1 },
    gridStyle: 'dots',
  };
}

export default function App() {
  const initial = useMemo(() => loadInitialBoard(), []);

  const [title, setTitle] = useState(initial.title);
  const [elements, setElements] = useState<BoardElement[]>(initial.elements);
  const [historyPast, setHistoryPast] = useState<BoardElement[][]>([]);
  const [historyFuture, setHistoryFuture] = useState<BoardElement[][]>([]);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);

  const [activeTool, setActiveTool] = useState<ToolType>('select');
  const [lastShapeTool, setLastShapeTool] = useState<ShapeKind>('rectangle');
  const [viewport, setViewport] = useState<Viewport>(initial.viewport);
  const [gridStyle, setGridStyle] = useState<GridStyle>(initial.gridStyle);
  const [snapToShapes, setSnapToShapes] = useState(true);
  const [stylusOnly, setStylusOnly] = useState(false);
  const [darkCanvas, setDarkCanvas] = useState(false);
  const [toolDefaults, setToolDefaults] = useState<ToolDefaults>(DEFAULT_TOOL_DEFAULTS);
  const [editingArrowLabelId, setEditingArrowLabelId] = useState<string | null>(null);

  // Modals & notifications
  const [folderModalOpen, setFolderModalOpen] = useState(false);
  const [exportModalOpen, setExportModalOpen] = useState(false);
  const [helpOpen, setHelpOpen] = useState(false);
  const [confirmQuickOverwriteName, setConfirmQuickOverwriteName] = useState<string | null>(null);
  const [isQuickSaving, setIsQuickSaving] = useState(false);
  const [toast, setToast] = useState<{ message: string; tone: 'info' | 'error' } | null>(null);

  // Local desktop folder state
  const [rootFolderHandle, setRootFolderHandle] = useState<FSDirectoryHandle | null>(null);
  const [folderBreadcrumbs, setFolderBreadcrumbs] = useState<FSDirectoryHandle[]>([]);
  const [hasFolderPermission, setHasFolderPermission] = useState(false);
  const [linkedLocalFileName, setLinkedLocalFileName] = useState<string | null>(null);

  const activeFolderHandle =
    folderBreadcrumbs[folderBreadcrumbs.length - 1] ?? rootFolderHandle;

  const elementsRef = useRef(elements);
  elementsRef.current = elements;

  const notify = useCallback((message: string, tone: 'info' | 'error' = 'info') => {
    setToast({ message, tone });
  }, []);

  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => setToast(null), 3500);
    return () => clearTimeout(timer);
  }, [toast]);

  // Sync dark mode class on html element
  useEffect(() => {
    if (darkCanvas) {
      document.documentElement.classList.add('dark');
    } else {
      document.documentElement.classList.remove('dark');
    }
  }, [darkCanvas]);

  // Restore saved local folder handle from IndexedDB if available
  useEffect(() => {
    let active = true;
    (async () => {
      const saved = await loadSavedDirectoryHandle();
      if (!active || !saved) return;
      const perm = await queryFolderPermission(saved);
      if (!active) return;
      setRootFolderHandle(saved);
      setFolderBreadcrumbs([saved]);
      setHasFolderPermission(perm === 'granted');
    })();
    return () => {
      active = false;
    };
  }, []);

  // Browser local auto-save
  useEffect(() => {
    const timer = setTimeout(() => {
      try {
        const docToPersist: BoardDocument = {
          version: 1,
          title,
          elements,
          viewport,
          gridStyle,
          updatedAt: new Date().toISOString(),
          localFileName: linkedLocalFileName,
          localFolderName: activeFolderHandle?.name ?? null,
        };
        localStorage.setItem(LOCAL_STORAGE_KEY, JSON.stringify(docToPersist));
      } catch {
        // ignore quota errors
      }
    }, 350);
    return () => clearTimeout(timer);
  }, [title, elements, viewport, gridStyle, linkedLocalFileName, activeFolderHandle]);

  const currentDocument: BoardDocument = useMemo(
    () => ({
      version: 1,
      title,
      elements,
      viewport,
      gridStyle,
      updatedAt: new Date().toISOString(),
      localFileName: linkedLocalFileName,
      localFolderName: activeFolderHandle?.name ?? null,
    }),
    [title, elements, viewport, gridStyle, linkedLocalFileName, activeFolderHandle]
  );

  // History management
  const commitElements = useCallback(
    (updater: (prev: BoardElement[]) => BoardElement[], recordHistory = true) => {
      setElements((prev) => {
        const next = updater(prev);
        if (recordHistory && next !== prev) {
          setHistoryPast((past) => [...past.slice(-49), prev]);
          setHistoryFuture([]);
        }
        return next;
      });
    },
    []
  );

  const previewElements = useCallback((updater: (prev: BoardElement[]) => BoardElement[]) => {
    setElements(updater);
  }, []);

  const handleUndo = useCallback(() => {
    setHistoryPast((past) => {
      if (past.length === 0) return past;
      const previous = past[past.length - 1];
      setHistoryFuture((future) => [elementsRef.current, ...future]);
      setElements(previous);
      setSelectedIds([]);
      return past.slice(0, -1);
    });
  }, []);

  const handleRedo = useCallback(() => {
    setHistoryFuture((future) => {
      if (future.length === 0) return future;
      const next = future[0];
      setHistoryPast((past) => [...past, elementsRef.current]);
      setElements(next);
      setSelectedIds([]);
      return future.slice(1);
    });
  }, []);

  const handleSelectTool = useCallback((tool: ToolType) => {
    setActiveTool(tool);
    if (
      tool === 'rectangle' ||
      tool === 'rounded-rect' ||
      tool === 'diamond' ||
      tool === 'ellipse' ||
      tool === 'parallelogram' ||
      tool === 'pill' ||
      tool === 'sticky'
    ) {
      setLastShapeTool(tool);
    }
    if (tool !== 'select') {
      setSelectedIds([]);
    }
  }, []);

  const selectedElements = useMemo(() => {
    const set = new Set(selectedIds);
    return elements.filter((el) => set.has(el.id));
  }, [elements, selectedIds]);

  const handleDeleteSelected = useCallback(() => {
    if (selectedIds.length === 0) return;
    const set = new Set(selectedIds);
    commitElements((prev) => prev.filter((el) => !set.has(el.id)));
    setSelectedIds([]);
  }, [selectedIds, commitElements]);

  const handleDuplicateSelected = useCallback(() => {
    if (selectedIds.length === 0) return;
    const set = new Set(selectedIds);
    const idMap = new Map<string, string>();
    const maxZ = elements.reduce((m, e) => Math.max(m, e.zIndex), 0);

    const targets = elements.filter((e) => set.has(e.id));
    for (const el of targets) {
      idMap.set(
        el.id,
        `${el.type}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`
      );
    }

    const clones: BoardElement[] = targets.map((el, idx) => {
      const newId = idMap.get(el.id)!;
      const offset = 28;
      if (el.type === 'shape' || el.type === 'text') {
        return { ...el, id: newId, x: el.x + offset, y: el.y + offset, zIndex: maxZ + idx + 1 };
      }
      if (el.type === 'stroke') {
        return {
          ...el,
          id: newId,
          x: el.x + offset,
          y: el.y + offset,
          points: el.points.map((p) => ({ ...p, x: p.x + offset, y: p.y + offset })),
          zIndex: maxZ + idx + 1,
        };
      }
      // Arrow: remap bindings if connected shapes were also duplicated
      const startBinding =
        el.startBinding && idMap.has(el.startBinding.elementId)
          ? { ...el.startBinding, elementId: idMap.get(el.startBinding.elementId)! }
          : null;
      const endBinding =
        el.endBinding && idMap.has(el.endBinding.elementId)
          ? { ...el.endBinding, elementId: idMap.get(el.endBinding.elementId)! }
          : null;
      return {
        ...el,
        id: newId,
        start: { x: el.start.x + offset, y: el.start.y + offset },
        end: { x: el.end.x + offset, y: el.end.y + offset },
        startBinding,
        endBinding,
        zIndex: maxZ + idx + 1,
      };
    });

    commitElements((prev) => [...prev, ...clones]);
    setSelectedIds(clones.map((c) => c.id));
  }, [selectedIds, elements, commitElements]);

  const handleMoveLayer = useCallback(
    (dir: 'up' | 'down') => {
      if (selectedIds.length === 0) return;
      const set = new Set(selectedIds);
      const zValues = elements.map((e) => e.zIndex);
      const maxZ = Math.max(0, ...zValues);
      const minZ = Math.min(0, ...zValues);
      commitElements((prev) =>
        prev.map((el) => {
          if (!set.has(el.id)) return el;
          return {
            ...el,
            zIndex: dir === 'up' ? maxZ + 1 : minZ - 1,
          };
        })
      );
    },
    [selectedIds, elements, commitElements]
  );

  // Global keyboard shortcuts
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (
        e.target instanceof HTMLInputElement ||
        e.target instanceof HTMLTextAreaElement ||
        e.target instanceof HTMLSelectElement
      ) {
        return;
      }

      const mod = e.metaKey || e.ctrlKey;

      if (mod && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        if (e.shiftKey) {
          handleRedo();
        } else {
          handleUndo();
        }
        return;
      }
      if (mod && e.key.toLowerCase() === 'y') {
        e.preventDefault();
        handleRedo();
        return;
      }
      if (mod && e.key.toLowerCase() === 'd') {
        e.preventDefault();
        handleDuplicateSelected();
        return;
      }
      if (mod && e.key.toLowerCase() === 'a') {
        e.preventDefault();
        setSelectedIds(elementsRef.current.map((el) => el.id));
        return;
      }

      if (e.key === 'Backspace' || e.key === 'Delete') {
        if (selectedIds.length > 0) {
          e.preventDefault();
          handleDeleteSelected();
        }
        return;
      }

      if (e.key === 'Escape') {
        setSelectedIds([]);
        setActiveTool('select');
        setHelpOpen(false);
        return;
      }

      if (!mod && !e.altKey) {
        switch (e.key.toLowerCase()) {
          case 'v':
            handleSelectTool('select');
            break;
          case 'h':
            handleSelectTool('hand');
            break;
          case 'p':
            handleSelectTool('pen');
            break;
          case 'm':
            handleSelectTool('highlighter');
            break;
          case 'e':
            handleSelectTool('eraser');
            break;
          case 'r':
            handleSelectTool('rectangle');
            break;
          case 'd':
            handleSelectTool('diamond');
            break;
          case 'o':
            handleSelectTool('ellipse');
            break;
          case 's':
            handleSelectTool('sticky');
            break;
          case 'a':
            handleSelectTool('arrow');
            break;
          case 't':
            handleSelectTool('text');
            break;
        }
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    handleDeleteSelected,
    handleDuplicateSelected,
    handleRedo,
    handleSelectTool,
    handleUndo,
    selectedIds.length,
  ]);

  // Zoom controls
  const zoomBy = useCallback(
    (factor: number) => {
      const cx = window.innerWidth / 2;
      const cy = window.innerHeight / 2;
      setViewport((vp) => {
        const nextZoom = Math.min(4, Math.max(0.15, vp.zoom * factor));
        const wx = (cx - vp.x) / vp.zoom;
        const wy = (cy - vp.y) / vp.zoom;
        return {
          x: cx - wx * nextZoom,
          y: cy - wy * nextZoom,
          zoom: nextZoom,
        };
      });
    },
    []
  );

  const fitToContent = useCallback(() => {
    const map = new Map(elements.map((e) => [e.id, e]));
    const bounds = getCombinedBounds(elements, map);
    if (!bounds) {
      setViewport({ x: 0, y: 0, zoom: 1 });
      return;
    }
    const pad = 120;
    const vw = window.innerWidth - pad * 2;
    const vh = window.innerHeight - pad * 2;
    const nextZoom = Math.min(1.5, Math.max(0.2, Math.min(vw / bounds.width, vh / bounds.height)));
    const cx = bounds.x + bounds.width / 2;
    const cy = bounds.y + bounds.height / 2;
    setViewport({
      x: window.innerWidth / 2 - cx * nextZoom,
      y: window.innerHeight / 2 - cy * nextZoom,
      zoom: nextZoom,
    });
  }, [elements]);

  // Local desktop folder handlers
  const handlePickLocalFolder = async () => {
    const picked = await pickDesktopDirectory();
    if (!picked) return;
    await saveDirectoryHandle(picked);
    setRootFolderHandle(picked);
    setFolderBreadcrumbs([picked]);
    setHasFolderPermission(true);
    setLinkedLocalFileName(null);
    notify(`Connected local folder "${picked.name}".`);
  };

  const handleReconnectFolderPermission = async (): Promise<boolean> => {
    if (!rootFolderHandle) return false;
    const granted = await ensureFolderPermission(rootFolderHandle, true);
    setHasFolderPermission(granted);
    if (granted) {
      notify(`Reconnected "${rootFolderHandle.name}".`);
    } else {
      notify('Folder permission was not granted.', 'error');
    }
    return granted;
  };

  const handleDisconnectLocalFolder = async () => {
    await clearSavedDirectoryHandle();
    setRootFolderHandle(null);
    setFolderBreadcrumbs([]);
    setHasFolderPermission(false);
    setLinkedLocalFileName(null);
    notify('Disconnected local folder.');
  };

  const loadBoardFromJsonText = useCallback(
    (text: string, fileName: string, sourceLabel: string) => {
      const parsed = JSON.parse(text) as Partial<BoardDocument>;
      if (!Array.isArray(parsed.elements)) {
        throw new Error('Selected file is not a valid Draftline board.');
      }
      setHistoryPast((past) => [...past.slice(-49), elementsRef.current]);
      setHistoryFuture([]);
      setElements(parsed.elements);
      setTitle(parsed.title || fileName.replace(/\.draftline\.json$|\.json$/i, ''));
      if (parsed.viewport) setViewport(parsed.viewport);
      if (parsed.gridStyle) setGridStyle(parsed.gridStyle);
      setLinkedLocalFileName(fileName);
      setSelectedIds([]);
      setFolderModalOpen(false);
      notify(`Opened "${fileName}" from ${sourceLabel}.`);
    },
    [notify]
  );

  const handleSaveToLocalFolder = async (fileName: string) => {
    if (!activeFolderHandle) return;
    const granted = await ensureFolderPermission(activeFolderHandle, true);
    setHasFolderPermission(granted);
    if (!granted) {
      throw new Error('Write permission is required to save into this folder.');
    }
    const finalName = fileName.endsWith('.json') ? fileName : `${fileName}.draftline.json`;
    const payload: BoardDocument = {
      ...currentDocument,
      localFileName: finalName,
      localFolderName: activeFolderHandle.name,
    };
    await writeFileToDirectory(
      activeFolderHandle,
      finalName,
      JSON.stringify(payload, null, 2)
    );
    setLinkedLocalFileName(finalName);
    notify(`Saved "${finalName}" to "${activeFolderHandle.name}".`);
  };

  const handleOpenBoardFromFolder = async (fileName: string) => {
    if (!activeFolderHandle) return;
    try {
      const granted = await ensureFolderPermission(activeFolderHandle, true);
      setHasFolderPermission(granted);
      if (!granted) {
        notify('Folder read permission is required.', 'error');
        return;
      }
      const text = await readTextFileFromDirectory(activeFolderHandle, fileName);
      loadBoardFromJsonText(text, fileName, `"${activeFolderHandle.name}"`);
    } catch (err: unknown) {
      notify(err instanceof Error ? err.message : 'Could not open board file.', 'error');
    }
  };

  const handleImportJsonFile = async (file: File) => {
    try {
      const text = await file.text();
      loadBoardFromJsonText(text, file.name, 'your device');
    } catch (err: unknown) {
      notify(err instanceof Error ? err.message : 'Could not import board file.', 'error');
    }
  };

  const handleDownloadBoardJson = (fileName: string) => {
    const finalName = fileName.endsWith('.json') ? fileName : `${fileName}.draftline.json`;
    const blob = new Blob([JSON.stringify(currentDocument, null, 2)], {
      type: 'application/json',
    });
    triggerBlobDownload(blob, finalName);
    notify(`Downloaded "${finalName}".`);
  };

  const handleSaveExportToLocalFolder = async (blob: Blob, filename: string) => {
    if (!activeFolderHandle) {
      setFolderModalOpen(true);
      return;
    }
    const granted = await ensureFolderPermission(activeFolderHandle, true);
    setHasFolderPermission(granted);
    if (!granted) {
      throw new Error('Write permission is required to save into this folder.');
    }
    await writeFileToDirectory(activeFolderHandle, filename, blob);
    notify(`Saved "${filename}" to local folder "${activeFolderHandle.name}".`);
  };

  const handleQuickSave = async () => {
    if (!activeFolderHandle) {
      setFolderModalOpen(true);
      return;
    }
    const granted = await ensureFolderPermission(activeFolderHandle, true);
    setHasFolderPermission(granted);
    if (!granted) {
      setFolderModalOpen(true);
      return;
    }
    const targetName =
      linkedLocalFileName || `${(title || 'Untitled Board').trim()}.draftline.json`;
    const exists = await checkFileExistsInDirectory(activeFolderHandle, targetName);
    if (exists) {
      setConfirmQuickOverwriteName(targetName);
      return;
    }
    setIsQuickSaving(true);
    try {
      await handleSaveToLocalFolder(targetName);
    } catch (err: unknown) {
      notify(err instanceof Error ? err.message : 'Save to local folder failed.', 'error');
    } finally {
      setIsQuickSaving(false);
    }
  };

  const handleConfirmQuickOverwrite = async () => {
    if (!confirmQuickOverwriteName) return;
    setIsQuickSaving(true);
    try {
      await handleSaveToLocalFolder(confirmQuickOverwriteName);
      setConfirmQuickOverwriteName(null);
    } catch (err: unknown) {
      notify(err instanceof Error ? err.message : 'Update failed.', 'error');
    } finally {
      setIsQuickSaving(false);
    }
  };

  const handleNewBoard = () => {
    if (elements.length > 0) {
      setHistoryPast((past) => [...past.slice(-49), elements]);
      setHistoryFuture([]);
    }
    setElements([]);
    setSelectedIds([]);
    setTitle('Untitled Board');
    setLinkedLocalFileName(null);
    setViewport({ x: 0, y: 0, zoom: 1 });
    notify('Started a blank board (Undo to restore previous).');
  };

  const cycleGridStyle = () => {
    setGridStyle((g) => (g === 'dots' ? 'lines' : g === 'lines' ? 'none' : 'dots'));
  };

  return (
    <div className="relative h-dvh w-screen overflow-hidden bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100">
      {/* Top Studio Bar */}
      <header className="fixed top-0 left-0 right-0 z-30 h-12 [@media(min-height:560px)]:h-14 pl-[max(0.625rem,env(safe-area-inset-left))] pr-[max(0.625rem,env(safe-area-inset-right))] sm:px-4 flex items-center justify-between gap-2 sm:gap-4 bg-white/90 dark:bg-slate-900/90 backdrop-blur-md border-b border-slate-200 dark:border-slate-800">
        {/* Left: Wordmark + Editable Document Title */}
        <div className="flex items-center gap-1.5 sm:gap-3 min-w-0 flex-1">
          <span className="font-display text-sm sm:text-base font-bold tracking-tight text-slate-900 dark:text-white whitespace-nowrap shrink-0">
            Draftline
          </span>
          <span className="hidden sm:inline text-slate-300 dark:text-slate-700" aria-hidden="true">
            /
          </span>
          <input
            type="text"
            aria-label="Board title"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            className="min-w-[56px] w-full max-w-[130px] sm:max-w-[260px] rounded-md px-1.5 sm:px-2 py-1 text-xs sm:text-sm font-medium text-slate-800 dark:text-slate-100 bg-transparent hover:bg-slate-100 dark:hover:bg-slate-800 focus:bg-white dark:focus:bg-slate-800 focus:outline-none focus:ring-2 focus:ring-blue-500 truncate"
          />
          <span className="hidden md:inline text-xs text-slate-400 dark:text-slate-500 whitespace-nowrap truncate max-w-[220px]">
            {activeFolderHandle
              ? `Folder · ${activeFolderHandle.name}`
              : 'Saved in browser'}
          </span>
        </div>

        {/* Right: Actions */}
        <div className="flex items-center gap-1.5 sm:gap-2 shrink-0 overflow-x-auto no-scrollbar">
          <PWAInstallButton />

          <button
            type="button"
            onClick={handleNewBoard}
            title="New Blank Board"
            className="inline-flex items-center gap-1 sm:gap-1.5 rounded-lg border border-slate-200 dark:border-slate-700 px-2.5 sm:px-3 min-h-[36px] py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0"
          >
            <FilePlus2 className="h-3.5 w-3.5 shrink-0" />
            <span>New</span>
          </button>

          <button
            type="button"
            onClick={() => setFolderModalOpen(true)}
            title="Local Desktop Folder"
            className="inline-flex items-center gap-1 sm:gap-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 sm:px-3 min-h-[36px] py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700 transition-colors whitespace-nowrap shrink-0"
          >
            <FolderOpen className="h-3.5 w-3.5 text-blue-600 shrink-0" />
            <span className="max-w-[72px] sm:max-w-[160px] truncate">
              {activeFolderHandle ? (
                activeFolderHandle.name
              ) : (
                <>
                  <span className="sm:hidden">Folder</span>
                  <span className="hidden sm:inline">Local Folder</span>
                </>
              )}
            </span>
          </button>

          {activeFolderHandle && (
            <button
              type="button"
              onClick={handleQuickSave}
              disabled={isQuickSaving}
              title="Save to Local Folder"
              className="inline-flex items-center gap-1 sm:gap-1.5 rounded-lg border border-blue-200 dark:border-blue-800 bg-blue-50 dark:bg-blue-950/50 px-2.5 sm:px-3 min-h-[36px] py-1.5 text-xs font-medium text-blue-700 dark:text-blue-300 hover:bg-blue-100 dark:hover:bg-blue-900/50 transition-colors whitespace-nowrap shrink-0 disabled:opacity-50"
            >
              <Save className="h-3.5 w-3.5 shrink-0" />
              <span className="sm:hidden">{isQuickSaving ? '...' : 'Save'}</span>
              <span className="hidden sm:inline">{isQuickSaving ? 'Saving...' : 'Save to Folder'}</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => setExportModalOpen(true)}
            className="inline-flex items-center gap-1 sm:gap-1.5 rounded-lg bg-slate-900 dark:bg-blue-600 px-2.5 sm:px-3.5 min-h-[36px] py-1.5 text-xs font-medium text-white hover:bg-slate-800 dark:hover:bg-blue-700 transition-colors whitespace-nowrap shrink-0"
          >
            <Download className="h-3.5 w-3.5 shrink-0" />
            <span>Export</span>
          </button>
        </div>
      </header>

      {/* Main Infinite Canvas */}
      <main className="h-full w-full pt-12 [@media(min-height:560px)]:pt-14">
        <BoardCanvas
          elements={elements}
          selectedIds={selectedIds}
          activeTool={activeTool}
          viewport={viewport}
          gridStyle={gridStyle}
          snapToShapes={snapToShapes}
          stylusOnly={stylusOnly}
          toolDefaults={toolDefaults}
          darkCanvas={darkCanvas}
          editingArrowLabelId={editingArrowLabelId}
          onRequestEditArrowLabel={(id) => setEditingArrowLabelId(id)}
          onStopEditingArrowLabel={() => setEditingArrowLabelId(null)}
          onChangeViewport={setViewport}
          onSelectIds={setSelectedIds}
          onCommitElements={commitElements}
          onPreviewElements={previewElements}
          onRequestSelectTool={handleSelectTool}
        />
      </main>

      {/* Left Vertical Tool Dock */}
      <Toolbar
        activeTool={activeTool}
        lastShapeTool={lastShapeTool}
        onSelectTool={handleSelectTool}
        canUndo={historyPast.length > 0}
        canRedo={historyFuture.length > 0}
        onUndo={handleUndo}
        onRedo={handleRedo}
      />

      {/* Contextual Floating Properties Bar */}
      <PropertiesBar
        activeTool={activeTool}
        selectedElements={selectedElements}
        toolDefaults={toolDefaults}
        stylusOnly={stylusOnly}
        onToggleStylusOnly={() => setStylusOnly((s) => !s)}
        onUpdateDefaults={(patch) => setToolDefaults((d) => ({ ...d, ...patch }))}
        onUpdateSelected={(updater) => {
          const set = new Set(selectedIds);
          commitElements((prev) => prev.map((el) => (set.has(el.id) ? updater(el) : el)));
        }}
        onDeleteSelected={handleDeleteSelected}
        onDuplicateSelected={handleDuplicateSelected}
        onMoveLayer={handleMoveLayer}
        onEditArrowLabel={(arrowId) => setEditingArrowLabelId(arrowId)}
      />

      {/* Bottom-Left Canvas Controls */}
      <div className="fixed bottom-[max(0.625rem,env(safe-area-inset-bottom))] sm:bottom-4 left-[max(0.625rem,env(safe-area-inset-left))] sm:left-4 z-30 flex items-center gap-0.5 sm:gap-1 rounded-xl bg-white/95 dark:bg-slate-900/95 backdrop-blur-md border border-slate-200 dark:border-slate-800 shadow-lg p-1">
        <button
          type="button"
          onClick={cycleGridStyle}
          title={`Grid: ${gridStyle}`}
          aria-label={`Grid style: ${gridStyle}`}
          className="flex items-center justify-center gap-1.5 rounded-lg min-h-[34px] min-w-[34px] sm:min-h-0 sm:min-w-0 px-2 sm:px-2.5 py-1.5 text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors whitespace-nowrap"
        >
          <Grid3X3 className="h-3.5 w-3.5 shrink-0" />
          <span className="hidden sm:inline capitalize">{gridStyle}</span>
        </button>

        <button
          type="button"
          onClick={() => setSnapToShapes((s) => !s)}
          aria-pressed={snapToShapes}
          title="Snap arrows and align shapes"
          aria-label="Toggle shape snapping"
          className={`flex items-center justify-center gap-1.5 rounded-lg min-h-[34px] min-w-[34px] sm:min-h-0 sm:min-w-0 px-2 sm:px-2.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
            snapToShapes
              ? 'bg-blue-50 text-blue-700 dark:bg-blue-950/60 dark:text-blue-300'
              : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
          }`}
        >
          <Magnet className="h-3.5 w-3.5 shrink-0" />
          <span className="hidden sm:inline">Snap</span>
        </button>

        <button
          type="button"
          onClick={() => setDarkCanvas((d) => !d)}
          title={darkCanvas ? 'Switch to light canvas' : 'Switch to dark canvas'}
          aria-label="Toggle canvas theme"
          className="flex items-center justify-center rounded-lg min-h-[34px] min-w-[34px] sm:min-h-0 sm:min-w-0 p-1.5 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
        >
          {darkCanvas ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
        </button>

        <button
          type="button"
          onClick={() => setHelpOpen((h) => !h)}
          title="Shortcuts & Tips"
          aria-label="Shortcuts and help"
          className="flex items-center justify-center rounded-lg min-h-[34px] min-w-[34px] sm:min-h-0 sm:min-w-0 p-1.5 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
        >
          <HelpCircle className="h-4 w-4" />
        </button>
      </div>

      {/* Bottom-Right Zoom HUD */}
      <div className="fixed bottom-[max(0.625rem,env(safe-area-inset-bottom))] sm:bottom-4 right-[max(0.625rem,env(safe-area-inset-right))] sm:right-4 z-30 flex items-center gap-0.5 sm:gap-1 rounded-xl bg-white/95 dark:bg-slate-900/95 backdrop-blur-md border border-slate-200 dark:border-slate-800 shadow-lg p-1">
        <button
          type="button"
          onClick={() => zoomBy(1 / 1.2)}
          title="Zoom out"
          aria-label="Zoom out"
          className="flex items-center justify-center rounded-lg min-h-[34px] min-w-[34px] sm:min-h-0 sm:min-w-0 p-1.5 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
        >
          <Minus className="h-4 w-4" />
        </button>
        <button
          type="button"
          onClick={() => setViewport((vp) => ({ ...vp, zoom: 1 }))}
          title="Reset zoom to 100%"
          className="px-1.5 sm:px-2 py-1 min-h-[34px] sm:min-h-0 rounded-lg text-xs font-mono-tabular font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors min-w-[44px] sm:min-w-[52px] text-center"
        >
          {Math.round(viewport.zoom * 100)}%
        </button>
        <button
          type="button"
          onClick={() => zoomBy(1.2)}
          title="Zoom in"
          aria-label="Zoom in"
          className="flex items-center justify-center rounded-lg min-h-[34px] min-w-[34px] sm:min-h-0 sm:min-w-0 p-1.5 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
        >
          <Plus className="h-4 w-4" />
        </button>
        <div className="h-4 w-px bg-slate-200 dark:bg-slate-700 mx-0.5" />
        <button
          type="button"
          onClick={fitToContent}
          title="Fit all content to view"
          aria-label="Fit to content"
          className="flex items-center justify-center rounded-lg min-h-[34px] min-w-[34px] sm:min-h-0 sm:min-w-0 p-1.5 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
        >
          <Maximize2 className="h-4 w-4" />
        </button>
      </div>

      {/* Shortcuts Popover */}
      {helpOpen && (
        <div className="fixed bottom-16 left-[max(0.625rem,env(safe-area-inset-left))] sm:left-4 z-40 w-[min(20rem,calc(100vw-1.25rem))] max-h-[calc(100dvh-6rem)] overflow-y-auto rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-2xl p-4">
          <div className="flex items-center justify-between mb-3">
            <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-white">
              Canvas Shortcuts
            </h3>
            <button
              type="button"
              onClick={() => setHelpOpen(false)}
              className="rounded-md p-1 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
          <div className="space-y-1.5 text-xs text-slate-600 dark:text-slate-300">
            <div className="flex justify-between gap-2">
              <span>Pan infinite canvas</span>
              <span className="font-mono-tabular text-slate-400 shrink-0">Space + Drag / H</span>
            </div>
            <div className="flex justify-between gap-2">
              <span>Zoom</span>
              <span className="font-mono-tabular text-slate-400 shrink-0">Ctrl + Scroll / Pinch</span>
            </div>
            <div className="flex justify-between gap-2">
              <span>Stylus / Pen / Highlighter</span>
              <span className="font-mono-tabular text-slate-400 shrink-0">P / M</span>
            </div>
            <div className="flex justify-between gap-2">
              <span>Shapes (Rect, Diamond, Ellipse, Sticky)</span>
              <span className="font-mono-tabular text-slate-400 shrink-0">R / D / O / S</span>
            </div>
            <div className="flex justify-between gap-2">
              <span>Snapping Arrow / Text</span>
              <span className="font-mono-tabular text-slate-400 shrink-0">A / T</span>
            </div>
            <div className="flex justify-between gap-2">
              <span>Edit text inside shape or arrow label</span>
              <span className="font-mono-tabular text-slate-400 shrink-0">Double-tap / click</span>
            </div>
            <div className="flex justify-between gap-2">
              <span>Duplicate / Undo / Redo</span>
              <span className="font-mono-tabular text-slate-400 shrink-0">Ctrl+D / Z / Shift+Z</span>
            </div>
          </div>
        </div>
      )}

      {/* Toast feedback */}
      {toast && (
        <div
          role="status"
          className={`fixed bottom-16 left-1/2 -translate-x-1/2 z-50 max-w-[calc(100vw-2rem)] text-center rounded-lg px-4 py-2 text-xs font-medium shadow-lg border transition-all ${
            toast.tone === 'error'
              ? 'bg-red-600 text-white border-red-700'
              : 'bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 border-slate-800 dark:border-slate-200'
          }`}
        >
          {toast.message}
        </div>
      )}

      {/* Offline connectivity badge */}
      <OfflineIndicator />

      {/* Local Desktop Folder Modal */}
      {folderModalOpen && (
        <Suspense fallback={null}>
          <LocalFolderModal
            open={folderModalOpen}
            onClose={() => setFolderModalOpen(false)}
            rootFolderHandle={rootFolderHandle}
            activeFolderHandle={activeFolderHandle}
            breadcrumbs={folderBreadcrumbs}
            hasPermission={hasFolderPermission}
            boardTitle={title}
            linkedFileName={linkedLocalFileName}
            onPickFolder={handlePickLocalFolder}
            onReconnectPermission={handleReconnectFolderPermission}
            onDisconnectFolder={handleDisconnectLocalFolder}
            onNavigateBreadcrumbs={setFolderBreadcrumbs}
            onSaveToFolder={handleSaveToLocalFolder}
            onOpenBoardFromFolder={handleOpenBoardFromFolder}
            onImportJsonFile={handleImportJsonFile}
            onDownloadBoardJson={handleDownloadBoardJson}
            onNotify={notify}
          />
        </Suspense>
      )}

      {/* Export PNG/JPEG/PDF Modal */}
      {exportModalOpen && (
        <Suspense fallback={null}>
          <ExportModal
            open={exportModalOpen}
            onClose={() => setExportModalOpen(false)}
            document={currentDocument}
            darkCanvas={darkCanvas}
            hasLocalFolder={Boolean(activeFolderHandle)}
            localFolderName={activeFolderHandle?.name ?? null}
            onSaveExportToLocalFolder={handleSaveExportToLocalFolder}
            onOpenLocalFolderConnect={() => {
              setExportModalOpen(false);
              setFolderModalOpen(true);
            }}
            onNotify={notify}
          />
        </Suspense>
      )}

      {/* Mandatory Confirmation Dialog for Quick-Save Overwrite */}
      <ConfirmDialog
        open={Boolean(confirmQuickOverwriteName)}
        title="Overwrite existing local file?"
        description={`This will replace "${confirmQuickOverwriteName || title}" in your local folder "${activeFolderHandle?.name ?? 'selected folder'}" with your latest canvas changes.`}
        confirmLabel="Overwrite File"
        isBusy={isQuickSaving}
        onConfirm={handleConfirmQuickOverwrite}
        onCancel={() => setConfirmQuickOverwriteName(null)}
      />
    </div>
  );
}
