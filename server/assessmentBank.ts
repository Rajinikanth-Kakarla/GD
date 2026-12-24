import type { RoleType } from '../src/types/domain.ts';

/**
 * Server-only assessment bank.
 * NEVER import this module from client-side React code — `correctIndex` is graded strictly server-side.
 */
export interface ServerAssessmentQuestion {
  questionId: string;
  projectId: string;
  roleType: RoleType;
  questionText: string;
  options: string[];
  correctIndex: number;
  points: number;
  timeLimitSec: number;
}

export const SERVER_ASSESSMENT_BANK: ServerAssessmentQuestion[] = [
  // SWE Questions (generic + project mapped)
  {
    questionId: 'Q-SWE-01',
    projectId: '*',
    roleType: 'SWE',
    questionText: 'Why must Google Apps Script Web App requests from a static frontend use Content-Type: text/plain;charset=utf-8?',
    options: [
      'Apps Script automatically encrypts text/plain payloads',
      'To avoid a CORS OPTIONS preflight request that Apps Script does not answer',
      'Because JSON.stringify only works with text/plain headers',
      'To reduce bandwidth usage by 50%',
    ],
    correctIndex: 1,
    points: 25,
    timeLimitSec: 45,
  },
  {
    questionId: 'Q-SWE-02',
    projectId: '*',
    roleType: 'SWE',
    questionText: 'Which approach best prevents double-spending reward points when two redemption requests arrive simultaneously?',
    options: [
      'Disabling the button in React after click',
      'Wrapping balance check, deduction, and ledger append in an atomic lock/transaction',
      'Using setTimeout to space out network requests',
      'Storing the balance in localStorage only',
    ],
    correctIndex: 1,
    points: 25,
    timeLimitSec: 45,
  },
  {
    questionId: 'Q-SWE-03',
    projectId: '*',
    roleType: 'SWE',
    questionText: 'How should passwords be stored in a user database?',
    options: [
      'Base64 encoded strings',
      'Plaintext in a protected column',
      'Cryptographically hashed with a unique per-user random salt',
      'MD5 hashed with a shared static prefix',
    ],
    correctIndex: 2,
    points: 25,
    timeLimitSec: 45,
  },
  {
    questionId: 'Q-SWE-04',
    projectId: '*',
    roleType: 'SWE',
    questionText: 'Why is HashRouter used when deploying a React SPA to GitHub Pages?',
    options: [
      'It accelerates CSS rendering performance',
      'It keeps navigation in the URL fragment so browser refreshes never trigger 404 errors',
      'It adds built-in authentication middleware',
      'It converts client routes into server-side API endpoints',
    ],
    correctIndex: 1,
    points: 25,
    timeLimitSec: 45,
  },

  // UI/UX Questions
  {
    questionId: 'Q-UIUX-01',
    projectId: '*',
    roleType: 'UI/UX',
    questionText: 'What is the WCAG AA minimum contrast ratio for normal body text?',
    options: ['2.5:1', '3.0:1', '4.5:1', '7.5:1'],
    correctIndex: 2,
    points: 25,
    timeLimitSec: 45,
  },
  {
    questionId: 'Q-UIUX-02',
    projectId: '*',
    roleType: 'UI/UX',
    questionText: 'Why should numeric values in financial ledgers and dashboards use tabular-nums?',
    options: [
      'To display numbers in italic typography',
      'To ensure vertical alignment across rows so values do not jitter when updated',
      'To shrink font size on mobile devices',
      'To automatically round decimals to integers',
    ],
    correctIndex: 1,
    points: 25,
    timeLimitSec: 45,
  },
  {
    questionId: 'Q-UIUX-03',
    projectId: '*',
    roleType: 'UI/UX',
    questionText: 'How should critical semantic states (success, warning, error) be communicated accessibly?',
    options: [
      'With color hue alone to save space',
      'Pairing semantic color with an explicit text label or clear icon',
      'Using pulsing neon borders around every row',
      'Hiding state labels inside hover-only tooltips',
    ],
    correctIndex: 1,
    points: 25,
    timeLimitSec: 45,
  },
  {
    questionId: 'Q-UIUX-04',
    projectId: '*',
    roleType: 'UI/UX',
    questionText: 'Which CSS properties are cheapest to animate for smooth 60fps UI transitions?',
    options: [
      'width, height, and margin',
      'top, left, and box-shadow spread',
      'transform and opacity',
      'border-width and font-size',
    ],
    correctIndex: 2,
    points: 25,
    timeLimitSec: 45,
  },

  // DevOps Questions
  {
    questionId: 'Q-DEVOPS-01',
    projectId: '*',
    roleType: 'DevOps',
    questionText: 'Where should API URLs or secrets used during a GitHub Pages Actions build be stored?',
    options: [
      'Hardcoded in index.html',
      'Committed inside a public README file',
      'Stored in GitHub Repository Secrets and injected during workflow execution',
      'Appended to URL query strings in navigation links',
    ],
    correctIndex: 2,
    points: 25,
    timeLimitSec: 45,
  },
  {
    questionId: 'Q-DEVOPS-02',
    projectId: '*',
    roleType: 'DevOps',
    questionText: 'What is the main benefit of an append-only Reward_Ledger table?',
    options: [
      'It reduces total row count to zero',
      'It creates an immutable audit trail to reconcile user balances safely',
      'It allows deleting past transactions without trace',
      'It eliminates the need for authentication',
    ],
    correctIndex: 1,
    points: 25,
    timeLimitSec: 45,
  },
  {
    questionId: 'Q-DEVOPS-03',
    projectId: '*',
    roleType: 'DevOps',
    questionText: 'Why should Vite be configured with base: "./" for static subpath hosting?',
    options: [
      'So built asset URLs resolve cleanly regardless of repository subpath',
      'To disable TypeScript checking',
      'To start an Express backend automatically',
      'To bypass browser same-origin rules',
    ],
    correctIndex: 0,
    points: 25,
    timeLimitSec: 45,
  },
  {
    questionId: 'Q-DEVOPS-04',
    projectId: '*',
    roleType: 'DevOps',
    questionText: 'What is the safest rollback strategy when a static deployment introduces a UI regression?',
    options: [
      'Edit compiled minified JS in place',
      'Re-deploy the previous known-good workflow artifact or revert the commit on main',
      'Delete the GitHub repository and start over',
      'Disable HTTPS certificates',
    ],
    correctIndex: 1,
    points: 25,
    timeLimitSec: 45,
  },

  // PM Questions
  {
    questionId: 'Q-PM-01',
    projectId: '*',
    roleType: 'PM',
    questionText: 'What makes an engineering acceptance criterion testable and unambiguous?',
    options: [
      'Describing desired mood in general adjectives',
      'Defining concrete inputs, expected state transitions, and measurable visible outcomes',
      'Listing only future roadmap ideas',
      'Leaving edge cases undefined until post-launch',
    ],
    correctIndex: 1,
    points: 25,
    timeLimitSec: 45,
  },
  {
    questionId: 'Q-PM-02',
    projectId: '*',
    roleType: 'PM',
    questionText: 'When a contributor squad hits a cross-team API dependency blocker, what is the best first action?',
    options: [
      'Wait silently until sprint review',
      'Document the interface contract, assign an owner, and agree on a stub or target date',
      'Cancel the entire project immediately',
      'Merge broken placeholder code to production',
    ],
    correctIndex: 1,
    points: 25,
    timeLimitSec: 45,
  },
  {
    questionId: 'Q-PM-03',
    projectId: '*',
    roleType: 'PM',
    questionText: 'Why should community-submitted tools enter IN_REVIEW before appearing publicly?',
    options: [
      'To inflate database row counts',
      'To verify security, functionality, and quality before production listing',
      'To slow down contributor velocity artificially',
      'Because browsers block tools with fewer than 5 reviews',
    ],
    correctIndex: 1,
    points: 25,
    timeLimitSec: 45,
  },
  {
    questionId: 'Q-PM-04',
    projectId: '*',
    roleType: 'PM',
    questionText: 'How should open role slots across a cross-functional project squad be balanced?',
    options: [
      'Assign every applicant to the same role regardless of assessment',
      'Match verified passing contributors to open SWE, UI/UX, DevOps, and PM capacity',
      'Skip role assessments to save time',
      'Close all projects after a single applicant joins',
    ],
    correctIndex: 1,
    points: 25,
    timeLimitSec: 45,
  },
];

export function getPublicQuestionsForRole(projectId: string, roleType: RoleType) {
  const exact = SERVER_ASSESSMENT_BANK.filter((q) => q.roleType === roleType);
  const pool = exact.length > 0 ? exact : SERVER_ASSESSMENT_BANK.filter((q) => q.roleType === 'SWE');
  return pool.map(({ correctIndex: _stripped, ...rest }) => ({
    ...rest,
    roleType,
    projectId,
  }));
}

export function gradeAssessmentOnServer(
  roleType: RoleType,
  answers: Record<string, number>,
) {
  const exact = SERVER_ASSESSMENT_BANK.filter((q) => q.roleType === roleType);
  const questions = exact.length > 0 ? exact : SERVER_ASSESSMENT_BANK.filter((q) => q.roleType === 'SWE');
  let earnedPoints = 0;
  let totalPoints = 0;
  let correctCount = 0;

  for (const q of questions) {
    totalPoints += q.points;
    if (typeof answers[q.questionId] === 'number' && answers[q.questionId] === q.correctIndex) {
      earnedPoints += q.points;
      correctCount += 1;
    }
  }

  const scorePct = totalPoints > 0 ? Math.round((earnedPoints / totalPoints) * 100) : 0;
  const passed = scorePct >= 70;
  return {
    scorePct,
    passed,
    earnedPoints,
    totalPoints,
    correctCount,
    questionCount: questions.length,
    feedback: passed
      ? `Passed with ${scorePct}%. You met the 70% engineering bar for the ${roleType} squad slot.`
      : `Scored ${scorePct}%. A minimum of 70% is required to unlock squad assignment. Review the concepts and try again.`,
  };
}
