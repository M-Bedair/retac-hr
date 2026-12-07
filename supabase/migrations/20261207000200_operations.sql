create function public.save_request(p_id uuid,p_type uuid,p_start date,p_end date,p_half boolean,p_reason text,p_notes text,p_attachment text,p_submit boolean,p_expected_revision integer default 0)
returns uuid language plpgsql security definer set search_path=public,pg_temp as $$
declare e employees; t leave_types; v leave_policy_versions; r leave_requests; w uuid; step approval_steps; people uuid[]; amount numeric; method text; balance numeric; charge_dates date[];
begin
 select * into strict e from employees where user_id=auth.uid() and status='active' for update;
 if private.role_now() is null then raise exception 'Account disabled'; end if;
 perform pg_advisory_xact_lock(hashtextextended(p_id::text,0));
 select * into r from leave_requests where id=p_id for update;
 if found then
 if r.employee_id<>e.id then raise exception 'Access denied'; end if;
 if r.status<>'draft' then
 if p_submit and r.leave_type_id=p_type and r.start_date=p_start and r.end_date=p_end and r.half_day=p_half and r.reason=p_reason and r.notes is not distinct from p_notes and r.attachment is not distinct from p_attachment then return r.id; end if;
 raise exception 'Request is locked'; end if;
 if r.revision is distinct from p_expected_revision then raise exception 'Request changed'; end if;
 end if;
 if p_end<p_start or (p_half and p_end<>p_start) or nullif(trim(p_reason),'') is null then raise exception 'Invalid request'; end if;
 select * into strict t from leave_types where id=p_type and active;
 if p_attachment is not null and (split_part(p_attachment,'/',1)<>auth.uid()::text or split_part(p_attachment,'/',2)<>p_id::text or not exists(select 1 from storage.objects where bucket_id='leave-documents' and name=p_attachment)) then raise exception 'Invalid attachment'; end if;
 insert into leave_requests(id,employee_id,department_id,leave_type_id,start_date,end_date,half_day,reason,notes,attachment,status) values(p_id,e.id,e.department_id,t.id,p_start,p_end,p_half,p_reason,p_notes,p_attachment,'draft')
 on conflict(id) do update set leave_type_id=excluded.leave_type_id,start_date=p_start,end_date=p_end,half_day=p_half,reason=p_reason,notes=p_notes,attachment=p_attachment,department_id=e.department_id
 returning * into r;
 if not p_submit then perform private.record_event(r,'draft'); return r.id; end if;
 if p_start<current_date+t.notice_days or p_start<e.hire_date then raise exception 'Notice or hire date restriction'; end if;
 if t.attachment_required and p_attachment is null then raise exception 'Attachment required'; end if;
 if exists(select 1 from leave_requests where employee_id=e.id and status in ('pending','in_review','approved','completed') and start_date<=p_end and end_date>=p_start) then raise exception 'Overlapping leave'; end if;
 v:=private.resolve_policy(e.id,t.id,p_start);
 if v.id is null or (private.resolve_policy(e.id,t.id,p_end)).id is distinct from v.id then raise exception 'One effective policy version must cover the request'; end if;
 method:=coalesce(v.calculation,t.calculation);
 select array_agg(p_start+i order by i) into charge_dates from generate_series(0,p_end-p_start) i where method='calendar' or (not extract(dow from p_start+i)::integer=any(v.rest_days) and not exists(select 1 from holidays where holiday_date=p_start+i));
 amount:=coalesce(cardinality(charge_dates),0);
 if p_half then amount:=amount/2; end if;
 if amount<=0 or amount>t.max_days then raise exception 'Invalid leave duration'; end if;
 if t.deducts then
 select coalesce(sum(credit-reserved-used),0) into balance from leave_transactions where employee_id=e.id and category=t.category;
 if balance<amount then raise exception 'Insufficient available balance'; end if;
 if v.reserve_pending or not t.approval_required then
 insert into leave_transactions(employee_id,category,kind,reserved,request_id,version_id,op_key) values(e.id,t.category,'reserve',amount,r.id,v.id,r.id||':reserve:'||(r.revision+1));
 end if;
 end if;
 update leave_requests set version_id=v.id,holds_balance=t.deducts and (v.reserve_pending or not t.approval_required),days=amount,category=case when t.deducts then t.category end,revision=revision+1,status='approved' where id=r.id returning * into r;
 insert into request_days(request_id,revision,leave_date,days)
 select r.id,r.revision,dt,case when p_half then 0.5 else 1 end from unnest(charge_dates) dt;
 if t.approval_required then
 select id into strict w from approval_workflows where active and (department_id is null or department_id=e.department_id) and (leave_type_id is null or leave_type_id=t.id) and min_days<=amount order by priority desc limit 1;
 if not exists(select 1 from approval_steps where workflow_id=w) then raise exception 'Workflow has no steps'; end if;
 for step in select * from approval_steps where workflow_id=w order by position loop
 select array_agg(p.id) into people from user_profiles p left join employees m on m.user_id=p.id where p.enabled and (m.id is null or m.status='active') and p.id<>auth.uid() and (p.id=step.approver_id or (p.role=step.required_role and (p.role<>'DEPARTMENT_MANAGER' or m.id=(select manager_id from departments where id=e.department_id))));
 if people is null and not step.optional then raise exception 'Mandatory approver unavailable'; end if;
 if people is not null then insert into request_steps(request_id,revision,position,required_role,approvers,optional) values(r.id,r.revision,step.position,step.required_role,people,step.optional); end if;
 end loop;
 if exists(select 1 from request_steps where request_id=r.id and revision=r.revision) then update leave_requests set status='pending' where id=r.id returning * into r; end if;
 end if;
 if r.status='approved' and not r.holds_balance and r.category is not null then
 insert into leave_transactions(employee_id,category,kind,reserved,request_id,version_id,op_key) values(e.id,r.category,'reserve',r.days,r.id,r.version_id,r.id||':reserve:'||r.revision);
 update leave_requests set holds_balance=true where id=r.id returning * into r;end if;
 perform private.record_event(r,'submitted');
 if r.status='approved' then perform private.record_event(r,'approved'); end if;
 return r.id;
end $$;
create function public.act_request(p_id uuid,p_revision integer,p_position integer,p_action text,p_comment text default null) returns void language plpgsql security definer set search_path=public,pg_temp as $$
declare r leave_requests; e employees; s request_steps; new_status text;
begin
 if private.role_now() is null then raise exception 'Access denied'; end if;
 select emp.* into strict e from employees emp join leave_requests req on req.employee_id=emp.id where req.id=p_id for update of emp;
 select * into strict r from leave_requests where id=p_id for update;
 if r.revision<>p_revision then raise exception 'Request changed'; end if;
 if p_action='cancel' then
 if (auth.uid() is distinct from e.user_id and not private.hr()) or r.status not in ('draft','pending','in_review','approved') or (r.status='approved' and r.start_date<=current_date) then raise exception 'Cancellation unavailable'; end if; new_status:='cancelled';
 else
 if r.status not in ('pending','in_review') then raise exception 'Request closed'; end if;
 select * into strict s from request_steps where request_id=p_id and revision=r.revision and not decided order by position limit 1;
 if (s.required_role is not null and private.role_now()<>s.required_role) or (s.required_role='DEPARTMENT_MANAGER' and not exists(select 1 from departments d join employees m on m.id=d.manager_id where d.id=r.department_id and m.user_id=auth.uid())) or s.position is distinct from p_position or not auth.uid()=any(s.approvers) or auth.uid()=e.user_id then raise exception 'Approval unavailable'; end if;
 if p_action in ('reject','return') and nullif(trim(p_comment),'') is null then raise exception 'Comment required'; end if;
 if p_action='reject' then new_status:='rejected';
 elsif p_action='return' then new_status:='draft';
 elsif p_action='approve' or (p_action='skip' and s.optional) then
 update request_steps set decided=true where id=s.id;
 new_status:=case when exists(select 1 from request_steps where request_id=p_id and revision=r.revision and not decided) then 'in_review' else 'approved' end;
 else raise exception 'Invalid decision'; end if;
 end if;
 if new_status in ('draft','cancelled','rejected') and r.holds_balance then
 insert into leave_transactions(employee_id,category,kind,reserved,request_id,version_id,op_key) values(e.id,r.category,'release',-r.days,r.id,r.version_id,r.id||':release:'||r.revision);
 end if;
 if new_status='approved' and r.category is not null and not r.holds_balance then
 if (select coalesce(sum(credit-used-reserved),0) from leave_transactions where employee_id=e.id and category=r.category)<r.days then raise exception 'Insufficient available balance';end if;
 insert into leave_transactions(employee_id,category,kind,reserved,request_id,version_id,op_key) values(e.id,r.category,'reserve',r.days,r.id,r.version_id,r.id||':reserve:'||r.revision);end if;
 update leave_requests set status=new_status,holds_balance=case when new_status='approved' then category is not null when new_status='in_review' then holds_balance else false end where id=p_id returning * into r;
 perform private.record_event(r,case when p_action='return' then 'returned' else new_status end,p_comment);
end $$;
create function public.adjust_balance(p_id uuid,p_employee uuid,p_type uuid,p_kind text,p_amount numeric,p_reason text) returns void language plpgsql security definer set search_path=public,pg_temp as $$
declare cat text; recipient uuid; prev leave_transactions;
begin
 if not private.hr() or p_kind not in ('opening','adjustment') or nullif(trim(p_reason),'') is null or p_amount=0 or round(p_amount,2)<>p_amount then raise exception 'Invalid adjustment'; end if;
 select user_id into strict recipient from employees where id=p_employee for update;
 select category into strict cat from leave_types where id=p_type;
 select * into prev from leave_transactions where op_key='manual:'||p_id;
 if found then
 if prev.employee_id=p_employee and prev.category=cat and prev.credit=p_amount and prev.kind=p_kind and prev.reason=p_reason then return; end if; raise exception 'Conflicting operation key'; end if;
 if (select coalesce(sum(credit-used-reserved),0)+p_amount from leave_transactions where employee_id=p_employee and category=cat)<0 then raise exception 'Adjustment exceeds available balance'; end if;
 insert into leave_transactions(employee_id,category,kind,credit,reason,op_key) values(p_employee,cat,p_kind,p_amount,p_reason,'manual:'||p_id);
 if recipient is not null then insert into notifications(user_id,event) values(recipient,'adjustment'); end if;
end $$;
