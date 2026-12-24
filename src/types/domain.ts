export type CoreRoleType = 'SWE' | 'UI/UX' | 'DevOps' | 'PM';
export type RoleType = string;

export const DEFAULT_ROLES: CoreRoleType[] = ['SWE', 'UI/UX', 'DevOps', 'PM'];

export type PlatformRole = 'ADMIN' | 'PROJECT_HEAD' | 'MEMBER' | 'GUEST';

export type ProjectStatus = 'OPEN' | 'ACTIVE' | 'COMPLETED';

export type PostTag = string;

export type ToolCategory = 'OFFICIAL' | 'COMMUNITY';
export type ToolStatus = 'PRODUCTION_READY' | 'IN_REVIEW';

export interface UserProfile {
  uid: string;
  name: string;
  email: string;
  roleTitle: string;
  platformRole?: PlatformRole;
  avatarInitials: string;
  skills: string[];
  rewardBalance: number;
  status: 'ACTIVE' | 'BANNED';
  createdAt: string;
}

export interface Project {
  projectId: string;
  title: string;
  shortDesc: string;
  domain: string;
  techStack: string[];
  status: ProjectStatus;
  pointBounty: number;
  totalSlots: number;
  openSlots: Record<string, number>;
  createdBy: string;
  updatedAt: string;
  imageUrl?: string;
  githubRepoUrl?: string;
  headUserId?: string;
  headEmail?: string;
  headName?: string;
  invitedEmails?: string[];
}

export interface AssessmentQuestionPublic {
  questionId: string;
  projectId: string;
  roleType: RoleType;
  questionText: string;
  options: string[];
  points: number;
  timeLimitSec: number;
}

export interface AssessmentResult {
  scorePct: number;
  passed: boolean;
  earnedPoints: number;
  totalPoints: number;
  correctCount: number;
  questionCount: number;
  feedback: string;
}

export interface Assignment {
  assignmentId: string;
  projectId: string;
  userId: string;
  userEmail?: string;
  userName?: string;
  roleType: RoleType;
  status: 'WORKING' | 'COMPLETED';
  progressPct: number;
  peerRating: number;
  assignedAt: string;
  completedAt?: string;
  githubRepoUrl?: string;
  workNotes?: string;
  workSubmittedAt?: string;
}

export interface PostReply {
  replyId: string;
  authorName: string;
  text: string;
  createdAt: string;
}

export interface CommunityPost {
  postId: string;
  authorId: string;
  authorName: string;
  topicTag: PostTag;
  title: string;
  body: string;
  upvotes: number;
  upvotedBy: string[];
  replies: PostReply[];
  createdAt: string;
  githubRepoUrl?: string;
}

export interface RewardLedgerEntry {
  entryId: string;
  userId: string;
  delta: number;
  balanceAfter: number;
  reason: string;
  refId: string;
  createdAt: string;
}

export interface RewardItem {
  itemId: string;
  name: string;
  category: string;
  description: string;
  pointCost: number;
  stock: number;
  imageUrl?: string;
  iconKey: 'keyboard' | 'package' | 'cloud' | 'book' | 'award' | 'monitor';
  isActive: boolean;
}

export interface ChatMessage {
  msgId: string;
  projectId: string;
  senderId: string;
  senderName: string;
  senderRole: string;
  message: string;
  createdAt: string;
  messageType?: 'TEXT' | 'MEETING_INVITE';
  meetingUrl?: string;
  meetingTitle?: string;
  scheduledFor?: string;
}

export interface MeetingInvite {
  meetingId: string;
  projectId: string;
  projectTitle: string;
  title: string;
  meetingUrl: string;
  scheduledFor: string;
  agenda: string;
  createdByUid: string;
  createdByName: string;
  createdByEmail: string;
  invitedEmails: string[];
  status: 'SCHEDULED' | 'ENDED';
  createdAt: string;
}

export interface ToolItem {
  toolId: string;
  name: string;
  category: ToolCategory;
  description: string;
  authorName: string;
  authorId: string;
  version: string;
  status: ToolStatus;
  launchUrl: string;
  submittedAt: string;
}

export type WorkSubmissionStatus =
  | 'SUBMITTED_TO_HEAD'
  | 'CHANGES_REQUESTED_BY_HEAD'
  | 'SUBMITTED_TO_ADMIN'
  | 'CHANGES_REQUESTED_BY_ADMIN'
  | 'APPROVED_AWARDED'
  // Legacy compatibility statuses
  | 'SUBMITTED'
  | 'REVIEWED'
  | 'CHANGES_REQUESTED';

export interface WorkSubmission {
  submissionId: string;
  userId: string;
  authorName: string;
  authorEmail: string;
  projectId: string;
  projectTitle: string;
  githubRepoUrl: string;
  branchOrPr: string;
  summary: string;
  status: WorkSubmissionStatus;
  createdAt: string;
  projectHeadEmail?: string;
  projectHeadName?: string;
  headNote?: string;
  submittedToAdminAt?: string;
  adminNote?: string;
  pointsAwarded?: number;
  awardedAt?: string;
}

export interface ToastItem {
  id: string;
  message: string;
  kind: 'success' | 'error' | 'info';
}

export type DashboardTabId =
  | 'overview'
  | 'submissions'
  | 'working'
  | 'worked'
  | 'chat'
  | 'video'
  | 'ledger'
  | 'head-review'
  | 'admin'
  | 'profile';
