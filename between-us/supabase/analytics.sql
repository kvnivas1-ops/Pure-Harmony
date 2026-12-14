-- Between Us: product analytics for Ashwini's "Insights" tab.
-- Applied to project erzsszeiijuzrnzxckge (migrations bu_events_and_analytics, bu_analytics_v2).
--
-- Events come from the existing tables (messages, check-ins, answers, repairs, decisions, dates, love challenges,
-- agreements, visits, profiles, installs) plus public.bu_events for things that aren't otherwise stored
-- (app opens, Help me say this, family scripts/practice, WhatsApp "Book Ashwini" clicks). Client calls bu_track().
--
-- Definitions
--   User: anyone with a relationship space, excluding the therapist account.
--   Active on a day: signed up, opened the app, or did anything in it that day (India time).
--   Activated user: within 7 days of signing up, (1) finished their profile, (2) is linked with their partner,
--     and (3) did at least 3 "together" actions on at least 2 different days. Together actions: a shared-conversation
--     message, a daily check-in, a daily-question answer, a fight repair, a decision answer, a surprise date marked
--     done, or a love-challenge task done.
--   Adoption: % of users who have used a feature at least once. Time to adoption: median days from sign-up to first use.
--   Retention day N: of users who signed up at least N days ago, the % who were active exactly N days after sign-up.

create table if not exists public.bu_events (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  relationship_id uuid references public.relationships(id) on delete cascade,
  event text not null,
  props jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
-- RLS on, no client policies: writes only through bu_track(), reads only through bu_analytics().
-- bu_track(event, props): allowlisted events (app_open at most hourly, tool_open, rephrase, script, practice,
-- practice_feedback, decision_summary, book_click, nudge_click, date_swap, install_click, photo_added,
-- talk_about_question). See migration bu_events_and_analytics for the full body.

create or replace function public.bu_analytics() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare result jsonb;
begin
  if coalesce(auth.jwt() -> 'app_metadata' ->> 'role', '') <> 'therapist' then raise exception 'Only the therapist can view insights'; end if;

  with users as (
    select u.id, u.created_at as signup_at, (u.created_at at time zone 'Asia/Kolkata')::date as d0, rm.relationship_id
    from auth.users u join public.relationship_members rm on rm.user_id = u.id
    where coalesce(u.raw_app_meta_data ->> 'role', '') <> 'therapist'
  ),
  couple as (
    select relationship_id, count(*) as n, max(joined_at) as linked_at from public.relationship_members group by relationship_id
  ),
  act as (
    select id as uid, signup_at as ts, 'signup' as f from users
    union all select m.author_user_id, m.created_at, case when c.kind = 'shared' then 'shared_chat' else 'private_chat' end
      from public.messages m join public.conversations c on c.id = m.conversation_id where m.role = 'user' and m.author_user_id is not null
    union all select user_id, created_at, 'checkin' from public.bu_checkins
    union all select user_id, created_at, 'daily_question' from public.bu_daily_answers
    union all select created_by, created_at, 'agreements' from public.bu_agreements where created_by is not null and source <> 'ashwini'
    union all select user_id, submitted_at, 'fight_repair' from public.bu_repair_sides
    union all select created_by, created_at, 'visits_planner' from public.bu_family_visits where created_by is not null
    union all select user_id, submitted_at, 'decisions' from public.bu_decision_answers
    union all select done_by, done_at, 'surprise_date' from public.bu_date_ideas where done_by is not null
    union all select user_id, generated_at, 'love_challenge' from public.bu_love_challenges
      where exists (select 1 from jsonb_array_elements(tasks) t where (t ->> 'done')::boolean)
    union all select user_id, app_installed_at, 'home_screen' from public.relationship_members where app_installed_at is not null
    union all select user_id, completed_at, 'profile' from public.partner_profiles where completed_at is not null
    union all select user_id, created_at,
      case event when 'rephrase' then 'help_me_say' when 'script' then 'family_scripts' when 'practice' then 'family_practice'
                 when 'book_click' then 'book_ashwini' else event end
      from public.bu_events
  ),
  ua as (select a.*, u.signup_at, u.d0, (a.ts at time zone 'Asia/Kolkata')::date as d from act a join users u on u.id = a.uid),
  together as (select * from ua where f in ('shared_chat','checkin','daily_question','fight_repair','decisions','surprise_date','love_challenge')),
  activation as (
    select u.id,
      exists (select 1 from public.partner_profiles p where p.user_id = u.id and p.completed_at <= u.signup_at + interval '7 days') as profile_ok,
      exists (select 1 from couple c where c.relationship_id = u.relationship_id and c.n = 2 and c.linked_at <= u.signup_at + interval '7 days') as linked_ok,
      (select count(*) from together t where t.uid = u.id and t.ts <= u.signup_at + interval '7 days') as together_n,
      (select count(distinct t.d) from together t where t.uid = u.id and t.ts <= u.signup_at + interval '7 days') as together_days,
      u.signup_at <= now() - interval '7 days' as window_closed
    from users u
  ),
  activated as (select *, profile_ok and linked_ok and together_n >= 3 and together_days >= 2 as ok from activation),
  features(key, label, grp, ord) as (values
    ('profile','Profile','Onboarding',1), ('home_screen','Added to home screen','Onboarding',2),
    ('shared_chat','Shared conversation','Core',3), ('private_chat','Private space','Core',4),
    ('checkin','Daily check-in','Daily rituals',5), ('daily_question','Question of the day','Daily rituals',6),
    ('fight_repair','We just had a fight','Tools',7), ('help_me_say','Help me say this','Tools',8),
    ('family_scripts','Family scripts','Tools',9), ('family_practice','Family practice','Tools',10),
    ('visits_planner','Visits & festivals','Tools',11), ('decisions','Big decisions','Tools',12),
    ('agreements','Agreements','Tools',13), ('surprise_date','Surprise date (done)','Closeness',14),
    ('love_challenge','Love challenge','Closeness',15), ('book_ashwini','Book Ashwini (WhatsApp)','Ashwini',16)
  ),
  firsts as (select uid, f, min(ts) as first_ts from ua group by uid, f),
  adoption as (
    select fe.key, fe.label, fe.grp, fe.ord,
      count(distinct fi.uid) as adopters,
      percentile_cont(0.5) within group (order by extract(epoch from fi.first_ts - u.signup_at) / 86400.0) as median_days,
      (select count(*) from ua where ua.f = fe.key and ua.ts > now() - interval '7 days') as uses_7d,
      (select count(*) from ua where ua.f = fe.key and ua.ts > now() - interval '30 days') as uses_30d,
      (select count(distinct ua.uid) from ua where ua.f = fe.key and ua.ts > now() - interval '7 days') as users_7d
    from features fe left join firsts fi on fi.f = fe.key left join users u on u.id = fi.uid
    group by fe.key, fe.label, fe.grp, fe.ord
  ),
  today as (select (now() at time zone 'Asia/Kolkata')::date as t),
  ret as (
    select n,
      (select count(*) from users u, today where u.d0 <= today.t - n) as eligible,
      (select count(distinct u.id) from users u join ua on ua.uid = u.id, today where u.d0 <= today.t - n and ua.d = u.d0 + n) as retained
    from generate_series(0, 14) n
  ),
  ret_act as (
    select n,
      (select count(*) from users u join activated a on a.id = u.id, today where a.ok and u.d0 <= today.t - n) as eligible,
      (select count(distinct u.id) from users u join activated a on a.id = u.id join ua on ua.uid = u.id, today where a.ok and u.d0 <= today.t - n and ua.d = u.d0 + n) as retained
    from generate_series(0, 14) n
  ),
  dau as (
    select g::date as day, (select count(distinct uid) from ua where ua.d = g::date and ua.f <> 'signup') as users,
      (select count(*) from users where d0 = g::date) as signups
    from today, generate_series(today.t - 29, today.t, interval '1 day') g
  ),
  linked_users as (select u.id from users u join couple c on c.relationship_id = u.relationship_id where c.n = 2)
  select jsonb_build_object(
    'generated_at', now(),
    'kpis', jsonb_build_object(
      'users', (select count(*) from users),
      'couples', (select count(distinct relationship_id) from users),
      'linked_couples', (select count(*) from couple c where c.n = 2 and c.relationship_id in (select relationship_id from users)),
      'new_users_7d', (select count(*) from users where signup_at > now() - interval '7 days'),
      'dau', (select count(distinct uid) from ua, today where ua.d = today.t and ua.f <> 'signup'),
      'wau', (select count(distinct uid) from ua where ts > now() - interval '7 days' and f <> 'signup'),
      'mau', (select count(distinct uid) from ua where ts > now() - interval '30 days' and f <> 'signup'),
      'activated', (select count(*) from activated where ok),
      'activation_eligible', (select count(*) from activated where window_closed),
      'activated_eligible', (select count(*) from activated where window_closed and ok)
    ),
    'funnel', jsonb_build_array(
      jsonb_build_object('label', 'Signed up', 'n', (select count(*) from users)),
      jsonb_build_object('label', 'Finished profile', 'n', (select count(*) from users u where exists (select 1 from public.partner_profiles p where p.user_id = u.id and p.completed_at is not null))),
      jsonb_build_object('label', 'Linked with partner', 'n', (select count(*) from linked_users)),
      jsonb_build_object('label', 'Did something together', 'n', (select count(distinct t.uid) from together t join linked_users l on l.id = t.uid)),
      jsonb_build_object('label', 'Activated', 'n', (select count(*) from activated where ok))
    ),
    'adoption', (select jsonb_agg(jsonb_build_object('key', key, 'label', label, 'group', grp, 'adopters', adopters,
                   'median_days', round(median_days::numeric, 1), 'uses_7d', uses_7d, 'uses_30d', uses_30d, 'users_7d', users_7d) order by ord) from adoption),
    'retention', (select jsonb_agg(jsonb_build_object('day', n, 'eligible', eligible, 'retained', retained) order by n) from ret),
    'retention_activated', (select jsonb_agg(jsonb_build_object('day', n, 'eligible', eligible, 'retained', retained) order by n) from ret_act),
    'dau', (select jsonb_agg(jsonb_build_object('day', day, 'users', users, 'signups', signups) order by day) from dau)
  ) into result;
  return result;
end $$;
revoke all on function public.bu_analytics() from public, anon;
grant execute on function public.bu_analytics() to authenticated;
