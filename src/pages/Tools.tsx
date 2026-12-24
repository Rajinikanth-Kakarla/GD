import { useMemo, useState } from 'react';
import { ExternalLink, Plus, Search, X, Wrench } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { filterTools, sanitizeLaunchUrl } from '../utils/garudaLogic';
import type { ToolCategory } from '../types/domain';

export function Tools() {
  const { tools, submitTool, pushToast } = useApp();
  const [category, setCategory] = useState<ToolCategory>('OFFICIAL');
  const [query, setQuery] = useState('');
  const [modalOpen, setModalOpen] = useState(false);

  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [version, setVersion] = useState('1.0.0');
  const [launchUrl, setLaunchUrl] = useState('https://');

  const visible = useMemo(
    () => filterTools(tools, category, query),
    [tools, category, query],
  );

  const pendingCount = useMemo(
    () => tools.filter((t) => t.status === 'IN_REVIEW').length,
    [tools],
  );

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const safeUrl = sanitizeLaunchUrl(launchUrl);
    if (!safeUrl) {
      pushToast('Please provide a valid http(s) launch URL.', 'error');
      return;
    }
    await submitTool({ name, description, version, launchUrl: safeUrl });
    setName('');
    setDescription('');
    setVersion('1.0.0');
    setLaunchUrl('https://');
    setModalOpen(false);
  };

  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-3xl font-bold text-gd-text tracking-tight">Tools hub</h1>
          <p className="text-sm text-gd-text-muted mt-1">
            Production-ready utilities maintained by Garuda Core and vetted community contributors.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setModalOpen(true)}
          className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-gd-accent text-gd-accent-contrast text-sm font-semibold hover:bg-gd-accent-hover transition-colors whitespace-nowrap"
        >
          <Plus className="w-4 h-4" />
          <span>Submit tool</span>
        </button>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-4 pb-5 border-b border-gd-border">
        <div
          className="inline-flex items-center p-1 rounded-lg bg-gd-surface border border-gd-border"
          role="tablist"
          aria-label="Tool category"
        >
          <button
            type="button"
            role="tab"
            aria-selected={category === 'OFFICIAL'}
            onClick={() => setCategory('OFFICIAL')}
            className={`px-4 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
              category === 'OFFICIAL'
                ? 'bg-gd-accent text-gd-accent-contrast'
                : 'text-gd-text-muted hover:text-gd-text'
            }`}
          >
            Official Company Tools
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={category === 'COMMUNITY'}
            onClick={() => setCategory('COMMUNITY')}
            className={`px-4 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
              category === 'COMMUNITY'
                ? 'bg-gd-accent text-gd-accent-contrast'
                : 'text-gd-text-muted hover:text-gd-text'
            }`}
          >
            Community-Built Tools
          </button>
        </div>

        <div className="flex items-center gap-4 w-full sm:w-auto">
          {pendingCount > 0 && (
            <span className="text-xs font-mono text-gd-text-muted whitespace-nowrap">
              {pendingCount} in review
            </span>
          )}
          <label className="relative flex-1 sm:w-64">
            <span className="sr-only">Search tools</span>
            <Search className="w-4 h-4 text-gd-text-subtle absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search tools..."
              className="w-full pl-9 pr-3 py-2 text-sm rounded-lg bg-gd-surface border border-gd-border text-gd-text placeholder:text-gd-text-subtle focus:outline-none focus:border-gd-accent"
            />
          </label>
        </div>
      </div>

      {visible.length === 0 ? (
        <div className="p-10 rounded-xl bg-gd-surface border border-gd-border text-center space-y-3">
          <Wrench className="w-8 h-8 text-gd-text-subtle mx-auto" />
          <p className="text-base font-medium text-gd-text">
            {tools.length === 0 ? 'No tools published yet' : 'No matching tools'}
          </p>
          <p className="text-sm text-gd-text-muted">
            {tools.length === 0
              ? 'Submit a utility for review to populate the Tools Hub.'
              : 'No production-ready tools matched your filter.'}
          </p>
        </div>
      ) : (
        <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-5">
          {visible.map((tool) => {
            const safeUrl = sanitizeLaunchUrl(tool.launchUrl);
            return (
              <article
                key={tool.toolId}
                className="rounded-xl bg-gd-surface border border-gd-border p-6 flex flex-col justify-between gap-5"
              >
                <div className="space-y-2">
                  <p className="text-xs text-gd-text-muted">
                    <span className="text-gd-positive">Production ready</span>{' '}
                    <span aria-hidden="true">·</span>{' '}
                    <span className="font-mono">{tool.version}</span>
                  </p>
                  <h2 className="text-base font-semibold text-gd-text">{tool.name}</h2>
                  <p className="text-sm text-gd-text-muted leading-relaxed">{tool.description}</p>
                </div>

                <div className="pt-4 border-t border-gd-border flex items-center justify-between gap-3">
                  <span className="text-xs text-gd-text-subtle truncate">{tool.authorName}</span>
                  {safeUrl && (
                    <a
                      href={safeUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 text-xs font-medium text-gd-accent-text hover:opacity-80 whitespace-nowrap"
                    >
                      <span>Launch</span>
                      <ExternalLink className="w-3.5 h-3.5" />
                    </a>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      )}

      {/* Submit Tool Modal */}
      {modalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-gd-overlay backdrop-blur-sm p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="submit-tool-title"
        >
          <form
            onSubmit={(e) => void handleSubmit(e)}
            className="w-full max-w-lg bg-gd-surface border border-gd-border rounded-xl overflow-hidden shadow-2xl"
          >
            <div className="flex items-center justify-between px-6 py-4 border-b border-gd-border">
              <h2 id="submit-tool-title" className="text-lg font-semibold text-gd-text">
                Submit community tool
              </h2>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                aria-label="Close modal"
                className="p-1 text-gd-text-muted hover:text-gd-text"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-6 space-y-4">
              <p className="text-xs text-gd-text-muted">
                New submissions enter the review queue before appearing publicly in the Tools Hub.
              </p>
              <label className="block space-y-1.5">
                <span className="text-xs font-medium text-gd-text-secondary">Tool name</span>
                <input
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  className="w-full px-3 py-2 text-sm rounded-lg bg-gd-bg border border-gd-border-strong text-gd-text focus:outline-none focus:border-gd-accent"
                />
              </label>
              <label className="block space-y-1.5">
                <span className="text-xs font-medium text-gd-text-secondary">Description</span>
                <textarea
                  required
                  rows={3}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  className="w-full px-3 py-2 text-sm rounded-lg bg-gd-bg border border-gd-border-strong text-gd-text focus:outline-none focus:border-gd-accent"
                />
              </label>
              <div className="grid sm:grid-cols-3 gap-3">
                <label className="block space-y-1.5 sm:col-span-1">
                  <span className="text-xs font-medium text-gd-text-secondary">Version</span>
                  <input
                    required
                    value={version}
                    onChange={(e) => setVersion(e.target.value)}
                    className="w-full px-3 py-2 text-sm font-mono rounded-lg bg-gd-bg border border-gd-border-strong text-gd-text"
                  />
                </label>
                <label className="block space-y-1.5 sm:col-span-2">
                  <span className="text-xs font-medium text-gd-text-secondary">Launch URL</span>
                  <input
                    required
                    type="url"
                    value={launchUrl}
                    onChange={(e) => setLaunchUrl(e.target.value)}
                    placeholder="https://..."
                    className="w-full px-3 py-2 text-sm rounded-lg bg-gd-bg border border-gd-border-strong text-gd-text"
                  />
                </label>
              </div>
            </div>
            <div className="flex justify-end gap-3 px-6 py-4 border-t border-gd-border bg-gd-bg/60">
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="px-4 py-2 text-sm text-gd-text-secondary hover:text-gd-text"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-4 py-2 text-sm font-semibold rounded-lg bg-gd-accent text-gd-accent-contrast hover:bg-gd-accent-hover transition-colors"
              >
                Submit for review
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
