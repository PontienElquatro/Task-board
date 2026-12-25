// Isolated local PostgreSQL test. Never uses a Supabase connection or production archive.
import { spawn, spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root=resolve(fileURLToPath(new URL('..',import.meta.url)));
const bin=process.env.PG_TEST_BIN || 'C:/Users/DELL/Documents/pgsql/bin';
mkdirSync(join(root,'tmp'),{recursive:true});
const dir=mkdtempSync(join(root,'tmp','company-members-test-'));
const data=join(dir,'data');
const env={...Object.fromEntries(Object.entries(process.env).filter(([k])=>!/^PG/i.test(k))),
  PGHOST:'127.0.0.1',PGPORT:'55447',PGUSER:'postgres',PGDATABASE:'postgres',PGSSLMODE:'disable'};
function run(name,args,input) {
  const r=spawnSync(join(bin,name+'.exe'),args,{env,input,encoding:'utf8',windowsHide:true,timeout:120000});
  if(r.error || r.status!==0) throw new Error(name+' failed: '+(r.error?.message || r.stderr));
  return r.stdout;
}
let server;
try {
  run('initdb',['-D',data,'-A','trust','-U','postgres','--encoding=UTF8']);
  server=spawn(join(bin,'postgres.exe'),['-D',data,'-h','127.0.0.1','-p','55447'],{env,windowsHide:true,stdio:'ignore'});
  let ready=false;
  for(let i=0;i<100;i++) {
    const check=spawnSync(join(bin,'pg_isready.exe'),['-q'],{env,windowsHide:true});
    if(check.status===0) { ready=true; break; }
    if(server.exitCode!==null) break;
    await new Promise(r=>setTimeout(r,200));
  }
  if(!ready) throw new Error('Local PostgreSQL did not start.');
  const setup=`
    create role anon; create role authenticated;
    create schema auth; create schema maat_private;
    create table auth.users(id uuid primary key,email text,email_confirmed_at timestamptz);
    create table public.taskboard_account_status(user_id uuid primary key,suspended boolean not null);
    create function auth.uid() returns uuid language sql stable as
      $$ select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;
    create table maat_private.admin_control(singleton boolean,principal_id uuid);
  `;
  const migrations=['20261223182628_maat_company_registry.sql','20261223182642_maat_company_memberships.sql','20261223185108_maat_company_access_lifecycle.sql']
    .map(n=>readFileSync(join(root,'supabase','migrations',n),'utf8')).join('\n');
  const tests=`
    insert into auth.users values
      ('11111111-1111-4111-8111-111111111111','principal@example.com',now()),
      ('22222222-2222-4222-8222-222222222222','member@example.com',now()),
      ('33333333-3333-4333-8333-333333333333','other@example.com',now());
    insert into maat_private.admin_control values(true,'11111111-1111-4111-8111-111111111111');
    insert into public.maat_companies(id,slug,data) values('co','co',
      '{"id":"co","name":"Co","slug":"co","status":"active","createdAt":"2026-12-23T00:00:00Z","licence":{"end":"2099-01-01","seats":5},"departments":[{"id":"a","name":"A"},{"id":"b","name":"B"}]}');
    insert into public.maat_company_previews(company_id,data) values('co',
      '{"members":[],"tasks":[{"id":"ta","deptId":"a","status":"todo"},{"id":"tb","deptId":"b","status":"todo"}]}');
    set role authenticated;
    select set_config('request.jwt.claim.sub','11111111-1111-4111-8111-111111111111',false);
    select set_config('test.token',public.maat_company_members('invite','co','{"email":"member@example.com","role":"member","deptIds":["a"]}')->>'token',false);
    select set_config('request.jwt.claim.sub','33333333-3333-4333-8333-333333333333',false);
    do $$ begin
      begin perform public.maat_company_members('accept',null,jsonb_build_object('token',current_setting('test.token')));
        raise exception 'wrong user accepted'; exception when invalid_parameter_value then null; end;
      begin perform public.maat_company_space('co'); raise exception 'outsider read'; exception when insufficient_privilege then null; end;
    end $$;
    select set_config('request.jwt.claim.sub','22222222-2222-4222-8222-222222222222',false);
    select public.maat_company_members('accept',null,jsonb_build_object('token',current_setting('test.token')));
    do $$ declare s jsonb; begin
      s:=public.maat_company_space('co');
      if jsonb_array_length(s->'tasks')<>1 or s->'tasks'->0->>'id'<>'ta' then raise exception 'scope leak'; end if;
      begin perform public.maat_company_members('list','co'); raise exception 'member managed'; exception when insufficient_privilege then null; end;
      begin perform public.maat_company_task_status('co','tb','done'); raise exception 'cross scope update'; exception when insufficient_privilege then null; end;
      perform public.maat_company_task_status('co','ta','done');
      perform public.maat_company_create_task('co','a','Nouvelle tâche','2099-01-01');
      begin perform public.maat_company_create_task('co','b','Interdit','2099-01-01'); raise exception 'cross scope create';
        exception when insufficient_privilege then null; end;
      if not exists(select 1 from jsonb_array_elements(public.maat_company_space('co')->'tasks') t
        where t->>'id'='ta' and t->>'status'='done') then raise exception 'update failed'; end if;
      begin perform public.maat_company_members('accept',null,jsonb_build_object('token',current_setting('test.token')));
        raise exception 'token reused'; exception when invalid_parameter_value then null; end;
    end $$;
    select set_config('request.jwt.claim.sub','11111111-1111-4111-8111-111111111111',false);
    select public.maat_company_members('update','co',jsonb_build_object('id',
      (public.maat_company_members('list','co')->0->>'id'),'role','admin','deptIds',jsonb_build_array('a')));
    select set_config('request.jwt.claim.sub','22222222-2222-4222-8222-222222222222',false);
    select set_config('test.second',public.maat_company_members('invite','co','{"email":"other@example.com","role":"reader","deptIds":["b"]}')->>'token',false);
    select set_config('request.jwt.claim.sub','33333333-3333-4333-8333-333333333333',false);
    select public.maat_company_members('accept',null,jsonb_build_object('token',current_setting('test.second')));
    do $$ begin begin perform public.maat_company_task_status('co','tb','done'); raise exception 'reader wrote';
      exception when insufficient_privilege then null; end;
      begin perform public.maat_company_create_task('co','b','Interdit','2099-01-01'); raise exception 'reader created';
      exception when insufficient_privilege then null; end; end $$;
    select set_config('request.jwt.claim.sub','11111111-1111-4111-8111-111111111111',false);
    select public.maat_company_members('remove','co',jsonb_build_object('id',
      (select x->>'id' from jsonb_array_elements(public.maat_company_members('list','co')) x where x->>'email'='member@example.com')));
    select set_config('request.jwt.claim.sub','22222222-2222-4222-8222-222222222222',false);
    do $$ begin begin perform public.maat_company_space('co'); raise exception 'revocation failed';
      exception when insufficient_privilege then null; end; end $$;
    reset role;
    insert into public.taskboard_account_status values('33333333-3333-4333-8333-333333333333',true);
    set role authenticated;
    select set_config('request.jwt.claim.sub','33333333-3333-4333-8333-333333333333',false);
    do $$ begin begin perform public.maat_company_members('mine'); raise exception 'suspended account allowed';
      exception when insufficient_privilege then null; end; end $$;
    reset role;
  `;
  run('psql',['-X','-v','ON_ERROR_STOP=1'],setup+'\n'+migrations+'\n'+tests);
  console.log('PASS local company invitations, verified identity, isolation, status changes and revocation.');
} finally {
  if(server && server.exitCode===null) {
    try { run('pg_ctl',['-D',data,'-w','stop','-m','fast']); }
    finally { if(server.exitCode===null) server.kill(); }
  }
}
