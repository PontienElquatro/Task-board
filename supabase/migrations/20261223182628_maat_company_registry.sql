-- Company directory managed by the platform principal. Existing local drafts are never imported automatically.
create table public.maat_companies (
  id text primary key check (char_length(id) between 1 and 100),
  slug text not null unique,
  data jsonb not null check (jsonb_typeof(data) = 'object'),
  revision integer not null default 1 check (revision > 0),
  updated_at timestamptz not null default now()
);
alter table public.maat_companies enable row level security;
revoke all on public.maat_companies from public, anon, authenticated;

create or replace function public.maat_company_registry(operation text, company jsonb default null, expected_revision integer default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  actor uuid := auth.uid();
  result jsonb;
  current_row public.maat_companies%rowtype;
begin
  if actor is null or not exists (
    select 1 from maat_private.admin_control c
    join auth.users u on u.id = c.principal_id
    where c.singleton and c.principal_id = actor and u.email_confirmed_at is not null
  ) then
    raise exception 'Principal administrator required' using errcode = '42501';
  end if;
  if operation = 'list' then
    select coalesce(jsonb_agg(jsonb_build_object('company', data, 'revision', revision) order by updated_at desc), '[]'::jsonb)
      into result from public.maat_companies;
    return result;
  end if;
  if operation <> 'save' or company is null or jsonb_typeof(company) <> 'object'
     or coalesce(char_length(btrim(company->>'id')), 0) not between 1 and 100
     or coalesce(char_length(btrim(company->>'name')), 0) not between 1 and 160
     or coalesce(company->>'slug', '') !~ '^[a-z0-9]+(-[a-z0-9]+)*$'
     or coalesce(company->>'status', '') not in ('draft','active','suspended')
     or jsonb_typeof(company->'departments') is distinct from 'array'
     or coalesce(company->>'contactEmail', '') !~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$'
     or octet_length(company::text) > 262144 then
    raise exception 'Invalid company' using errcode = '22023';
  end if;
  if expected_revision is null then
    insert into public.maat_companies(id, slug, data)
      values (company->>'id', company->>'slug', company)
      returning * into current_row;
  else
    update public.maat_companies set data = company, slug = company->>'slug',
      revision = revision + 1, updated_at = now()
      where id = company->>'id' and revision = expected_revision
      returning * into current_row;
    if not found then raise exception 'Company changed, reload before saving' using errcode = 'PT409'; end if;
  end if;
  return jsonb_build_object('company', current_row.data, 'revision', current_row.revision);
end;
$$;
revoke all on function public.maat_company_registry(text,jsonb,integer) from public, anon;
grant execute on function public.maat_company_registry(text,jsonb,integer) to authenticated;

-- The platform console can save its company workspace preview. No member access is granted here.
create table public.maat_company_previews (
  company_id text primary key references public.maat_companies(id) on delete restrict,
  data jsonb not null check (jsonb_typeof(data) = 'object'),
  revision integer not null default 1 check (revision > 0)
);
alter table public.maat_company_previews enable row level security;
revoke all on public.maat_company_previews from public, anon, authenticated;

create or replace function public.maat_company_preview(operation text, company_id text, workspace jsonb default null, expected_revision integer default 0)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  actor uuid := auth.uid();
  item public.maat_company_previews%rowtype;
begin
  if actor is null or not exists (
    select 1 from maat_private.admin_control c join auth.users u on u.id = c.principal_id
    where c.singleton and c.principal_id = actor and u.email_confirmed_at is not null
  ) then raise exception 'Principal administrator required' using errcode = '42501'; end if;
  if not exists (select 1 from public.maat_companies c where c.id = company_id) then
    raise exception 'Company not found' using errcode = '22023';
  end if;
  if operation = 'read' then
    select * into item from public.maat_company_previews p where p.company_id = maat_company_preview.company_id;
    if not found then return jsonb_build_object('revision', 0, 'workspace', null); end if;
  elsif operation = 'save' then
    if workspace is null or jsonb_typeof(workspace->'tasks') is distinct from 'array'
      or jsonb_typeof(workspace->'members') is distinct from 'array'
      or octet_length(workspace::text) > 4194304 then
      raise exception 'Invalid workspace' using errcode = '22023';
    end if;
    if expected_revision = 0 then
      insert into public.maat_company_previews(company_id, data) values (company_id, workspace)
        on conflict do nothing returning * into item;
    else
      update public.maat_company_previews p set data = workspace, revision = p.revision + 1
        where p.company_id = maat_company_preview.company_id and p.revision = expected_revision returning * into item;
    end if;
    if not found then raise exception 'Workspace changed, reload before saving' using errcode = 'PT409'; end if;
  else raise exception 'Invalid operation' using errcode = '22023';
  end if;
  return jsonb_build_object('revision', item.revision, 'workspace', item.data);
end;
$$;
revoke all on function public.maat_company_preview(text,text,jsonb,integer) from public, anon;
grant execute on function public.maat_company_preview(text,text,jsonb,integer) to authenticated;
