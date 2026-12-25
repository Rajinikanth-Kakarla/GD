import { useEffect, useState, useCallback, useRef } from 'react';
import { X, Clock, CheckCircle2, AlertTriangle, ArrowRight } from 'lucide-react';
import type {
  AssessmentQuestionPublic,
  AssessmentResult,
  Project,
  RoleType,
} from '../types/domain';
import { useApp } from '../context/AppContext';

interface ExamModalProps {
  project: Project;
  roleType: RoleType;
  onClose: () => void;
  onAssigned: () => void;
}

export function ExamModal({ project, roleType, onClose, onAssigned }: ExamModalProps) {
  const { assignAfterExamPass, pushToast } = useApp();
  const examSurfaceRef = useRef<HTMLDivElement>(null);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [questions, setQuestions] = useState<AssessmentQuestionPublic[]>([]);
  const [answers, setAnswers] = useState<Record<string, number>>({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [secondsLeft, setSecondsLeft] = useState(180);
  const [submitting, setSubmitting] = useState(false);
  const [result, setResult] = useState<AssessmentResult | null>(null);

  // Fullscreen is a best-effort focus mode; browsers cannot reliably block inspection.
  useEffect(() => {
    const syncFullscreen = () => setIsFullscreen(document.fullscreenElement === examSurfaceRef.current);
    document.addEventListener('fullscreenchange', syncFullscreen);
    return () => document.removeEventListener('fullscreenchange', syncFullscreen);
  }, []);

  useEffect(() => {
    const blockCommonShortcuts = (event: KeyboardEvent) => {
      const key = event.key.toLowerCase();
      const blocked = event.key === 'F12' ||
        (event.ctrlKey && event.shiftKey && ['i', 'j', 'c'].includes(key)) ||
        (event.metaKey && event.altKey && ['i', 'j', 'c'].includes(key)) ||
        ((event.ctrlKey || event.metaKey) && key === 'u');
      if (blocked) { event.preventDefault(); event.stopPropagation(); }
    };
    const blockContextMenu = (event: MouseEvent) => event.preventDefault();
    document.addEventListener('keydown', blockCommonShortcuts, true);
    const surface = examSurfaceRef.current;
    surface?.addEventListener('contextmenu', blockContextMenu);
    return () => {
      document.removeEventListener('keydown', blockCommonShortcuts, true);
      surface?.removeEventListener('contextmenu', blockContextMenu);
    };
  }, []);

  const enterFullscreen = async () => {
    const surface = examSurfaceRef.current;
    if (!surface) return;
    try {
      if (document.fullscreenElement !== surface) await surface.requestFullscreen();
    } catch {
      pushToast('Fullscreen is unavailable in this browser. You can continue in the exam window.', 'info');
    }
  };

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError(null);
    fetch(`/api/assessments/${encodeURIComponent(project.projectId)}/${encodeURIComponent(roleType)}`)
      .then(async (res) => {
        if (!res.ok) throw new Error('Assessment request failed (' + res.status + '). Check that the assessment API is available.');
        const contentType = res.headers.get('content-type') || '';
        if (!contentType.includes('application/json')) throw new Error('Assessment API returned a non-JSON response. The API may not be deployed at this address.');
        return res.json();
      })
      .then((json) => {
        if (!active) return;
        if (!json.ok || !Array.isArray(json.questions)) {
          throw new Error(json.error || 'Could not load role assessment.');
        }
        setQuestions(json.questions);
        const totalTime = json.questions.reduce(
          (sum: number, q: AssessmentQuestionPublic) => sum + (q.timeLimitSec || 45),
          0,
        );
        setSecondsLeft(Math.max(60, totalTime));
      })
      .catch((err) => {
        if (!active) return;
        setError(err instanceof Error ? err.message : 'Unable to load assessment.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [project.projectId, roleType]);

  const handleSubmit = useCallback(async () => {
    if (submitting || result) return;
    setSubmitting(true);
    setError(null);
    try {
      const res = await fetch('/api/assessments/grade', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          projectId: project.projectId,
          roleType,
          answers,
        }),
      });
      if (!res.ok) throw new Error('Grading request failed (' + res.status + ').');
      const contentType = res.headers.get('content-type') || '';
      if (!contentType.includes('application/json')) throw new Error('Grading API returned a non-JSON response.');
      const json = await res.json();
      if (!json.ok || !json.result) {
        throw new Error(json.error || 'Grading failed.');
      }
      setResult(json.result as AssessmentResult);
      if (json.result.passed) {
        await assignAfterExamPass(project.projectId, roleType, json.result.scorePct);
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Could not submit assessment.';
      setError(msg);
      pushToast(msg, 'error');
    } finally {
      setSubmitting(false);
    }
  }, [answers, assignAfterExamPass, project.projectId, pushToast, result, roleType, submitting]);

  useEffect(() => {
    if (loading || result || questions.length === 0) return;
    if (secondsLeft <= 0) {
      void handleSubmit();
      return;
    }
    const timer = window.setInterval(() => {
      setSecondsLeft((prev) => Math.max(0, prev - 1));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [handleSubmit, loading, questions.length, result, secondsLeft]);

  const mins = Math.floor(secondsLeft / 60);
  const secs = secondsLeft % 60;
  const answeredCount = Object.keys(answers).length;

  return (
    <div
      ref={examSurfaceRef}
      className="fixed inset-0 z-50 flex items-center justify-center bg-gd-overlay backdrop-blur-sm p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="exam-modal-title"
    >
      <div className="w-full max-w-2xl max-h-[90vh] flex flex-col bg-gd-surface border border-gd-border rounded-xl overflow-hidden shadow-2xl">
        {/* Header */}
        <div className="flex items-center justify-between gap-4 px-6 py-4 border-b border-gd-border">
          <div className="min-w-0">
            <h2 id="exam-modal-title" className="text-lg font-semibold text-gd-text truncate">
              {roleType} Assessment — {project.title}
            </h2>
            <p className="text-xs text-gd-text-muted mt-0.5">
              Timed assessment · Minimum 70% required to unlock squad slot
            </p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            {!result && !loading && (
              <button type="button" onClick={() => void enterFullscreen()} className="px-2.5 py-1.5 text-xs rounded-md border border-gd-border-strong text-gd-text-secondary hover:text-gd-text hover:bg-gd-surface-hover">
                {isFullscreen ? 'Fullscreen on' : 'Enter fullscreen'}
              </button>
            )}
            {!result && !loading && (
              <div className="flex items-center gap-1.5 text-xs font-mono tabular-nums text-gd-accent-text bg-gd-accent-soft border border-gd-accent/25 px-2.5 py-1 rounded-md">
                <Clock className="w-3.5 h-3.5" />
                <span>
                  {String(mins).padStart(2, '0')}:{String(secs).padStart(2, '0')}
                </span>
              </div>
            )}
            <button
              type="button"
              onClick={onClose}
              aria-label="Close assessment modal"
              className="p-1.5 rounded-md text-gd-text-muted hover:text-gd-text hover:bg-gd-surface-hover transition-colors"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto px-6 py-5 space-y-6">
          {!result && !loading && (
            <div className="rounded-lg border border-gd-border bg-gd-bg px-3 py-2 text-xs text-gd-text-muted">
              Focus mode: fullscreen and common inspection shortcuts are discouraged. Browser developer tools and page inspection cannot be reliably blocked.
              {!isFullscreen && <button type="button" onClick={() => void enterFullscreen()} className="ml-2 underline text-gd-text">Enter fullscreen</button>}
            </div>
          )}
          {loading && (
            <div className="space-y-4">
              {[1, 2, 3].map((i) => (
                <div key={i} className="h-24 rounded-lg bg-gd-bg/80 animate-pulse border border-gd-border" />
              ))}
            </div>
          )}

          {error && (
            <div className="p-4 rounded-lg border border-rose-500/30 bg-rose-500/10 text-sm text-rose-500">
              {error}
            </div>
          )}

          {!loading && result && (
            <div className="py-6 text-center space-y-4">
              <div className="flex justify-center">
                {result.passed ? (
                  <CheckCircle2 className="w-12 h-12 text-white" />
                ) : (
                  <AlertTriangle className="w-12 h-12 text-zinc-400" />
                )}
              </div>
              <div>
                <p className="text-3xl font-bold font-mono tabular-nums text-gd-text">
                  {result.scorePct}%
                </p>
                <p className="text-sm font-medium text-gd-text mt-1">
                  {result.passed ? 'Assessment Passed — Squad Unlocked' : 'Below Passing Threshold'}
                </p>
                <p className="text-sm text-gd-text-muted mt-2 max-w-md mx-auto">{result.feedback}</p>
              </div>
              <p className="text-xs font-mono tabular-nums text-gd-text-muted">
                {result.correctCount} of {result.questionCount} correct · {result.earnedPoints}/
                {result.totalPoints} points
              </p>
              <div className="pt-2 flex items-center justify-center gap-3">
                {result.passed ? (
                  <button
                    type="button"
                    onClick={() => {
                      onAssigned();
                      onClose();
                    }}
                    className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-medium rounded-lg bg-gd-positive-solid text-gd-positive-contrast hover:bg-gd-positive-hover transition-colors"
                  >
                    <span>Open Dashboard</span>
                    <ArrowRight className="w-4 h-4" />
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={onClose}
                    className="px-5 py-2.5 text-sm font-medium rounded-lg border border-gd-border-strong text-gd-text hover:bg-gd-surface-hover transition-colors"
                  >
                    Close and review
                  </button>
                )}
              </div>
            </div>
          )}

          {!loading &&
            !result &&
            questions.map((q, idx) => (
              <fieldset key={q.questionId} className="space-y-3">
                <legend className="text-sm font-medium text-gd-text leading-relaxed">
                  <span className="font-mono text-gd-accent-text mr-2 tabular-nums">
                    {String(idx + 1).padStart(2, '0')}.
                  </span>
                  {q.questionText}
                </legend>
                <div className="grid gap-2">
                  {q.options.map((opt, optIdx) => {
                    const selected = answers[q.questionId] === optIdx;
                    return (
                      <label
                        key={optIdx}
                        className={`flex items-center gap-3 px-4 py-3 rounded-lg border text-sm cursor-pointer transition-colors ${
                          selected
                            ? 'bg-gd-accent-soft border-gd-accent text-gd-text'
                            : 'bg-gd-bg border-gd-border text-gd-text-secondary hover:border-gd-border-strong'
                        }`}
                      >
                        <input
                          type="radio"
                          name={q.questionId}
                          checked={selected}
                          onChange={() => setAnswers((prev) => ({ ...prev, [q.questionId]: optIdx }))}
                          className="accent-white"
                        />
                        <span>{opt}</span>
                      </label>
                    );
                  })}
                </div>
              </fieldset>
            ))}
        </div>

        {/* Footer */}
        {!loading && !result && (
          <div className="flex items-center justify-between gap-4 px-6 py-4 border-t border-gd-border bg-gd-bg/60">
            <span className="text-xs font-mono tabular-nums text-gd-text-muted">
              {answeredCount} / {questions.length} answered
            </span>
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 text-sm font-medium text-gd-text-secondary hover:text-gd-text transition-colors"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => void handleSubmit()}
                disabled={submitting || answeredCount === 0}
                className="px-5 py-2 text-sm font-medium rounded-lg bg-gd-accent text-gd-accent-contrast hover:bg-gd-accent-hover disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
              >
                {submitting ? 'Grading...' : 'Submit assessment'}
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
