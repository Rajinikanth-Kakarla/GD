import { useEffect, useMemo, useState } from 'react';
import { collection, deleteDoc, doc, getDoc, setDoc } from 'firebase/firestore';
import { Plus, Save, Trash2 } from 'lucide-react';
import { db } from '../lib/firebase';
import type { Project } from '../types/domain';

interface QuestionDraft {
  questionId: string;
  questionText: string;
  options: string[];
  correctIndex: number;
  points: number;
  timeLimitSec: number;
}
interface AssessmentDocument {
  assessmentId: string;
  projectId: string;
  roleType: string;
  status: 'DRAFT' | 'PUBLISHED' | 'INACTIVE';
  passingPercentage: number;
  durationMinutes: number;
  questions: QuestionDraft[];
  updatedAt: string;
}
const blankQuestion = (): QuestionDraft => ({
  questionId: `Q-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
  questionText: '',
  options: ['', '', '', ''],
  correctIndex: 0,
  points: 1,
  timeLimitSec: 60,
});
const assessmentIdFor = (projectId: string, role: string) =>
  `A-${projectId}-${role.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`.slice(0, 120);

export function AdminAssessmentManager({ projects }: { projects: Project[] }) {
  const [projectId, setProjectId] = useState(projects[0]?.projectId || '');
  const selectedProject = projects.find((p) => p.projectId === projectId);
  const roles = useMemo(() => Object.keys(selectedProject?.openSlots || {}), [selectedProject]);
  const [roleType, setRoleType] = useState(roles[0] || '');
  const [questions, setQuestions] = useState<QuestionDraft[]>([blankQuestion()]);
  const [passingPercentage, setPassingPercentage] = useState(70);
  const [durationMinutes, setDurationMinutes] = useState(30);
  const [preview, setPreview] = useState(false);
  const [status, setStatus] = useState<AssessmentDocument['status']>('DRAFT');
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState('');

  useEffect(() => {
    if (!roles.includes(roleType)) setRoleType(roles[0] || '');
  }, [projectId, roles, roleType]);

  useEffect(() => {
    let active = true;
    const load = async () => {
      if (!projectId || !roleType) {
        setQuestions([blankQuestion()]);
        setStatus('DRAFT');
        return;
      }
      setLoading(true);
      setMessage('');
      try {
        const id = assessmentIdFor(projectId, roleType);
        const snapshot = await getDoc(doc(collection(db, 'assessments'), id));
        if (!active) return;
        if (snapshot.exists()) {
          const data = snapshot.data() as AssessmentDocument;
          setQuestions(data.questions?.length ? data.questions : [blankQuestion()]);
          setPassingPercentage(data.passingPercentage ?? 70);
          setDurationMinutes(data.durationMinutes ?? 30);
          setStatus(data.status ?? 'DRAFT');
        } else {
          setQuestions([blankQuestion()]);
          setPassingPercentage(70);
          setDurationMinutes(30);
          setStatus('DRAFT');
        }
      } catch {
        if (active) setMessage('Could not load assessment. Check Firestore access and rules.');
      } finally {
        if (active) setLoading(false);
      }
    };
    void load();
    return () => { active = false; };
  }, [projectId, roleType]);

  const updateQuestion = (id: string, patch: Partial<QuestionDraft>) =>
    setQuestions((current) => current.map((q) => q.questionId === id ? { ...q, ...patch } : q));

  const save = async (nextStatus: AssessmentDocument['status']) => {
    if (!projectId || !roleType) return;
    if (questions.length === 0 || questions.some((q) =>
      !q.questionText.trim() || q.options.length !== 4 || q.options.some((o) => !o.trim())
    )) {
      setMessage('Complete every question and all four answer options before saving.');
      return;
    }
    setSaving(true);
    setMessage('');
    const id = assessmentIdFor(projectId, roleType);
    const data: AssessmentDocument = {
      assessmentId: id, projectId, roleType, status: nextStatus,
      passingPercentage: Math.round(Math.min(100, Math.max(1, Number(passingPercentage) || 70))),
      durationMinutes: Math.round(Math.min(240, Math.max(1, Number(durationMinutes) || 30))),
      questions: questions.map((question) => ({
        ...question,
        points: Math.round(Math.min(1000, Math.max(1, Number(question.points) || 1))),
        timeLimitSec: Math.round(Math.min(3600, Math.max(10, Number(question.timeLimitSec) || 60))),
      })),
      updatedAt: new Date().toISOString(),
    };
    try {
      await setDoc(doc(collection(db, 'assessments'), id), data);
      setStatus(nextStatus);
      setMessage(nextStatus === 'PUBLISHED' ? 'Assessment published.' : nextStatus === 'INACTIVE' ? 'Assessment deactivated.' : 'Draft saved.');
    } catch (error) {
      console.error('Assessment save failed:', error);
      const firebaseError = error as { code?: string; message?: string };
      setMessage(
        `Save failed (${firebaseError.code || 'unknown'}): ${firebaseError.message || 'Unknown error'}`,
      );
    } finally {
      setSaving(false);
    }
  };

  const removeAssessment = async () => {
    if (!projectId || !roleType || !window.confirm('Delete this assessment permanently?')) return;
    try {
      await deleteDoc(doc(collection(db, 'assessments'), assessmentIdFor(projectId, roleType)));
      setQuestions([blankQuestion()]);
      setPassingPercentage(70);
      setDurationMinutes(30);
      setStatus('DRAFT');
      setMessage('Assessment deleted.');
    } catch {
      setMessage('Delete failed. Check Admin permissions and Firestore rules.');
    }
  };

  return (
    <section className="space-y-4 pt-6 border-t border-gd-border">
      <div>
        <h2 className="text-xl font-semibold text-white">Assessment Manager</h2>
        <p className="text-xs text-gd-text-muted mt-1">Create role-specific multiple-choice assessments. Published answer keys are readable by the static client and are not confidential.</p>
      </div>
      <div className="rounded-2xl bg-gd-surface border border-gd-border p-5 space-y-4">
        <div className="grid md:grid-cols-2 gap-3">
          <label className="space-y-1 text-xs text-gd-text-muted">
            <span className="block">Project</span>
            <select value={projectId} onChange={(e) => setProjectId(e.target.value)} className="w-full px-3 py-2 rounded-lg bg-gd-bg border border-gd-border-strong text-white">
              <option value="">Select project</option>
              {projects.map((p) => <option key={p.projectId} value={p.projectId}>{p.title}</option>)}
            </select>
          </label>
          <label className="space-y-1 text-xs text-gd-text-muted">
            <span className="block">Role</span>
            <select value={roleType} onChange={(e) => setRoleType(e.target.value)} disabled={!roles.length} className="w-full px-3 py-2 rounded-lg bg-gd-bg border border-gd-border-strong text-white">
              {roles.map((role) => <option key={role} value={role}>{role}</option>)}
            </select>
          </label>
        </div>
        {!projects.length && <p className="text-sm text-gd-text-muted">Create a project with at least one role first.</p>}
        {!!selectedProject && !roles.length && <p className="text-sm text-gd-text-muted">This project has no configured roles yet.</p>}
        {!!roles.length && <>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <span className="text-xs text-gd-text-muted">Status: <strong className="text-white">{status}</strong></span>
            <div className="flex flex-wrap gap-3">
              <label className="flex items-center gap-2 text-xs text-gd-text-muted">Passing percentage
                <input type="number" min={1} max={100} value={passingPercentage} onChange={(e) => setPassingPercentage(Number(e.target.value))} className="w-20 px-2 py-1.5 rounded-lg bg-gd-bg border border-gd-border-strong text-white" />
              </label>
              <label className="flex items-center gap-2 text-xs text-gd-text-muted">Duration (minutes)
                <input type="number" min={1} max={240} value={durationMinutes} onChange={(e) => setDurationMinutes(Number(e.target.value))} className="w-20 px-2 py-1.5 rounded-lg bg-gd-bg border border-gd-border-strong text-white" />
              </label>
            </div>
          </div>
          {loading ? <p className="text-sm text-gd-text-muted">Loading assessment…</p> : questions.map((q, index) => (
            <article key={q.questionId} className="rounded-xl border border-gd-border bg-gd-bg p-4 space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-semibold text-white">Question {index + 1}</h3>
                <button type="button" onClick={() => setQuestions((current) => current.filter((item) => item.questionId !== q.questionId))} aria-label="Remove question" className="p-2 text-gd-text-muted hover:text-white"><Trash2 className="w-4 h-4" /></button>
              </div>
              <textarea rows={2} value={q.questionText} onChange={(e) => updateQuestion(q.questionId, { questionText: e.target.value })} placeholder="Enter question" className="w-full px-3 py-2 rounded-lg bg-gd-surface border border-gd-border-strong text-white text-sm" />
              <div className="grid sm:grid-cols-2 gap-2">
                {q.options.map((option, optionIndex) => <label key={optionIndex} className="flex items-center gap-2 text-xs text-gd-text-muted">
                  <input type="radio" name={q.questionId} checked={q.correctIndex === optionIndex} onChange={() => updateQuestion(q.questionId, { correctIndex: optionIndex })} />
                  <input value={option} onChange={(e) => updateQuestion(q.questionId, { options: q.options.map((value, i) => i === optionIndex ? e.target.value : value) })} placeholder={`Option ${optionIndex + 1}`} className="min-w-0 flex-1 px-2.5 py-2 rounded-lg bg-gd-surface border border-gd-border-strong text-white" />
                </label>)}
              </div>
              <div className="flex flex-wrap gap-3">
                <label className="text-xs text-gd-text-muted">Marks <input type="number" min={1} max={1000} value={q.points} onChange={(e) => updateQuestion(q.questionId, { points: Math.max(1, Number(e.target.value)) })} className="ml-2 w-20 px-2 py-1.5 rounded-lg bg-gd-surface border border-gd-border-strong text-white" /></label>
                <label className="text-xs text-gd-text-muted">Time (sec) <input type="number" min={10} max={3600} value={q.timeLimitSec} onChange={(e) => updateQuestion(q.questionId, { timeLimitSec: Math.max(10, Number(e.target.value)) })} className="ml-2 w-20 px-2 py-1.5 rounded-lg bg-gd-surface border border-gd-border-strong text-white" /></label>
              </div>
            </article>
          ))}
          <button type="button" onClick={() => setQuestions((current) => [...current, blankQuestion()])} className="inline-flex items-center gap-2 px-3 py-2 rounded-full border border-gd-border-strong text-xs text-white"><Plus className="w-3.5 h-3.5" />Add question</button>
          {preview && <div className="rounded-xl border border-gd-border p-4 space-y-3"><h3 className="text-sm font-semibold text-white">Applicant preview</h3><p className="text-xs text-gd-text-muted">{durationMinutes} minutes · Pass mark {passingPercentage}%</p>{questions.map((q, i) => <div key={q.questionId} className="space-y-2"><p className="text-sm text-white">{i + 1}. {q.questionText || 'Question text not entered'}</p>{q.options.map((option, j) => <p key={j} className="text-xs text-gd-text-muted">{String.fromCharCode(65 + j)}. {option || 'Empty option'}{q.correctIndex === j ? ' · Correct answer (Admin preview)' : ''}</p>)}</div>)}</div>}
          <div className="flex flex-wrap gap-2 border-t border-gd-border pt-4">
            <button type="button" onClick={() => setPreview((value) => !value)} className="px-4 py-2 rounded-full border border-gd-border-strong text-xs text-white">{preview ? 'Hide preview' : 'Preview'}</button>
            <button type="button" disabled={saving} onClick={() => void save('DRAFT')} className="inline-flex items-center gap-2 px-4 py-2 rounded-full border border-gd-border-strong text-xs text-white disabled:opacity-50"><Save className="w-3.5 h-3.5" />Save draft</button>
            <button type="button" disabled={saving} onClick={() => void save('PUBLISHED')} className="px-4 py-2 rounded-full bg-white text-[#080809] text-xs font-semibold disabled:opacity-50">Publish</button>
            <button type="button" disabled={saving || status !== 'PUBLISHED'} onClick={() => void save('INACTIVE')} className="px-4 py-2 rounded-full border border-gd-border-strong text-xs text-white disabled:opacity-50">Deactivate</button>
            <button type="button" disabled={saving} onClick={() => void removeAssessment()} className="px-4 py-2 rounded-full text-xs text-rose-400 hover:bg-rose-500/10">Delete</button>
          </div>
        </>}
        {message && <p role="status" className="text-xs text-gd-text-muted">{message}</p>}
      </div>
    </section>
  );
}
