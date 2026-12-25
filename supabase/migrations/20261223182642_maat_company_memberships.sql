-- Company access is bound to verified Supabase identities, independently of preview personas.
create table maat_private.company_members (
  id uuid primary key default gen_random_uuid(),
  company_id text not null references public.maat_companies(id) on delete restrict,
  email text not null,
  user_id uuid references auth.users(id) on delete restrict,
  role text not null check (role in ('admin','lead','member','reader')),
  dept_ids text[] not null,
  token_hash bytea,
  expires_at timestamptz,
  unique(company_id,email),
  unique(company_id,user_id)
);
alter table maat_private.company_members enable row level security;
revoke all on maat_private.company_members from public, anon, authenticated;
create index on maat_private.company_members(user_id) where user_id is not null;

create function maat_private.company_principal() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists(select 1 from maat_private.admin_control c join auth.users u on u.id=c.principal_id
    where c.singleton and c.principal_id=(select auth.uid()) and u.email_confirmed_at is not null);
$$;
revoke all on function maat_private.company_principal() from public, anon, authenticated;

create function public.maat_company_members(operation text, company_id text default null, payload jsonb default '{}'::jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  actor uuid := auth.uid();
  email_address text;
  company jsonb;
  m maat_private.company_members%rowtype;
  result jsonb;
  token text;
  role_name text;
  depts text[];
  seats integer;
begin
  if actor is null then raise exception 'Authentication required' using errcode='42501'; end if;
  select lower(email) into email_address from auth.users where id=actor and email_confirmed_at is not null;
  if email_address is null then raise exception 'Verified email required' using errcode='42501'; end if;
  if operation='mine' then
    select coalesce(jsonb_agg(jsonb_build_object('id',c.id,'name',c.data->>'name')), '[]'::jsonb)
      into result from maat_private.company_members cm join public.maat_companies c on c.id=cm.company_id
      where cm.user_id=actor and c.data->>'status'='active';
    return result;
  end if;
  if operation='accept' then
    if coalesce(payload->>'token','') !~ '^[0-9a-f]{64}$' then raise exception 'Invalid invitation' using errcode='22023'; end if;
    select * into m from maat_private.company_members cm
      where cm.token_hash=sha256(convert_to(payload->>'token','UTF8')) and cm.email=email_address
        and cm.user_id is null and cm.expires_at>now() for update;
    if not found then raise exception 'Invitation invalid or expired' using errcode='22023'; end if;
    if not exists(select 1 from public.maat_companies c where c.id=m.company_id and c.data->>'status'='active') then
      raise exception 'Company inactive' using errcode='42501';
    end if;
    update maat_private.company_members set user_id=actor, token_hash=null, expires_at=null where id=m.id;
    return jsonb_build_object('companyId',m.company_id);
  end if;
  if not maat_private.company_principal() and not exists(
    select 1 from maat_private.company_members cm where cm.company_id=maat_company_members.company_id
      and cm.user_id=actor and cm.role='admin'
  ) then raise exception 'Administrator required' using errcode='42501'; end if;
  select c.data into company from public.maat_companies c where c.id=maat_company_members.company_id for update;
  if not found then raise exception 'Company not found' using errcode='22023'; end if;
  if operation='list' then
    select coalesce(jsonb_agg(jsonb_build_object('id',id,'email',email,'role',role,'deptIds',dept_ids,
      'status',case when user_id is null then 'invited' else 'active' end,'expiresAt',expires_at)), '[]'::jsonb)
      into result from maat_private.company_members cm where cm.company_id=maat_company_members.company_id;
    return result;
  end if;
  if company->>'status' is distinct from 'active' and not maat_private.company_principal() then
    raise exception 'Company inactive' using errcode='42501';
  end if;
  if operation in ('invite','update','remove') and not maat_private.company_principal()
    and coalesce((company->'licence'->>'end')::date, ((company->>'createdAt')::timestamptz + interval '30 days')::date)<current_date then
    raise exception 'Company is read only' using errcode='42501';
  end if;
  if operation in ('update','remove') and not maat_private.company_principal() and exists(
    select 1 from maat_private.company_members cm where cm.company_id=maat_company_members.company_id
      and cm.id=(payload->>'id')::uuid and cm.user_id=actor
  ) then raise exception 'Cannot change own access' using errcode='42501'; end if;
  if operation in ('invite','update') then
    role_name := payload->>'role';
    if role_name is null or role_name not in ('admin','lead','member','reader')
      or jsonb_typeof(payload->'deptIds') is distinct from 'array' then
      raise exception 'Invalid role or departments' using errcode='22023';
    end if;
    select coalesce(array_agg(value),'{}'::text[]) into depts from jsonb_array_elements_text(payload->'deptIds');
    if exists(select 1 from unnest(depts) d where not exists(
      select 1 from jsonb_array_elements(company->'departments') x where x->>'id'=d)) then
      raise exception 'Unknown department' using errcode='22023';
    end if;
    if operation='update' then
      update maat_private.company_members cm set role=role_name,dept_ids=depts
        where cm.company_id=maat_company_members.company_id and cm.id=(payload->>'id')::uuid;
      if not found then raise exception 'Member not found' using errcode='22023'; end if;
      return '{"ok":true}'::jsonb;
    end if;
    email_address := lower(btrim(payload->>'email'));
    if email_address is null or email_address !~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$'
      or length(email_address)>254 or company->>'status'<>'active' then
      raise exception 'Invalid invitation' using errcode='22023';
    end if;
    seats := coalesce((company->'licence'->>'seats')::integer,15);
    if (select count(*) from maat_private.company_members cm where cm.company_id=maat_company_members.company_id)>=seats then
      raise exception 'No seats available' using errcode='22023';
    end if;
    token := replace(gen_random_uuid()::text,'-','') || replace(gen_random_uuid()::text,'-','');
    insert into maat_private.company_members(company_id,email,role,dept_ids,token_hash,expires_at)
      values(maat_company_members.company_id,email_address,role_name,depts,sha256(convert_to(token,'UTF8')),now()+interval '7 days')
      returning * into m;
    return jsonb_build_object('id',m.id,'token',token,'email',m.email,'role',m.role,'expiresAt',m.expires_at,'companyName',company->>'name');
  end if;
  if operation='remove' then
    delete from maat_private.company_members cm where cm.company_id=maat_company_members.company_id and cm.id=(payload->>'id')::uuid;
    if not found then raise exception 'Member not found' using errcode='22023'; end if;
    return '{"ok":true}'::jsonb;
  end if;
  if operation='delivery' then
    select * into m from maat_private.company_members cm where cm.company_id=maat_company_members.company_id
      and cm.id=(payload->>'id')::uuid and cm.token_hash=sha256(convert_to(coalesce(payload->>'token',''),'UTF8'))
      and cm.user_id is null and cm.expires_at>now();
    if not found then raise exception 'Invitation not found' using errcode='22023'; end if;
    return jsonb_build_object('email',m.email,'role',m.role,'expiresAt',m.expires_at,'companyName',company->>'name');
  end if;
  raise exception 'Unknown operation' using errcode='22023';
end;
$$;
revoke all on function public.maat_company_members(text,text,jsonb) from public, anon;
grant execute on function public.maat_company_members(text,text,jsonb) to authenticated;

-- Member reads are filtered on the server. The complete preview never reaches a member.
create function public.maat_company_space(company_id text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare m maat_private.company_members%rowtype; c jsonb; w jsonb; tasks jsonb;
begin
  select * into m from maat_private.company_members cm where cm.company_id=maat_company_space.company_id and cm.user_id=auth.uid();
  if not found then raise exception 'Membership required' using errcode='42501'; end if;
  select data into c from public.maat_companies where id=company_id;
  if c->>'status' is distinct from 'active' then raise exception 'Company inactive' using errcode='42501'; end if;
  if coalesce((c->'licence'->>'end')::date, ((c->>'createdAt')::timestamptz + interval '30 days')::date)<current_date-30
    or (m.role<>'admin' and coalesce((c->'licence'->>'end')::date, ((c->>'createdAt')::timestamptz + interval '30 days')::date)<current_date-14) then
    raise exception 'Company licence expired' using errcode='42501';
  end if;
  select data into w from public.maat_company_previews where public.maat_company_previews.company_id=maat_company_space.company_id;
  select coalesce(jsonb_agg(t), '[]'::jsonb) into tasks from jsonb_array_elements(coalesce(w->'tasks','[]'::jsonb)) t
    where m.role='admin' or t->>'deptId'=any(m.dept_ids) or exists(
      select 1 from jsonb_array_elements(coalesce(c->'departments','[]'::jsonb)) d
      where d->>'id'=t->>'deptId' and d->>'parentId'=any(m.dept_ids));
  return jsonb_build_object('name',c->>'name','role',m.role,'memberId',m.id,'tasks',tasks,
    'canWrite',m.role<>'reader' and coalesce((c->'licence'->>'end')::date, ((c->>'createdAt')::timestamptz + interval '30 days')::date)>=current_date,
    'departments',coalesce((select jsonb_agg(d) from jsonb_array_elements(coalesce(c->'departments','[]'::jsonb)) d
      where m.role='admin' or d->>'id'=any(m.dept_ids) or d->>'parentId'=any(m.dept_ids)), '[]'::jsonb));
end;
$$;
revoke all on function public.maat_company_space(text) from public, anon;
grant execute on function public.maat_company_space(text) to authenticated;

-- Only change a simple task's status within the member's current scope.
create function public.maat_company_task_status(company_id text, task_id text, new_status text)
returns void language plpgsql security definer set search_path = '' as $$
declare m maat_private.company_members%rowtype; c jsonb; w jsonb; t jsonb; pos bigint; rev integer;
begin
  if new_status not in ('todo','doing','done') or new_status is null then raise exception 'Invalid status' using errcode='22023'; end if;
  select * into m from maat_private.company_members cm where cm.company_id=maat_company_task_status.company_id and cm.user_id=auth.uid() for share;
  if not found or m.role='reader' then raise exception 'Permission denied' using errcode='42501'; end if;
  select data into c from public.maat_companies where id=maat_company_task_status.company_id for share;
  if c->>'status' is distinct from 'active' or
    coalesce((c->'licence'->>'end')::date, ((c->>'createdAt')::timestamptz + interval '30 days')::date)<current_date then
    raise exception 'Company access is read only' using errcode='42501';
  end if;
  select data,revision into w,rev from public.maat_company_previews p where p.company_id=maat_company_task_status.company_id for update;
  select value, ordinality-1 into t,pos from jsonb_array_elements(coalesce(w->'tasks','[]'::jsonb)) with ordinality
    where value->>'id'=task_id limit 1;
  if not found or jsonb_array_length(coalesce(t->'actions','[]'::jsonb))>0 or not coalesce((
    m.role='admin' or t->>'deptId'=any(m.dept_ids) or exists(select 1 from jsonb_array_elements(c->'departments') d
      where d->>'id'=t->>'deptId' and d->>'parentId'=any(m.dept_ids))),false) then
    raise exception 'Task access denied' using errcode='42501';
  end if;
  w := jsonb_set(w,array['tasks',pos::text,'status'],to_jsonb(new_status));
  update public.maat_company_previews p set data=w,revision=rev+1 where p.company_id=maat_company_task_status.company_id;
end;
$$;
revoke all on function public.maat_company_task_status(text,text,text) from public, anon;
grant execute on function public.maat_company_task_status(text,text,text) to authenticated;

create function public.maat_company_create_task(company_id text, dept_id text, title text, due_date date)
returns void language plpgsql security definer set search_path = '' as $$
declare m maat_private.company_members%rowtype; c jsonb; w jsonb; rev integer; next_key integer; task jsonb;
begin
  select * into m from maat_private.company_members cm where cm.company_id=maat_company_create_task.company_id and cm.user_id=auth.uid() for share;
  if not found or m.role='reader' then raise exception 'Permission denied' using errcode='42501'; end if;
  select data into c from public.maat_companies where id=maat_company_create_task.company_id for update;
  if c->>'status' is distinct from 'active' or
    coalesce((c->'licence'->>'end')::date, ((c->>'createdAt')::timestamptz + interval '30 days')::date)<current_date then
    raise exception 'Company is read only' using errcode='42501';
  end if;
  if title is null or char_length(btrim(title)) not between 1 and 160 or due_date is null then
    raise exception 'Invalid task' using errcode='22023';
  end if;
  if not exists(select 1 from jsonb_array_elements(c->'departments') d where d->>'id'=dept_id and
    (m.role='admin' or d->>'id'=any(m.dept_ids) or d->>'parentId'=any(m.dept_ids))) then
    raise exception 'Department access denied' using errcode='42501';
  end if;
  select data,revision into w,rev from public.maat_company_previews p where p.company_id=maat_company_create_task.company_id for update;
  w:=coalesce(w,'{"tasks":[],"members":[],"log":[],"requests":[]}'::jsonb);
  select coalesce(max((t->>'key')::integer),0)+1 into next_key from jsonb_array_elements(w->'tasks') t;
  task:=jsonb_build_object('id',gen_random_uuid()::text,'title',btrim(title),'deptId',dept_id,
    'assigneeId',m.id::text,'status','todo','due',due_date::text,'key',next_key);
  w:=jsonb_set(w,'{tasks}',jsonb_build_array(task)||coalesce(w->'tasks','[]'::jsonb));
  if rev is null then insert into public.maat_company_previews(company_id,data) values(maat_company_create_task.company_id,w);
  else update public.maat_company_previews p set data=w,revision=rev+1 where p.company_id=maat_company_create_task.company_id; end if;
end;
$$;
revoke all on function public.maat_company_create_task(text,text,text,date) from public, anon;
grant execute on function public.maat_company_create_task(text,text,text,date) to authenticated;
