import { getDriveAccessToken } from '../lib/firebase';
import type { StudioProject } from '../types/studio';

export interface DriveFileSummary {
  id: string;
  name: string;
  modifiedTime?: string;
}

function requireToken(): string {
  const token = getDriveAccessToken();
  if (!token) {
    throw new Error('Sign in with Google again to connect Google Drive.');
  }
  return token;
}

export async function saveProjectToDrive(
  project: StudioProject,
  content: string,
  mimeType: string,
  fileName: string,
): Promise<{ id: string; name: string }> {
  const token = requireToken();
  const metadata = {
    name: fileName,
    mimeType,
    description: `Karsa Studio project (${project.kind})`,
  };

  const boundary = `karsa_${Date.now()}`;
  const body =
    `--${boundary}\r\n` +
    `Content-Type: application/json; charset=UTF-8\r\n\r\n` +
    `${JSON.stringify(metadata)}\r\n` +
    `--${boundary}\r\n` +
    `Content-Type: ${mimeType}; charset=UTF-8\r\n\r\n` +
    `${content}\r\n` +
    `--${boundary}--`;

  const url = project.driveFileId
    ? `https://www.googleapis.com/upload/drive/v3/files/${encodeURIComponent(project.driveFileId)}?uploadType=multipart`
    : 'https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart';

  const res = await fetch(url, {
    method: project.driveFileId ? 'PATCH' : 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': `multipart/related; boundary=${boundary}`,
    },
    body,
  });

  if (res.status === 401) {
    throw new Error('Google Drive session expired. Please sign in again.');
  }
  if (!res.ok) {
    const text = await res.text();
    throw new Error(`Drive upload failed (${res.status}): ${text.slice(0, 120)}`);
  }
  return (await res.json()) as { id: string; name: string };
}

export async function listDriveProjects(): Promise<DriveFileSummary[]> {
  const token = requireToken();
  const q = encodeURIComponent("name contains 'karsa-' and trashed = false");
  const res = await fetch(
    `https://www.googleapis.com/drive/v3/files?q=${q}&fields=files(id,name,modifiedTime)&pageSize=20`,
    { headers: { Authorization: `Bearer ${token}` } },
  );
  if (res.status === 401) {
    throw new Error('Google Drive session expired. Please sign in again.');
  }
  if (!res.ok) {
    throw new Error(`Could not list Drive files (${res.status}).`);
  }
  const data = (await res.json()) as { files?: DriveFileSummary[] };
  return data.files ?? [];
}

export async function deleteDriveFile(fileId: string): Promise<void> {
  const token = requireToken();
  const res = await fetch(`https://www.googleapis.com/drive/v3/files/${encodeURIComponent(fileId)}`, {
    method: 'DELETE',
    headers: { Authorization: `Bearer ${token}` },
  });
  if (!res.ok && res.status !== 204) {
    throw new Error(`Could not delete Drive file (${res.status}).`);
  }
}
