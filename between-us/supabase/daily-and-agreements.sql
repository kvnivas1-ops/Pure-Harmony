-- Between Us: daily check-in, question of the day, agreements board.
-- Applied to project erzsszeiijuzrnzxckge as migration "between_us_daily_and_agreements" (2026-12-12).
-- Tables: bu_daily_questions (42 seeded), bu_checkins, bu_daily_answers, bu_agreements
-- RPCs (security definer, authenticated only): bu_checkin(mood, note), bu_answer_today(answer), bu_today()
--   bu_today() only reveals the partner's answer once the caller has answered the same day's question.
-- "Day" is the calendar day in India (Asia/Kolkata).
--
-- Follow-up migration "bu_agreements_suggested_source" (lets a partner save Ashwini's chat suggestion,
-- labelled as her suggestion; only Ashwini herself can add source = 'ashwini'):
alter table public.bu_agreements drop constraint bu_agreements_source_check;
alter table public.bu_agreements add constraint bu_agreements_source_check check (source in ('couple','ashwini_ai','ashwini_suggested','ashwini'));
drop policy bu_agreements_insert on public.bu_agreements;
create policy bu_agreements_insert on public.bu_agreements for insert to authenticated
  with check (created_by = (select auth.uid()) and (
    (private.is_relationship_member(relationship_id) and source in ('couple','ashwini_ai','ashwini_suggested'))
    or (private.therapist_can_view(relationship_id) and source = 'ashwini')));
