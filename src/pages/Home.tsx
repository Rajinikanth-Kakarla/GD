import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, Check } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { calculateOpenSlotCount } from '../utils/garudaLogic';
import heroObsidianRibbon from '../assets/images/hero_obsidian_ribbon_1798092307878.jpg';
import archAluminumFins from '../assets/images/arch_aluminum_fins_1798092308263.jpg';
import engineersMonochromeReview from '../assets/images/engineers_monochrome_review_1798092309882.jpg';
import opticalGlassPrism from '../assets/images/optical_glass_prism_1798092307909.jpg';

interface WorkflowStage {
  id: string;
  index: string;
  title: string;
  summary: string;
  detail: string;
  caption: string;
  image?: string;
  imageAlt?: string;
}

const WORKFLOW_STAGES: WorkflowStage[] = [
  {
    id: 'assess',
    index: '01',
    title: 'Role assessment',
    summary: 'Join projects through timed, role-specific screening.',
    detail:
      'Every project defines custom roles and open slots. Contributors demonstrate readiness through server-graded assessments before joining a squad.',
    caption: 'Structured entry · Custom roles per project',
    image: opticalGlassPrism,
    imageAlt: 'Dark optical glass slabs refracting a single blade of silver light on basalt slate',
  },
  {
    id: 'deliver',
    index: '02',
    title: 'Squad collaboration',
    summary: 'Build in focused teams with live chat and meetings.',
    detail:
      'Once assigned, contributors coordinate inside project-scoped chat channels, join scheduled video calls, and attach working GitHub repositories directly to their assignment.',
    caption: 'GitHub repositories · Scoped squad chat · Video calls',
    image: engineersMonochromeReview,
    imageAlt: 'Two engineers collaborating over technical schematics in a monochrome studio',
  },
  {
    id: 'review',
    index: '03',
    title: 'Lead review',
    summary: 'Every submission clears your Project Head first.',
    detail:
      'Completed pull requests route straight to the assigned Project Head for code and architecture review. Revisions stay contained before work moves upward.',
    caption: 'Peer accountability · Clear revision history',
    image: archAluminumFins,
    imageAlt: 'Curved brushed aluminum architectural fins beneath diffused skylight',
  },
  {
    id: 'award',
    index: '04',
    title: 'Verified award',
    summary: 'Approved delivery converts into immutable reward points.',
    detail:
      'After Project Head verification, submissions enter the Admin approval queue. Final sign-off credits reward points directly to the contributor ledger.',
    caption: 'Admin verification · Auditable points ledger',
  },
];

export function Home() {
  const { isAuthenticated, projects, workSubmissions, tools } = useApp();
  const [activeStageId, setActiveStageId] = useState<string>('assess');
  const [parallax, setParallax] = useState({ x: 0, y: 0 });
  const [reduceMotion, setReduceMotion] = useState(false);

  useEffect(() => {
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    setReduceMotion(mq.matches);
    const onChange = (event: MediaQueryListEvent) => setReduceMotion(event.matches);
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);

  const openProjects = projects.filter((p) => p.status === 'OPEN' || p.status === 'ACTIVE');
  const totalOpenSlots = projects.reduce((sum, p) => sum + calculateOpenSlotCount(p), 0);
  const readyToolsCount = tools.filter((t) => t.status === 'PRODUCTION_READY').length;

  const activeStage = WORKFLOW_STAGES.find((s) => s.id === activeStageId) ?? WORKFLOW_STAGES[0];
  const primaryCtaTo = isAuthenticated ? '/dashboard' : '/projects';
  const primaryCtaLabel = isAuthenticated ? 'Open workspace' : 'Explore projects';

  const handleHeroPointerMove = (event: React.PointerEvent<HTMLElement>) => {
    if (reduceMotion) return;
    const rect = event.currentTarget.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;
    const nx = (event.clientX - rect.left) / rect.width - 0.5;
    const ny = (event.clientY - rect.top) / rect.height - 0.5;
    setParallax({ x: nx * -16, y: ny * -12 });
  };

  return (
    <div className="w-full bg-[#060607] text-[#fafafa]">
      {/* Flagship Editorial Hero with Liquid-Titanium Studio Art */}
      <section
        onPointerMove={handleHeroPointerMove}
        onPointerLeave={() => setParallax({ x: 0, y: 0 })}
        className="relative w-full min-h-[82vh] md:min-h-[88vh] bg-[#060607] overflow-hidden border-b border-gd-border flex flex-col justify-end"
      >
        <div
          className="absolute -inset-6 z-0 will-change-transform transition-transform duration-700 ease-out"
          style={{
            transform: reduceMotion
              ? 'none'
              : `translate3d(${parallax.x}px, ${parallax.y}px, 0) scale(1.04)`,
          }}
        >
          <img
            src={heroObsidianRibbon}
            alt="Sculptural liquid-titanium monochrome ribbon curving through obsidian space"
            referrerPolicy="no-referrer"
            className="w-full h-full object-cover object-center opacity-90"
          />
        </div>

        {/* Measured scrims ensuring effortless contrast for editorial copy */}
        <div
          aria-hidden="true"
          className="absolute inset-0 z-10 pointer-events-none"
          style={{
            background:
              'linear-gradient(95deg, rgba(6,6,7,0.92) 0%, rgba(6,6,7,0.72) 44%, rgba(6,6,7,0.18) 100%)',
          }}
        />
        <div
          aria-hidden="true"
          className="absolute inset-x-0 bottom-0 h-56 z-10 pointer-events-none bg-gradient-to-t from-[#060607] via-[#060607]/70 to-transparent"
        />

        {/* Editorial Lower-Left Composition */}
        <div className="relative z-20 max-w-[1360px] w-full mx-auto px-5 sm:px-8 lg:px-10 pb-16 sm:pb-20 lg:pb-24 pt-28">
          <div className="max-w-2xl space-y-6">
            <p className="text-xs font-medium tracking-[0.14em] text-zinc-400">
              Garuda Dynamics
            </p>

            <h1 className="font-display text-4xl sm:text-6xl lg:text-[64px] font-semibold tracking-[-0.035em] leading-[1.04] text-white [text-wrap:balance]">
              Where independent engineers ship production software.
            </h1>

            <p className="text-base sm:text-lg text-zinc-300 leading-relaxed max-w-xl font-normal">
              Join vetted product squads, submit code through structured lead review, and earn
              verified rewards as releases land.
            </p>

            <div className="pt-2">
              <Link
                to={primaryCtaTo}
                className="inline-flex items-center gap-2.5 h-12 px-7 rounded-full bg-white text-[#080809] text-sm font-semibold hover:bg-zinc-200 transition-colors whitespace-nowrap"
              >
                <span>{primaryCtaLabel}</span>
                <ArrowRight className="w-4 h-4" />
              </Link>
            </div>
          </div>
        </div>
      </section>

      {/* Interactive Workflow Showcase */}
      <section className="max-w-[1360px] mx-auto px-5 sm:px-8 lg:px-10 py-24 lg:py-32">
        <div className="max-w-2xl space-y-3 mb-14 lg:mb-16">
          <p className="text-xs font-medium tracking-[0.12em] text-zinc-500">How it works</p>
          <h2 className="font-display text-3xl sm:text-4xl lg:text-[44px] font-semibold tracking-[-0.03em] leading-[1.08] text-white [text-wrap:balance]">
            One clear path from first pull request to release.
          </h2>
        </div>

        <div className="grid lg:grid-cols-12 gap-10 lg:gap-14 items-stretch">
          {/* Selectable Workflow Index */}
          <div className="lg:col-span-5 flex flex-col divide-y divide-gd-border border-y border-gd-border">
            {WORKFLOW_STAGES.map((stage) => {
              const isActive = stage.id === activeStage.id;
              return (
                <button
                  key={stage.id}
                  type="button"
                  onClick={() => setActiveStageId(stage.id)}
                  aria-pressed={isActive}
                  className={`py-6 text-left transition-colors group ${
                    isActive ? 'text-white' : 'text-zinc-500 hover:text-zinc-200'
                  }`}
                >
                  <div className="flex items-baseline gap-4">
                    <span className="font-mono text-xs tabular-nums shrink-0 text-zinc-500">
                      {stage.index}.
                    </span>
                    <div className="space-y-1.5 min-w-0">
                      <p className="text-lg font-semibold tracking-[-0.015em]">{stage.title}</p>
                      <p
                        className={`text-sm leading-relaxed transition-colors ${
                          isActive ? 'text-zinc-300' : 'text-zinc-500 group-hover:text-zinc-400'
                        }`}
                      >
                        {stage.summary}
                      </p>
                    </div>
                  </div>
                </button>
              );
            })}
          </div>

          {/* Synchronized Stage Media & Narrative */}
          <div className="lg:col-span-7 flex flex-col justify-between gap-6">
            <div
              key={activeStage.id}
              className="gd-stage-fade flex-1 flex flex-col justify-between gap-6"
            >
              {activeStage.image ? (
                <div className="aspect-[16/10] w-full rounded-2xl overflow-hidden bg-[#111114] border border-gd-border">
                  <img
                    src={activeStage.image}
                    alt={activeStage.imageAlt || activeStage.title}
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-cover object-center"
                  />
                </div>
              ) : (
                <div className="aspect-[16/10] w-full rounded-2xl bg-[#111114] border border-gd-border p-8 sm:p-10 flex flex-col justify-between">
                  <div className="space-y-1">
                    <p className="text-xs font-mono text-zinc-500">Approval sequence</p>
                    <h3 className="text-xl sm:text-2xl font-semibold text-white tracking-[-0.02em]">
                      Accountable review before points are issued
                    </h3>
                  </div>

                  <div className="divide-y divide-gd-border border-y border-gd-border">
                    {[
                      {
                        step: '01',
                        actor: 'Contributor',
                        action: 'Links GitHub branch or PR and summarizes deliverables',
                      },
                      {
                        step: '02',
                        actor: 'Project Head',
                        action: 'Reviews implementation quality and forwards to Admin',
                      },
                      {
                        step: '03',
                        actor: 'Admin',
                        action: 'Approves delivery and credits points to the contributor ledger',
                      },
                    ].map((row) => (
                      <div key={row.step} className="py-4 flex items-center justify-between gap-4">
                        <div className="flex items-center gap-4 min-w-0">
                          <span className="font-mono text-xs tabular-nums text-zinc-500 shrink-0">
                            {row.step}
                          </span>
                          <div className="min-w-0">
                            <p className="text-sm font-semibold text-white">{row.actor}</p>
                            <p className="text-xs text-zinc-400 truncate sm:whitespace-normal">
                              {row.action}
                            </p>
                          </div>
                        </div>
                        <Check className="w-4 h-4 text-zinc-300 shrink-0" />
                      </div>
                    ))}
                  </div>
                </div>
              )}

              <div className="space-y-2 max-w-2xl">
                <p className="text-xs text-zinc-500 font-mono">{activeStage.caption}</p>
                <p className="text-base text-zinc-300 leading-relaxed">{activeStage.detail}</p>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Editorial Photography Spread */}
      <section className="border-t border-gd-border">
        <div className="max-w-[1360px] mx-auto px-5 sm:px-8 lg:px-10 py-24 lg:py-28 space-y-12">
          <div className="grid lg:grid-cols-12 gap-8 lg:gap-10 items-stretch">
            <article className="lg:col-span-7 flex flex-col gap-5">
              <div className="aspect-[16/10] lg:aspect-auto lg:h-[420px] w-full rounded-2xl overflow-hidden bg-[#111114] border border-gd-border">
                <img
                  src={opticalGlassPrism}
                  alt="Precision dark glass slabs refracting light across slate"
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover object-center"
                />
              </div>
              <div className="space-y-2 max-w-xl">
                <h3 className="text-2xl font-semibold tracking-[-0.02em] text-white">
                  Role-based access, without the noise
                </h3>
                <p className="text-sm sm:text-base text-zinc-400 leading-relaxed">
                  Contributors focus on building and submitting work. Project Heads manage review
                  queues, calls, and squad invites. Administration controls live exclusively in
                  authorized hands.
                </p>
              </div>
            </article>

            <article className="lg:col-span-5 flex flex-col gap-5">
              <div className="aspect-[4/3] lg:aspect-auto lg:h-[420px] w-full rounded-2xl overflow-hidden bg-[#111114] border border-gd-border">
                <img
                  src={archAluminumFins}
                  alt="Architectural brushed aluminum fins under diffused daylight"
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover object-center"
                />
              </div>
              <div className="space-y-2">
                <h3 className="text-2xl font-semibold tracking-[-0.02em] text-white">
                  Dynamic teams and open discovery
                </h3>
                <p className="text-sm sm:text-base text-zinc-400 leading-relaxed">
                  Define custom project roles as requirements evolve, and search community threads
                  by any topic instead of rigid categories.
                </p>
              </div>
            </article>
          </div>
        </div>
      </section>

      {/* Quiet Live Metrics Strip */}
      <section aria-label="Platform activity" className="border-t border-gd-border">
        <div className="max-w-[1360px] mx-auto px-5 sm:px-8 lg:px-10 py-14 grid grid-cols-2 lg:grid-cols-4 gap-y-8 gap-x-8">
          {[
            { label: 'Active projects', value: openProjects.length },
            { label: 'Open role slots', value: totalOpenSlots },
            { label: 'Work submissions', value: workSubmissions.length },
            { label: 'Published tools', value: readyToolsCount },
          ].map((item) => (
            <div key={item.label} className="space-y-1.5">
              <p className="font-display text-3xl sm:text-4xl font-semibold font-mono tabular-nums text-white">
                {item.value}
              </p>
              <p className="text-xs text-zinc-500">{item.label}</p>
            </div>
          ))}
        </div>
      </section>

      {/* Closing Section */}
      <section className="border-t border-gd-border bg-[#080809]">
        <div className="max-w-3xl mx-auto px-5 sm:px-8 py-24 text-center space-y-6">
          <h2 className="font-display text-3xl sm:text-5xl font-semibold tracking-[-0.03em] text-white leading-[1.08] [text-wrap:balance]">
            Ready to contribute to your next engineering squad?
          </h2>
          <div>
            <Link
              to="/projects"
              className="inline-flex items-center gap-2 h-11 px-6 rounded-full border border-zinc-600 text-white text-sm font-medium hover:bg-white hover:text-[#080809] hover:border-white transition-colors whitespace-nowrap"
            >
              <span>Browse open projects</span>
              <ArrowRight className="w-4 h-4" />
            </Link>
          </div>
        </div>
      </section>
    </div>
  );
}
