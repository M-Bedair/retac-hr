import { before, after, test } from "node:test";
import assert from "node:assert/strict";
import { readFile, readdir } from "node:fs/promises";
import { PGlite } from "@electric-sql/pglite";
import { randomUUID } from "node:crypto";
const native = process.env.RETAC_NATIVE_TEST === "1";
let server, client;
const db = native
  ? {
      exec: (q) => client.query(q),
      query: (q, p) => client.query(q, p),
      close: async () => {
        await client?.end();
        await server?.stop();
      },
    }
  : new PGlite();
const id = Object.fromEntries(
  [
    "admin",
    "staff",
    "manager",
    "hr",
    "other",
    "outsider",
    "dept",
    "remote",
    "emp",
    "boss",
    "away",
    "type",
    "policy",
    "version",
    "workflow",
    "request",
  ].map((k) => [k, randomUUID()]),
);
const exec = (s) => db.exec(s);
const scalar = async (s, p = []) =>
  Object.values((await db.query(s, p)).rows[0])[0];
async function login(user) {
  await exec("reset role");
  await db.query("select set_config('request.jwt.claim.sub',$1,false)", [
    id[user] || "",
  ]);
  await exec("set role authenticated");
}
async function owner() {
  await exec("reset role");
}
const save = (key, days = 1, half = false, offset = 10, revision = 0) =>
  db.query(
    "select save_request($1,$2,current_date+$3::int,current_date+$3::int+$4::int-1,$5,'Family visit',null,null,true,$6)",
    [key, id.type, offset, days, half, revision],
  );
const act = (key, step, action, comment = "Reviewed") =>
  db.query("select act_request($1,1,$2,$3,$4)", [key, step, action, comment]);
before(async () => {
  if (native) {
    const { default: EmbeddedPostgres } = await import("embedded-postgres");
    const pg = (await import("pg")).default;
    pg.types.setTypeParser(20, Number);
    const { mkdtemp } = await import("node:fs/promises");
    const dir = await mkdtemp("/tmp/retac-postgres-");
    server = new EmbeddedPostgres({
      databaseDir: dir + "/data",
      port: 54637,
      user: "postgres",
      password: randomUUID(),
      persistent: false,
      postgresFlags: ["-k", dir, "-c", "listen_addresses=127.0.0.1"],
      onLog: () => {},
      onError: (msg) => process.stderr.write(String(msg)),
    });
    await server.initialise();
    await server.start();
    client = server.getPgClient();
    await client.connect();
  }
  await exec(`create role anon; create role authenticated;create schema auth;create schema storage;create table auth.users(id uuid primary key,email text);
 create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
 grant usage on schema auth to authenticated;create table storage.objects(bucket_id text,name text);alter table storage.objects enable row level security;create table storage.buckets(id text primary key,name text,public boolean,file_size_limit bigint,allowed_mime_types text[]);`);
  for (const file of (await readdir("supabase/migrations")).sort()) {
    const sql = await readFile("supabase/migrations/" + file, "utf8");
    await exec(sql.split("create extension if not exists pg_cron;")[0]);
  }
  for (const u of ["admin", "staff", "manager", "hr", "other", "outsider"])
    await db.query("insert into auth.users values($1)", [id[u]]);
  await exec(`update user_profiles set role='ADMIN' where id='${id.admin}';update user_profiles set role='DEPARTMENT_MANAGER' where id='${id.manager}';update user_profiles set role='HR_MANAGER' where id='${id.hr}';
 insert into departments(id,name_ar,name_en) values('${id.dept}','استقبال','Reception'),('${id.remote}','الأمن','Security');
 insert into employees(id,employee_code,name_ar,name_en,department_id,hire_date,user_id) values('${id.emp}','R01','مها','Maha','${id.dept}',current_date-360,'${id.staff}'),('${id.boss}','R02','علي','Ali','${id.dept}',current_date-360,'${id.manager}'),('${id.away}','S01','هالة','Hala','${id.remote}',current_date-360,'${id.other}');
 update departments set manager_id='${id.boss}' where id='${id.dept}';
 insert into leave_types(id,name_ar,name_en,category) values('${id.type}','اختبار','Test','test');
 insert into leave_policies(id,name_ar,name_en,leave_type_id) values('${id.policy}','اختبار','Test','${id.type}');
 insert into leave_policy_versions(id,policy_id,effective_date,method,rate,accrual_start) values('${id.version}','${id.policy}',current_date-360,'monthly',2,current_date-360);
 insert into employee_leave_policies(employee_id,policy_id,starts_on) values('${id.emp}','${id.policy}',current_date-360);
 insert into approval_workflows(id,name_ar,name_en,priority) values('${id.workflow}','تسلسل','Sequential',1);
 insert into approval_steps(workflow_id,position,required_role) values('${id.workflow}',1,'DEPARTMENT_MANAGER'),('${id.workflow}',2,'HR_MANAGER');`);
});
after(() => db.close());
test("RLS enforces employee, department, HR and anonymous scopes", async () => {
  await login("staff");
  assert.equal(await scalar("select count(*) from employees"), 1);
  await assert.rejects(
    exec("update user_profiles set role='ADMIN' returning 1").then(async () =>
      assert.equal(await scalar("select private.role_now()"), "ADMIN"),
    ),
  );
  await assert.rejects(
    exec(
      "insert into leave_transactions(employee_id,category,kind,op_key) values(gen_random_uuid(),'annual','opening','x')",
    ),
  );
  await login("manager");
  assert.equal(await scalar("select count(*) from employees"), 2);
  await login("hr");
  assert.equal(await scalar("select count(*) from employees"), 3);
  await exec("reset role;set role anon");
  await assert.rejects(exec("select * from leave_requests"));
});
test("duplicate employee codes and historical deletions are blocked", async () => {
  await login("hr");
  await assert.rejects(
    exec(
      `insert into employees(employee_code,name_ar,name_en,department_id,hire_date) values('R01','مها','Maha','${id.dept}',current_date)`,
    ),
  );
  await assert.rejects(exec(`delete from employees where id='${id.emp}'`));
});
test("opening credits are idempotent, submission reserves once, approval is ordered", async () => {
  await login("hr");
  const op = randomUUID(),
    sql = "select adjust_balance($1,$2,$3,'opening',10,'Opening import')";
  await db.query(sql, [op, id.emp, id.type]);
  await db.query(sql, [op, id.emp, id.type]);
  await login("staff");
  await save(id.request, 2);
  await save(id.request, 2);
  assert.equal(Number(await scalar("select available from leave_balances")), 8);
  await assert.rejects(save(randomUUID(), 1));
  await assert.rejects(save(randomUUID(), 12, false, 30));
  await assert.rejects(save(randomUUID(), 2, true, 32));
  await login("hr");
  await assert.rejects(act(id.request, 2, "approve"));
  await login("manager");
  await act(id.request, 1, "approve");
  await assert.rejects(act(id.request, 1, "approve"));
  await login("hr");
  await act(id.request, 2, "approve");
  assert.equal(
    await scalar("select status from leave_requests where id=$1", [id.request]),
    "approved",
  );
  await owner();
  await db.query(
    "update leave_requests set start_date=current_date-3,end_date=current_date-2 where id=$1",
    [id.request],
  );
  await exec(
    "select private.run_day(current_date);select private.run_day(current_date)",
  );
  assert.equal(
    Number(
      await scalar("select used from leave_balances where category='test'"),
    ),
    2,
  );
  assert.equal(
    Number(
      await scalar(
        "select available from leave_balances where category='test'",
      ),
    ),
    8,
  );
  await assert.rejects(exec("update leave_transactions set credit=999"));
});
test("half days, cancellation, correction, rejection and insufficient balance", async () => {
  await login("staff");
  const key = randomUUID();
  await save(key, 1, true, 20);
  assert.equal(
    Number(await scalar("select reserved from leave_balances")),
    0.5,
  );
  await act(key, null, "cancel");
  await assert.rejects(act(key, null, "cancel"));
  assert.equal(Number(await scalar("select reserved from leave_balances")), 0);
  const correction = randomUUID();
  await save(correction, 1, false, 21);
  await login("manager");
  await assert.rejects(act(correction, 1, "return", ""));
  await act(correction, 1, "return");
  await login("staff");
  assert.equal(
    await scalar("select status from leave_requests where id=$1", [correction]),
    "draft",
  );
  await assert.rejects(save(correction, 1, false, 21));
  await save(correction, 1, false, 21, 1);
  await login("manager");
  await db.query("select act_request($1,2,1,'reject','Staff coverage')", [
    correction,
  ]);
  assert.equal(Number(await scalar("select reserved from leave_balances")), 0);
});
test("effective version excludes weekly rest and public holidays and preserves history", async () => {
  await owner();
  await exec(
    `insert into leave_policy_versions(policy_id,effective_date,method,rate,accrual_start,rest_days,calculation) values('${id.policy}',current_date+30,'monthly',2,current_date,array[extract(dow from current_date+30)::int],'working');insert into holidays(name_ar,name_en,holiday_date) values('عطلة','Holiday',current_date+31)`,
  );
  await login("staff");
  const key = randomUUID();
  await save(key, 3, false, 30);
  assert.equal(
    Number(await scalar("select days from leave_requests where id=$1", [key])),
    1,
  );
  assert.equal(
    await scalar("select version_id from leave_requests where id=$1", [
      id.request,
    ]),
    id.version,
  );
  await assert.rejects(save(randomUUID(), 1, true, 30));
});
test("scheduled monthly and annual credits are each posted once", async () => {
  await owner();
  await exec(
    "select private.run_day(date_trunc('month',current_date)::date);select private.run_day(date_trunc('month',current_date)::date)",
  );
  assert.equal(
    Number(
      await scalar(
        "select sum(credit) from leave_transactions where kind='monthly'",
      ),
    ),
    2,
  );
  await exec(
    `insert into leave_policy_versions(policy_id,effective_date,method,rate,accrual_start) values('${id.policy}',current_date,'annual',20,current_date);select private.run_day(current_date)`,
  );
  assert.equal(
    await scalar("select count(*) from leave_transactions where kind='annual'"),
    0,
  );
  await exec(
    `insert into employee_leave_policies(employee_id,policy_id,starts_on) values('${id.away}','${id.policy}',current_date);select private.run_day(current_date);select private.run_day(current_date)`,
  );
  assert.equal(
    Number(
      await scalar(
        "select sum(credit) from leave_transactions where kind='annual'",
      ),
    ),
    20,
  );
});

test(
  "two simultaneous submissions serialize against the same balance and dates",
  { skip: !native },
  async () => {
    await owner();
    const a = server.getPgClient(),
      b = server.getPgClient();
    await Promise.all([a.connect(), b.connect()]);
    try {
      for (const c of [a, b]) {
        await c.query("select set_config('request.jwt.claim.sub',$1,false)", [
          id.staff,
        ]);
        await c.query("set role authenticated");
      }
      const results = await Promise.allSettled(
        [a, b].map((c) =>
          c.query(
            "select save_request($1,$2,current_date+25,current_date+25,false,'Concurrent',null,null,true)",
            [randomUUID(), id.type],
          ),
        ),
      );
      assert.equal(results.filter((r) => r.status === "fulfilled").length, 1);
      assert.match(
        results.find((r) => r.status === "rejected").reason.message,
        /Overlapping/,
      );
    } finally {
      await Promise.all([a.end(), b.end()]);
    }
  },
);
test("approval-time reservation, immutable daily snapshot, notifications and release", async () => {
  await owner();
  await exec(
    `insert into leave_policy_versions(policy_id,effective_date,method,rate,accrual_start,reserve_pending) values('${id.policy}',current_date+50,'monthly',2,current_date,false)`,
  );
  await login("staff");
  const key = randomUUID();
  await save(key, 1, false, 52);
  const before = Number(await scalar("select reserved from leave_balances"));
  assert.equal(
    await scalar(
      "select count(*) from leave_transactions where request_id=$1",
      [key],
    ),
    0,
  );
  await login("manager");
  await act(key, 1, "approve");
  await login("hr");
  await act(key, 2, "approve");
  assert.equal(
    await scalar(
      "select count(*) from leave_transactions where request_id=$1 and kind='reserve'",
      [key],
    ),
    1,
  );
  await login("staff");
  await act(key, null, "cancel");
  assert.equal(
    Number(await scalar("select reserved from leave_balances")),
    before,
  );
  assert.ok(
    Number(
      await scalar("select count(*) from notifications where request_id=$1", [
        key,
      ]),
    ) >= 3,
  );
  await exec("update notifications set is_read=true");
  await login("other");
  assert.equal(
    await scalar("select count(*) from notifications where request_id=$1", [
      key,
    ]),
    0,
  );
});
test("carry forward cap and scheduler replay are idempotent", async () => {
  await owner();
  const emp = randomUUID(),
    policy = randomUUID(),
    type = randomUUID();
  const start = "(date_trunc('year',current_date)::date-10)";
  await exec(`insert into employees(id,employee_code,name_ar,name_en,department_id,hire_date) values('${emp}','CF','اختبار','Carry','${id.dept}',${start});
 insert into leave_types(id,name_ar,name_en,category) values('${type}','ترحيل','Carry test','carry-test');
 insert into leave_policies(id,name_ar,name_en,leave_type_id) values('${policy}','ترحيل','Carry','${type}');
 insert into leave_policy_versions(policy_id,effective_date,method,rate,carry_limit,accrual_start) values('${policy}',${start},'annual',12,3,${start});
 insert into employee_leave_policies(employee_id,policy_id,starts_on) values('${emp}','${policy}',${start});
 insert into leave_transactions(employee_id,category,kind,credit,op_key,effective_date) values('${emp}','carry-test','opening',8,'test-carry-source',${start});
 select private.run_day(date_trunc('year',current_date)::date);select private.run_day(date_trunc('year',current_date)::date);`);
  assert.equal(
    Number(
      await scalar(
        "select available from leave_balances where employee_id=$1",
        [emp],
      ),
    ),
    15,
  );
});
test("Storage objects are private to owner and authorized request readers", async () => {
  await owner();
  await exec(
    "grant usage on schema storage to authenticated;grant select,insert on storage.objects to authenticated",
  );
  const req = randomUUID(),
    path = id.staff + "/" + req + "/medical.pdf";
  await login("other");
  await assert.rejects(
    db.query("insert into storage.objects values('leave-documents',$1)", [
      path,
    ]),
  );
  await login("staff");
  await db.query("insert into storage.objects values('leave-documents',$1)", [
    path,
  ]);
  await db.query(
    "select save_request($1,$2,current_date+72,current_date+72,false,'Hospital',null,$3,true)",
    [req, id.type, path],
  );
  await login("manager");
  assert.equal(
    await scalar("select count(*) from storage.objects where name=$1", [path]),
    1,
  );
  await login("other");
  assert.equal(
    await scalar("select count(*) from storage.objects where name=$1", [path]),
    0,
  );
});
