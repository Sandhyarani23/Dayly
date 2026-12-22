# Solis — AI-Powered Daily Journal & Personal Life Companion

Solis is a private, full-stack personal journaling sanctuary combining daily writing, video diaries, mood tracking, memories, monthly recaps, reminders, and a streaming Gemini AI companion backed by Firebase Authentication, Cloud Firestore, and Firebase Storage.

## Features
- **Authentication & Privacy**: Google Sign-In, Email/Password login & signup, email verification, password reset, profile editing, JSON data export, and full account deletion. All Firestore data is isolated per user under `/users/{uid}/...` with hardened security rules (`firestore.rules`).
- **Home Dashboard**: Time-of-day greeting, daily reflection prompt (AI refreshable), quick mood check-in, weekly activity chart, recent entries/chats/videos/reminders, and interactive calendar.
- **AI Personal Companion**: Streaming multi-turn chat via `@google/genai` (`gemini-helium`), conversation history (new, rename, search, delete), edit/regenerate/copy messages, voice input (`gemini-3.5-transcribe`), spoken playback (`gemini-3.8-flash-lite-tts`), persistent user-approved memory context, and one-click conversion into an editable journal entry.
- **Persistent AI Memory**: View, add, edit, approve, and delete facts, goals, preferences, events, and relationships.
- **Journal Editor**: Create, edit, draft, favorite, delete, attach photos/videos, dictate with voice, request AI mood suggestions, search, filter by date, and switch between list and calendar views.
- **Daily Video Diary & Gallery**: Browser `MediaRecorder` capture (start/pause/resume/stop/preview/retake), video/photo uploads with progress, Firebase Storage persistence, and Gemini multimodal video analysis (transcript, summary, events, emotional themes, diary draft).
- **Mood Tracker, Memories, Insights & Reminders**: 10 mood options, Recharts trends, On This Day, editable monthly recaps, personal goals, AI weekly insights (framed as suggestions, not medical diagnoses), reminders with `.ics` export for Google Calendar, global search, light/dark themes, and configurable app branding.

## Environment Variables
Set these in **Settings > Secrets** (or Cloud Run environment variables):
- `GEMINI_API_KEY`: Your Google Gemini API key (used strictly on the server).
- `APP_URL`: Optional hosted base URL.
- `PORT`: Server port (defaults to `3000`).

## Optional Firebase Console Setup
Google Sign-In and Cloud Firestore are provisioned via `firebase-applet-config.json`. To enable optional providers:
1. **Email/Password Sign-In**: Firebase Console → Authentication → Sign-in method → Enable Email/Password.
2. **Firebase Storage (for persistent photos/videos across devices)**: Firebase Console → Storage → Get started, then deploy `storage.rules`:
   ```bash
   firebase deploy --only storage
   ```
3. **Firestore Indexes & Rules**:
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
  --set-env-vars GEMINI_API_KEY=YOUR_KEY
```

## Security Notes
- Review `firestore.rules` and `storage.rules` before sharing broadly.
- Every server AI route verifies the caller's Firebase ID token (`verifyIdToken`) and enforces rate limits and file size/MIME checks.
- Companion insights and mood suggestions are supportive reflections, never medical diagnoses.
