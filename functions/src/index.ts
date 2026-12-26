import { initializeApp } from "firebase-admin/app";
import { getFirestore } from "firebase-admin/firestore";
import { HttpsError, onCall } from "firebase-functions/v2/https";

initializeApp();

// The app uses a named Firestore database. Keep this ID aligned with
// firebase-applet-config.json; do not silently fall back to "(default)".
const DATABASE_ID = "ai-studio-37afd043-43fe-4137-ab03-361c5149a6ef";
const db = getFirestore(undefined, DATABASE_ID);
const REGION = "asia-south1";

type AnswerMap = Record<string, number>;

function requireVerifiedUser(request: { auth?: { uid: string; token: { email_verified?: unknown } } | null }) {
  if (!request.auth) throw new HttpsError("unauthenticated", "Sign in to submit this assessment.");
  if (request.auth.token.email_verified !== true) {
    throw new HttpsError("permission-denied", "Verify your email before submitting an assessment.");
  }
  return request.auth.uid;
}

function validateAnswers(value: unknown): AnswerMap {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    throw new HttpsError("invalid-argument", "Answers must be an object.");
  }
  const entries = Object.entries(value as Record<string, unknown>);
  if (entries.length > 100) throw new HttpsError("invalid-argument", "Too many answers.");
  const answers: AnswerMap = {};
  for (const [id, index] of entries) {
    if (!id || id.length > 128 || !Number.isInteger(index) || (index as number) < 0 || (index as number) > 20) {
      throw new HttpsError("invalid-argument", "An answer is invalid.");
    }
    answers[id] = index as number;
  }
  return answers;
}

function publicQuestion(question: Record<string, unknown>) {
  return {
    questionId: question.questionId,
    projectId: question.projectId,
    roleType: question.roleType,
    questionText: question.questionText,
    options: question.options,
    points: question.points,
    timeLimitSec: question.timeLimitSec,
  };
}

export const getPublishedAssessment = onCall({ region: REGION, enforceAppCheck: false }, async (request) => {
  requireVerifiedUser(request);
  const projectId = String(request.data?.projectId ?? "").trim();
  const roleType = String(request.data?.roleType ?? "").trim();
  if (!projectId || projectId.length > 128 || !roleType || roleType.length > 80) {
    throw new HttpsError("invalid-argument", "A valid project and role are required.");
  }

  const assessmentId = `A-${projectId}-${roleType.toLowerCase().replace(/[^a-z0-9]+/g, "-")}`.slice(0, 120);
  const snapshot = await db.collection("assessments").doc(assessmentId).get();
  if (!snapshot.exists || snapshot.data()?.status !== "PUBLISHED") {
    throw new HttpsError("not-found", "No published custom assessment is available.");
  }
  const data = snapshot.data()!;
  const questions = Array.isArray(data.questions) ? data.questions : [];
  if (questions.length < 1 || questions.length > 100) {
    throw new HttpsError("failed-precondition", "The assessment configuration is invalid.");
  }
  return {
    assessmentId,
    passingPercentage: Number(data.passingPercentage) || 70,
    durationMinutes: Number(data.durationMinutes) || 0,
    questions: questions.map((q: Record<string, unknown>) => publicQuestion(q)),
  };
});

export const gradePublishedAssessment = onCall({ region: REGION, enforceAppCheck: false }, async (request) => {
  const uid = requireVerifiedUser(request);
  const projectId = String(request.data?.projectId ?? "").trim();
  const roleType = String(request.data?.roleType ?? "").trim();
  const answers = validateAnswers(request.data?.answers);
  if (!projectId || projectId.length > 128 || !roleType || roleType.length > 80) {
    throw new HttpsError("invalid-argument", "A valid project and role are required.");
  }

  const assessmentId = `A-${projectId}-${roleType.toLowerCase().replace(/[^a-z0-9]+/g, "-")}`.slice(0, 120);
  const snapshot = await db.collection("assessments").doc(assessmentId).get();
  if (!snapshot.exists || snapshot.data()?.status !== "PUBLISHED") {
    throw new HttpsError("not-found", "The published assessment is no longer available.");
  }
  const data = snapshot.data()!;
  const questions = Array.isArray(data.questions) ? data.questions as Array<Record<string, unknown>> : [];
  if (questions.length < 1 || questions.length > 100) {
    throw new HttpsError("failed-precondition", "The assessment configuration is invalid.");
  }

  let totalPoints = 0;
  let earnedPoints = 0;
  let correctCount = 0;
  for (const question of questions) {
    const points = Number(question.points);
    const correctIndex = Number(question.correctIndex);
    const options = question.options;
    if (!Number.isFinite(points) || points <= 0 || !Number.isInteger(correctIndex) ||
        !Array.isArray(options) || correctIndex < 0 || correctIndex >= options.length) {
      throw new HttpsError("failed-precondition", "The assessment answer key is invalid.");
    }
    totalPoints += points;
    if (answers[String(question.questionId)] === correctIndex) {
      earnedPoints += points;
      correctCount += 1;
    }
  }
  const scorePct = totalPoints > 0 ? Math.round((earnedPoints / totalPoints) * 100) : 0;
  const passingPercentage = Number(data.passingPercentage) || 70;
  return {
    scorePct,
    passed: scorePct >= passingPercentage,
    earnedPoints,
    totalPoints,
    correctCount,
    questionCount: questions.length,
    feedback: scorePct >= passingPercentage
      ? `Passed with ${scorePct}%. You met the ${passingPercentage}% threshold.`
      : `Scored ${scorePct}%. A minimum of ${passingPercentage}% is required.`,
    submittedBy: uid,
  };
});
