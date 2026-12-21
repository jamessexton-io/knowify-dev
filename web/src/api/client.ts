import { initializeApp, getApps } from 'firebase/app';
import { getAuth, GoogleAuthProvider, signInWithPopup, signOut } from 'firebase/auth';
import type {
  ActivityEntry,
  AtlasSnapshot,
  EdgeRelation,
  KnowledgeEdge,
  KnowledgeNode,
  ReadingStatus,
  ScanCandidate,
  ScanSession,
  ViewCommand,
} from '../state/types.ts';

const API_BASE = import.meta.env.VITE_API_BASE || '/api';

export interface SessionCredentials {
  email: string;
  displayName: string;
  idToken?: string;
}

const firebaseConfig = {
  apiKey: import.meta.env.VITE_FIREBASE_API_KEY,
  authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN,
  projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID,
  appId: import.meta.env.VITE_FIREBASE_APP_ID,
};

export function isFirebaseAuthConfigured(): boolean {
  return Boolean(firebaseConfig.apiKey && firebaseConfig.projectId);
}

export async function signInWithGoogleFirebase(): Promise<SessionCredentials | null> {
  if (!isFirebaseAuthConfigured()) return null;
  if (getApps().length === 0) {
    initializeApp(firebaseConfig);
  }
  const auth = getAuth();
  const res = await signInWithPopup(auth, new GoogleAuthProvider());
  const idToken = await res.user.getIdToken();
  return {
    email: res.user.email ?? 'user@knowify.dev',
    displayName: res.user.displayName ?? 'James',
    idToken,
  };
}

export async function signOutFirebase(): Promise<void> {
  if (!isFirebaseAuthConfigured() || getApps().length === 0) return;
  await signOut(getAuth());
}

export class KnowifyApiClient {
  constructor(private creds: SessionCredentials) {}

  setCredentials(creds: SessionCredentials): void {
    this.creds = creds;
  }

  private authHeaders(extra?: Record<string, string>): Record<string, string> {
    const h: Record<string, string> = {
      'x-dev-email': this.creds.email,
      'x-dev-name': this.creds.displayName,
      ...extra,
    };
    if (this.creds.idToken) {
      h['Authorization'] = `Bearer ${this.creds.idToken}`;
    }
    return h;
  }

  private async request<T>(path: string, init?: RequestInit): Promise<T> {
    const res = await fetch(`${API_BASE}${path}`, {
      ...init,
      headers: this.authHeaders(init?.headers as Record<string, string> | undefined),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new Error((data as { error?: string }).error || `Request failed (${res.status})`);
    }
    return data as T;
  }

  getAtlas(): Promise<AtlasSnapshot> {
    return this.request<AtlasSnapshot>('/atlas');
  }

  createNode(payload: Partial<KnowledgeNode> & { type: KnowledgeNode['type']; title: string }): Promise<{
    node: KnowledgeNode;
    activity: ActivityEntry;
  }> {
    return this.request('/nodes', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
  }

  updateNode(id: string, patch: Partial<KnowledgeNode>): Promise<{ node: KnowledgeNode; activity: ActivityEntry }> {
    return this.request(`/nodes/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(patch),
    });
  }

  deleteNode(id: string): Promise<{ deletedId: string; activity: ActivityEntry }> {
    return this.request(`/nodes/${encodeURIComponent(id)}`, { method: 'DELETE' });
  }

  createEdge(sourceId: string, targetId: string, relation: EdgeRelation): Promise<{
    edge: KnowledgeEdge;
    activity: ActivityEntry;
  }> {
    return this.request('/edges', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ sourceId, targetId, relation }),
    });
  }

  deleteEdge(id: string): Promise<{ deletedId: string; activity: ActivityEntry }> {
    return this.request(`/edges/${encodeURIComponent(id)}`, { method: 'DELETE' });
  }

  undo(activityId?: string): Promise<{ undone: ActivityEntry; snapshot: AtlasSnapshot }> {
    return this.request('/undo', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ activityId }),
    });
  }

  async scanMedia(file: File, shelfLabel: string): Promise<{
    session: ScanSession;
    engine: string;
    note?: string;
  }> {
    const fd = new FormData();
    fd.append('file', file);
    if (shelfLabel.trim()) fd.append('shelfLabel', shelfLabel.trim());
    return this.request('/capture/scan', { method: 'POST', body: fd });
  }

  scanBatchText(text: string, shelfLabel: string): Promise<{ session: ScanSession; engine: string }> {
    return this.request('/capture/batch', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text, shelfLabel }),
    });
  }

  commitScan(
    scanId: string,
    candidates: ScanCandidate[],
    defaultStatus: ReadingStatus,
    shelfLabel?: string
  ): Promise<{ createdNodeIds: string[]; activity: ActivityEntry; snapshot: AtlasSnapshot }> {
    return this.request(`/capture/commit/${encodeURIComponent(scanId)}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ candidates, defaultStatus, shelfLabel }),
    });
  }

  async askKnowify(params: { text?: string; audioBlob?: Blob }): Promise<{
    reply: string;
    transcript?: string;
    viewCommand?: ViewCommand;
    mutatedNodeIds: string[];
    activityId?: string;
    engine: string;
    snapshot?: AtlasSnapshot;
  }> {
    if (params.audioBlob) {
      const fd = new FormData();
      fd.append('audio', params.audioBlob, 'voice.webm');
      if (params.text) fd.append('text', params.text);
      return this.request('/ask', { method: 'POST', body: fd });
    }
    return this.request('/ask', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text: params.text }),
    });
  }
}
