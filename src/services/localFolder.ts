import { LocalFolderEntry } from '../types/board';

export type FolderPermissionState = 'granted' | 'prompt' | 'denied';

export type FSFileHandle = FileSystemFileHandle;

export interface FSDirectoryHandle extends FileSystemDirectoryHandle {
  queryPermission?: (descriptor: { mode: 'read' | 'readwrite' }) => Promise<FolderPermissionState>;
  requestPermission?: (descriptor: { mode: 'read' | 'readwrite' }) => Promise<FolderPermissionState>;
  getDirectoryHandle: (
    name: string,
    options?: { create?: boolean }
  ) => Promise<FSDirectoryHandle>;
}

const DB_NAME = 'draftline_local_fs';
const STORE_NAME = 'handles';
const ROOT_KEY = 'rootFolder';

export function isDirectoryPickerSupported(): boolean {
  return (
    typeof window !== 'undefined' &&
    typeof (window as unknown as { showDirectoryPicker?: unknown }).showDirectoryPicker === 'function'
  );
}

export function isEmbeddedFrame(): boolean {
  try {
    return typeof window !== 'undefined' && window.self !== window.top;
  } catch {
    return true;
  }
}

function openHandleDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB is unavailable.'));
      return;
    }
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error || new Error('Failed to open local handle store.'));
  });
}

export async function loadSavedDirectoryHandle(): Promise<FSDirectoryHandle | null> {
  try {
    const db = await openHandleDb();
    return await new Promise((resolve) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const store = tx.objectStore(STORE_NAME);
      const req = store.get(ROOT_KEY);
      req.onsuccess = () => resolve((req.result as FSDirectoryHandle | undefined) ?? null);
      req.onerror = () => resolve(null);
    });
  } catch {
    return null;
  }
}

export async function saveDirectoryHandle(handle: FSDirectoryHandle): Promise<void> {
  try {
    const db = await openHandleDb();
    await new Promise<void>((resolve) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).put(handle, ROOT_KEY);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    });
  } catch {
    // ignore persistence errors
  }
}

export async function clearSavedDirectoryHandle(): Promise<void> {
  try {
    const db = await openHandleDb();
    await new Promise<void>((resolve) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).delete(ROOT_KEY);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    });
  } catch {
    // ignore
  }
}

export async function queryFolderPermission(
  handle: FSDirectoryHandle
): Promise<FolderPermissionState> {
  if (!handle.queryPermission) return 'granted';
  try {
    return await handle.queryPermission({ mode: 'readwrite' });
  } catch {
    return 'prompt';
  }
}

export async function ensureFolderPermission(
  handle: FSDirectoryHandle,
  requestIfPrompt = true
): Promise<boolean> {
  const current = await queryFolderPermission(handle);
  if (current === 'granted') return true;
  if (!requestIfPrompt || !handle.requestPermission) return false;
  try {
    const next = await handle.requestPermission({ mode: 'readwrite' });
    return next === 'granted';
  } catch {
    return false;
  }
}

export async function pickDesktopDirectory(): Promise<FSDirectoryHandle | null> {
  if (!isDirectoryPickerSupported()) {
    throw new Error(
      'Direct desktop folder access is supported in Chromium desktop browsers (Chrome, Edge, Brave, Opera). You can still use Import / Download Board JSON below.'
    );
  }

  const picker = (
    window as unknown as {
      showDirectoryPicker: (opts?: Record<string, unknown>) => Promise<FSDirectoryHandle>;
    }
  ).showDirectoryPicker;

  try {
    try {
      return await picker({
        id: 'draftline-boards',
        mode: 'readwrite',
        startIn: 'desktop',
      });
    } catch (innerErr: unknown) {
      // Retry without startIn/id if browser rejects optional hints
      if (innerErr instanceof DOMException && innerErr.name === 'TypeError') {
        return await picker({ mode: 'readwrite' });
      }
      throw innerErr;
    }
  } catch (err: unknown) {
    if (err instanceof DOMException && err.name === 'AbortError') {
      return null;
    }
    if (err instanceof DOMException && err.name === 'SecurityError') {
      throw new Error(
        'Your browser blocked folder picking inside this embedded frame. Open the app in a standalone tab (such as GitHub Pages) to link a desktop folder, or use Import / Download below.'
      );
    }
    throw err instanceof Error ? err : new Error('Could not open local folder picker.');
  }
}

export async function listDirectoryContents(
  dirHandle: FSDirectoryHandle
): Promise<{ folders: LocalFolderEntry[]; files: LocalFolderEntry[] }> {
  const folders: LocalFolderEntry[] = [];
  const files: LocalFolderEntry[] = [];

  for await (const [name, handle] of dirHandle.entries()) {
    if (name.startsWith('.')) continue;
    if (handle.kind === 'directory') {
      folders.push({ name, kind: 'directory' });
    } else if (handle.kind === 'file') {
      try {
        const file = await (handle as FSFileHandle).getFile();
        files.push({
          name,
          kind: 'file',
          size: file.size,
          lastModified: file.lastModified,
        });
      } catch {
        files.push({ name, kind: 'file' });
      }
    }
  }

  folders.sort((a, b) => a.name.localeCompare(b.name));
  files.sort((a, b) => (b.lastModified ?? 0) - (a.lastModified ?? 0));

  return { folders, files };
}

export async function createSubfolder(
  parentHandle: FSDirectoryHandle,
  folderName: string
): Promise<FSDirectoryHandle> {
  const cleaned = folderName.trim().replace(/[\\/]/g, '-');
  if (!cleaned) {
    throw new Error('Folder name cannot be empty.');
  }
  return parentHandle.getDirectoryHandle(cleaned, { create: true });
}

export async function writeFileToDirectory(
  dirHandle: FSDirectoryHandle,
  filename: string,
  content: Blob | string
): Promise<void> {
  const fh = await dirHandle.getFileHandle(filename, { create: true });
  const writable = await fh.createWritable();
  await writable.write(content);
  await writable.close();
}

export async function readTextFileFromDirectory(
  dirHandle: FSDirectoryHandle,
  filename: string
): Promise<string> {
  const fh = await dirHandle.getFileHandle(filename);
  const file = await fh.getFile();
  return file.text();
}

export async function deleteEntryFromDirectory(
  dirHandle: FSDirectoryHandle,
  name: string
): Promise<void> {
  await dirHandle.removeEntry(name);
}

export async function checkFileExistsInDirectory(
  dirHandle: FSDirectoryHandle,
  filename: string
): Promise<boolean> {
  try {
    await dirHandle.getFileHandle(filename, { create: false });
    return true;
  } catch {
    return false;
  }
}
