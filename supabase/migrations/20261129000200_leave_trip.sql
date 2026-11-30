-- US-21 / US-22: a member leaves a trip before it is approved. If the administrator
-- leaves, the role passes to a chosen member or else to the longest-standing one.
-- The last member leaving archives the trip.

-- trips.created_by already decides the administrator everywhere (17 checks). It is
-- kept as the one column for "the current administrator", so a trip can never have
-- two administrators, and is updated when the role is handed over.
comment on column public.trips.created_by is
    'The current trip administrator (the creator until the role is handed over).';

alter table public.trips
    add column archived_at timestamptz;

-- While a trip is active its administrator must be one of its members. Checked at
-- the end of the transaction, so a hand-over can move the role and then remove the
-- old administrator.
create function rihla_private.check_trip_admin()
returns trigger
language plpgsql security definer set search_path = ''
as $$
declare v_trip uuid;
begin
    -- to_jsonb: the two tables name the trip column differently.
    v_trip := case when tg_table_name = 'trips' then (to_jsonb(new)->>'id')::uuid
        else (to_jsonb(coalesce(new, old))->>'trip_id')::uuid end;
    if exists (
        select 1 from public.trips t
        where t.id = v_trip and t.archived_at is null
          and exists (select 1 from public.trip_members m where m.trip_id = t.id)
          and not exists (
              select 1 from public.trip_members m
              where m.trip_id = t.id and m.user_id = t.created_by
          )
    ) then
        raise exception 'trip_admin_required' using errcode = '23514';
    end if;
    return null;
end;
$$;
revoke all on function rihla_private.check_trip_admin() from public, anon, authenticated;

create constraint trigger trip_members_keep_admin
    after delete or update on public.trip_members
    deferrable initially deferred
    for each row execute function rihla_private.check_trip_admin();
create constraint trigger trips_admin_is_member
    after update of created_by on public.trips
    deferrable initially deferred
    for each row execute function rihla_private.check_trip_admin();

-- One endpoint for both stories. p_new_admin is only used when the caller is the
-- administrator; null picks the member who joined first.
create function public.rihla_leave_trip(p_trip_id uuid, p_new_admin uuid default null)
returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
    v_user uuid := rihla_private.require_user();
    v_trip public.trips;
    v_next uuid;
    v_archived boolean := false;
begin
    select * into v_trip from public.trips where id = p_trip_id for update;
    if v_trip.id is null or not exists (
        select 1 from public.trip_members where trip_id = p_trip_id and user_id = v_user
    ) then
        raise exception 'trip_access_denied' using errcode = '42501';
    end if;
    if v_trip.approved_at is not null then
        raise exception 'trip_approved' using errcode = 'P0001';
    end if;

    if v_trip.created_by = v_user then
        if p_new_admin is not null then
            if p_new_admin = v_user or not exists (
                select 1 from public.trip_members where trip_id = p_trip_id and user_id = p_new_admin
            ) then
                raise exception 'invalid_new_admin' using errcode = '22023';
            end if;
            v_next := p_new_admin;
        else
            select m.user_id into v_next from public.trip_members m
            where m.trip_id = p_trip_id and m.user_id <> v_user
            order by m.joined_at, m.user_id limit 1;
        end if;
        if v_next is null then
            update public.trips set archived_at = now() where id = p_trip_id;
            v_archived := true;
        else
            update public.trips set created_by = v_next where id = p_trip_id;
        end if;
    end if;

    -- Preferences go with the membership (foreign key cascade). The proposals'
    -- input fingerprint covers the current members, so they become stale.
    delete from public.activity_selections s
        using public.proposals p
        where s.proposal_id = p.id and p.trip_id = p_trip_id and s.user_id = v_user;
    delete from public.trip_members where trip_id = p_trip_id and user_id = v_user;
    if not v_archived and not exists (select 1 from public.trip_members where trip_id = p_trip_id) then
        update public.trips set archived_at = now() where id = p_trip_id;
        v_archived := true;
    end if;

    return jsonb_build_object(
        'left', true,
        'archived', v_archived,
        'new_admin_id', case when v_trip.created_by = v_user then v_next end
    );
end;
$$;
revoke all on function public.rihla_leave_trip(uuid, uuid) from public, anon, authenticated;
grant execute on function public.rihla_leave_trip(uuid, uuid) to authenticated;
