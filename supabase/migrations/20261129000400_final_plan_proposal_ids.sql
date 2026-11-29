-- Fix: the app identifies a proposal by data->>'id' (kept across revisions), not
-- by the row's own id. Finalizing looked the proposal up by the row id, so it was
-- always "replaced". Activity selections still point at the row id.

-- approved_proposal_id and trip_final_plans.proposal_id now hold the app's id, as
-- every other proposal reference does, so the row foreign key no longer applies.
alter table public.trips drop constraint if exists trips_approved_proposal_id_fkey;

create or replace function public.rihla_final_plan_inputs(p_trip_id uuid, p_proposal_id uuid, p_admin_id uuid)
returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare v_data jsonb; v_row uuid;
begin
    if not exists (select 1 from public.trips where id = p_trip_id and created_by = p_admin_id and archived_at is null) then
        raise exception 'trip_access_denied' using errcode = '42501';
    end if;
    select p.data, p.id into v_data, v_row from public.proposals p
        join public.proposal_generations g on g.trip_id = p.trip_id and g.latest_version = p.version
        where p.data->>'id' = p_proposal_id::text and p.trip_id = p_trip_id;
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
        left join public.activity_selections s on s.proposal_id = v_row and s.user_id = m.user_id
        where m.trip_id = p_trip_id), '[]'::jsonb)
    );
end;
$$;

create or replace function public.rihla_finalize_trip(p_trip_id uuid, p_proposal_id uuid, p_admin_id uuid, p_snapshot jsonb)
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
        where p.data->>'id' = p_proposal_id::text and p.trip_id = p_trip_id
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
