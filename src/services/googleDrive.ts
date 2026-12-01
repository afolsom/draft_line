import { DriveFileItem, DriveFolder } from '../types/board';

const DRIVE_API_BASE = 'https://www.googleapis.com/drive/v3';
const DRIVE_UPLOAD_BASE = 'https://www.googleapis.com/upload/drive/v3';

export class DriveApiError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.name = 'DriveApiError';
    this.status = status;
  }
}

async function handleDriveResponse<T>(res: Response): Promise<T> {
  if (!res.ok) {
    let message = `Google Drive request failed (${res.status})`;
    try {
      const errJson = await res.json();
      if (errJson?.error?.message) {
        message = errJson.error.message;
      }
    } catch {
      // ignore json parse failure
    }
    throw new DriveApiError(message, res.status);
  }
  if (res.status === 204) {
    return undefined as T;
  }
  return res.json() as Promise<T>;
}

export async function listDriveFolders(
  accessToken: string,
  options?: { parentId?: string; search?: string }
): Promise<DriveFolder[]> {
  const clauses = [
    "mimeType = 'application/vnd.google-apps.folder'",
    'trashed = false',
  ];

  if (options?.search && options.search.trim().length > 0) {
    const escaped = options.search.trim().replace(/'/g, "\\'");
    clauses.push(`name contains '${escaped}'`);
  } else if (options?.parentId) {
    const escapedParent = options.parentId.replace(/'/g, "\\'");
    clauses.push(`'${escapedParent}' in parents`);
  }

  const params = new URLSearchParams({
    q: clauses.join(' and '),
    fields: 'files(id, name, parents, modifiedTime)',
    orderBy: 'name',
    pageSize: '100',
    includeItemsFromAllDrives: 'true',
    supportsAllDrives: 'true',
  });

  const res = await fetch(`${DRIVE_API_BASE}/files?${params.toString()}`, {
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  const data = await handleDriveResponse<{ files?: DriveFolder[] }>(res);
  return data.files ?? [];
}

export async function getDriveFolderMetadata(
  accessToken: string,
  folderId: string
): Promise<DriveFolder> {
  const params = new URLSearchParams({
    fields: 'id, name, parents, modifiedTime',
    supportsAllDrives: 'true',
  });
  const res = await fetch(`${DRIVE_API_BASE}/files/${encodeURIComponent(folderId)}?${params.toString()}`, {
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  return handleDriveResponse<DriveFolder>(res);
}

export async function createDriveFolder(
  accessToken: string,
  name: string,
  parentId?: string
): Promise<DriveFolder> {
  const body: Record<string, unknown> = {
    name: name.trim(),
    mimeType: 'application/vnd.google-apps.folder',
  };
  if (parentId && parentId !== 'root') {
    body.parents = [parentId];
  }

  const res = await fetch(`${DRIVE_API_BASE}/files?fields=id,name,parents,modifiedTime&supportsAllDrives=true`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(body),
  });
  return handleDriveResponse<DriveFolder>(res);
}

export async function listFilesInDriveFolder(
  accessToken: string,
  folderId: string
): Promise<DriveFileItem[]> {
  const escapedId = folderId.replace(/'/g, "\\'");
  const params = new URLSearchParams({
    q: `'${escapedId}' in parents and trashed = false and mimeType != 'application/vnd.google-apps.folder'`,
    fields: 'files(id, name, mimeType, modifiedTime, size, webViewLink, parents)',
    orderBy: 'modifiedTime desc',
    pageSize: '50',
    includeItemsFromAllDrives: 'true',
    supportsAllDrives: 'true',
  });

  const res = await fetch(`${DRIVE_API_BASE}/files?${params.toString()}`, {
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  const data = await handleDriveResponse<{ files?: DriveFileItem[] }>(res);
  return data.files ?? [];
}

function buildMultipartBody(
  metadata: Record<string, unknown>,
  content: Blob | string,
  contentType: string
): { body: Blob; boundary: string } {
  const boundary = `draftline_boundary_${Date.now()}_${Math.random().toString(36).slice(2)}`;
  const metaPart =
    `--${boundary}\r\n` +
    `Content-Type: application/json; charset=UTF-8\r\n\r\n` +
    `${JSON.stringify(metadata)}\r\n` +
    `--${boundary}\r\n` +
    `Content-Type: ${contentType}\r\n\r\n`;
  const endPart = `\r\n--${boundary}--`;

  const body = new Blob([metaPart, content, endPart], {
    type: `multipart/related; boundary=${boundary}`,
  });

  return { body, boundary };
}

export async function createFileInDriveFolder(
  accessToken: string,
  options: {
    name: string;
    mimeType: string;
    content: Blob | string;
    folderId?: string | null;
  }
): Promise<DriveFileItem> {
  const metadata: Record<string, unknown> = {
    name: options.name,
    mimeType: options.mimeType,
  };
  if (options.folderId && options.folderId !== 'root') {
    metadata.parents = [options.folderId];
  }

  const { body, boundary } = buildMultipartBody(metadata, options.content, options.mimeType);

  const params = new URLSearchParams({
    uploadType: 'multipart',
    fields: 'id, name, mimeType, modifiedTime, size, webViewLink, parents',
    supportsAllDrives: 'true',
  });

  const res = await fetch(`${DRIVE_UPLOAD_BASE}/files?${params.toString()}`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': `multipart/related; boundary=${boundary}`,
    },
    body,
  });

  return handleDriveResponse<DriveFileItem>(res);
}

export async function updateFileInDrive(
  accessToken: string,
  fileId: string,
  options: {
    name?: string;
    mimeType: string;
    content: Blob | string;
  }
): Promise<DriveFileItem> {
  const metadata: Record<string, unknown> = {};
  if (options.name) {
    metadata.name = options.name;
  }

  const { body, boundary } = buildMultipartBody(metadata, options.content, options.mimeType);

  const params = new URLSearchParams({
    uploadType: 'multipart',
    fields: 'id, name, mimeType, modifiedTime, size, webViewLink, parents',
    supportsAllDrives: 'true',
  });

  const res = await fetch(`${DRIVE_UPLOAD_BASE}/files/${encodeURIComponent(fileId)}?${params.toString()}`, {
    method: 'PATCH',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': `multipart/related; boundary=${boundary}`,
    },
    body,
  });

  return handleDriveResponse<DriveFileItem>(res);
}

export async function downloadDriveFileText(
  accessToken: string,
  fileId: string
): Promise<string> {
  const res = await fetch(
    `${DRIVE_API_BASE}/files/${encodeURIComponent(fileId)}?alt=media&supportsAllDrives=true`,
    {
      headers: { Authorization: `Bearer ${accessToken}` },
    }
  );
  if (!res.ok) {
    throw new DriveApiError(`Failed to download file (${res.status})`, res.status);
  }
  return res.text();
}

export async function deleteDriveFile(
  accessToken: string,
  fileId: string
): Promise<void> {
  const res = await fetch(
    `${DRIVE_API_BASE}/files/${encodeURIComponent(fileId)}?supportsAllDrives=true`,
    {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${accessToken}` },
    }
  );
  await handleDriveResponse<void>(res);
}

// Google Picker API integration (no developer key required, uses OAuth token + origin)
declare global {
  interface Window {
    gapi?: {
      load: (api: string, callback: () => void) => void;
    };
    google?: {
      picker?: {
        PickerBuilder: new () => GooglePickerBuilder;
        DocsView: new (viewId?: string) => GoogleDocsView;
        ViewId: {
          DOCS: string;
          FOLDERS: string;
        };
        Action: {
          PICKED: string;
          CANCEL: string;
        };
      };
    };
  }
}

interface GoogleDocsView {
  setIncludeFolders: (include: boolean) => GoogleDocsView;
  setSelectFolderEnabled: (enable: boolean) => GoogleDocsView;
  setMimeTypes: (mimeTypes: string) => GoogleDocsView;
}

interface GooglePickerBuilder {
  addView: (view: GoogleDocsView | string) => GooglePickerBuilder;
  setOAuthToken: (token: string) => GooglePickerBuilder;
  setCallback: (cb: (data: GooglePickerResponse) => void) => GooglePickerBuilder;
  setOrigin: (origin: string) => GooglePickerBuilder;
  setTitle: (title: string) => GooglePickerBuilder;
  build: () => { setVisible: (visible: boolean) => void };
}

interface GooglePickerResponse {
  action: string;
  docs?: Array<{
    id: string;
    name: string;
    mimeType: string;
  }>;
}

function ensurePickerLoaded(): Promise<void> {
  return new Promise((resolve, reject) => {
    if (window.google?.picker) {
      resolve();
      return;
    }
    if (!window.gapi) {
      reject(new Error('Google Picker script has not finished loading yet.'));
      return;
    }
    window.gapi.load('picker', () => {
      if (window.google?.picker) {
        resolve();
      } else {
        reject(new Error('Google Picker failed to initialize.'));
      }
    });
  });
}

export async function pickDriveFolderWithGooglePicker(
  accessToken: string
): Promise<DriveFolder | null> {
  await ensurePickerLoaded();
  const pickerApi = window.google!.picker!;

  const pickerOrigin =
    window.location.ancestorOrigins && window.location.ancestorOrigins.length > 0
      ? window.location.ancestorOrigins[window.location.ancestorOrigins.length - 1]
      : window.location.origin;

  return new Promise((resolve) => {
    const folderView = new pickerApi.DocsView(pickerApi.ViewId.FOLDERS)
      .setIncludeFolders(true)
      .setSelectFolderEnabled(true);

    const picker = new pickerApi.PickerBuilder()
      .setTitle('Choose a Google Drive folder')
      .addView(folderView)
      .setOAuthToken(accessToken)
      .setOrigin(pickerOrigin)
      .setCallback((data: GooglePickerResponse) => {
        if (data.action === pickerApi.Action.PICKED && data.docs && data.docs.length > 0) {
          const picked = data.docs[0];
          resolve({ id: picked.id, name: picked.name });
        } else if (data.action === pickerApi.Action.CANCEL) {
          resolve(null);
        }
      })
      .build();

    picker.setVisible(true);
  });
}
