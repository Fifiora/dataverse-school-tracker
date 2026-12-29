-- Run once in Supabase: SQL Editor > New query > paste > Run.
-- These rules are what protect the data. Do not switch off row level security.

create table public.members (
  user_id uuid primary key references auth.users(id) on delete cascade,
  email text not null,
  name text,
  status text not null default 'pending' check (status in ('pending','approved','removed')),
  role text not null default 'viewer' check (role in ('viewer','editor','admin')),
  requested_at timestamptz not null default now()
);
create table public.docs (
  collection text not null check (collection in ('schools','activity','reports','settings')),
  id text not null,
  data jsonb not null,
  updated_at timestamptz not null default now(),
  updated_by uuid default auth.uid(),
  primary key (collection, id)
);

-- Every new sign-in becomes a pending request.
create function public.add_member() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  insert into public.members (user_id, email, name)
  values (new.id, new.email, coalesce(new.raw_user_meta_data->>'full_name', split_part(new.email,'@',1)))
  on conflict do nothing;
  return new;
end $$;
create trigger on_signup after insert on auth.users for each row execute function public.add_member();

-- The signed-in person's role, only if approved.
create function public.my_role() returns text language sql stable security definer set search_path = '' as $$
  select role from public.members where user_id = auth.uid() and status = 'approved'
$$;

create function public.member_names(p_ids uuid[]) returns table(user_id uuid, name text)
language sql stable security definer set search_path = '' as $$
  select m.user_id, m.name from public.members m where m.user_id = any(p_ids) and public.my_role() is not null
$$;

-- Change only some fields of a record. Runs with the caller's permissions.
create function public.doc_merge(p_collection text, p_id text, p_patch jsonb) returns integer
language plpgsql security invoker set search_path = '' as $$
declare n integer;
begin
  update public.docs set data = data || p_patch, updated_at = now(), updated_by = auth.uid()
  where collection = p_collection and id = p_id;
  get diagnostics n = row_count;
  return n;
end $$;

alter table public.members enable row level security;
alter table public.docs enable row level security;
revoke all on public.members, public.docs from anon, authenticated;
grant select on public.members to authenticated;
grant update (status, role) on public.members to authenticated;
grant select, insert, update, delete on public.docs to authenticated;
revoke execute on function public.my_role(), public.member_names(uuid[]), public.doc_merge(text,text,jsonb), public.add_member() from public, anon;
grant execute on function public.my_role(), public.member_names(uuid[]), public.doc_merge(text,text,jsonb) to authenticated;

create policy "see own request, admins see all" on public.members for select to authenticated
  using (user_id = auth.uid() or public.my_role() = 'admin');
-- Admins cannot change their own row, so the last admin cannot lock everyone out.
create policy "admins decide" on public.members for update to authenticated
  using (public.my_role() = 'admin' and user_id <> auth.uid())
  with check (public.my_role() = 'admin' and user_id <> auth.uid());

create policy "approved read" on public.docs for select to authenticated using (public.my_role() is not null);
create policy "editors add" on public.docs for insert to authenticated with check (public.my_role() in ('editor','admin'));
create policy "editors change" on public.docs for update to authenticated
  using (public.my_role() in ('editor','admin')) with check (public.my_role() in ('editor','admin'));
create policy "editors remove" on public.docs for delete to authenticated using (public.my_role() in ('editor','admin'));

-- Private storage for the school directory and data bank.
insert into storage.buckets (id, name, public) values ('data','data',false) on conflict (id) do update set public = false;
create policy "approved read data" on storage.objects for select to authenticated using (bucket_id = 'data' and public.my_role() is not null);
create policy "admins add data" on storage.objects for insert to authenticated with check (bucket_id = 'data' and public.my_role() = 'admin');
create policy "admins replace data" on storage.objects for update to authenticated
  using (bucket_id = 'data' and public.my_role() = 'admin') with check (bucket_id = 'data' and public.my_role() = 'admin');
