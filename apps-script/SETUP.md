# Google Sheets mirror setup

Garuda Dynamics uses Firebase Authentication and Firestore as its primary identity and application database. This Apps Script deployment mirrors approved records into a private Google Spreadsheet for reporting and backup visibility.

## 1. Create the spreadsheet

Create a Google Spreadsheet in the administrator's Google account. Keep it private; do not share it publicly. Copy the spreadsheet ID from its URL:

`https://docs.google.com/spreadsheets/d/SPREADSHEET_ID/edit`

## 2. Configure Apps Script

1. Open the spreadsheet.
2. Select **Extensions → Apps Script**.
3. Replace the default `Code.gs` contents with `apps-script/Code.gs` from this repository.
4. In Apps Script, open **Project Settings → Script Properties**.
5. Add a property named `SHEET_ID` and set its value to the spreadsheet ID.
6. Select `setupDatabase` in the function selector and run it once. Approve the requested Google Sheets permissions.

The script creates Firebase mirror tabs such as:

- `Firebase_Users`
- `Firebase_Login_Audit`
- `Firebase_Projects`
- `Firebase_Assignments`
- `Firebase_Reward_Ledger`
- `Firebase_Work_Submissions`
- `Firebase_Posts`
- `Firebase_Chat_Messages`
- `Firebase_Meetings`
- `Firebase_Tools`

Each collection tab upserts rows by document ID. A JSON snapshot column preserves the complete record for reporting and later export.

## 3. Deploy the Apps Script web app

1. Select **Deploy → New deployment**.
2. Choose **Web app**.
3. Set **Execute as** to **Me**.
4. Set **Who has access** to **Anyone** so signed-in website users can submit mirror updates.
5. Deploy and copy the URL ending in `/exec`.

The endpoint validates each Firebase ID token against the configured Firebase project before accepting mirror writes. Do not store the ID token or Google Workspace OAuth tokens in the spreadsheet.

## 4. Connect GitHub Pages to the script

In the GitHub repository, open **Settings → Secrets and variables → Actions** and create or update this repository secret:

- Name: `VITE_API_URL`
- Value: the Apps Script web app `/exec` URL

Then run **Deploy Garuda Dynamics to GitHub Pages** from the Actions tab. The workflow injects the secret at build time.

## 5. Verify

1. Sign in to Garuda Dynamics with a Google account.
2. Check `Firebase_Users` for the user profile.
3. Check `Firebase_Login_Audit` for the sign-in event.
4. Create or update a project, post, message, meeting, tool, assignment or work submission.
5. Check the corresponding `Firebase_*` tab.

Firebase remains authoritative. If Sheets is temporarily unavailable, the application continues to save to Firestore; inspect the browser console for mirror errors and retry the affected operation after the integration is restored.

## Data handling

The mirror stores user identity/profile fields and application records. It does not store passwords, Firebase ID tokens, Google OAuth access tokens or refresh tokens. Spreadsheet access should remain limited to administrators because rows can include user email addresses, community posts, project chat and work submissions.

The current integration mirrors new writes and user profiles on sign-in. It does not automatically backfill every historical Firestore record that existed before this integration was deployed.
