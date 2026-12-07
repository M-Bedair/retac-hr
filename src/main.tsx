import { createRoot } from "react-dom/client";
import { useEffect, useState } from "react";
import type { Session } from "@supabase/supabase-js";
import {
  Eye,
  EyeOff,
  Languages,
  Hotel,
  LockKeyhole,
  Mail,
  ArrowLeft,
  ArrowRight,
} from "lucide-react";
import { api, db } from "./lib/db";
import { Workspace } from "./Workspace";
import "./styles.css";
function App() {
  const [lang, setLang] = useState(
      localStorage.getItem("retac-language") || "ar",
    ),
    [session, setSession] = useState<Session | null>(null),
    [loading, setLoading] = useState(!!db),
    [error, setError] = useState(""),
    [show, setShow] = useState(false),
    [busy, setBusy] = useState(false);
  const [setPassword, needPassword] = useState(
    /type=(invite|recovery)/.test(window.location.hash),
  );
  const ar = lang === "ar",
    t = (a: string, e: string) => (ar ? a : e);
  useEffect(() => {
    document.documentElement.dir = ar ? "rtl" : "ltr";
    document.documentElement.lang = ar ? "ar" : "en";
    localStorage.setItem("retac-language", lang);
  }, [ar, lang]);
  useEffect(() => {
    if (!db) return;
    const { data } = db.auth.onAuthStateChange((_event, s) => {
      setSession(s);
      setLoading(false);
    });
    return () => data.subscription.unsubscribe();
  }, []);
  const toggle = () => setLang(ar ? "en" : "ar");
  if (loading)
    return (
      <div className="loading">
        {t("جارٍ تحميل الجلسة…", "Loading session…")}
      </div>
    );
  if (session && setPassword)
    return (
      <main className="loginSide">
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            const password = String(
              new FormData(e.currentTarget).get("password"),
            );
            setBusy(true);
            const { error } = await api().auth.updateUser({ password });
            setBusy(false);
            if (error) setError(error.message);
            else needPassword(false);
          }}
        >
          <h2>{t("تعيين كلمة المرور", "Set your password")}</h2>
          <label>
            {t("كلمة المرور الجديدة", "New password")}
            <input
              required
              minLength={10}
              name="password"
              type="password"
              autoComplete="new-password"
            />
          </label>
          {error && <p role="alert">{error}</p>}
          <button disabled={busy} className="primary">
            {t("حفظ", "Save")}
          </button>
        </form>
      </main>
    );
  if (session)
    return (
      <Workspace
        key={session.user.id}
        uid={session.user.id}
        t={t}
        toggle={toggle}
      />
    );
  return (
    <main className="login">
      <section className="hero">
        <div className="brand" dir="ltr">
          <Hotel /> RETAC <em>HR</em>
        </div>
        <div className="heroText">
          <div className="goldline" />
          <small>RETAC EL ARISH HOTEL</small>
          <h1>{t("شؤون الموظفين", "Human resources")}</h1>
          <p>
            {t("إدارة الإجازات والأرصدة", "Leave and entitlement management")}
          </p>
        </div>
      </section>
      <section className="loginSide">
        <button className="language" onClick={toggle}>
          <Languages size={17} />
          {t("English", "العربية")}
        </button>
        <form
          onSubmit={async (ev) => {
            ev.preventDefault();
            setBusy(true);
            setError("");
            try {
              const f = new FormData(ev.currentTarget);
              const { error } = await api().auth.signInWithPassword({
                email: String(f.get("email")).trim(),
                password: String(f.get("password")),
              });
              if (error) throw error;
            } catch (err) {
              setError((err as Error).message);
            } finally {
              setBusy(false);
            }
          }}
        >
          <div className="goldline" />
          <h2>{t("تسجيل الدخول", "Welcome back")}</h2>
          <p>
            {t(
              "ادخل بحسابك في فندق ريتاك العريش.",
              "Sign in with your RETAC El Arish Hotel account.",
            )}
          </p>
          <label>
            {t("البريد الإلكتروني", "Email address")}
            <span className="inputIcon">
              <Mail />
              <input
                type="email"
                name="email"
                dir="ltr"
                autoComplete="username"
                required
              />
            </span>
          </label>
          <label>
            {t("كلمة المرور", "Password")}
            <span className="inputIcon">
              <LockKeyhole />
              <input
                type={show ? "text" : "password"}
                name="password"
                autoComplete="current-password"
                required
              />
              <button
                type="button"
                onClick={() => setShow(!show)}
                aria-label={t(
                  "إظهار أو إخفاء كلمة المرور",
                  "Toggle password visibility",
                )}
              >
                {show ? <EyeOff /> : <Eye />}
              </button>
            </span>
          </label>
          {!db && (
            <p role="status" className="notice">
              {t(
                "يلزم ربط التطبيق بمشروع Supabase لتفعيل تسجيل الدخول.",
                "Connect the Supabase project to enable sign-in.",
              )}
            </p>
          )}
          {error && <p role="alert">{error}</p>}
          <button className="primary signIn" disabled={busy || !db}>
            {busy
              ? t("جارٍ الدخول…", "Signing in…")
              : t("تسجيل الدخول", "Sign in")}
            {ar ? <ArrowLeft /> : <ArrowRight />}
          </button>
        </form>
        <small className="loginFooter">
          RETAC El Arish Hotel · {t("الموارد البشرية", "Human Resources")}
        </small>
      </section>
    </main>
  );
}
createRoot(document.getElementById("root")!).render(<App />);
