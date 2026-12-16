-- Between Us — Ashwini's controls for a couple's space (v3.4.0)
-- 1. Suspend / restore a space (members see a "space paused" screen; new messages are blocked).
-- 2. Delete a space and both partners' accounts (needs the word DELETE).
-- 3. Session takeaways: Ashwini's notes from in-person sessions, added to the couple's shared memory.
-- Applied as migration "bu_admin_space_controls".

alter table public.relationships
  add column if not exists suspended_at timestamptz,
  add column if not exists suspended_by uuid;

create or replace function private.bu_is_therapist() returns boolean
language sql stable set search_path to '' as $$
  select coalesce((auth.jwt() -> 'app_metadata' ->> 'role') = 'therapist', false)
$$;

create or replace function public.bu_admin_set_suspended(p_rid uuid, p_suspend boolean)
returns void language plpgsql security definer set search_path to '' as $$
begin
  if not private.bu_is_therapist() or not private.therapist_can_view(p_rid) then raise exception 'not_allowed'; end if;
  update public.relationships
     set suspended_at = case when p_suspend then now() else null end,
         suspended_by = case when p_suspend then auth.uid() else null end
   where id = p_rid;
  insert into public.therapist_audit_log (relationship_id, actor_user_id, action, details)
  values (p_rid, auth.uid(), case when p_suspend then 'space_suspended' else 'space_restored' end, '{}'::jsonb);
end $$;

create or replace function public.bu_admin_delete_space(p_rid uuid, p_confirm text)
returns jsonb language plpgsql security definer set search_path to '' as $$
declare ids uuid[]; n int;
begin
  if not private.bu_is_therapist() or not private.therapist_can_view(p_rid) then raise exception 'not_allowed'; end if;
  if coalesce(p_confirm, '') <> 'DELETE' then raise exception 'Type DELETE to confirm.'; end if;
  select array_agg(rm.user_id) into ids
    from public.relationship_members rm join auth.users u on u.id = rm.user_id
   where rm.relationship_id = p_rid and coalesce(u.raw_app_meta_data ->> 'role', '') <> 'therapist';
  delete from public.relationships where id = p_rid;           -- cascades to everything in the space
  delete from auth.users where id = any(coalesce(ids, '{}'))   -- cascades to profiles, partner profiles, sessions
    and coalesce(raw_app_meta_data ->> 'role', '') <> 'therapist';
  get diagnostics n = row_count;
  insert into public.therapist_audit_log (relationship_id, actor_user_id, action, details)
  values (null, auth.uid(), 'space_deleted', jsonb_build_object('relationship_id', p_rid, 'accounts_deleted', n));
  return jsonb_build_object('deleted', true, 'accounts_deleted', n);
end $$;

create or replace function public.bu_admin_add_takeaway(p_rid uuid, p_text text)
returns uuid language plpgsql security definer set search_path to '' as $$
declare new_id uuid;
begin
  if not private.bu_is_therapist() or not private.therapist_can_view(p_rid) then raise exception 'not_allowed'; end if;
  if length(trim(coalesce(p_text, ''))) < 3 or length(p_text) > 1500 then raise exception 'Write a takeaway (under 1,500 characters).'; end if;
  insert into public.relationship_memories (relationship_id, scope, memory_text, source, created_by)
  values (p_rid, 'shared',
          'Takeaway from a session with Ashwini (' || to_char(now() at time zone 'Asia/Kolkata', 'DD Mon YYYY') || '): ' || trim(p_text),
          'ashwini_session', auth.uid())
  returning id into new_id;
  perform private.bu_mark_dirty(p_rid);
  insert into public.therapist_audit_log (relationship_id, actor_user_id, action, details)
  values (p_rid, auth.uid(), 'takeaway_added', jsonb_build_object('memory_id', new_id));
  return new_id;
end $$;

create or replace function public.bu_admin_takeaways(p_rid uuid)
returns jsonb language plpgsql stable security definer set search_path to '' as $$
begin
  if not private.bu_is_therapist() or not private.therapist_can_view(p_rid) then raise exception 'not_allowed'; end if;
  return coalesce((select jsonb_agg(jsonb_build_object('id', id, 'text', memory_text, 'created_at', created_at) order by created_at desc)
    from public.relationship_memories where relationship_id = p_rid and source = 'ashwini_session' and hidden_at is null), '[]'::jsonb);
end $$;

create or replace function public.bu_admin_remove_takeaway(p_id uuid)
returns void language plpgsql security definer set search_path to '' as $$
declare rid uuid;
begin
  select relationship_id into rid from public.relationship_memories where id = p_id and source = 'ashwini_session';
  if rid is null or not private.bu_is_therapist() or not private.therapist_can_view(rid) then raise exception 'not_allowed'; end if;
  update public.relationship_memories set hidden_at = now() where id = p_id;
  perform private.bu_mark_dirty(rid);
end $$;

-- Backstop: no new messages from a suspended couple.
create or replace function private.bu_block_suspended() returns trigger
language plpgsql security definer set search_path to '' as $$
begin
  if new.role = 'user' and exists (select 1 from public.relationships where id = new.relationship_id and suspended_at is not null) then
    raise exception 'space_suspended';
  end if;
  return new;
end $$;
create trigger bu_block_suspended before insert on public.messages for each row execute function private.bu_block_suspended();

-- Ashwini can list and remove a couple's photo files when she deletes their space.
create policy couple_icons_therapist_select on storage.objects for select
  using (bucket_id = 'couple-icons' and private.bu_is_therapist());
create policy couple_icons_therapist_delete on storage.objects for delete
  using (bucket_id = 'couple-icons' and private.bu_is_therapist());

revoke all on function public.bu_admin_set_suspended(uuid, boolean), public.bu_admin_delete_space(uuid, text),
  public.bu_admin_add_takeaway(uuid, text), public.bu_admin_takeaways(uuid), public.bu_admin_remove_takeaway(uuid) from public, anon;
grant execute on function public.bu_admin_set_suspended(uuid, boolean), public.bu_admin_delete_space(uuid, text),
  public.bu_admin_add_takeaway(uuid, text), public.bu_admin_takeaways(uuid), public.bu_admin_remove_takeaway(uuid) to authenticated;
grant execute on function private.bu_is_therapist() to authenticated;

-- Members' summary and Ashwini's overview now include suspended_at.
create or replace function public.bu_space_summary()
returns jsonb language plpgsql stable security definer set search_path to 'public', 'private' as $function$
declare rid uuid; me uuid := auth.uid(); result jsonb;
begin
  if me is null then return null; end if;
  select relationship_id into rid from public.relationship_members where user_id = me;
  if rid is null then return jsonb_build_object('relationship_id', null); end if;
  select jsonb_build_object(
    'relationship_id', r.id,
    'status', r.status,
    'suspended_at', r.suspended_at,
    'created_at', r.created_at,
    'photo_url', r.photo_url,
    'photo_192_url', r.photo_192_url,
    'city', r.city,
    'locality', r.locality,
    'date_budget', r.date_budget,
    'my_role', (select member_role from public.relationship_members where relationship_id = rid and user_id = me),
    'members', coalesce((select jsonb_agg(jsonb_build_object(
        'user_id', rm.user_id,
        'is_me', rm.user_id = me,
        'role', rm.member_role,
        'name', coalesce(p.display_name, 'Partner'),
        'joined_at', rm.joined_at,
        'installed', rm.app_installed_at is not null,
        'consented', exists (select 1 from public.therapist_consents tc where tc.relationship_id = rid and tc.user_id = rm.user_id and tc.accepted),
        'profile_done', exists (select 1 from public.partner_profiles pp where pp.user_id = rm.user_id and pp.completed_at is not null),
        'private_messages', (select count(*) from public.messages m join public.conversations c on c.id = m.conversation_id
                             where c.relationship_id = rid and c.kind = 'individual' and c.owner_user_id = rm.user_id and m.role = 'user'),
        'last_active_at', (select max(m.created_at) from public.messages m where m.relationship_id = rid and m.author_user_id = rm.user_id)
      ) order by rm.member_role) from public.relationship_members rm left join public.profiles p on p.id = rm.user_id where rm.relationship_id = rid), '[]'::jsonb),
    'my_conversation_id', (select id from public.conversations where relationship_id = rid and kind = 'individual' and owner_user_id = me limit 1),
    'shared_conversation_id', (select id from public.conversations where relationship_id = rid and kind = 'shared' limit 1),
    'shared_messages', (select count(*) from public.messages m join public.conversations c on c.id = m.conversation_id where c.relationship_id = rid and c.kind = 'shared' and m.role = 'user'),
    'pending_invite', (select jsonb_build_object('created_at', i.created_at, 'expires_at', i.expires_at) from public.relationship_invitations i
                       where i.relationship_id = rid and i.redeemed_at is null and i.expires_at > now() order by i.created_at desc limit 1)
  ) into result from public.relationships r where r.id = rid;
  return result;
end $function$;

create or replace function public.bu_therapist_overview()
returns jsonb language plpgsql stable security definer set search_path to 'public', 'private' as $function$
begin
  if coalesce(auth.jwt() -> 'app_metadata' ->> 'role', '') <> 'therapist' then
    raise exception 'not_therapist';
  end if;
  return coalesce((select jsonb_agg(row order by (row->>'last_message_at') desc nulls last, (row->>'created_at') desc) from (
    select jsonb_build_object(
      'relationship_id', r.id, 'status', r.status, 'created_at', r.created_at, 'suspended_at', r.suspended_at,
      'partners', (select jsonb_agg(jsonb_build_object('user_id', rm.user_id, 'role', rm.member_role, 'name', coalesce(p.display_name,'Partner'), 'email', u.email, 'joined_at', rm.joined_at) order by rm.member_role)
                   from public.relationship_members rm left join public.profiles p on p.id = rm.user_id left join auth.users u on u.id = rm.user_id where rm.relationship_id = r.id),
      'message_count', (select count(*) from public.messages m where m.relationship_id = r.id and m.role = 'user'),
      'last_message_at', (select max(created_at) from public.messages m where m.relationship_id = r.id),
      'new_since_seen', (select count(*) from public.messages m where m.relationship_id = r.id and m.role = 'user'
                          and m.created_at > coalesce((select max(a.created_at) from public.therapist_audit_log a
                                                       where a.relationship_id = r.id and a.actor_user_id = auth.uid()
                                                         and a.action in ('therapist_opened_relationship','therapist_message')), 'epoch'))
    ) as row
    from public.relationships r
    where private.therapist_can_view(r.id)
  ) s), '[]'::jsonb);
end $function$;
