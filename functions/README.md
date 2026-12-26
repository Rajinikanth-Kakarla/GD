# Firebase Cloud Functions

The frontend remains hosted on GitHub Pages. Callable functions run in Firebase and use the Firebase Admin SDK with the runtime service identity; no service-account JSON key belongs in this repository.

## Current functions

- `getPublishedAssessment`: requires a signed-in, email-verified Firebase user and returns published assessment questions without answer keys.
- `gradePublishedAssessment`: loads the answer key from the named Firestore database and grades submitted answers on the server.

Both functions target `asia-south1` and the named Firestore database configured in `firebase-applet-config.json`.

## Deploy

1. Confirm the Firebase project `gen-lang-client-0994050569` is the intended project.
2. Enable Cloud Functions and the Cloud Build / Artifact Registry APIs for that project. Firebase Functions deployment may require the Blaze billing plan; check the current Firebase pricing and project eligibility before proceeding.
3. Install the Firebase CLI and authenticate with an account that has permission to deploy Functions.
4. From the repository root run:

   ```bash
   cd functions
   npm install
   npm run build
   cd ..
   firebase deploy --only functions
   ```

5. Check the deployment output for both callable functions in `asia-south1`.
6. Run a signed-in assessment test and confirm the browser network response contains only the score/result, never the answer key.

## Security boundary

These functions protect the delivery and grading of published custom assessments. The legacy built-in assessment bank and the assignment/reward write path are not yet fully server-authoritative. Do not describe the whole application as security-hardened until those flows are migrated and Firestore rules are updated with a verified membership model. Callable functions currently rely on Firebase Authentication and verified email; App Check enforcement is intentionally not enabled until the frontend App Check provider is configured.
