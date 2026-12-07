import { useEffect, useRef, useState } from "react";
import {
  Hotel,
  LayoutDashboard,
  Users,
  Building2,
  CalendarDays,
  ClipboardList,
  CheckCheck,
  Wallet,
  Bell,
  ChartColumn,
  Settings2,
  Menu,
  Languages,
  LogOut,
  Plus,
  Upload,
  ChevronDown,
} from "lucide-react";
import { api, rows } from "./lib/db";
import {
  catalog,
  title,
  display,
  label,
  type Data,
  type Row,
  type Translate,
} from "./lib/catalog";
import { Records } from "./components/Records";
import { Form } from "./components/Form";
import { Dashboard } from "./modules/Dashboard";
import { Calendar } from "./modules/Calendar";
import { Reports } from "./modules/Reports";
import { importEmployees } from "./lib/workbook";
type Editor = {
  heading: string;
  keys: string[];
  initial?: Row;
  request?: boolean;
  save: (r: Row, file?: File, submit?: boolean) => Promise<void>;
};
const management = [
  "departments",
  "employees",
  "leave_types",
  "leave_policies",
  "leave_policy_versions",
  "employee_leave_policies",
  "holidays",
  "approval_workflows",
  "approval_steps",
  "user_profiles",
];
const icons: Record<string, typeof Hotel> = {
  dashboard: LayoutDashboard,
  employees: Users,
  departments: Building2,
  leave_requests: ClipboardList,
  approvals: CheckCheck,
  leave_balances: Wallet,
  calendar: CalendarDays,
  reports: ChartColumn,
  notifications: Bell,
};
export function Workspace({
  uid,
  t,
  toggle,
}: {
  uid: string;
  t: Translate;
  toggle: () => void;
}) {
  const [data, setData] = useState<Data>({}),
    [page, setPage] = useState("dashboard"),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(true),
    [fold, setFold] = useState(window.innerWidth < 760),
    [editor, setEditor] = useState<Editor>(),
    [detail, setDetail] = useState<Row>(),
    [notice, setNotice] = useState(""),
    [settings, setSettings] = useState(false);
  const refreshId = useRef(0);
  async function refresh() {
    const sequence = ++refreshId.current;
    const entries = await Promise.all(
      Object.keys(catalog).map(async (k) => [k, await rows(k)]),
    );
    if (sequence === refreshId.current) setData(Object.fromEntries(entries));
  }
  useEffect(() => {
    refresh()
      .catch((e) => setError(e.message))
      .finally(() => setBusy(false));
    const reload = () => {
      if (document.visibilityState === "visible")
        refresh().catch((e) => setError(e.message));
    };
    window.addEventListener("focus", reload);
    const timer = window.setInterval(reload, 60000);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener("focus", reload);
      refreshId.current++;
    };
  }, [uid]);
  const me = data.user_profiles?.find((r) => r.id === uid),
    role = String(me?.role),
    hr = ["ADMIN", "HR_MANAGER"].includes(role);
  const go = (key: string) => {
    setPage(key);
    setDetail(undefined);
    setNotice("");
    if (window.innerWidth < 760) setFold(true);
  };
  const pageName = (key: string) =>
    catalog[key]
      ? t(catalog[key][0], catalog[key][1])
      : {
          dashboard: t("لوحة المتابعة", "Dashboard"),
          approvals: t("صندوق الاعتماد", "Approvals"),
          calendar: t("تقويم الإجازات", "Leave calendar"),
          reports: t("التقارير", "Reports"),
        }[key] || key;
  const nav = [
    "dashboard",
    "employees",
    "leave_requests",
    "leave_balances",
    ...(role !== "EMPLOYEE" ? ["approvals"] : []),
    "calendar",
    "notifications",
    ...(role !== "EMPLOYEE" ? ["reports"] : []),
  ];
  async function done() {
    await refresh();
    setNotice(t("تم الحفظ", "Saved"));
  }
  async function safe(fn: () => Promise<void>) {
    try {
      setError("");
      await fn();
    } catch (err) {
      setError((err as Error).message);
    }
  }
  function edit(table: string, r?: Row) {
    if (table === "user_profiles" && !r) {
      setEditor({
        heading: t("دعوة مستخدم", "Invite user"),
        keys: ["email"],
        save: async (v) => {
          const { error } = await api().functions.invoke("invite-user", {
            body: { email: v.email },
          });
          if (error) throw error;
          await done();
        },
      });
      return;
    }
    const c = catalog[table],
      keys = c[2]
        .split(" ")
        .filter(
          (k) =>
            !(r && k === "id") &&
            !(table === "user_profiles" && k === "email") &&
            !(table === "employees" && k === "user_id" && role !== "ADMIN"),
        );
    const initial: Row = r || {
      ...(
        {
          employees: { status: "active" },
          leave_types: {
            paid: true,
            deducts: true,
            approval_required: true,
            active: true,
            calculation: "calendar",
            notice_days: 0,
          },
          leave_policies: { active: true },
          leave_policy_versions: {
            carry_limit: 0,
            prorate: false,
            year_start_month: 1,
            reserve_pending: true,
            rest_days: [],
          },
          approval_workflows: { active: true, min_days: 0 },
          approval_steps: { optional: false },
          user_profiles: { enabled: true, role: "EMPLOYEE" },
        } as Record<string, Row>
      )[table],
    };
    setEditor({
      heading: pageName(table),
      keys,
      initial,
      save: async (v) => {
        if (
          r &&
          !window.confirm(t("تأكيد حفظ التعديلات؟", "Save these changes?"))
        )
          throw Error(t("أُلغي الحفظ", "Save cancelled"));
        const q = api().from(table);
        const res = await (r
          ? q.update(v).eq("id", r.id).select().single()
          : q.insert(v).select().single());
        if (res.error) throw res.error;
        await done();
      },
    });
  }
  function request(r?: Row) {
    const id = r?.id || crypto.randomUUID();
    setEditor({
      heading: t("طلب إجازة", "Leave request"),
      keys: [
        "leave_type_id",
        "start_date",
        "end_date",
        "half_day",
        "reason",
        "notes",
        "attachment",
      ],
      initial: r,
      request: true,
      save: async (v, file, submit) => {
        let attachment = r?.attachment || null;
        if (file) {
          const path = [uid, id, crypto.randomUUID()].join("/");
          const { error } = await api()
            .storage.from("leave-documents")
            .upload(path, file);
          if (error) throw error;
          attachment = path;
        }
        const { error } = await api().rpc("save_request", {
          p_id: id,
          p_type: v.leave_type_id ?? null,
          p_start: v.start_date ?? null,
          p_end: v.end_date ?? null,
          p_half: v.half_day || false,
          p_reason: v.reason || "",
          p_notes: v.notes || null,
          p_attachment: attachment,
          p_submit: submit,
          p_expected_revision: r?.revision || 0,
        });
        if (error) throw error;
        await done();
        setDetail(undefined);
      },
    });
  }
  function adjust() {
    const id = crypto.randomUUID();
    setEditor({
      heading: t("حركة رصيد", "Balance adjustment"),
      keys: ["employee_id", "leave_type_id", "kind", "amount", "reason"],
      initial: { kind: "adjustment" },
      save: async (v) => {
        const { error } = await api().rpc("adjust_balance", {
          p_id: id,
          p_employee: v.employee_id,
          p_type: v.leave_type_id,
          p_kind: v.kind,
          p_amount: v.amount,
          p_reason: v.reason,
        });
        if (error) throw error;
        await done();
      },
    });
  }
  const currentStep = (r: Row) =>
    data.request_steps
      .filter(
        (s) => s.request_id === r.id && s.revision === r.revision && !s.decided,
      )
      .sort((a, b) => Number(a.position) - Number(b.position))[0];
  async function decision(r: Row, action: string) {
    const comment =
      action === "cancel"
        ? null
        : window.prompt(t("تعليق المراجعة", "Review comment"));
    if (action !== "cancel" && comment === null) return;
    if (!confirm(t("تأكيد الإجراء؟", "Confirm this action?"))) return;
    const { error } = await api().rpc("act_request", {
      p_id: r.id,
      p_action: action,
      p_revision: r.revision,
      p_position: currentStep(r)?.position ?? null,
      p_comment: comment,
    });
    if (error) throw error;
    await done();
    setDetail(undefined);
  }
  const own = (r: Row) =>
    data.employees.some((e) => e.id === r.employee_id && e.user_id === uid);
  const navButton = (k: string) => {
    const Icon = icons[k] || Settings2;
    return (
      <button
        title={pageName(k)}
        key={k}
        className={page === k ? "active" : ""}
        onClick={() => go(k)}
      >
        <Icon size={18} />
        <span>{pageName(k)}</span>
      </button>
    );
  };
  const editable =
    hr &&
    management.includes(page) &&
    (!["user_profiles", "approval_workflows", "approval_steps"].includes(
      page,
    ) ||
      role === "ADMIN");
  const table = page === "approvals" ? "leave_requests" : page;
  const records = data[table] || [],
    isRequests = table === "leave_requests";
  return (
    <div className={"app " + (fold ? "fold" : "")}>
      <aside>
        <div className="brand" dir="ltr">
          <Hotel />{" "}
          <b>
            RETAC <em>HR</em>
          </b>
        </div>
        <div className="sidehotel">EL ARISH HOTEL</div>
        <nav>
          {nav.map(navButton)}
          {hr && (
            <button onClick={() => setSettings(!settings)}>
              <Settings2 size={18} />
              <span>{t("الإعدادات", "Configuration")}</span>
              <ChevronDown size={14} />
            </button>
          )}
          {settings &&
            hr &&
            management
              .concat("leave_transactions", "audit_logs")
              .filter(
                (k) =>
                  !nav.includes(k) &&
                  (![
                    "user_profiles",
                    "approval_workflows",
                    "approval_steps",
                  ].includes(k) ||
                    role === "ADMIN"),
              )
              .map(navButton)}
        </nav>
        <button
          className="logout"
          onClick={() =>
            safe(async () => {
              const { error } = await api().auth.signOut();
              if (error) throw error;
            })
          }
        >
          <LogOut size={17} />
          <span>{t("تسجيل الخروج", "Sign out")}</span>
        </button>
      </aside>
      <main className="work">
        <header>
          <button
            aria-label={t("القائمة", "Menu")}
            onClick={() => setFold(!fold)}
          >
            <Menu size={19} />
          </button>
          <span>{t("فندق ريتاك العريش", "RETAC El Arish Hotel")}</span>
          <button className="lang" onClick={toggle}>
            <Languages size={16} />
            {t("English", "العربية")}
          </button>
          <button
            aria-label={pageName("notifications")}
            onClick={() => go("notifications")}
          >
            <Bell size={17} />
          </button>
        </header>
        <div className="content">
          <div className="pageHead">
            <div>
              <small>RETAC HR</small>
              <h1>{detail ? title(detail, t) : pageName(page)}</h1>
            </div>
            {!busy &&
              Boolean(me?.enabled) &&
              ((page === "dashboard" || isRequests) &&
              data.employees.some((e) => e.user_id === uid) ? (
                <button className="primary" onClick={() => request()}>
                  <Plus size={16} />
                  {t("طلب إجازة", "New request")}
                </button>
              ) : editable ? (
                <button className="primary" onClick={() => edit(page)}>
                  <Plus size={16} />
                  {t("إضافة", "Add")}
                </button>
              ) : hr && page === "leave_balances" ? (
                <button className="primary" onClick={adjust}>
                  {t("تعديل الرصيد", "Adjust balance")}
                </button>
              ) : null)}
          </div>
          {error && (
            <p role="alert">
              {error}{" "}
              <button
                onClick={() =>
                  safe(async () => {
                    await refresh();
                  })
                }
              >
                {t("إعادة المحاولة", "Retry")}
              </button>
            </p>
          )}
          {notice && <p role="status">{notice}</p>}
          {busy ? (
            t("جارٍ التحميل…", "Loading…")
          ) : !me?.enabled ? (
            t(
              "يرجى مراجعة مسؤول النظام لتفعيل الحساب.",
              "Contact your administrator for access.",
            )
          ) : detail ? (
            <section className="panel">
              <button onClick={() => setDetail(undefined)}>
                {t("رجوع", "Back")}
              </button>
              <dl>
                {Object.entries(detail)
                  .filter(([k]) => !["attachment", "id"].includes(k))
                  .map(([k, v]) => (
                    <div key={k}>
                      <dt>{label(k, t)}</dt>
                      <dd>{display(k, v, data, t)}</dd>
                    </div>
                  ))}
              </dl>
              {isRequests && (
                <>
                  <div className="actions">
                    {role === "ADMIN" &&
                      ["pending", "in_review"].includes(
                        String(detail.status),
                      ) && (
                        <button
                          onClick={() =>
                            setEditor({
                              heading: t(
                                "إعادة تعيين المعتمد",
                                "Reassign approval",
                              ),
                              keys: ["approver_id", "comment"],
                              save: async (v) => {
                                const { error } = await api().rpc(
                                  "reassign_step",
                                  {
                                    p_id: detail.id,
                                    p_revision: detail.revision,
                                    p_position: currentStep(detail)?.position,
                                    p_user: v.approver_id,
                                    p_comment: v.comment,
                                  },
                                );
                                if (error) throw error;
                                await done();
                                setDetail(undefined);
                              },
                            })
                          }
                        >
                          {t("تعيين معتمد", "Assign approver")}
                        </button>
                      )}
                    {detail.attachment ? (
                      <button
                        onClick={() =>
                          safe(async () => {
                            const { data: r, error } = await api()
                              .storage.from("leave-documents")
                              .download(String(detail.attachment));
                            if (error) throw error;
                            const a = document.createElement("a");
                            a.href = URL.createObjectURL(r);
                            a.download = "leave-document";
                            a.click();
                            setTimeout(() => URL.revokeObjectURL(a.href), 1000);
                          })
                        }
                      >
                        {t("تنزيل المرفق", "Download attachment")}
                      </button>
                    ) : null}
                    {own(detail) && detail.status === "draft" && (
                      <button onClick={() => request(detail)}>
                        {t("تعديل الطلب", "Edit request")}
                      </button>
                    )}
                    {(own(detail) || hr) &&
                      ["draft", "pending", "in_review", "approved"].includes(
                        String(detail.status),
                      ) && (
                        <button
                          onClick={() => safe(() => decision(detail, "cancel"))}
                        >
                          {t("إلغاء الطلب", "Cancel request")}
                        </button>
                      )}
                    {["in_review", "pending"].includes(String(detail.status)) &&
                      (
                        currentStep(detail)?.approvers as string[] | undefined
                      )?.includes(uid) &&
                      [
                        "approve",
                        "reject",
                        "return",
                        ...(currentStep(detail)?.optional ? ["skip"] : []),
                      ].map((k, i) => (
                        <button
                          key={k}
                          onClick={() => safe(() => decision(detail, k))}
                        >
                          {t(["اعتماد", "رفض", "إعادة للتصحيح", "تخطي"][i], k)}
                        </button>
                      ))}
                  </div>
                  {["request_steps", "approval_history"].map((k) => (
                    <div key={k}>
                      <h2>{pageName(k)}</h2>
                      <Records
                        name={k}
                        items={data[k].filter(
                          (r) => r.request_id === detail.id,
                        )}
                        columns={catalog[k][2].split(" ")}
                        data={data}
                        t={t}
                      />
                    </div>
                  ))}
                </>
              )}
              {page === "departments" && (
                <Records
                  name="employees"
                  items={data.employees.filter(
                    (r) => r.department_id === detail.id,
                  )}
                  columns={["employee_code", "name_ar", "name_en", "job_title"]}
                  data={data}
                  t={t}
                />
              )}
            </section>
          ) : page === "dashboard" ? (
            <Dashboard data={data} uid={uid} role={role} t={t} go={go} />
          ) : page === "calendar" ? (
            <Calendar data={data} t={t} />
          ) : page === "reports" ? (
            <Reports data={data} t={t} />
          ) : (
            catalog[table] && (
              <Records
                key={page}
                name={table}
                items={
                  page === "approvals"
                    ? records.filter(
                        (r) =>
                          ["pending", "in_review"].includes(String(r.status)) &&
                          (
                            currentStep(r)?.approvers as string[] | undefined
                          )?.includes(uid),
                      )
                    : records
                }
                columns={catalog[table][2].split(" ")}
                data={data}
                t={t}
                extras={
                  page === "employees" && hr ? (
                    <label className="upload">
                      <Upload size={15} /> Excel
                      <input
                        type="file"
                        accept=".xlsx"
                        onChange={(e) => {
                          const f = e.target.files?.[0];
                          e.target.value = "";
                          if (f)
                            safe(async () => {
                              const imported = await importEmployees(
                                f,
                                catalog.employees[2].split(" "),
                                data.employees,
                                data.departments,
                                data.user_profiles,
                                role === "ADMIN",
                              );
                              if (
                                !imported.length ||
                                !confirm(
                                  t(
                                    "عدد الموظفين الجاهزين للاستيراد",
                                    "Employees ready to import",
                                  ) +
                                    " " +
                                    imported.length,
                                )
                              )
                                return;
                              const { error } = await api()
                                .from("employees")
                                .insert(imported, { defaultToNull: false });
                              if (error) throw error;
                              await done();
                            });
                        }}
                      />
                    </label>
                  ) : null
                }
                action={(r) => (
                  <div className="actions">
                    <button onClick={() => setDetail(r)}>
                      {t("عرض", "View")}
                    </button>
                    {editable &&
                      ![
                        "leave_policy_versions",
                        "employee_leave_policies",
                      ].includes(page) && (
                        <button onClick={() => edit(page, r)}>
                          {t("تعديل", "Edit")}
                        </button>
                      )}
                    {page === "notifications" && !r.is_read && (
                      <button
                        onClick={() =>
                          safe(async () => {
                            const { error } = await api()
                              .from("notifications")
                              .update({ is_read: true })
                              .eq("id", r.id);
                            if (error) throw error;
                            await done();
                          })
                        }
                      >
                        {t("تحديد كمقروء", "Mark read")}
                      </button>
                    )}
                  </div>
                )}
              />
            )
          )}
        </div>
      </main>
      {editor && (
        <Form
          {...editor}
          data={data}
          t={t}
          close={() => setEditor(undefined)}
        />
      )}
    </div>
  );
}
