import { useState, type FormEvent } from "react";
import * as Dialog from "@radix-ui/react-dialog";
import { X } from "lucide-react";
import {
  label,
  term,
  title,
  options,
  relations,
  bools,
  numbers,
  dates,
  type Row,
  type Data,
  type Translate,
} from "../lib/catalog";
export function Form({
  heading,
  keys,
  initial = {},
  data,
  t,
  save,
  close,
  request = false,
}: {
  heading: string;
  keys: string[];
  initial?: Row;
  data: Data;
  t: Translate;
  save: (values: Row, file?: File, submit?: boolean) => Promise<void>;
  close: () => void;
  request?: boolean;
}) {
  const [v, setV] = useState<Row>({ ...initial }),
    [file, setFile] = useState<File>(),
    [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  const set = (k: string, value: unknown) => setV({ ...v, [k]: value });
  async function post(ev: FormEvent<HTMLFormElement>) {
    ev.preventDefault();
    setBusy(true);
    setError("");
    try {
      const values: Row = {};
      keys.forEach((k) => {
        if (k === "attachment") return;
        const val = v[k];
        if (val === undefined) return;
        values[k] =
          val === ""
            ? null
            : k === "rest_days"
              ? String(val)
                  .split(",")
                  .filter((x) => x.trim())
                  .map(Number)
              : numbers.includes(k)
                ? Number(val)
                : val;
      });
      await save(
        values,
        file,
        ((ev.nativeEvent as SubmitEvent).submitter as HTMLButtonElement)
          ?.value !== "draft",
      );
      close();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <Dialog.Root
      open
      onOpenChange={(open) => {
        if (!open && !busy) close();
      }}
    >
      <Dialog.Portal>
        <Dialog.Overlay className="overlay" />
        <Dialog.Content className="dialog" aria-describedby={undefined}>
          <div className="dialogHead">
            <Dialog.Title>{heading}</Dialog.Title>
            <button
              aria-label={t("إغلاق", "Close")}
              onClick={close}
              disabled={busy}
            >
              <X size={18} />
            </button>
          </div>
          <form onSubmit={post}>
            <div className="formgrid">
              {keys.map((k) => (
                <label key={k}>
                  {label(k, t)}
                  {k === "attachment" ? (
                    <input
                      type="file"
                      accept="application/pdf,image/jpeg,image/png"
                      onChange={(e) => setFile(e.target.files?.[0])}
                    />
                  ) : bools.includes(k) ? (
                    <input
                      type="checkbox"
                      checked={Boolean(v[k])}
                      onChange={(e) => set(k, e.target.checked)}
                    />
                  ) : options[k] || relations[k] ? (
                    <select
                      value={String(v[k] ?? "")}
                      onChange={(e) => set(k, e.target.value)}
                    >
                      <option value="">—</option>
                      {options[k]?.map((o) => (
                        <option value={o} key={o}>
                          {term(o, t)}
                        </option>
                      ))}
                      {data[relations[k]]?.map((r) => (
                        <option key={String(r.id)} value={String(r.id)}>
                          {title(r, t)}
                        </option>
                      ))}
                      {v[k] &&
                      relations[k] &&
                      !data[relations[k]]?.some((r) => r.id === v[k]) ? (
                        <option>{String(v[k])}</option>
                      ) : null}
                    </select>
                  ) : (
                    <input
                      value={String(v[k] ?? "")}
                      type={
                        dates.includes(k)
                          ? "date"
                          : numbers.includes(k)
                            ? "number"
                            : k === "email"
                              ? "email"
                              : "text"
                      }
                      step="any"
                      onChange={(e) => set(k, e.target.value)}
                    />
                  )}
                </label>
              ))}
            </div>
            {error && <p role="alert">{error}</p>}
            <div className="actions">
              {request && (
                <button value="draft" disabled={busy}>
                  {t("حفظ مسودة", "Save draft")}
                </button>
              )}
              <button className="primary" disabled={busy}>
                {busy
                  ? t("جارٍ الحفظ…", "Saving…")
                  : request
                    ? t("تقديم الطلب", "Submit request")
                    : t("حفظ", "Save")}
              </button>
            </div>
          </form>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
