-- US-23 / US-24: the administrator finalizes one proposal. A frozen snapshot of the
-- agreed plan is saved with the approval in one transaction, members read it, and
-- each member gets an email with a link to it.

-- One row per trip, never changed once written. Members read it only through
-- rihla_get_final_plan, which returns each member's own flights and costs; the table
-- itself is closed to browsers so no member can read another member's costs.
create table public.trip_final_plans (
    id uuid primary key default gen_random_uuid(),
    trip_id uuid not null unique references public.trips(id) on delete cascade,
    proposal_id uuid not null,
    snapshot jsonb not null check (jsonb_typeof(snapshot) = 'object'),
    finalized_by uuid not null references auth.users(id),
    finalized_at timestamptz not null default now()
);
alter table public.trip_final_plans enable row level security;
revoke all on public.trip_final_plans from public, anon, authenticated;

create function rihla_private.final_plan_is_immutable()
returns trigger language plpgsql set search_path = '' as $$
begin
    raise exception 'final_plan_immutable' using errcode = 'P0001';
end;
$$;
create trigger trip_final_plans_immutable before update on public.trip_final_plans
    for each row execute function rihla_private.final_plan_is_immutable();

-- planning, finalized or archived; derived, so it can never disagree.
alter table public.trips add column status text generated always as (
    case when archived_at is not null then 'archived'
         when approved_at is not null then 'finalized'
         else 'planning' end
) stored;

-- Approval now always goes through finalize, so a plan is never approved without
-- its snapshot.
drop function public.rihla_approve_trip(uuid, uuid);

-- Backend only: what the snapshot needs. Members' departure cities and activity
-- choices stay on the server.
create function public.rihla_final_plan_inputs(p_trip_id uuid, p_proposal_id uuid, p_admin_id uuid)
returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare v_data jsonb;
begin
    if not exists (select 1 from public.trips where id = p_trip_id and created_by = p_admin_id and archived_at is null) then
        raise exception 'trip_access_denied' using errcode = '42501';
    end if;
    select p.data into v_data from public.proposals p
        join public.proposal_generations g on g.trip_id = p.trip_id and g.latest_version = p.version
        where p.id = p_proposal_id and p.trip_id = p_trip_id;
    if v_data is null then
        raise exception 'proposal_not_found' using errcode = 'P0001';
    end if;
    return jsonb_build_object(
        'proposal', v_data,
        'members', coalesce((select jsonb_agg(jsonb_build_object(
            'user_id', m.user_id,
            'display_name', coalesce(pr.display_name, 'Trip member'),
            'administrator', m.user_id = p_admin_id,
            'departure_city', btrim(coalesce(mp.departure_city, '')),
            'activity_ids', coalesce(to_jsonb(s.activity_ids), '[]'::jsonb)
        ) order by m.joined_at, m.user_id)
        from public.trip_members m
        left join public.profiles pr on pr.id = m.user_id
        left join public.member_preferences mp on mp.trip_id = m.trip_id and mp.user_id = m.user_id
        left join public.activity_selections s on s.proposal_id = p_proposal_id and s.user_id = m.user_id
        where m.trip_id = p_trip_id), '[]'::jsonb)
    );
end;
$$;

-- Backend only, after it has checked the proposal is complete. The database
-- re-checks everything that could have changed since: role, latest version,
-- current members' inputs, and that the trip is not already final.
create function public.rihla_finalize_trip(p_trip_id uuid, p_proposal_id uuid, p_admin_id uuid, p_snapshot jsonb)
returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare v_trip public.trips; v_at timestamptz := now();
begin
    select * into v_trip from public.trips where id = p_trip_id for update;
    if v_trip.id is null or v_trip.created_by is distinct from p_admin_id or v_trip.archived_at is not null then
        raise exception 'trip_access_denied' using errcode = '42501';
    end if;
    if v_trip.approved_at is not null then
        raise exception 'trip_approved' using errcode = 'P0001';
    end if;
    if not exists (
        select 1 from public.proposals p
        join public.proposal_generations g on g.trip_id = p.trip_id and g.latest_version = p.version
        where p.id = p_proposal_id and p.trip_id = p_trip_id
    ) then
        raise exception 'proposal_not_found' using errcode = 'P0001';
    end if;
    if exists (
        select 1 from public.proposal_generations g
        where g.trip_id = p_trip_id
          and g.input_fingerprint is distinct from rihla_private.trip_inputs_fingerprint(p_trip_id)
    ) then
        raise exception 'proposal_stale' using errcode = 'P0001';
    end if;
    insert into public.trip_final_plans(trip_id, proposal_id, snapshot, finalized_by, finalized_at)
        values (p_trip_id, p_proposal_id, p_snapshot, p_admin_id, v_at);
    update public.trips
        set approved_proposal_id = p_proposal_id, approved_at = v_at, approved_by = p_admin_id
        where id = p_trip_id;
    insert into rihla_private.trip_email_jobs(trip_id, user_id, event_key, proposal_id)
        select m.trip_id, m.user_id, 'final/' || p_trip_id, null
        from public.trip_members m where m.trip_id = p_trip_id
        on conflict (trip_id, user_id, event_key) do nothing;
    return jsonb_build_object('approved_proposal_id', p_proposal_id, 'approved_at', v_at);
end;
$$;

-- Any current member. Only the snapshot is read, never the live proposal, and each
-- member gets their own flights, costs and activity choices.
create function public.rihla_get_final_plan(p_trip_id uuid)
returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare
    v_user uuid := rihla_private.require_user();
    v_plan public.trip_final_plans;
    v_me jsonb;
    v_proposal jsonb;
begin
    if not rihla_private.is_trip_member(p_trip_id) then
        raise exception 'trip_access_denied' using errcode = '42501';
    end if;
    select * into v_plan from public.trip_final_plans where trip_id = p_trip_id;
    if v_plan.id is null then
        raise exception 'final_plan_not_found' using errcode = 'P0001';
    end if;
    select item into v_me from jsonb_array_elements(v_plan.snapshot->'members') item
        where item->>'user_id' = v_user::text;
    v_proposal := v_plan.snapshot->'proposal';
    v_proposal := jsonb_set(v_proposal, '{flights}', coalesce((
        select jsonb_agg(route) from jsonb_array_elements(v_proposal->'flights') route
        where lower(btrim(route->>'origin')) = lower(coalesce(v_me->>'departure_city', ''))
    ), '[]'::jsonb));
    return jsonb_build_object(
        'trip_id', p_trip_id,
        'proposal_id', v_plan.proposal_id,
        'finalized_at', v_plan.finalized_at,
        'proposal', v_proposal,
        'members', coalesce((select jsonb_agg(jsonb_build_object(
            'display_name', item->>'display_name',
            'administrator', (item->>'administrator')::boolean))
            from jsonb_array_elements(v_plan.snapshot->'members') item), '[]'::jsonb),
        'costs', v_plan.snapshot->'member_costs'->(v_user::text),
        'activity_ids', coalesce(v_me->'activity_ids', '[]'::jsonb)
    );
end;
$$;

revoke all on function public.rihla_final_plan_inputs(uuid, uuid, uuid),
    public.rihla_finalize_trip(uuid, uuid, uuid, jsonb), public.rihla_get_final_plan(uuid)
    from public, anon, authenticated;
grant execute on function public.rihla_final_plan_inputs(uuid, uuid, uuid),
    public.rihla_finalize_trip(uuid, uuid, uuid, jsonb) to service_role;
grant execute on function public.rihla_get_final_plan(uuid) to authenticated;

-- The email worker needs to know which kind of email a job is.
create or replace function public.rihla_claim_trip_email() returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
    job rihla_private.trip_email_jobs;
    recipient text;
begin
    select * into job from rihla_private.trip_email_jobs
        where state = 'pending' and available_at <= now()
        order by available_at, id limit 1 for update skip locked;
    if not found then return '{}'::jsonb; end if;
    select email into recipient from auth.users where id = job.user_id;
    if nullif(btrim(recipient),'') is null or job.attempts >= 8
        or job.first_attempt < now() - interval '23 hours'
        or (job.attempts > 0 and job.attempted_email is distinct from recipient) then
        update rihla_private.trip_email_jobs set state='failed', lease=null, attempted_email=null
            where id=job.id;
        return '{}'::jsonb;
    end if;
    update rihla_private.trip_email_jobs set attempts=attempts+1, lease=gen_random_uuid(),
        first_attempt=coalesce(first_attempt,now()), attempted_email=recipient,
        available_at=now()+interval '90 seconds' where id=job.id returning * into job;
    return jsonb_build_object('id',job.id,'lease',job.lease,'email',recipient,
        'trip_id',job.trip_id,'proposal_id',job.proposal_id,
        'kind',split_part(job.event_key,'/',1));
end $$;
