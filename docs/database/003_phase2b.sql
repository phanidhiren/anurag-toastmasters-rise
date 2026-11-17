-- Phase 2b: Meeting planner. Applied to Lovable Cloud by hand (not a Supabase migration).
-- Saves a planned meeting's roles and keeps the speech queue in step, all in one transaction.
-- Speakers on the plan become "scheduled"; anyone taken off goes back to "waiting".

create or replace function public.save_plan_roles(
  p_plan_id integer,
  p_roles jsonb,
  p_actor_id integer,
  p_actor_label text,
  p_summary text
) returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_member_ids integer[];
  v_found integer;
  v_speakers integer[];
begin
  perform 1 from meeting_plans where id = p_plan_id for update;
  if not found then
    raise exception 'That planned meeting was not found.' using errcode = 'P0002';
  end if;

  select coalesce(array_agg(distinct (r->>'memberId')::int), '{}')
    into v_member_ids
    from jsonb_array_elements(p_roles) r
   where r->>'memberId' is not null;
  select count(*) into v_found from members where id = any(v_member_ids);
  if v_found <> coalesce(array_length(v_member_ids, 1), 0) then
    raise exception 'One of the selected members no longer exists. Reload and try again.' using errcode = 'P0001';
  end if;

  delete from plan_roles where plan_id = p_plan_id;
  insert into plan_roles (plan_id, role, slot, member_id, guest_name, sort_order)
  select p_plan_id,
         (r->>'role')::meeting_role,
         case when r->>'role' in ('speaker', 'evaluator') then (r->>'slot')::int else null end,
         (r->>'memberId')::int,
         case when r->>'memberId' is null then nullif(trim(r->>'guestName'), '') else null end,
         (ord - 1)::int
    from jsonb_array_elements(p_roles) with ordinality as t(r, ord);

  select coalesce(array_agg(distinct (r->>'memberId')::int), '{}')
    into v_speakers
    from jsonb_array_elements(p_roles) r
   where r->>'role' = 'speaker' and r->>'memberId' is not null;

  update speech_requests
     set status = 'waiting', plan_id = null, updated_at = now()
   where plan_id = p_plan_id and status = 'scheduled' and not (member_id = any(v_speakers));
  update speech_requests
     set status = 'scheduled', plan_id = p_plan_id, updated_at = now()
   where member_id = any(v_speakers) and status = 'waiting';

  update meeting_plans set updated_at = now() where id = p_plan_id;
  insert into activity_log (actor_user_id, actor_label, action, entity, entity_id, summary)
  values (p_actor_id, p_actor_label, 'plan_roles', 'plan', p_plan_id::text, p_summary);
end;
$$;

revoke all on function public.save_plan_roles(integer, jsonb, integer, text, text) from public, anon, authenticated;
grant execute on function public.save_plan_roles(integer, jsonb, integer, text, text) to service_role;
