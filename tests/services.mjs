// Real Auth + PostgREST integration. Both service binaries must be installed locally.
import assert from "node:assert/strict";
import path from "node:path";
import { mkdtemp, readFile, readdir } from "node:fs/promises";
import { spawn } from "node:child_process";
import { randomUUID, randomBytes, createHmac } from "node:crypto";
import { setTimeout as pause } from "node:timers/promises";
import EmbeddedPostgres from "embedded-postgres";
const bin = process.env.RETAC_TEST_BIN;
if (!bin)
  throw Error(
    "Set RETAC_TEST_BIN to the directory containing auth, migrations/ and postgrest",
  );
const tmp = await mkdtemp("/tmp/retac-services-test-"),
  password = randomUUID(),
  secret = randomBytes(40).toString("hex");
const pg = new EmbeddedPostgres({
  databaseDir: tmp + "/data",
  port: 54638,
  user: "postgres",
  password,
  persistent: false,
  postgresFlags: ["-k", tmp, "-c", "listen_addresses=127.0.0.1"],
  onLog: () => {},
});
const pgUrl = "postgres://postgres:" + password + "@127.0.0.1:54638/postgres";
const auth = "http://127.0.0.1:54639",
  rest = "http://127.0.0.1:54640",
  children = [];
let sql, web, browser;
function start(name, env) {
  const proc = spawn(path.resolve(bin, name), [], {
    cwd: bin,
    env: { ...process.env, ...env },
    stdio: ["ignore", "pipe", "pipe"],
  });
  let log = "";
  const append = (x) => {
    log = (log + x).slice(-5000);
  };
  proc.stdout.on("data", append);
  proc.stderr.on("data", append);
  children.push(proc);
  return {
    proc,
    log: () =>
      log.replaceAll(secret, "[redacted]").replaceAll(password, "[redacted]"),
  };
}
async function ready(url, s) {
  for (let i = 0; i < 100; i++) {
    if (s.proc.exitCode !== null) throw Error(s.log());
    try {
      if ((await fetch(url)).ok) return;
    } catch {}
    await pause(100);
  }
  throw Error(s.log());
}
function adminToken() {
  const enc = (x) => Buffer.from(JSON.stringify(x)).toString("base64url");
  const body =
    enc({ alg: "HS256", typ: "JWT" }) +
    "." +
    enc({ role: "service_role", exp: Math.floor(Date.now() / 1000) + 300 });
  return (
    body + "." + createHmac("sha256", secret).update(body).digest("base64url")
  );
}
async function call(url, method, body, token) {
  return fetch(url, {
    method,
    headers: {
      "Content-Type": "application/json",
      ...(token ? { Authorization: "Bearer " + token } : {}),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
}
try {
  await pg.initialise();
  await pg.start();
  sql = pg.getPgClient();
  await sql.connect();
  await sql.query(
    "create role anon;create role authenticated;create role service_role;create schema auth;create schema storage;create table storage.objects(bucket_id text,name text);alter table storage.objects enable row level security;create table storage.buckets(id text primary key,name text,public boolean,file_size_limit bigint,allowed_mime_types text[])",
  );
  const s = start("auth", {
    GOTRUE_API_HOST: "127.0.0.1",
    GOTRUE_API_PORT: "54639",
    API_EXTERNAL_URL: auth,
    GOTRUE_DB_DRIVER: "postgres",
    GOTRUE_DB_DATABASE_URL: pgUrl + "?options=-csearch_path%3Dauth",
    GOTRUE_DB_NAMESPACE: "auth",
    GOTRUE_SITE_URL: auth,
    GOTRUE_JWT_SECRET: secret,
    GOTRUE_JWT_DEFAULT_GROUP_NAME: "authenticated",
    GOTRUE_JWT_AUD: "authenticated",
    GOTRUE_JWT_ADMIN_ROLES: "service_role",
    GOTRUE_DISABLE_SIGNUP: "true",
    GOTRUE_EXTERNAL_EMAIL_ENABLED: "true",
  });
  await ready(auth + "/health", s);
  for (const filename of (await readdir("supabase/migrations")).sort())
    await sql.query(
      (await readFile("supabase/migrations/" + filename, "utf8")).split(
        "create extension if not exists pg_cron;",
      )[0],
    );
  await sql.query("grant usage on schema auth to authenticated");
  const gateway = start("postgrest", {
    PGRST_DB_URI: pgUrl,
    PGRST_DB_SCHEMAS: "public",
    PGRST_DB_ANON_ROLE: "anon",
    PGRST_JWT_SECRET: secret,
    PGRST_SERVER_HOST: "127.0.0.1",
    PGRST_SERVER_PORT: "54640",
  });
  await ready(rest + "/", gateway);
  const email = "retac-test@example.test",
    pw = randomUUID();
  const created = await call(
    auth + "/admin/users",
    "POST",
    { email, password: pw, email_confirm: true },
    adminToken(),
  );
  assert.equal(
    created.status,
    200,
    created.status === 200 ? "" : await created.text(),
  );
  const user = await created.json();
  await sql.query("update public.user_profiles set role='ADMIN' where id=$1", [
    user.id,
  ]);
  assert.ok(
    !(
      await call(auth + "/token?grant_type=password", "POST", {
        email,
        password: "incorrect",
      })
    ).ok,
  );
  const session = await call(auth + "/token?grant_type=password", "POST", {
    email,
    password: pw,
  });
  assert.equal(session.status, 200);
  const { access_token } = await session.json();
  const profile = await call(
    rest + "/user_profiles?select=id,email,role",
    "GET",
    undefined,
    access_token,
  );
  assert.equal(profile.status, 200, profile.ok ? "" : await profile.text());
  assert.deepEqual(await profile.json(), [
    { id: user.id, email, role: "ADMIN" },
  ]);
  assert.equal((await call(rest + "/user_profiles", "GET")).ok, false);
  const department = await call(
    rest + "/departments",
    "POST",
    { name_en: "Reception", name_ar: "الاستقبال" },
    access_token,
  );
  assert.equal(department.status, 201);
  assert.equal(
    (await call(auth + "/logout", "POST", undefined, access_token)).status,
    204,
  );
  const { createServer } = await import("vite");
  web = await createServer({
    logLevel: "error",
    define: {
      "import.meta.env.VITE_SUPABASE_URL": JSON.stringify(
        "http://127.0.0.1:54641",
      ),
      "import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY":
        JSON.stringify("local-test"),
    },
    server: {
      host: "127.0.0.1",
      port: 54641,
      strictPort: true,
      proxy: {
        "/auth/v1": { target: auth, rewrite: (p) => p.replace("/auth/v1", "") },
        "/rest/v1": { target: rest, rewrite: (p) => p.replace("/rest/v1", "") },
      },
    },
  });
  await web.listen();
  const { chromium } = await import("@playwright/test");
  browser = await chromium.launch({
    executablePath: process.env.CHROMIUM_PATH || "/usr/bin/chromium",
    args: ["--no-sandbox"],
  });
  const page = await browser.newPage({
    viewport: { width: 1440, height: 900 },
  });
  await page.goto("http://127.0.0.1:54641");
  await page.getByRole("button", { name: "English" }).click();
  await page.getByLabel("Email address").fill(email);
  await page.locator("input[name=password]").fill(pw);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await page.getByRole("heading", { name: "Dashboard", exact: true }).waitFor();
  await page.getByRole("button", { name: "Configuration" }).click();
  await page
    .locator("nav")
    .getByRole("button", { name: "Departments", exact: true })
    .click();
  await page.getByRole("button", { name: "Add", exact: true }).click();
  await page.getByLabel("Name ar").fill("خدمة الغرف");
  await page.getByLabel("Name en").fill("Room service");
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await page.getByRole("cell", { name: "Room service", exact: true }).waitFor();
  assert.equal(
    (
      await sql.query(
        "select count(*) from departments where name_en='Room service'",
      )
    ).rows[0].count,
    "1",
  );
  console.log(
    "PASS: browser sign-in with real Auth, live RLS dashboard, bilingual department creation and database readback.",
  );
  console.log(
    "PASS: real Auth admin provisioning, password denial, sign-in, JWT authorization, PostgREST RLS, department write and sign-out.",
  );
} finally {
  await browser?.close();
  await web?.close();
  for (const proc of children.reverse())
    if (proc.exitCode === null) proc.kill();
  await sql?.end();
  await pg.stop();
}
