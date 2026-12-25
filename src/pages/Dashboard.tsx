import { useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import {
  Send,
  CheckCircle2,
  Star,
  MessageSquare,
  Receipt,
  GitBranch,
  ExternalLink,
  Lock,
  LayoutDashboard,
  FolderGit2,
  Archive,
  Video,
  UserCheck,
  Shield,
  User,
  Calendar,
  UserPlus,
  Plus,
  Trash2,
  Award,
  ArrowRight,
  X,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { VideoRoom } from '../components/VideoRoom';
import { GoogleSignInButton } from '../components/GoogleSignInButton';
import { AdminAssessmentManager } from '../components/AdminAssessmentManager';
import { ProjectHeadWorkflow } from '../components/ProjectHeadWorkflow';
import engineersMonochromeReview from '../assets/images/engineers_monochrome_review_1798092309882.jpg';
import {
  formatDateTimeShort,
  formatGithubRepoLabel,
  formatShortDate,
  formatTimeShort,
  getDashboardTabAccess,
  getPlatformRoleLabel,
  getSubmissionStatusLabel,
  normalizeSubmissionStatus,
  removeProjectRoleSlot,
  sanitizeGithubUrl,
  sanitizeLaunchUrl,
  upsertProjectRoleSlot,
} from '../utils/garudaLogic';
import type { DashboardTabId, Project, ProjectStatus } from '../types/domain';

const TAB_ICONS: Record<DashboardTabId, React.ComponentType<{ className?: string }>> = {
  overview: LayoutDashboard,
  submissions: GitBranch,
  working: FolderGit2,
  worked: Archive,
  ledger: Receipt,
  chat: MessageSquare,
  video: Video,
  'head-review': UserCheck,
  admin: Shield,
  profile: User,
};

function defaultDateTimeValue(): string {
  const next = new Date(Date.now() + 60 * 60 * 1000);
  next.setMinutes(0, 0, 0);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${next.getFullYear()}-${pad(next.getMonth() + 1)}-${pad(next.getDate())}T${pad(next.getHours())}:${pad(next.getMinutes())}`;
}

export function Dashboard() {
  const {
    user,
    isAuthenticated,
    isAdmin,
    isSigningIn,
    signInGoogle,
    platformRole,
    projects,
    headProjects,
    allUsers,
    assignments,
    teamAssignments,
    ledger,
    chatMessages,
    meetings,
    workSubmissions,
    updateAssignmentProgress,
    submitAssignmentGithub,
    submitWork,
    reviewWorkAsHead,
    awardWorkAsAdmin,
    returnWorkAsAdmin,
    adminUpdateProject,
    inviteToProjectChat,
    createMeeting,
    sendChatMessage,
    updateProfile,
    pushToast,
  } = useApp();

  const emailLower = user.email?.toLowerCase() || '';
  const isHeadOrAdmin = platformRole === 'PROJECT_HEAD' || platformRole === 'ADMIN';

  const accessibleChannels = useMemo(() => {
    const map = new Map<string, { projectId: string; title: string; subtitle: string }>();
    for (const p of headProjects) {
      map.set(p.projectId, {
        projectId: p.projectId,
        title: p.title,
        subtitle: isAdmin ? 'Admin access' : 'Project Head',
      });
    }
    for (const asn of assignments) {
      if (!map.has(asn.projectId)) {
        const p = projects.find((item) => item.projectId === asn.projectId);
        map.set(asn.projectId, {
          projectId: asn.projectId,
          title: p?.title || asn.projectId,
          subtitle: `${asn.roleType} squad`,
        });
      }
    }
    for (const p of projects) {
      if (
        !map.has(p.projectId) &&
        (p.invitedEmails || []).map((e) => e.toLowerCase()).includes(emailLower)
      ) {
        map.set(p.projectId, {
          projectId: p.projectId,
          title: p.title,
          subtitle: 'Invited member',
        });
      }
    }
    return Array.from(map.values());
  }, [assignments, emailLower, headProjects, isAdmin, projects]);

  const tabItems = useMemo(
    () =>
      getDashboardTabAccess({
        role: platformRole,
        hasAssignments: assignments.length > 0 || accessibleChannels.length > 0,
        hasMeetingsOrHeadAccess: meetings.length > 0 || headProjects.length > 0,
      }),
    [accessibleChannels.length, assignments.length, headProjects.length, meetings.length, platformRole],
  );

  const tabMap = useMemo(() => {
    const map = new Map<DashboardTabId, (typeof tabItems)[number]>();
    for (const item of tabItems) map.set(item.id, item);
    return map;
  }, [tabItems]);

  const [searchParams, setSearchParams] = useSearchParams();
  const urlTab = searchParams.get('tab') as DashboardTabId | null;
  const [tab, setTab] = useState<DashboardTabId>(
    urlTab && tabMap.has(urlTab) && tabMap.get(urlTab)?.allowed ? urlTab : 'overview',
  );

  useEffect(() => {
    if (!urlTab) return;
    const info = tabMap.get(urlTab);
    if (info && info.allowed && urlTab !== tab) {
      setTab(urlTab);
    } else if (info && !info.allowed && tab !== 'overview') {
      setTab('overview');
    }
  }, [urlTab, tab, tabMap]);

  const handleTabChange = (next: DashboardTabId) => {
    const info = tabMap.get(next);
    if (!info || !info.allowed) {
      pushToast(info?.lockReason || 'Access restricted for your role.', 'info');
      return;
    }
    setTab(next);
    setSearchParams({ tab: next }, { replace: true });
  };

  // Submissions form
  const [subProjectId, setSubProjectId] = useState('');
  const [subTitle, setSubTitle] = useState('');
  const [subRepoUrl, setSubRepoUrl] = useState('');
  const [subBranchOrPr, setSubBranchOrPr] = useState('');
  const [subSummary, setSubSummary] = useState('');
  const [submittingWork, setSubmittingWork] = useState(false);

  // Per-assignment inline GitHub drafts
  const [asnRepoDrafts, setAsnRepoDrafts] = useState<Record<string, string>>({});
  const [asnNoteDrafts, setAsnNoteDrafts] = useState<Record<string, string>>({});

  // Chat state + inline invite + inline meeting drop
  const [selectedChannel, setSelectedChannel] = useState<string>('');
  const [chatDraft, setChatDraft] = useState('');
  const [inviteOpen, setInviteOpen] = useState(false);
  const [chatInviteEmails, setChatInviteEmails] = useState('');
  const [meetOpen, setMeetOpen] = useState(false);
  const [chatMeetTitle, setChatMeetTitle] = useState('');
  const [chatMeetUrl, setChatMeetUrl] = useState('');
  const [chatMeetWhen, setChatMeetWhen] = useState(defaultDateTimeValue);
  const [chatMeetEmails, setChatMeetEmails] = useState('');

  // Head review state
  const [headNoteDrafts, setHeadNoteDrafts] = useState<Record<string, string>>({});
  const [headQueueFilter, setHeadQueueFilter] = useState<'PENDING' | 'ALL'>('PENDING');
  const [headInviteEmails, setHeadInviteEmails] = useState<Record<string, string>>({});

  // Admin state
  const [adminPointsDraft, setAdminPointsDraft] = useState<Record<string, string>>({});
  const [adminNoteDraft, setAdminNoteDraft] = useState<Record<string, string>>({});
  const [adminQueueFilter, setAdminQueueFilter] = useState<'PENDING' | 'ALL'>('PENDING');
  const [projectDrafts, setProjectDrafts] = useState<
    Record<
      string,
      { headName: string; headEmail: string; status: ProjectStatus; openSlots: Record<string, number> }
    >
  >({});
  const [newRoleDraft, setNewRoleDraft] = useState<Record<string, string>>({});
  const [newRoleSlotDraft, setNewRoleSlotDraft] = useState<Record<string, string>>({});

  // Profile editor state
  const [profileName, setProfileName] = useState(user.name);
  const [profileRole, setProfileRole] = useState(user.roleTitle);
  const [profileSkills, setProfileSkills] = useState(user.skills.join(', '));

  useEffect(() => {
    setProfileName(isAuthenticated ? user.name : '');
    setProfileRole(isAuthenticated ? user.roleTitle : '');
    setProfileSkills(user.skills.join(', '));
  }, [isAuthenticated, user.name, user.roleTitle, user.skills]);

  const working = useMemo(
    () => assignments.filter((a) => a.status === 'WORKING'),
    [assignments],
  );
  const worked = useMemo(
    () => assignments.filter((a) => a.status === 'COMPLETED'),
    [assignments],
  );

  // Submission pipeline counts
  const pipelineCounts = useMemo(() => {
    let atHead = 0;
    let atAdmin = 0;
    let returned = 0;
    let awarded = 0;
    for (const w of workSubmissions) {
      const s = normalizeSubmissionStatus(w.status);
      if (s === 'SUBMITTED_TO_HEAD' || s === 'CHANGES_REQUESTED_BY_HEAD') atHead += 1;
      else if (s === 'SUBMITTED_TO_ADMIN') atAdmin += 1;
      else if (s === 'CHANGES_REQUESTED_BY_ADMIN') returned += 1;
      else if (s === 'APPROVED_AWARDED') awarded += 1;
    }
    return { atHead, atAdmin, returned, awarded };
  }, [workSubmissions]);

  const activeChannelId = selectedChannel || accessibleChannels[0]?.projectId || '';
  const channelMessages = useMemo(
    () => chatMessages.filter((m) => m.projectId === activeChannelId),
    [chatMessages, activeChannelId],
  );
  const canManageActiveChannel =
    isAdmin || headProjects.some((p) => p.projectId === activeChannelId);

  const headReviewList = useMemo(() => {
    const headProjectIds = new Set(headProjects.map((p) => p.projectId));
    const scoped = isAdmin
      ? workSubmissions
      : workSubmissions.filter(
          (w) =>
            headProjectIds.has(w.projectId) ||
            (w.projectHeadEmail && w.projectHeadEmail.toLowerCase() === emailLower),
        );
    if (headQueueFilter === 'ALL') return scoped;
    return scoped.filter((w) => {
      const s = normalizeSubmissionStatus(w.status);
      return s === 'SUBMITTED_TO_HEAD' || s === 'CHANGES_REQUESTED_BY_ADMIN';
    });
  }, [emailLower, headProjects, headQueueFilter, isAdmin, workSubmissions]);

  const adminReviewList = useMemo(() => {
    if (adminQueueFilter === 'ALL') return workSubmissions;
    return workSubmissions.filter((w) => normalizeSubmissionStatus(w.status) === 'SUBMITTED_TO_ADMIN');
  }, [adminQueueFilter, workSubmissions]);

  const getProjectDraft = (project: Project) =>
    projectDrafts[project.projectId] ?? {
      headName: project.headName || '',
      headEmail: project.headEmail || '',
      status: project.status,
      openSlots: { ...(project.openSlots || {}) },
    };

  const handleWorkSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const safeUrl = sanitizeGithubUrl(subRepoUrl);
    if (!safeUrl) {
      pushToast('Enter a valid https://github.com/owner/repo URL.', 'error');
      return;
    }
    const matchedProject = projects.find((p) => p.projectId === subProjectId);
    const resolvedTitle =
      matchedProject?.title || subTitle.trim() || formatGithubRepoLabel(safeUrl);
    setSubmittingWork(true);
    try {
      const ok = await submitWork({
        projectId: matchedProject?.projectId || '',
        projectTitle: resolvedTitle,
        githubRepoUrl: safeUrl,
        branchOrPr: subBranchOrPr,
        summary: subSummary,
      });
      if (ok) {
        setSubProjectId('');
        setSubTitle('');
        setSubRepoUrl('');
        setSubBranchOrPr('');
        setSubSummary('');
      }
    } finally {
      setSubmittingWork(false);
    }
  };

  const handleAssignmentRepoSave = async (
    assignmentId: string,
    existingUrl?: string,
    existingNote?: string,
  ) => {
    const repoUrl = asnRepoDrafts[assignmentId] ?? existingUrl ?? '';
    const notes = asnNoteDrafts[assignmentId] ?? existingNote ?? '';
    const ok = await submitAssignmentGithub(assignmentId, repoUrl, notes);
    if (ok) {
      setAsnRepoDrafts((prev) => ({ ...prev, [assignmentId]: '' }));
      setAsnNoteDrafts((prev) => ({ ...prev, [assignmentId]: '' }));
    }
  };

  const handleChatSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeChannelId || !chatDraft.trim()) return;
    await sendChatMessage(activeChannelId, chatDraft);
    setChatDraft('');
  };

  const handleChatInvite = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeChannelId || !chatInviteEmails.trim()) return;
    const count = await inviteToProjectChat(activeChannelId, chatInviteEmails);
    if (count > 0) {
      setChatInviteEmails('');
      setInviteOpen(false);
    }
  };

  const handleChatMeetingCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeChannelId || !chatMeetTitle.trim()) return;
    const created = await createMeeting({
      projectId: activeChannelId,
      title: chatMeetTitle,
      meetingUrl: chatMeetUrl,
      scheduledFor: chatMeetWhen ? new Date(chatMeetWhen).toISOString() : new Date().toISOString(),
      agenda: '',
      rawEmails: chatMeetEmails,
      shareInChat: true,
    });
    if (created) {
      setChatMeetTitle('');
      setChatMeetUrl('');
      setChatMeetEmails('');
      setChatMeetWhen(defaultDateTimeValue());
      setMeetOpen(false);
    }
  };

  const handleProfileSave = async (e: React.FormEvent) => {
    e.preventDefault();
    await updateProfile({
      name: profileName,
      roleTitle: profileRole,
      skills: profileSkills.split(',').map((s) => s.trim()).filter(Boolean),
    });
  };

  const renderSidebarGroup = (
    title: string,
    section: 'workspace' | 'collaboration' | 'leadership',
  ) => {
    const items = tabItems.filter((item) => item.section === section);
    if (items.length === 0) return null;
    return (
      <div key={section} className="space-y-1">
        <p className="px-3 pb-1 text-[10px] font-mono uppercase tracking-[0.18em] text-gd-text-subtle">
          {title}
        </p>
        {items.map((item) => {
          const Icon = TAB_ICONS[item.id];
          const active = tab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              disabled={!item.allowed}
              title={!item.allowed ? item.lockReason : undefined}
              onClick={() => handleTabChange(item.id)}
              className={`w-full flex items-center justify-between gap-2 px-3 py-2 rounded-xl text-[13px] font-medium transition-colors text-left ${
                active
                  ? 'bg-white text-[#080809]'
                  : item.allowed
                    ? 'text-gd-text-secondary hover:text-white hover:bg-gd-surface-hover'
                    : 'text-gd-text-subtle/70 cursor-not-allowed'
              }`}
            >
              <span className="flex items-center gap-2.5 min-w-0">
                <Icon className="w-4 h-4 shrink-0" />
                <span className="truncate">{item.label}</span>
              </span>
              {!item.allowed && <Lock className="w-3 h-3 shrink-0 opacity-60" />}
            </button>
          );
        })}
      </div>
    );
  };

  if (!isAuthenticated) {
    return (
      <section className="max-w-6xl mx-auto py-8 lg:py-16">
        <div className="grid lg:grid-cols-12 gap-10 lg:gap-14 items-stretch">
          <div className="lg:col-span-6 flex flex-col justify-center space-y-6">
            <p className="text-xs font-medium tracking-[0.12em] text-zinc-500">
              Contributor workspace
            </p>
            <h1 className="font-display text-3xl sm:text-5xl font-semibold tracking-[-0.03em] leading-[1.08] text-white [text-wrap:balance]">
              Sign in to access your projects, reviews, and rewards.
            </h1>
            <p className="text-sm sm:text-base text-zinc-400 leading-relaxed max-w-md">
              Your dashboard automatically shows only the sections available to your role once you
              sign in with Google.
            </p>
            <div className="pt-2 flex flex-wrap items-center gap-4">
              <GoogleSignInButton
                onClick={() => void signInGoogle()}
                disabled={isSigningIn}
                label="Sign in with Google"
              />
              <Link
                to="/projects"
                className="inline-flex items-center gap-1.5 text-sm font-medium text-zinc-300 hover:text-white transition-colors"
              >
                <span>Browse projects</span>
                <ArrowRight className="w-4 h-4" />
              </Link>
            </div>
            <div className="pt-6 border-t border-gd-border space-y-2.5 text-xs text-zinc-400">
              <p>Submit GitHub repositories directly to your Project Head for review.</p>
              <p>Join squad chat channels and scheduled calls for assigned projects.</p>
              <p>Track verified point awards and completed engineering work.</p>
            </div>
          </div>

          <div className="lg:col-span-6 rounded-2xl overflow-hidden bg-[#111114] border border-gd-border min-h-[320px] lg:min-h-[480px]">
            <img
              src={engineersMonochromeReview}
              alt="Engineers collaborating inside a minimalist monochrome studio"
              referrerPolicy="no-referrer"
              className="w-full h-full object-cover object-center"
            />
          </div>
        </div>
      </section>
    );
  }

  return (
    <div className="flex flex-col lg:flex-row gap-6 lg:gap-8 min-h-[75vh]">
      {/* Desktop Executive Sidebar */}
      <aside className="hidden lg:flex flex-col w-60 shrink-0 rounded-2xl bg-gd-surface border border-gd-border p-4 h-fit sticky top-24 space-y-6">
        {/* Identity Summary */}
        <div className="pb-4 border-b border-gd-border space-y-3">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-full bg-white text-[#080809] text-xs font-semibold flex items-center justify-center shrink-0">
              {user.avatarInitials}
            </div>
            <div className="min-w-0">
              <p className="text-sm font-semibold text-white truncate">{user.name}</p>
              <p className="text-[11px] font-mono text-gd-text-muted truncate">
                {getPlatformRoleLabel(platformRole)}
              </p>
            </div>
          </div>
          <div className="flex items-center justify-between px-3 py-2 rounded-xl bg-gd-bg border border-gd-border text-xs">
            <span className="text-gd-text-muted">Balance</span>
            <span className="font-mono font-semibold tabular-nums text-white">
              {user.rewardBalance.toLocaleString()} pts
            </span>
          </div>
        </div>

        <nav aria-label="Dashboard sections" className="space-y-5">
          {renderSidebarGroup('Workspace', 'workspace')}
          {renderSidebarGroup('Collaboration', 'collaboration')}
          {renderSidebarGroup('Leadership', 'leadership')}
        </nav>
      </aside>

      {/* Mobile Scrollable Tab Strip */}
      <div className="lg:hidden border-b border-gd-border overflow-x-auto -mx-4 px-4">
        <div className="inline-flex items-center gap-1 pb-2" role="tablist" aria-label="Dashboard sections">
          {tabItems.map((item) => {
            const active = tab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                role="tab"
                disabled={!item.allowed}
                aria-selected={active}
                onClick={() => handleTabChange(item.id)}
                className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full text-xs font-medium whitespace-nowrap shrink-0 transition-colors ${
                  active
                    ? 'bg-white text-[#080809]'
                    : item.allowed
                      ? 'bg-gd-surface border border-gd-border text-gd-text-secondary'
                      : 'bg-gd-surface/40 border border-gd-border text-gd-text-subtle opacity-60 cursor-not-allowed'
                }`}
              >
                {!item.allowed && <Lock className="w-3 h-3" />}
                <span>{item.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Main Workspace Area */}
      <div className="flex-1 min-w-0 space-y-6">
        {/* 0. OVERVIEW (Executive Command Surface) */}
        {tab === 'overview' && (
          <div className="space-y-6">
            <div className="flex flex-wrap items-end justify-between gap-4">
              <div>
                <p className="text-xs font-mono uppercase tracking-[0.18em] text-gd-text-subtle">
                  {getPlatformRoleLabel(platformRole)} workspace
                </p>
                <h1 className="font-display text-3xl sm:text-4xl font-semibold text-white tracking-[-0.03em] mt-1">
                  {isAuthenticated ? `Welcome back, ${user.name.split(' ')[0]}` : 'Command overview'}
                </h1>
              </div>
              {isAuthenticated && (
                <button
                  type="button"
                  onClick={() => handleTabChange('submissions')}
                  className="inline-flex items-center gap-2 h-10 px-5 rounded-full bg-white text-[#080809] text-sm font-medium hover:bg-zinc-200 transition-colors whitespace-nowrap"
                >
                  <GitBranch className="w-4 h-4" />
                  <span>Submit work</span>
                </button>
              )}
            </div>

            {/* 4-Column Tabular KPI Strip */}
            <div className="grid grid-cols-2 xl:grid-cols-4 gap-4">
              {[
                {
                  label: 'Reward balance',
                  value: `${user.rewardBalance.toLocaleString()} pts`,
                  meta: `${ledger.length} ledger entries`,
                },
                {
                  label: 'Active squads',
                  value: working.length,
                  meta: `${worked.length} completed`,
                },
                {
                  label: isAdmin ? 'Awaiting points' : 'In review',
                  value: isAdmin ? pipelineCounts.atAdmin : pipelineCounts.atHead + pipelineCounts.atAdmin,
                  meta: `${pipelineCounts.awarded} awarded`,
                },
                {
                  label: 'Upcoming meetings',
                  value: meetings.length,
                  meta: `${accessibleChannels.length} squad channels`,
                },
              ].map((kpi) => (
                <div
                  key={kpi.label}
                  className="rounded-2xl bg-gd-surface border border-gd-border p-5 space-y-2"
                >
                  <p className="text-xs text-gd-text-muted">{kpi.label}</p>
                  <p className="font-display text-2xl sm:text-3xl font-semibold font-mono tabular-nums text-white">
                    {kpi.value}
                  </p>
                  <p className="text-[11px] font-mono text-gd-text-subtle">{kpi.meta}</p>
                </div>
              ))}
            </div>

            {/* Submission Hierarchy Flow */}
            <div className="rounded-2xl bg-gd-surface border border-gd-border p-6 space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-sm font-semibold text-white">Delivery approval chain</h2>
                <span className="text-xs font-mono text-gd-text-subtle">
                  Contributor → Project Head → Admin → Points
                </span>
              </div>
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
                {[
                  { stage: '01', label: 'With Project Head', count: pipelineCounts.atHead },
                  { stage: '02', label: 'With Admin', count: pipelineCounts.atAdmin },
                  { stage: '03', label: 'Returned for edits', count: pipelineCounts.returned },
                  { stage: '04', label: 'Points awarded', count: pipelineCounts.awarded },
                ].map((s) => (
                  <div
                    key={s.stage}
                    className="rounded-xl bg-gd-bg border border-gd-border p-4 flex flex-col justify-between gap-3"
                  >
                    <div className="flex items-center justify-between text-[11px] font-mono text-gd-text-subtle">
                      <span>{s.stage}</span>
                      <ArrowRight className="w-3 h-3" />
                    </div>
                    <div>
                      <p className="text-2xl font-semibold font-mono tabular-nums text-white">
                        {s.count}
                      </p>
                      <p className="text-xs text-gd-text-muted mt-0.5">{s.label}</p>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* Two-column Command Grid */}
            <div className="grid lg:grid-cols-12 gap-5">
              {/* Left: Active Squads + Recent Submissions */}
              <div className="lg:col-span-7 space-y-5">
                <section className="rounded-2xl bg-gd-surface border border-gd-border p-6 space-y-4">
                  <div className="flex items-center justify-between">
                    <h2 className="text-sm font-semibold text-white">Active squads</h2>
                    <span className="text-xs font-mono tabular-nums text-gd-text-subtle">
                      {working.length}
                    </span>
                  </div>
                  {working.length === 0 ? (
                    <div className="py-6 text-center space-y-2">
                      <p className="text-sm text-gd-text-muted">No active squad assignments yet.</p>
                      <Link
                        to="/projects"
                        className="inline-flex items-center gap-1.5 text-xs font-medium text-white hover:underline"
                      >
                        <span>Browse open projects</span>
                        <ArrowRight className="w-3 h-3" />
                      </Link>
                    </div>
                  ) : (
                    <div className="space-y-4">
                      {working.slice(0, 4).map((asn) => {
                        const project = projects.find((p) => p.projectId === asn.projectId);
                        return (
                          <div key={asn.assignmentId} className="space-y-1.5">
                            <div className="flex items-center justify-between text-xs">
                              <span className="text-white font-medium truncate">
                                {project?.title || asn.projectId}{' '}
                                <span className="text-gd-text-subtle font-mono">· {asn.roleType}</span>
                              </span>
                              <span className="font-mono tabular-nums text-zinc-300">
                                {asn.progressPct}%
                              </span>
                            </div>
                            <div className="h-1.5 rounded-full bg-gd-border overflow-hidden">
                              <div
                                className="h-full bg-white transition-all"
                                style={{ width: `${asn.progressPct}%` }}
                              />
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </section>

                <section className="rounded-2xl bg-gd-surface border border-gd-border p-6 space-y-4">
                  <div className="flex items-center justify-between">
                    <h2 className="text-sm font-semibold text-white">Recent submissions</h2>
                    <span className="text-xs font-mono tabular-nums text-gd-text-subtle">
                      {workSubmissions.length}
                    </span>
                  </div>
                  {workSubmissions.length === 0 ? (
                    <p className="text-sm text-gd-text-muted py-4">
                      No work submitted yet. Submit a GitHub link to send work to your Project Head.
                    </p>
                  ) : (
                    <div className="divide-y divide-gd-border">
                      {workSubmissions.slice(0, 4).map((w) => (
                        <div key={w.submissionId} className="py-3 flex items-center justify-between gap-4">
                          <div className="min-w-0">
                            <p className="text-sm font-medium text-white truncate">{w.projectTitle}</p>
                            <p className="text-xs font-mono text-gd-text-subtle truncate">
                              {formatGithubRepoLabel(w.githubRepoUrl)}
                            </p>
                          </div>
                          <div className="text-right shrink-0">
                            <p className="text-xs font-mono text-zinc-200">
                              {getSubmissionStatusLabel(w.status)}
                            </p>
                            {w.pointsAwarded ? (
                              <p className="text-[11px] font-mono tabular-nums text-white mt-0.5">
                                +{w.pointsAwarded} pts
                              </p>
                            ) : null}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </section>
              </div>

              {/* Right: Upcoming Meetings + Recent Points Ledger */}
              <div className="lg:col-span-5 space-y-5">
                <section className="rounded-2xl bg-gd-surface border border-gd-border p-6 space-y-4">
                  <div className="flex items-center justify-between">
                    <h2 className="text-sm font-semibold text-white">Upcoming meetings</h2>
                    <span className="text-xs font-mono tabular-nums text-gd-text-subtle">
                      {meetings.length}
                    </span>
                  </div>
                  {meetings.length === 0 ? (
                    <p className="text-sm text-gd-text-muted py-4">
                      No meetings scheduled yet.
                    </p>
                  ) : (
                    <div className="divide-y divide-gd-border">
                      {meetings.slice(0, 3).map((m) => (
                        <div key={m.meetingId} className="py-3 flex items-start justify-between gap-3">
                          <div className="min-w-0">
                            <p className="text-sm font-medium text-white truncate">{m.title}</p>
                            <p className="text-xs font-mono text-gd-text-subtle mt-0.5">
                              {formatDateTimeShort(m.scheduledFor)}
                            </p>
                          </div>
                          <a
                            href={m.meetingUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="h-7 px-3 rounded-full border border-gd-border-strong text-[11px] font-medium text-white hover:bg-white hover:text-[#080809] inline-flex items-center transition-colors shrink-0"
                          >
                            Join
                          </a>
                        </div>
                      ))}
                    </div>
                  )}
                </section>

                <section className="rounded-2xl bg-gd-surface border border-gd-border p-6 space-y-4">
                  <div className="flex items-center justify-between">
                    <h2 className="text-sm font-semibold text-white">Recent points ledger</h2>
                    <span className="text-xs font-mono tabular-nums text-gd-text-subtle">
                      {ledger.length}
                    </span>
                  </div>
                  {ledger.length === 0 ? (
                    <p className="text-sm text-gd-text-muted py-4">
                      Points awarded by Admin appear here.
                    </p>
                  ) : (
                    <div className="divide-y divide-gd-border">
                      {ledger.slice(0, 4).map((entry) => (
                        <div key={entry.entryId} className="py-3 flex items-center justify-between gap-3">
                          <div className="min-w-0">
                            <p className="text-xs text-white truncate">{entry.reason}</p>
                            <p className="text-[11px] font-mono text-gd-text-subtle">
                              {formatShortDate(entry.createdAt)}
                            </p>
                          </div>
                          <span className="font-mono text-xs font-semibold tabular-nums text-white shrink-0">
                            {entry.delta >= 0 ? `+${entry.delta}` : entry.delta}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </section>
              </div>
            </div>
          </div>
        )}

        {/* 1. WORK SUBMISSIONS (Member -> Project Head -> Admin -> Points) */}
        {tab === 'submissions' && (
          <div className="space-y-8">
            <form
              onSubmit={(e) => void handleWorkSubmit(e)}
              className="rounded-2xl bg-gd-surface border border-gd-border p-6 sm:p-8 space-y-5"
            >
              <div className="space-y-1">
                <h2 className="text-lg font-semibold text-white inline-flex items-center gap-2">
                  <GitBranch className="w-4 h-4 text-gd-text-secondary" />
                  <span>Submit work to Project Head</span>
                </h2>
                <p className="text-xs text-gd-text-muted">
                  Your submission routes to your Project Head for review, then to the Admin for final
                  verification and point award.
                </p>
              </div>

              <div className="grid sm:grid-cols-2 gap-4">
                <label className="block space-y-1.5">
                  <span className="text-xs font-medium text-gd-text-secondary">
                    GitHub repository URL *
                  </span>
                  <input
                    required
                    type="url"
                    value={subRepoUrl}
                    onChange={(e) => setSubRepoUrl(e.target.value)}
                    placeholder="https://github.com/username/repository"
                    className="w-full px-3.5 py-2.5 text-sm font-mono rounded-lg bg-gd-bg border border-gd-border-strong text-white placeholder:text-gd-text-subtle focus:outline-none focus:border-white"
                  />
                </label>

                <label className="block space-y-1.5">
                  <span className="text-xs font-medium text-gd-text-secondary">
                    Branch or Pull Request (optional)
                  </span>
                  <input
                    type="text"
                    value={subBranchOrPr}
                    onChange={(e) => setSubBranchOrPr(e.target.value)}
                    placeholder="e.g. main, feat/auth-flow, #42"
                    className="w-full px-3.5 py-2.5 text-sm font-mono rounded-lg bg-gd-bg border border-gd-border-strong text-white placeholder:text-gd-text-subtle focus:outline-none focus:border-white"
                  />
                </label>
              </div>

              <div className="grid sm:grid-cols-2 gap-4">
                {projects.length > 0 && (
                  <label className="block space-y-1.5">
                    <span className="text-xs font-medium text-gd-text-secondary">
                      Linked project (routes to Project Head)
                    </span>
                    <select
                      value={subProjectId}
                      onChange={(e) => setSubProjectId(e.target.value)}
                      className="w-full px-3.5 py-2.5 text-sm rounded-lg bg-gd-bg border border-gd-border-strong text-white focus:outline-none focus:border-white"
                    >
                      <option value="">Independent repository</option>
                      {projects.map((p) => (
                        <option key={p.projectId} value={p.projectId}>
                          {p.title}
                          {p.headName ? ` — Head: ${p.headName}` : ''}
                        </option>
                      ))}
                    </select>
                  </label>
                )}

                {!subProjectId && (
                  <label className={`block space-y-1.5 ${projects.length === 0 ? 'sm:col-span-2' : ''}`}>
                    <span className="text-xs font-medium text-gd-text-secondary">
                      Work title (optional)
                    </span>
                    <input
                      type="text"
                      value={subTitle}
                      onChange={(e) => setSubTitle(e.target.value)}
                      placeholder="e.g. Telemetry CLI v1"
                      className="w-full px-3.5 py-2.5 text-sm rounded-lg bg-gd-bg border border-gd-border-strong text-white placeholder:text-gd-text-subtle focus:outline-none focus:border-white"
                    />
                  </label>
                )}
              </div>

              <label className="block space-y-1.5">
                <span className="text-xs font-medium text-gd-text-secondary">Work summary *</span>
                <textarea
                  required
                  rows={3}
                  value={subSummary}
                  onChange={(e) => setSubSummary(e.target.value)}
                  placeholder="Describe what you built, decisions made, and how to test it..."
                  className="w-full px-3.5 py-2.5 text-sm rounded-lg bg-gd-bg border border-gd-border-strong text-white placeholder:text-gd-text-subtle focus:outline-none focus:border-white"
                />
              </label>

              <div className="flex items-center justify-end">
                <button
                  type="submit"
                  disabled={submittingWork || !isAuthenticated}
                  className="inline-flex items-center gap-2 h-10 px-5 rounded-full bg-white text-[#080809] text-sm font-medium hover:bg-zinc-200 disabled:opacity-45 transition-colors"
                >
                  <GitBranch className="w-4 h-4" />
                  <span>{submittingWork ? 'Submitting...' : 'Submit to Project Head'}</span>
                </button>
              </div>
            </form>

            {/* History Table */}
            <section className="space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="text-base font-semibold text-white">Submission history</h2>
                <span className="text-xs font-mono tabular-nums text-gd-text-muted">
                  {workSubmissions.length}
                </span>
              </div>
              <div className="rounded-2xl bg-gd-surface border border-gd-border overflow-hidden">
                {workSubmissions.length === 0 ? (
                  <div className="p-12 text-center text-sm text-gd-text-muted">
                    No repository submissions yet.
                  </div>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-sm text-left">
                      <thead className="border-b border-gd-border text-xs text-gd-text-muted bg-gd-bg/60">
                        <tr>
                          <th className="py-3.5 px-5 font-medium">Project / Work</th>
                          <th className="py-3.5 px-5 font-medium">Repository</th>
                          <th className="py-3.5 px-5 font-medium">Notes</th>
                          <th className="py-3.5 px-5 font-medium">Stage</th>
                          <th className="py-3.5 px-5 font-medium text-right">Points</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-gd-border">
                        {workSubmissions.map((item) => {
                          const safeUrl = sanitizeGithubUrl(item.githubRepoUrl);
                          return (
                            <tr key={item.submissionId} className="hover:bg-gd-surface-hover align-top">
                              <td className="py-4 px-5">
                                <p className="font-medium text-white whitespace-nowrap">
                                  {item.projectTitle}
                                </p>
                                <p className="text-[11px] font-mono text-gd-text-subtle mt-0.5">
                                  {formatShortDate(item.createdAt)}
                                </p>
                              </td>
                              <td className="py-4 px-5 whitespace-nowrap">
                                {safeUrl ? (
                                  <a
                                    href={safeUrl}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="inline-flex items-center gap-1.5 text-xs font-mono text-white hover:underline"
                                  >
                                    <span>{formatGithubRepoLabel(safeUrl)}</span>
                                    <ExternalLink className="w-3 h-3 text-gd-text-muted" />
                                  </a>
                                ) : (
                                  <span className="text-xs text-gd-text-subtle">—</span>
                                )}
                              </td>
                              <td className="py-4 px-5 text-xs text-gd-text-muted max-w-xs space-y-1">
                                <p className="line-clamp-2">{item.summary}</p>
                                {item.headNote && (
                                  <p className="text-zinc-300">Head: {item.headNote}</p>
                                )}
                                {item.adminNote && (
                                  <p className="text-white">Admin: {item.adminNote}</p>
                                )}
                              </td>
                              <td className="py-4 px-5 text-xs font-mono text-zinc-200 whitespace-nowrap">
                                {getSubmissionStatusLabel(item.status)}
                              </td>
                              <td className="py-4 px-5 text-right font-mono tabular-nums text-white whitespace-nowrap">
                                {item.pointsAwarded ? `+${item.pointsAwarded}` : '—'}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </section>
          </div>
        )}

        {/* 2. ACTIVE PROJECTS */}
        {tab === 'working' && (
          <div className="space-y-4">
            {working.length === 0 ? (
              <div className="p-12 rounded-2xl bg-gd-surface border border-gd-border text-center space-y-3">
                <p className="text-base font-medium text-white">No active squad assignments</p>
                <p className="text-sm text-gd-text-muted">
                  Pass a role assessment on the Projects page to join a squad.
                </p>
                <Link
                  to="/projects"
                  className="inline-flex items-center h-10 px-5 text-sm font-medium rounded-full bg-white text-[#080809] hover:bg-zinc-200 transition-colors"
                >
                  Browse projects
                </Link>
              </div>
            ) : (
              working.map((asn) => {
                const project = projects.find((p) => p.projectId === asn.projectId);
                const currentSafeRepo = asn.githubRepoUrl ? sanitizeGithubUrl(asn.githubRepoUrl) : null;
                return (
                  <div
                    key={asn.assignmentId}
                    className="rounded-2xl bg-gd-surface border border-gd-border p-6 space-y-5"
                  >
                    <div className="flex flex-wrap items-start justify-between gap-4">
                      <div>
                        <p className="text-xs text-gd-text-muted">
                          Role: <span className="text-white font-medium">{asn.roleType}</span> · Joined{' '}
                          {formatShortDate(asn.assignedAt)}
                        </p>
                        <h2 className="text-lg font-semibold text-white mt-0.5">
                          {project?.title || asn.projectId}
                        </h2>
                      </div>
                      <span className="font-mono text-lg font-semibold tabular-nums text-white">
                        {asn.progressPct}%
                      </span>
                    </div>

                    <div className="w-full h-1.5 rounded-full bg-gd-border overflow-hidden">
                      <div
                        className="h-full bg-white transition-all"
                        style={{ width: `${asn.progressPct}%` }}
                      />
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-4">
                      <label className="flex items-center gap-3 flex-1 min-w-[200px]">
                        <span className="text-xs text-gd-text-muted">Progress</span>
                        <input
                          type="range"
                          min={0}
                          max={100}
                          step={5}
                          value={asn.progressPct}
                          onChange={(e) =>
                            void updateAssignmentProgress(asn.assignmentId, Number(e.target.value))
                          }
                          className="flex-1 accent-white"
                        />
                      </label>
                      <button
                        type="button"
                        onClick={() => void updateAssignmentProgress(asn.assignmentId, 100)}
                        className="inline-flex items-center gap-1.5 h-9 px-4 text-xs font-medium rounded-full bg-white text-[#080809] hover:bg-zinc-200 transition-colors"
                      >
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        <span>Mark completed</span>
                      </button>
                    </div>

                    <div className="pt-4 border-t border-gd-border space-y-3">
                      <div className="flex items-center justify-between text-xs">
                        <span className="text-gd-text-secondary font-medium">
                          Send GitHub update to Project Head
                        </span>
                        {currentSafeRepo && (
                          <a
                            href={currentSafeRepo}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 font-mono text-white hover:underline"
                          >
                            <span>{formatGithubRepoLabel(currentSafeRepo)}</span>
                            <ExternalLink className="w-3 h-3" />
                          </a>
                        )}
                      </div>
                      <div className="grid sm:grid-cols-12 gap-2.5">
                        <input
                          type="url"
                          value={asnRepoDrafts[asn.assignmentId] ?? asn.githubRepoUrl ?? ''}
                          onChange={(e) =>
                            setAsnRepoDrafts((prev) => ({
                              ...prev,
                              [asn.assignmentId]: e.target.value,
                            }))
                          }
                          placeholder="https://github.com/owner/repo"
                          className="sm:col-span-5 px-3 py-2 text-xs font-mono rounded-lg bg-gd-bg border border-gd-border-strong text-white focus:outline-none focus:border-white"
                        />
                        <input
                          type="text"
                          value={asnNoteDrafts[asn.assignmentId] ?? asn.workNotes ?? ''}
                          onChange={(e) =>
                            setAsnNoteDrafts((prev) => ({
                              ...prev,
                              [asn.assignmentId]: e.target.value,
                            }))
                          }
                          placeholder="Summary of commits / PR..."
                          className="sm:col-span-5 px-3 py-2 text-xs rounded-lg bg-gd-bg border border-gd-border-strong text-white focus:outline-none focus:border-white"
                        />
                        <button
                          type="button"
                          onClick={() =>
                            void handleAssignmentRepoSave(
                              asn.assignmentId,
                              asn.githubRepoUrl,
                              asn.workNotes,
                            )
                          }
                          className="sm:col-span-2 h-9 px-3 rounded-full border border-gd-border-strong text-xs font-medium text-white hover:bg-gd-surface-hover"
                        >
                          Submit
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        )}

        {/* 3. COMPLETED WORK */}
        {tab === 'worked' && (
          <div className="rounded-2xl bg-gd-surface border border-gd-border overflow-hidden">
            {worked.length === 0 ? (
              <div className="p-12 text-center text-sm text-gd-text-muted">
                Completed projects appear here once progress reaches 100%.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-sm text-left">
                  <thead className="border-b border-gd-border text-xs text-gd-text-muted bg-gd-bg/60">
                    <tr>
                      <th className="py-3.5 px-5 font-medium">Project</th>
                      <th className="py-3.5 px-5 font-medium">Role</th>
                      <th className="py-3.5 px-5 font-medium">Repository</th>
                      <th className="py-3.5 px-5 font-medium">Completed</th>
                      <th className="py-3.5 px-5 font-medium text-right">Peer rating</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gd-border">
                    {worked.map((asn) => {
                      const project = projects.find((p) => p.projectId === asn.projectId);
                      const safeUrl = asn.githubRepoUrl ? sanitizeGithubUrl(asn.githubRepoUrl) : null;
                      return (
                        <tr key={asn.assignmentId} className="hover:bg-gd-surface-hover">
                          <td className="py-3.5 px-5 font-medium text-white">
                            {project?.title || asn.projectId}
                          </td>
                          <td className="py-3.5 px-5 text-gd-text-secondary">{asn.roleType}</td>
                          <td className="py-3.5 px-5 font-mono text-xs">
                            {safeUrl ? (
                              <a
                                href={safeUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-1 text-white hover:underline"
                              >
                                <span>{formatGithubRepoLabel(safeUrl)}</span>
                                <ExternalLink className="w-3 h-3" />
                              </a>
                            ) : (
                              '—'
                            )}
                          </td>
                          <td className="py-3.5 px-5 text-gd-text-muted font-mono text-xs">
                            {asn.completedAt ? formatShortDate(asn.completedAt) : '—'}
                          </td>
                          <td className="py-3.5 px-5 text-right font-mono tabular-nums text-white">
                            <span className="inline-flex items-center gap-1 justify-end">
                              <Star className="w-3.5 h-3.5" />
                              {(asn.peerRating || 0).toFixed(1)}
                            </span>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}

        {/* 4. POINTS LEDGER */}
        {tab === 'ledger' && (
          <div className="rounded-2xl bg-gd-surface border border-gd-border overflow-hidden">
            {ledger.length === 0 ? (
              <div className="p-12 text-center space-y-2">
                <Receipt className="w-7 h-7 text-gd-text-subtle mx-auto" />
                <p className="text-sm font-medium text-white">No ledger entries yet</p>
                <p className="text-xs text-gd-text-muted">
                  Points awarded by Admin and redemptions appear here chronologically.
                </p>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-sm text-left">
                  <thead className="border-b border-gd-border text-xs text-gd-text-muted bg-gd-bg/60">
                    <tr>
                      <th className="py-3.5 px-5 font-medium">Date</th>
                      <th className="py-3.5 px-5 font-medium">Description</th>
                      <th className="py-3.5 px-5 font-medium">Reference</th>
                      <th className="py-3.5 px-5 font-medium text-right">Delta</th>
                      <th className="py-3.5 px-5 font-medium text-right">Balance</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gd-border">
                    {ledger.map((entry) => (
                      <tr key={entry.entryId} className="hover:bg-gd-surface-hover">
                        <td className="py-3.5 px-5 text-xs font-mono text-gd-text-muted whitespace-nowrap">
                          {formatShortDate(entry.createdAt)}
                        </td>
                        <td className="py-3.5 px-5 text-white">{entry.reason}</td>
                        <td className="py-3.5 px-5 text-xs font-mono text-gd-text-subtle">
                          {entry.refId}
                        </td>
                        <td className="py-3.5 px-5 text-right font-mono tabular-nums font-semibold text-white whitespace-nowrap">
                          {entry.delta >= 0 ? `+${entry.delta}` : entry.delta}
                        </td>
                        <td className="py-3.5 px-5 text-right font-mono tabular-nums text-gd-text-secondary whitespace-nowrap">
                          {entry.balanceAfter.toLocaleString()}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}

        {/* 5. SQUAD CHAT (with Meeting Invite Cards + Head Invite/Meet controls) */}
        {tab === 'chat' && (
          <div className="grid lg:grid-cols-12 gap-5">
            <div className="lg:col-span-4 rounded-2xl bg-gd-surface border border-gd-border p-4 space-y-2 h-fit">
              <p className="text-xs font-medium text-gd-text-muted px-2 pb-1">Squad channels</p>
              {accessibleChannels.length === 0 ? (
                <p className="text-xs text-gd-text-subtle px-2 py-4">
                  Join or lead a project to access squad channels.
                </p>
              ) : (
                accessibleChannels.map((ch) => {
                  const active = ch.projectId === activeChannelId;
                  return (
                    <button
                      key={ch.projectId}
                      type="button"
                      onClick={() => {
                        setSelectedChannel(ch.projectId);
                        setInviteOpen(false);
                        setMeetOpen(false);
                      }}
                      className={`w-full text-left px-3 py-2.5 rounded-xl text-sm transition-colors ${
                        active
                          ? 'bg-white text-[#080809]'
                          : 'text-gd-text-secondary hover:bg-gd-surface-hover'
                      }`}
                    >
                      <p className="font-medium truncate">{ch.title}</p>
                      <p className={`text-xs mt-0.5 ${active ? 'text-zinc-600' : 'text-gd-text-muted'}`}>
                        {ch.subtitle}
                      </p>
                    </button>
                  );
                })
              )}
            </div>

            <div className="lg:col-span-8 rounded-2xl bg-gd-surface border border-gd-border flex flex-col min-h-[520px] overflow-hidden">
              <div className="px-5 py-3.5 border-b border-gd-border flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-sm font-semibold text-white">
                  <MessageSquare className="w-4 h-4 text-gd-text-secondary" />
                  <span>
                    {accessibleChannels.find((c) => c.projectId === activeChannelId)?.title ||
                      'Select a channel'}
                  </span>
                </div>
                {canManageActiveChannel && activeChannelId && (
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setMeetOpen((open) => !open);
                        setInviteOpen(false);
                      }}
                      className="inline-flex items-center gap-1.5 h-8 px-3 rounded-full border border-gd-border-strong text-xs font-medium text-white hover:bg-white hover:text-[#080809] transition-colors"
                    >
                      <Video className="w-3.5 h-3.5" />
                      <span>Share meeting</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setInviteOpen((open) => !open);
                        setMeetOpen(false);
                      }}
                      className="inline-flex items-center gap-1.5 h-8 px-3 rounded-full border border-gd-border-strong text-xs font-medium text-white hover:bg-white hover:text-[#080809] transition-colors"
                    >
                      <UserPlus className="w-3.5 h-3.5" />
                      <span>Invite</span>
                    </button>
                  </div>
                )}
              </div>

              {/* Inline Invite Form */}
              {inviteOpen && canManageActiveChannel && (
                <form
                  onSubmit={(e) => void handleChatInvite(e)}
                  className="p-4 border-b border-gd-border bg-gd-bg/80 flex flex-wrap items-center gap-2"
                >
                  <input
                    required
                    type="text"
                    value={chatInviteEmails}
                    onChange={(e) => setChatInviteEmails(e.target.value)}
                    placeholder="Invite emails (comma-separated)..."
                    className="flex-1 min-w-[200px] px-3 py-1.5 text-xs font-mono rounded-full bg-gd-surface border border-gd-border-strong text-white focus:outline-none focus:border-white"
                  />
                  <button
                    type="submit"
                    className="h-8 px-4 rounded-full bg-white text-[#080809] text-xs font-semibold"
                  >
                    Send invites
                  </button>
                  <button
                    type="button"
                    onClick={() => setInviteOpen(false)}
                    aria-label="Close invite form"
                    className="p-1 text-gd-text-muted hover:text-white"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </form>
              )}

              {/* Inline Create Meeting Card Form */}
              {meetOpen && canManageActiveChannel && (
                <form
                  onSubmit={(e) => void handleChatMeetingCreate(e)}
                  className="p-4 border-b border-gd-border bg-gd-bg/80 space-y-3"
                >
                  <div className="grid sm:grid-cols-2 gap-2.5">
                    <input
                      required
                      value={chatMeetTitle}
                      onChange={(e) => setChatMeetTitle(e.target.value)}
                      placeholder="Meeting title *"
                      className="px-3 py-1.5 text-xs rounded-lg bg-gd-surface border border-gd-border-strong text-white focus:outline-none focus:border-white"
                    />
                    <input
                      type="datetime-local"
                      value={chatMeetWhen}
                      onChange={(e) => setChatMeetWhen(e.target.value)}
                      className="px-3 py-1.5 text-xs font-mono rounded-lg bg-gd-surface border border-gd-border-strong text-white focus:outline-none focus:border-white"
                    />
                  </div>
                  <div className="grid sm:grid-cols-2 gap-2.5">
                    <input
                      type="url"
                      value={chatMeetUrl}
                      onChange={(e) => setChatMeetUrl(e.target.value)}
                      placeholder="Custom URL (blank auto-creates Jitsi)"
                      className="px-3 py-1.5 text-xs font-mono rounded-lg bg-gd-surface border border-gd-border-strong text-white focus:outline-none focus:border-white"
                    />
                    <input
                      type="text"
                      value={chatMeetEmails}
                      onChange={(e) => setChatMeetEmails(e.target.value)}
                      placeholder="Invite emails (optional)"
                      className="px-3 py-1.5 text-xs font-mono rounded-lg bg-gd-surface border border-gd-border-strong text-white focus:outline-none focus:border-white"
                    />
                  </div>
                  <div className="flex items-center justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => setMeetOpen(false)}
                      className="px-3 py-1.5 text-xs text-gd-text-muted hover:text-white"
                    >
                      Cancel
                    </button>
                    <button
                      type="submit"
                      className="h-8 px-4 rounded-full bg-white text-[#080809] text-xs font-semibold"
                    >
                      Post meeting invite
                    </button>
                  </div>
                </form>
              )}

              {/* Messages */}
              <div className="flex-1 overflow-y-auto p-5 space-y-4">
                {channelMessages.length === 0 ? (
                  <p className="text-sm text-gd-text-subtle text-center py-12">
                    No messages in this channel yet.
                  </p>
                ) : (
                  channelMessages.map((msg) => {
                    const isMeetingCard =
                      msg.messageType === 'MEETING_INVITE' &&
                      msg.meetingUrl &&
                      sanitizeLaunchUrl(msg.meetingUrl);
                    return (
                      <div key={msg.msgId} className="space-y-1">
                        <div className="flex items-baseline gap-2 text-xs">
                          <span className="font-semibold text-white">{msg.senderName}</span>
                          <span className="text-gd-text-muted">{msg.senderRole}</span>
                          <span className="font-mono text-gd-text-subtle">
                            {formatTimeShort(msg.createdAt)}
                          </span>
                        </div>
                        {isMeetingCard ? (
                          <div className="rounded-xl bg-gd-bg border border-gd-border-strong p-4 max-w-md space-y-2.5">
                            <div className="flex items-center gap-2 text-xs font-mono text-zinc-300">
                              <Calendar className="w-3.5 h-3.5" />
                              <span>
                                {msg.scheduledFor
                                  ? formatDateTimeShort(msg.scheduledFor)
                                  : 'Meeting invite'}
                              </span>
                            </div>
                            <p className="text-sm font-semibold text-white">
                              {msg.meetingTitle || 'Squad meeting'}
                            </p>
                            <p className="text-xs text-gd-text-muted">{msg.message}</p>
                            <a
                              href={sanitizeLaunchUrl(msg.meetingUrl!)!}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1.5 h-8 px-4 rounded-full bg-white text-[#080809] text-xs font-semibold hover:bg-zinc-200 transition-colors"
                            >
                              <ExternalLink className="w-3 h-3" />
                              <span>Join meeting</span>
                            </a>
                          </div>
                        ) : (
                          <p className="text-sm text-gd-text-secondary bg-gd-bg border border-gd-border rounded-xl px-4 py-2.5 inline-block max-w-full">
                            {msg.message}
                          </p>
                        )}
                      </div>
                    );
                  })
                )}
              </div>

              <form
                onSubmit={(e) => void handleChatSubmit(e)}
                className="p-4 border-t border-gd-border flex items-center gap-2 bg-gd-bg/60"
              >
                <input
                  type="text"
                  value={chatDraft}
                  onChange={(e) => setChatDraft(e.target.value)}
                  disabled={!activeChannelId}
                  placeholder={activeChannelId ? 'Message your squad...' : 'Join a project first'}
                  aria-label="Squad chat message"
                  className="flex-1 px-3.5 py-2 text-sm rounded-full bg-gd-surface border border-gd-border-strong text-white placeholder:text-gd-text-subtle focus:outline-none focus:border-white disabled:opacity-50"
                />
                <button
                  type="submit"
                  disabled={!activeChannelId || !chatDraft.trim()}
                  className="inline-flex items-center gap-1.5 h-9 px-4 rounded-full bg-white text-[#080809] text-sm font-medium hover:bg-zinc-200 disabled:opacity-45 transition-colors"
                >
                  <Send className="w-3.5 h-3.5" />
                  <span>Send</span>
                </button>
              </form>
            </div>
          </div>
        )}

        {/* 6. MEETINGS & CALLS */}
        {tab === 'video' && <VideoRoom assignments={assignments} projects={projects} />}

        {/* 7. PROJECT HEAD REVIEW CONSOLE */}
        {tab === 'head-review' && isHeadOrAdmin && (
          <div className="space-y-8">
            <div className="flex flex-wrap items-end justify-between gap-4">
              <div>
                <h2 className="text-xl font-semibold text-white">Project Head review queue</h2>
                <p className="text-xs text-gd-text-muted mt-1">
                  Verify contributor work and forward approved items to Admin for point awards.
                </p>
              </div>
              <div className="inline-flex items-center p-1 rounded-full bg-gd-surface border border-gd-border">
                {(['PENDING', 'ALL'] as const).map((mode) => (
                  <button
                    key={mode}
                    type="button"
                    onClick={() => setHeadQueueFilter(mode)}
                    className={`px-3.5 py-1 text-xs font-medium rounded-full transition-colors ${
                      headQueueFilter === mode
                        ? 'bg-white text-[#080809]'
                        : 'text-gd-text-muted hover:text-white'
                    }`}
                  >
                    {mode === 'PENDING' ? 'Needs review' : 'All'}
                  </button>
                ))}
              </div>
            </div>

            {headReviewList.length === 0 ? (
              <div className="p-10 rounded-2xl bg-gd-surface border border-gd-border text-center text-sm text-gd-text-muted">
                No submissions waiting for Project Head review.
              </div>
            ) : (
              <div className="space-y-4">
                {headReviewList.map((item) => {
                  const safeUrl = sanitizeGithubUrl(item.githubRepoUrl);
                  const noteVal = headNoteDrafts[item.submissionId] ?? item.headNote ?? '';
                  return (
                    <article
                      key={item.submissionId}
                      className="rounded-2xl bg-gd-surface border border-gd-border p-6 space-y-4"
                    >
                      <div className="flex flex-wrap items-start justify-between gap-4">
                        <div className="space-y-1">
                          <p className="text-xs font-mono text-gd-text-muted">
                            {item.authorName} · {item.authorEmail} ·{' '}
                            {getSubmissionStatusLabel(item.status)}
                          </p>
                          <h3 className="text-base font-semibold text-white">{item.projectTitle}</h3>
                        </div>
                        {safeUrl && (
                          <a
                            href={safeUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full border border-gd-border-strong text-xs font-mono text-white hover:bg-white hover:text-[#080809] transition-colors"
                          >
                            <span>{formatGithubRepoLabel(safeUrl)}</span>
                            <ExternalLink className="w-3 h-3" />
                          </a>
                        )}
                      </div>
                      <p className="text-sm text-gd-text-secondary">{item.summary}</p>
                      {item.adminNote && (
                        <p className="text-xs font-mono text-white bg-gd-bg border border-gd-border-strong rounded-lg px-3 py-2">
                          Admin feedback: {item.adminNote}
                        </p>
                      )}
                      <input
                        type="text"
                        value={noteVal}
                        onChange={(e) =>
                          setHeadNoteDrafts((prev) => ({
                            ...prev,
                            [item.submissionId]: e.target.value,
                          }))
                        }
                        placeholder="Add review note for contributor or Admin..."
                        className="w-full px-3.5 py-2 text-xs rounded-lg bg-gd-bg border border-gd-border-strong text-white focus:outline-none focus:border-white"
                      />
                      <div className="flex flex-wrap items-center justify-end gap-2">
                        <button
                          type="button"
                          onClick={() =>
                            void reviewWorkAsHead(
                              item.submissionId,
                              'CHANGES_REQUESTED_BY_HEAD',
                              noteVal,
                            )
                          }
                          className="h-9 px-4 rounded-full border border-gd-border-strong text-xs font-medium text-white hover:bg-gd-surface-hover"
                        >
                          Request changes
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            void reviewWorkAsHead(
                              item.submissionId,
                              'SUBMITTED_TO_ADMIN',
                              noteVal,
                            )
                          }
                          className="h-9 px-4 rounded-full bg-white text-[#080809] text-xs font-semibold hover:bg-zinc-200"
                        >
                          Submit to Admin
                        </button>
                      </div>
                    </article>
                  );
                })}
              </div>
            )}

            {/* Quick squad invite per led project */}
            {headProjects.length > 0 && (
              <section className="pt-4 border-t border-gd-border space-y-4">
                <h3 className="text-sm font-semibold text-white">Squad chat invites & team roster</h3>
                <div className="grid md:grid-cols-2 gap-4">
                  {headProjects.map((p) => {
                    const members = teamAssignments.filter((a) => a.projectId === p.projectId);
                    return (
                      <div
                        key={p.projectId}
                        className="rounded-2xl bg-gd-surface border border-gd-border p-5 space-y-3"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <h4 className="text-sm font-semibold text-white truncate">{p.title}</h4>
                          <span className="text-[11px] font-mono text-gd-text-subtle">
                            {members.length} assigned · {(p.invitedEmails || []).length} invited
                          </span>
                        </div>
                        <div className="flex items-center gap-2">
                          <input
                            type="text"
                            value={headInviteEmails[p.projectId] || ''}
                            onChange={(e) =>
                              setHeadInviteEmails((prev) => ({
                                ...prev,
                                [p.projectId]: e.target.value,
                              }))
                            }
                            placeholder="Emails separated by commas..."
                            className="flex-1 px-3 py-1.5 text-xs font-mono rounded-full bg-gd-bg border border-gd-border-strong text-white focus:outline-none focus:border-white"
                          />
                          <button
                            type="button"
                            onClick={async () => {
                              const raw = headInviteEmails[p.projectId] || '';
                              const count = await inviteToProjectChat(p.projectId, raw);
                              if (count > 0) {
                                setHeadInviteEmails((prev) => ({ ...prev, [p.projectId]: '' }));
                              }
                            }}
                            className="h-8 px-3.5 rounded-full bg-white text-[#080809] text-xs font-semibold whitespace-nowrap"
                          >
                            Invite
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </section>
            )}
          </div>
        )}

        {/* 8. ADMIN CONSOLE (Award Points + Dynamic Roles & Head Assignment + Directory) */}
        {tab === 'admin' && isAdmin && (
          <div className="space-y-10">
            {/* A. Point Award Queue */}
            <section className="space-y-4">
              <div className="flex flex-wrap items-end justify-between gap-4">
                <div>
                  <h2 className="text-xl font-semibold text-white inline-flex items-center gap-2">
                    <Award className="w-5 h-5" />
                    <span>Final approval & point awards</span>
                  </h2>
                  <p className="text-xs text-gd-text-muted mt-1">
                    Submissions escalated by Project Heads. Awarding points immediately updates the
                    contributor&apos;s balance and immutable ledger.
                  </p>
                </div>
                <div className="inline-flex items-center p-1 rounded-full bg-gd-surface border border-gd-border">
                  {(['PENDING', 'ALL'] as const).map((mode) => (
                    <button
                      key={mode}
                      type="button"
                      onClick={() => setAdminQueueFilter(mode)}
                      className={`px-3.5 py-1 text-xs font-medium rounded-full transition-colors ${
                        adminQueueFilter === mode
                          ? 'bg-white text-[#080809]'
                          : 'text-gd-text-muted hover:text-white'
                      }`}
                    >
                      {mode === 'PENDING' ? 'Ready to award' : 'All'}
                    </button>
                  ))}
                </div>
              </div>

              {adminReviewList.length === 0 ? (
                <div className="p-10 rounded-2xl bg-gd-surface border border-gd-border text-center text-sm text-gd-text-muted">
                  No submissions waiting for final Admin approval.
                </div>
              ) : (
                <div className="space-y-4">
                  {adminReviewList.map((item) => {
                    const project = projects.find((p) => p.projectId === item.projectId);
                    const defaultPts = String(item.pointsAwarded || project?.pointBounty || 250);
                    const ptsVal = adminPointsDraft[item.submissionId] ?? defaultPts;
                    const noteVal = adminNoteDraft[item.submissionId] ?? item.adminNote ?? '';
                    const isAwarded = normalizeSubmissionStatus(item.status) === 'APPROVED_AWARDED';
                    const safeUrl = sanitizeGithubUrl(item.githubRepoUrl);

                    return (
                      <article
                        key={item.submissionId}
                        className="rounded-2xl bg-gd-surface border border-gd-border p-6 space-y-4"
                      >
                        <div className="flex flex-wrap items-start justify-between gap-4">
                          <div className="space-y-1">
                            <p className="text-xs font-mono text-gd-text-muted">
                              {item.authorName} · {getSubmissionStatusLabel(item.status)}
                            </p>
                            <h3 className="text-base font-semibold text-white">
                              {item.projectTitle}
                            </h3>
                          </div>
                          {safeUrl && (
                            <a
                              href={safeUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full border border-gd-border-strong text-xs font-mono text-white hover:bg-white hover:text-[#080809]"
                            >
                              <span>{formatGithubRepoLabel(safeUrl)}</span>
                              <ExternalLink className="w-3 h-3" />
                            </a>
                          )}
                        </div>
                        <p className="text-sm text-gd-text-secondary">{item.summary}</p>
                        {item.headNote && (
                          <p className="text-xs font-mono text-zinc-300 bg-gd-bg border border-gd-border rounded-lg px-3 py-2">
                            Project Head note: {item.headNote}
                          </p>
                        )}
                        {!isAwarded ? (
                          <div className="grid sm:grid-cols-12 gap-2.5 items-center">
                            <input
                              type="number"
                              min={1}
                              max={100000}
                              value={ptsVal}
                              onChange={(e) =>
                                setAdminPointsDraft((prev) => ({
                                  ...prev,
                                  [item.submissionId]: e.target.value,
                                }))
                              }
                              aria-label="Points to award"
                              placeholder="Points"
                              className="sm:col-span-2 px-3 py-2 text-xs font-mono tabular-nums rounded-lg bg-gd-bg border border-gd-border-strong text-white focus:outline-none focus:border-white"
                            />
                            <input
                              type="text"
                              value={noteVal}
                              onChange={(e) =>
                                setAdminNoteDraft((prev) => ({
                                  ...prev,
                                  [item.submissionId]: e.target.value,
                                }))
                              }
                              placeholder="Admin note (optional)..."
                              className="sm:col-span-5 px-3 py-2 text-xs rounded-lg bg-gd-bg border border-gd-border-strong text-white focus:outline-none focus:border-white"
                            />
                            <button
                              type="button"
                              onClick={() => void returnWorkAsAdmin(item.submissionId, noteVal)}
                              className="sm:col-span-2 h-9 px-3 rounded-full border border-gd-border-strong text-xs font-medium text-white hover:bg-gd-surface-hover whitespace-nowrap"
                            >
                              Return
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                void awardWorkAsAdmin(
                                  item.submissionId,
                                  Number(ptsVal) || 0,
                                  noteVal,
                                )
                              }
                              className="sm:col-span-3 h-9 px-4 rounded-full bg-white text-[#080809] text-xs font-semibold hover:bg-zinc-200 whitespace-nowrap"
                            >
                              Approve & award
                            </button>
                          </div>
                        ) : (
                          <p className="text-xs font-mono text-white">
                            Awarded +{item.pointsAwarded} pts{' '}
                            {item.awardedAt ? `on ${formatShortDate(item.awardedAt)}` : ''}
                          </p>
                        )}
                      </article>
                    );
                  })}
                </div>
              )}
            </section>

            <AdminAssessmentManager projects={projects} />
            <ProjectHeadWorkflow projects={projects} user={user} isAdmin={isAdmin} />

            {/* B. Project Custom Roles & Head Assignment */}
            <section className="space-y-4 pt-6 border-t border-gd-border">
              <div>
                <h2 className="text-xl font-semibold text-white">Manage project roles & heads</h2>
                <p className="text-xs text-gd-text-muted mt-1">
                  Add or remove custom roles on any project and assign Project Heads by email.
                </p>
              </div>
              {projects.length === 0 ? (
                <div className="p-8 rounded-2xl bg-gd-surface border border-gd-border text-sm text-gd-text-muted">
                  No projects created yet. Publish one from the Projects page.
                </div>
              ) : (
                <div className="space-y-4">
                  {projects.map((project) => {
                    const draft = getProjectDraft(project);
                    const roleEntries = Object.entries(draft.openSlots);
                    return (
                      <div
                        key={project.projectId}
                        className="rounded-2xl bg-gd-surface border border-gd-border p-6 space-y-4"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-3">
                          <h3 className="text-base font-semibold text-white">{project.title}</h3>
                          <select
                            value={draft.status}
                            onChange={(e) =>
                              setProjectDrafts((prev) => ({
                                ...prev,
                                [project.projectId]: {
                                  ...draft,
                                  status: e.target.value as ProjectStatus,
                                },
                              }))
                            }
                            className="px-3 py-1.5 text-xs font-mono rounded-full bg-gd-bg border border-gd-border-strong text-white"
                          >
                            <option value="OPEN">OPEN</option>
                            <option value="ACTIVE">ACTIVE</option>
                            <option value="COMPLETED">COMPLETED</option>
                          </select>
                        </div>

                        <div className="grid sm:grid-cols-2 gap-3">
                          <input
                            value={draft.headName}
                            onChange={(e) =>
                              setProjectDrafts((prev) => ({
                                ...prev,
                                [project.projectId]: { ...draft, headName: e.target.value },
                              }))
                            }
                            placeholder="Project Head Name"
                            className="px-3 py-2 text-xs rounded-lg bg-gd-bg border border-gd-border-strong text-white"
                          />
                          <input
                            type="email"
                            value={draft.headEmail}
                            onChange={(e) =>
                              setProjectDrafts((prev) => ({
                                ...prev,
                                [project.projectId]: { ...draft, headEmail: e.target.value },
                              }))
                            }
                            placeholder="Project Head Email"
                            className="px-3 py-2 text-xs font-mono rounded-lg bg-gd-bg border border-gd-border-strong text-white"
                          />
                        </div>

                        <div className="flex flex-wrap gap-2">
                          {roleEntries.map(([rName, count]) => (
                            <div
                              key={rName}
                              className="inline-flex items-center gap-1.5 pl-3 pr-1.5 py-1 rounded-full bg-gd-bg border border-gd-border-strong text-xs"
                            >
                              <span className="text-white">{rName}</span>
                              <input
                                type="number"
                                min={0}
                                max={50}
                                value={count}
                                aria-label={`Slots for ${rName}`}
                                onChange={(e) =>
                                  setProjectDrafts((prev) => ({
                                    ...prev,
                                    [project.projectId]: {
                                      ...draft,
                                      openSlots: upsertProjectRoleSlot(
                                        draft.openSlots,
                                        rName,
                                        Number(e.target.value),
                                      ),
                                    },
                                  }))
                                }
                                className="w-12 px-1.5 py-0.5 text-center font-mono tabular-nums rounded bg-gd-surface text-white"
                              />
                              <button
                                type="button"
                                aria-label={`Remove ${rName}`}
                                onClick={() =>
                                  setProjectDrafts((prev) => ({
                                    ...prev,
                                    [project.projectId]: {
                                      ...draft,
                                      openSlots: removeProjectRoleSlot(draft.openSlots, rName),
                                    },
                                  }))
                                }
                                className="p-1 text-gd-text-subtle hover:text-white"
                              >
                                <Trash2 className="w-3 h-3" />
                              </button>
                            </div>
                          ))}
                        </div>

                        <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
                          <div className="flex items-center gap-2">
                            <input
                              value={newRoleDraft[project.projectId] || ''}
                              onChange={(e) =>
                                setNewRoleDraft((prev) => ({
                                  ...prev,
                                  [project.projectId]: e.target.value,
                                }))
                              }
                              placeholder="New role (e.g. ML Engineer)"
                              className="px-3 py-1.5 text-xs rounded-full bg-gd-bg border border-gd-border text-white w-48"
                            />
                            <input
                              type="number"
                              min={1}
                              max={50}
                              value={newRoleSlotDraft[project.projectId] || '1'}
                              onChange={(e) =>
                                setNewRoleSlotDraft((prev) => ({
                                  ...prev,
                                  [project.projectId]: e.target.value,
                                }))
                              }
                              className="px-2 py-1.5 text-xs font-mono tabular-nums rounded-full bg-gd-bg border border-gd-border text-white w-14 text-center"
                            />
                            <button
                              type="button"
                              onClick={() => {
                                const name = (newRoleDraft[project.projectId] || '').trim();
                                if (!name) return;
                                const slots = Number(newRoleSlotDraft[project.projectId] || '1');
                                setProjectDrafts((prev) => ({
                                  ...prev,
                                  [project.projectId]: {
                                    ...draft,
                                    openSlots: upsertProjectRoleSlot(draft.openSlots, name, slots),
                                  },
                                }));
                                setNewRoleDraft((prev) => ({ ...prev, [project.projectId]: '' }));
                              }}
                              className="inline-flex items-center gap-1 h-8 px-3 rounded-full border border-gd-border-strong text-xs text-white hover:bg-gd-surface-hover"
                            >
                              <Plus className="w-3 h-3" />
                              <span>Add role</span>
                            </button>
                          </div>

                          <button
                            type="button"
                            onClick={() => void adminUpdateProject(project.projectId, draft)}
                            className="h-9 px-5 rounded-full bg-white text-[#080809] text-xs font-semibold hover:bg-zinc-200"
                          >
                            Save project
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </section>

            {/* C. Contributors Directory */}
            <section className="space-y-4 pt-6 border-t border-gd-border">
              <div className="flex items-center justify-between">
                <h2 className="text-xl font-semibold text-white">Contributors directory</h2>
                <span className="text-xs font-mono tabular-nums text-gd-text-muted">
                  {allUsers.length} users
                </span>
              </div>
              <div className="rounded-2xl bg-gd-surface border border-gd-border overflow-hidden">
                {allUsers.length === 0 ? (
                  <div className="p-8 text-sm text-gd-text-muted">No users loaded yet.</div>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-sm text-left">
                      <thead className="border-b border-gd-border text-xs text-gd-text-muted bg-gd-bg/60">
                        <tr>
                          <th className="py-3.5 px-5 font-medium">Name</th>
                          <th className="py-3.5 px-5 font-medium">Email</th>
                          <th className="py-3.5 px-5 font-medium">Title</th>
                          <th className="py-3.5 px-5 font-medium text-right">Balance</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-gd-border">
                        {allUsers.map((u) => (
                          <tr key={u.uid} className="hover:bg-gd-surface-hover">
                            <td className="py-3 px-5 text-white font-medium">{u.name}</td>
                            <td className="py-3 px-5 text-xs font-mono text-gd-text-muted">
                              {u.email}
                            </td>
                            <td className="py-3 px-5 text-xs text-gd-text-secondary">
                              {u.roleTitle}
                            </td>
                            <td className="py-3 px-5 text-right font-mono tabular-nums text-white">
                              {(u.rewardBalance || 0).toLocaleString()} pts
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </section>
          </div>
        )}

        {/* 9. PROFILE (Fixed monochrome theme — no theme selector) */}
        {tab === 'profile' && (
          <div className="grid lg:grid-cols-12 gap-6">
            <div className="lg:col-span-5 rounded-2xl bg-gd-surface border border-gd-border p-6 space-y-5">
              <div className="flex items-center gap-4">
                <div className="w-14 h-14 rounded-full bg-white text-[#080809] flex items-center justify-center text-lg font-semibold shrink-0">
                  {user.avatarInitials}
                </div>
                <div className="min-w-0">
                  <h2 className="text-lg font-semibold text-white truncate">{user.name}</h2>
                  <p className="text-sm text-gd-text-muted truncate">{user.roleTitle}</p>
                  {user.email && (
                    <p className="text-xs text-gd-text-subtle mt-0.5 truncate">{user.email}</p>
                  )}
                </div>
              </div>

              <div className="grid grid-cols-2 gap-4 pt-4 border-t border-gd-border">
                <div>
                  <p className="text-xs text-gd-text-muted">Role access</p>
                  <p className="text-sm font-semibold font-mono text-white mt-0.5">
                    {getPlatformRoleLabel(platformRole)}
                  </p>
                </div>
                <div>
                  <p className="text-xs text-gd-text-muted">Balance</p>
                  <p className="text-sm font-semibold font-mono tabular-nums text-white mt-0.5">
                    {user.rewardBalance.toLocaleString()} pts
                  </p>
                </div>
              </div>

              <div className="pt-4 border-t border-gd-border space-y-2">
                <p className="text-xs text-gd-text-muted">Skills</p>
                <p className="text-sm text-gd-text-secondary font-mono">
                  {user.skills.length > 0 ? user.skills.join(' · ') : 'No skills added yet'}
                </p>
              </div>
            </div>

            <form
              onSubmit={(e) => void handleProfileSave(e)}
              className="lg:col-span-7 rounded-2xl bg-gd-surface border border-gd-border p-6 space-y-4"
            >
              <h2 className="text-base font-semibold text-white">Edit profile</h2>
              <label className="block space-y-1.5">
                <span className="text-xs font-medium text-gd-text-secondary">Display name</span>
                <input
                  value={profileName}
                  onChange={(e) => setProfileName(e.target.value)}
                  disabled={!isAuthenticated}
                  className="w-full px-3.5 py-2.5 text-sm rounded-lg bg-gd-bg border border-gd-border-strong text-white focus:outline-none focus:border-white disabled:opacity-60"
                />
              </label>
              <label className="block space-y-1.5">
                <span className="text-xs font-medium text-gd-text-secondary">Role title</span>
                <input
                  value={profileRole}
                  onChange={(e) => setProfileRole(e.target.value)}
                  disabled={!isAuthenticated}
                  className="w-full px-3.5 py-2.5 text-sm rounded-lg bg-gd-bg border border-gd-border-strong text-white focus:outline-none focus:border-white disabled:opacity-60"
                />
              </label>
              <label className="block space-y-1.5">
                <span className="text-xs font-medium text-gd-text-secondary">
                  Skills (comma-separated)
                </span>
                <input
                  value={profileSkills}
                  onChange={(e) => setProfileSkills(e.target.value)}
                  disabled={!isAuthenticated}
                  className="w-full px-3.5 py-2.5 text-sm rounded-lg bg-gd-bg border border-gd-border-strong text-white focus:outline-none focus:border-white disabled:opacity-60"
                />
              </label>
              <div className="pt-2">
                <button
                  type="submit"
                  disabled={!isAuthenticated}
                  className="h-10 px-5 text-sm font-medium rounded-full bg-white text-[#080809] hover:bg-zinc-200 disabled:opacity-45 transition-colors"
                >
                  Save profile
                </button>
              </div>
            </form>
          </div>
        )}
      </div>
    </div>
  );
}
