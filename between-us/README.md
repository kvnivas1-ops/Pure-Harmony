# Between Us — Pure Harmony

A static client + therapist-facing MVP at `/between-us/`, backed by Supabase.

## Deployed pieces

- Static app: `index.html`, `styles.css`, `app.js`
- Supabase Edge Functions:
  - `between-us-chat` — consent-gated AI conversation, scoped memory retrieval, memory summarisation
  - `between-us-invitations` — single-use, seven-day partner invitations
- Database: relationship spaces, memberships, therapist consent, conversations, messages, scoped memories, invitations, subscriptions and audit log.
- RLS is enabled on every public table. Private memory is server-only.

## Required configuration before testing AI

Add `OPENAI_API_KEY` in Supabase Dashboard → Edge Functions → Secrets.

The chat function currently uses:
- `gpt-6-luna` through the OpenAI Responses API for conversation and memory summaries
- `text-embedding-3-small` for 1536-dimensional embeddings
- `store: false` on Responses API requests

Do not put the OpenAI key or Supabase secret/service-role key in browser code.

## Therapist account

1. Ashwini creates an account through the app's Create account flow.
2. In Supabase Auth user management, assign `app_metadata.role = therapist` to that user.
3. Sign out and sign back in so the refreshed JWT contains the role.
4. The therapist dashboard will then appear.

Never set the therapist role in user-editable metadata.

## Current scope / not yet wired

- Razorpay subscription checkout and verified webhooks are not yet connected. The subscriptions table is present, but this is not yet a paid production flow.
- Therapist account provisioning is manual pending Ashwini's login email.
- Password reset, deletion/export workflows, formal clinical safety escalation, and production privacy/legal review remain launch requirements.
- The current app is an MVP scaffold, not a clinically validated therapy product.

## Important privacy note

Both partners must join and accept the therapist-review consent before the AI chat endpoint responds. The therapist can read both partners' individual conversations only when both consent records exist. The AI can retrieve each partner's private memory and shared memory to inform responses, but its prompt instructs it not to disclose or attribute private statements to the other partner. This needs adversarial privacy testing before real users are onboarded.
