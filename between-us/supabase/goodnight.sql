-- Between Us — GoodNight (v3.5.0)
-- A 2-minute nightly ritual: one line about your day (high + low), one thank-you, one wish for tomorrow.
-- Each partner's entry stays hidden until both have written theirs; then both are revealed.
-- A "night" runs from 4 am to 4 am India time, so writing after midnight still counts for the evening before.
-- Applied as migration "bu_goodnight".

create table if not exists public.bu_goodnight (
  id uuid primary key default gen_random_uuid(),
  relationship_id uuid not null references public.relationships(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  night date not null,
  mood text not null check (mood in ('great', 'good', 'okay', 'low', 'rough')),
  high text,
  low text,
  thanks text not null,
  wish text,
  created_at timestamptz not null default now(),
  unique (relationship_id, user_id, night)
);
create index if not exists bu_goodnight_rel_night on public.bu_goodnight (relationship_id, night desc);
alter table public.bu_goodnight enable row level security;   -- no policies: read and write only through the functions below

create or replace function private.bu_night_ist() returns date
language sql stable set search_path to '' as $$
  select ((now() at time zone 'Asia/Kolkata') - interval '4 hours')::date
$$;

create or replace function private.bu_gn_json(g public.bu_goodnight) returns jsonb
language sql stable set search_path to '' as $$
  select jsonb_build_object('user_id', g.user_id, 'name', private.bu_name(g.user_id), 'mood', g.mood, 'high', g.high, 'low', g.low,
                            'thanks', g.thanks, 'wish', g.wish, 'created_at', g.created_at)
$$;

-- Tonight's state for the signed-in member.
create or replace function public.bu_goodnight_state()
returns jsonb language plpgsql stable security definer set search_path to '' as $$
declare rid uuid := private.bu_my_space(); me uuid := auth.uid(); n date := private.bu_night_ist();
        partner uuid; mine public.bu_goodnight; theirs public.bu_goodnight; together int; last_night date;
begin
  if rid is null then return null; end if;
  select user_id into partner from public.relationship_members where relationship_id = rid and user_id <> me limit 1;
  select * into mine from public.bu_goodnight where relationship_id = rid and user_id = me and night = n;
  select * into theirs from public.bu_goodnight where relationship_id = rid and user_id = partner and night = n;
  select count(*) into together from (
    select night from public.bu_goodnight where relationship_id = rid group by night having count(*) >= 2) s;
  select max(night) into last_night from (
    select night from public.bu_goodnight where relationship_id = rid and night < n group by night having count(*) >= 2) s;
  return jsonb_build_object(
    'night', n,
    'has_partner', partner is not null,
    'partner_name', case when partner is null then null else private.bu_name(partner) end,
    'mine', case when mine.id is null then null else private.bu_gn_json(mine) end,
    'partner_done', theirs.id is not null,
    -- the partner's words are only revealed once you've written yours
    'partner', case when mine.id is not null and theirs.id is not null then private.bu_gn_json(theirs) else null end,
    'nights_together', together,
    'last_night', case when last_night is null then null else jsonb_build_object('night', last_night, 'entries',
        (select jsonb_agg(private.bu_gn_json(g) order by g.user_id = me desc) from public.bu_goodnight g where g.relationship_id = rid and g.night = last_night)) end
  );
end $$;

create or replace function public.bu_goodnight_submit(p_mood text, p_high text, p_low text, p_thanks text, p_wish text)
returns jsonb language plpgsql security definer set search_path to '' as $$
declare rid uuid := private.bu_my_space(); clean text;
begin
  if rid is null then raise exception 'No relationship space'; end if;
  if exists (select 1 from public.relationships where id = rid and suspended_at is not null) then raise exception 'space_suspended'; end if;
  if p_mood not in ('great', 'good', 'okay', 'low', 'rough') then raise exception 'Pick how your day was.'; end if;
  if length(trim(coalesce(p_thanks, ''))) < 2 then raise exception 'Write one thing you''re thankful for.'; end if;
  if greatest(length(coalesce(p_high, '')), length(coalesce(p_low, '')), length(p_thanks), length(coalesce(p_wish, ''))) > 280 then
    raise exception 'Keep each line under 280 characters.'; end if;
  insert into public.bu_goodnight (relationship_id, user_id, night, mood, high, low, thanks, wish)
  values (rid, auth.uid(), private.bu_night_ist(), p_mood, nullif(trim(p_high), ''), nullif(trim(p_low), ''), trim(p_thanks), nullif(trim(p_wish), ''))
  on conflict (relationship_id, user_id, night) do nothing;
  if not found then raise exception 'You''ve already said goodnight tonight.'; end if;
  return public.bu_goodnight_state();
end $$;

-- "Our book": nights both partners completed, newest first.
create or replace function public.bu_goodnight_book(p_before date default null, p_limit int default 14)
returns jsonb language plpgsql stable security definer set search_path to '' as $$
declare rid uuid := private.bu_my_space(); me uuid := auth.uid();
begin
  if rid is null then return '[]'::jsonb; end if;
  return coalesce((select jsonb_agg(jsonb_build_object('night', s.night, 'entries',
      (select jsonb_agg(private.bu_gn_json(g) order by g.user_id = me desc) from public.bu_goodnight g where g.relationship_id = rid and g.night = s.night))
      order by s.night desc)
    from (select night from public.bu_goodnight where relationship_id = rid and (p_before is null or night < p_before)
          group by night having count(*) >= 2 order by night desc limit least(greatest(coalesce(p_limit, 14), 1), 60)) s), '[]'::jsonb);
end $$;

-- Once both have written, the night goes into the couple's shared memory (both partners can already see it).
create or replace function private.bu_mem_goodnight() returns trigger
language plpgsql security definer set search_path to '' as $$
declare parts text;
begin
  if (select count(*) from public.bu_goodnight where relationship_id = new.relationship_id and night = new.night) < 2 then return new; end if;
  select string_agg(private.bu_name(user_id) || ' (day: ' || mood
           || coalesce('; high: "' || high || '"', '') || coalesce('; low: "' || low || '"', '')
           || '; thankful for: "' || thanks || '"' || coalesce('; wished for tomorrow: "' || wish || '"', '') || ')', ' · ' order by user_id)
    into parts from public.bu_goodnight where relationship_id = new.relationship_id and night = new.night;
  perform private.bu_remember(new.relationship_id, 'goodnight', new.night::text,
    'GoodNight (' || to_char(new.night, 'DD Mon YYYY') || '): ' || parts);
  return new;
end $$;
create trigger bu_mem_goodnight after insert on public.bu_goodnight for each row execute function private.bu_mem_goodnight();

-- Track GoodNight in Ashwini's Insights.
create or replace function public.bu_track(p_event text, p_props jsonb default '{}'::jsonb)
returns void language plpgsql security definer set search_path to '' as $function$
begin
  if auth.uid() is null then return; end if;
  if p_event not in ('app_open','tool_open','rephrase','script','practice','practice_feedback','decision_summary',
                     'book_click','nudge_click','date_swap','install_click','photo_added','talk_about_question',
                     'goodnight_open','goodnight_done','goodnight_book') then return; end if;
  if length(coalesce(p_props, '{}'::jsonb)::text) > 500 then p_props := '{}'::jsonb; end if;
  if p_event = 'app_open' and exists (select 1 from public.bu_events where user_id = auth.uid() and event = 'app_open' and created_at > now() - interval '1 hour') then return; end if;
  insert into public.bu_events (user_id, relationship_id, event, props)
  values (auth.uid(), private.bu_my_space(), p_event, coalesce(p_props, '{}'::jsonb));
end $function$;

revoke all on function public.bu_goodnight_state(), public.bu_goodnight_submit(text, text, text, text, text), public.bu_goodnight_book(date, int) from public, anon;
grant execute on function public.bu_goodnight_state(), public.bu_goodnight_submit(text, text, text, text, text), public.bu_goodnight_book(date, int) to authenticated;
