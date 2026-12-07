# MedMinder

Stack: TypeScript, Next.js + Tailwind (frontend), NestJS (backend), MongoDB via Prisma, JWT + refresh tokens, Socket.io, BullMQ/Redis (optional), Nodemailer, Web Push, Zod, Recharts, Jest, Playwright, GitHub Actions, Docker.

## Run on localhost (credentials are already in backend/.env)
Terminal 1 (backend, port 4000):
```
cd backend
npm install
npx prisma db push
npm run mailtest -- dracoddamon811@gmail.com     # must print "Sent to ..." and you must get the mail
npm run dev                                      # look for "SMTP OK" and "MedMinder API running"
```
Terminal 2 (frontend, port 3000):
```
cd frontend
npm install
npm run dev
```
Open http://localhost:3000. Admin login: ADMIN_EMAIL / ADMIN_PASSWORD from `backend/.env` (account is created/synced at startup).

## What is new in this version (run these once after unzipping)
```
cd backend
npm install                 # new packages (compression)
npx prisma db push          # new tables: chat, calendar notes, appointments, blocks + new profile fields
npm run dev
```
```
cd frontend
npm install
npm run dev
```
- **Admin**: one admin only, named "Admin", created from `ADMIN_EMAIL` / `ADMIN_PASSWORD` in `backend/.env` (now dracoddamon811@gmail.com). If you change ADMIN_EMAIL later, the existing admin moves to the new address (never a second admin). Nobody can sign up as admin, and no other user ever sees the admin's email (chat shows just "Admin").
- **Doctors** sign up with license number, issuing authority, specialty, hospital and an optional certificate picture. They cannot log in until the admin approves them (admin panel > Overview or Users). Approved doctors appear in Find people.
- **Chat**: patients, doctors and caregivers can message each other (care team or anyone listed in Find people). Everyone can use "Ask the admin" (support chat). The admin can only see support chats, never private ones. Block/unblock is in each chat.
- **Find people**: search doctors by name, specialty or hospital, filter "Available now", view a profile, message, connect, or book an appointment. Patients and caregivers only appear if they switch on "Show me in Find people". Emails and phone numbers are never shown.
- **Profile** (Settings): profile picture, location, who can see it, doctor details and availability.
- **Map**: your location and the locations people share with you, opened in Google Maps (no Google key needed).
- **Calendar**: month, week, day and agenda views, doses, appointments and your own notes for any day.
- **Assistant**: "Check a medicine" compares a medicine against your saved allergies using live FDA drug-label data (works with no key). The chat is powered by Google Gemini (free tier) and needs `GEMINI_API_KEY` in `backend/.env` (see below).
- **Speed**: the first screen loads with one combined request, repeated requests are cached for a few seconds and cleared on every change, responses are compressed, and the database has indexes on the busy tables.

## Fixes in this version (registration, email, password reset, Healthcare speed, Gemini)
**Install and run** (a new package `@google/genai` was added, so run `npm install` in `backend` once):
```
cd backend && npm install && npm run dev        # API on :4000
cd frontend && npm install && npm run dev       # site on :3000
```
No database change is needed: the Prisma schema was not touched, nothing is reset or erased.

**Registration rules**
- Patient and caregiver: register, get a verification email, click the link, log in. No admin approval.
- Doctor: must verify the email AND be approved by the admin. Either one alone cannot log in. Rejected or revoked doctors cannot log in.
- Admin: only the account created from `ADMIN_EMAIL` / `ADMIN_PASSWORD`. Nobody can register as admin, and that email address cannot be used to sign up.
- If an email never arrives, the user opens the Verify page and presses "Ask the administrator to verify me". The admin then reviews the account (Users tab, filter "Email not verified") and presses Verify account, or Reject. Doctors are managed separately (approve or reject).

**Email** (`backend/.env`): `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, `MAIL_FROM`. For Gmail use host `smtp.gmail.com`, port `465`, and an **App Password** (Google Account > Security > 2-Step Verification > App passwords) as `SMTP_PASS`, never the normal password. When the backend starts it prints `SMTP OK` or `SMTP login FAILED` with the reason. After logging in as admin, open Admin > System > Email delivery to see the status and press "Send me a test email". Also try `npm run mailtest -- you@example.com`.

**Forgot password**: Login > Forgot password > enter full name + registered email > email with a link > new password + confirm (show/hide, rules, mismatch message) > confirmation and redirect to login. The page never reveals whether an account exists.

**AI assistant (Google Gemini)**: add to `backend/.env` and restart the backend:
```
GEMINI_API_KEY="your key from https://aistudio.google.com/apikey"
GEMINI_MODEL="gemini-3.7-flash"            # optional, free-tier text model
GEMINI_FALLBACK_MODEL="gemini-2.5-flash"   # optional, used if the first is busy or rate limited
```
The key stays in the backend only (it is never sent to the browser, and `.env` is git-ignored). The conversation lives only in the browser page; every question sends the last messages so follow-ups work, nothing is stored in MongoDB, and "New chat" forgets everything. No names, emails, records or allergies are sent to Google, and emails/phone numbers typed into a message are removed first. Note: on Google's free tier, Google may use the content to improve its products, so tell users not to type personal details. Free limits are per minute and per day; when they are used up the page says so.

**Healthcare section**: the chart library now loads only when a chart is shown, tab data is cached per tab (switching tabs is instant, no wrong-tab flicker), the medication list loads only for the journal form, and the timeline's three database queries now run in parallel, fetch only the fields shown and are capped. For a fair speed test use `npm run build && npm start` in `frontend` (the dev server compiles pages on first visit).

**Automated checks**: with the backend running, `cd backend && npm run test:flows` runs the registration, verification, doctor approval, admin, password reset, assistant and Health checks against your real database and cleans up its test accounts.

## IMPORTANT after updating: apply the new database tables
```
cd backend
npx prisma db push      # adds Allergy table + prescription verification fields
npm run dev             # on start, old data is upgraded automatically (old allergies list -> Allergies page)
```

## How patient / doctor / caregiver work together
- Everyone linked to a patient sees the same live data. Any change (medication, prescription, allergy, name/details, dose logged) is pushed instantly to the patient, doctors and caregivers (socket, plus a 20-second safety refresh).
- Care team page: the patient chooses what each person can see and whether they may EDIT on their behalf. Doctors always see medications; editing is only allowed if the patient switches it on.
- Allergies have their own page. Doctors/caregivers always see them (red banner on Medications, Prescriptions, Today) and get a warning when a drug matches an allergy.
- Prescriptions: a doctor's prescription is active immediately. A prescription typed in by a patient or caregiver is PENDING and the named doctor gets an email; it becomes active only after the doctor confirms (link in email or in the app). Unconfirmed ones expire after 7 days. Patients cannot edit a confirmed prescription.
- Caregivers with edit permission can do everything for the patient: log doses, add/edit medications, prescriptions, allergies, patient details.
- Invitations can be accepted from the email link or inside the app (Care team). Double clicks are ignored.

## Accounts and email
- Sign-up: password needs 8+ chars, 1 uppercase, 1 lowercase, 1 special character (or press "Generate strong password"). A confirmation email is sent; the account works only after the link is clicked, then a thank-you email is sent.
- Forgot password: emailed 1-hour reset link, then a "password changed" email.
- Unconfirmed sign-ups can be repeated and are deleted after 3 days.

## Git (never commit .env files, they are in .gitignore)
```
git init
git add .
git commit -m "MedMinder modules 1-3"
git branch -M main
git remote add origin https://github.com/ONI811/<repo-name>.git
git push -u origin main
```

## Atlas
Network Access must allow your IP (or 0.0.0.0/0). After first run, collections appear in database `medminder`.

## Deploy later
Frontend: Vercel (root `frontend`, env `NEXT_PUBLIC_API_URL`). Backend: Render/Railway with `backend/Dockerfile`; set DATABASE_URL, JWT_SECRET, APP_URL (your Vercel URL), SMTP_*, ADMIN_* as environment variables.
