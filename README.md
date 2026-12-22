# ATM Rise

**A club tracker for Anurag Toastmasters Club: every role, speech and point in one place.**

## The problem

Our Toastmasters club tracked roles, speeches, attendance and points across spreadsheets and WhatsApp messages. Members couldn't easily see their own progress, and the VP-Education team spent a lot of time keeping the sheets up to date by hand.

## Features

**For members**
- **My journey**: your role mix, badges and level progress, private to you
- **Points worked out automatically** from roles, speeches and activities, with a clear "how points work" page
- **Standing**: the race to Radiant Toastmaster of the Month, with the full leaderboard
- **Roles I'd like**: pick the meeting roles you want and book your speech slot
- **Submit updates** for outside activities and level completions
- **Club goals (DCP)**: progress on the ten Distinguished Club Program goals
- **Feedback** to the club team

**For the VP-Education team**
- Member list and member details, with approval of new sign-ins
- Meeting editor, role planner and check-ins
- Paste-in import from meeting records
- Reports with PDF and Excel export

**Sign-in**: members sign in with Google, pick their name from the member list, and the VP-Ed team approves them. A demo login exists for showing the app at meetings.

## Tech stack

| Layer | Technology |
|---|---|
| Frontend | React, TypeScript, TanStack Start / Router, Three.js (3D sign-in scene) |
| Backend | Supabase (Postgres, Google sign-in, Row Level Security) via Lovable Cloud |
| Exports | jsPDF, SheetJS (xlsx) |
| Database | SQL schema in `docs/database/` |

## How it was built

I planned ATM Rise for my own club as part of the VP-Education team: what members needed to see, how points should be counted and what the team needed to run meetings. I built it with AI-assisted tools (Lovable and Claude) under my direction.

## Run it locally

```bash
bun install
bun run dev
```

The Supabase service key lives in the hosting environment's secrets, never in this repository. The `.env` file holds only Supabase's public publishable key, which is meant to be shipped to the browser. Member data lives in the database, not in this code.

---

Built by **R. Phani Dhiren** · B.Tech AI & ML, Anurag University · [GitHub](https://github.com/phanidhiren) · [LinkedIn](https://www.linkedin.com/in/phani-dhiren-766816361)
