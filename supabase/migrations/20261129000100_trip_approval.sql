-- Final approval: the trip administrator approves one proposal, after which the
-- group's choices are frozen. Price refreshes and activity research may still
-- update a proposal, but nothing a member chooses can change.
alter table public.trips
    add column approved_proposal_id uuid references public.proposals(id) on delete set null,
    add column approved_at timestamptz,
    add column approved_by uuid references auth.users(id),
    add constraint trips_approval_complete check (
        (approved_proposal_id is null) = (approved_at is null)
    );

create function rihla_private.trip_is_approved(p_trip_id uuid)
returns boolean
language sql stable security definer set search_path = ''
as $$
    select coalesce((select t.approved_at is not null from public.trips t where t.id = p_trip_id), false)
$$;
revoke all on function rihla_private.trip_is_approved(uuid) from public, anon, authenticated;

create function rihla_private.block_after_approval()
returns trigger
language plpgsql security definer set search_path = ''
as $$
declare v_trip uuid; v_row record;
begin
    v_row := case when tg_op = 'DELETE' then old else new end;
    if tg_table_name = 'activity_selections' then
        select p.trip_id into v_trip from public.proposals p where p.id = v_row.proposal_id;
    else
        v_trip := v_row.trip_id;
    end if;
    -- Nested: PL/pgSQL may read every field in one condition, and the columns
    -- differ by table.
    if tg_op = 'UPDATE' and tg_table_name = 'proposals' then
        if (to_jsonb(old)->'data'->'revision') is not distinct from (to_jsonb(new)->'data'->'revision')
            and to_jsonb(old)->'version' = to_jsonb(new)->'version' then
            return new;  -- price refresh or activity research, not a member's change
        end if;
    end if;
    if tg_op = 'UPDATE' and tg_table_name = 'proposal_generations' then
        if not ((to_jsonb(new)->>'locked_until')::timestamptz > now()
            and coalesce((to_jsonb(old)->>'locked_until')::timestamptz <= now(), true)) then
            return new;  -- only starting a new generation is blocked
        end if;
    end if;
    if v_trip is not null and rihla_private.trip_is_approved(v_trip) then
        raise exception 'trip_approved' using errcode = 'P0001';
    end if;
    return case when tg_op = 'DELETE' then old else new end;
end;
$$;
revoke all on function rihla_private.block_after_approval() from public, anon, authenticated;

create trigger _approval_lock before insert or update or delete on public.member_preferences
    for each row execute function rihla_private.block_after_approval();
create trigger _approval_lock before insert or update or delete on public.activity_selections
    for each row execute function rihla_private.block_after_approval();
create trigger _approval_lock before insert or update or delete on public.proposals
    for each row execute function rihla_private.block_after_approval();
create trigger _approval_lock before update on public.proposal_generations
    for each row execute function rihla_private.block_after_approval();

-- Administrator only; the proposal must belong to the trip's latest generation.
create function public.rihla_approve_trip(p_trip_id uuid, p_proposal_id uuid)
returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare v_user uuid := auth.uid(); v_trip public.trips;
begin
    select * into v_trip from public.trips where id = p_trip_id for update;
    if v_trip.id is null or v_trip.created_by is distinct from v_user then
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
    update public.trips
        set approved_proposal_id = p_proposal_id, approved_at = now(), approved_by = v_user
        where id = p_trip_id;
    return public.rihla_get_trip_approval(p_trip_id);
end;
$$;

-- Any member can read whether, and which proposal, was approved.
create function public.rihla_get_trip_approval(p_trip_id uuid)
returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
begin
    if not rihla_private.is_trip_member(p_trip_id) then
        raise exception 'trip_access_denied' using errcode = '42501';
    end if;
    return (select jsonb_build_object(
        'approved_proposal_id', t.approved_proposal_id,
        'approved_at', t.approved_at
    ) from public.trips t where t.id = p_trip_id);
end;
$$;

revoke all on function public.rihla_approve_trip(uuid, uuid), public.rihla_get_trip_approval(uuid)
    from public, anon, authenticated;
grant execute on function public.rihla_approve_trip(uuid, uuid), public.rihla_get_trip_approval(uuid)
    to authenticated;
