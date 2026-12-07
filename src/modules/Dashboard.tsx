import {
  Users,
  CalendarDays,
  Clock3,
  Wallet,
  ArrowUpRight,
  CalendarCheck,
  CheckCheck,
} from "lucide-react";
import { type Data, type Translate, display } from "../lib/catalog";
import { iso } from "./Calendar";
export function Dashboard({
  data,
  t,
  uid,
  role,
  go,
}: {
  data: Data;
  t: Translate;
  uid: string;
  role: string;
  go: (key: string) => void;
}) {
  const today = iso(new Date()),
    requests = data.leave_requests,
    balances = data.leave_balances,
    employees = data.employees;
  const approved = requests.filter((r) => r.status === "approved"),
    upcoming = approved
      .filter((r) => String(r.start_date) > today)
      .sort((a, b) => String(a.start_date).localeCompare(String(b.start_date)));
  const current = approved.filter(
    (r) => String(r.start_date) <= today && String(r.end_date) >= today,
  );
  const waiting = requests.filter((r) =>
    ["in_review", "pending"].includes(String(r.status)),
  );
  const assigned = waiting.filter((r) => {
    const s = data.request_steps
      .filter(
        (s) => s.request_id === r.id && s.revision === r.revision && !s.decided,
      )
      .sort((a, b) => Number(a.position) - Number(b.position))[0];
    return (s?.approvers as string[])?.includes(uid);
  });
  const stats =
    role === "EMPLOYEE"
      ? [
          [
            Wallet,
            t("رصيدي المتاح", "Available balance"),
            balances.reduce((n, r) => n + Number(r.available), 0),
            "leave_balances",
          ],
          [
            CalendarDays,
            t("الأيام المستخدمة", "Days used"),
            balances.reduce((n, r) => n + Number(r.used), 0),
            "leave_transactions",
          ],
          [
            Clock3,
            t("طلباتي المعلقة", "Pending requests"),
            waiting.length,
            "leave_requests",
          ],
          [
            CalendarCheck,
            t("طلباتي المعتمدة", "Approved requests"),
            approved.length,
            "leave_requests",
          ],
        ]
      : [
          [
            Users,
            t("إجمالي الموظفين", "Total employees"),
            employees.length,
            "employees",
          ],
          [
            CheckCheck,
            t("الموظفون النشطون", "Active employees"),
            employees.filter((r) => r.status === "active").length,
            "employees",
          ],
          [
            CalendarDays,
            t("في إجازة اليوم", "On leave today"),
            current.length,
            "calendar",
          ],
          [
            Clock3,
            role === "DEPARTMENT_MANAGER"
              ? t("بانتظار اعتمادي", "Awaiting my approval")
              : t("طلبات معلقة", "Pending requests"),
            role === "DEPARTMENT_MANAGER" ? assigned.length : waiting.length,
            "approvals",
          ],
          [
            CalendarCheck,
            t("طلبات معتمدة", "Approved requests"),
            approved.length,
            "leave_requests",
          ],
          [
            Wallet,
            t("إجمالي الرصيد المتاح", "Available days"),
            balances.reduce((n, r) => n + Number(r.available), 0),
            "leave_balances",
          ],
        ];
  return (
    <>
      <div className="stats">
        {stats.map(([I, name, value, key]) => {
          const Icon = I as typeof Users;
          return (
            <button key={String(name)} onClick={() => go(String(key))}>
              <Icon size={19} />
              <span>{String(name)}</span>
              <strong>{String(value)}</strong>
              <ArrowUpRight size={15} />
            </button>
          );
        })}
      </div>
      <div className="dashgrid">
        <section className="panel">
          <h2>{t("الإجازات القادمة", "Upcoming leave")}</h2>
          {upcoming.length ? (
            upcoming.slice(0, 8).map((r) => (
              <div className="line" key={String(r.id)}>
                <strong>
                  {display("employee_id", r.employee_id, data, t)}
                </strong>
                <span>
                  {display("leave_type_id", r.leave_type_id, data, t)}
                </span>
                <time>{String(r.start_date)}</time>
              </div>
            ))
          ) : (
            <p className="empty">
              {t("لا توجد إجازات قادمة معتمدة", "No upcoming approved leave")}
            </p>
          )}
        </section>
        <section className="panel">
          <h2>{t("آخر الأنشطة", "Recent activity")}</h2>
          {[...data.approval_history]
            .sort((a, b) =>
              String(b.created_at).localeCompare(String(a.created_at)),
            )
            .slice(0, 6)
            .map((r) => (
              <div key={String(r.id)} className="line">
                {display("event", r.event, data, t)}
                <time>{String(r.created_at).slice(0, 10)}</time>
              </div>
            ))}
          {!data.approval_history.length && (
            <p className="empty">{t("لا توجد أنشطة بعد", "No activity yet")}</p>
          )}
        </section>
        <section className="panel">
          <h2>{t("استخدام الإجازات الشهري", "Monthly leave usage")}</h2>
          {Array.from({ length: 6 }, (_, i) => {
            const date = new Date();
            date.setDate(1);
            date.setMonth(date.getMonth() - 5 + i);
            const m = iso(date).slice(0, 7);
            const used = data.request_days
              .filter(
                (r) =>
                  String(r.leave_date).startsWith(m) &&
                  requests.some(
                    (req) =>
                      req.id === r.request_id &&
                      req.revision === r.revision &&
                      req.status === "completed",
                  ),
              )
              .reduce((n, r) => n + Number(r.days), 0);
            return (
              <div key={m} className="line">
                <span>{m}</span>
                <meter
                  value={used}
                  max={Math.max(
                    1,
                    used,
                    ...balances.map((b) => Number(b.used)),
                  )}
                />
                <strong>{used}</strong>
              </div>
            );
          })}
        </section>
        {role !== "EMPLOYEE" && (
          <section className="panel">
            <h2>{t("الإجازات حسب القسم", "Leave by department")}</h2>
            {data.departments.map((d) => (
              <div className="line" key={String(d.id)}>
                {display("department_id", d.id, data, t)}
                <strong>
                  {requests
                    .filter(
                      (r) =>
                        r.department_id === d.id &&
                        ["approved", "completed"].includes(String(r.status)),
                    )
                    .reduce((n, r) => n + Number(r.days), 0)}
                </strong>
              </div>
            ))}
          </section>
        )}
      </div>
    </>
  );
}
