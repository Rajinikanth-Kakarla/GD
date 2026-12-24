import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildJitsiRoomUrl,
  calculateOpenSlotCount,
  canRedeemReward,
  canTransitionSubmission,
  collectAllProjectRoles,
  computeNextBalance,
  computeProgressStatus,
  extractCommunityTopics,
  filterCommunityPosts,
  filterProjects,
  filterTools,
  formatGithubRepoLabel,
  getDashboardTabAccess,
  getInitials,
  getSubmissionStatusLabel,
  getTopNavItemsForRole,
  parseEmailList,
  removeProjectRoleSlot,
  resolvePlatformRole,
  sanitizeGithubUrl,
  sanitizeLaunchUrl,
  toggleUpvoteList,
  upsertProjectRoleSlot,
} from './garudaLogic';
import { gradeAssessmentOnServer, getPublicQuestionsForRole } from '../../server/assessmentBank';
import type { CommunityPost, Project, RewardItem, ToolItem } from '../types/domain';

const sampleProjects: Project[] = [
  {
    projectId: 'PRJ-AERO',
    title: 'AeroMesh Telemetry Core',
    shortDesc: 'Distributed edge telemetry collector',
    domain: 'Cloud',
    techStack: ['TypeScript', 'Docker'],
    status: 'OPEN',
    pointBounty: 600,
    totalSlots: 6,
    openSlots: { SWE: 2, 'UI/UX': 1, DevOps: 0, PM: 1, 'ML Engineer': 2 },
    createdBy: 'Garuda Core',
    updatedAt: '2026-12-20T00:00:00.000Z',
  },
  {
    projectId: 'PRJ-ZERO',
    title: 'ZeroTrust Audit Console',
    shortDesc: 'Security posture console',
    domain: 'Security',
    techStack: ['React', 'Go'],
    status: 'ACTIVE',
    pointBounty: 800,
    totalSlots: 4,
    openSlots: { SWE: 0, 'UI/UX': 0, DevOps: 1, PM: 0 },
    createdBy: 'Garuda Core',
    updatedAt: '2026-12-21T00:00:00.000Z',
  },
];

test('calculateOpenSlotCount sums positive slots including custom roles', () => {
  assert.equal(calculateOpenSlotCount(sampleProjects[0]), 6);
  assert.equal(calculateOpenSlotCount(sampleProjects[1]), 1);
});

test('upsertProjectRoleSlot and removeProjectRoleSlot manage dynamic roles', () => {
  const withCustom = upsertProjectRoleSlot({ SWE: 2 }, 'Embedded Lead', 3);
  assert.deepEqual(withCustom, { SWE: 2, 'Embedded Lead': 3 });
  const updated = upsertProjectRoleSlot(withCustom, 'Embedded Lead', 1);
  assert.equal(updated['Embedded Lead'], 1);
  const removed = removeProjectRoleSlot(updated, 'Embedded Lead');
  assert.equal('Embedded Lead' in removed, false);
  assert.deepEqual(collectAllProjectRoles(sampleProjects), ['SWE', 'UI/UX', 'DevOps', 'PM', 'ML Engineer']);
});

test('filterProjects filters by custom role, status, and search query', () => {
  assert.equal(filterProjects(sampleProjects, 'DevOps', 'ALL', '').length, 1);
  assert.equal(filterProjects(sampleProjects, 'ML Engineer', 'OPEN', '').length, 1);
  assert.equal(filterProjects(sampleProjects, 'ALL', 'OPEN', '').length, 1);
  assert.equal(filterProjects(sampleProjects, 'ALL', 'ALL', 'docker').length, 1);
  assert.equal(filterProjects(sampleProjects, 'SWE', 'ACTIVE', '').length, 0);
});

test('extractCommunityTopics and filterCommunityPosts search dynamically without fixed topics', () => {
  const posts: CommunityPost[] = [
    {
      postId: 'P1',
      authorId: 'u1',
      authorName: 'Arjun',
      topicTag: 'Rust Async',
      title: 'Zero-copy telemetry pipeline',
      body: 'Sharing benchmark notes',
      upvotes: 3,
      upvotedBy: [],
      replies: [],
      createdAt: '2026-12-20T00:00:00.000Z',
    },
    {
      postId: 'P2',
      authorId: 'u2',
      authorName: 'Meera',
      topicTag: 'CAD Modeling',
      title: 'Wing rib extrusion settings',
      body: 'Bevel dimensions for CNC milling',
      upvotes: 1,
      upvotedBy: [],
      replies: [],
      createdAt: '2026-12-21T00:00:00.000Z',
    },
    {
      postId: 'P3',
      authorId: 'u3',
      authorName: 'Rohan',
      topicTag: 'Rust Async',
      title: 'Channel backpressure',
      body: 'Bounded queues with tokio',
      upvotes: 0,
      upvotedBy: [],
      replies: [],
      createdAt: '2026-12-22T00:00:00.000Z',
    },
  ];
  assert.deepEqual(extractCommunityTopics(posts), ['Rust Async', 'CAD Modeling']);
  assert.equal(filterCommunityPosts(posts, 'rust').length, 2);
  assert.equal(filterCommunityPosts(posts, 'cnc').length, 1);
  assert.equal(filterCommunityPosts(posts, 'meera').length, 1);
  assert.equal(filterCommunityPosts(posts, '').length, 3);
});

test('resolvePlatformRole, tab access gating, and nav items enforce RBAC', () => {
  assert.equal(
    resolvePlatformRole({ isAuthenticated: false, isAdmin: false, isProjectHead: false }),
    'GUEST',
  );
  assert.equal(
    resolvePlatformRole({ isAuthenticated: true, isAdmin: false, isProjectHead: false }),
    'MEMBER',
  );
  assert.equal(
    resolvePlatformRole({ isAuthenticated: true, isAdmin: false, isProjectHead: true }),
    'PROJECT_HEAD',
  );
  assert.equal(
    resolvePlatformRole({ isAuthenticated: true, isAdmin: true, isProjectHead: false }),
    'ADMIN',
  );

  const guestTabs = getDashboardTabAccess({
    role: 'GUEST',
    hasAssignments: false,
    hasMeetingsOrHeadAccess: false,
  });
  assert.deepEqual(guestTabs.map((t) => t.id), ['overview']);

  const memberNoSquad = getDashboardTabAccess({
    role: 'MEMBER',
    hasAssignments: false,
    hasMeetingsOrHeadAccess: false,
  });
  const byId = Object.fromEntries(memberNoSquad.map((t) => [t.id, t.allowed]));
  assert.equal(byId.submissions, true);
  assert.equal(byId.chat, false);
  assert.equal('head-review' in byId, false);
  assert.equal('admin' in byId, false);

  const headTabs = getDashboardTabAccess({
    role: 'PROJECT_HEAD',
    hasAssignments: false,
    hasMeetingsOrHeadAccess: true,
  });
  const headById = Object.fromEntries(headTabs.map((t) => [t.id, t.allowed]));
  assert.equal(headById['head-review'], true);
  assert.equal(headById.video, true);
  assert.equal('admin' in headById, false);

  const adminTabs = getDashboardTabAccess({
    role: 'ADMIN',
    hasAssignments: false,
    hasMeetingsOrHeadAccess: true,
  });
  assert.equal(adminTabs.every((t) => t.allowed), true);
  assert.equal(adminTabs.some((t) => t.id === 'admin'), true);

  assert.equal(getTopNavItemsForRole('GUEST').length, 3);
  assert.equal(getTopNavItemsForRole('ADMIN').length, 5);
});

test('hierarchical submission transitions require Project Head before Admin award', () => {
  assert.equal(
    canTransitionSubmission('SUBMITTED_TO_HEAD', 'SUBMITTED_TO_ADMIN', 'PROJECT_HEAD'),
    true,
  );
  assert.equal(
    canTransitionSubmission('SUBMITTED_TO_HEAD', 'APPROVED_AWARDED', 'PROJECT_HEAD'),
    false,
  );
  assert.equal(
    canTransitionSubmission('SUBMITTED_TO_ADMIN', 'APPROVED_AWARDED', 'ADMIN'),
    true,
  );
  assert.equal(
    canTransitionSubmission('APPROVED_AWARDED', 'CHANGES_REQUESTED_BY_ADMIN', 'ADMIN'),
    false,
  );
  assert.equal(
    canTransitionSubmission('SUBMITTED_TO_HEAD', 'SUBMITTED_TO_ADMIN', 'MEMBER'),
    false,
  );
  assert.equal(getSubmissionStatusLabel('SUBMITTED_TO_ADMIN'), 'With Admin for points');
});

test('parseEmailList extracts valid unique emails and drops invalid strings', () => {
  assert.deepEqual(
    parseEmailList('Alice@Example.com, bob@test.io; not-an-email, alice@example.com'),
    ['alice@example.com', 'bob@test.io'],
  );
});

test('filterTools excludes IN_REVIEW tools and filters by category', () => {
  const tools: ToolItem[] = [
    {
      toolId: 'T1',
      name: 'PR Auditor',
      category: 'OFFICIAL',
      description: 'Checks bundle hygiene',
      authorName: 'Core',
      authorId: 'u1',
      version: '1.0.0',
      status: 'PRODUCTION_READY',
      launchUrl: 'https://example.com',
      submittedAt: '2026-12-01T00:00:00.000Z',
    },
    {
      toolId: 'T2',
      name: 'Pending Plugin',
      category: 'COMMUNITY',
      description: 'Under review',
      authorName: 'Dev',
      authorId: 'u2',
      version: '0.1.0',
      status: 'IN_REVIEW',
      launchUrl: 'https://example.com',
      submittedAt: '2026-12-02T00:00:00.000Z',
    },
  ];
  assert.equal(filterTools(tools, 'OFFICIAL', '').length, 1);
  assert.equal(filterTools(tools, 'COMMUNITY', '').length, 0);
});

test('canRedeemReward enforces active status, stock, and balance', () => {
  const item: RewardItem = {
    itemId: 'R1',
    name: 'Keyboard',
    category: 'Hardware',
    description: 'Mechanical keyboard',
    pointCost: 500,
    stock: 2,
    iconKey: 'keyboard',
    isActive: true,
  };
  assert.equal(canRedeemReward(item, 600).allowed, true);
  assert.equal(canRedeemReward(item, 400).allowed, false);
  assert.match(canRedeemReward(item, 400).reason ?? '', /100 more pts/);
  assert.equal(canRedeemReward({ ...item, stock: 0 }, 1000).allowed, false);
  assert.equal(canRedeemReward({ ...item, isActive: false }, 1000).allowed, false);
});

test('computeNextBalance credits and guards against negative balances', () => {
  assert.equal(computeNextBalance(500, 150), 650);
  assert.equal(computeNextBalance(500, -500), 0);
  assert.throws(() => computeNextBalance(100, -200));
});

test('toggleUpvoteList toggles membership cleanly', () => {
  const first = toggleUpvoteList(['u1'], 'u2');
  assert.equal(first.added, true);
  assert.equal(first.upvotes, 2);
  const second = toggleUpvoteList(first.upvotedBy, 'u2');
  assert.equal(second.added, false);
  assert.equal(second.upvotes, 1);
});

test('computeProgressStatus clamps bounds and marks completion at 100%', () => {
  assert.deepEqual(computeProgressStatus(120), { clamped: 100, status: 'COMPLETED' });
  assert.deepEqual(computeProgressStatus(-10), { clamped: 0, status: 'WORKING' });
  assert.deepEqual(computeProgressStatus(55), { clamped: 55, status: 'WORKING' });
});

test('sanitizeLaunchUrl blocks javascript and data URLs', () => {
  assert.equal(sanitizeLaunchUrl('javascript:alert(1)'), null);
  assert.equal(sanitizeLaunchUrl('data:text/html,<script>alert(1)</script>'), null);
  assert.equal(sanitizeLaunchUrl('https://github.com/garuda'), 'https://github.com/garuda');
});

test('sanitizeGithubUrl accepts only https github.com owner/repo links', () => {
  assert.equal(
    sanitizeGithubUrl('https://github.com/garuda-dynamics/core-api'),
    'https://github.com/garuda-dynamics/core-api',
  );
  assert.equal(
    sanitizeGithubUrl('https://www.github.com/garuda-dynamics/core-api.git'),
    'https://github.com/garuda-dynamics/core-api',
  );
  assert.equal(
    sanitizeGithubUrl('https://github.com/garuda-dynamics/core-api/pull/42'),
    'https://github.com/garuda-dynamics/core-api/pull/42',
  );
  assert.equal(sanitizeGithubUrl('http://github.com/owner/repo'), null);
  assert.equal(sanitizeGithubUrl('https://gitlab.com/owner/repo'), null);
  assert.equal(sanitizeGithubUrl('https://github.com/only-owner'), null);
  assert.equal(sanitizeGithubUrl('javascript:alert(1)'), null);
  assert.equal(
    formatGithubRepoLabel('https://github.com/garuda-dynamics/core-api/pull/42'),
    'garuda-dynamics/core-api',
  );
});

test('buildJitsiRoomUrl strips unsafe characters and supports custom room codes', () => {
  assert.equal(buildJitsiRoomUrl('PRJ-AERO/../../x'), 'https://meet.jit.si/GarudaDynamics-PRJ-AEROx');
  assert.equal(
    buildJitsiRoomUrl('PRJ-AERO', 'sync-01!'),
    'https://meet.jit.si/GarudaDynamics-PRJ-AERO-sync-01',
  );
  assert.equal(getInitials('Ananya Rao'), 'AR');
  assert.equal(getInitials(''), 'GD');
});

test('server assessment supports core and custom roles and grades strictly at 70% threshold', () => {
  const publicQs = getPublicQuestionsForRole('PRJ-AERO', 'SWE');
  assert.ok(publicQs.length >= 4);
  for (const q of publicQs) {
    assert.equal('correctIndex' in q, false);
  }
  const customQs = getPublicQuestionsForRole('PRJ-AERO', 'ML Engineer');
  assert.ok(customQs.length >= 4);
  const passResult = gradeAssessmentOnServer('SWE', {
    'Q-SWE-01': 1,
    'Q-SWE-02': 1,
    'Q-SWE-03': 2,
    'Q-SWE-04': 0,
  });
  assert.equal(passResult.scorePct, 75);
  assert.equal(passResult.passed, true);

  const failResult = gradeAssessmentOnServer('SWE', {
    'Q-SWE-01': 0,
    'Q-SWE-02': 0,
    'Q-SWE-03': 0,
    'Q-SWE-04': 0,
  });
  assert.equal(failResult.scorePct, 0);
  assert.equal(failResult.passed, false);
});
