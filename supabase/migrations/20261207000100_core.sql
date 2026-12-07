create schema if not exists private;
create type public.hr_role as enum ('ADMIN','HR_MANAGER','DEPARTMENT_MANAGER','GENERAL_MANAGER','EMPLOYEE');
create table public.user_profiles(id uuid primary key references auth.users, email text, role hr_role not null default 'EMPLOYEE', enabled boolean not null default true);
create table departments(id uuid primary key default gen_random_uuid(), name_ar text not null, name_en text not null unique, manager_id uuid);
create table employees(id uuid primary key default gen_random_uuid(), employee_code text not null unique check(trim(employee_code)<>''), name_ar text not null check(trim(name_ar)<>''), name_en text not null check(trim(name_en)<>''), department_id uuid not null references departments, job_title text, hire_date date not null, status text not null default 'active' check(status in ('active','inactive','suspended','terminated')), manager_id uuid references employees, email text, phone text, user_id uuid unique references user_profiles, notes text, employee_group text, check(manager_id<>id));
alter table departments add foreign key(manager_id) references employees;
create table leave_types(id uuid primary key default gen_random_uuid(), name_ar text not null, name_en text unique not null, paid boolean not null default true, deducts boolean not null default true, category text not null, calculation text not null default 'calendar' check(calculation in ('working','calendar')), attachment_required boolean not null default false, approval_required boolean not null default true, max_days numeric check(max_days>0), notice_days integer not null default 0 check(notice_days>=0), active boolean not null default true);
create table leave_policies(id uuid primary key default gen_random_uuid(), name_ar text not null, name_en text not null, leave_type_id uuid not null references leave_types, active boolean not null default true);
create table leave_policy_versions(id uuid primary key default gen_random_uuid(), policy_id uuid not null references leave_policies, effective_date date not null, expiry_date date, method text not null check(method in ('annual','monthly','opening')), rate numeric(9,2) not null check(rate>=0), year_start_month integer not null default 1 check(year_start_month between 1 and 12), reserve_pending boolean not null default true, carry_limit numeric(9,2) not null default 0 check(carry_limit>=0), accrual_start date not null, prorate boolean not null default false, rest_days integer[] not null default '{}', employee_group text, calculation text check(calculation in ('working','calendar')), unique(policy_id,effective_date), check(expiry_date>=effective_date), check(rest_days <@ array[0,1,2,3,4,5,6]));
create table employee_leave_policies(id uuid primary key default gen_random_uuid(),employee_id uuid not null references employees,policy_id uuid not null references leave_policies, starts_on date not null, unique(employee_id,policy_id,starts_on));
create table holidays(id uuid primary key default gen_random_uuid(),holiday_date date not null unique,name_ar text not null,name_en text not null);
create table approval_workflows(id uuid primary key default gen_random_uuid(),name_ar text not null,name_en text not null,department_id uuid references departments,leave_type_id uuid references leave_types, min_days numeric not null default 0, priority integer not null unique, active boolean not null default true);
create table approval_steps(id uuid primary key default gen_random_uuid(),workflow_id uuid not null references approval_workflows,position integer not null check(position>0),required_role hr_role, approver_id uuid references user_profiles,optional boolean not null default false, unique(workflow_id,position),check(num_nonnulls(required_role,approver_id)=1));
create table leave_requests(id uuid primary key, employee_id uuid not null references employees, department_id uuid not null references departments, leave_type_id uuid not null references leave_types, version_id uuid references leave_policy_versions, start_date date not null,end_date date not null,half_day boolean not null default false, days numeric not null default 0, reason text not null,notes text,attachment text, status text not null check(status in ('draft','pending','in_review','approved','rejected','cancelled','completed')),category text, holds_balance boolean not null default false, revision integer not null default 0, created_at timestamptz not null default now(), check(end_date>=start_date),check(not half_day or end_date=start_date));
create table request_days(id uuid primary key default gen_random_uuid(),request_id uuid not null references leave_requests,revision integer not null,leave_date date not null,days numeric not null check(days in (0.5,1)),unique(request_id,revision,leave_date));
create table request_steps(id uuid primary key default gen_random_uuid(),request_id uuid not null references leave_requests,revision integer not null,position integer not null,required_role hr_role,approvers uuid[] not null,optional boolean not null,decided boolean not null default false,unique(request_id,revision,position));
create table approval_history(id uuid primary key default gen_random_uuid(),request_id uuid not null references leave_requests,actor uuid references auth.users,event text not null,comment text,created_at timestamptz not null default now());
create table leave_transactions(id uuid primary key default gen_random_uuid(),employee_id uuid not null references employees,category text not null,kind text not null check(kind in ('opening','annual','monthly','carry','adjustment','reserve','release','use','expiry')),credit numeric(10,2) not null default 0,reserved numeric(10,2) not null default 0,used numeric(10,2) not null default 0, request_id uuid references leave_requests,version_id uuid references leave_policy_versions, op_key text not null unique, effective_date date not null default current_date,reason text,actor uuid default auth.uid(),created_at timestamptz not null default now());
create view leave_balances with(security_invoker=true) as
with categories as (
 select employee_id,category from leave_transactions
 union select a.employee_id,t.category from employee_leave_policies a join leave_policies p on p.id=a.policy_id join leave_types t on t.id=p.leave_type_id where a.starts_on<=current_date and t.deducts
), totals as (
 select l.employee_id,l.category,sum(l.credit) filter(where l.kind='opening') opening,
 sum(l.credit) filter(where l.kind in ('annual','monthly')) earned,
 sum(l.credit) filter(where l.kind='adjustment') adjustments,
 sum(l.credit) filter(where l.kind='carry') carry_forward,
 sum(l.reserved) filter(where r.status in ('pending','in_review')) pending_reserved,
 sum(l.reserved) filter(where r.status='approved') approved_reserved,
 sum(l.reserved) reserved,sum(l.used) used,sum(l.credit-l.reserved-l.used) available
 from leave_transactions l left join leave_requests r on r.id=l.request_id group by l.employee_id,l.category
)
select c.employee_id::text||':'||c.category id,c.employee_id,c.category,coalesce(t.opening,0) opening,
 coalesce(t.earned,0) earned,coalesce(t.adjustments,0) adjustments,coalesce(t.carry_forward,0) carry_forward,
 coalesce(t.pending_reserved,0) pending_reserved,coalesce(t.approved_reserved,0) approved_reserved,coalesce(t.reserved,0) reserved,
 coalesce(t.used,0) used,coalesce(t.available,0) available from categories c left join totals t using(employee_id,category);
create table notifications(id uuid primary key default gen_random_uuid(),user_id uuid not null references user_profiles,event text not null,request_id uuid references leave_requests,is_read boolean not null default false,created_at timestamptz not null default now());
create table audit_logs(id uuid primary key default gen_random_uuid(),actor uuid,entity text not null,record_id text not null,event text not null,created_at timestamptz not null default now());
create index employees_department on employees(department_id);
create index requests_employee_dates on leave_requests(employee_id,start_date,end_date);
create index ledger_employee_category on leave_transactions(employee_id,category);
create index steps_request on request_steps(request_id,revision,position);
create index notifications_recipient on notifications(user_id,created_at);
insert into leave_types(name_en,name_ar,category,paid,deducts,active) values
('Annual Leave','إجازة سنوية','annual',true,true,false),('Casual Leave','إجازة عارضة','casual',true,true,false),('Sick Leave','إجازة مرضية','sick',true,true,false),('Emergency Leave','إجازة طارئة','emergency',true,true,false),('Unpaid Leave','إجازة بدون أجر','unpaid',false,false,false),('Other Leave','إجازة أخرى','other',true,false,false);
create function private.role_now() returns hr_role language sql stable security definer set search_path='' as $$
 select role from public.user_profiles p where p.id=auth.uid() and p.enabled and (p.role in ('ADMIN','HR_MANAGER','GENERAL_MANAGER') or exists(select 1 from public.employees own where own.user_id=p.id and own.status='active')) and not exists(select 1 from public.employees e where e.user_id=p.id and e.status<>'active') $$;
create function private.hr() returns boolean language sql stable as $$select coalesce(private.role_now() in ('ADMIN','HR_MANAGER'),false)$$;
create function private.scope(eid uuid) returns boolean language sql stable security definer set search_path='' as $$
 select exists(select 1 from public.employees e join public.departments d on d.id=e.department_id left join public.employees m on m.id=d.manager_id where e.id=eid and private.role_now() is not null and (private.hr() or private.role_now()='GENERAL_MANAGER' or e.user_id=auth.uid() or (private.role_now()='DEPARTMENT_MANAGER' and m.user_id=auth.uid()))) $$;
create function private.visible_request(rid uuid) returns boolean language sql stable security definer set search_path='' as $$
 select exists(select 1 from public.leave_requests r where r.id=rid and (private.scope(r.employee_id) or (private.role_now() is not null and exists(select 1 from public.request_steps s where s.request_id=r.id and s.revision=r.revision and auth.uid()=any(s.approvers) and (s.required_role is null or s.required_role=private.role_now()) and (s.required_role is distinct from 'DEPARTMENT_MANAGER' or exists(select 1 from public.departments d join public.employees m on m.id=d.manager_id where d.id=r.department_id and m.user_id=auth.uid())))))) $$;
create function private.resolve_policy(eid uuid,tid uuid,dt date) returns public.leave_policy_versions language sql stable set search_path=public,pg_temp as $$
 with chosen as (select a.policy_id from employee_leave_policies a join leave_policies p on p.id=a.policy_id where a.employee_id=eid and p.leave_type_id=tid and a.starts_on<=dt order by a.starts_on desc,a.id limit 1),
 version as (select v.* from chosen join leave_policies p on p.id=chosen.policy_id and p.active join leave_policy_versions v on v.policy_id=p.id where v.effective_date<=dt order by v.effective_date desc limit 1)
 select v.* from version v join employees e on e.id=eid where (v.expiry_date is null or v.expiry_date>=dt) and (v.employee_group is null or v.employee_group=e.employee_group) $$;
create function private.record_event(r public.leave_requests,ev text,msg text default null) returns void language plpgsql set search_path=public,pg_temp as $$
begin
 insert into approval_history(request_id,actor,event,comment) values(r.id,auth.uid(),ev,msg);
 insert into notifications(user_id,event,request_id) select user_id,ev,r.id from employees where id=r.employee_id and user_id is not null;
 if r.status in ('pending','in_review') then
 insert into notifications(user_id,event,request_id) select unnest(step.approvers),'approval_required',r.id from (select approvers from request_steps where request_id=r.id and revision=r.revision and not decided order by position limit 1) step;
 end if;
end $$;
