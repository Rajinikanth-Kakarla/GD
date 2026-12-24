/**
 * Garuda Dynamics — Google Apps Script Web App Backend (Code.gs)
 *
 * Deployment:
 * 1. Create a Google Spreadsheet owned by the Garuda Dynamics administrator.
 * 2. Open Extensions -> Apps Script and replace Code.gs with this file.
 * 3. In Project Settings -> Script Properties, add SHEET_ID = the spreadsheet ID.
 * 4. Run setupDatabase() once and authorize the script. It creates the legacy tabs
 *    plus Firebase_Users, Firebase_Login_Audit and per-collection Firebase_* tabs.
 * 5. Deploy -> New deployment -> Web app -> Execute as: Me -> Who has access: Anyone.
 * 6. Add the deployment /exec URL as GitHub Actions repository secret VITE_API_URL.
 * 7. Re-run the Vite GitHub Pages workflow so VITE_API_URL is included in the build.
 *
 * Firebase Authentication + Firestore stay authoritative. This script mirrors
 * verified account/profile and app records into Sheets; it never stores passwords
 * or Firebase / Google OAuth tokens. Keep the spreadsheet private to administrators.
 */

const SHEET_ID = 'YOUR_SHEET_ID_HERE';
const SESSION_TTL_DAYS = 7;

/**
 * Firebase-to-Sheets reporting mirror.
 * Firebase Authentication + Firestore remain the source of truth.
 * Never write passwords, Firebase ID tokens, OAuth access tokens, or refresh tokens here.
 */
const FIREBASE_API_KEY = 'AIzaSyCdsLn6n6O41tcAMmFrPVuRRH6P9wTMPOg';
const FIREBASE_ADMIN_EMAIL = 'rajinikanthkakarla.03@gmail.com';

const FIREBASE_MIRROR_SCHEMAS = {
  projects: {
    tab: 'Firebase_Projects',
    fields: ['projectId', 'title', 'shortDesc', 'domain', 'techStack', 'status', 'pointBounty', 'totalSlots', 'openSlots', 'createdBy', 'updatedAt', 'githubRepoUrl', 'headUserId', 'headEmail', 'headName', 'invitedEmails'],
  },
  assignments: {
    tab: 'Firebase_Assignments',
    fields: ['assignmentId', 'projectId', 'userId', 'userEmail', 'userName', 'roleType', 'status', 'progressPct', 'peerRating', 'assignedAt', 'completedAt', 'githubRepoUrl', 'workNotes', 'workSubmittedAt'],
  },
  reward_ledger: {
    tab: 'Firebase_Reward_Ledger',
    fields: ['entryId', 'userId', 'delta', 'balanceAfter', 'reason', 'refId', 'createdAt'],
  },
  work_submissions: {
    tab: 'Firebase_Work_Submissions',
    fields: ['submissionId', 'userId', 'authorName', 'authorEmail', 'projectId', 'projectTitle', 'githubRepoUrl', 'branchOrPr', 'summary', 'status', 'projectHeadEmail', 'projectHeadName', 'headNote', 'submittedToAdminAt', 'adminNote', 'pointsAwarded', 'awardedAt', 'createdAt'],
  },
  posts: {
    tab: 'Firebase_Posts',
    fields: ['postId', 'authorId', 'authorName', 'topicTag', 'title', 'body', 'upvotes', 'upvotedBy', 'replies', 'createdAt', 'githubRepoUrl'],
  },
  chat_messages: {
    tab: 'Firebase_Chat_Messages',
    fields: ['msgId', 'projectId', 'senderId', 'senderName', 'senderRole', 'message', 'createdAt', 'messageType', 'meetingUrl', 'meetingTitle', 'scheduledFor'],
  },
  meetings: {
    tab: 'Firebase_Meetings',
    fields: ['meetingId', 'projectId', 'projectTitle', 'title', 'meetingUrl', 'scheduledFor', 'agenda', 'createdByUid', 'createdByName', 'createdByEmail', 'invitedEmails', 'status', 'createdAt'],
  },
  tools: {
    tab: 'Firebase_Tools',
    fields: ['toolId', 'name', 'category', 'description', 'authorName', 'authorId', 'version', 'status', 'launchUrl', 'submittedAt'],
  },
};

const FIREBASE_USER_HEADERS = [
  'document_id', 'owner_uid', 'owner_email', 'synced_at',
  'uid', 'email', 'name', 'photoURL', 'authProvider', 'roleTitle',
  'platformRole', 'avatarInitials', 'skills', 'rewardBalance', 'status',
  'createdAt', 'lastSeenAt', 'record_json',
];

const FIREBASE_LOGIN_HEADERS = [
  'event_id', 'firebase_uid', 'email', 'display_name', 'provider', 'login_at',
];

function getConfiguredSpreadsheet() {
  const propertyId = PropertiesService.getScriptProperties().getProperty('SHEET_ID');
  const id = propertyId || SHEET_ID;
  if (!id || id === 'YOUR_SHEET_ID_HERE' || id.indexOf('YOUR_') === 0) {
    throw new Error('Configure SHEET_ID in Apps Script Script Properties before syncing.');
  }
  return SpreadsheetApp.openById(id);
}

function verifyFirebaseIdToken(idToken) {
  if (!idToken) throw new Error('Firebase ID token is required.');
  const endpoint = 'https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=' + encodeURIComponent(FIREBASE_API_KEY);
  const response = UrlFetchApp.fetch(endpoint, {
    method: 'post',
    contentType: 'application/json',
    payload: JSON.stringify({ idToken: idToken }),
    muteHttpExceptions: true,
  });
  const status = response.getResponseCode();
  const body = JSON.parse(response.getContentText() || '{}');
  if (status !== 200 || !body.users || !body.users.length) {
    throw new Error('Firebase token validation failed. Check the Firebase API key and ID token.');
  }
  const user = body.users[0];
  if (!user.localId || !user.email || user.emailVerified !== true) {
    throw new Error('A verified Firebase account is required for Sheets synchronization.');
  }
  return user;
}

function getFirebaseProvider(user) {
  const providers = (user.providerUserInfo || []).map(function (item) {
    return String(item.providerId || '');
  }).filter(Boolean);
  return providers.join(',') || 'firebase';
}

function ensureFirebaseMirrorSheet(tabName, headers) {
  const ss = getConfiguredSpreadsheet();
  let sheet = ss.getSheetByName(tabName);
  if (!sheet) sheet = ss.insertSheet(tabName);
  if (sheet.getLastRow() === 0) {
    sheet.getRange(1, 1, 1, headers.length).setValues([headers]);
    sheet.getRange(1, 1, 1, headers.length).setFontWeight('bold');
    sheet.setFrozenRows(1);
  }
  return sheet;
}

function ensureFirebaseMirrorSheets() {
  ensureFirebaseMirrorSheet('Firebase_Users', FIREBASE_USER_HEADERS);
  ensureFirebaseMirrorSheet('Firebase_Login_Audit', FIREBASE_LOGIN_HEADERS);
  Object.keys(FIREBASE_MIRROR_SCHEMAS).forEach(function (collectionName) {
    const config = FIREBASE_MIRROR_SCHEMAS[collectionName];
    const headers = ['document_id', 'owner_uid', 'owner_email', 'synced_at']
      .concat(config.fields)
      .concat(['record_json']);
    ensureFirebaseMirrorSheet(config.tab, headers);
  });
}

function removeSensitiveMirrorFields(value) {
  if (Array.isArray(value)) {
    return value.map(removeSensitiveMirrorFields);
  }
  if (!value || typeof value !== 'object') return value;
  const blocked = /^(password|password_hash|salt|token|idtoken|firebaseidtoken|accesstoken|refreshtoken)$/i;
  const clean = {};
  Object.keys(value).forEach(function (key) {
    if (!blocked.test(key)) clean[key] = removeSensitiveMirrorFields(value[key]);
  });
  return clean;
}

function mirrorCellValue(value) {
  if (value === null || value === undefined) return '';
  if (Array.isArray(value) || (typeof value === 'object')) return JSON.stringify(value);
  return value;
}

function findMirrorRow(sheet, documentId) {
  const lastRow = sheet.getLastRow();
  if (lastRow < 2) return 0;
  const ids = sheet.getRange(2, 1, lastRow - 1, 1).getDisplayValues();
  for (let i = 0; i < ids.length; i++) {
    if (String(ids[i][0]) === String(documentId)) return i + 2;
  }
  return 0;
}

function upsertFirebaseMirrorRow(tabName, headers, documentId, ownerUid, ownerEmail, record) {
  const safeRecord = removeSensitiveMirrorFields(record || {});
  const recordJson = JSON.stringify(safeRecord);
  if (recordJson.length > 45000) {
    throw new Error('Record is too large for a Google Sheets cell: ' + documentId);
  }

  const sheet = ensureFirebaseMirrorSheet(tabName, headers);
  const row = headers.map(function (header) {
    if (header === 'document_id') return documentId;
    if (header === 'owner_uid') return ownerUid || '';
    if (header === 'owner_email') return ownerEmail || '';
    if (header === 'synced_at') return new Date().toISOString();
    if (header === 'record_json') return recordJson;
    return mirrorCellValue(safeRecord[header]);
  });
  const existingRow = findMirrorRow(sheet, documentId);
  if (existingRow) {
    sheet.getRange(existingRow, 1, 1, headers.length).setValues([row]);
  } else {
    sheet.appendRow(row);
  }
}

function syncFirebaseUserToSheet(firebaseUser, profile) {
  if (!profile || (profile.uid && String(profile.uid) !== String(firebaseUser.localId))) {
    throw new Error('User profile UID does not match the authenticated Firebase user.');
  }
  const provider = getFirebaseProvider(firebaseUser);
  const record = removeSensitiveMirrorFields({
    uid: firebaseUser.localId,
    email: firebaseUser.email,
    name: profile.name || firebaseUser.displayName || '',
    photoURL: firebaseUser.photoUrl || '',
    authProvider: provider,
    roleTitle: profile.roleTitle || 'Contributor',
    platformRole: String(firebaseUser.email).toLowerCase() === FIREBASE_ADMIN_EMAIL ? 'ADMIN' : (profile.platformRole || 'MEMBER'),
    avatarInitials: profile.avatarInitials || '',
    skills: profile.skills || [],
    rewardBalance: Number(profile.rewardBalance || 0),
    status: profile.status || 'ACTIVE',
    createdAt: profile.createdAt || '',
    lastSeenAt: new Date().toISOString(),
  });
  upsertFirebaseMirrorRow(
    'Firebase_Users',
    FIREBASE_USER_HEADERS,
    firebaseUser.localId,
    firebaseUser.localId,
    firebaseUser.email,
    record,
  );
}

function handleFirebaseMirrorAction(action, firebaseUser, data) {
  const uid = String(firebaseUser.localId);
  const email = String(firebaseUser.email || '').toLowerCase();
  const isAdmin = email === FIREBASE_ADMIN_EMAIL;

  if (action === 'FIREBASE_LOGIN') {
    const sheet = ensureFirebaseMirrorSheet('Firebase_Login_Audit', FIREBASE_LOGIN_HEADERS);
    sheet.appendRow([
      Utilities.getUuid(),
      uid,
      email,
      firebaseUser.displayName || '',
      getFirebaseProvider(firebaseUser),
      new Date().toISOString(),
    ]);
    return { logged: true };
  }

  if (action === 'FIREBASE_SYNC_USER') {
    syncFirebaseUserToSheet(firebaseUser, data.profile || {});
    return { synced: true };
  }

  if (action !== 'FIRESTORE_UPSERT') {
    throw new Error('Unknown Firebase sync action: ' + action);
  }

  if (String(data.actorUid || '') !== uid) {
    throw new Error('The sync actor does not match the authenticated Firebase user.');
  }
  const collectionName = String(data.collection || '');
  const config = FIREBASE_MIRROR_SCHEMAS[collectionName];
  if (!config) throw new Error('Collection is not approved for Sheets mirroring: ' + collectionName);

  const documentId = String(data.documentId || '').trim();
  const record = data.record;
  if (!documentId || !record || typeof record !== 'object' || Array.isArray(record)) {
    throw new Error('A document ID and record object are required.');
  }

  if (!isAdmin) {
    let authorized = false;
    if (collectionName === 'assignments' || collectionName === 'reward_ledger') {
      authorized = String(record.userId || '') === uid;
    } else if (collectionName === 'work_submissions') {
      authorized = String(record.userId || '') === uid ||
        String(record.projectHeadEmail || '').toLowerCase() === email;
    } else if (collectionName === 'projects') {
      authorized = String(record.headUserId || '') === uid ||
        String(record.headEmail || '').toLowerCase() === email;
    } else if (collectionName === 'chat_messages') {
      authorized = String(record.senderId || '') === uid;
    } else if (collectionName === 'meetings') {
      authorized = String(record.createdByUid || '') === uid;
    } else if (collectionName === 'tools') {
      authorized = String(record.authorId || '') === uid;
    } else if (collectionName === 'posts') {
      // Firestore has already accepted the post create/update before this mirror call.
      authorized = true;
    }
    if (!authorized) throw new Error('This account is not allowed to mirror this record.');
  }

  const safeRecord = removeSensitiveMirrorFields(record);
  const ownerUid = safeRecord.userId || safeRecord.authorId || safeRecord.senderId ||
    safeRecord.createdByUid || safeRecord.headUserId || uid;
  const ownerEmail = safeRecord.authorEmail || safeRecord.createdByEmail ||
    safeRecord.userEmail || safeRecord.headEmail || firebaseUser.email || '';
  const headers = ['document_id', 'owner_uid', 'owner_email', 'synced_at']
    .concat(config.fields)
    .concat(['record_json']);

  upsertFirebaseMirrorRow(
    config.tab,
    headers,
    documentId,
    ownerUid,
    ownerEmail,
    safeRecord,
  );
  return { synced: true, collection: collectionName, documentId: documentId };
}

const SCHEMAS = {
  Users: ['user_id', 'name', 'email', 'password_hash', 'salt', 'role_title', 'avatar_initials', 'skills_csv', 'reward_balance', 'status', 'created_at'],
  Sessions: ['token', 'user_id', 'email', 'created_at', 'expires_at', 'is_revoked'],
  Projects: ['project_id', 'title', 'short_desc', 'domain', 'tech_stack_csv', 'status', 'point_bounty', 'total_slots', 'open_slots_json', 'created_by', 'updated_at'],
  Assessments: ['question_id', 'project_id', 'role_type', 'question_text', 'options_json', 'correct_index', 'points', 'time_limit_sec'],
  Submissions: ['submission_id', 'user_id', 'project_id', 'role_type', 'answers_json', 'score_pct', 'passed', 'assigned', 'submitted_at'],
  Assignments: ['assignment_id', 'project_id', 'user_id', 'role_type', 'status', 'progress_pct', 'peer_rating', 'assigned_at', 'completed_at', 'github_repo_url', 'work_summary', 'last_submission_at'],
  Community_Posts: ['post_id', 'author_id', 'author_name', 'topic_tag', 'title', 'body', 'upvotes', 'upvoted_by_csv', 'replies_json', 'created_at', 'github_repo_url'],
  Reward_Ledger: ['entry_id', 'user_id', 'delta', 'balance_after', 'reason', 'ref_id', 'created_at'],
  Reward_Store: ['item_id', 'name', 'category', 'description', 'point_cost', 'stock', 'image_icon', 'is_active'],
  Project_Chat: ['msg_id', 'project_id', 'sender_id', 'sender_name', 'sender_role', 'message', 'created_at'],
  Tools: ['tool_id', 'name', 'category', 'description', 'author_name', 'version', 'status', 'launch_url', 'submitted_at'],
  Work_Submissions: ['submission_id', 'user_id', 'author_name', 'author_email', 'project_id', 'project_title', 'github_repo_url', 'branch_or_pr', 'summary', 'status', 'created_at'],
};

function doPost(e) {
  try {
    const raw = (e && e.postData && e.postData.contents) ? e.postData.contents : '{}';
    const payload = JSON.parse(raw);
    const action = String(payload.action || '').trim().toUpperCase();
    const token = payload.token ? String(payload.token) : '';
    const data = payload.data || {};

    let result;
    if (action === 'FIREBASE_LOGIN' || action === 'FIREBASE_SYNC_USER' || action === 'FIRESTORE_UPSERT') {
      const firebaseUser = verifyFirebaseIdToken(payload.firebaseIdToken);
      result = handleFirebaseMirrorAction(action, firebaseUser, data);
    } else {
      result = routeAction(action, token, data);
    }
    return jsonResponse({ ok: true, data: result, error: null });
  } catch (err) {
    return jsonResponse({ ok: false, data: null, error: err && err.message ? err.message : String(err) });
  }
}

function doGet() {
  return jsonResponse({ ok: true, data: { service: 'Garuda Dynamics API', status: 'ready' }, error: null });
}

function jsonResponse(obj) {
  return ContentService
    .createTextOutput(JSON.stringify(obj))
    .setMimeType(ContentService.MimeType.JSON);
}

function getSpreadsheet() {
  return getConfiguredSpreadsheet();
}

function withLock(fn) {
  const lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    return fn();
  } finally {
    lock.releaseLock();
  }
}

function hashPassword(salt, password) {
  const digest = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, String(salt) + String(password));
  return digest.map(function (byte) {
    const v = byte < 0 ? byte + 256 : byte;
    return ('0' + v.toString(16)).slice(-2);
  }).join('');
}

function safeEqual(a, b) {
  const sa = String(a || '');
  const sb = String(b || '');
  if (sa.length !== sb.length) return false;
  let diff = 0;
  for (let i = 0; i < sa.length; i++) {
    diff |= sa.charCodeAt(i) ^ sb.charCodeAt(i);
  }
  return diff === 0;
}

function getSheetRows(sheetName) {
  const sheet = getSpreadsheet().getSheetByName(sheetName);
  if (!sheet) throw new Error('Missing sheet tab: ' + sheetName);
  const values = sheet.getDataRange().getValues();
  if (values.length <= 1) return [];
  const headers = values[0];
  return values.slice(1).map(function (row, idx) {
    const obj = { _rowIndex: idx + 2 };
    headers.forEach(function (h, i) { obj[h] = row[i]; });
    return obj;
  });
}

function appendRowObj(sheetName, obj) {
  const sheet = getSpreadsheet().getSheetByName(sheetName);
  const headers = SCHEMAS[sheetName];
  const row = headers.map(function (h) {
    return obj[h] !== undefined && obj[h] !== null ? obj[h] : '';
  });
  sheet.appendRow(row);
  return obj;
}

function updateRowByKey(sheetName, keyField, keyValue, updates) {
  const sheet = getSpreadsheet().getSheetByName(sheetName);
  const headers = SCHEMAS[sheetName];
  const values = sheet.getDataRange().getValues();
  const keyIdx = headers.indexOf(keyField);
  for (let r = 1; r < values.length; r++) {
    if (String(values[r][keyIdx]) === String(keyValue)) {
      Object.keys(updates).forEach(function (k) {
        const colIdx = headers.indexOf(k);
        if (colIdx >= 0) {
          sheet.getRange(r + 1, colIdx + 1).setValue(updates[k]);
        }
      });
      return true;
    }
  }
  return false;
}

function sanitizeUser(u) {
  return {
    user_id: String(u.user_id),
    name: String(u.name),
    email: String(u.email),
    role_title: String(u.role_title),
    avatar_initials: String(u.avatar_initials),
    skills_csv: String(u.skills_csv || ''),
    reward_balance: Number(u.reward_balance || 0),
    status: String(u.status || 'ACTIVE'),
    created_at: String(u.created_at),
  };
}

function validateSession(token) {
  if (!token) throw new Error('Authentication required');
  const sessions = getSheetRows('Sessions');
  const session = sessions.find(function (s) { return String(s.token) === String(token); });
  if (!session) throw new Error('Invalid session token');
  if (String(session.is_revoked).toUpperCase() === 'TRUE') throw new Error('Session revoked');
  if (new Date(session.expires_at).getTime() < Date.now()) throw new Error('Session expired');

  const users = getSheetRows('Users');
  const user = users.find(function (u) { return String(u.user_id) === String(session.user_id); });
  if (!user || String(user.status) !== 'ACTIVE') throw new Error('Account inactive');
  return user;
}

function createSessionForUser(user) {
  const token = Utilities.getUuid();
  const now = new Date();
  const expires = new Date(now.getTime() + SESSION_TTL_DAYS * 24 * 60 * 60 * 1000);
  appendRowObj('Sessions', {
    token: token,
    user_id: user.user_id,
    email: user.email,
    created_at: now.toISOString(),
    expires_at: expires.toISOString(),
    is_revoked: 'FALSE',
  });
  return token;
}

function routeAction(action, token, data) {
  switch (action) {
    case 'REGISTER':
      return withLock(function () {
        const name = String(data.name || '').trim();
        const email = String(data.email || '').trim().toLowerCase();
        const password = String(data.password || '');
        const roleTitle = String(data.role_title || 'Contributor').trim();
        if (!name || !email || password.length < 8) {
          throw new Error('Provide name, valid email, and password (8+ characters).');
        }
        const users = getSheetRows('Users');
        if (users.some(function (u) { return String(u.email).toLowerCase() === email; })) {
          throw new Error('An account with this email already exists.');
        }
        const salt = Utilities.getUuid();
        const userId = 'USR-' + String(users.length + 1).padStart(3, '0');
        const initials = name.split(/\s+/).map(function (p) { return p[0]; }).join('').slice(0, 2).toUpperCase();
        const now = new Date().toISOString();
        const newUser = {
          user_id: userId,
          name: name,
          email: email,
          password_hash: hashPassword(salt, password),
          salt: salt,
          role_title: roleTitle,
          avatar_initials: initials || 'GD',
          skills_csv: String(data.skills_csv || 'TypeScript,React'),
          reward_balance: 100,
          status: 'ACTIVE',
          created_at: now,
        };
        appendRowObj('Users', newUser);
        appendRowObj('Reward_Ledger', {
          entry_id: 'LED-' + Utilities.getUuid().slice(0, 8),
          user_id: userId,
          delta: 100,
          balance_after: 100,
          reason: 'Welcome onboarding bonus',
          ref_id: userId,
          created_at: now,
        });
        const newToken = createSessionForUser(newUser);
        return { token: newToken, user: sanitizeUser(newUser) };
      });

    case 'LOGIN': {
      const email = String(data.email || '').trim().toLowerCase();
      const password = String(data.password || '');
      const users = getSheetRows('Users');
      const user = users.find(function (u) { return String(u.email).toLowerCase() === email; });
      if (!user || String(user.status) !== 'ACTIVE') throw new Error('Invalid email or password.');
      const computed = hashPassword(user.salt, password);
      if (!safeEqual(computed, user.password_hash)) throw new Error('Invalid email or password.');
      const sessionToken = createSessionForUser(user);
      return { token: sessionToken, user: sanitizeUser(user) };
    }

    case 'LOGOUT':
      if (token) {
        updateRowByKey('Sessions', 'token', token, { is_revoked: 'TRUE' });
      }
      return { loggedOut: true };

    case 'GET_BOOTSTRAP': {
      const projects = getSheetRows('Projects').map(function (p) {
        delete p._rowIndex;
        return p;
      });
      const posts = getSheetRows('Community_Posts').map(function (p) {
        delete p._rowIndex;
        return p;
      });
      const store = getSheetRows('Reward_Store').filter(function (i) {
        return String(i.is_active).toUpperCase() === 'TRUE';
      }).map(function (i) { delete i._rowIndex; return i; });
      const tools = getSheetRows('Tools').filter(function (t) {
        return String(t.status) === 'PRODUCTION_READY';
      }).map(function (t) { delete t._rowIndex; return t; });

      let user = null;
      let assignments = [];
      let ledger = [];
      if (token) {
        try {
          const validUser = validateSession(token);
          user = sanitizeUser(validUser);
          assignments = getSheetRows('Assignments')
            .filter(function (a) { return String(a.user_id) === user.user_id; })
            .map(function (a) { delete a._rowIndex; return a; });
          ledger = getSheetRows('Reward_Ledger')
            .filter(function (l) { return String(l.user_id) === user.user_id; })
            .map(function (l) { delete l._rowIndex; return l; });
        } catch (_ignored) {
          user = null;
        }
      }
      return { projects: projects, posts: posts, store: store, tools: tools, user: user, assignments: assignments, ledger: ledger };
    }

    case 'GET_ASSESSMENT': {
      validateSession(token);
      const projectId = String(data.project_id || '');
      const roleType = String(data.role_type || '');
      const questions = getSheetRows('Assessments')
        .filter(function (q) {
          return String(q.project_id) === projectId && String(q.role_type) === roleType;
        })
        .map(function (q) {
          return {
            question_id: q.question_id,
            project_id: q.project_id,
            role_type: q.role_type,
            question_text: q.question_text,
            options: JSON.parse(q.options_json || '[]'),
            points: Number(q.points || 20),
            time_limit_sec: Number(q.time_limit_sec || 60),
          };
        });
      return { questions: questions };
    }

    case 'SUBMIT_ASSESSMENT':
      return withLock(function () {
        const user = validateSession(token);
        const projectId = String(data.project_id || '');
        const roleType = String(data.role_type || '');
        const answers = data.answers || {};
        const questions = getSheetRows('Assessments').filter(function (q) {
          return String(q.project_id) === projectId && String(q.role_type) === roleType;
        });
        if (!questions.length) throw new Error('No assessment found for this role.');

        let earned = 0;
        let total = 0;
        questions.forEach(function (q) {
          const pts = Number(q.points || 20);
          total += pts;
          if (Number(answers[q.question_id]) === Number(q.correct_index)) {
            earned += pts;
          }
        });
        const scorePct = total > 0 ? Math.round((earned / total) * 100) : 0;
        const passed = scorePct >= 70;
        const now = new Date().toISOString();
        let assigned = false;
        let bonusPoints = 0;

        if (passed) {
          const project = getSheetRows('Projects').find(function (p) { return String(p.project_id) === projectId; });
          if (project) {
            const slots = JSON.parse(project.open_slots_json || '{}');
            const available = Number(slots[roleType] || 0);
            if (available > 0) {
              slots[roleType] = available - 1;
              updateRowByKey('Projects', 'project_id', projectId, {
                open_slots_json: JSON.stringify(slots),
                updated_at: now,
              });
              appendRowObj('Assignments', {
                assignment_id: 'ASN-' + Utilities.getUuid().slice(0, 8),
                project_id: projectId,
                user_id: user.user_id,
                role_type: roleType,
                status: 'WORKING',
                progress_pct: 10,
                peer_rating: 0,
                assigned_at: now,
                completed_at: '',
              });
              assigned = true;
              bonusPoints = Math.round(Number(project.point_bounty || 200) * 0.25);
              const nextBalance = Number(user.reward_balance || 0) + bonusPoints;
              updateRowByKey('Users', 'user_id', user.user_id, { reward_balance: nextBalance });
              appendRowObj('Reward_Ledger', {
                entry_id: 'LED-' + Utilities.getUuid().slice(0, 8),
                user_id: user.user_id,
                delta: bonusPoints,
                balance_after: nextBalance,
                reason: 'Passed ' + roleType + ' assessment for ' + project.title,
                ref_id: projectId,
                created_at: now,
              });
            }
          }
        }

        appendRowObj('Submissions', {
          submission_id: 'SUB-' + Utilities.getUuid().slice(0, 8),
          user_id: user.user_id,
          project_id: projectId,
          role_type: roleType,
          answers_json: JSON.stringify(answers),
          score_pct: scorePct,
          passed: passed ? 'TRUE' : 'FALSE',
          assigned: assigned ? 'TRUE' : 'FALSE',
          submitted_at: now,
        });

        return { score_pct: scorePct, passed: passed, assigned: assigned, bonus_points: bonusPoints };
      });

    case 'UPDATE_PROJECT_PROGRESS':
      return withLock(function () {
        const user = validateSession(token);
        const assignmentId = String(data.assignment_id || '');
        const pct = Math.max(0, Math.min(100, Number(data.progress_pct || 0)));
        const assignment = getSheetRows('Assignments').find(function (a) {
          return String(a.assignment_id) === assignmentId && String(a.user_id) === String(user.user_id);
        });
        if (!assignment) throw new Error('Assignment not found.');
        const completed = pct >= 100 && String(assignment.status) !== 'COMPLETED';
        const now = new Date().toISOString();
        updateRowByKey('Assignments', 'assignment_id', assignmentId, {
          progress_pct: pct,
          status: pct >= 100 ? 'COMPLETED' : 'WORKING',
          completed_at: completed ? now : assignment.completed_at,
        });
        if (completed) {
          const project = getSheetRows('Projects').find(function (p) { return String(p.project_id) === String(assignment.project_id); });
          const completionBonus = project ? Math.round(Number(project.point_bounty || 200) * 0.75) : 150;
          const nextBal = Number(user.reward_balance || 0) + completionBonus;
          updateRowByKey('Users', 'user_id', user.user_id, { reward_balance: nextBal });
          appendRowObj('Reward_Ledger', {
            entry_id: 'LED-' + Utilities.getUuid().slice(0, 8),
            user_id: user.user_id,
            delta: completionBonus,
            balance_after: nextBal,
            reason: 'Completed project ' + (project ? project.title : assignment.project_id),
            ref_id: assignmentId,
            created_at: now,
          });
        }
        return { updated: true, progress_pct: pct, completed: completed };
      });

    case 'CREATE_POST':
      return withLock(function () {
        const user = validateSession(token);
        const now = new Date().toISOString();
        const post = {
          post_id: 'PST-' + Utilities.getUuid().slice(0, 8),
          author_id: user.user_id,
          author_name: user.name,
          topic_tag: String(data.topic_tag || 'Engineering'),
          title: String(data.title || '').trim(),
          body: String(data.body || '').trim(),
          upvotes: 0,
          upvoted_by_csv: '',
          replies_json: '[]',
          created_at: now,
        };
        appendRowObj('Community_Posts', post);
        return post;
      });

    case 'UPVOTE_POST':
      return withLock(function () {
        const user = validateSession(token);
        const postId = String(data.post_id || '');
        const post = getSheetRows('Community_Posts').find(function (p) { return String(p.post_id) === postId; });
        if (!post) throw new Error('Post not found.');
        const voters = String(post.upvoted_by_csv || '').split(',').filter(Boolean);
        const idx = voters.indexOf(String(user.user_id));
        if (idx >= 0) voters.splice(idx, 1);
        else voters.push(String(user.user_id));
        updateRowByKey('Community_Posts', 'post_id', postId, {
          upvotes: voters.length,
          upvoted_by_csv: voters.join(','),
        });
        return { upvotes: voters.length, upvoted: idx < 0 };
      });

    case 'REPLY_POST':
      return withLock(function () {
        const user = validateSession(token);
        const postId = String(data.post_id || '');
        const text = String(data.text || '').trim();
        if (!text) throw new Error('Reply cannot be empty.');
        const post = getSheetRows('Community_Posts').find(function (p) { return String(p.post_id) === postId; });
        if (!post) throw new Error('Post not found.');
        const replies = JSON.parse(post.replies_json || '[]');
        const reply = { reply_id: 'RPL-' + Utilities.getUuid().slice(0, 8), author_name: user.name, text: text, created_at: new Date().toISOString() };
        replies.push(reply);
        updateRowByKey('Community_Posts', 'post_id', postId, { replies_json: JSON.stringify(replies) });
        return reply;
      });

    case 'GET_PROJECT_CHAT': {
      const user = validateSession(token);
      const projectId = String(data.project_id || '');
      const assigned = getSheetRows('Assignments').some(function (a) {
        return String(a.project_id) === projectId && String(a.user_id) === String(user.user_id);
      });
      if (!assigned) throw new Error('Access denied: join this project squad to view chat.');
      const messages = getSheetRows('Project_Chat')
        .filter(function (m) { return String(m.project_id) === projectId; })
        .map(function (m) { delete m._rowIndex; return m; });
      return { messages: messages };
    }

    case 'SEND_CHAT_MESSAGE':
      return withLock(function () {
        const user = validateSession(token);
        const projectId = String(data.project_id || '');
        const message = String(data.message || '').trim();
        if (!message) throw new Error('Message cannot be empty.');
        const assignment = getSheetRows('Assignments').find(function (a) {
          return String(a.project_id) === projectId && String(a.user_id) === String(user.user_id);
        });
        if (!assignment) throw new Error('Access denied: join this project squad to send messages.');
        const msg = {
          msg_id: 'MSG-' + Utilities.getUuid().slice(0, 8),
          project_id: projectId,
          sender_id: user.user_id,
          sender_name: user.name,
          sender_role: assignment.role_type,
          message: message,
          created_at: new Date().toISOString(),
        };
        appendRowObj('Project_Chat', msg);
        return msg;
      });

    case 'REDEEM_REWARD':
      return withLock(function () {
        const user = validateSession(token);
        const itemId = String(data.item_id || '');
        const item = getSheetRows('Reward_Store').find(function (i) { return String(i.item_id) === itemId; });
        if (!item || String(item.is_active).toUpperCase() !== 'TRUE') throw new Error('Reward item unavailable.');
        const stock = Number(item.stock || 0);
        const cost = Number(item.point_cost || 0);
        const balance = Number(user.reward_balance || 0);
        if (stock <= 0) throw new Error('Item is out of stock.');
        if (balance < cost) throw new Error('Insufficient reward points.');
        const nextBalance = balance - cost;
        updateRowByKey('Reward_Store', 'item_id', itemId, { stock: stock - 1 });
        updateRowByKey('Users', 'user_id', user.user_id, { reward_balance: nextBalance });
        appendRowObj('Reward_Ledger', {
          entry_id: 'LED-' + Utilities.getUuid().slice(0, 8),
          user_id: user.user_id,
          delta: -cost,
          balance_after: nextBalance,
          reason: 'Redeemed ' + item.name,
          ref_id: itemId,
          created_at: new Date().toISOString(),
        });
        return { item_id: itemId, balance_after: nextBalance, stock_after: stock - 1 };
      });

    case 'SUBMIT_TOOL':
      return withLock(function () {
        const user = validateSession(token);
        const tool = {
          tool_id: 'TLS-' + Utilities.getUuid().slice(0, 8),
          name: String(data.name || '').trim(),
          category: 'COMMUNITY',
          description: String(data.description || '').trim(),
          author_name: user.name,
          version: String(data.version || '1.0.0'),
          status: 'IN_REVIEW',
          launch_url: String(data.launch_url || '').trim(),
          submitted_at: new Date().toISOString(),
        };
        appendRowObj('Tools', tool);
        return tool;
      });

    case 'SUBMIT_WORK':
      return withLock(function () {
        const user = validateSession(token);
        const repoUrl = String(data.github_repo_url || '').trim();
        if (!/^https:\/\/(www\.)?github\.com\/[a-zA-Z0-9._-]+\/[a-zA-Z0-9._-]+(\/.*)?$/.test(repoUrl)) {
          throw new Error('Provide a valid https://github.com/owner/repo URL.');
        }
        const summary = String(data.summary || '').trim();
        if (summary.length < 5) {
          throw new Error('Please include a brief summary of your work (5+ characters).');
        }
        const now = new Date().toISOString();
        const projectId = String(data.project_id || '').trim();
        const projectTitle = String(data.project_title || (projectId || 'Independent Repo')).trim();
        const record = {
          submission_id: 'WRK-' + Utilities.getUuid().slice(0, 8),
          user_id: user.user_id,
          author_name: user.name,
          author_email: user.email,
          project_id: projectId,
          project_title: projectTitle,
          github_repo_url: repoUrl,
          branch_or_pr: String(data.branch_or_pr || '').trim(),
          summary: summary,
          status: 'SUBMITTED',
          created_at: now,
        };
        appendRowObj('Work_Submissions', record);
        if (projectId) {
          const assignment = getSheetRows('Assignments').find(function (a) {
            return String(a.project_id) === projectId && String(a.user_id) === String(user.user_id);
          });
          if (assignment) {
            updateRowByKey('Assignments', 'assignment_id', assignment.assignment_id, {
              github_repo_url: repoUrl,
              work_summary: summary.slice(0, 500),
              last_submission_at: now,
            });
          }
        }
        return record;
      });

    case 'GET_WORK_SUBMISSIONS': {
      const user = validateSession(token);
      const rows = getSheetRows('Work_Submissions')
        .filter(function (w) { return String(w.user_id) === String(user.user_id); })
        .map(function (w) { delete w._rowIndex; return w; });
      return { submissions: rows };
    }

    default:
      throw new Error('Unknown action: ' + action);
  }
}

/**
 * Run once manually from the Apps Script editor to initialize the legacy and Firebase mirror tabs.
 */
function setupDatabase() {
  const ss = getSpreadsheet();
  Object.keys(SCHEMAS).forEach(function (tabName) {
    let sheet = ss.getSheetByName(tabName);
    if (!sheet) {
      sheet = ss.insertSheet(tabName);
    }
    const headers = SCHEMAS[tabName];
    if (sheet.getLastRow() === 0) {
      sheet.getRange(1, 1, 1, headers.length).setValues([headers]);
      sheet.getRange(1, 1, 1, headers.length).setFontWeight('bold');
      sheet.setFrozenRows(1);
    }
  });

  ensureFirebaseMirrorSheets();
  Logger.log('Garuda Dynamics database initialized with legacy and Firebase mirror tabs.');
}
