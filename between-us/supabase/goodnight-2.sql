-- Between Us — GoodNight 2 (v3.7.0)
-- Reactions and one-line replies on your partner's card, a "goodnight" tap, wishes that become
-- tomorrow's mission for the partner (accept / done / "did it happen?"), an optional question
-- from the couple memory, and a note from Ashwini AI after the reveal.
-- Applied as migration "bu_goodnight_2". The question and note are written by the between-us-goodnight edge function.

alter table public.bu_goodnight
  add column if not exists answer text,              -- answer to tonight's optional question
  add column if not exists reaction text,            -- set by the partner on this entry
  add column if not exists reply text,               -- one line back, set by the partner
  add column if not exists reacted_at timestamptz,
  add column if not exists wish_accepted_at timestamptz,  -- partner said "I'll do it"
  add column if not exists wish_done_at timestamptz,      -- partner marked it done
  add column if not exists wish_fulfilled boolean,        -- the wisher's answer to "did it happen?"
  add column if not exists goodnight_sent_at timestamptz; -- the final "Goodnight 🌙" tap

-- One row per couple per night: Ashwini AI's question and note.
create table if not exists public.bu_goodnight_nights (
  relationship_id uuid not null references public.relationships(id) on delete cascade,
  night date not null,
  question text,
  note text,
  note_at timestamptz,
  created_at timestamptz not null default now(),
  primary key (relationship_id, night)
);
alter table public.bu_goodnight_nights enable row level security;

create or replace function private.bu_gn_json(g public.bu_goodnight) returns jsonb
language sql stable set search_path to '' as $$
  select jsonb_build_object('user_id', g.user_id, 'name', private.bu_name(g.user_id), 'night', g.night, 'mood', g.mood, 'high', g.high, 'low', g.low,
    'thanks', g.thanks, 'wish', g.wish, 'answer', g.answer, 'reaction', g.reaction, 'reply', g.reply,
    'wish_accepted_at', g.wish_accepted_at, 'wish_done_at', g.wish_done_at, 'wish_fulfilled', g.wish_fulfilled,
    'goodnight_sent_at', g.goodnight_sent_at, 'created_at', g.created_at)
$$;

create or replace function private.bu_gn_both(rid uuid, n date) returns boolean
language sql stable set search_path to '' as $$
  select (select count(*) from public.bu_goodnight where relationship_id = rid and night = n) >= 2
$$;

create or replace function public.bu_goodnight_state()
returns jsonb language plpgsql stable security definer set search_path to '' as $$
declare rid uuid := private.bu_my_space(); me uuid := auth.uid(); n date := private.bu_night_ist();
        partner uuid; mine public.bu_goodnight; theirs public.bu_goodnight; together int; last_night date;
        y_mine public.bu_goodnight; y_theirs public.bu_goodnight; gn public.bu_goodnight_nights; came_true int;
begin
  if rid is null then return null; end if;
  select user_id into partner from public.relationship_members where relationship_id = rid and user_id <> me limit 1;
  select * into mine from public.bu_goodnight where relationship_id = rid and user_id = me and night = n;
  select * into theirs from public.bu_goodnight where relationship_id = rid and user_id = partner and night = n;
  select * into gn from public.bu_goodnight_nights where relationship_id = rid and night = n;
  select count(*) into together from (
    select night from public.bu_goodnight where relationship_id = rid group by night having count(*) >= 2) s;
  select max(night) into last_night from (
    select night from public.bu_goodnight where relationship_id = rid and night < n group by night having count(*) >= 2) s;
  -- Yesterday (the night before tonight), only if both of you completed it: missions come from there.
  if private.bu_gn_both(rid, n - 1) then
    select * into y_mine from public.bu_goodnight where relationship_id = rid and user_id = me and night = n - 1;
    select * into y_theirs from public.bu_goodnight where relationship_id = rid and user_id = partner and night = n - 1;
  end if;
  select count(*) into came_true from public.bu_goodnight where relationship_id = rid and wish_fulfilled and night >= n - 7;
  return jsonb_build_object(
    'night', n,
    'has_partner', partner is not null,
    'partner_name', case when partner is null then null else private.bu_name(partner) end,
    'mine', case when mine.id is null then null else private.bu_gn_json(mine) end,
    'partner_done', theirs.id is not null,
    'partner', case when mine.id is not null and theirs.id is not null then private.bu_gn_json(theirs) else null end,
    'question', gn.question,
    'note', case when mine.id is not null and theirs.id is not null then gn.note else null end,
    'nights_together', together,
    'wishes_came_true_week', came_true,
    -- today's mission: what your partner wished for last night
    'mission', case when y_theirs.id is not null and y_theirs.wish is not null then private.bu_gn_json(y_theirs) else null end,
    -- your own wish from last night, so tonight can ask "did it happen?"
    'my_last_wish', case when y_mine.id is not null and y_mine.wish is not null then private.bu_gn_json(y_mine) else null end,
    'last_night', case when last_night is null then null else jsonb_build_object('night', last_night, 'entries',
        (select jsonb_agg(private.bu_gn_json(g) order by g.user_id = me desc) from public.bu_goodnight g where g.relationship_id = rid and g.night = last_night)) end
  );
end $$;

create or replace function public.bu_goodnight_submit(p_mood text, p_high text, p_low text, p_thanks text, p_wish text, p_answer text)
returns jsonb language plpgsql security definer set search_path to '' as $$
declare rid uuid := private.bu_my_space();
begin
  if rid is null then raise exception 'No relationship space'; end if;
  if exists (select 1 from public.relationships where id = rid and suspended_at is not null) then raise exception 'space_suspended'; end if;
  if p_mood not in ('great', 'good', 'okay', 'low', 'rough') then raise exception 'Pick how your day was.'; end if;
  if length(trim(coalesce(p_thanks, ''))) < 2 then raise exception 'Write one thing you''re thankful for.'; end if;
  if greatest(length(coalesce(p_high, '')), length(coalesce(p_low, '')), length(p_thanks), length(coalesce(p_wish, '')), length(coalesce(p_answer, ''))) > 280 then
    raise exception 'Keep each line under 280 characters.'; end if;
  insert into public.bu_goodnight (relationship_id, user_id, night, mood, high, low, thanks, wish, answer)
  values (rid, auth.uid(), private.bu_night_ist(), p_mood, nullif(trim(p_high), ''), nullif(trim(p_low), ''), trim(p_thanks),
          nullif(trim(p_wish), ''), nullif(trim(p_answer), ''))
  on conflict (relationship_id, user_id, night) do nothing;
  if not found then raise exception 'You''ve already said goodnight tonight.'; end if;
  return public.bu_goodnight_state();
end $$;

-- React (and optionally reply) to your partner's card for a night you've both completed.
create or replace function public.bu_goodnight_react(p_night date, p_reaction text, p_reply text default null)
returns jsonb language plpgsql security definer set search_path to '' as $$
declare rid uuid := private.bu_my_space(); me uuid := auth.uid();
begin
  if rid is null or not private.bu_gn_both(rid, p_night) then raise exception 'You can react once both cards are open.'; end if;
  if p_reaction is not null and p_reaction not in ('❤️', '🤗', '😂', '🥹', '🙏') then raise exception 'Unknown reaction.'; end if;
  if length(coalesce(p_reply, '')) > 200 then raise exception 'Keep it under 200 characters.'; end if;
  update public.bu_goodnight set reaction = coalesce(p_reaction, reaction), reply = coalesce(nullif(trim(p_reply), ''), reply), reacted_at = now()
   where relationship_id = rid and night = p_night and user_id <> me;
  return public.bu_goodnight_state();
end $$;

-- Your partner's wish is your mission: accept it, or mark it done.
create or replace function public.bu_goodnight_mission(p_night date, p_action text)
returns jsonb language plpgsql security definer set search_path to '' as $$
declare rid uuid := private.bu_my_space(); me uuid := auth.uid();
begin
  if rid is null or not private.bu_gn_both(rid, p_night) then raise exception 'That mission isn''t open yet.'; end if;
  if p_action = 'accept' then
    update public.bu_goodnight set wish_accepted_at = coalesce(wish_accepted_at, now())
     where relationship_id = rid and night = p_night and user_id <> me and wish is not null;
  elsif p_action = 'done' then
    update public.bu_goodnight set wish_accepted_at = coalesce(wish_accepted_at, now()), wish_done_at = coalesce(wish_done_at, now())
     where relationship_id = rid and night = p_night and user_id <> me and wish is not null;
  else raise exception 'Unknown action.'; end if;
  return public.bu_goodnight_state();
end $$;

-- "Did your wish come true?" — answered by the person who made the wish.
create or replace function public.bu_goodnight_fulfilled(p_night date, p_value boolean)
returns jsonb language plpgsql security definer set search_path to '' as $$
declare rid uuid := private.bu_my_space();
begin
  if rid is null then raise exception 'No relationship space'; end if;
  update public.bu_goodnight set wish_fulfilled = p_value
   where relationship_id = rid and user_id = auth.uid() and night = p_night and wish is not null;
  return public.bu_goodnight_state();
end $$;

-- The final "Goodnight 🌙" tap.
create or replace function public.bu_goodnight_say()
returns jsonb language plpgsql security definer set search_path to '' as $$
declare rid uuid := private.bu_my_space();
begin
  if rid is null then raise exception 'No relationship space'; end if;
  update public.bu_goodnight set goodnight_sent_at = coalesce(goodnight_sent_at, now())
   where relationship_id = rid and user_id = auth.uid() and night = private.bu_night_ist();
  return public.bu_goodnight_state();
end $$;

create or replace function public.bu_goodnight_book(p_before date default null, p_limit int default 14)
returns jsonb language plpgsql stable security definer set search_path to '' as $$
declare rid uuid := private.bu_my_space(); me uuid := auth.uid();
begin
  if rid is null then return '[]'::jsonb; end if;
  return coalesce((select jsonb_agg(jsonb_build_object('night', s.night,
      'question', (select question from public.bu_goodnight_nights x where x.relationship_id = rid and x.night = s.night),
      'note', (select note from public.bu_goodnight_nights x where x.relationship_id = rid and x.night = s.night),
      'entries', (select jsonb_agg(private.bu_gn_json(g) order by g.user_id = me desc) from public.bu_goodnight g where g.relationship_id = rid and g.night = s.night))
      order by s.night desc)
    from (select night from public.bu_goodnight where relationship_id = rid and (p_before is null or night < p_before)
          group by night having count(*) >= 2 order by night desc limit least(greatest(coalesce(p_limit, 14), 1), 60)) s), '[]'::jsonb);
end $$;

-- Couple memory: include tonight's question and answers; remember wishes that came true.
create or replace function private.bu_mem_goodnight() returns trigger
language plpgsql security definer set search_path to '' as $$
declare parts text; q text;
begin
  if (select count(*) from public.bu_goodnight where relationship_id = new.relationship_id and night = new.night) < 2 then return new; end if;
  select question into q from public.bu_goodnight_nights where relationship_id = new.relationship_id and night = new.night;
  select string_agg(private.bu_name(user_id) || ' (day: ' || mood
           || coalesce('; high: "' || high || '"', '') || coalesce('; low: "' || low || '"', '')
           || '; thankful for: "' || thanks || '"' || coalesce('; wished for tomorrow: "' || wish || '"', '')
           || coalesce('; answered "' || answer || '"', '') || ')', ' · ' order by user_id)
    into parts from public.bu_goodnight where relationship_id = new.relationship_id and night = new.night;
  perform private.bu_remember(new.relationship_id, 'goodnight', new.night::text,
    'GoodNight (' || to_char(new.night, 'DD Mon YYYY') || '): ' || coalesce('Tonight''s question: "' || q || '". ', '') || parts);
  return new;
end $$;

create or replace function private.bu_mem_goodnight_wish() returns trigger
language plpgsql security definer set search_path to '' as $$
declare other uuid;
begin
  if new.wish_fulfilled is distinct from true or old.wish_fulfilled is not distinct from true then return new; end if;
  select user_id into other from public.relationship_members where relationship_id = new.relationship_id and user_id <> new.user_id limit 1;
  perform private.bu_remember(new.relationship_id, 'goodnight_wish', new.night::text || '-' || new.user_id::text,
    'Wish that came true (' || to_char(new.night + 1, 'DD Mon YYYY') || '): ' || private.bu_name(new.user_id) || ' wished for "' || new.wish
      || '" and ' || private.bu_name(other) || ' made it happen.');
  return new;
end $$;
create trigger bu_mem_goodnight_wish after update of wish_fulfilled on public.bu_goodnight for each row execute function private.bu_mem_goodnight_wish();

revoke all on function public.bu_goodnight_submit(text, text, text, text, text, text), public.bu_goodnight_react(date, text, text),
  public.bu_goodnight_mission(date, text), public.bu_goodnight_fulfilled(date, boolean), public.bu_goodnight_say() from public, anon;
grant execute on function public.bu_goodnight_submit(text, text, text, text, text, text), public.bu_goodnight_react(date, text, text),
  public.bu_goodnight_mission(date, text), public.bu_goodnight_fulfilled(date, boolean), public.bu_goodnight_say() to authenticated;
