import { useMemo, useState } from 'react';
import {
  ArrowBigUp,
  MessageSquare,
  Plus,
  Send,
  X,
  GitBranch,
  ExternalLink,
  Search,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import {
  extractCommunityTopics,
  filterCommunityPosts,
  formatGithubRepoLabel,
  formatShortDate,
  sanitizeGithubUrl,
} from '../utils/garudaLogic';

export function Community() {
  const { posts, user, isAuthenticated, createPost, togglePostUpvote, replyToPost, pushToast } =
    useApp();
  const [searchQuery, setSearchQuery] = useState('');
  const [createOpen, setCreateOpen] = useState(false);
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [replyDrafts, setReplyDrafts] = useState<Record<string, string>>({});

  // Create form with dynamic freeform topic input
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [topicTag, setTopicTag] = useState('');
  const [githubRepoUrl, setGithubRepoUrl] = useState('');

  const dynamicTopics = useMemo(() => extractCommunityTopics(posts), [posts]);
  const visiblePosts = useMemo(
    () => filterCommunityPosts(posts, searchQuery),
    [posts, searchQuery],
  );

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (title.trim().length < 3 || body.trim().length < 5) {
      pushToast('Please enter a title and message body.', 'error');
      return;
    }
    await createPost({
      title,
      body,
      topicTag: topicTag.trim() || 'General',
      githubRepoUrl: githubRepoUrl.trim() || undefined,
    });
    setTitle('');
    setBody('');
    setTopicTag('');
    setGithubRepoUrl('');
    setCreateOpen(false);
  };

  const handleReplySubmit = async (postId: string, e: React.FormEvent) => {
    e.preventDefault();
    const text = (replyDrafts[postId] || '').trim();
    if (!text) return;
    await replyToPost(postId, text);
    setReplyDrafts((prev) => ({ ...prev, [postId]: '' }));
    setExpandedId(postId);
  };

  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-3xl sm:text-4xl font-semibold text-white tracking-[-0.03em]">
            Community forum
          </h1>
          <p className="text-sm text-gd-text-muted mt-1.5">
            Search any topic or start a thread with your own custom label.
          </p>
        </div>
        {isAuthenticated && (
          <button
            type="button"
            onClick={() => setCreateOpen(true)}
            className="inline-flex items-center gap-2 h-10 px-5 rounded-full bg-white text-[#080809] text-sm font-medium hover:bg-zinc-200 transition-colors whitespace-nowrap"
          >
            <Plus className="w-4 h-4" />
            <span>New post</span>
          </button>
        )}
      </div>

      {/* Dynamic Topic Search Bar */}
      <div className="space-y-3 pb-5 border-b border-gd-border">
        <label className="relative block max-w-2xl">
          <span className="sr-only">Search discussions and topics</span>
          <Search className="w-4 h-4 text-gd-text-subtle absolute left-4 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search any topic, title, keyword, or author..."
            className="w-full h-11 pl-11 pr-4 text-sm rounded-full bg-gd-surface border border-gd-border-strong text-white placeholder:text-gd-text-subtle focus:outline-none focus:border-white transition-colors"
          />
        </label>

        {/* Quick-filter chips generated dynamically ONLY from live posts */}
        {dynamicTopics.length > 0 && (
          <div className="flex flex-wrap items-center gap-2" aria-label="Active topics">
            {searchQuery.trim() !== '' && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                className="px-3 py-1 text-xs font-medium rounded-full border border-gd-border-strong text-white hover:bg-gd-surface-hover transition-colors"
              >
                Clear
              </button>
            )}
            {dynamicTopics.map((topic) => {
              const active = searchQuery.trim().toLowerCase() === topic.toLowerCase();
              return (
                <button
                  key={topic}
                  type="button"
                  onClick={() => setSearchQuery(active ? '' : topic)}
                  className={`px-3 py-1 text-xs font-mono rounded-full border transition-colors ${
                    active
                      ? 'bg-white text-[#080809] border-white'
                      : 'bg-gd-surface border-gd-border text-gd-text-muted hover:text-white hover:border-gd-border-strong'
                  }`}
                >
                  {topic}
                </button>
              );
            })}
          </div>
        )}
      </div>

      {/* Posts list */}
      <div className="space-y-4">
        {visiblePosts.length === 0 ? (
          <div className="p-12 rounded-2xl bg-gd-surface border border-gd-border text-center space-y-2.5">
            <MessageSquare className="w-7 h-7 text-gd-text-subtle mx-auto" />
            <p className="text-base font-medium text-white">
              {posts.length === 0 ? 'No discussions yet' : 'No matching discussions'}
            </p>
            <p className="text-sm text-gd-text-muted max-w-md mx-auto">
              {posts.length === 0
                ? isAuthenticated
                  ? 'Start a new thread under any topic you choose.'
                  : 'Sign in with Google to start a thread under any topic.'
                : 'Try searching a different topic or clearing your search query.'}
            </p>
          </div>
        ) : (
          visiblePosts.map((post) => {
            const hasUpvoted = Boolean(user.uid) && post.upvotedBy.includes(user.uid);
            const isOpen = expandedId === post.postId;
            return (
              <article
                key={post.postId}
                className="rounded-2xl bg-gd-surface border border-gd-border p-6 space-y-4"
              >
                <div className="flex items-start gap-4">
                  <button
                    type="button"
                    onClick={() => void togglePostUpvote(post.postId)}
                    aria-pressed={hasUpvoted}
                    aria-label={`Upvote ${post.title}`}
                    className={`flex flex-col items-center justify-center w-12 py-2 rounded-xl border text-xs font-mono tabular-nums transition-colors shrink-0 ${
                      hasUpvoted
                        ? 'bg-white border-white text-[#080809]'
                        : 'bg-gd-bg border-gd-border text-gd-text-muted hover:text-white hover:border-gd-border-strong'
                    }`}
                  >
                    <ArrowBigUp className="w-4 h-4" />
                    <span>{post.upvotes}</span>
                  </button>

                  <div className="flex-1 min-w-0 space-y-2">
                    <p className="text-xs text-gd-text-muted">
                      <span className="text-white font-mono">{post.topicTag}</span>{' '}
                      <span aria-hidden="true">·</span> {post.authorName}{' '}
                      <span aria-hidden="true">·</span> {formatShortDate(post.createdAt)}
                    </p>
                    <h2 className="text-lg font-semibold text-white">{post.title}</h2>
                    <p className="text-sm text-gd-text-secondary leading-relaxed whitespace-pre-line">
                      {post.body}
                    </p>
                    {post.githubRepoUrl && sanitizeGithubUrl(post.githubRepoUrl) && (
                      <a
                        href={sanitizeGithubUrl(post.githubRepoUrl)!}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full border border-gd-border-strong bg-gd-bg text-xs font-mono text-white hover:border-white transition-colors"
                      >
                        <GitBranch className="w-3.5 h-3.5 text-gd-text-muted" />
                        <span>{formatGithubRepoLabel(post.githubRepoUrl)}</span>
                        <ExternalLink className="w-3 h-3 text-gd-text-muted" />
                      </a>
                    )}

                    <div className="pt-2 flex items-center gap-4">
                      <button
                        type="button"
                        onClick={() => setExpandedId(isOpen ? null : post.postId)}
                        className="inline-flex items-center gap-1.5 text-xs font-medium text-gd-text-muted hover:text-white transition-colors"
                      >
                        <MessageSquare className="w-3.5 h-3.5" />
                        <span className="tabular-nums">
                          {post.replies.length}{' '}
                          {post.replies.length === 1 ? 'reply' : 'replies'}
                        </span>
                      </button>
                    </div>
                  </div>
                </div>

                {isOpen && (
                  <div className="pl-16 pt-4 border-t border-gd-border space-y-4">
                    {post.replies.length === 0 ? (
                      <p className="text-xs text-gd-text-subtle">No replies yet. Add your perspective.</p>
                    ) : (
                      <div className="space-y-3">
                        {post.replies.map((reply) => (
                          <div
                            key={reply.replyId}
                            className="p-3.5 rounded-xl bg-gd-bg border border-gd-border space-y-1"
                          >
                            <p className="text-xs text-gd-text-muted">
                              <span className="text-white font-medium">{reply.authorName}</span>{' '}
                              <span aria-hidden="true">·</span> {formatShortDate(reply.createdAt)}
                            </p>
                            <p className="text-sm text-gd-text-secondary">{reply.text}</p>
                          </div>
                        ))}
                      </div>
                    )}

                    <form
                      onSubmit={(e) => void handleReplySubmit(post.postId, e)}
                      className="flex items-center gap-2"
                    >
                      <input
                        type="text"
                        value={replyDrafts[post.postId] || ''}
                        onChange={(e) =>
                          setReplyDrafts((prev) => ({ ...prev, [post.postId]: e.target.value }))
                        }
                        placeholder="Write a reply..."
                        aria-label={`Reply to ${post.title}`}
                        className="flex-1 px-3.5 py-2 text-sm rounded-full bg-gd-bg border border-gd-border-strong text-white placeholder:text-gd-text-subtle focus:outline-none focus:border-white"
                      />
                      <button
                        type="submit"
                        className="inline-flex items-center gap-1.5 h-9 px-4 rounded-full bg-white text-[#080809] text-xs font-semibold hover:bg-zinc-200 transition-colors"
                      >
                        <Send className="w-3.5 h-3.5" />
                        <span>Reply</span>
                      </button>
                    </form>
                  </div>
                )}
              </article>
            );
          })
        )}
      </div>

      {/* Create Post Modal */}
      {createOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="new-post-title"
        >
          <form
            onSubmit={(e) => void handleCreate(e)}
            className="w-full max-w-lg bg-[#111114] border border-gd-border-strong rounded-2xl overflow-hidden shadow-2xl"
          >
            <div className="flex items-center justify-between px-6 py-4 border-b border-gd-border">
              <h2 id="new-post-title" className="text-lg font-semibold text-white">
                Start a discussion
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
            <div className="p-6 space-y-4">
              <label className="block space-y-1.5">
                <span className="text-xs font-medium text-gd-text-secondary">
                  Topic (enter any topic)
                </span>
                <input
                  required
                  list="dynamic-community-topics"
                  value={topicTag}
                  onChange={(e) => setTopicTag(e.target.value)}
                  placeholder="e.g. WebGL, Backend, Rust, Design Systems..."
                  className="w-full px-3.5 py-2 text-sm rounded-lg bg-gd-bg border border-gd-border-strong text-white placeholder:text-gd-text-subtle focus:outline-none focus:border-white"
                />
                <datalist id="dynamic-community-topics">
                  {dynamicTopics.map((t) => (
                    <option key={t} value={t} />
                  ))}
                </datalist>
              </label>

              <label className="block space-y-1.5">
                <span className="text-xs font-medium text-gd-text-secondary">Title</span>
                <input
                  required
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="Clear, specific headline..."
                  className="w-full px-3.5 py-2 text-sm rounded-lg bg-gd-bg border border-gd-border-strong text-white focus:outline-none focus:border-white"
                />
              </label>

              <label className="block space-y-1.5">
                <span className="text-xs font-medium text-gd-text-secondary">Body</span>
                <textarea
                  required
                  rows={5}
                  value={body}
                  onChange={(e) => setBody(e.target.value)}
                  placeholder="Share context, architecture trade-offs, or questions..."
                  className="w-full px-3.5 py-2 text-sm rounded-lg bg-gd-bg border border-gd-border-strong text-white focus:outline-none focus:border-white"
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
                Publish post
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
