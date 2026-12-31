import React, {
  useCallback,
  useState,
  useEffect,
  useRef,
  ReactNode,
} from "react";
import { supabase } from "../supabaseClient";
import { errorText, money, clientCode } from "../utils";
import { Modal } from "../components/ui";
import { tr } from "../i18n";

export type Row = Record<string, any>;
export type Ticket = { id: string; body: string; reply: string; at: string };
export type Product = {
  id: string;
  name: string;
  price: number;
  cost: number;
  sku: string;
  category: string;
  branch: string | null;
  stock: number | null;
  threshold: number;
  archived: boolean;
};
export type Receipt = {
  savings?: number;
  id: string;
  client: string;
  branch: string;
  items: { name: string; qty: number; price: number }[];
  paid: number;
  cost: number;
  used: number;
  earned: number;
  payment: string;
  at: string;
  voided: string;
  campaign: string;
};
export type Customer = {
  id: string;
  name: string;
  balance: number;
  last: string;
  visits: number;
  spent: number;
  linked: boolean;
};
export type Workspace = {
  viewer: string;
  shifts: Row[];
  role: string;
  company: string;
  rate: number;
  products: Product[];
  receipts: Receipt[];
  customers: Customer[];
  branches: Row[];
  settings: Row;
  notes: Row[];
  team: Row[];
  offers: Row[];
  logs: Row[];
  bookings: Row[];
};
export const date = (s: string) =>
  new Date(s).toLocaleString("ru-RU", {
    dateStyle: "short",
    timeStyle: "short",
    timeZone: "Asia/Almaty",
  });
export const day = (s: string) =>
  new Intl.DateTimeFormat("sv-SE", { timeZone: "Asia/Almaty" }).format(
    new Date(s),
  );
export const nowDay = () => day(new Date().toISOString());
export const cash = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;
export const code = (c: Customer) => c.name + " · #" + clientCode(c.id);
export const sum = (
  rows: Receipt[],
  key: "paid" | "cost" | "earned" | "used",
) => cash(rows.reduce((s, r) => s + r[key], 0));
export const defaults = { min_bill: 0, cap: 50, vip: 6, dormant: 30, goal: 0 };
export async function invoke(op: string, p: Row = {}) {
  const { data, error } = await supabase.rpc("bg31", { op, p });
  if (error) throw error;
  return data;
}
export function useDesk(
  kind: string,
  shop?: string,
  after?: () => Promise<void>,
) {
  const [data, set] = useState<Row | null>(null),
    [busy, wait] = useState(false),
    [message, msg] = useState(""),
    [failure, fail] = useState("");
  const lock = useRef(false),
    seq = useRef(0);
  const reload = useCallback(async () => {
    const id = ++seq.current;
    try {
      const d = await invoke(kind, { shop });
      if (id === seq.current) {
        set(d);
        fail("");
      }
    } catch (e) {
      if (id === seq.current) fail(errorText(e));
    }
  }, [kind, shop]);
  useEffect(() => {
    set(null);
    reload();
    const focus = () => {
      if (!document.hidden) reload();
    };
    window.addEventListener("focus", focus);
    const timer = setInterval(focus, 30000);
    return () => {
      seq.current++;
      window.removeEventListener("focus", focus);
      clearInterval(timer);
    };
  }, [reload]);
  const run = async (op: string, p: Row = {}) => {
    if (lock.current) return false;
    wait(true);
    lock.current = true;
    msg("");
    fail("");
    try {
      const d = await invoke(op, { shop, ...p });
      msg(
        d.imported !== undefined
          ? tr("Добавлено") + " · " + d.imported
          : d.paid
            ? tr("К оплате") + " · " + money(d.paid) + " · +" + money(d.earned)
            : d.sent
              ? tr("Отправлено") + " · " + d.sent
              : tr("Сохранено"),
      );
      await reload();
      if (after) await after();
      return true;
    } catch (e) {
      const m = errorText(e);
      fail(
        m.includes("no rows") && op === "team"
          ? "Укажите почту подтверждённого аккаунта покупателя"
          : m.includes("no rows")
            ? "Запись не найдена. Проверьте данные и обновите страницу."
            : m.includes("duplicate key")
              ? "Такая запись уже существует"
              : m.includes("check constraint")
                ? "Проверьте значения полей"
                : m,
      );
      return false;
    } finally {
      lock.current = false;
      wait(false);
    }
  };
  return {
    data,
    after,
    busy,
    reload,
    run,
    feedback: (
      <>
        {failure && (
          <p role="alert" className="neg">
            {tr(failure)}
          </p>
        )}
        {message && (
          <p role="status" className="pos">
            {message}
          </p>
        )}
      </>
    ),
  };
}
export type Desk = ReturnType<typeof useDesk>;
export function Panel({
  title,
  children,
  action,
}: {
  title: string;
  children: ReactNode;
  action?: ReactNode;
}) {
  return (
    <section className="card">
      <div className="card-head wrap">
        <h2 className="card-title">{title}</h2>
        {action}
      </div>
      {children}
    </section>
  );
}
export function Line({
  name,
  hint,
  children,
}: {
  name: ReactNode;
  hint?: ReactNode;
  children?: ReactNode;
}) {
  return (
    <div className="list-row wrap">
      <div className="grow minw0" style={{ overflowWrap: "anywhere" }}>
        <b>{name}</b>
        <div className="muted">{hint}</div>
      </div>
      {children}
    </div>
  );
}
export function Btn({
  children,
  click,
  primary,
  disabled,
}: {
  children: ReactNode;
  click: () => void;
  primary?: boolean;
  disabled?: boolean;
}) {
  return (
    <button
      type="button"
      className={"btn btn-sm " + (primary ? "btn-primary" : "btn-secondary")}
      disabled={disabled}
      onClick={click}
    >
      {children}
    </button>
  );
}
export function Field({
  label,
  value,
  set,
  type = "text",
  options,
  min,
  max,
  optional,
}: {
  label: string;
  value: string;
  set: (v: string) => void;
  type?: string;
  options?: [string, string][];
  min?: number;
  max?: number;
  optional?: boolean;
}) {
  const attrs = {
    className: "input",
    value,
    required: !optional,
    onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) =>
      set(e.target.value),
  };
  return (
    <label className="field">
      <span className="field-label">{label}</span>
      {options ? (
        <select {...attrs}>
          {options.map(([v, n]) => (
            <option key={v} value={v}>
              {n}
            </option>
          ))}
        </select>
      ) : (
        <input
          {...attrs}
          type={type}
          min={min}
          max={max}
          step={type === "number" ? "0.01" : undefined}
        />
      )}
    </label>
  );
}
export type Spec = [
  string,
  string,
  (string | [string, string][])?,
  string?,
  boolean?,
];
export function Form({
  fields,
  submit,
  label = "Сохранить",
  busy,
}: {
  fields: Spec[];
  submit: (p: Row) => Promise<boolean>;
  label?: string;
  busy: boolean;
}) {
  const [values, set] = useState<Record<string, string>>({});
  return (
    <form
      onSubmit={async (e) => {
        e.preventDefault();
        const p: Row = {};
        fields.forEach(([key, , type, def]) => {
          const v = (values[key] ?? def ?? "").trim();
          p[key] = type === "number" ? (v === "" ? null : Number(v)) : v;
        });
        if (await submit(p)) set({});
      }}
    >
      {fields.map(([key, name, type, def, optional]) => (
        <Field
          key={key}
          label={name}
          value={values[key] ?? def ?? ""}
          set={(v) => set({ ...values, [key]: v })}
          type={typeof type === "string" ? type : "text"}
          options={Array.isArray(type) ? type : undefined}
          min={key === "discount" ? 0 : undefined}
          max={key === "discount" ? 99 : undefined}
          optional={optional}
        />
      ))}
      <button type="submit" className="btn btn-primary btn-sm" disabled={busy}>
        {label}
      </button>
    </form>
  );
}
export function Receipts({
  rows,
  refund,
  customers = [],
}: {
  rows: Receipt[];
  refund?: (id: string) => void;
  customers?: Customer[];
}) {
  const [id, open] = useState(""),
    r = rows.find((x) => x.id === id),
    [limit, show] = useState(20);
  return (
    <>
      {!rows.length && <p className="muted">Пока нет чеков</p>}
      {rows.slice(0, limit).map((x) => (
        <Line
          key={x.id}
          name={(x.voided ? tr("Возврат") + " · " : "") + money(x.paid)}
          hint={[
            date(x.at),
            customers.find((c) => c.id === x.client)?.name,
            "#" + x.id.slice(0, 8),
          ]
            .filter(Boolean)
            .join(" · ")}
        >
          <Btn click={() => open(x.id)}>Чек</Btn>
        </Line>
      ))}
      {rows.length > limit && (
        <Btn click={() => show(limit + 20)}>Показать ещё</Btn>
      )}
      {r && (
        <Modal
          title={"#" + r.id.slice(0, 8)}
          subtitle={date(r.at)}
          onClose={() => open("")}
        >
          {r.items.map((i, j) => (
            <Line key={j} name={i.name} hint={i.qty + " × " + money(i.price)}>
              {money(i.qty * i.price)}
            </Line>
          ))}
          {!!r.savings && <Line name="Скидка">{money(r.savings)}</Line>}
          <Line name="Списано">{money(r.used)}</Line>
          <Line name="Начислено">{money(r.earned)}</Line>
          <Line name={r.voided ? "Возврат" : "Оплачено"} hint={r.payment}>
            {money(r.paid)}
          </Line>
          <p className="muted">
            Внутренняя квитанция. Не является фискальным чеком.
          </p>
          {refund && !r.voided && (
            <Btn
              click={() => {
                if (
                  window.confirm(
                    tr("Вернуть всю покупку и восстановить остатки?"),
                  )
                ) {
                  refund(id);
                  open("");
                }
              }}
            >
              Оформить возврат
            </Btn>
          )}
        </Modal>
      )}
    </>
  );
}
export function Calendar({
  d,
  rows,
  clients = [],
  member,
  shop,
}: {
  d: Desk;
  rows: Row[];
  clients?: Customer[];
  member?: string;
  shop?: string;
}) {
  const [id, set] = useState("");
  const [name, title] = useState(""),
    [specialist, who] = useState(""),
    [when, change] = useState(() =>
      day(new Date(Date.now() + 86400000).toISOString()),
    ),
    [time, at] = useState("10:00"),
    [minutes, duration] = useState("30"),
    [warn, show] = useState("");
  async function book() {
    const start = when + "T" + time + "+05:00",
      t = Date.parse(start),
      end = new Date();
    end.setUTCFullYear(end.getUTCFullYear() + 1);
    const problem = !name.trim()
      ? "Введите название услуги"
      : !Number.isFinite(t)
        ? "Выберите дату и время"
        : t <= Date.now()
          ? "Выберите будущее время по Алматы"
          : t > end.getTime()
            ? "Выберите дату в пределах года"
            : !/^\d{1,3}$/.test(minutes) || +minutes < 5 || +minutes > 480
              ? "Укажите от 5 до 480 минут"
              : "";
    show(problem);
    if (problem) return;
    if (
      await d.run("book", {
        name: name.trim(),
        specialist: specialist.trim(),
        minutes,
        start,
        ...(shop ? { shop } : {}),
        client: member || id || null,
      })
    ) {
      title("");
      set("");
    }
  }
  return (
    <Panel title="Записи">
      {!member && (
        <Field
          label="Клиент"
          optional
          value={id}
          set={set}
          options={[
            ["", "—"],
            ...clients.map((c): [string, string] => [c.id, code(c)]),
          ]}
        />
      )}
      <p className="muted">
        Например, стрижка завтра в 10:00. Укажите время по Алматы. Имя мастера
        можно пропустить.
      </p>
      <Field label="Услуга" value={name} set={title} />
      <Field label="Специалист" optional value={specialist} set={who} />
      <div className="form-row">
        <Field label="Дата" type="date" value={when} set={change} />
        <Field label="Время (Алматы)" type="time" value={time} set={at} />
      </div>
      <Field
        label="Длительность, мин"
        type="number"
        value={minutes}
        set={duration}
        min={5}
        max={480}
      />
      <Btn primary disabled={d.busy} click={book}>
        Записать
      </Btn>
      {warn ? (
        <p className="neg" role="alert">
          {tr(warn)}
        </p>
      ) : (
        d.feedback
      )}
      {rows
        .filter((x) => x.status === "booked")
        .map((x) => (
          <Line
            key={x.id}
            name={x.service}
            hint={[
              date(x.starts),
              x.specialist,
              clients.find((c) => c.id === x.client)?.name,
            ]
              .filter(Boolean)
              .join(" · ")}
          >
            <Btn
              click={() => {
                if (window.confirm(tr("Отменить запись?")))
                  d.run("cancel", { shop: x.shop, id: x.id });
              }}
            >
              Отменить
            </Btn>
          </Line>
        ))}
    </Panel>
  );
}
export function Support({ d }: { d: Desk }) {
  return (
    <Panel title="Поддержка">
      <Form
        busy={d.busy}
        label="Отправить"
        fields={[["text", "Ваш вопрос"]]}
        submit={(p) => d.run("ticket", p)}
      />
      {d.data?.tickets?.map((t: Ticket) => (
        <Line key={t.id} name={t.body} hint={t.reply || tr("Ожидает ответа")} />
      ))}
    </Panel>
  );
}
