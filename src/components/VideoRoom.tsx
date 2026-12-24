import { useMemo, useState } from 'react';
import {
  ExternalLink,
  Video,
  Copy,
  Check,
  Plus,
  Calendar,
  Users,
  X,
} from 'lucide-react';
import type { Assignment, MeetingInvite, Project } from '../types/domain';
import { buildJitsiRoomUrl, formatDateTimeShort } from '../utils/garudaLogic';
import { useApp } from '../context/AppContext';

interface VideoRoomProps {
  assignments?: Assignment[];
  projects?: Project[];
}

function defaultDateTimeValue(): string {
  const next = new Date(Date.now() + 60 * 60 * 1000);
  next.setMinutes(0, 0, 0);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${next.getFullYear()}-${pad(next.getMonth() + 1)}-${pad(next.getDate())}T${pad(next.getHours())}:${pad(next.getMinutes())}`;
}

export function VideoRoom({ assignments: propAssignments, projects: propProjects }: VideoRoomProps) {
  const {
    user,
    assignments: ctxAssignments,
    projects: ctxProjects,
    headProjects,
    meetings,
    platformRole,
    createMeeting,
    pushToast,
  } = useApp();

  const assignments = propAssignments ?? ctxAssignments;
  const projects = propProjects ?? ctxProjects;
  const canCreateMeeting = platformRole === 'PROJECT_HEAD' || platformRole === 'ADMIN';
  const emailLower = user.email?.toLowerCase() || '';

  const accessibleProjects = useMemo(() => {
    const map = new Map<string, Project>();
    for (const p of headProjects) map.set(p.projectId, p);
    for (const asn of assignments) {
      const match = projects.find((p) => p.projectId === asn.projectId);
      if (match) map.set(match.projectId, match);
    }
    for (const p of projects) {
      if ((p.invitedEmails || []).map((e) => e.toLowerCase()).includes(emailLower)) {
        map.set(p.projectId, p);
      }
    }
    return Array.from(map.values());
  }, [assignments, emailLower, headProjects, projects]);

  const [selectedProjectId, setSelectedProjectId] = useState<string>('');
  const [embeddedMeeting, setEmbeddedMeeting] = useState<{ title: string; url: string } | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  // Create Meeting form
  const [showCreate, setShowCreate] = useState(false);
  const [mtgProjectId, setMtgProjectId] = useState('');
  const [mtgTitle, setMtgTitle] = useState('');
  const [mtgUrl, setMtgUrl] = useState('');
  const [mtgWhen, setMtgWhen] = useState(defaultDateTimeValue);
  const [mtgAgenda, setMtgAgenda] = useState('');
  const [mtgEmails, setMtgEmails] = useState('');
  const [mtgShareChat, setMtgShareChat] = useState(true);
  const [creating, setCreating] = useState(false);

  const activeProjectId = selectedProjectId || accessibleProjects[0]?.projectId || '';
  const activeProject = accessibleProjects.find((p) => p.projectId === activeProjectId);
  const instantRoomUrl = activeProjectId ? buildJitsiRoomUrl(activeProjectId) : '';

  const copyLink = (id: string, url: string) => {
    void navigator.clipboard?.writeText(url);
    setCopiedId(id);
    pushToast('Meeting link copied.', 'success');
    window.setTimeout(() => setCopiedId((prev) => (prev === id ? null : prev)), 1800);
  };

  const handleCreateSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const targetProjId = mtgProjectId || headProjects[0]?.projectId || '';
    if (!targetProjId) {
      pushToast('Create or lead a project before scheduling a meeting.', 'error');
      return;
    }
    setCreating(true);
    try {
      const created = await createMeeting({
        projectId: targetProjId,
        title: mtgTitle,
        meetingUrl: mtgUrl,
        scheduledFor: mtgWhen ? new Date(mtgWhen).toISOString() : new Date().toISOString(),
        agenda: mtgAgenda,
        rawEmails: mtgEmails,
        shareInChat: mtgShareChat,
      });
      if (created) {
        setMtgTitle('');
        setMtgUrl('');
        setMtgAgenda('');
        setMtgEmails('');
        setMtgWhen(defaultDateTimeValue());
        setShowCreate(false);
      }
    } finally {
      setCreating(false);
    }
  };

  const isJitsi = (url: string) => {
    try {
      return new URL(url).hostname.toLowerCase().includes('meet.jit.si');
    } catch {
      return false;
    }
  };

  const renderMeetingCard = (mtg: MeetingInvite) => {
    const canEmbed = isJitsi(mtg.meetingUrl);
    return (
      <article
        key={mtg.meetingId}
        className="rounded-2xl bg-gd-surface border border-gd-border p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4 hover:border-gd-border-strong transition-colors"
      >
        <div className="space-y-1.5 min-w-0">
          <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-gd-text-muted">
            <span className="font-mono text-zinc-300">{mtg.projectTitle}</span>
            <span aria-hidden="true">·</span>
            <span className="inline-flex items-center gap-1 font-mono tabular-nums">
              <Calendar className="w-3 h-3" />
              {formatDateTimeShort(mtg.scheduledFor)}
            </span>
            {mtg.invitedEmails.length > 0 && (
              <>
                <span aria-hidden="true">·</span>
                <span className="inline-flex items-center gap-1 font-mono tabular-nums">
                  <Users className="w-3 h-3" />
                  {mtg.invitedEmails.length} invited
                </span>
              </>
            )}
          </div>
          <h3 className="text-base font-semibold text-white truncate">{mtg.title}</h3>
          {mtg.agenda && (
            <p className="text-xs text-gd-text-muted line-clamp-2 max-w-2xl">{mtg.agenda}</p>
          )}
          <p className="text-[11px] font-mono text-gd-text-subtle truncate">
            Hosted by {mtg.createdByName}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => copyLink(mtg.meetingId, mtg.meetingUrl)}
            className="inline-flex items-center gap-1.5 h-9 px-3.5 text-xs font-medium rounded-full border border-gd-border-strong text-white hover:bg-gd-surface-hover transition-colors whitespace-nowrap"
          >
            {copiedId === mtg.meetingId ? (
              <Check className="w-3.5 h-3.5" />
            ) : (
              <Copy className="w-3.5 h-3.5" />
            )}
            <span>{copiedId === mtg.meetingId ? 'Copied' : 'Copy link'}</span>
          </button>
          {canEmbed && (
            <button
              type="button"
              onClick={() => setEmbeddedMeeting({ title: mtg.title, url: mtg.meetingUrl })}
              className="inline-flex items-center gap-1.5 h-9 px-3.5 text-xs font-medium rounded-full border border-gd-border-strong text-white hover:bg-gd-surface-hover transition-colors whitespace-nowrap"
            >
              <Video className="w-3.5 h-3.5" />
              <span>Embed</span>
            </button>
          )}
          <a
            href={mtg.meetingUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 h-9 px-4 text-xs font-medium rounded-full bg-white text-[#080809] hover:bg-zinc-200 transition-colors whitespace-nowrap"
          >
            <ExternalLink className="w-3.5 h-3.5" />
            <span>Join room</span>
          </a>
        </div>
      </article>
    );
  };

  if (accessibleProjects.length === 0 && meetings.length === 0 && !canCreateMeeting) {
    return (
      <div className="p-12 border border-gd-border rounded-2xl bg-gd-surface text-center space-y-3">
        <Video className="w-7 h-7 text-gd-text-subtle mx-auto" />
        <h3 className="text-base font-semibold text-white">No meetings or rooms unlocked</h3>
        <p className="text-sm text-gd-text-muted max-w-md mx-auto">
          Join a project squad or accept an invite from your Project Head to access scheduled
          meetings and conference rooms.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Header row with Project Head / Admin schedule button */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-lg font-semibold text-white">Meetings & calls</h2>
          <p className="text-xs text-gd-text-muted mt-0.5">
            {canCreateMeeting
              ? 'Generate instant rooms or custom links, invite teammates by email, and post directly into squad chat.'
              : 'Scheduled standups and video rooms shared by your Project Head.'}
          </p>
        </div>

        {canCreateMeeting && headProjects.length > 0 && (
          <button
            type="button"
            onClick={() => setShowCreate((open) => !open)}
            className="inline-flex items-center gap-1.5 h-9 px-4 rounded-full bg-white text-[#080809] text-xs font-semibold hover:bg-zinc-200 transition-colors whitespace-nowrap"
          >
            {showCreate ? <X className="w-3.5 h-3.5" /> : <Plus className="w-3.5 h-3.5" />}
            <span>{showCreate ? 'Close form' : 'Create meeting'}</span>
          </button>
        )}
      </div>

      {/* Create Meeting Form (Head / Admin only) */}
      {showCreate && canCreateMeeting && headProjects.length > 0 && (
        <form
          onSubmit={(e) => void handleCreateSubmit(e)}
          className="rounded-2xl bg-gd-surface border border-gd-border-strong p-6 space-y-4"
        >
          <div className="grid sm:grid-cols-2 gap-4">
            <label className="block space-y-1.5">
              <span className="text-xs font-medium text-gd-text-secondary">Project squad *</span>
              <select
                value={mtgProjectId || headProjects[0]?.projectId || ''}
                onChange={(e) => setMtgProjectId(e.target.value)}
                className="w-full px-3.5 py-2.5 text-sm rounded-lg bg-gd-bg border border-gd-border-strong text-white focus:outline-none focus:border-white"
              >
                {headProjects.map((p) => (
                  <option key={p.projectId} value={p.projectId}>
                    {p.title}
                  </option>
                ))}
              </select>
            </label>

            <label className="block space-y-1.5">
              <span className="text-xs font-medium text-gd-text-secondary">Meeting title *</span>
              <input
                required
                value={mtgTitle}
                onChange={(e) => setMtgTitle(e.target.value)}
                placeholder="e.g. Sprint review & architecture sync"
                className="w-full px-3.5 py-2.5 text-sm rounded-lg bg-gd-bg border border-gd-border-strong text-white placeholder:text-gd-text-subtle focus:outline-none focus:border-white"
              />
            </label>
          </div>

          <div className="grid sm:grid-cols-2 gap-4">
            <label className="block space-y-1.5">
              <span className="text-xs font-medium text-gd-text-secondary">Date & time *</span>
              <input
                required
                type="datetime-local"
                value={mtgWhen}
                onChange={(e) => setMtgWhen(e.target.value)}
                className="w-full px-3.5 py-2.5 text-sm font-mono rounded-lg bg-gd-bg border border-gd-border-strong text-white focus:outline-none focus:border-white"
              />
            </label>

            <label className="block space-y-1.5">
              <span className="text-xs font-medium text-gd-text-secondary">
                Meeting URL (blank auto-generates Jitsi)
              </span>
              <input
                type="url"
                value={mtgUrl}
                onChange={(e) => setMtgUrl(e.target.value)}
                placeholder="https://meet.google.com/..."
                className="w-full px-3.5 py-2.5 text-sm font-mono rounded-lg bg-gd-bg border border-gd-border-strong text-white placeholder:text-gd-text-subtle focus:outline-none focus:border-white"
              />
            </label>
          </div>

          <label className="block space-y-1.5">
            <span className="text-xs font-medium text-gd-text-secondary">
              Invite people by email (comma-separated)
            </span>
            <input
              type="text"
              value={mtgEmails}
              onChange={(e) => setMtgEmails(e.target.value)}
              placeholder="dev1@company.com, lead@company.com"
              className="w-full px-3.5 py-2.5 text-sm font-mono rounded-lg bg-gd-bg border border-gd-border-strong text-white placeholder:text-gd-text-subtle focus:outline-none focus:border-white"
            />
          </label>

          <label className="block space-y-1.5">
            <span className="text-xs font-medium text-gd-text-secondary">Agenda (optional)</span>
            <textarea
              rows={2}
              value={mtgAgenda}
              onChange={(e) => setMtgAgenda(e.target.value)}
              placeholder="Topics to cover, PRs to walk through..."
              className="w-full px-3.5 py-2.5 text-sm rounded-lg bg-gd-bg border border-gd-border-strong text-white placeholder:text-gd-text-subtle focus:outline-none focus:border-white"
            />
          </label>

          <div className="flex flex-wrap items-center justify-between gap-4 pt-1">
            <label className="inline-flex items-center gap-2.5 text-xs text-gd-text-secondary cursor-pointer">
              <input
                type="checkbox"
                checked={mtgShareChat}
                onChange={(e) => setMtgShareChat(e.target.checked)}
                className="accent-white w-4 h-4"
              />
              <span>Post invite card directly in squad chat</span>
            </label>

            <button
              type="submit"
              disabled={creating}
              className="inline-flex items-center gap-2 h-10 px-5 rounded-full bg-white text-[#080809] text-sm font-medium hover:bg-zinc-200 disabled:opacity-50 transition-colors"
            >
              <Calendar className="w-4 h-4" />
              <span>{creating ? 'Creating...' : 'Create & share link'}</span>
            </button>
          </div>
        </form>
      )}

      {/* Embedded Conference Viewer */}
      {embeddedMeeting && (
        <div className="rounded-2xl border border-gd-border-strong bg-gd-surface overflow-hidden">
          <div className="px-5 py-3 border-b border-gd-border flex items-center justify-between gap-4">
            <div className="min-w-0">
              <p className="text-sm font-semibold text-white truncate">{embeddedMeeting.title}</p>
              <p className="text-[11px] font-mono text-gd-text-subtle truncate">{embeddedMeeting.url}</p>
            </div>
            <button
              type="button"
              onClick={() => setEmbeddedMeeting(null)}
              aria-label="Close embedded conference"
              className="p-1.5 rounded-full border border-gd-border text-gd-text-muted hover:text-white transition-colors"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
          <iframe
            title={`Video meeting — ${embeddedMeeting.title}`}
            src={`${embeddedMeeting.url}#config.prejoinPageEnabled=true`}
            allow="camera; microphone; fullscreen; display-capture; autoplay"
            className="w-full h-[500px] border-0 bg-gd-bg"
          />
        </div>
      )}

      {/* Scheduled Meetings List */}
      <section className="space-y-3">
        <div className="flex items-center justify-between">
          <h3 className="text-xs font-medium uppercase tracking-wider text-gd-text-muted">
            Scheduled meetings
          </h3>
          <span className="text-xs font-mono tabular-nums text-gd-text-subtle">
            {meetings.length}
          </span>
        </div>

        {meetings.length === 0 ? (
          <div className="rounded-2xl bg-gd-surface border border-gd-border p-8 text-center text-sm text-gd-text-muted">
            No scheduled meetings yet.
            {canCreateMeeting && headProjects.length > 0
              ? ' Use "Create meeting" above to generate a link and invite your squad.'
              : ''}
          </div>
        ) : (
          <div className="space-y-3">{meetings.map(renderMeetingCard)}</div>
        )}
      </section>

      {/* Instant Squad Room */}
      {accessibleProjects.length > 0 && (
        <section className="pt-4 border-t border-gd-border space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h3 className="text-xs font-medium uppercase tracking-wider text-gd-text-muted">
              Instant squad rooms
            </h3>
            <div className="flex flex-wrap items-center gap-2">
              {accessibleProjects.map((p) => {
                const isSelected = p.projectId === activeProjectId;
                return (
                  <button
                    key={p.projectId}
                    type="button"
                    onClick={() => setSelectedProjectId(p.projectId)}
                    className={`px-3 py-1.5 text-xs font-medium rounded-full transition-colors whitespace-nowrap ${
                      isSelected
                        ? 'bg-white text-[#080809]'
                        : 'bg-gd-surface border border-gd-border text-gd-text-secondary hover:text-white'
                    }`}
                  >
                    {p.title}
                  </button>
                );
              })}
            </div>
          </div>

          {activeProject && (
            <div className="rounded-2xl bg-gd-surface border border-gd-border p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="min-w-0">
                <p className="text-sm font-semibold text-white">{activeProject.title} Standup Room</p>
                <p className="text-xs font-mono text-gd-text-subtle truncate mt-0.5">
                  {instantRoomUrl}
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => copyLink(`instant-${activeProject.projectId}`, instantRoomUrl)}
                  className="inline-flex items-center gap-1.5 h-9 px-3.5 text-xs font-medium rounded-full border border-gd-border-strong text-white hover:bg-gd-surface-hover transition-colors whitespace-nowrap"
                >
                  {copiedId === `instant-${activeProject.projectId}` ? (
                    <Check className="w-3.5 h-3.5" />
                  ) : (
                    <Copy className="w-3.5 h-3.5" />
                  )}
                  <span>{copiedId === `instant-${activeProject.projectId}` ? 'Copied' : 'Copy'}</span>
                </button>
                <button
                  type="button"
                  onClick={() =>
                    setEmbeddedMeeting({
                      title: `${activeProject.title} Standup Room`,
                      url: instantRoomUrl,
                    })
                  }
                  className="inline-flex items-center gap-1.5 h-9 px-3.5 text-xs font-medium rounded-full border border-gd-border-strong text-white hover:bg-gd-surface-hover transition-colors whitespace-nowrap"
                >
                  <Video className="w-3.5 h-3.5" />
                  <span>Embed</span>
                </button>
                <a
                  href={instantRoomUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 h-9 px-4 text-xs font-medium rounded-full bg-white text-[#080809] hover:bg-zinc-200 transition-colors whitespace-nowrap"
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                  <span>Open room</span>
                </a>
              </div>
            </div>
          )}
        </section>
      )}
    </div>
  );
}
