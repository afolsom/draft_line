import React, { useCallback, useEffect, useState } from 'react';
import { User } from 'firebase/auth';
import {
  ChevronRight,
  ExternalLink,
  FileCode2,
  Folder,
  FolderOpen,
  FolderPlus,
  Image as ImageIcon,
  LogOut,
  RefreshCw,
  Search,
  Trash2,
  UploadCloud,
  X,
} from 'lucide-react';
import { DriveFileItem, DriveFolder } from '../types/board';
import {
  createDriveFolder,
  deleteDriveFile,
  listDriveFolders,
  listFilesInDriveFolder,
  pickDriveFolderWithGooglePicker,
} from '../services/googleDrive';
import { ConfirmDialog } from './ConfirmDialog';

interface DriveModalProps {
  open: boolean;
  onClose: () => void;
  user: User | null;
  accessToken: string | null;
  needsAuth: boolean;
  isLoggingIn: boolean;
  onLogin: () => Promise<void>;
  onLogout: () => Promise<void>;
  selectedFolder: DriveFolder;
  onSelectFolder: (folder: DriveFolder) => void;
  boardTitle: string;
  linkedDriveFileId: string | null;
  linkedDriveFileName: string | null;
  onSaveNewToDrive: (folder: DriveFolder, fileName: string) => Promise<void>;
  onUpdateExistingInDrive: (fileId: string, fileName: string) => Promise<void>;
  onOpenBoardFromDrive: (file: DriveFileItem) => Promise<void>;
  onNotify: (msg: string, tone?: 'info' | 'error') => void;
}

export const DriveModal: React.FC<DriveModalProps> = ({
  open,
  onClose,
  user,
  accessToken,
  needsAuth,
  isLoggingIn,
  onLogin,
  onLogout,
  selectedFolder,
  onSelectFolder,
  boardTitle,
  linkedDriveFileId,
  linkedDriveFileName,
  onSaveNewToDrive,
  onUpdateExistingInDrive,
  onOpenBoardFromDrive,
  onNotify,
}) => {
  const [breadcrumbs, setBreadcrumbs] = useState<DriveFolder[]>([
    { id: 'root', name: 'My Drive' },
  ]);
  const [folders, setFolders] = useState<DriveFolder[]>([]);
  const [files, setFiles] = useState<DriveFileItem[]>([]);
  const [searchQuery, setSearchQuery] = useState('');
  const [loadingFolders, setLoadingFolders] = useState(false);
  const [loadingFiles, setLoadingFiles] = useState(false);
  const [newFolderName, setNewFolderName] = useState('');
  const [creatingFolder, setCreatingFolder] = useState(false);
  const [showNewFolderInput, setShowNewFolderInput] = useState(false);
  const [saveFileName, setSaveFileName] = useState('');
  const [isSaving, setIsSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Explicit confirmation states for mutating/destructive Drive calls
  const [confirmOverwrite, setConfirmOverwrite] = useState(false);
  const [pendingDeleteFile, setPendingDeleteFile] = useState<DriveFileItem | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);

  const currentBrowseFolder = breadcrumbs[breadcrumbs.length - 1];

  useEffect(() => {
    if (open) {
      const safeTitle = (boardTitle || 'Untitled Board').trim();
      setSaveFileName(safeTitle.endsWith('.draftline.json') ? safeTitle : `${safeTitle}.draftline.json`);
      setErrorMsg(null);
    }
  }, [open, boardTitle]);

  const loadFolders = useCallback(
    async (parentId: string, search?: string) => {
      if (!accessToken) return;
      setLoadingFolders(true);
      setErrorMsg(null);
      try {
        const list = await listDriveFolders(accessToken, {
          parentId: search ? undefined : parentId,
          search,
        });
        setFolders(list);
      } catch (err: unknown) {
        const msg = err instanceof Error ? err.message : 'Unable to load Google Drive folders.';
        setErrorMsg(msg);
      } finally {
        setLoadingFolders(false);
      }
    },
    [accessToken]
  );

  const loadFiles = useCallback(
    async (folderId: string) => {
      if (!accessToken) return;
      setLoadingFiles(true);
      try {
        const list = await listFilesInDriveFolder(accessToken, folderId);
        setFiles(list);
      } catch (err: unknown) {
        const msg = err instanceof Error ? err.message : 'Unable to load files in folder.';
        setErrorMsg(msg);
      } finally {
        setLoadingFiles(false);
      }
    },
    [accessToken]
  );

  useEffect(() => {
    if (open && accessToken && !needsAuth) {
      loadFolders(currentBrowseFolder.id, searchQuery);
    }
  }, [open, accessToken, needsAuth, currentBrowseFolder.id, searchQuery, loadFolders]);

  useEffect(() => {
    if (open && accessToken && !needsAuth) {
      loadFiles(selectedFolder.id);
    }
  }, [open, accessToken, needsAuth, selectedFolder.id, loadFiles]);

  if (!open) return null;

  const handleEnterFolder = (folder: DriveFolder) => {
    setSearchQuery('');
    setBreadcrumbs((prev) => [...prev, folder]);
    onSelectFolder(folder);
  };

  const handleBreadcrumbClick = (index: number) => {
    setSearchQuery('');
    const next = breadcrumbs.slice(0, index + 1);
    setBreadcrumbs(next);
    onSelectFolder(next[next.length - 1]);
  };

  const handleCreateFolder = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!accessToken || !newFolderName.trim()) return;
    setCreatingFolder(true);
    setErrorMsg(null);
    try {
      const created = await createDriveFolder(
        accessToken,
        newFolderName.trim(),
        currentBrowseFolder.id
      );
      setNewFolderName('');
      setShowNewFolderInput(false);
      onSelectFolder(created);
      setBreadcrumbs((prev) => [...prev, created]);
      onNotify(`Folder "${created.name}" created in Google Drive.`);
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : 'Could not create folder.');
    } finally {
      setCreatingFolder(false);
    }
  };

  const handleGooglePicker = async () => {
    if (!accessToken) return;
    setErrorMsg(null);
    try {
      const picked = await pickDriveFolderWithGooglePicker(accessToken);
      if (picked) {
        onSelectFolder(picked);
        setBreadcrumbs([{ id: 'root', name: 'My Drive' }, picked]);
        onNotify(`Selected Google Drive folder "${picked.name}".`);
      }
    } catch (err: unknown) {
      setErrorMsg(
        err instanceof Error
          ? `${err.message} You can use the folder browser below.`
          : 'Google Picker unavailable. Use the folder browser below.'
      );
    }
  };

  const handleSaveNew = async () => {
    if (!saveFileName.trim()) return;
    setIsSaving(true);
    setErrorMsg(null);
    try {
      await onSaveNewToDrive(selectedFolder, saveFileName.trim());
      await loadFiles(selectedFolder.id);
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : 'Save failed.');
    } finally {
      setIsSaving(false);
    }
  };

  const handleConfirmOverwrite = async () => {
    if (!linkedDriveFileId) return;
    setIsSaving(true);
    setErrorMsg(null);
    try {
      await onUpdateExistingInDrive(
        linkedDriveFileId,
        saveFileName.trim() || linkedDriveFileName || 'board.draftline.json'
      );
      setConfirmOverwrite(false);
      await loadFiles(selectedFolder.id);
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : 'Update failed.');
    } finally {
      setIsSaving(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!accessToken || !pendingDeleteFile) return;
    setIsDeleting(true);
    try {
      await deleteDriveFile(accessToken, pendingDeleteFile.id);
      onNotify(`Deleted "${pendingDeleteFile.name}" from Google Drive.`);
      setPendingDeleteFile(null);
      await loadFiles(selectedFolder.id);
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : 'Delete failed.');
    } finally {
      setIsDeleting(false);
    }
  };

  return (
    <>
      <div
        className="fixed inset-0 z-40 flex items-center justify-center bg-slate-900/45 backdrop-blur-[2px] p-4"
        role="dialog"
        aria-modal="true"
        aria-labelledby="drive-modal-title"
      >
        <div className="w-full max-w-3xl max-h-[92dvh] flex flex-col rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-2xl overflow-hidden">
          {/* Header */}
          <div className="flex items-center justify-between px-4 sm:px-6 py-3 sm:py-4 border-b border-slate-200 dark:border-slate-800 shrink-0">
            <div>
              <h2
                id="drive-modal-title"
                className="font-display text-lg font-semibold text-slate-900 dark:text-slate-100"
              >
                Google Drive Storage
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Choose a destination folder to save, organize, and reopen your boards
              </p>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close Google Drive dialog"
              className="rounded-lg p-2 text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200 transition-colors"
            >
              <X className="h-5 w-5" />
            </button>
          </div>

          {/* Body */}
          <div className="flex-1 overflow-y-auto p-4 sm:p-6">
            {needsAuth || !accessToken ? (
              <div className="flex flex-col items-center justify-center py-12 text-center">
                <div className="flex h-14 w-14 items-center justify-center rounded-xl bg-blue-50 dark:bg-blue-950/50 text-blue-600 dark:text-blue-400 mb-4">
                  <FolderOpen className="h-7 w-7" />
                </div>
                <h3 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
                  Connect your Google Drive
                </h3>
                <p className="mt-1.5 max-w-md text-sm text-slate-600 dark:text-slate-400">
                  Sign in with your Google account to browse your folders, pick a save directory, and sync boards directly to Drive.
                </p>
                <div className="mt-6">
                  <button
                    type="button"
                    onClick={onLogin}
                    disabled={isLoggingIn}
                    className="gsi-material-button"
                  >
                    <div className="gsi-material-button-state" />
                    <div className="gsi-material-button-content-wrapper">
                      <div className="gsi-material-button-icon">
                        <svg
                          version="1.1"
                          xmlns="http://www.w3.org/2000/svg"
                          viewBox="0 0 48 48"
                          style={{ display: 'block', width: '18px', height: '18px' }}
                        >
                          <path
                            fill="#EA4335"
                            d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"
                          />
                          <path
                            fill="#4285F4"
                            d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"
                          />
                          <path
                            fill="#FBBC05"
                            d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"
                          />
                          <path
                            fill="#34A853"
                            d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"
                          />
                          <path fill="none" d="M0 0h48v48H0z" />
                        </svg>
                      </div>
                      <span className="gsi-material-button-contents">
                        {isLoggingIn ? 'Signing in...' : 'Sign in with Google'}
                      </span>
                    </div>
                  </button>
                </div>
              </div>
            ) : (
              <div className="space-y-6">
                {/* Connected Account Row */}
                <div className="flex flex-wrap items-center justify-between gap-4 pb-4 border-b border-slate-100 dark:border-slate-800">
                  <div className="text-sm text-slate-700 dark:text-slate-300">
                    <span className="font-medium text-slate-900 dark:text-white">
                      {user?.displayName || 'Google Account'}
                    </span>
                    {user?.email && (
                      <>
                        <span className="mx-2 text-slate-300 dark:text-slate-600" aria-hidden="true">
                          ·
                        </span>
                        <span className="text-slate-500 dark:text-slate-400">{user.email}</span>
                      </>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={onLogout}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 dark:border-slate-700 px-3 py-1.5 text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors whitespace-nowrap"
                  >
                    <LogOut className="h-3.5 w-3.5" />
                    <span>Sign out</span>
                  </button>
                </div>

                {errorMsg && (
                  <div className="rounded-lg border border-red-200 dark:border-red-900 bg-red-50 dark:bg-red-950/40 px-4 py-3 text-sm text-red-700 dark:text-red-300">
                    {errorMsg}
                  </div>
                )}

                {/* Destination Folder Selection */}
                <div className="space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                        Destination Folder
                      </h3>
                      <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                        Active save folder:{' '}
                        <span className="font-medium text-blue-600 dark:text-blue-400">
                          {selectedFolder.name}
                        </span>
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={handleGooglePicker}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700 transition-colors whitespace-nowrap"
                      >
                        <FolderOpen className="h-3.5 w-3.5 text-blue-600" />
                        <span>Google Picker</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setShowNewFolderInput((v) => !v)}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700 transition-colors whitespace-nowrap"
                      >
                        <FolderPlus className="h-3.5 w-3.5" />
                        <span>New Folder</span>
                      </button>
                    </div>
                  </div>

                  {showNewFolderInput && (
                    <form onSubmit={handleCreateFolder} className="flex items-center gap-2">
                      <input
                        type="text"
                        value={newFolderName}
                        onChange={(e) => setNewFolderName(e.target.value)}
                        placeholder={`New folder inside "${currentBrowseFolder.name}"...`}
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
                        <React.Fragment key={crumb.id}>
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
                    <div className="relative w-full sm:w-auto">
                      <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-slate-400" />
                      <input
                        type="text"
                        value={searchQuery}
                        onChange={(e) => setSearchQuery(e.target.value)}
                        placeholder="Search folders..."
                        className="w-full sm:w-44 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 pl-8 pr-2.5 py-1.5 sm:py-1 text-xs text-slate-800 dark:text-slate-200 focus:outline-none focus:ring-2 focus:ring-blue-500"
                      />
                    </div>
                  </div>

                  {/* Folder list */}
                  <div className="max-h-44 overflow-y-auto rounded-lg border border-slate-200 dark:border-slate-800 divide-y divide-slate-100 dark:divide-slate-800">
                    {loadingFolders ? (
                      <div className="p-4 text-center text-xs text-slate-500">Loading folders...</div>
                    ) : folders.length === 0 ? (
                      <div className="p-4 text-center text-xs text-slate-500">
                        No subfolders here. Files will save directly in &ldquo;{selectedFolder.name}&rdquo;.
                      </div>
                    ) : (
                      folders.map((folder) => {
                        const isSelected = selectedFolder.id === folder.id;
                        return (
                          <div
                            key={folder.id}
                            className={`flex items-center justify-between px-3 py-2 text-sm transition-colors ${
                              isSelected
                                ? 'bg-blue-50/70 dark:bg-blue-950/30'
                                : 'hover:bg-slate-50 dark:hover:bg-slate-800/50'
                            }`}
                          >
                            <button
                              type="button"
                              onClick={() => handleEnterFolder(folder)}
                              className="flex items-center gap-2.5 text-left flex-1 min-w-0"
                            >
                              <Folder className="h-4 w-4 text-amber-500 shrink-0" />
                              <span className="truncate font-medium text-slate-800 dark:text-slate-200">
                                {folder.name}
                              </span>
                            </button>
                            <div className="flex items-center gap-2 shrink-0">
                              <button
                                type="button"
                                onClick={() => onSelectFolder(folder)}
                                className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap ${
                                  isSelected
                                    ? 'bg-blue-600 text-white'
                                    : 'border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-700'
                                }`}
                              >
                                {isSelected ? 'Selected' : 'Use Folder'}
                              </button>
                            </div>
                          </div>
                        );
                      })
                    )}
                  </div>
                </div>

                {/* Save Board to Selected Folder */}
                <div className="pt-4 border-t border-slate-200 dark:border-slate-800 space-y-3">
                  <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                    Save Current Whiteboard
                  </h3>
                  <div className="flex flex-wrap items-center gap-2.5">
                    <input
                      type="text"
                      value={saveFileName}
                      onChange={(e) => setSaveFileName(e.target.value)}
                      placeholder="Board filename..."
                      className="w-full sm:flex-1 sm:min-w-[200px] rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-500"
                    />
                    {linkedDriveFileId && (
                      <button
                        type="button"
                        disabled={isSaving}
                        onClick={() => setConfirmOverwrite(true)}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-blue-600 px-4 py-2 text-sm font-medium text-blue-600 dark:text-blue-400 hover:bg-blue-50 dark:hover:bg-blue-950/40 transition-colors whitespace-nowrap disabled:opacity-50"
                      >
                        <UploadCloud className="h-4 w-4" />
                        <span>Update Existing</span>
                      </button>
                    )}
                    <button
                      type="button"
                      disabled={isSaving || !saveFileName.trim()}
                      onClick={handleSaveNew}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700 transition-colors whitespace-nowrap disabled:opacity-50"
                    >
                      <UploadCloud className="h-4 w-4" />
                      <span>
                        {isSaving
                          ? 'Saving...'
                          : linkedDriveFileId
                            ? 'Save New Copy'
                            : 'Save to Folder'}
                      </span>
                    </button>
                  </div>
                </div>

                {/* Files in Selected Folder */}
                <div className="pt-4 border-t border-slate-200 dark:border-slate-800 space-y-2.5">
                  <div className="flex items-center justify-between">
                    <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                      Files in &ldquo;{selectedFolder.name}&rdquo;
                    </h3>
                    <button
                      type="button"
                      onClick={() => loadFiles(selectedFolder.id)}
                      className="inline-flex items-center gap-1 text-xs text-slate-500 hover:text-slate-900 dark:hover:text-slate-200"
                    >
                      <RefreshCw className="h-3.5 w-3.5" />
                      <span>Refresh</span>
                    </button>
                  </div>

                  <div className="max-h-48 overflow-y-auto rounded-lg border border-slate-200 dark:border-slate-800 divide-y divide-slate-100 dark:divide-slate-800">
                    {loadingFiles ? (
                      <div className="p-4 text-center text-xs text-slate-500">Loading files...</div>
                    ) : files.length === 0 ? (
                      <div className="p-4 text-center text-xs text-slate-500">
                        No saved boards or exports found in this folder yet.
                      </div>
                    ) : (
                      files.map((file) => {
                        const isBoardJson =
                          file.name.endsWith('.json') || file.mimeType === 'application/json';
                        return (
                          <div
                            key={file.id}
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
                                {file.modifiedTime && (
                                  <div className="text-[11px] text-slate-400 font-mono-tabular">
                                    {new Date(file.modifiedTime).toLocaleString()}
                                  </div>
                                )}
                              </div>
                            </div>
                            <div className="flex items-center gap-1.5 shrink-0">
                              {isBoardJson && (
                                <button
                                  type="button"
                                  onClick={() => onOpenBoardFromDrive(file)}
                                  className="rounded-md bg-slate-900 dark:bg-slate-100 px-2.5 py-1 text-xs font-medium text-white dark:text-slate-900 hover:opacity-90 whitespace-nowrap"
                                >
                                  Open
                                </button>
                              )}
                              {file.webViewLink && (
                                <a
                                  href={file.webViewLink}
                                  target="_blank"
                                  rel="noreferrer"
                                  title="View in Google Drive"
                                  className="p-1.5 rounded-md text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
                                >
                                  <ExternalLink className="h-3.5 w-3.5" />
                                </a>
                              )}
                              <button
                                type="button"
                                title="Delete from Google Drive"
                                aria-label={`Delete ${file.name}`}
                                onClick={() => setPendingDeleteFile(file)}
                                className="p-1.5 rounded-md text-slate-400 hover:text-red-600 dark:hover:text-red-400"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            </div>
                          </div>
                        );
                      })
                    )}
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Mandatory Confirmation Dialog for Overwriting an existing Drive file */}
      <ConfirmDialog
        open={confirmOverwrite}
        title="Overwrite existing Google Drive file?"
        description={`This will update and replace the contents of "${linkedDriveFileName || saveFileName}" in your Google Drive folder "${selectedFolder.name}".`}
        confirmLabel="Update File"
        isBusy={isSaving}
        onConfirm={handleConfirmOverwrite}
        onCancel={() => setConfirmOverwrite(false)}
      />

      {/* Mandatory Confirmation Dialog for Deleting a Drive file */}
      <ConfirmDialog
        open={Boolean(pendingDeleteFile)}
        title="Delete file from Google Drive?"
        description={`Are you sure you want to permanently delete "${pendingDeleteFile?.name}" from Google Drive? This action cannot be undone.`}
        confirmLabel="Delete File"
        destructive
        isBusy={isDeleting}
        onConfirm={handleConfirmDelete}
        onCancel={() => setPendingDeleteFile(null)}
      />
    </>
  );
};
