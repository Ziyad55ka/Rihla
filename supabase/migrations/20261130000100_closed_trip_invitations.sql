-- A2: a finalized or archived trip takes no new members. Before this, an
-- invitation still added a member to a finalized trip, who then could not enter
-- preferences. Someone already in the trip is welcomed back as before.
create function rihla_private.block_join_closed_trip()
returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
    if exists (select 1 from public.trip_members m where m.trip_id = new.trip_id and m.user_id = new.user_id) then
        return null;  -- already a member: nothing to insert
    end if;
    if exists (
        select 1 from public.trips t
        where t.id = new.trip_id and (t.approved_at is not null or t.archived_at is not null)
    ) then
        raise exception 'trip_closed' using errcode = 'P0001';
    end if;
    return new;
end;
$$;
revoke all on function rihla_private.block_join_closed_trip() from public, anon, authenticated;

-- Named to run before any other insert trigger on members.
create trigger _closed_trip_join before insert on public.trip_members
    for each row execute function rihla_private.block_join_closed_trip();
