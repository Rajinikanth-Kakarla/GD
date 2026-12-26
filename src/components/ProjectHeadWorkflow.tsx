import { useCallback, useEffect, useMemo, useState } from 'react';
import { collection, doc, getDocs, query, updateDoc, where } from 'firebase/firestore';
import { Check, X, Crown, Send } from 'lucide-react';
import { db } from '../lib/firebase';
import type { Project, UserProfile } from '../types/domain';

type ApplicationStatus = 'PENDING' | 'OFFERED' | 'REJECTED' | 'ACCEPTED' | 'DECLINED' | 'ASSIGNED';
interface HeadApplication {
  applicationId: string;
  projectId: string;
  applicantId: string;
  applicantName: string;
  applicantEmail: string;
  message: string;
  scorePct?: number;
  source?: 'ASSESSMENT' | 'MANUAL';
  status: ApplicationStatus;
  createdAt: string;
  updatedAt: string;
}

export function ProjectHeadWorkflow({ projects, user, isAdmin }: {
  projects: Project[];
  user: UserProfile;
  isAdmin: boolean;
}) {
  const [applications, setApplications] = useState<HeadApplication[]>([]);
  const [messageByProject, setMessageByProject] = useState<Record<string, string>>({});
  const [busyId, setBusyId] = useState('');
  const [notice, setNotice] = useState('');

  const refresh = useCallback(async () => {
    if (!user.uid) return;
    try {
      const ref = collection(db, 'project_head_applications');
      const snap = isAdmin
        ? await getDocs(ref)
        : await getDocs(query(ref, where('applicantId', '==', user.uid)));
      setApplications(snap.docs.map((item) => item.data() as HeadApplication));
    } catch {
      setNotice('Could not load Project Head applications. Check Firestore rules.');
    }
  }, [isAdmin, user.uid]);

  useEffect(() => { void refresh(); }, [refresh]);

  const myApplications = useMemo(
    () => applications.filter((a) => a.applicantId === user.uid),
    [applications, user.uid],
  );

  const apply = async (project: Project) => {
    const id = `PHA-${project.projectId}-${user.uid}`.replace(/[^a-zA-Z0-9_-]/g, '-').slice(0, 128);
    const existing = myApplications.find((a) => a.projectId === project.projectId);
    if (existing && existing.status !== 'REJECTED' && existing.status !== 'DECLINED') {
      setNotice('You already have an active application for this project.');
      return;
    }
    setBusyId(id);
    setNotice('');
    const now = new Date().toISOString();
    const application: HeadApplication = {
      applicationId: id, projectId: project.projectId, applicantId: user.uid,
      applicantName: user.name, applicantEmail: user.email,
      message: (messageByProject[project.projectId] || '').trim(),
      status: 'PENDING', createdAt: now, updatedAt: now,
    };
    try {
      await updateDoc(doc(db, 'project_head_applications', id), application as never).catch(async () => {
        const { setDoc } = await import('firebase/firestore');
        await setDoc(doc(db, 'project_head_applications', id), application);
      });
      setNotice('Project Head application submitted.');
      await refresh();
    } catch {
      setNotice('Application failed. Confirm you are signed in and Firestore rules are deployed.');
    } finally { setBusyId(''); }
  };

  const changeStatus = async (application: HeadApplication, status: ApplicationStatus) => {
    setBusyId(application.applicationId);
    setNotice('');
    try {
      await updateDoc(doc(db, 'project_head_applications', application.applicationId), {
        status, updatedAt: new Date().toISOString(),
      });
      await refresh();
      setNotice(status === 'OFFERED' ? 'Offer sent to candidate.' : status === 'ACCEPTED' ? 'Offer accepted. Admin confirmation is required to complete the transfer.' : status === 'ASSIGNED' ? 'Project Head assigned.' : 'Application updated.');
    } catch {
      setNotice('Could not update this application. Check account permissions and Firestore rules.');
    } finally { setBusyId(''); }
  };

  const finalizeAssignment = async (application: HeadApplication) => {
    const project = projects.find((p) => p.projectId === application.projectId);
    if (!project || !isAdmin) return;
    setBusyId(application.applicationId);
    try {
      // Enforce one active Project Head project per candidate before changing ownership.
      const otherHeadProjects = await getDocs(query(
        collection(db, 'projects'),
        where('headUserId', '==', application.applicantId),
      ));
      const conflictingProject = otherHeadProjects.docs
        .map((item) => item.data() as Project)
        .find((item) => item.projectId !== project.projectId && item.status !== 'COMPLETED');
      if (conflictingProject) {
        setNotice(`This candidate already leads "${conflictingProject.title}". Reassign or revoke that appointment first.`);
        return;
      }
      await updateDoc(doc(db, 'projects', project.projectId), {
        headUserId: application.applicantId,
        headEmail: application.applicantEmail.toLowerCase(),
        headName: application.applicantName,
        updatedAt: new Date().toISOString(),
      });
      await changeStatus(application, 'ASSIGNED');
      setNotice(`${application.applicantName} is now Project Head of ${project.title}.`);
    } catch {
      setNotice('Assignment failed. Verify project update permissions.');
    } finally { setBusyId(''); }
  };

  if (!user.uid) return null;
  return (
    <section className="space-y-4 rounded-2xl border border-gd-border bg-gd-surface p-5">
      <div className="flex items-center gap-2">
        <Crown className="h-5 w-5 text-white" />
        <div>
          <h2 className="text-lg font-semibold text-white">Project Head applications</h2>
          <p className="text-xs text-gd-text-muted">{isAdmin ? 'Review applications, send offers, and confirm accepted transfers.' : 'Apply to lead a project or respond to an offer.'}</p>
        </div>
      </div>

      {!isAdmin && <div className="grid gap-3">
        {projects.map((project) => {
          const current = myApplications.find((a) => a.projectId === project.projectId);
          const isCurrentHead = project.headUserId === user.uid || project.headEmail?.toLowerCase() === user.email.toLowerCase();
          return <article key={project.projectId} className="rounded-xl border border-gd-border bg-gd-bg p-4 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <p className="text-sm font-semibold text-white">{project.title}</p>
              <span className="text-[11px] text-gd-text-muted">{isCurrentHead ? 'You are Project Head' : current?.status || 'No application'}</span>
            </div>
            {!isCurrentHead && (!current || current.status === 'REJECTED' || current.status === 'DECLINED') && <>
              <textarea value={messageByProject[project.projectId] || ''} onChange={(e) => setMessageByProject((prev) => ({ ...prev, [project.projectId]: e.target.value }))} placeholder="Why would you like to lead this project? (optional)" rows={2} className="w-full rounded-lg border border-gd-border bg-gd-surface px-3 py-2 text-xs text-white" />
              <button type="button" disabled={busyId.length > 0} onClick={() => void apply(project)} className="inline-flex items-center gap-2 rounded-full bg-white px-4 py-2 text-xs font-semibold text-black disabled:opacity-50"><Send className="h-3 w-3" />Apply for Project Head</button>
            </>}
            {current?.status === 'OFFERED' && <div className="flex gap-2"><button type="button" disabled={busyId.length > 0} onClick={() => void changeStatus(current, 'ACCEPTED')} className="rounded-full bg-white px-3 py-2 text-xs font-semibold text-black">Accept offer</button><button type="button" disabled={busyId.length > 0} onClick={() => void changeStatus(current, 'DECLINED')} className="rounded-full border border-gd-border px-3 py-2 text-xs text-white">Decline</button></div>}
            {current?.status === 'ACCEPTED' && <p className="text-xs text-emerald-300">Offer accepted. Waiting for project owner confirmation.</p>}
          </article>;
        })}
      </div>}

      {isAdmin && <div className="space-y-3">
        {applications.length === 0 && <p className="text-xs text-gd-text-muted">No Project Head applications yet.</p>}
        {applications.map((application) => {
          const project = projects.find((p) => p.projectId === application.projectId);
          return <article key={application.applicationId} className="rounded-xl border border-gd-border bg-gd-bg p-4 space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div><p className="text-sm font-semibold text-white">{application.applicantName}</p><p className="text-xs text-gd-text-muted">{application.applicantEmail} · {project?.title || application.projectId}</p></div>
              <span className="text-xs font-mono text-gd-text-muted">{application.status}</span>
            </div>
            {application.message && <p className="text-xs text-gd-text-secondary">{application.message}</p>}
            <div className="flex flex-wrap items-center gap-3 text-xs">
              {typeof application.scorePct === 'number' && (
                <span className="rounded-lg border border-gd-border px-3 py-2 text-white">
                  Reported assessment score: <strong>{application.scorePct}%</strong>
                </span>
              )}
              <span className="text-gd-text-muted">
                {application.source === 'ASSESSMENT' ? 'Assessment submission' : 'Manual application'}
              </span>
            </div>
            <div className="flex flex-wrap gap-2">
              {application.status === 'PENDING' && <>
                <button type="button" disabled={busyId.length > 0} onClick={() => void changeStatus(application, 'OFFERED')} className="inline-flex items-center gap-1 rounded-full bg-white px-3 py-2 text-xs font-semibold text-black"><Check className="h-3 w-3" />Send offer</button>
                <button type="button" disabled={busyId.length > 0} onClick={() => void changeStatus(application, 'REJECTED')} className="inline-flex items-center gap-1 rounded-full border border-gd-border px-3 py-2 text-xs text-white"><X className="h-3 w-3" />Reject</button>
              </>}
              {application.status === 'ACCEPTED' && <button type="button" disabled={busyId.length > 0} onClick={() => void finalizeAssignment(application)} className="rounded-full bg-white px-3 py-2 text-xs font-semibold text-black">Confirm Project Head transfer</button>}
            </div>
          </article>;
        })}
      </div>}
      {notice && <p role="status" className="text-xs text-gd-text-muted">{notice}</p>}
    </section>
  );
}
