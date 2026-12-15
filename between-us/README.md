# Between Us — Pure Harmony

Couples app at https://pureharmony.in/between-us/ (static, GitHub Pages) backed by Supabase project `erzsszeiijuzrnzxckge`.

## How it works

1. **Sign up** — name, email, password, therapist-review consent. Supabase emails a confirmation link that lands back on `/between-us/` already signed in, and the person's space is created automatically.
2. **Shared conversation first** — after the profile, both partners land in their shared conversation (it exists from day one; a partner who joins later sees what's there). The AI gathers both sides before suggesting anything. Each partner also has an optional private space: nothing in it, including private memories and private profile notes, is ever used in the shared conversation.
3. **Invite your partner** — one-time link (14 days), shareable by copy, WhatsApp, email or the phone's share sheet. Only the newest link works.
4. **Partner joins** — opening the link shows who invited them, defaults to Create account, and the invite survives the confirmation email (even on another device). If the partner had already started a solo space, their private history is merged into the couple's space.
5. **Profile & match** — before the AI replies, each partner fills a ~3-minute profile (likes, dislikes, romance, relaxing, ideal life, career, conflict style, plus two private free-text answers). Once both are done, both see a match page: overall % in sync, scores per area, where they're aligned, and what's worth talking about. Multiple-choice answers are visible to both partners on the match page; free-text answers stay private (the person, the AI, Ashwini). The AI gets both profiles and the match in every conversation.
6. **Together** — a shared conversation both partners can read. The AI uses both sides' context but never reveals what either said privately.
7. **Therapist** — Ashwini can write into any conversation she can review (the shared one, or one partner's private space) from her workspace; her messages show as "Ashwini Rao · Pure Harmony counsellor", don't trigger an AI reply, and the AI follows her lead afterwards. Couples with new messages since she last looked are flagged.
    Ashwini sees every space where all current members have consented: both private conversations and the shared one. Each time she opens a couple it's written to the audit log.

## Supabase pieces

- Edge functions (source in `supabase/functions/`):
  - `between-us-invitations` — `peek` (public), `create`, `redeem`. Deployed with `verify_jwt = false`; authenticates itself.
  - `between-us-create-space` — creates the space and records consent.
  - `between-us-chat` — AI replies, scoped memory, profiles + match in context, `plan` status, paywall hook. Requires a finished profile.
  - `between-us-profile` — `questions`, `get`, `save`, `match`.
  - `_shared/profile.ts` — the question bank and matching rules. Deploy it as `profile.ts` alongside `between-us-chat` and `between-us-profile`; edit questions there.
- SQL functions: `bu_create_space`, `bu_redeem_invite` (server only, transactional), `bu_space_summary` (dashboard counts, no content), `bu_therapist_overview` (therapist only).
- One space per person, one shared conversation per space, RLS on every table.

## Settings that live in the Supabase dashboard

- **Auth → URL Configuration**: Site URL `https://pureharmony.in/between-us/`, Redirect URLs `https://pureharmony.in/between-us/**`. Without this, confirmation emails go to `localhost:3000`.
- **Edge Functions → Secrets**: `OPENAI_API_KEY` (required). Optional `BETWEEN_US_MODEL` (default `gpt-6-luna`), `BETWEEN_US_BILLING_ENABLED=true` to turn on the paywall.
- **Auth → SMTP**: add a custom SMTP sender before inviting real couples; Supabase's built-in sender is heavily rate-limited.

## Therapist account

Therapist emails are pre-approved in `private.therapist_emails` (currently `ashwini.taurean@gmail.com`). When that email signs up through the normal Create account flow, the account gets `app_metadata.role = therapist` automatically and opens the therapist workspace. To add another therapist, run in the SQL editor:

```sql
insert into private.therapist_emails(email) values ('someone@example.com');
```

Never put the role in user-editable metadata.

## Pricing (not live yet)

Free during beta. The planned model is a 30-day pass per couple (₹499, `subscriptions` table), no auto-renew: sharing is always free, AI replies need a pass once both partners are linked, and history is kept between passes. Razorpay checkout + a verified webhook that sets `subscriptions.status = 'active'` and `current_period_end` still need to be built; then set `BETWEEN_US_BILLING_ENABLED=true`.

## Still to do before a public launch

Razorpay, custom SMTP, data export/deletion, clinical safety escalation, privacy/legal review, adversarial privacy testing of the shared-conversation prompt.

## Tools release (Dec 2026)

- **Home-screen app:** `manifest.webmanifest` + `sw.js` make the page installable. When a couple uploads their photo
  (dashboard photo circle → settings), it's cropped to 512/192 px squares, stored in the public `couple-icons`
  bucket under an unguessable path, and used as the home-screen icon (dynamic manifest + `apple-touch-icon`).
  Installs are recorded with `bu_mark_installed()` (shown as step 5 and a setup card until done).
- **Edge function `between-us-tools`** (deploy with `_shared/profile.ts` uploaded as `./profile.ts`). Actions:
  `rephrase` (Help me say this; nothing stored), `script`, `practice`, `practice_feedback`, `decision_topics`,
  `decision_summary`, `repair_generate`, `date_current`, `date_swap`, `love_current`.
- **Fight repair:** `bu_repairs` + `bu_repair_sides`. Each side is private (RLS: own row or Ashwini). After both
  have written and both 2-minute reflection timers pass, the AI writes a fair version of the other's side + an opener for
  each, and a shared repair step. 3rd fight on the same theme in 90 days → suggests booking Ashwini.
- **Family:** scripts and practice are generated on demand (not stored). Visits/festivals in `bu_family_visits`.
- **Decisions:** `bu_decisions` + `bu_decision_answers`; partner's answers revealed only after you answer.
- **Closeness:** `bu_date_ideas` (one per week; a new one unlocks Friday 6 PM IST; one swap per week) and
  `bu_love_challenges` (per partner per week; the receiver only sees progress via `bu_love_incoming`).
- SQL for all of this: `supabase/tools-v1.sql`.

## Couple memory (Dec 2026)

Everything a couple does builds a memory that every AI feature reads. SQL: `supabase/couple-memory.sql`.
- **Memory items** (`relationship_memories`, with `source`): chat summaries (every 4th message), daily questions both
  answered, fight repairs (topic, theme, repair step, how each felt; never the private sides), decision summaries,
  surprise dates done (rating + memory note), completed love challenges, and notes couples add themselves. DB triggers
  create them; `hidden_at` lets couples "forget" an item.
- **Couple story** (`bu_couple_memory.story`): a 150–250 word summary rebuilt by the `between-us-memory` function
  whenever something new happened (also reads agreements, check-in patterns and family visits).
- **Ashwini's approach** (`ai_settings.marriage_approach`): her principles, editable under AI instructions.
- `_shared/couple.ts` → `coupleContext()` adds story + relevant memories + approach to the chat and every tool.
  Deploy `between-us-chat`, `between-us-tools` and `between-us-memory` with `_shared/couple.ts` and `_shared/profile.ts`.
- Couples see and edit it on "What Ashwini AI knows about you two"; Ashwini sees each couple's story in her dashboard.

## Changelog

`changelog.json` lists every release (newest first) and is shown in the therapist workspace → Changelog.
With every release, add an entry at the top and update `current`:
`{ "version": "x.y.z", "date": "<ISO time with +05:30>", "title": "...", "type": "feature|improvement|fix|landing", "changes": ["..."], "pr": <number or null>, "by": "..." }`
Major = a big new part of the app, minor = new features or improvements, patch = fixes and small changes.
