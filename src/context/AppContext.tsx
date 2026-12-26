import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import {
  collection,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  setDoc,
  updateDoc,
  where,
  type DocumentData,
  type DocumentReference,
  type UpdateData,
} from 'firebase/firestore';
import type { User } from 'firebase/auth';
import {
  clearWorkspaceAccessToken,
  db,
  getWorkspaceAccessToken,
  handleFirestoreError,
  initFirebaseAuth,
  OperationType,
  signInWithGoogleWorkspace,
  signOutFirebase,
  testFirestoreConnection,
} from '../lib/firebase';
import {
  buildJitsiRoomUrl,
  computeNextBalance,
  computeProgressStatus,
  getInitials,
  parseEmailList,
  resolvePlatformRole,
  sanitizeGithubUrl,
  sanitizeLaunchUrl,
  toggleUpvoteList,
} from '../utils/garudaLogic';
import {
  fetchSheetsBootstrap,
  logFirebaseLoginToSheets,
  syncFirebaseUserToSheets,
  syncFirestoreRecordToSheets,
  type FirebaseMirrorCollection,
} from '../api/sheetsClient';
import type {
  Assignment,
  ChatMessage,
  CommunityPost,
  MeetingInvite,
  PlatformRole,
  PostTag,
  Project,
  RewardItem,
  RewardLedgerEntry,
  RoleType,
  ToastItem,
  ToolItem,
  UserProfile,
  WorkSubmission,
  WorkSubmissionStatus,
} from '../types/domain';

const ADMIN_EMAIL = 'rajinikanthkakarla.03@gmail.com';

const EMPTY_GUEST_USER: UserProfile = {
  uid: '',
  name: 'Guest',
  email: '',
  roleTitle: 'Not signed in',
  platformRole: 'GUEST',
  avatarInitials: 'G',
  skills: [],
  rewardBalance: 0,
  status: 'ACTIVE',
  createdAt: '',
};

interface AppContextValue {
  user: UserProfile;
  firebaseUser: User | null;
  authReady: boolean;
  isAuthenticated: boolean;
  isAdmin: boolean;
  isProjectHead: boolean;
  platformRole: PlatformRole;
  workspaceToken: string | null;
  isSigningIn: boolean;
  projects: Project[];
  headProjects: Project[];
  allUsers: UserProfile[];
  assignments: Assignment[];
  teamAssignments: Assignment[];
  ledger: RewardLedgerEntry[];
  posts: CommunityPost[];
  rewards: RewardItem[];
  tools: ToolItem[];
  chatMessages: ChatMessage[];
  meetings: MeetingInvite[];
  workSubmissions: WorkSubmission[];
  toasts: ToastItem[];
  signInGoogle: () => Promise<void>;
  signOutUser: () => Promise<void>;
  pushToast: (message: string, kind?: ToastItem['kind']) => void;
  dismissToast: (id: string) => void;
  assignAfterExamPass: (projectId: string, roleType: RoleType, scorePct: number) => Promise<void>;
  updateAssignmentProgress: (assignmentId: string, nextPct: number) => Promise<void>;
  submitAssignmentGithub: (
    assignmentId: string,
    githubRepoUrl: string,
    workNotes: string,
  ) => Promise<boolean>;
  submitWork: (input: {
    projectId: string;
    projectTitle: string;
    githubRepoUrl: string;
    branchOrPr: string;
    summary: string;
  }) => Promise<boolean>;
  reviewWorkAsHead: (
    submissionId: string,
    decision: 'SUBMITTED_TO_ADMIN' | 'CHANGES_REQUESTED_BY_HEAD',
    note: string,
  ) => Promise<void>;
  awardWorkAsAdmin: (
    submissionId: string,
    points: number,
    note: string,
  ) => Promise<boolean>;
  returnWorkAsAdmin: (submissionId: string, note: string) => Promise<void>;
  reviewWorkSubmission: (submissionId: string, status: WorkSubmissionStatus) => Promise<void>;
  createProject: (input: {
    title: string;
    shortDesc: string;
    domain: string;
    techStack: string[];
    pointBounty: number;
    openSlots: Record<string, number>;
    githubRepoUrl?: string;
    headEmail?: string;
    headName?: string;
  }) => Promise<void>;
  adminUpdateProject: (
    projectId: string,
    updates: {
      openSlots?: Record<string, number>;
      headEmail?: string;
      headName?: string;
      status?: Project['status'];
    },
  ) => Promise<boolean>;
  inviteToProjectChat: (projectId: string, rawEmails: string) => Promise<number>;
  createMeeting: (input: {
    projectId: string;
    title: string;
    meetingUrl?: string;
    scheduledFor: string;
    agenda: string;
    rawEmails: string;
    shareInChat: boolean;
  }) => Promise<MeetingInvite | null>;
  createPost: (input: {
    title: string;
    body: string;
    topicTag: PostTag;
    githubRepoUrl?: string;
  }) => Promise<void>;
  togglePostUpvote: (postId: string) => Promise<void>;
  replyToPost: (postId: string, text: string) => Promise<void>;
  redeemReward: (itemId: string) => Promise<boolean>;
  sendChatMessage: (projectId: string, message: string) => Promise<void>;
  submitTool: (input: {
    name: string;
    description: string;
    version: string;
    launchUrl: string;
  }) => Promise<void>;
  updateProfile: (input: { name: string; roleTitle: string; skills: string[] }) => Promise<void>;
}


function mirrorFirestoreDocumentToSheets(
  firebaseUser: User | null,
  ref: DocumentReference,
  record: Record<string, unknown>,
): void {
  if (!firebaseUser) return;
  const parts = ref.path.split('/').filter(Boolean);

  if (parts[0] === 'users' && parts.length === 2) {
    void syncFirebaseUserToSheets(firebaseUser, record as unknown as UserProfile).catch((error) => {
      console.warn('Firebase user profile Sheets mirror failed:', error);
    });
    return;
  }

  let collectionName: FirebaseMirrorCollection | null = null;
  if (parts[0] === 'users' && parts.length === 4 && parts[2] === 'ledger') {
    collectionName = 'reward_ledger';
  } else if (parts.length === 2) {
    const allowed: FirebaseMirrorCollection[] = [
      'projects',
      'assignments',
      'work_submissions',
      'posts',
      'chat_messages',
      'meetings',
      'tools',
    ];
    if (allowed.includes(parts[0] as FirebaseMirrorCollection)) {
      collectionName = parts[0] as FirebaseMirrorCollection;
    }
  }

  if (!collectionName) return;
  void syncFirestoreRecordToSheets(
    firebaseUser,
    collectionName,
    ref.id,
    record,
  ).catch((error) => {
    console.warn('Firestore record Sheets mirror failed:', ref.path, error);
  });
}

async function setDocWithSheetsMirror(
  firebaseUser: User | null,
  ref: DocumentReference,
  data: object,
): Promise<void> {
  await setDoc(ref, data as DocumentData);
  mirrorFirestoreDocumentToSheets(
    firebaseUser,
    ref,
    data as Record<string, unknown>,
  );
}

async function updateDocWithSheetsMirror(
  firebaseUser: User | null,
  ref: DocumentReference,
  patch: object,
): Promise<void> {
  await updateDoc(ref, patch as UpdateData<DocumentData>);
  try {
    const snapshot = await getDoc(ref);
    if (snapshot.exists()) {
      mirrorFirestoreDocumentToSheets(
        firebaseUser,
        ref,
        snapshot.data() as Record<string, unknown>,
      );
    }
  } catch (error) {
    // A successful Firestore write must not be reported as failed only because
    // the optional Sheets mirror could not read the updated document.
    console.warn('Could not read updated Firestore record for Sheets mirror:', ref.path, error);
  }
}

const AppContext = createContext<AppContextValue | null>(null);

function makeId(prefix: string): string {
  const rand = Math.random().toString(36).slice(2, 8).toUpperCase();
  return `${prefix}-${Date.now().toString(36).toUpperCase()}-${rand}`;
}

export function AppProvider({ children }: { children: React.ReactNode }) {
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [workspaceToken, setWorkspaceToken] = useState<string | null>(null);
  const [isSigningIn, setIsSigningIn] = useState(false);

  const [user, setUser] = useState<UserProfile>(EMPTY_GUEST_USER);
  const [projects, setProjects] = useState<Project[]>([]);
  const [allUsers, setAllUsers] = useState<UserProfile[]>([]);
  const [assignments, setAssignments] = useState<Assignment[]>([]);
  const [teamAssignments, setTeamAssignments] = useState<Assignment[]>([]);
  const [ledger, setLedger] = useState<RewardLedgerEntry[]>([]);
  const [posts, setPosts] = useState<CommunityPost[]>([]);
  const [rewards, setRewards] = useState<RewardItem[]>([]);
  const [tools, setTools] = useState<ToolItem[]>([]);
  const [chatMessages, setChatMessages] = useState<ChatMessage[]>([]);
  const [meetings, setMeetings] = useState<MeetingInvite[]>([]);
  const [workSubmissions, setWorkSubmissions] = useState<WorkSubmission[]>([]);
  const [toasts, setToasts] = useState<ToastItem[]>([]);

  const isAdmin = Boolean(
    firebaseUser?.email && firebaseUser.email.toLowerCase() === ADMIN_EMAIL,
  );

  const userEmailLower = firebaseUser?.email?.toLowerCase() || '';

  const headProjects = useMemo(() => {
    if (!firebaseUser) return [];
    if (isAdmin) return projects;
    return projects.filter(
      (p) =>
        (p.headUserId && p.headUserId === firebaseUser.uid) ||
        (p.headEmail && p.headEmail.toLowerCase() === userEmailLower),
    );
  }, [firebaseUser, isAdmin, projects, userEmailLower]);

  const isProjectHead = !isAdmin && headProjects.length > 0;

  const platformRole = useMemo(
    () =>
      resolvePlatformRole({
        isAuthenticated: Boolean(firebaseUser),
        isAdmin,
        isProjectHead,
      }),
    [firebaseUser, isAdmin, isProjectHead],
  );

  const pushToast = useCallback((message: string, kind: ToastItem['kind'] = 'info') => {
    const id = makeId('TST');
    setToasts((prev) => [...prev.slice(-3), { id, message, kind }]);
    window.setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 4500);
  }, []);

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const loadPublicCollections = useCallback(async () => {
    const mergeById = <T,>(primary: T[], secondary: T[], getId: (item: T) => string): T[] => {
      const seen = new Set<string>();
      const merged: T[] = [];
      for (const item of [...primary, ...secondary]) {
        const id = getId(item);
        if (!id || seen.has(id)) continue;
        seen.add(id);
        merged.push(item);
      }
      return merged;
    };

    try {
      const [projResult, postResult, toolResult, sheetsData] = await Promise.allSettled([
        getDocs(query(collection(db, 'projects'), limit(50))),
        getDocs(query(collection(db, 'posts'), limit(50))),
        getDocs(
          query(collection(db, 'tools'), where('status', '==', 'PRODUCTION_READY'), limit(50)),
        ),
        fetchSheetsBootstrap(),
      ]);

      const fsProjects =
        projResult.status === 'fulfilled'
          ? projResult.value.docs.map((d) => d.data() as Project)
          : [];
      const fsPosts =
        postResult.status === 'fulfilled'
          ? postResult.value.docs.map((d) => d.data() as CommunityPost)
          : [];
      const fsTools =
        toolResult.status === 'fulfilled'
          ? toolResult.value.docs.map((d) => d.data() as ToolItem)
          : [];
      const sheets = sheetsData.status === 'fulfilled' ? sheetsData.value : null;

      const mergedProjects = mergeById(fsProjects, sheets?.projects ?? [], (p) => p.projectId).sort(
        (a, b) => b.updatedAt.localeCompare(a.updatedAt),
      );
      setProjects(mergedProjects);
      setPosts(
        mergeById(fsPosts, sheets?.posts ?? [], (p) => p.postId).sort((a, b) =>
          b.createdAt.localeCompare(a.createdAt),
        ),
      );
      setTools(
        mergeById(fsTools, sheets?.tools ?? [], (t) => t.toolId).sort((a, b) =>
          b.submittedAt.localeCompare(a.submittedAt),
        ),
      );
      if (sheets?.store) {
        setRewards(sheets.store);
      }
      return mergedProjects;
    } catch {
      return [];
    }
  }, []);

  const syncUserFromFirestore = useCallback(async (fbUser: User, knownProjects?: Project[]) => {
    try {
      const userRef = doc(db, 'users', fbUser.uid);
      const snap = await getDoc(userRef);
      if (snap.exists()) {
        setUser(snap.data() as UserProfile);
      } else {
        const now = new Date().toISOString();
        const displayName = fbUser.displayName?.trim() || fbUser.email?.split('@')[0] || 'Contributor';
        const profile: UserProfile = {
          uid: fbUser.uid,
          name: displayName,
          email: fbUser.email || '',
          roleTitle: 'Engineering Contributor',
          platformRole: 'MEMBER',
          avatarInitials: getInitials(displayName),
          skills: [],
          rewardBalance: 0,
          status: 'ACTIVE',
          createdAt: now,
        };
        await setDocWithSheetsMirror(fbUser, userRef, profile);
        setUser(profile);
        setLedger([]);
      }

      const profileForSheets = (await getDoc(userRef)).data() as UserProfile | undefined;
      if (profileForSheets) {
        void syncFirebaseUserToSheets(fbUser, profileForSheets).catch((error) => {
          console.warn('Firebase user profile Sheets sync failed:', error);
        });
      }

      const emailLower = fbUser.email?.toLowerCase() || '';
      const userIsAdmin = emailLower === ADMIN_EMAIL;

      const projList = knownProjects && knownProjects.length > 0 ? knownProjects : projects;
      const myHeadProjIds = userIsAdmin
        ? projList.map((p) => p.projectId)
        : projList
            .filter(
              (p) =>
                (p.headUserId && p.headUserId === fbUser.uid) ||
                (p.headEmail && p.headEmail.toLowerCase() === emailLower),
            )
            .map((p) => p.projectId);

      const [ledgerSnap, asnSnap] = await Promise.all([
        getDocs(query(collection(db, 'users', fbUser.uid, 'ledger'), limit(50))),
        getDocs(query(collection(db, 'assignments'), where('userId', '==', fbUser.uid), limit(50))),
      ]);

      setLedger(
        ledgerSnap.docs
          .map((d) => d.data() as RewardLedgerEntry)
          .sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
      );

      const asnRows = asnSnap.docs.map((d) => d.data() as Assignment);
      setAssignments(asnRows);

      // Load submissions based on role hierarchy
      const workMap = new Map<string, WorkSubmission>();
      if (userIsAdmin) {
        const allWorkSnap = await getDocs(query(collection(db, 'work_submissions'), limit(150)));
        allWorkSnap.docs.forEach((d) => {
          const row = d.data() as WorkSubmission;
          workMap.set(row.submissionId, row);
        });
        // Admin also loads user directory
        const usersSnap = await getDocs(query(collection(db, 'users'), limit(100)));
        setAllUsers(usersSnap.docs.map((d) => d.data() as UserProfile));
      } else {
        const ownWorkSnap = await getDocs(
          query(collection(db, 'work_submissions'), where('userId', '==', fbUser.uid), limit(50)),
        );
        ownWorkSnap.docs.forEach((d) => {
          const row = d.data() as WorkSubmission;
          workMap.set(row.submissionId, row);
        });
        if (emailLower) {
          const headWorkSnap = await getDocs(
            query(
              collection(db, 'work_submissions'),
              where('projectHeadEmail', '==', emailLower),
              limit(100),
            ),
          );
          headWorkSnap.docs.forEach((d) => {
            const row = d.data() as WorkSubmission;
            workMap.set(row.submissionId, row);
          });
        }
        setAllUsers([]);
      }
      setWorkSubmissions(
        Array.from(workMap.values()).sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
      );

      // Squad channels: user's assigned projects + projects they lead + invited projects
      const accessibleProjectIds = Array.from(
        new Set([
          ...asnRows.map((a) => a.projectId),
          ...myHeadProjIds,
          ...projList
            .filter((p) => (p.invitedEmails || []).map((e) => e.toLowerCase()).includes(emailLower))
            .map((p) => p.projectId),
        ]),
      ).slice(0, 10);

      if (myHeadProjIds.length > 0) {
        try {
          const teamSnap = await getDocs(
            query(
              collection(db, 'assignments'),
              where('projectId', 'in', myHeadProjIds.slice(0, 10)),
              limit(100),
            ),
          );
          setTeamAssignments(teamSnap.docs.map((d) => d.data() as Assignment));
        } catch {
          setTeamAssignments([]);
        }
      } else {
        setTeamAssignments([]);
      }

      if (accessibleProjectIds.length > 0) {
        const [chatSnap, meetSnap] = await Promise.allSettled([
          getDocs(
            query(
              collection(db, 'chat_messages'),
              where('projectId', 'in', accessibleProjectIds),
              limit(120),
            ),
          ),
          getDocs(
            query(
              collection(db, 'meetings'),
              where('projectId', 'in', accessibleProjectIds),
              limit(60),
            ),
          ),
        ]);

        if (chatSnap.status === 'fulfilled') {
          setChatMessages(
            chatSnap.value.docs
              .map((d) => d.data() as ChatMessage)
              .sort((a, b) => a.createdAt.localeCompare(b.createdAt)),
          );
        }
        if (meetSnap.status === 'fulfilled') {
          setMeetings(
            meetSnap.value.docs
              .map((d) => d.data() as MeetingInvite)
              .sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
          );
        }
      } else {
        setChatMessages([]);
        setMeetings([]);
      }
    } catch (error) {
      handleFirestoreError(error, OperationType.GET, `users/${fbUser.uid}`);
    }
  }, [projects]);

  useEffect(() => {
    void testFirestoreConnection();
    let mounted = true;
    const loadedPromise = loadPublicCollections();
    const unsub = initFirebaseAuth(
      (signedInUser, accessToken) => {
        if (!mounted) return;
        setFirebaseUser(signedInUser);
        setWorkspaceToken(accessToken ?? getWorkspaceAccessToken());
        setAuthReady(true);
        void loadedPromise.then((loadedProjects) =>
          syncUserFromFirestore(signedInUser, loadedProjects).catch(() => {
            pushToast('Signed in, but could not sync cloud profile yet.', 'error');
          }),
        );
      },
      () => {
        if (!mounted) return;
        setFirebaseUser(null);
        setWorkspaceToken(null);
        setUser(EMPTY_GUEST_USER);
        setAllUsers([]);
        setAssignments([]);
        setTeamAssignments([]);
        setLedger([]);
        setChatMessages([]);
        setMeetings([]);
        setWorkSubmissions([]);
        setAuthReady(true);
      },
    );
    return () => {
      mounted = false;
      unsub();
    };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const signInGoogle = useCallback(async () => {
    setIsSigningIn(true);
    try {
      const { user: signedInUser, accessToken } = await signInWithGoogleWorkspace();
      void logFirebaseLoginToSheets(signedInUser).catch((error) => {
        console.warn('Firebase login audit Sheets sync failed:', error);
      });
      setFirebaseUser(signedInUser);
      setWorkspaceToken(accessToken);
      const loadedProjects = await loadPublicCollections();
      await syncUserFromFirestore(signedInUser, loadedProjects);
      pushToast(`Signed in as ${signedInUser.displayName || signedInUser.email}`, 'success');
    } catch (error) {
      const msg = error instanceof Error ? error.message : 'Sign-in cancelled or blocked.';
      pushToast(msg, 'error');
    } finally {
      setIsSigningIn(false);
    }
  }, [loadPublicCollections, syncUserFromFirestore, pushToast]);

  const signOutUser = useCallback(async () => {
    try {
      await signOutFirebase();
      clearWorkspaceAccessToken();
      setWorkspaceToken(null);
      setFirebaseUser(null);
      setUser(EMPTY_GUEST_USER);
      setAllUsers([]);
      setAssignments([]);
      setTeamAssignments([]);
      setLedger([]);
      setChatMessages([]);
      setMeetings([]);
      setWorkSubmissions([]);
      pushToast('Signed out.', 'info');
    } catch (error) {
      pushToast(error instanceof Error ? error.message : 'Failed to sign out.', 'error');
    }
  }, [pushToast]);

  const assignAfterExamPass = useCallback(
    async (projectId: string, roleType: RoleType, scorePct: number) => {
      const project = projects.find((p) => p.projectId === projectId);
      if (!project) return;
      const now = new Date().toISOString();
      const effectiveUid = firebaseUser?.uid || user.uid || 'guest';

      // Project Head assessment passes are applications for Admin review, never assignments.
      if (/project[ _-]?head/i.test(roleType)) {
        if (!firebaseUser || !effectiveUid || effectiveUid === 'guest') {
          throw new Error('Sign in before submitting a Project Head assessment.');
        }
        const applicationId = `PHA-${projectId}-${effectiveUid}`.replace(/[^a-zA-Z0-9_-]/g, '-').slice(0, 128);
        const applicationRef = doc(db, 'project_head_applications', applicationId);
        const existingApplication = await getDoc(applicationRef);
        if (existingApplication.exists() && !['REJECTED', 'DECLINED'].includes(String(existingApplication.data().status))) {
          pushToast('Your Project Head assessment is already awaiting review or has been processed.', 'info');
          return;
        }
        const application = {
          applicationId,
          projectId,
          applicantId: effectiveUid,
          applicantName: user.name,
          applicantEmail: user.email.toLowerCase(),
          message: 'Submitted through the Project Head assessment.',
          scorePct: Math.round(Math.max(0, Math.min(100, scorePct))),
          status: 'PENDING',
          source: 'ASSESSMENT',
          createdAt: now,
          updatedAt: now,
        };
        await setDocWithSheetsMirror(firebaseUser, applicationRef, application);
        pushToast('Assessment passed. Your score has been sent to the Admin for review. No Project Head access has been granted.', 'success');
        return;
      }

      const alreadyAssigned = assignments.some(
        (a) => a.projectId === projectId && a.userId === effectiveUid,
      );
      if (alreadyAssigned) {
        pushToast(`You are already assigned to ${project.title}.`, 'info');
        return;
      }

      const bonusPoints = Math.round(project.pointBounty * 0.15);
      const nextBalance = computeNextBalance(user.rewardBalance, bonusPoints);

      const newAssignment: Assignment = {
        assignmentId: makeId('ASN'),
        projectId,
        userId: effectiveUid,
        userEmail: user.email,
        userName: user.name,
        roleType,
        status: 'WORKING',
        progressPct: 10,
        peerRating: 0,
        assignedAt: now,
      };

      const newLedger: RewardLedgerEntry = {
        entryId: makeId('LED'),
        userId: effectiveUid,
        delta: bonusPoints,
        balanceAfter: nextBalance,
        reason: `Passed ${roleType} assessment (${scorePct}%) for ${project.title}`,
        refId: projectId,
        createdAt: now,
      };

      const nextOpenSlots = {
        ...project.openSlots,
        [roleType]: Math.max(0, (project.openSlots[roleType] ?? 1) - 1),
      };

      if (firebaseUser) {
        try {
          await setDocWithSheetsMirror(firebaseUser, doc(db, 'assignments', newAssignment.assignmentId), newAssignment);
          await setDocWithSheetsMirror(firebaseUser, doc(db, 'users', firebaseUser.uid, 'ledger', newLedger.entryId), newLedger);
          await updateDocWithSheetsMirror(firebaseUser, doc(db, 'users', firebaseUser.uid), { rewardBalance: nextBalance });
          await updateDocWithSheetsMirror(firebaseUser, doc(db, 'projects', projectId), {
            openSlots: nextOpenSlots,
            updatedAt: now,
          });
        } catch (error) {
          handleFirestoreError(error, OperationType.WRITE, 'assignments');
        }
      }

      setAssignments((prev) => [newAssignment, ...prev]);
      setLedger((prev) => [newLedger, ...prev]);
      setUser((prev) => ({ ...prev, rewardBalance: nextBalance }));
      setProjects((prev) =>
        prev.map((p) =>
          p.projectId === projectId ? { ...p, openSlots: nextOpenSlots, updatedAt: now } : p,
        ),
      );
      pushToast(`Joined ${project.title} as ${roleType}. +${bonusPoints} pts credited.`, 'success');
    },
    [assignments, firebaseUser, projects, pushToast, user.email, user.name, user.rewardBalance, user.uid],
  );

  const updateAssignmentProgress = useCallback(
    async (assignmentId: string, nextPct: number) => {
      const target = assignments.find((a) => a.assignmentId === assignmentId);
      if (!target) return;
      const { clamped, status } = computeProgressStatus(nextPct);
      const now = new Date().toISOString();

      if (firebaseUser) {
        try {
          await updateDocWithSheetsMirror(firebaseUser, doc(db, 'assignments', assignmentId), {
            progressPct: clamped,
            status,
            ...(status === 'COMPLETED' ? { completedAt: now } : {}),
          });
        } catch (error) {
          handleFirestoreError(error, OperationType.UPDATE, `assignments/${assignmentId}`);
        }
      }

      setAssignments((prev) =>
        prev.map((a) =>
          a.assignmentId === assignmentId
            ? {
                ...a,
                progressPct: clamped,
                status,
                ...(status === 'COMPLETED' ? { completedAt: now } : {}),
              }
            : a,
        ),
      );
      pushToast(
        status === 'COMPLETED'
          ? 'Marked completed. Submit your GitHub work to your Project Head for point award.'
          : `Progress updated to ${clamped}%.`,
        status === 'COMPLETED' ? 'success' : 'info',
      );
    },
    [assignments, firebaseUser, pushToast],
  );

  const submitWork = useCallback(
    async (input: {
      projectId: string;
      projectTitle: string;
      githubRepoUrl: string;
      branchOrPr: string;
      summary: string;
    }): Promise<boolean> => {
      if (!firebaseUser) {
        pushToast('Sign in with Google to submit your work.', 'error');
        return false;
      }
      const safeRepoUrl = sanitizeGithubUrl(input.githubRepoUrl);
      if (!safeRepoUrl) {
        pushToast('Enter a valid https://github.com/owner/repo URL.', 'error');
        return false;
      }
      const cleanSummary = input.summary.trim();
      if (cleanSummary.length < 5) {
        pushToast('Add a brief summary of your work (5+ characters).', 'error');
        return false;
      }

      const matchedProject = projects.find((p) => p.projectId === input.projectId);
      const now = new Date().toISOString();
      const record: WorkSubmission = {
        submissionId: makeId('WRK'),
        userId: firebaseUser.uid,
        authorName: user.name,
        authorEmail: user.email,
        projectId: input.projectId.trim(),
        projectTitle: matchedProject?.title || input.projectTitle.trim() || 'Independent repository',
        githubRepoUrl: safeRepoUrl,
        branchOrPr: input.branchOrPr.trim(),
        summary: cleanSummary,
        status: 'SUBMITTED_TO_HEAD',
        createdAt: now,
        ...(matchedProject?.headEmail ? { projectHeadEmail: matchedProject.headEmail.toLowerCase() } : {}),
        ...(matchedProject?.headName ? { projectHeadName: matchedProject.headName } : {}),
      };
      try {
        await setDocWithSheetsMirror(firebaseUser, doc(db, 'work_submissions', record.submissionId), record);
        setWorkSubmissions((prev) => [record, ...prev]);

        const matchedAssignment = input.projectId
          ? assignments.find((a) => a.projectId === input.projectId && a.status !== 'COMPLETED')
          : undefined;
        if (matchedAssignment) {
          await updateDocWithSheetsMirror(firebaseUser, doc(db, 'assignments', matchedAssignment.assignmentId), {
            githubRepoUrl: safeRepoUrl,
            workNotes: cleanSummary.slice(0, 1000),
            workSubmittedAt: now,
          });
          setAssignments((prev) =>
            prev.map((a) =>
              a.assignmentId === matchedAssignment.assignmentId
                ? { ...a, githubRepoUrl: safeRepoUrl, workNotes: cleanSummary.slice(0, 1000), workSubmittedAt: now }
                : a,
            ),
          );
        }
        pushToast('Work submitted to your Project Head for review.', 'success');
        return true;
      } catch (error) {
        handleFirestoreError(error, OperationType.CREATE, `work_submissions/${record.submissionId}`);
        return false;
      }
    },
    [assignments, firebaseUser, projects, pushToast, user.email, user.name],
  );

  const submitAssignmentGithub = useCallback(
    async (assignmentId: string, githubRepoUrl: string, workNotes: string): Promise<boolean> => {
      const target = assignments.find((a) => a.assignmentId === assignmentId);
      if (!target) return false;
      const project = projects.find((p) => p.projectId === target.projectId);
      return submitWork({
        projectId: target.projectId,
        projectTitle: project?.title || target.projectId,
        githubRepoUrl,
        branchOrPr: '',
        summary: workNotes.trim().length >= 5
          ? workNotes.trim()
          : `Updated GitHub link for ${project?.title || target.projectId}`,
      });
    },
    [assignments, projects, submitWork],
  );

  const reviewWorkAsHead = useCallback(
    async (
      submissionId: string,
      decision: 'SUBMITTED_TO_ADMIN' | 'CHANGES_REQUESTED_BY_HEAD',
      note: string,
    ) => {
      if (!firebaseUser || (!isAdmin && !isProjectHead)) {
        pushToast('Only Project Heads or Admins can review submissions.', 'error');
        return;
      }
      const now = new Date().toISOString();
      const patch: Partial<WorkSubmission> = {
        status: decision,
        headNote: note.trim().slice(0, 1000),
        projectHeadName: user.name,
        projectHeadEmail: user.email.toLowerCase(),
        ...(decision === 'SUBMITTED_TO_ADMIN' ? { submittedToAdminAt: now } : {}),
      };
      try {
        await updateDocWithSheetsMirror(firebaseUser, doc(db, 'work_submissions', submissionId), patch);
        setWorkSubmissions((prev) =>
          prev.map((w) => (w.submissionId === submissionId ? { ...w, ...patch } : w)),
        );
        pushToast(
          decision === 'SUBMITTED_TO_ADMIN'
            ? 'Submitted to Admin for final approval & point award.'
            : 'Requested changes from contributor.',
          'success',
        );
      } catch (error) {
        handleFirestoreError(error, OperationType.UPDATE, `work_submissions/${submissionId}`);
      }
    },
    [firebaseUser, isAdmin, isProjectHead, pushToast, user.email, user.name],
  );

  const awardWorkAsAdmin = useCallback(
    async (submissionId: string, points: number, note: string): Promise<boolean> => {
      if (!firebaseUser || !isAdmin) {
        pushToast('Admin access required to award points.', 'error');
        return false;
      }
      const target = workSubmissions.find((w) => w.submissionId === submissionId);
      if (!target) return false;
      const cleanPoints = Math.max(0, Math.min(100000, Math.round(points)));
      if (cleanPoints <= 0) {
        pushToast('Enter a positive point amount to award.', 'error');
        return false;
      }

      const now = new Date().toISOString();
      try {
        const contributorRef = doc(db, 'users', target.userId);
        const contributorSnap = await getDoc(contributorRef);
        const currentBalance = contributorSnap.exists()
          ? Number((contributorSnap.data() as UserProfile).rewardBalance || 0)
          : 0;
        const nextBalance = computeNextBalance(currentBalance, cleanPoints);

        const ledgerEntry: RewardLedgerEntry = {
          entryId: makeId('LED'),
          userId: target.userId,
          delta: cleanPoints,
          balanceAfter: nextBalance,
          reason: `Approved work for ${target.projectTitle}${note.trim() ? ` — ${note.trim()}` : ''}`.slice(0, 240),
          refId: submissionId,
          createdAt: now,
        };

        await updateDocWithSheetsMirror(firebaseUser, doc(db, 'work_submissions', submissionId), {
          status: 'APPROVED_AWARDED',
          adminNote: note.trim().slice(0, 1000),
          pointsAwarded: cleanPoints,
          awardedAt: now,
        });
        await setDocWithSheetsMirror(firebaseUser, doc(db, 'users', target.userId, 'ledger', ledgerEntry.entryId), ledgerEntry);
        if (contributorSnap.exists()) {
          await updateDocWithSheetsMirror(firebaseUser, contributorRef, { rewardBalance: nextBalance });
        }

        setWorkSubmissions((prev) =>
          prev.map((w) =>
            w.submissionId === submissionId
              ? {
                  ...w,
                  status: 'APPROVED_AWARDED',
                  adminNote: note.trim().slice(0, 1000),
                  pointsAwarded: cleanPoints,
                  awardedAt: now,
                }
              : w,
          ),
        );
        if (target.userId === firebaseUser.uid) {
          setUser((prev) => ({ ...prev, rewardBalance: nextBalance }));
          setLedger((prev) => [ledgerEntry, ...prev]);
        }
        setAllUsers((prev) =>
          prev.map((u) => (u.uid === target.userId ? { ...u, rewardBalance: nextBalance } : u)),
        );
        pushToast(`Awarded +${cleanPoints.toLocaleString()} pts to ${target.authorName}.`, 'success');
        return true;
      } catch (error) {
        handleFirestoreError(error, OperationType.UPDATE, `work_submissions/${submissionId}`);
        return false;
      }
    },
    [firebaseUser, isAdmin, pushToast, workSubmissions],
  );

  const returnWorkAsAdmin = useCallback(
    async (submissionId: string, note: string) => {
      if (!firebaseUser || !isAdmin) return;
      const patch = {
        status: 'CHANGES_REQUESTED_BY_ADMIN' as WorkSubmissionStatus,
        adminNote: note.trim().slice(0, 1000),
      };
      try {
        await updateDocWithSheetsMirror(firebaseUser, doc(db, 'work_submissions', submissionId), patch);
        setWorkSubmissions((prev) =>
          prev.map((w) => (w.submissionId === submissionId ? { ...w, ...patch } : w)),
        );
        pushToast('Submission returned to Project Head.', 'info');
      } catch (error) {
        handleFirestoreError(error, OperationType.UPDATE, `work_submissions/${submissionId}`);
      }
    },
    [firebaseUser, isAdmin, pushToast],
  );

  const reviewWorkSubmission = useCallback(
    async (submissionId: string, status: WorkSubmissionStatus) => {
      if (status === 'SUBMITTED_TO_ADMIN' || status === 'CHANGES_REQUESTED_BY_HEAD') {
        await reviewWorkAsHead(submissionId, status, '');
      } else if (status === 'CHANGES_REQUESTED_BY_ADMIN') {
        await returnWorkAsAdmin(submissionId, '');
      }
    },
    [returnWorkAsAdmin, reviewWorkAsHead],
  );

  const createProject = useCallback(
    async (input: {
      title: string;
      shortDesc: string;
      domain: string;
      techStack: string[];
      pointBounty: number;
      openSlots: Record<string, number>;
      githubRepoUrl?: string;
      headEmail?: string;
      headName?: string;
    }) => {
      if (!firebaseUser) {
        pushToast('Sign in with Google to publish projects.', 'error');
        return;
      }
      const safeRepo = input.githubRepoUrl?.trim() ? sanitizeGithubUrl(input.githubRepoUrl) : null;
      if (input.githubRepoUrl?.trim() && !safeRepo) {
        pushToast('Project repository URL must be a valid https://github.com/owner/repo link.', 'error');
        return;
      }
      const now = new Date().toISOString();
      const totalSlots = Object.values(input.openSlots).reduce((s, n) => s + Math.max(0, n), 0);
      const newProject: Project = {
        projectId: makeId('PRJ'),
        title: input.title.trim(),
        shortDesc: input.shortDesc.trim(),
        domain: input.domain.trim(),
        techStack: input.techStack,
        status: 'OPEN',
        pointBounty: Math.max(50, Math.round(input.pointBounty)),
        totalSlots: Math.max(1, totalSlots),
        openSlots: input.openSlots,
        createdBy: firebaseUser.uid,
        updatedAt: now,
        headUserId: firebaseUser.uid,
        headEmail: (firebaseUser.email || '').toLowerCase(),
        headName: firebaseUser.displayName?.trim() || user.name,
        ...(safeRepo ? { githubRepoUrl: safeRepo } : {}),
      };
      try {
        await setDocWithSheetsMirror(firebaseUser, doc(db, 'projects', newProject.projectId), newProject);
        setProjects((prev) => [newProject, ...prev]);
        pushToast(`Project "${newProject.title}" published.`, 'success');
      } catch (error) {
        pushToast(
          error instanceof Error ? error.message : 'Admin access required to publish projects.',
          'error',
        );
      }
    },
    [firebaseUser, pushToast, user.name],
  );

  const adminUpdateProject = useCallback(
    async (
      projectId: string,
      updates: {
        openSlots?: Record<string, number>;
        headEmail?: string;
        headName?: string;
        status?: Project['status'];
      },
    ): Promise<boolean> => {
      if (!firebaseUser || !isAdmin) {
        pushToast('Admin access required to edit project roles.', 'error');
        return false;
      }
      const target = projects.find((p) => p.projectId === projectId);
      if (!target) return false;
      const now = new Date().toISOString();
      const nextSlots = updates.openSlots ?? target.openSlots;
      const totalSlots = Math.max(
        1,
        Object.values(nextSlots).reduce((s, n) => s + Math.max(0, n), 0),
      );
      const patch: Partial<Project> = {
        openSlots: nextSlots,
        totalSlots,
        updatedAt: now,
        ...(updates.status ? { status: updates.status } : {}),
        ...(updates.headEmail !== undefined ? { headEmail: updates.headEmail.trim().toLowerCase() } : {}),
        ...(updates.headName !== undefined ? { headName: updates.headName.trim() } : {}),
      };
      try {
        await updateDocWithSheetsMirror(firebaseUser, doc(db, 'projects', projectId), patch);
        setProjects((prev) =>
          prev.map((p) => (p.projectId === projectId ? { ...p, ...patch } : p)),
        );
        pushToast(`Updated "${target.title}".`, 'success');
        return true;
      } catch (error) {
        handleFirestoreError(error, OperationType.UPDATE, `projects/${projectId}`);
        return false;
      }
    },
    [firebaseUser, isAdmin, projects, pushToast],
  );

  const inviteToProjectChat = useCallback(
    async (projectId: string, rawEmails: string): Promise<number> => {
      if (!firebaseUser || (!isAdmin && !isProjectHead)) {
        pushToast('Only Project Heads or Admins can invite contributors.', 'error');
        return 0;
      }
      const emails = parseEmailList(rawEmails);
      if (emails.length === 0) {
        pushToast('Enter at least one valid email address.', 'error');
        return 0;
      }
      const target = projects.find((p) => p.projectId === projectId);
      if (!target) return 0;
      const merged = Array.from(
        new Set([...(target.invitedEmails || []).map((e) => e.toLowerCase()), ...emails]),
      ).slice(0, 100);
      const now = new Date().toISOString();
      try {
        await updateDocWithSheetsMirror(firebaseUser, doc(db, 'projects', projectId), {
          invitedEmails: merged,
          updatedAt: now,
        });
        setProjects((prev) =>
          prev.map((p) => (p.projectId === projectId ? { ...p, invitedEmails: merged, updatedAt: now } : p)),
        );
        pushToast(`Invited ${emails.length} ${emails.length === 1 ? 'person' : 'people'} to ${target.title}.`, 'success');
        return emails.length;
      } catch (error) {
        handleFirestoreError(error, OperationType.UPDATE, `projects/${projectId}`);
        return 0;
      }
    },
    [firebaseUser, isAdmin, isProjectHead, projects, pushToast],
  );

  const createMeeting = useCallback(
    async (input: {
      projectId: string;
      title: string;
      meetingUrl?: string;
      scheduledFor: string;
      agenda: string;
      rawEmails: string;
      shareInChat: boolean;
    }): Promise<MeetingInvite | null> => {
      if (!firebaseUser || (!isAdmin && !isProjectHead)) {
        pushToast('Only Project Heads or Admins can create meeting links.', 'error');
        return null;
      }
      const project = projects.find((p) => p.projectId === input.projectId);
      if (!project) {
        pushToast('Select a valid project.', 'error');
        return null;
      }
      const trimmedTitle = input.title.trim();
      if (trimmedTitle.length < 2) {
        pushToast('Enter a meeting title.', 'error');
        return null;
      }
      const autoCode = Math.random().toString(36).slice(2, 8);
      const rawUrl = input.meetingUrl?.trim() || buildJitsiRoomUrl(project.projectId, autoCode);
      const safeUrl = sanitizeLaunchUrl(rawUrl);
      if (!safeUrl) {
        pushToast('Enter a valid http(s) meeting link or leave blank to auto-generate.', 'error');
        return null;
      }
      const invitedEmails = parseEmailList(input.rawEmails);
      const now = new Date().toISOString();
      const meeting: MeetingInvite = {
        meetingId: makeId('MTG'),
        projectId: project.projectId,
        projectTitle: project.title,
        title: trimmedTitle,
        meetingUrl: safeUrl,
        scheduledFor: input.scheduledFor || now,
        agenda: input.agenda.trim().slice(0, 1000),
        createdByUid: firebaseUser.uid,
        createdByName: user.name,
        createdByEmail: user.email,
        invitedEmails,
        status: 'SCHEDULED',
        createdAt: now,
      };
      try {
        await setDocWithSheetsMirror(firebaseUser, doc(db, 'meetings', meeting.meetingId), meeting);
        setMeetings((prev) => [meeting, ...prev]);

        if (invitedEmails.length > 0) {
          const mergedInvites = Array.from(
            new Set([...(project.invitedEmails || []).map((e) => e.toLowerCase()), ...invitedEmails]),
          ).slice(0, 100);
          try {
            await updateDocWithSheetsMirror(firebaseUser, doc(db, 'projects', project.projectId), {
              invitedEmails: mergedInvites,
              updatedAt: now,
            });
            setProjects((prev) =>
              prev.map((p) =>
                p.projectId === project.projectId ? { ...p, invitedEmails: mergedInvites, updatedAt: now } : p,
              ),
            );
          } catch {
            // Non-blocking if invite list unchanged
          }
        }

        if (input.shareInChat) {
          const msg: ChatMessage = {
            msgId: makeId('MSG'),
            projectId: project.projectId,
            senderId: firebaseUser.uid,
            senderName: user.name,
            senderRole: isAdmin ? 'Admin' : 'Project Head',
            message: meeting.agenda
              ? `Scheduled meeting: ${meeting.title} — ${meeting.agenda}`
              : `Scheduled meeting: ${meeting.title}`,
            createdAt: now,
            messageType: 'MEETING_INVITE',
            meetingUrl: safeUrl,
            meetingTitle: meeting.title,
            scheduledFor: meeting.scheduledFor,
          };
          await setDocWithSheetsMirror(firebaseUser, doc(db, 'chat_messages', msg.msgId), msg);
          setChatMessages((prev) => [...prev, msg]);
        }

        pushToast(
          input.shareInChat
            ? 'Meeting created and shared in squad chat.'
            : 'Meeting link created.',
          'success',
        );
        return meeting;
      } catch (error) {
        handleFirestoreError(error, OperationType.CREATE, `meetings/${meeting.meetingId}`);
        return null;
      }
    },
    [firebaseUser, isAdmin, isProjectHead, projects, pushToast, user.email, user.name],
  );

  const createPost = useCallback(
    async (input: { title: string; body: string; topicTag: PostTag; githubRepoUrl?: string }) => {
      if (!firebaseUser) {
        pushToast('Sign in with Google to publish discussions.', 'error');
        return;
      }
      const cleanTag = input.topicTag.trim().slice(0, 40) || 'General';
      const safeRepo = input.githubRepoUrl?.trim() ? sanitizeGithubUrl(input.githubRepoUrl) : null;
      if (input.githubRepoUrl?.trim() && !safeRepo) {
        pushToast('Repository URL must be a valid https://github.com/owner/repo link.', 'error');
        return;
      }
      const now = new Date().toISOString();
      const newPost: CommunityPost = {
        postId: makeId('PST'),
        authorId: firebaseUser.uid,
        authorName: user.name,
        topicTag: cleanTag,
        title: input.title.trim(),
        body: input.body.trim(),
        upvotes: 0,
        upvotedBy: [],
        replies: [],
        createdAt: now,
        ...(safeRepo ? { githubRepoUrl: safeRepo } : {}),
      };
      try {
        await setDocWithSheetsMirror(firebaseUser, doc(db, 'posts', newPost.postId), newPost);
        setPosts((prev) => [newPost, ...prev]);
        pushToast('Discussion thread posted.', 'success');
      } catch (error) {
        handleFirestoreError(error, OperationType.CREATE, `posts/${newPost.postId}`);
      }
    },
    [firebaseUser, pushToast, user.name],
  );

  const togglePostUpvote = useCallback(
    async (postId: string) => {
      if (!firebaseUser) {
        pushToast('Sign in with Google to upvote discussions.', 'info');
        return;
      }
      const target = posts.find((p) => p.postId === postId);
      if (!target) return;
      const updated = toggleUpvoteList(target.upvotedBy, firebaseUser.uid);
      setPosts((prev) =>
        prev.map((p) =>
          p.postId === postId
            ? { ...p, upvotedBy: updated.upvotedBy, upvotes: updated.upvotes }
            : p,
        ),
      );
      try {
        await updateDocWithSheetsMirror(firebaseUser, doc(db, 'posts', postId), {
          upvotedBy: updated.upvotedBy,
          upvotes: updated.upvotes,
        });
      } catch (error) {
        handleFirestoreError(error, OperationType.UPDATE, `posts/${postId}`);
      }
    },
    [firebaseUser, posts, pushToast],
  );

  const replyToPost = useCallback(
    async (postId: string, text: string) => {
      if (!firebaseUser) {
        pushToast('Sign in with Google to post replies.', 'info');
        return;
      }
      const trimmed = text.trim();
      if (!trimmed) return;
      const reply = {
        replyId: makeId('RPL'),
        authorName: user.name,
        text: trimmed,
        createdAt: new Date().toISOString(),
      };
      const target = posts.find((p) => p.postId === postId);
      if (!target) return;
      const nextReplies = [...target.replies, reply];
      try {
        await updateDocWithSheetsMirror(firebaseUser, doc(db, 'posts', postId), { replies: nextReplies });
        setPosts((prev) =>
          prev.map((p) => (p.postId === postId ? { ...p, replies: nextReplies } : p)),
        );
        pushToast('Reply added.', 'success');
      } catch (error) {
        handleFirestoreError(error, OperationType.UPDATE, `posts/${postId}`);
      }
    },
    [firebaseUser, posts, pushToast, user.name],
  );

  const redeemReward = useCallback(
    async (itemId: string): Promise<boolean> => {
      if (!firebaseUser) {
        pushToast('Sign in with Google to redeem rewards.', 'error');
        return false;
      }
      const item = rewards.find((r) => r.itemId === itemId);
      if (!item) return false;
      if (!item.isActive || item.stock <= 0) {
        pushToast('This reward is currently out of stock.', 'error');
        return false;
      }
      if (user.rewardBalance < item.pointCost) {
        pushToast(`Insufficient balance. Need ${item.pointCost - user.rewardBalance} more pts.`, 'error');
        return false;
      }

      const now = new Date().toISOString();
      const nextBalance = computeNextBalance(user.rewardBalance, -item.pointCost);
      const entry: RewardLedgerEntry = {
        entryId: makeId('LED'),
        userId: firebaseUser.uid,
        delta: -item.pointCost,
        balanceAfter: nextBalance,
        reason: `Redeemed ${item.name}`,
        refId: itemId,
        createdAt: now,
      };

      try {
        await setDocWithSheetsMirror(firebaseUser, doc(db, 'users', firebaseUser.uid, 'ledger', entry.entryId), entry);
        await updateDocWithSheetsMirror(firebaseUser, doc(db, 'users', firebaseUser.uid), { rewardBalance: nextBalance });
      } catch (error) {
        handleFirestoreError(error, OperationType.WRITE, `users/${firebaseUser.uid}/ledger`);
        return false;
      }

      setUser((prev) => ({ ...prev, rewardBalance: nextBalance }));
      setLedger((prev) => [entry, ...prev]);
      setRewards((prev) =>
        prev.map((r) => (r.itemId === itemId ? { ...r, stock: Math.max(0, r.stock - 1) } : r)),
      );
      pushToast(`Redeemed "${item.name}". -${item.pointCost.toLocaleString()} pts recorded.`, 'success');
      return true;
    },
    [firebaseUser, pushToast, rewards, user.rewardBalance],
  );

  const sendChatMessage = useCallback(
    async (projectId: string, message: string) => {
      if (!firebaseUser) {
        pushToast('Sign in with Google to send squad messages.', 'error');
        return;
      }
      const trimmed = message.trim();
      if (!trimmed) return;
      const membership = assignments.find((a) => a.projectId === projectId);
      const isHeadOfChannel = headProjects.some((p) => p.projectId === projectId);
      const isInvited = projects
        .find((p) => p.projectId === projectId)
        ?.invitedEmails?.map((e) => e.toLowerCase())
        .includes(userEmailLower);

      if (!membership && !isAdmin && !isHeadOfChannel && !isInvited) {
        pushToast('Join this project squad before sending messages.', 'error');
        return;
      }

      const senderRole = isAdmin
        ? 'Admin'
        : isHeadOfChannel
          ? 'Project Head'
          : membership?.roleType || 'Invited';

      const msg: ChatMessage = {
        msgId: makeId('MSG'),
        projectId,
        senderId: firebaseUser.uid,
        senderName: user.name,
        senderRole,
        message: trimmed,
        createdAt: new Date().toISOString(),
        messageType: 'TEXT',
      };
      try {
        await setDocWithSheetsMirror(firebaseUser, doc(db, 'chat_messages', msg.msgId), msg);
        setChatMessages((prev) => [...prev, msg]);
      } catch (error) {
        handleFirestoreError(error, OperationType.CREATE, `chat_messages/${msg.msgId}`);
      }
    },
    [assignments, firebaseUser, headProjects, isAdmin, projects, pushToast, user.name, userEmailLower],
  );

  const submitTool = useCallback(
    async (input: { name: string; description: string; version: string; launchUrl: string }) => {
      if (!firebaseUser) {
        pushToast('Sign in with Google to submit tools.', 'error');
        return;
      }
      const tool: ToolItem = {
        toolId: makeId('TLS'),
        name: input.name.trim(),
        category: 'COMMUNITY',
        description: input.description.trim(),
        authorName: user.name,
        authorId: firebaseUser.uid,
        version: input.version.trim() || '1.0.0',
        status: 'IN_REVIEW',
        launchUrl: input.launchUrl.trim(),
        submittedAt: new Date().toISOString(),
      };
      try {
        await setDocWithSheetsMirror(firebaseUser, doc(db, 'tools', tool.toolId), tool);
        setTools((prev) => [tool, ...prev]);
        pushToast(`Submitted "${tool.name}" for review.`, 'success');
      } catch (error) {
        handleFirestoreError(error, OperationType.CREATE, `tools/${tool.toolId}`);
      }
    },
    [firebaseUser, pushToast, user.name],
  );

  const updateProfile = useCallback(
    async (input: { name: string; roleTitle: string; skills: string[] }) => {
      if (!firebaseUser) {
        pushToast('Sign in with Google to update your profile.', 'error');
        return;
      }
      const name = input.name.trim() || user.name;
      const roleTitle = input.roleTitle.trim() || user.roleTitle;
      const initials = getInitials(name);
      const skills = input.skills.map((s) => s.trim()).filter(Boolean).slice(0, 12);

      try {
        await updateDocWithSheetsMirror(firebaseUser, doc(db, 'users', firebaseUser.uid), {
          name,
          roleTitle,
          avatarInitials: initials,
          skills,
        });
        setUser((prev) => ({
          ...prev,
          name,
          roleTitle,
          avatarInitials: initials,
          skills,
        }));
        pushToast('Profile updated.', 'success');
      } catch (error) {
        handleFirestoreError(error, OperationType.UPDATE, `users/${firebaseUser.uid}`);
      }
    },
    [firebaseUser, pushToast, user.name, user.roleTitle],
  );

  return (
    <AppContext.Provider
      value={{
        user,
        firebaseUser,
        authReady,
        isAuthenticated: Boolean(firebaseUser),
        isAdmin,
        isProjectHead,
        platformRole,
        workspaceToken,
        isSigningIn,
        projects,
        headProjects,
        allUsers,
        assignments,
        teamAssignments,
        ledger,
        posts,
        rewards,
        tools,
        chatMessages,
        meetings,
        workSubmissions,
        toasts,
        signInGoogle,
        signOutUser,
        pushToast,
        dismissToast,
        assignAfterExamPass,
        updateAssignmentProgress,
        submitAssignmentGithub,
        submitWork,
        reviewWorkAsHead,
        awardWorkAsAdmin,
        returnWorkAsAdmin,
        reviewWorkSubmission,
        createProject,
        adminUpdateProject,
        inviteToProjectChat,
        createMeeting,
        createPost,
        togglePostUpvote,
        replyToPost,
        redeemReward,
        sendChatMessage,
        submitTool,
        updateProfile,
      }}
    >
      {children}
    </AppContext.Provider>
  );
}

export function useApp(): AppContextValue {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error('useApp must be used within AppProvider');
  return ctx;
}
