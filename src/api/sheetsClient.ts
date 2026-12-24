import type { User } from 'firebase/auth';
import type { UserProfile } from '../types/domain';
import type {
  CommunityPost,
  PostReply,
  Project,
  ProjectStatus,
  RewardItem,
  ToolCategory,
  ToolItem,
  ToolStatus,
} from '../types/domain';

/**
 * Google Apps Script Web App client for Garuda Dynamics.
 * Always sends POST with Content-Type: text/plain;charset=utf-8 to avoid CORS preflight failures.
 */

export interface SheetsApiResponse<T = unknown> {
  ok: boolean;
  data: T | null;
  error: string | null;
}

export interface SheetsBootstrapData {
  projects: Project[];
  posts: CommunityPost[];
  store: RewardItem[];
  tools: ToolItem[];
}

export function getSheetsApiUrl(): string {
  const envUrl = (import.meta.env?.VITE_API_URL as string | undefined)?.trim();
  return envUrl || '';
}

export function isSheetsBackendConfigured(): boolean {
  const url = getSheetsApiUrl();
  return Boolean(url && url.startsWith('https://'));
}

function safeJsonParse<T>(raw: unknown, fallback: T): T {
  if (typeof raw !== 'string' || !raw.trim()) return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

const VALID_PROJECT_STATUSES: ProjectStatus[] = ['OPEN', 'ACTIVE', 'COMPLETED'];
const VALID_ICONS: RewardItem['iconKey'][] = ['keyboard', 'package', 'cloud', 'book', 'award', 'monitor'];
const VALID_TOOL_CATEGORIES: ToolCategory[] = ['OFFICIAL', 'COMMUNITY'];
const VALID_TOOL_STATUSES: ToolStatus[] = ['PRODUCTION_READY', 'IN_REVIEW'];

export function mapSheetProject(row: Record<string, unknown>): Project | null {
  const projectId = String(row.project_id ?? '').trim();
  const title = String(row.title ?? '').trim();
  if (!projectId || !title) return null;

  const rawStatus = String(row.status ?? 'OPEN').toUpperCase() as ProjectStatus;
  const parsedSlots = safeJsonParse<Record<string, number>>(row.open_slots_json, {});
  const openSlots: Record<string, number> = {};
  for (const [k, v] of Object.entries(parsedSlots)) {
    const cleanKey = k.trim();
    if (cleanKey) openSlots[cleanKey] = Math.max(0, Number(v ?? 0));
  }

  return {
    projectId,
    title,
    shortDesc: String(row.short_desc ?? ''),
    domain: String(row.domain ?? 'General'),
    techStack: String(row.tech_stack_csv ?? '')
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean),
    status: VALID_PROJECT_STATUSES.includes(rawStatus) ? rawStatus : 'OPEN',
    pointBounty: Math.max(0, Number(row.point_bounty ?? 0)),
    totalSlots: Math.max(1, Number(row.total_slots ?? 1)),
    openSlots,
    createdBy: String(row.created_by ?? 'sheets'),
    updatedAt: String(row.updated_at ?? new Date().toISOString()),
    ...(row.github_repo_url ? { githubRepoUrl: String(row.github_repo_url).trim() } : {}),
    ...(row.head_email ? { headEmail: String(row.head_email).trim().toLowerCase() } : {}),
    ...(row.head_name ? { headName: String(row.head_name).trim() } : {}),
  };
}

export function mapSheetPost(row: Record<string, unknown>): CommunityPost | null {
  const postId = String(row.post_id ?? '').trim();
  const title = String(row.title ?? '').trim();
  if (!postId || !title) return null;

  const rawTag = String(row.topic_tag ?? 'General').trim() || 'General';
  const rawReplies = safeJsonParse<Array<Record<string, unknown>>>(row.replies_json, []);
  const replies: PostReply[] = Array.isArray(rawReplies)
    ? rawReplies.map((r, i) => ({
        replyId: String(r.reply_id ?? r.replyId ?? `RPL-${i}`),
        authorName: String(r.author_name ?? r.authorName ?? 'Contributor'),
        text: String(r.text ?? ''),
        createdAt: String(r.created_at ?? r.createdAt ?? ''),
      }))
    : [];

  const upvotedBy = String(row.upvoted_by_csv ?? '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);

  return {
    postId,
    authorId: String(row.author_id ?? ''),
    authorName: String(row.author_name ?? 'Contributor'),
    topicTag: rawTag,
    title,
    body: String(row.body ?? ''),
    upvotes: Math.max(0, Number(row.upvotes ?? upvotedBy.length)),
    upvotedBy,
    replies,
    createdAt: String(row.created_at ?? ''),
    ...(row.github_repo_url ? { githubRepoUrl: String(row.github_repo_url).trim() } : {}),
  };
}

export function mapSheetRewardItem(row: Record<string, unknown>): RewardItem | null {
  const itemId = String(row.item_id ?? '').trim();
  const name = String(row.name ?? '').trim();
  if (!itemId || !name) return null;

  const rawIcon = String(row.image_icon ?? 'package').toLowerCase() as RewardItem['iconKey'];
  const isActive = String(row.is_active ?? 'TRUE').toUpperCase() !== 'FALSE';

  return {
    itemId,
    name,
    category: String(row.category ?? 'General'),
    description: String(row.description ?? ''),
    pointCost: Math.max(0, Number(row.point_cost ?? 0)),
    stock: Math.max(0, Number(row.stock ?? 0)),
    iconKey: VALID_ICONS.includes(rawIcon) ? rawIcon : 'package',
    isActive,
  };
}

export function mapSheetTool(row: Record<string, unknown>): ToolItem | null {
  const toolId = String(row.tool_id ?? '').trim();
  const name = String(row.name ?? '').trim();
  if (!toolId || !name) return null;

  const rawCat = String(row.category ?? 'COMMUNITY').toUpperCase() as ToolCategory;
  const rawStatus = String(row.status ?? 'PRODUCTION_READY').toUpperCase() as ToolStatus;

  return {
    toolId,
    name,
    category: VALID_TOOL_CATEGORIES.includes(rawCat) ? rawCat : 'COMMUNITY',
    description: String(row.description ?? ''),
    authorName: String(row.author_name ?? 'Contributor'),
    authorId: '',
    version: String(row.version ?? '1.0.0'),
    status: VALID_TOOL_STATUSES.includes(rawStatus) ? rawStatus : 'IN_REVIEW',
    launchUrl: String(row.launch_url ?? ''),
    submittedAt: String(row.submitted_at ?? ''),
  };
}

export async function callSheetsAction<T = unknown>(
  action: string,
  data: Record<string, unknown> = {},
  token?: string | null,
): Promise<SheetsApiResponse<T>> {
  const apiUrl = getSheetsApiUrl();
  if (!apiUrl) {
    return {
      ok: false,
      data: null,
      error: 'VITE_API_URL is not configured.',
    };
  }

  try {
    const response = await fetch(apiUrl, {
      method: 'POST',
      headers: {
        'Content-Type': 'text/plain;charset=utf-8',
      },
      body: JSON.stringify({
        action,
        token: token ?? null,
        data,
      }),
    });

    if (!response.ok) {
      return {
        ok: false,
        data: null,
        error: `Apps Script HTTP error ${response.status}`,
      };
    }

    const json = (await response.json()) as SheetsApiResponse<T>;
    return json;
  } catch (err) {
    return {
      ok: false,
      data: null,
      error: err instanceof Error ? err.message : 'Network error calling Apps Script backend.',
    };
  }
}

export async function fetchSheetsBootstrap(): Promise<SheetsBootstrapData | null> {
  if (!isSheetsBackendConfigured()) return null;
  const res = await callSheetsAction<{
    projects?: Array<Record<string, unknown>>;
    posts?: Array<Record<string, unknown>>;
    store?: Array<Record<string, unknown>>;
    tools?: Array<Record<string, unknown>>;
  }>('GET_BOOTSTRAP');

  if (!res.ok || !res.data) return null;

  return {
    projects: (res.data.projects ?? [])
      .map(mapSheetProject)
      .filter((p): p is Project => p !== null),
    posts: (res.data.posts ?? [])
      .map(mapSheetPost)
      .filter((p): p is CommunityPost => p !== null),
    store: (res.data.store ?? [])
      .map(mapSheetRewardItem)
      .filter((r): r is RewardItem => r !== null),
    tools: (res.data.tools ?? [])
      .map(mapSheetTool)
      .filter((t): t is ToolItem => t !== null),
  };
}


/**
 * Firebase-authenticated mirror writes to Google Sheets.
 * Firebase remains the source of truth; Sheets is a reporting copy.
 * The Firebase ID token is sent over HTTPS for server-side verification
 * and is never persisted in the spreadsheet.
 */
async function callFirebaseSheetsAction<T = unknown>(
  action: string,
  data: Record<string, unknown>,
  firebaseUser: User,
): Promise<T | null> {
  const apiUrl = getSheetsApiUrl();
  if (!apiUrl || !apiUrl.startsWith('https://')) return null;

  const firebaseIdToken = await firebaseUser.getIdToken();
  const response = await fetch(apiUrl, {
    method: 'POST',
    headers: {
      'Content-Type': 'text/plain;charset=utf-8',
    },
    body: JSON.stringify({
      action,
      firebaseIdToken,
      data,
    }),
  });

  if (!response.ok) {
    throw new Error(`Google Sheets sync HTTP error: ${response.status}`);
  }

  const result = (await response.json()) as SheetsApiResponse<T>;
  if (!result.ok) {
    throw new Error(result.error || 'Google Sheets sync failed.');
  }
  return result.data;
}

export async function syncFirebaseUserToSheets(
  firebaseUser: User,
  profile: UserProfile,
): Promise<void> {
  await callFirebaseSheetsAction('FIREBASE_SYNC_USER', { profile }, firebaseUser);
}

export async function logFirebaseLoginToSheets(firebaseUser: User): Promise<void> {
  await callFirebaseSheetsAction('FIREBASE_LOGIN', {}, firebaseUser);
}

export type FirebaseMirrorCollection =
  | 'projects'
  | 'assignments'
  | 'reward_ledger'
  | 'work_submissions'
  | 'posts'
  | 'chat_messages'
  | 'meetings'
  | 'tools';

export async function syncFirestoreRecordToSheets(
  firebaseUser: User,
  collection: FirebaseMirrorCollection,
  documentId: string,
  record: Record<string, unknown>,
): Promise<void> {
  await callFirebaseSheetsAction(
    'FIRESTORE_UPSERT',
    {
      collection,
      documentId,
      actorUid: firebaseUser.uid,
      record,
    },
    firebaseUser,
  );
}
