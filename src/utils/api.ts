import type {
  AppDatabaseState,
  ClientUser,
  EmailTemplate,
  Folder,
} from '../types';
import {
  assignContactsToFoldersDocs,
  bulkDeleteContactsDocs,
  bulkImportContactsDocs,
  createContactDoc,
  createFolderDoc,
  createTemplateDoc,
  deleteContactDoc,
  deleteFolderDoc,
  deleteTemplateDoc,
  getCachedWorkspaceData,
  updateContactDoc,
  updateFolderDoc,
  updateTemplateDoc,
} from './firestoreDb';

async function request<T>(url: string, options?: RequestInit): Promise<T> {
  const { headers: customHeaders, ...restOptions } = options ?? {};
  const res = await fetch(url, {
    ...restOptions,
    headers: {
      'Content-Type': 'application/json',
      ...(customHeaders ?? {}),
    },
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(
      typeof data?.error === 'string'
        ? data.error
        : `Error de servidor (${res.status})`,
    );
  }
  return data as T;
}

export const api = {
  getState: () => request<AppDatabaseState>('/api/state'),

  // Users (Persisted in Cloud Firestore)
  createUser: (payload: Partial<ClientUser>) => createContactDoc(payload),
  updateUser: (id: string, payload: Partial<ClientUser>) =>
    updateContactDoc(id, payload),
  deleteUser: (id: string) => deleteContactDoc(id),
  bulkImportUsers: (
    rows: Array<Partial<ClientUser>>,
    folderIds: string[] | null,
  ) => bulkImportContactsDocs(rows, folderIds),
  assignUsersToFolder: (
    userIds: string[],
    folderIds: string[],
    mode: 'replace' | 'add' = 'replace',
  ) => assignContactsToFoldersDocs(userIds, folderIds, mode),
  bulkDeleteUsers: (userIds: string[]) => bulkDeleteContactsDocs(userIds),

  // Folders (Persisted in Cloud Firestore)
  createFolder: (payload: Partial<Folder>) => createFolderDoc(payload),
  updateFolder: (id: string, payload: Partial<Folder>) =>
    updateFolderDoc(id, payload),
  deleteFolder: (id: string) => deleteFolderDoc(id),

  // Templates (Persisted in Cloud Firestore)
  createTemplate: (payload: Partial<EmailTemplate>) =>
    createTemplateDoc(payload),
  updateTemplate: (id: string, payload: Partial<EmailTemplate>) =>
    updateTemplateDoc(id, payload),
  deleteTemplate: (id: string) => deleteTemplateDoc(id),

  // Dispatch Engine (passes client-side Gmail OAuth Bearer token + live Firestore records)
  startDispatch: (
    payload: {
      userIds: string[];
      folderIds: string[];
      templateId: string;
      includeSubfolders?: boolean;
      senderEmail?: string | null;
    },
    accessToken: string,
  ) => {
    const cached = getCachedWorkspaceData();
    const template =
      cached.templates.find((t) => t.id === payload.templateId) ?? null;
    return request<{ campaignId: string; totalQueued: number }>(
      '/api/dispatch/start',
      {
        method: 'POST',
        headers: { Authorization: `Bearer ${accessToken}` },
        body: JSON.stringify({
          ...payload,
          users: cached.users,
          folders: cached.folders,
          template,
        }),
      },
    );
  },
  retryJobs: (
    jobIds: string[] | undefined,
    accessToken: string,
    senderEmail?: string | null,
  ) => {
    const cached = getCachedWorkspaceData();
    return request<{ retriedCount: number }>('/api/dispatch/retry', {
      method: 'POST',
      headers: { Authorization: `Bearer ${accessToken}` },
      body: JSON.stringify({
        jobIds,
        senderEmail,
        users: cached.users,
        folders: cached.folders,
        templates: cached.templates,
      }),
    });
  },
  pauseDispatch: () =>
    request<{ ok: boolean }>('/api/dispatch/pause', { method: 'POST' }),
  resumeDispatch: (accessToken: string, senderEmail?: string | null) =>
    request<{ ok: boolean }>('/api/dispatch/resume', {
      method: 'POST',
      headers: { Authorization: `Bearer ${accessToken}` },
      body: JSON.stringify({ senderEmail }),
    }),
  cancelDispatch: () =>
    request<{ ok: boolean }>('/api/dispatch/cancel', { method: 'POST' }),
  disconnectGmailServer: () =>
    request<{ ok: boolean }>('/api/dispatch/disconnect', { method: 'POST' }),
  sendTestGmail: (
    payload: {
      to: string;
      subject: string;
      body: string;
      senderEmail?: string | null;
    },
    accessToken: string,
  ) =>
    request<{ ok: boolean; messageId: string }>('/api/gmail/test-send', {
      method: 'POST',
      headers: { Authorization: `Bearer ${accessToken}` },
      body: JSON.stringify(payload),
    }),
  confirmTransit: (jobId: string, outcome: 'entregado' | 'error') =>
    request('/api/dispatch/confirm-transit', {
      method: 'POST',
      body: JSON.stringify({ jobId, outcome }),
    }),
};
