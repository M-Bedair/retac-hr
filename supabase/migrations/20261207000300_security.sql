revoke create on schema public from public, anon, authenticated;
grant usage on schema private to authenticated;
revoke all on all functions in schema private from public,anon,authenticated;
grant execute on function private.role_now(),private.hr(),private.scope(uuid),private.visible_request(uuid) to authenticated;
do $$declare tbl text;begin
foreach tbl in array array['user_profiles','employees','departments','leave_types','leave_policies','leave_policy_versions','employee_leave_policies','approval_workflows','approval_steps','holidays','leave_transactions','leave_requests','request_days','request_steps','approval_history','notifications','audit_logs'] loop
execute format('alter table public.%I enable row level security',tbl);
execute format('revoke all on public.%I from public,anon,authenticated',tbl);
execute format('grant select on public.%I to authenticated',tbl);
end loop;
foreach tbl in array array['departments','leave_types','leave_policies','leave_policy_versions','holidays'] loop
execute format('create policy reference_read on %I for select to authenticated using (private.role_now() is not null)',tbl);
end loop;
foreach tbl in array array['employees','departments','leave_types','leave_policies','holidays','employee_leave_policies','leave_policy_versions','approval_workflows','approval_steps'] loop
execute format('grant insert on %I to authenticated',tbl);
if tbl not in ('leave_policy_versions','employee_leave_policies') then execute format('grant update on %I to authenticated',tbl); end if;
execute format('create policy staff_write on %I for all to authenticated using (private.hr()) with check (private.hr())',tbl);
end loop;
end $$;
create policy profiles_read on user_profiles for select to authenticated using(id=auth.uid() or private.role_now()='ADMIN');
create policy profiles_admin on user_profiles for all to authenticated using(private.role_now()='ADMIN') with check(private.role_now()='ADMIN');
grant insert, update(role,enabled) on user_profiles to authenticated;
create policy employee_scope on employees for select to authenticated using(private.scope(id));
create policy assignment_scope on employee_leave_policies for select to authenticated using(private.scope(employee_id));
create policy ledger_scope on leave_transactions for select to authenticated using(private.scope(employee_id));
create policy request_scope on leave_requests for select to authenticated using(private.visible_request(id));
create policy day_scope on request_days for select to authenticated using(private.visible_request(request_id));
create policy step_scope on request_steps for select to authenticated using(private.visible_request(request_id));
create policy history_scope on approval_history for select to authenticated using(private.visible_request(request_id));
create policy notification_scope on notifications for select to authenticated using(user_id=auth.uid() and private.role_now() is not null);
create policy mark_read on notifications for update to authenticated using(user_id=auth.uid() and private.role_now() is not null) with check(user_id=auth.uid());
grant update(is_read) on notifications to authenticated;
create policy audit_read on audit_logs for select to authenticated using(private.hr());
revoke all on leave_balances from public,anon,authenticated;
grant select on leave_balances to authenticated;
revoke all on function save_request(uuid,uuid,date,date,boolean,text,text,text,boolean,integer),act_request(uuid,integer,integer,text,text),adjust_balance(uuid,uuid,uuid,text,numeric,text) from public,anon;
grant execute on function save_request(uuid,uuid,date,date,boolean,text,text,text,boolean,integer),act_request(uuid,integer,integer,text,text),adjust_balance(uuid,uuid,uuid,text,numeric,text) to authenticated;
create function private.reject_mutation() returns trigger language plpgsql as $$begin raise exception 'Immutable record'; end $$;
create function private.audit_change() returns trigger language plpgsql security definer set search_path='' as $$begin insert into public.audit_logs(actor,entity,record_id,event) values(auth.uid(),tg_table_name,new.id::text,tg_op); return new;end $$;
do $$declare tbl text;begin
foreach tbl in array array['leave_transactions','audit_logs','request_days','approval_history','leave_policy_versions','employee_leave_policies'] loop
execute format('create trigger immutable before update or delete on %I for each row execute function private.reject_mutation()',tbl);
end loop;
foreach tbl in array array['user_profiles','employees','departments','leave_types','leave_policies','leave_policy_versions','employee_leave_policies','approval_workflows','approval_steps','holidays','leave_transactions','leave_requests'] loop
execute format('create trigger audit after insert or update on %I for each row execute function private.audit_change()',tbl);
end loop;end $$;
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types) values('leave-documents','leave-documents',false,10485760,array['application/pdf','image/jpeg','image/png']);
create policy retac_upload on storage.objects for insert to authenticated with check(bucket_id='leave-documents' and private.role_now() is not null and split_part(name,'/',1)=auth.uid()::text);
create policy retac_download on storage.objects for select to authenticated using(bucket_id='leave-documents' and private.role_now() is not null and (split_part(name,'/',1)=auth.uid()::text or exists(select 1 from public.leave_requests r where r.attachment=name)));
create function private.provision_profile() returns trigger language plpgsql security definer set search_path='' as $$begin insert into public.user_profiles(id,email) values(new.id,new.email) on conflict(id) do update set email=excluded.email; return new;end $$;
create trigger retac_new_user after insert or update of email on auth.users for each row execute function private.provision_profile();
revoke all on function private.audit_change(),private.reject_mutation(),private.provision_profile() from public,anon,authenticated;
create function public.can_invite_users() returns boolean language sql stable set search_path='' as $$select coalesce(private.role_now()='ADMIN',false)$$;
revoke all on function can_invite_users() from public,anon;
grant execute on function can_invite_users() to authenticated;
create function private.guard_employee_link() returns trigger language plpgsql set search_path='' as $$
begin
 if auth.uid() is not null and ((tg_op='INSERT' and new.user_id is not null) or (tg_op='UPDATE' and new.user_id is distinct from old.user_id)) and private.role_now() is distinct from 'ADMIN' then raise exception 'Account links require an administrator';end if;
 return new;
end $$;
create trigger retac_employee_link before insert or update on employees for each row execute function private.guard_employee_link();
revoke all on function private.guard_employee_link() from public,anon,authenticated;
do $$declare tbl text;begin
 foreach tbl in array array['approval_workflows','approval_steps'] loop
 execute format('drop policy staff_write on %I',tbl);
 execute format('create policy admin_workflows on %I for all to authenticated using(private.role_now()=''ADMIN'') with check(private.role_now()=''ADMIN'')',tbl);
 end loop;
end $$;
create function private.touch_record() returns trigger language plpgsql set search_path='' as $$
begin new.created_at:=old.created_at;new.updated_at:=now();return new;end $$;
do $$declare tbl text;begin
 foreach tbl in array array['employees','departments','user_profiles','leave_policies','leave_types','approval_workflows','approval_steps','holidays','leave_requests'] loop
 execute format('alter table %I add column if not exists created_at timestamptz not null default now(), add column updated_at timestamptz not null default now()',tbl);
 execute format('create trigger record_time before update on %I for each row execute function private.touch_record()',tbl);
 end loop;
end $$;
revoke all on function private.touch_record() from public,anon,authenticated;
create function public.reassign_step(p_id uuid,p_revision integer,p_position integer,p_user uuid,p_comment text) returns void language plpgsql security definer set search_path=public,pg_temp as $$
declare r leave_requests;s request_steps;
begin
 if private.role_now() is distinct from 'ADMIN' or nullif(trim(p_comment),'') is null then raise exception 'Administrator and reason required'; end if;
 select * into strict r from leave_requests where id=p_id and revision=p_revision and status in ('pending','in_review') for update;
 select * into strict s from request_steps where request_id=p_id and revision=p_revision and not decided order by position limit 1;
 if p_position is distinct from s.position or not exists(select 1 from user_profiles p left join employees e on e.user_id=p.id where p.id=p_user and p.enabled and (e.id is null or e.status='active') and e.id is distinct from r.employee_id and (s.required_role is null or s.required_role=p.role) and (s.required_role is distinct from 'DEPARTMENT_MANAGER' or e.id=(select manager_id from departments where id=r.department_id))) then raise exception 'Ineligible approver';end if;
 update request_steps set approvers=array[p_user] where id=s.id;
 perform private.record_event(r,'reassigned',p_comment);
end $$;
revoke all on function reassign_step(uuid,integer,integer,uuid,text) from public,anon;
grant execute on function reassign_step(uuid,integer,integer,uuid,text) to authenticated;
