import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ChevronRight,
  Download,
  FileCode2,
  FileUp,
  Folder,
  FolderOpen,
  FolderPlus,
  HardDrive,
  Image as ImageIcon,
  RefreshCw,
  Save,
  Search,
  ShieldCheck,
  Trash2,
  Unplug,
  X,
} from 'lucide-react';
import { LocalFolderEntry } from '../types/board';
import {
  checkFileExistsInDirectory,
  createSubfolder,
  deleteEntryFromDirectory,
  ensureFolderPermission,
  FSDirectoryHandle,
  isDirectoryPickerSupported,
  isEmbeddedFrame,
  listDirectoryContents,
} from '../services/localFolder';
import { ConfirmDialog } from './ConfirmDialog';

interface LocalFolderModalProps {
  open: boolean;
  onClose: () => void;
  rootFolderHandle: FSDirectoryHandle | null;
  activeFolderHandle: FSDirectoryHandle | null;
  breadcrumbs: FSDirectoryHandle[];
  hasPermission: boolean;
  boardTitle: string;
  linkedFileName: string | null;
  onPickFolder: () => Promise<void>;
  onReconnectPermission: () => Promise<boolean>;
  onDisconnectFolder: () => Promise<void>;
  onNavigateBreadcrumbs: (nextBreadcrumbs: FSDirectoryHandle[]) => void;
  onSaveToFolder: (fileName: string) => Promise<void>;
  onOpenBoardFromFolder: (fileName: string) => Promise<void>;
  onImportJsonFile: (file: File) => Promise<void>;
  onDownloadBoardJson: (fileName: string) => void;
  onNotify: (msg: string, tone?: 'info' | 'error') => void;
}

function formatFileSize(bytes?: number): string {
  if (bytes === undefined) return '';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export const LocalFolderModal: React.FC<LocalFolderModalProps> = ({
  open,
  onClose,
  rootFolderHandle,
  activeFolderHandle,
  breadcrumbs,
  hasPermission,
  boardTitle,
  linkedFileName,
  onPickFolder,
  onReconnectPermission,
  onDisconnectFolder,
  onNavigateBreadcrumbs,
  onSaveToFolder,
  onOpenBoardFromFolder,
  onImportJsonFile,
  onDownloadBoardJson,
  onNotify,
}) => {
  const [folders, setFolders] = useState<LocalFolderEntry[]>([]);
  const [files, setFiles] = useState<LocalFolderEntry[]>([]);
  const [searchQuery, setSearchQuery] = useState('');
  const [loading, setLoading] = useState(false);
  const [newFolderName, setNewFolderName] = useState('');
  const [creatingFolder, setCreatingFolder] = useState(false);
  const [showNewFolderInput, setShowNewFolderInput] = useState(false);
  const [saveFileName, setSaveFileName] = useState('');
  const [isSaving, setIsSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [confirmOverwriteName, setConfirmOverwriteName] = useState<string | null>(null);
  const [pendingDeleteFile, setPendingDeleteFile] = useState<string | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);

  const importInputRef = useRef<HTMLInputElement>(null);

  const pickerSupported = isDirectoryPickerSupported();
  const embedded = isEmbeddedFrame();

  useEffect(() => {
    if (open) {
      const base = (linkedFileName || boardTitle || 'Untitled Board').trim();
      setSaveFileName(base.endsWith('.json') ? base : `${base}.draftline.json`);
      setErrorMsg(null);
    }
  }, [open, boardTitle, linkedFileName]);

  const refreshDirectory = useCallback(async () => {
    if (!activeFolderHandle || !hasPermission) {
      setFolders([]);
      setFiles([]);
      return;
    }
    setLoading(true);
    setErrorMsg(null);
    try {
      const result = await listDirectoryContents(activeFolderHandle);
      setFolders(result.folders);
      setFiles(result.files);
    } catch (err: unknown) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Unable to read files from this local folder.'
      );
    } finally {
      setLoading(false);
    }
  }, [activeFolderHandle, hasPermission]);

  useEffect(() => {
    if (open && activeFolderHandle && hasPermission) {
      refreshDirectory();
    }
  }, [open, activeFolderHandle, hasPermission, refreshDirectory]);

  if (!open) return null;

  const handleEnterSubfolder = async (folderName: string) => {
    if (!activeFolderHandle) return;
    setErrorMsg(null);
    try {
      const granted = await ensureFolderPermission(activeFolderHandle, true);
      if (!granted) {
        setErrorMsg('Folder access permission is required to open subfolders.');
        return;
      }
      const subHandle = await activeFolderHandle.getDirectoryHandle(folderName);
      setSearchQuery('');
      onNavigateBreadcrumbs([...breadcrumbs, subHandle]);
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to open subfolder.');
    }
  };

  const handleBreadcrumbClick = (index: number) => {
    setSearchQuery('');
    onNavigateBreadcrumbs(breadcrumbs.slice(0, index + 1));
  };

  const handleCreateSubfolder = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeFolderHandle || !newFolderName.trim()) return;
    setCreatingFolder(true);
    setErrorMsg(null);
    try {
      const granted = await ensureFolderPermission(activeFolderHandle, true);
      if (!granted) {
        setErrorMsg('Write permission was denied for this folder.');
        return;
      }
      const created = await createSubfolder(activeFolderHandle, newFolderName.trim());
      setNewFolderName('');
      setShowNewFolderInput(false);
      onNavigateBreadcrumbs([...breadcrumbs, created]);
      onNotify(`Created subfolder "${created.name}".`);
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : 'Could not create subfolder.');
    } finally {
      setCreatingFolder(false);
    }
  };

  const handlePickClick = async () => {
    setErrorMsg(null);
    try {
      await onPickFolder();
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : 'Could not select a desktop folder.');
    }
  };

  const handleSaveRequest = async () => {
    if (!activeFolderHandle) return;
    const raw = saveFileName.trim();
    if (!raw) return;
    const finalName = raw.endsWith('.json') ? raw : `${raw}.draftline.json`;

    setErrorMsg(null);
    const exists = await checkFileExistsInDirectory(activeFolderHandle, finalName);
    if (exists) {
      setConfirmOverwriteName(finalName);
      return;
    }
    await performSave(finalName);
  };

  const performSave = async (finalName: string) => {
    setIsSaving(true);
    setErrorMsg(null);
    try {
      await onSaveToFolder(finalName);
      setConfirmOverwriteName(null);
      await refreshDirectory();
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to save board to folder.');
    } finally {
      setIsSaving(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!activeFolderHandle || !pendingDeleteFile) return;
    setIsDeleting(true);
    setErrorMsg(null);
    try {
      await deleteEntryFromDirectory(activeFolderHandle, pendingDeleteFile);
      onNotify(`Deleted "${pendingDeleteFile}" from "${activeFolderHandle.name}".`);
      setPendingDeleteFile(null);
      await refreshDirectory();
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : 'Could not delete file.');
    } finally {
      setIsDeleting(false);
    }
  };

  const filteredFolders = searchQuery.trim()
    ? folders.filter((f) => f.name.toLowerCase().includes(searchQuery.trim().toLowerCase()))
    : folders;

  const filteredFiles = searchQuery.trim()
    ? files.filter((f) => f.name.toLowerCase().includes(searchQuery.trim().toLowerCase()))
    : files;

  return (
    <>
      <div
        className="fixed inset-0 z-40 flex items-center justify-center bg-slate-900/45 backdrop-blur-[2px] p-4"
        role="dialog"
        aria-modal="true"
        aria-labelledby="local-folder-modal-title"
      >
        <div className="w-full max-w-3xl max-h-[92dvh] flex flex-col rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-2xl overflow-hidden">
          {/* Header */}
          <div className="flex items-center justify-between px-4 sm:px-6 py-3 sm:py-4 border-b border-slate-200 dark:border-slate-800 shrink-0">
            <div>
              <h2
                id="local-folder-modal-title"
                className="font-display text-lg font-semibold text-slate-900 dark:text-slate-100"
              >
                Local Desktop Folder
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Choose a folder on your computer to save, organize, and reopen your boards privately
              </p>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close local folder dialog"
              className="rounded-lg p-2 text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200 transition-colors"
            >
              <X className="h-5 w-5" />
            </button>
          </div>

          {/* Body */}
          <div className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-5">
            {errorMsg && (
              <div className="rounded-lg border border-red-200 dark:border-red-900 bg-red-50 dark:bg-red-950/40 px-4 py-3 text-sm text-red-700 dark:text-red-300">
                {errorMsg}
              </div>
            )}

            {!rootFolderHandle ? (
              <div className="flex flex-col items-center justify-center py-8 sm:py-10 text-center">
                <div className="flex h-14 w-14 items-center justify-center rounded-xl bg-blue-50 dark:bg-blue-950/50 text-blue-600 dark:text-blue-400 mb-4">
                  <HardDrive className="h-7 w-7" />
                </div>
                <h3 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
                  Connect a folder on your desktop
                </h3>
                <p className="mt-1.5 max-w-md text-sm text-slate-600 dark:text-slate-400">
                  Pick any folder on your computer to save `.draftline.json` boards and PNG/JPEG/PDF exports directly to disk—no account or cloud upload required.
                </p>

                {(!pickerSupported || embedded) && (
                  <p className="mt-3 max-w-md rounded-lg bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-900 px-3 py-2 text-xs text-amber-800 dark:text-amber-300">
                    {!pickerSupported
                      ? 'Your current browser does not support direct folder linking. Use the Import / Download JSON buttons below, or open in Chrome/Edge on desktop.'
                      : 'If the native folder picker is blocked inside this embedded preview, open your published GitHub Pages site in its own tab or use Import / Download JSON below.'}
                  </p>
                )}

                <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
                  <button
                    type="button"
                    onClick={handlePickClick}
                    className="inline-flex items-center gap-2 rounded-lg bg-blue-600 px-5 py-2.5 text-sm font-medium text-white hover:bg-blue-700 transition-colors shadow-sm"
                  >
                    <FolderOpen className="h-4 w-4" />
                    <span>Choose Desktop Folder</span>
                  </button>
                </div>
              </div>
            ) : !hasPermission ? (
              <div className="flex flex-col items-center justify-center py-8 text-center">
                <div className="flex h-14 w-14 items-center justify-center rounded-xl bg-amber-50 dark:bg-amber-950/50 text-amber-600 dark:text-amber-400 mb-4">
                  <ShieldCheck className="h-7 w-7" />
                </div>
                <h3 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
                  Reconnect &ldquo;{rootFolderHandle.name}&rdquo;
                </h3>
                <p className="mt-1.5 max-w-md text-sm text-slate-600 dark:text-slate-400">
                  Browsers ask you to confirm local folder permission once per session after refreshing.
                </p>
                <div className="mt-5 flex flex-wrap items-center justify-center gap-2.5">
                  <button
                    type="button"
                    onClick={onReconnectPermission}
                    className="inline-flex items-center gap-2 rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700 transition-colors"
                  >
                    <FolderOpen className="h-4 w-4" />
                    <span>Grant Folder Access</span>
                  </button>
                  <button
                    type="button"
                    onClick={handlePickClick}
                    className="inline-flex items-center gap-2 rounded-lg border border-slate-200 dark:border-slate-700 px-4 py-2 text-sm font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors"
                  >
                    <span>Pick Different Folder</span>
                  </button>
                  <button
                    type="button"
                    onClick={onDisconnectFolder}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 dark:border-slate-700 px-3 py-2 text-xs font-medium text-slate-500 hover:text-red-600 dark:hover:text-red-400 transition-colors"
                  >
                    <Unplug className="h-3.5 w-3.5" />
                    <span>Disconnect</span>
                  </button>
                </div>
              </div>
            ) : (
              <div className="space-y-5">
                {/* Connected Folder Bar */}
                <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-slate-100 dark:border-slate-800">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-blue-50 dark:bg-blue-950/50 text-blue-600 dark:text-blue-400 shrink-0">
                      <HardDrive className="h-4 w-4" />
                    </div>
                    <div className="min-w-0">
                      <div className="text-xs text-slate-500 dark:text-slate-400">
                        Active Local Folder
                      </div>
                      <div className="text-sm font-semibold text-slate-900 dark:text-white truncate">
                        {activeFolderHandle?.name || rootFolderHandle.name}
                      </div>
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={handlePickClick}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700 transition-colors whitespace-nowrap"
                    >
                      <FolderOpen className="h-3.5 w-3.5 text-blue-600" />
                      <span>Change Folder</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setShowNewFolderInput((v) => !v)}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700 transition-colors whitespace-nowrap"
                    >
                      <FolderPlus className="h-3.5 w-3.5" />
                      <span>New Subfolder</span>
                    </button>
                    <button
                      type="button"
                      onClick={onDisconnectFolder}
                      title="Disconnect local folder"
                      className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 dark:border-slate-700 px-2.5 py-1.5 text-xs font-medium text-slate-500 hover:text-red-600 dark:hover:text-red-400 transition-colors whitespace-nowrap"
                    >
                      <Unplug className="h-3.5 w-3.5" />
                      <span>Disconnect</span>
                    </button>
                  </div>
                </div>

                {showNewFolderInput && (
                  <form onSubmit={handleCreateSubfolder} className="flex items-center gap-2">
                    <input
                      type="text"
                      value={newFolderName}
                      onChange={(e) => setNewFolderName(e.target.value)}
                      placeholder={`New subfolder inside "${activeFolderHandle?.name}"...`}
                      className="flex-1 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-500"
                    />
                    <button
                      type="submit"
                      disabled={creatingFolder || !newFolderName.trim()}
                      className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700 disabled:opacity-50 whitespace-nowrap"
                    >
                      {creatingFolder ? 'Creating...' : 'Create'}
                    </button>
                  </form>
                )}

                {/* Breadcrumbs + Search */}
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40 px-3 py-2">
                  <nav className="flex items-center flex-wrap gap-1 text-xs">
                    {breadcrumbs.map((crumb, idx) => (
                      <React.Fragment key={`${crumb.name}-${idx}`}>
                        {idx > 0 && <ChevronRight className="h-3.5 w-3.5 text-slate-400" />}
                        <button
                          type="button"
                          onClick={() => handleBreadcrumbClick(idx)}
                          className={`rounded px-1.5 py-0.5 transition-colors ${
                            idx === breadcrumbs.length - 1
                              ? 'font-semibold text-slate-900 dark:text-white'
                              : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                          }`}
                        >
                          {crumb.name}
                        </button>
                      </React.Fragment>
                    ))}
                  </nav>
                  <div className="flex items-center gap-2 w-full sm:w-auto">
                    <div className="relative flex-1 sm:w-44">
                      <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-slate-400" />
                      <input
                        type="text"
                        value={searchQuery}
                        onChange={(e) => setSearchQuery(e.target.value)}
                        placeholder="Filter items..."
                        className="w-full rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 pl-8 pr-2.5 py-1.5 sm:py-1 text-xs text-slate-800 dark:text-slate-200 focus:outline-none focus:ring-2 focus:ring-blue-500"
                      />
                    </div>
                    <button
                      type="button"
                      onClick={refreshDirectory}
                      title="Refresh folder"
                      aria-label="Refresh folder"
                      className="rounded-md p-1.5 text-slate-500 hover:bg-slate-200/70 dark:hover:bg-slate-700"
                    >
                      <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
                    </button>
                  </div>
                </div>

                {/* Folder & Files List */}
                <div className="max-h-56 overflow-y-auto rounded-lg border border-slate-200 dark:border-slate-800 divide-y divide-slate-100 dark:divide-slate-800">
                  {loading ? (
                    <div className="p-4 text-center text-xs text-slate-500">Reading local folder...</div>
                  ) : filteredFolders.length === 0 && filteredFiles.length === 0 ? (
                    <div className="p-4 text-center text-xs text-slate-500">
                      No subfolders or files found in &ldquo;{activeFolderHandle?.name}&rdquo;.
                    </div>
                  ) : (
                    <>
                      {filteredFolders.map((folder) => (
                        <button
                          key={`dir-${folder.name}`}
                          type="button"
                          onClick={() => handleEnterSubfolder(folder.name)}
                          className="w-full flex items-center justify-between px-3 py-2 text-sm text-left hover:bg-slate-50 dark:hover:bg-slate-800/50 transition-colors"
                        >
                          <span className="flex items-center gap-2.5 min-w-0">
                            <Folder className="h-4 w-4 text-amber-500 shrink-0" />
                            <span className="truncate font-medium text-slate-800 dark:text-slate-200">
                              {folder.name}
                            </span>
                          </span>
                          <span className="text-xs text-slate-400">Open folder</span>
                        </button>
                      ))}

                      {filteredFiles.map((file) => {
                        const isBoardJson = file.name.toLowerCase().endsWith('.json');
                        return (
                          <div
                            key={`file-${file.name}`}
                            className="flex items-center justify-between gap-3 px-3 py-2 text-sm hover:bg-slate-50 dark:hover:bg-slate-800/50"
                          >
                            <div className="flex items-center gap-2.5 min-w-0">
                              {isBoardJson ? (
                                <FileCode2 className="h-4 w-4 text-blue-600 shrink-0" />
                              ) : (
                                <ImageIcon className="h-4 w-4 text-slate-500 shrink-0" />
                              )}
                              <div className="min-w-0">
                                <div className="truncate font-medium text-slate-800 dark:text-slate-200">
                                  {file.name}
                                </div>
                                <div className="text-[11px] text-slate-400 font-mono-tabular">
                                  {[
                                    formatFileSize(file.size),
                                    file.lastModified
                                      ? new Date(file.lastModified).toLocaleString()
                                      : '',
                                  ]
                                    .filter(Boolean)
                                    .join(' · ')}
                                </div>
                              </div>
                            </div>
                            <div className="flex items-center gap-1.5 shrink-0">
                              {isBoardJson && (
                                <button
                                  type="button"
                                  onClick={() => onOpenBoardFromFolder(file.name)}
                                  className="rounded-md bg-slate-900 dark:bg-slate-100 px-2.5 py-1 text-xs font-medium text-white dark:text-slate-900 hover:opacity-90 whitespace-nowrap"
                                >
                                  Open
                                </button>
                              )}
                              <button
                                type="button"
                                title="Delete file from folder"
                                aria-label={`Delete ${file.name}`}
                                onClick={() => setPendingDeleteFile(file.name)}
                                className="p-1.5 rounded-md text-slate-400 hover:text-red-600 dark:hover:text-red-400"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            </div>
                          </div>
                        );
                      })}
                    </>
                  )}
                </div>

                {/* Save Board to Selected Local Folder */}
                <div className="pt-3 border-t border-slate-200 dark:border-slate-800 space-y-2.5">
                  <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                    Save Current Whiteboard to &ldquo;{activeFolderHandle?.name}&rdquo;
                  </h3>
                  <div className="flex flex-wrap items-center gap-2.5">
                    <input
                      type="text"
                      value={saveFileName}
                      onChange={(e) => setSaveFileName(e.target.value)}
                      placeholder="Board filename..."
                      className="w-full sm:flex-1 sm:min-w-[200px] rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-500"
                    />
                    <button
                      type="button"
                      disabled={isSaving || !saveFileName.trim()}
                      onClick={handleSaveRequest}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700 transition-colors whitespace-nowrap disabled:opacity-50"
                    >
                      <Save className="h-4 w-4" />
                      <span>{isSaving ? 'Saving...' : 'Save to Folder'}</span>
                    </button>
                  </div>
                </div>
              </div>
            )}

            {/* Universal File Import / Download Fallback */}
            <div className="pt-4 border-t border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2.5">
              <span className="text-xs text-slate-500 dark:text-slate-400">
                Or import/download a single `.draftline.json` board file directly:
              </span>
              <div className="flex items-center gap-2">
                <input
                  ref={importInputRef}
                  type="file"
                  accept=".json,.draftline.json,application/json"
                  className="hidden"
                  onChange={async (e) => {
                    const file = e.target.files?.[0];
                    if (file) {
                      await onImportJsonFile(file);
                      e.target.value = '';
                    }
                  }}
                />
                <button
                  type="button"
                  onClick={() => importInputRef.current?.click()}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 dark:border-slate-700 px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors whitespace-nowrap"
                >
                  <FileUp className="h-3.5 w-3.5" />
                  <span>Open File</span>
                </button>
                <button
                  type="button"
                  onClick={() => onDownloadBoardJson(saveFileName.trim() || `${boardTitle || 'board'}.draftline.json`)}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 dark:border-slate-700 px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors whitespace-nowrap"
                >
                  <Download className="h-3.5 w-3.5" />
                  <span>Download Board JSON</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Overwrite Confirmation */}
      <ConfirmDialog
        open={Boolean(confirmOverwriteName)}
        title="Overwrite existing file?"
        description={`A file named "${confirmOverwriteName}" already exists in "${activeFolderHandle?.name}". Do you want to replace it with your current board?`}
        confirmLabel="Overwrite File"
        isBusy={isSaving}
        onConfirm={() => {
          if (confirmOverwriteName) performSave(confirmOverwriteName);
        }}
        onCancel={() => setConfirmOverwriteName(null)}
      />

      {/* Delete Confirmation */}
      <ConfirmDialog
        open={Boolean(pendingDeleteFile)}
        title="Delete file from local folder?"
        description={`Are you sure you want to delete "${pendingDeleteFile}" from "${activeFolderHandle?.name}"? This cannot be undone.`}
        confirmLabel="Delete File"
        destructive
        isBusy={isDeleting}
        onConfirm={handleConfirmDelete}
        onCancel={() => setPendingDeleteFile(null)}
      />
    </>
  );
};
