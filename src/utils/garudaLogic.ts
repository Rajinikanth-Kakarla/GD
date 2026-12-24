import type {
  CommunityPost,
  DashboardTabId,
  PlatformRole,
  Project,
  ProjectStatus,
  RewardItem,
  RoleType,
  ToolCategory,
  ToolItem,
  WorkSubmissionStatus,
} from '../types/domain';

export function calculateOpenSlotCount(project: Project): number {
  return Object.values(project.openSlots || {}).reduce((sum, count) => sum + Math.max(0, count), 0);
}

export function collectAllProjectRoles(projects: Project[]): string[] {
  const seen = new Set<string>();
  const ordered: string[] = [];
  for (const project of projects) {
    for (const role of Object.keys(project.openSlots || {})) {
      const clean = role.trim();
      if (clean && !seen.has(clean)) {
        seen.add(clean);
        ordered.push(clean);
      }
    }
  }
  return ordered;
}

export function upsertProjectRoleSlot(
  openSlots: Record<string, number>,
  roleName: string,
  count: number,
): Record<string, number> {
  const cleanRole = roleName.trim().slice(0, 40);
  if (!cleanRole) return { ...openSlots };
  return {
    ...openSlots,
    [cleanRole]: Math.max(0, Math.min(50, Math.round(Number(count) || 0))),
  };
}

export function removeProjectRoleSlot(
  openSlots: Record<string, number>,
  roleName: string,
): Record<string, number> {
  const next = { ...openSlots };
  delete next[roleName];
  return next;
}

export function filterProjects(
  projects: Project[],
  roleFilter: 'ALL' | RoleType,
  statusFilter: 'ALL' | ProjectStatus,
  query: string,
): Project[] {
  const q = query.trim().toLowerCase();
  return projects.filter((project) => {
    if (statusFilter !== 'ALL' && project.status !== statusFilter) return false;
    if (roleFilter !== 'ALL' && (project.openSlots[roleFilter] ?? 0) <= 0) return false;
    if (q) {
      const rolesText = Object.keys(project.openSlots || {}).join(' ');
      const hay = `${project.title} ${project.shortDesc} ${project.domain} ${project.techStack.join(' ')} ${rolesText} ${project.headName || ''}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });
}

export function extractCommunityTopics(posts: CommunityPost[]): string[] {
  const counts = new Map<string, number>();
  for (const post of posts) {
    const tag = post.topicTag?.trim();
    if (!tag) continue;
    counts.set(tag, (counts.get(tag) ?? 0) + 1);
  }
  return Array.from(counts.entries())
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .map(([topic]) => topic);
}

export function filterCommunityPosts(posts: CommunityPost[], query: string): CommunityPost[] {
  const q = query.trim().toLowerCase();
  if (!q) return posts;
  return posts.filter((post) => {
    const hay = `${post.topicTag} ${post.title} ${post.body} ${post.authorName}`.toLowerCase();
    return hay.includes(q);
  });
}

export function filterTools(
  tools: ToolItem[],
  category: ToolCategory,
  query: string,
): ToolItem[] {
  const q = query.trim().toLowerCase();
  return tools.filter((tool) => {
    if (tool.category !== category) return false;
    if (tool.status !== 'PRODUCTION_READY') return false;
    if (q) {
      const hay = `${tool.name} ${tool.description} ${tool.authorName} ${tool.version}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });
}

export function resolvePlatformRole(params: {
  isAuthenticated: boolean;
  isAdmin: boolean;
  isProjectHead: boolean;
}): PlatformRole {
  if (!params.isAuthenticated) return 'GUEST';
  if (params.isAdmin) return 'ADMIN';
  if (params.isProjectHead) return 'PROJECT_HEAD';
  return 'MEMBER';
}

export function getPlatformRoleLabel(role: PlatformRole): string {
  switch (role) {
    case 'ADMIN':
      return 'Admin';
    case 'PROJECT_HEAD':
      return 'Project Head';
    case 'MEMBER':
      return 'Contributor';
    case 'GUEST':
    default:
      return 'Guest';
  }
}

export interface TabAccessInfo {
  id: DashboardTabId;
  label: string;
  section: 'workspace' | 'collaboration' | 'leadership';
  allowed: boolean;
  lockReason?: string;
}

export function getDashboardTabAccess(params: {
  role: PlatformRole;
  hasAssignments: boolean;
  hasMeetingsOrHeadAccess: boolean;
}): TabAccessInfo[] {
  const { role, hasAssignments, hasMeetingsOrHeadAccess } = params;
  if (role === 'GUEST') {
    return [
      {
        id: 'overview',
        label: 'Overview',
        section: 'workspace',
        allowed: true,
      },
    ];
  }

  const isHeadOrAdmin = role === 'PROJECT_HEAD' || role === 'ADMIN';
  const isAdmin = role === 'ADMIN';

  const tabs: TabAccessInfo[] = [
    {
      id: 'overview',
      label: 'Overview',
      section: 'workspace',
      allowed: true,
    },
    {
      id: 'submissions',
      label: 'Submit Work',
      section: 'workspace',
      allowed: true,
    },
    {
      id: 'working',
      label: 'Active Projects',
      section: 'workspace',
      allowed: hasAssignments || isHeadOrAdmin,
      lockReason: 'Join a project squad to unlock active tracking',
    },
    {
      id: 'worked',
      label: 'Completed Work',
      section: 'workspace',
      allowed: true,
    },
    {
      id: 'ledger',
      label: 'Points Ledger',
      section: 'workspace',
      allowed: true,
    },
    {
      id: 'profile',
      label: 'Profile',
      section: 'workspace',
      allowed: true,
    },
    {
      id: 'chat',
      label: 'Squad Chat',
      section: 'collaboration',
      allowed: hasAssignments || isHeadOrAdmin,
      lockReason: 'Join a project squad to unlock chat',
    },
    {
      id: 'video',
      label: 'Meetings & Calls',
      section: 'collaboration',
      allowed: hasAssignments || hasMeetingsOrHeadAccess || isHeadOrAdmin,
      lockReason: 'No active squad or meeting invite yet',
    },
  ];

  if (isHeadOrAdmin) {
    tabs.push({
      id: 'head-review',
      label: 'Head Review',
      section: 'leadership',
      allowed: true,
    });
  }

  if (isAdmin) {
    tabs.push({
      id: 'admin',
      label: 'Admin Console',
      section: 'leadership',
      allowed: true,
    });
  }

  return tabs;
}

export function getTopNavItemsForRole(role: PlatformRole): Array<{ to: string; label: string }> {
  if (role === 'GUEST') {
    return [
      { to: '/projects', label: 'Projects' },
      { to: '/community', label: 'Community' },
      { to: '/tools', label: 'Tools' },
    ];
  }
  if (role === 'MEMBER') {
    return [
      { to: '/projects', label: 'Projects' },
      { to: '/community', label: 'Community' },
      { to: '/dashboard', label: 'Dashboard' },
      { to: '/store', label: 'Rewards' },
    ];
  }
  // PROJECT_HEAD and ADMIN get full platform access (max 5 concise links per Top Bar Contract)
  return [
    { to: '/projects', label: 'Projects' },
    { to: '/community', label: 'Community' },
    { to: '/dashboard', label: 'Dashboard' },
    { to: '/studio', label: 'Workspace' },
    { to: '/store', label: 'Rewards' },
  ];
}

export function normalizeSubmissionStatus(status: WorkSubmissionStatus):
  | 'SUBMITTED_TO_HEAD'
  | 'CHANGES_REQUESTED_BY_HEAD'
  | 'SUBMITTED_TO_ADMIN'
  | 'CHANGES_REQUESTED_BY_ADMIN'
  | 'APPROVED_AWARDED' {
  switch (status) {
    case 'SUBMITTED':
      return 'SUBMITTED_TO_HEAD';
    case 'REVIEWED':
      return 'SUBMITTED_TO_ADMIN';
    case 'CHANGES_REQUESTED':
      return 'CHANGES_REQUESTED_BY_HEAD';
    default:
      return status;
  }
}

export function getSubmissionStatusLabel(status: WorkSubmissionStatus): string {
  switch (normalizeSubmissionStatus(status)) {
    case 'SUBMITTED_TO_HEAD':
      return 'With Project Head';
    case 'CHANGES_REQUESTED_BY_HEAD':
      return 'Head requested changes';
    case 'SUBMITTED_TO_ADMIN':
      return 'With Admin for points';
    case 'CHANGES_REQUESTED_BY_ADMIN':
      return 'Admin returned';
    case 'APPROVED_AWARDED':
      return 'Approved & awarded';
  }
}

export function canTransitionSubmission(
  current: WorkSubmissionStatus,
  next: WorkSubmissionStatus,
  actorRole: PlatformRole,
): boolean {
  const from = normalizeSubmissionStatus(current);
  const to = normalizeSubmissionStatus(next);

  if (actorRole === 'ADMIN') {
    if (from === 'APPROVED_AWARDED') return false;
    return [
      'SUBMITTED_TO_ADMIN',
      'CHANGES_REQUESTED_BY_ADMIN',
      'CHANGES_REQUESTED_BY_HEAD',
      'APPROVED_AWARDED',
    ].includes(to);
  }

  if (actorRole === 'PROJECT_HEAD') {
    if (from !== 'SUBMITTED_TO_HEAD' && from !== 'CHANGES_REQUESTED_BY_ADMIN') return false;
    return to === 'SUBMITTED_TO_ADMIN' || to === 'CHANGES_REQUESTED_BY_HEAD';
  }

  return false;
}

export function parseEmailList(raw: string): string[] {
  const parts = raw
    .split(/[\s,;]+/)
    .map((e) => e.trim().toLowerCase())
    .filter(Boolean);
  const unique = new Set<string>();
  const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
  for (const part of parts) {
    if (emailRegex.test(part)) unique.add(part);
    if (unique.size >= 50) break;
  }
  return Array.from(unique);
}

export function canRedeemReward(item: RewardItem, userBalance: number): {
  allowed: boolean;
  reason?: string;
} {
  if (!item.isActive) return { allowed: false, reason: 'Unavailable' };
  if (item.stock <= 0) return { allowed: false, reason: 'Out of stock' };
  if (userBalance < item.pointCost) {
    const diff = item.pointCost - userBalance;
    return { allowed: false, reason: `Need ${diff.toLocaleString()} more pts` };
  }
  return { allowed: true };
}

export function computeNextBalance(currentBalance: number, delta: number): number {
  const next = currentBalance + delta;
  if (!Number.isFinite(next) || next < 0) {
    throw new Error('Balance cannot drop below zero.');
  }
  return Math.round(next);
}

export function toggleUpvoteList(upvotedBy: string[], userId: string): {
  upvotedBy: string[];
  upvotes: number;
  added: boolean;
} {
  const exists = upvotedBy.includes(userId);
  const next = exists ? upvotedBy.filter((id) => id !== userId) : [...upvotedBy, userId];
  return { upvotedBy: next, upvotes: next.length, added: !exists };
}

export function computeProgressStatus(progressPct: number): {
  clamped: number;
  status: 'WORKING' | 'COMPLETED';
} {
  const clamped = Math.max(0, Math.min(100, Math.round(progressPct)));
  return {
    clamped,
    status: clamped >= 100 ? 'COMPLETED' : 'WORKING',
  };
}

export function sanitizeLaunchUrl(url: string): string | null {
  const trimmed = url.trim();
  if (!trimmed) return null;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.toString();
    }
    return null;
  } catch {
    return null;
  }
}

export function sanitizeGithubUrl(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'https:') return null;
    const host = parsed.hostname.toLowerCase();
    if (host !== 'github.com' && host !== 'www.github.com') return null;
    const segments = parsed.pathname.split('/').filter(Boolean);
    if (segments.length < 2) return null;
    const owner = segments[0];
    const repo = segments[1].replace(/\.git$/i, '');
    if (!/^[a-zA-Z0-9._-]+$/.test(owner) || !/^[a-zA-Z0-9._-]+$/.test(repo)) {
      return null;
    }
    const rest = segments.slice(2).join('/');
    return `https://github.com/${owner}/${repo}${rest ? `/${rest}` : ''}${parsed.search}`;
  } catch {
    return null;
  }
}

export function formatGithubRepoLabel(url: string): string {
  const safe = sanitizeGithubUrl(url);
  if (!safe) return url;
  try {
    const parsed = new URL(safe);
    const segments = parsed.pathname.split('/').filter(Boolean);
    if (segments.length >= 2) {
      return `${segments[0]}/${segments[1]}`;
    }
    return parsed.pathname.replace(/^\//, '');
  } catch {
    return url;
  }
}

export function buildJitsiRoomUrl(projectId: string, roomCode?: string): string {
  const safeId = projectId.replace(/[^a-zA-Z0-9_-]/g, '');
  const safeCode = roomCode ? `-${roomCode.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 12)}` : '';
  return `https://meet.jit.si/GarudaDynamics-${safeId || 'General'}${safeCode}`;
}

export function getInitials(name: string): string {
  const cleaned = name.trim();
  if (!cleaned) return 'GD';
  const parts = cleaned.split(/\s+/).filter(Boolean);
  return parts
    .map((p) => p[0] ?? '')
    .join('')
    .slice(0, 2)
    .toUpperCase();
}

export function formatShortDate(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return date.toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
}

export function formatTimeShort(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleTimeString('en-US', {
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function formatDateTimeShort(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return date.toLocaleString('en-US', {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}
