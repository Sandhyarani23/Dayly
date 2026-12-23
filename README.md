# Solis — AI-Powered Daily Journal & Personal Life Companion

Solis is a private, full-stack personal journaling sanctuary combining daily writing, video diaries, mood tracking, memories, monthly recaps, reminders, and a streaming Gemini AI companion backed by Firebase Authentication, Cloud Firestore (free Spark plan), and Cloudinary for media storage.

## Features
- **Authentication & Privacy**: Google Sign-In, Email/Password login & signup, email verification, password reset, profile editing, JSON data export, and full account deletion. All Firestore data is isolated per user under `/users/{uid}/...` with hardened security rules (`firestore.rules`).
- **Home Dashboard**: Time-of-day greeting, daily reflection prompt (AI refreshable), quick mood check-in, weekly activity chart, recent entries/chats/videos/reminders, and interactive calendar.
- **AI Personal Companion**: Streaming multi-turn chat via `@google/genai` (`gemini-helium`), conversation history (new, rename, search, delete), edit/regenerate/copy messages, voice input (`gemini-3.5-transcribe`), spoken playback (`gemini-3.8-flash-lite-tts`), persistent user-approved memory context, and one-click conversion into an editable journal entry.
- **Persistent AI Memory**: View, add, edit, approve, and delete facts, goals, preferences, events, and relationships.
- **Journal Editor**: Create, edit, draft, favorite, delete, attach photos/videos/audio, dictate with voice, request AI mood suggestions, search, filter by date, and switch between list and calendar views.
- **Daily Video Diary & Gallery**: Browser `MediaRecorder` capture (start/pause/resume/stop/preview/retake), photo/video/audio uploads via server-signed Cloudinary uploads with live progress, playback and deletion scoped to each user's folder, and Gemini multimodal video analysis (transcript, summary, events, emotional themes, diary draft).
- **Mood Tracker, Memories, Insights & Reminders**: 10 mood options, Recharts trends, On This Day, editable monthly recaps, personal goals, AI weekly insights (framed as suggestions, not medical diagnoses), reminders with `.ics` export for Google Calendar, global search, light/dark themes, and configurable app branding.

## Environment Variables
Set these in **Settings > Secrets** (or Cloud Run environment variables). Never expose server secrets with a `VITE_` prefix:
- `GEMINI_API_KEY`: Your Google Gemini API key (used strictly on the server).
- `CLOUDINARY_CLOUD_NAME`: Your Cloudinary cloud name (free tier supported).
- `CLOUDINARY_API_KEY`: Your Cloudinary API key.
- `CLOUDINARY_API_SECRET`: Your Cloudinary API secret (server-only — used to sign uploads and authorize deletions).
- `CLOUDINARY_UPLOAD_FOLDER`: Optional root folder prefix (defaults to `solis`). Media is stored under `<folder>/<firebaseUid>/<photo|video|audio>/<mediaId>`.
- `APP_URL`: Optional hosted base URL.
- `PORT`: Server port (defaults to `3000`).

## Cloudinary Free-Tier Setup (No Firebase Blaze Billing Required)
Solis keeps Firebase Authentication and Cloud Firestore on the **free Spark plan** and uses Cloudinary for photos, video diaries, and voice recordings:
1. Create a free account at [cloudinary.com](https://cloudinary.com).
2. From your Cloudinary **Dashboard**, copy:
   - **Cloud Name** → `CLOUDINARY_CLOUD_NAME`
   - **API Key** → `CLOUDINARY_API_KEY`
   - **API Secret** → `CLOUDINARY_API_SECRET`
3. Add those three secrets in **Settings > Secrets** (or Cloud Run env vars) and restart the server.
4. No unsigned upload preset is required — Solis generates short-lived server-side SHA-1 upload signatures via `/api/media/sign-upload` and verifies ownership on every deletion via `/api/media/delete`.

## Optional Firebase Console Setup
Google Sign-In and Cloud Firestore are provisioned via `firebase-applet-config.json`:
1. **Email/Password Sign-In**: Firebase Console → Authentication → Sign-in method → Enable Email/Password.
2. **Firestore Indexes & Rules**:
   ```bash
   npm run lint:rules
   firebase deploy --only firestore:rules,firestore:indexes
   ```

## Local Development & Health Check
```bash
npm install
npm run dev
# Health check: GET http://localhost:3000/api/health
```

## Google Cloud Run Deployment
```bash
gcloud run deploy solis-journal \
  --source . \
  --region us-central1 \
  --allow-unauthenticated \
  --set-env-vars GEMINI_API_KEY=YOUR_KEY,CLOUDINARY_CLOUD_NAME=YOUR_CLOUD,CLOUDINARY_API_KEY=YOUR_API_KEY,CLOUDINARY_API_SECRET=YOUR_SECRET
```

## Security Notes
- Review `firestore.rules` before sharing broadly.
- Every server AI and media signing/deletion route verifies the caller's Firebase ID token (`verifyIdToken`), checks `emailVerified` on media mutations, enforces rate limits, and validates MIME types and file sizes.
- `CLOUDINARY_API_SECRET` never leaves the server, and deletion strictly enforces the caller's `<folder>/<uid>/` prefix.
- Companion insights and mood suggestions are supportive reflections, never medical diagnoses.
