import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Search,
  Plus,
  X,
  ArrowUpRight,
  CheckCircle2,
  FolderPlus,
  GitBranch,
  ExternalLink,
  Trash2,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import {
  collectAllProjectRoles,
  filterProjects,
  formatGithubRepoLabel,
  sanitizeGithubUrl,
} from '../utils/garudaLogic';
import { ExamModal } from '../components/ExamModal';
import { ProjectHeadWorkflow } from '../components/ProjectHeadWorkflow';
import type { Project, ProjectStatus, RoleType } from '../types/domain';

const STATUS_OPTIONS: Array<'ALL' | ProjectStatus> = ['ALL', 'OPEN', 'ACTIVE', 'COMPLETED'];

interface RoleDraft {
  id: string;
  name: string;
  slots: string;
}

function initialRoleDrafts(): RoleDraft[] {
  // Every project defines its own team; never pre-populate a fixed role taxonomy.
  return [];
}

export function Projects() {
  const { projects, assignments, user, isAdmin, isAuthenticated, createProject, pushToast } = useApp();
  const navigate = useNavigate();

  const [roleFilter, setRoleFilter] = useState<'ALL' | RoleType>('ALL');
  const [statusFilter, setStatusFilter] = useState<'ALL' | ProjectStatus>('ALL');
  const [query, setQuery] = useState('');
  const [activeExam, setActiveExam] = useState<{ project: Project; roleType: RoleType } | null>(null);
  const [createOpen, setCreateOpen] = useState(false);

  // Create form state with dynamic role rows + optional Project Head
  const [title, setTitle] = useState('');
  const [shortDesc, setShortDesc] = useState('');
  const [domain, setDomain] = useState('Engineering');
  const [stackCsv, setStackCsv] = useState('TypeScript,React,Node.js');
  const [bounty, setBounty] = useState('500');
  const [githubRepoUrl, setGithubRepoUrl] = useState('');
  const [headName, setHeadName] = useState('');
  const [headEmail, setHeadEmail] = useState('');
  const [roleDrafts, setRoleDrafts] = useState<RoleDraft[]>(initialRoleDrafts);
  const [newRoleInput, setNewRoleInput] = useState('');

  const dynamicRoles = useMemo(() => collectAllProjectRoles(projects), [projects]);
  const roleFilterOptions = useMemo<Array<'ALL' | RoleType>>(
    () => ['ALL', ...dynamicRoles],
    [dynamicRoles],
  );

  const filtered = useMemo(
    () => filterProjects(projects, roleFilter, statusFilter, query),
    [projects, roleFilter, statusFilter, query],
  );

  const hasActiveFilters = roleFilter !== 'ALL' || statusFilter !== 'ALL' || query.trim() !== '';

  const addCustomRoleRow = () => {
    const clean = newRoleInput.trim();
    if (!clean) return;
    if (roleDrafts.some((r) => r.name.toLowerCase() === clean.toLowerCase())) {
      pushToast('That role is already listed.', 'info');
      return;
    }
    setRoleDrafts((prev) => [...prev, { id: `r-${Date.now()}`, name: clean, slots: '1' }]);
    setNewRoleInput('');
  };

  const handleCreateSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (title.trim().length < 3 || shortDesc.trim().length < 5) {
      pushToast('Enter a valid title (3+ chars) and description (5+ chars).', 'error');
      return;
    }
    const openSlots: Record<string, number> = {};
    for (const row of roleDrafts) {
      const cleanName = row.name.trim();
      const count = Math.max(0, Math.round(Number(row.slots) || 0));
      if (cleanName && count > 0) {
        openSlots[cleanName] = count;
      }
    }
    if (Object.keys(openSlots).length === 0) {
      pushToast('Add at least one role with 1 or more open slots.', 'error');
      return;
    }
    await createProject({
      title,
      shortDesc,
      domain,
      techStack: stackCsv.split(',').map((s) => s.trim()).filter(Boolean),
      pointBounty: Number(bounty) || 500,
      openSlots,
      githubRepoUrl: githubRepoUrl.trim() || undefined,
      headName: headName.trim() || undefined,
      headEmail: headEmail.trim() || undefined,
    });
    setTitle('');
    setShortDesc('');
    setGithubRepoUrl('');
    setHeadName('');
    setHeadEmail('');
    setRoleDrafts(initialRoleDrafts());
    setCreateOpen(false);
  };

  return (
    <div className="space-y-8">
      {isAuthenticated && <ProjectHeadWorkflow projects={projects} user={user} isAdmin={isAdmin} />}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-3xl sm:text-4xl font-semibold text-white tracking-[-0.03em]">
            Engineering projects
          </h1>
          <p className="text-sm text-gd-text-muted mt-1.5">
            Select an open role to take its timed assessment and join the squad.
          </p>
        </div>
        {isAdmin && (
          <button
            type="button"
            onClick={() => setCreateOpen(true)}
            className="inline-flex items-center gap-2 h-10 px-5 rounded-full bg-white text-[#080809] text-sm font-medium hover:bg-zinc-200 transition-colors whitespace-nowrap"
          >
            <Plus className="w-4 h-4" />
            <span>New project</span>
          </button>
        )}
      </div>

      {/* Filter Bar */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 pb-5 border-b border-gd-border">
        <div className="flex flex-wrap items-center gap-3">
          {dynamicRoles.length > 0 && (
            <div
              className="flex flex-wrap items-center gap-1 p-1 rounded-full bg-gd-surface border border-gd-border"
              role="group"
              aria-label="Filter by role"
            >
              {roleFilterOptions.map((role) => (
                <button
                  key={role}
                  type="button"
                  onClick={() => setRoleFilter(role)}
                  className={`px-3.5 py-1.5 text-xs font-medium rounded-full transition-colors whitespace-nowrap ${
                    roleFilter === role
                      ? 'bg-white text-[#080809]'
                      : 'text-gd-text-muted hover:text-white'
                  }`}
                >
                  {role === 'ALL' ? 'All roles' : role}
                </button>
              ))}
            </div>
          )}

          <div
            className="inline-flex items-center gap-1 p-1 rounded-full bg-gd-surface border border-gd-border"
            role="group"
            aria-label="Filter by status"
          >
            {STATUS_OPTIONS.map((status) => (
              <button
                key={status}
                type="button"
                onClick={() => setStatusFilter(status)}
                className={`px-3.5 py-1.5 text-xs font-medium rounded-full transition-colors whitespace-nowrap ${
                  statusFilter === status
                    ? 'bg-white/15 text-white'
                    : 'text-gd-text-muted hover:text-white'
                }`}
              >
                {status === 'ALL' ? 'Any status' : status[0] + status.slice(1).toLowerCase()}
              </button>
            ))}
          </div>
        </div>

        <label className="relative w-full lg:w-72">
          <span className="sr-only">Search projects</span>
          <Search className="w-4 h-4 text-gd-text-subtle absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search projects, roles, stack..."
            className="w-full pl-10 pr-4 py-2 text-sm rounded-full bg-gd-surface border border-gd-border text-white placeholder:text-gd-text-subtle focus:outline-none focus:border-white"
          />
        </label>
      </div>

      {/* Results */}
      {filtered.length === 0 ? (
        <div className="p-12 rounded-2xl bg-gd-surface border border-gd-border text-center space-y-3">
          <FolderPlus className="w-7 h-7 text-gd-text-subtle mx-auto" />
          <p className="text-base font-medium text-white">
            {projects.length === 0 ? 'No projects published yet' : 'No matching projects'}
          </p>
          <p className="text-sm text-gd-text-muted max-w-md mx-auto">
            {projects.length === 0
              ? isAdmin
                ? 'Publish your first project with custom roles and an assigned Project Head.'
                : 'New engineering squads will appear here once published by the Admin.'
              : 'Clear your filters or search query to view available projects.'}
          </p>
          {hasActiveFilters ? (
            <button
              type="button"
              onClick={() => {
                setRoleFilter('ALL');
                setStatusFilter('ALL');
                setQuery('');
              }}
              className="px-4 py-2 text-xs font-medium rounded-full border border-gd-border-strong text-white hover:bg-gd-surface-hover transition-colors"
            >
              Reset filters
            </button>
          ) : (
            isAdmin && (
              <button
                type="button"
                onClick={() => setCreateOpen(true)}
                className="inline-flex items-center gap-2 h-9 px-4 text-xs font-semibold rounded-full bg-white text-[#080809] hover:bg-zinc-200 transition-colors"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Publish first project</span>
              </button>
            )
          )}
        </div>
      ) : (
        <div className="grid md:grid-cols-2 gap-5">
          {filtered.map((project) => {
            const userAssignment = assignments.find((a) => a.projectId === project.projectId);
            const roleEntries = Object.entries(project.openSlots || {});
            return (
              <article
                key={project.projectId}
                className="p-6 rounded-2xl bg-gd-surface border border-gd-border flex flex-col justify-between gap-5 hover:border-gd-border-strong transition-colors"
              >
                <div className="space-y-3">
                  <div className="flex items-start justify-between gap-4">
                    <div className="space-y-1">
                      <p className="text-xs font-mono text-gd-text-muted">
                        {project.domain} <span aria-hidden="true">·</span>{' '}
                        <span className="text-zinc-200">{project.status}</span>
                      </p>
                      <h2 className="text-lg font-semibold text-white">{project.title}</h2>
                    </div>
                    <span className="font-mono text-sm font-semibold tabular-nums text-white whitespace-nowrap shrink-0">
                      {project.pointBounty.toLocaleString()} pts
                    </span>
                  </div>

                  <p className="text-sm text-gd-text-secondary leading-relaxed">{project.shortDesc}</p>

                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs font-mono text-gd-text-muted">
                    <span>{project.techStack.join(' · ')}</span>
                  </div>

                  <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs">
                    {(project.headName || project.headEmail) && (
                      <span className="text-gd-text-muted">
                        Head:{' '}
                        <span className="text-zinc-200 font-medium">
                          {project.headName || project.headEmail}
                        </span>
                      </span>
                    )}
                    {project.githubRepoUrl && sanitizeGithubUrl(project.githubRepoUrl) && (
                      <a
                        href={sanitizeGithubUrl(project.githubRepoUrl)!}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1.5 font-mono text-white hover:underline"
                      >
                        <GitBranch className="w-3.5 h-3.5 text-gd-text-muted" />
                        <span>{formatGithubRepoLabel(project.githubRepoUrl)}</span>
                        <ExternalLink className="w-3 h-3 text-gd-text-muted" />
                      </a>
                    )}
                  </div>
                </div>

                <div className="pt-4 border-t border-gd-border space-y-3">
                  <div className="flex items-center justify-between text-xs text-gd-text-muted">
                    <span>Open roles ({roleEntries.length})</span>
                    {userAssignment && (
                      <span className="inline-flex items-center gap-1 text-white font-medium">
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        Assigned ({userAssignment.roleType})
                      </span>
                    )}
                  </div>

                  <div className="flex flex-wrap gap-2">
                    {roleEntries.map(([role, count]) => {
                      const disabled = count <= 0 || project.status === 'COMPLETED' || !isAuthenticated;
                      return (
                        <button
                          key={role}
                          type="button"
                          disabled={disabled}
                          title={!isAuthenticated ? 'Sign in to take the assessment' : undefined}
                          onClick={() => setActiveExam({ project, roleType: role })}
                          className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-full text-xs font-medium border transition-colors ${
                            disabled
                              ? 'border-gd-border bg-gd-bg/40 text-gd-text-subtle cursor-not-allowed'
                              : 'border-gd-border-strong bg-gd-bg text-white hover:bg-white hover:text-[#080809] hover:border-white'
                          }`}
                        >
                          <span>{role}</span>
                          <span className="font-mono tabular-nums inline-flex items-center gap-0.5">
                            {count}
                            {!disabled && <ArrowUpRight className="w-3 h-3 opacity-80" />}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}

      {/* Assessment Modal */}
      {activeExam && (
        <ExamModal
          project={activeExam.project}
          roleType={activeExam.roleType}
          onClose={() => setActiveExam(null)}
          onAssigned={() => navigate('/dashboard')}
        />
      )}

      {/* Create Project Modal (Admin with dynamic custom roles) */}
      {createOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 overflow-y-auto"
          role="dialog"
          aria-modal="true"
          aria-labelledby="create-project-title"
        >
          <form
            onSubmit={(e) => void handleCreateSubmit(e)}
            className="w-full max-w-xl bg-[#111114] border border-gd-border-strong rounded-2xl overflow-hidden shadow-2xl my-auto"
          >
            <div className="flex items-center justify-between px-6 py-4 border-b border-gd-border">
              <h2 id="create-project-title" className="text-lg font-semibold text-white">
                Publish new project
              </h2>
              <button
                type="button"
                onClick={() => setCreateOpen(false)}
                aria-label="Close modal"
                className="p-1.5 rounded-full text-gd-text-muted hover:text-white"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-6 space-y-4 max-h-[75vh] overflow-y-auto">
              <label className="block space-y-1.5">
                <span className="text-xs font-medium text-gd-text-secondary">Project title *</span>
                <input
                  required
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="e.g. Realtime Event Mesh"
                  className="w-full px-3.5 py-2 text-sm rounded-lg bg-gd-bg border border-gd-border-strong text-white focus:outline-none focus:border-white"
                />
              </label>

              <label className="block space-y-1.5">
                <span className="text-xs font-medium text-gd-text-secondary">Summary *</span>
                <textarea
                  required
                  rows={2}
                  value={shortDesc}
                  onChange={(e) => setShortDesc(e.target.value)}
                  placeholder="Describe scope and deliverables..."
                  className="w-full px-3.5 py-2 text-sm rounded-lg bg-gd-bg border border-gd-border-strong text-white focus:outline-none focus:border-white"
                />
              </label>

              <div className="grid sm:grid-cols-2 gap-4">
                <label className="block space-y-1.5">
                  <span className="text-xs font-medium text-gd-text-secondary">Domain</span>
                  <input
                    value={domain}
                    onChange={(e) => setDomain(e.target.value)}
                    className="w-full px-3.5 py-2 text-sm rounded-lg bg-gd-bg border border-gd-border-strong text-white"
                  />
                </label>
                <label className="block space-y-1.5">
                  <span className="text-xs font-medium text-gd-text-secondary">Point bounty</span>
                  <input
                    type="number"
                    min={50}
                    step={50}
                    value={bounty}
                    onChange={(e) => setBounty(e.target.value)}
                    className="w-full px-3.5 py-2 text-sm font-mono tabular-nums rounded-lg bg-gd-bg border border-gd-border-strong text-white"
                  />
                </label>
              </div>

              <div className="grid sm:grid-cols-2 gap-4">
                <label className="block space-y-1.5">
                  <span className="text-xs font-medium text-gd-text-secondary">
                    Project Head Name (optional)
                  </span>
                  <input
                    value={headName}
                    onChange={(e) => setHeadName(e.target.value)}
                    placeholder="e.g. Aarav Nair"
                    className="w-full px-3.5 py-2 text-sm rounded-lg bg-gd-bg border border-gd-border-strong text-white"
                  />
                </label>
                <label className="block space-y-1.5">
                  <span className="text-xs font-medium text-gd-text-secondary">
                    Project Head Email (optional)
                  </span>
                  <input
                    type="email"
                    value={headEmail}
                    onChange={(e) => setHeadEmail(e.target.value)}
                    placeholder="lead@domain.com"
                    className="w-full px-3.5 py-2 text-sm font-mono rounded-lg bg-gd-bg border border-gd-border-strong text-white"
                  />
                </label>
              </div>

              <label className="block space-y-1.5">
                <span className="text-xs font-medium text-gd-text-secondary">
                  Tech stack (comma-separated)
                </span>
                <input
                  value={stackCsv}
                  onChange={(e) => setStackCsv(e.target.value)}
                  className="w-full px-3.5 py-2 text-sm rounded-lg bg-gd-bg border border-gd-border-strong text-white"
                />
              </label>

              <label className="block space-y-1.5">
                <span className="text-xs font-medium text-gd-text-secondary">
                  GitHub repository URL (optional)
                </span>
                <input
                  type="url"
                  value={githubRepoUrl}
                  onChange={(e) => setGithubRepoUrl(e.target.value)}
                  placeholder="https://github.com/owner/repo"
                  className="w-full px-3.5 py-2 text-sm font-mono rounded-lg bg-gd-bg border border-gd-border-strong text-white placeholder:text-gd-text-subtle focus:outline-none focus:border-white"
                />
              </label>

              {/* Dynamic Roles Editor */}
              <div className="space-y-3 pt-2 border-t border-gd-border">
                <span className="text-xs font-medium text-gd-text-secondary block">
                  Project roles & open slots
                </span>

                <div className="space-y-2">
                  {roleDrafts.map((row) => (
                    <div key={row.id} className="flex items-center gap-2">
                      <input
                        value={row.name}
                        onChange={(e) =>
                          setRoleDrafts((prev) =>
                            prev.map((item) =>
                              item.id === row.id ? { ...item, name: e.target.value } : item,
                            ),
                          )
                        }
                        placeholder="Role name"
                        className="flex-1 px-3 py-1.5 text-sm rounded-lg bg-gd-bg border border-gd-border-strong text-white focus:outline-none focus:border-white"
                      />
                      <input
                        type="number"
                        min={0}
                        max={50}
                        value={row.slots}
                        aria-label={`Slots for ${row.name}`}
                        onChange={(e) =>
                          setRoleDrafts((prev) =>
                            prev.map((item) =>
                              item.id === row.id ? { ...item, slots: e.target.value } : item,
                            ),
                          )
                        }
                        className="w-20 px-3 py-1.5 text-sm font-mono tabular-nums rounded-lg bg-gd-bg border border-gd-border-strong text-white focus:outline-none focus:border-white"
                      />
                      <button
                        type="button"
                        onClick={() =>
                          setRoleDrafts((prev) => prev.filter((item) => item.id !== row.id))
                        }
                        aria-label={`Remove ${row.name} role`}
                        className="p-2 rounded-lg text-gd-text-subtle hover:text-white hover:bg-gd-surface-hover transition-colors"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ))}
                </div>

                <div className="flex items-center gap-2">
                  <input
                    value={newRoleInput}
                    onChange={(e) => setNewRoleInput(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        addCustomRoleRow();
                      }
                    }}
                    placeholder="Add custom role (e.g. ML Engineer, QA Lead)"
                    className="flex-1 px-3 py-1.5 text-xs rounded-lg bg-gd-bg border border-gd-border text-white placeholder:text-gd-text-subtle focus:outline-none focus:border-white"
                  />
                  <button
                    type="button"
                    onClick={addCustomRoleRow}
                    className="inline-flex items-center gap-1 h-8 px-3 rounded-full border border-gd-border-strong text-xs font-medium text-white hover:bg-gd-surface-hover whitespace-nowrap"
                  >
                    <Plus className="w-3 h-3" />
                    <span>Add role</span>
                  </button>
                </div>
              </div>
            </div>

            <div className="flex justify-end gap-3 px-6 py-4 border-t border-gd-border bg-gd-bg/60">
              <button
                type="button"
                onClick={() => setCreateOpen(false)}
                className="px-4 py-2 text-sm text-gd-text-secondary hover:text-white"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="h-9 px-5 text-sm font-semibold rounded-full bg-white text-[#080809] hover:bg-zinc-200 transition-colors"
              >
                Publish project
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
