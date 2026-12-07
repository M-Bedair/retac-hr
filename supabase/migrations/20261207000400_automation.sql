-- The job runs once per hotel business date. Replay missed dates in order.
create function private.run_day(day_date date) returns void language plpgsql security definer set search_path=public,pg_temp as $$
declare e employees; t leave_types; v leave_policy_versions; year_start date; period_start date; period_end date; first_day date; amount numeric; eligible date; tag text; r leave_requests; previous numeric; carry numeric;
begin
 if day_date>(now() at time zone 'Africa/Cairo')::date then raise exception 'Future posting denied'; end if;
 for e in select * from employees where status='active' and hire_date<=day_date order by id for update loop
 for t in select distinct lt.* from employee_leave_policies a join leave_policies p on p.id=a.policy_id join leave_types lt on lt.id=p.leave_type_id where a.employee_id=e.id and lt.active and lt.deducts loop
 v:=private.resolve_policy(e.id,t.id,day_date);
 if v.id is null then continue; end if;
 select max(a.starts_on) into eligible from employee_leave_policies a where a.employee_id=e.id and a.policy_id=v.policy_id and a.starts_on<=day_date;
 first_day:=greatest(v.accrual_start,v.effective_date,e.hire_date,eligible);
 if day_date<first_day then continue; end if;
 year_start:=make_date(extract(year from day_date)::integer,v.year_start_month,1);
 if year_start>day_date then year_start:=(year_start-interval '1 year')::date; end if;
 if day_date=year_start then
 tag:=e.id||':'||t.category||':roll:'||day_date;
 if not exists(select 1 from leave_transactions where op_key=tag) then
 select greatest(0,coalesce(sum(credit-used-reserved),0)) into previous from leave_transactions where employee_id=e.id and category=t.category and effective_date<day_date;
 carry:=least(previous,v.carry_limit);
 insert into leave_transactions(employee_id,category,kind,credit,version_id,op_key,effective_date) values(e.id,t.category,'expiry',-previous,v.id,tag,day_date),(e.id,t.category,'carry',carry,v.id,tag||':carry',day_date);
 end if; end if;
 if v.method='opening' then continue; end if;
 period_start:=case when v.method='annual' then year_start else date_trunc('month',day_date)::date end;
 period_end:=(period_start+case v.method when 'annual' then interval '1 year' else interval '1 month' end)::date;
 if day_date<>greatest(first_day,period_start) then continue; end if;
 if exists(select 1 from leave_transactions where employee_id=e.id and category=t.category and kind in ('annual','monthly') and kind<>v.method and effective_date>=year_start and effective_date<year_start+interval '1 year') then continue; end if;
 amount:=v.rate;
 if v.prorate then amount:=round(amount*(least(period_end,coalesce(v.expiry_date+1,period_end))-day_date)::numeric/(period_end-period_start),2); end if;
 insert into leave_transactions(employee_id,category,kind,credit,version_id,op_key,effective_date) values(e.id,t.category,v.method,amount,v.id,e.id||':'||t.category||':'||v.method||':'||period_start,day_date) on conflict(op_key) do nothing;
 end loop;end loop;
 for r in select * from leave_requests where status='approved' and end_date<day_date order by employee_id,id for update loop
 if r.category is not null then insert into leave_transactions(employee_id,category,kind,reserved,used,request_id,version_id,op_key,effective_date) values(r.employee_id,r.category,'use',-r.days,r.days,r.id,r.version_id,r.id||':use',day_date); end if;
 update leave_requests set status='completed',holds_balance=false where id=r.id returning * into r;
 perform private.record_event(r,'completed');
 end loop;
end $$;
revoke all on function private.run_day(date) from public,anon,authenticated;
create table private.job_clock(id boolean primary key default true check(id),last_day date not null);
insert into private.job_clock values(true,(now() at time zone 'Africa/Cairo')::date-1);
create function private.catch_up() returns void language plpgsql security definer set search_path='' as $$
declare dt date; today date:=(now() at time zone 'Africa/Cairo')::date;begin
 select last_day+1 into dt from private.job_clock where id for update;
 while dt<=today loop perform private.run_day(dt); update private.job_clock set last_day=dt where id;dt:=dt+1;end loop;
end $$;
revoke all on function private.catch_up() from public,anon,authenticated;
create extension if not exists pg_cron;
select cron.schedule('retac-hr-maintenance','15 * * * *','select private.catch_up()');
