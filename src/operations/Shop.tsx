import { Scanner, Import } from "./Tools";
import React, { useState, useRef } from "react";
import { money, clientCode } from "../utils";
import { tr } from "../i18n";
import {
  Btn,
  Panel,
  Field,
  Form,
  Line,
  Workspace,
  Desk,
  Calendar,
  Receipts,
  defaults,
  code,
  nowDay,
  day,
  date,
  sum,
  cash,
  useDesk,
  Row,
} from "./core";

function Register({
  d,
  w,
  branch,
  customer,
}: {
  d: Desk;
  w: Workspace;
  branch: string;
  customer: string;
}) {
  const [cart, put] = useState<Record<string, number>>({}),
    [cid, set] = useState(customer),
    [q, search] = useState(""),
    [find, lookup] = useState("");
  const [used, use] = useState(""),
    [promo, offer] = useState(""),
    [method, pay] = useState("card"),
    id = useRef("");
  const people = w.customers || [],
    person = people.find((c) => c.id === cid),
    cfg = w.settings || defaults;
  const goods = (w.products || []).filter(
    (x) => !x.archived && (x.branch || "") === branch,
  );
  const basket = goods.filter((x) => cart[x.id] > 0),
    gross = cash(basket.reduce((s, x) => s + x.price * cart[x.id], 0)),
    due = cash(gross - Number(used));
  const limit = Math.min(
    person?.balance || 0,
    cash((gross * cfg.cap) / 100),
    Math.max(0, gross - 0.01),
  );
  function change(key: string, qty: number) {
    id.current = "";
    put({ ...cart, [key]: qty });
  }
  async function submit() {
    const order = {
      expected: gross,
      branch: branch || null,
      client: cid || null,
      use: Number(used),
      code: cid ? promo : "",
      payment: method,
      items: basket.map((x) => ({ id: x.id, qty: cart[x.id] })),
    };
    if (!id.current) id.current = crypto.randomUUID();
    if (await d.run("sale", { ...order, id: id.current })) {
      put({});
      use("");
      offer("");
      set("");
      lookup("");
      search("");
      id.current = "";
    }
  }
  return (
    <>
      <Panel title="Новая продажа">
        <Field
          label="Поиск по названию или артикулу"
          value={q}
          set={search}
          optional
        />
        {!goods.length && (
          <p className="muted">Сначала добавьте позицию в разделе «Каталог».</p>
        )}
        {goods
          .filter(
            (x) =>
              cart[x.id] ||
              [x.name, x.sku].join(" ").toLowerCase().includes(q.toLowerCase()),
          )
          .map((x) => (
            <Line
              key={x.id}
              name={x.name}
              hint={
                money(x.price) +
                (x.stock === null ? "" : " · " + x.stock + " " + tr("шт."))
              }
            >
              {cart[x.id] > 0 && (
                <>
                  <Btn
                    disabled={d.busy}
                    click={() => change(x.id, cart[x.id] - 1)}
                  >
                    −
                  </Btn>
                  <b>{cart[x.id]}</b>
                </>
              )}
              <Btn
                primary
                disabled={
                  d.busy || (x.stock !== null && (cart[x.id] || 0) >= x.stock)
                }
                click={() => change(x.id, (cart[x.id] || 0) + 1)}
              >
                +
              </Btn>
            </Line>
          ))}
      </Panel>
      <Panel title="Расчёт">
        <Scanner
          accept={(v) => {
            lookup(v);
            use("");
            id.current = "";
            const hits = people.filter(
              (c) => clientCode(c.id) === v.toUpperCase(),
            );
            set(hits.length === 1 ? hits[0].id : "");
          }}
        />
        <Field
          label="Код или имя клиента"
          value={find}
          optional
          set={(v) => {
            lookup(v);
            set("");
            use("");
            id.current = "";
            const hits = people.filter(
              (c) => clientCode(c.id) === v.toUpperCase().replace("#", ""),
            );
            if (hits.length === 1) set(hits[0].id);
          }}
        />
        <Field
          label="Клиент"
          value={cid}
          set={(v) => {
            set(v);
            use("");
            id.current = "";
          }}
          optional
          options={[
            ["", "Без карты"],
            ...people
              .filter(
                (c) =>
                  c.id === cid ||
                  code(c).toLowerCase().includes(find.toLowerCase()),
              )
              .map((c): [string, string] => [c.id, code(c)]),
          ]}
        />
        {person && (
          <>
            <Field
              label="Списать бонусы"
              value={used}
              min={0}
              max={limit}
              type="number"
              optional
              set={(v) => {
                use(v);
                id.current = "";
              }}
            />
            <p className="muted">
              {tr("Доступно")} · {money(limit)}
            </p>
            {person.linked && Number(used) > 0 && (
              <p className="muted">
                Покупатель подтверждает сумму в своём кабинете. Разрешение
                действует 3 минуты.
              </p>
            )}
            <Field
              label="Промокод"
              optional
              value={promo}
              set={(v) => {
                offer(v);
                id.current = "";
              }}
            />
          </>
        )}
        <Field
          label="Способ оплаты"
          value={method}
          set={(v) => {
            pay(v);
            id.current = "";
          }}
          options={[
            ["card", "Карта"],
            ["cash", "Наличные"],
            ["qr", "QR"],
          ]}
        />
        <Line name="Итого">{money(gross)}</Line>
        <Line name="Кэшбэк">
          {money(person && due >= cfg.min_bill ? (due * w.rate) / 100 : 0)}
        </Line>
        <Line name="К оплате">
          <b>{money(due)}</b>
        </Line>
        <Btn
          primary
          disabled={
            d.busy ||
            !basket.length ||
            Number(used) < 0 ||
            Number(used) > limit ||
            due <= 0 ||
            (!!cid && !person) ||
            (!!find && !cid)
          }
          click={submit}
        >
          Записать продажу
        </Btn>
        {d.feedback}
      </Panel>
    </>
  );
}

function Reports({ w, branch }: { w: Workspace; branch: string }) {
  const [from, start] = useState(nowDay().slice(0, 7) + "-01"),
    [to, end] = useState(nowDay()),
    [ask, select] = useState("top");
  const data = (w.receipts || []).filter(
    (r) => !r.voided && (!branch || r.branch === branch),
  );
  const rows = data.filter((r) => day(r.at) >= from && day(r.at) <= to),
    revenue = sum(rows, "paid"),
    gross = cash(revenue - sum(rows, "cost"));
  const names = new Map<string, number>(),
    hours = new Map<string, number>();
  rows.forEach((r) => {
    const h = new Intl.DateTimeFormat("en-GB", {
      hour: "2-digit",
      hourCycle: "h23",
      timeZone: "Asia/Almaty",
    }).format(new Date(r.at));
    hours.set(h, (hours.get(h) || 0) + 1);
    r.items.forEach((i) => names.set(i.name, (names.get(i.name) || 0) + i.qty));
  });
  const sorted = (m: Map<string, number>) =>
    Array.from(m.entries()).sort((x, y) => y[1] - x[1]);
  const top = sorted(names)[0],
    peak = sorted(hours)[0];
  const period = (Date.parse(to) - Date.parse(from)) / 86400000 + 1;
  const earlier = data.filter(
    (r) =>
      day(r.at) < from &&
      Date.parse(day(r.at)) >= Date.parse(from) - period * 86400000,
  );
  const buyers = new Set(rows.map((x) => x.client).filter(Boolean)),
    old = new Set(earlier.map((x) => x.client).filter(Boolean));
  const returned = Array.from(old).filter((k) => buyers.has(k)).length;
  const goal = w.settings?.goal,
    month = sum(
      data.filter((r) => day(r.at).slice(0, 7) === nowDay().slice(0, 7)),
      "paid",
    );
  function csv() {
    const cell = (x: unknown) =>
      '"' +
      String(x ?? "")
        .replace(/^[=+@-]/, "'$&")
        .replace(/"/g, '""') +
      '"';
    const lines = [
      [
        "ID",
        "Дата",
        "Сумма",
        "Себестоимость",
        "Списано",
        "Начислено",
        "Оплата",
      ],
      ...rows.map((r) => [
        r.id,
        date(r.at),
        r.paid,
        r.cost,
        r.used,
        r.earned,
        r.payment,
      ]),
    ];
    const url = URL.createObjectURL(
      new Blob(
        ["\ufeff" + lines.map((r) => r.map(cell).join(";")).join("\r\n")],
        { type: "text/csv;charset=utf-8" },
      ),
    );
    const a = document.createElement("a");
    a.href = url;
    a.download = "sales-" + from + "-" + to + ".csv";
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  return (
    <>
      <Panel
        title="Продажи через кассу"
        action={
          <Btn click={csv} disabled={!rows.length}>
            CSV
          </Btn>
        }
      >
        <div className="form-row">
          <Field type="date" label="С" value={from} set={start} />
          <Field type="date" label="По" value={to} set={end} />
        </div>
        {(!from || !to || from > to) && <p className="neg">Проверьте даты</p>}
        <Line name="Выручка" hint={tr("Чеков") + " · " + rows.length}>
          {money(revenue)}
        </Line>
        <Line name="Предыдущий период">{money(sum(earlier, "paid"))}</Line>
        <Line
          name="Валовая прибыль"
          hint={tr("Себестоимость") + " · " + money(sum(rows, "cost"))}
        >
          {money(gross)}
        </Line>
        <Line name="Средний чек">
          {money(rows.length ? revenue / rows.length : 0)}
        </Line>
        <Line name="Начислено">{money(sum(rows, "earned"))}</Line>
        <Line name="Списано">{money(sum(rows, "used"))}</Line>
        <Line
          name="Удержание"
          hint="Покупатели прошлого периода, вернувшиеся в этом"
        >
          {old.size ? Math.round((100 * returned) / old.size) + "%" : "—"}
        </Line>
        {goal > 0 && !branch && (
          <Line name="Цель месяца" hint={money(month) + " / " + money(goal)}>
            {Math.round((100 * month) / goal)}%
          </Line>
        )}
        {sorted(names)
          .slice(0, 5)
          .map(([name, n]) => (
            <Line key={name} name={name}>
              {n} {tr("шт.")}
            </Line>
          ))}
        {(w.branches || []).map((b) => (
          <Line key={b.id} name={b.name}>
            {money(
              sum(
                rows.filter((r) => r.branch === b.id),
                "paid",
              ),
            )}
          </Line>
        ))}
      </Panel>
      <Panel title="Помощник по данным">
        <Field
          label="Вопрос"
          value={ask}
          set={select}
          options={[
            ["top", "Что покупают чаще?"],
            ["hour", "Когда больше заказов?"],
            ["goal", "Сколько осталось до цели?"],
            ["profit", "Какая маржа?"],
          ]}
        />
        <h3>
          {ask === "goal"
            ? goal && !branch
              ? money(Math.max(0, goal - month))
              : "—"
            : !rows.length
              ? tr("Пока нет чеков")
              : ask === "top"
                ? top[0] + " · " + top[1]
                : ask === "hour"
                  ? peak[0] + ":00 · " + peak[1] + " " + tr("чеков")
                  : Math.round((gross / revenue) * 100) + "%"}
        </h3>
        <p className="muted">Расчёт по чекам кассы. Время Алматы.</p>
      </Panel>
    </>
  );
}
export function Shop({
  shop,
  after,
  customer = "",
  initial = "Касса",
  service = false,
}: {
  shop: string;
  after?: () => Promise<void>;
  customer?: string;
  initial?: string;
  service?: boolean;
}) {
  const d = useDesk("workspace", shop, after),
    w = d.data as Workspace | null;
  const [view, tab] = useState(initial),
    [loc, branch] = useState(""),
    [cid, set] = useState(customer),
    [selected, pick] = useState(""),
    [segment, group] = useState("lost");
  if (!w)
    return (
      <div className="page">
        {d.feedback}
        <Btn click={d.reload}>Обновить</Btn>
      </div>
    );
  const owner = w.role === "owner",
    manager = owner || w.role === "manager",
    analyst = w.role === "analyst";
  const tabs = analyst
    ? ["Отчёт", "Чеки"]
    : [
        "Касса",
        "Чеки",
        ...(manager
          ? ["Каталог", "Склад", "Карточки", "Предложения", "Отчёт"]
          : []),
        "Записи",
        ...(owner ? ["Условия", "Филиалы", "Сотрудники", "Журнал"] : []),
      ];
  const page = tabs.includes(view) ? view : tabs[0];
  const people = w.customers || [],
    goods = (w.products || []).filter((x) => (x.branch || "") === loc),
    receipts = w.receipts || [],
    person = people.find((x) => x.id === cid);
  const cfg = w.settings || defaults,
    notes = w.notes?.find((x) => x.client === cid);
  const lost = people.filter(
    (c) =>
      c.last &&
      Date.parse(nowDay()) - Date.parse(c.last) >= cfg.dormant * 86400000,
  );
  const active = goods.filter((x) => !x.archived && x.stock !== null);
  return (
    <div className="page">
      <div className="chips">
        {tabs.map((x) => (
          <button
            key={x}
            className={page === x ? "chip active" : "chip"}
            onClick={() => tab(x)}
          >
            {x}
          </button>
        ))}
      </div>
      <Panel title={w.company} action={<Btn click={d.reload}>Обновить</Btn>}>
        {!!w.branches?.length &&
          ["Касса", "Каталог", "Склад", "Чеки", "Отчёт"].includes(page) && (
            <Field
              optional
              label="Филиал"
              value={loc}
              set={(v) => {
                branch(v);
                pick("");
              }}
              options={[
                [
                  "",
                  page === "Чеки" || page === "Отчёт"
                    ? "Все филиалы"
                    : "Основная точка",
                ],
                ...w.branches.map((b): [string, string] => [b.id, b.name]),
              ]}
            />
          )}
        {page !== "Касса" && d.feedback}
      </Panel>
      {page === "Касса" && (
        <Register key={loc} w={w} d={d} branch={loc} customer={customer} />
      )}
      {page === "Чеки" && (
        <Panel title="Чеки">
          <Receipts
            customers={people}
            rows={receipts.filter((x) => !loc || x.branch === loc)}
            refund={manager ? (id) => d.run("refund", { id }) : undefined}
          />
        </Panel>
      )}
      {page === "Каталог" && (
        <>
          <Panel title={service ? "Новая услуга" : "Новая позиция"}>
            <Form
              busy={d.busy}
              fields={[
                ["name", "Название"],
                ["category", "Категория", "text", "", true],
                ["sku", "Артикул", "text", "", true],
                ["price", "Цена, ₸", "number"],
                ["cost", "Себестоимость, ₸", "number", "0"],
                [
                  "stock",
                  "Остаток (для услуг оставьте пустым)",
                  "number",
                  "",
                  true,
                ],
                ["threshold", "Минимум на складе", "number", "2"],
              ]}
              submit={(p) => d.run("product", { ...p, branch: loc || null })}
            />
          </Panel>
          <Panel title="Каталог">
            {goods.map((x) => (
              <Line
                key={x.id}
                name={x.name}
                hint={[
                  x.sku,
                  x.category,
                  money(x.price),
                  tr("Прибыль") + " · " + money(x.price - x.cost),
                ]
                  .filter(Boolean)
                  .join(" · ")}
              >
                <Btn click={() => d.run("archive", { id: x.id })}>
                  {x.archived ? "Вернуть" : "В архив"}
                </Btn>
              </Line>
            ))}
          </Panel>
        </>
      )}
      {page === "Склад" && (
        <Panel title="Склад">
          {!active.length && (
            <p className="muted">
              Сначала добавьте позицию в разделе «Каталог».
            </p>
          )}
          {active.map((x) => (
            <Line
              key={x.id}
              name={x.name}
              hint={
                x.stock! <= x.threshold ? (
                  <span className="neg">Пора пополнить</span>
                ) : (
                  x.sku
                )
              }
            >
              <Btn click={() => pick(x.id)}>
                {x.stock} {tr("шт.")}
              </Btn>
            </Line>
          ))}
          {selected && (
            <Form
              key={selected}
              busy={d.busy}
              fields={[
                [
                  "qty",
                  active.find((x) => x.id === selected)?.name +
                    " · " +
                    tr("Приход (+) или списание (−)"),
                  "number",
                ],
              ]}
              submit={(p) => d.run("stock", { ...p, id: selected })}
            />
          )}
        </Panel>
      )}
      {page === "Карточки" && (
        <Panel title="Карточки">
          <Field
            label="Клиент"
            value={cid}
            set={set}
            options={[
              ["", "—"],
              ...people.map((x): [string, string] => [x.id, code(x)]),
            ]}
          />
          {person && (
            <>
              <Line name={person.name} hint={person.last}>
                {money(person.balance)}
              </Line>
              <Form
                key={cid + JSON.stringify(notes) + person.name}
                fields={[
                  ["name", "Имя", "text", person.name],
                  ["tag", "Тег", "text", notes?.tag || "", true],
                  ["note", "Заметка", "text", notes?.note || "", true],
                ]}
                busy={d.busy}
                submit={(p) => d.run("note", { ...p, client: cid })}
              />
              <Receipts rows={receipts.filter((x) => x.client === cid)} />
            </>
          )}
          <Line name="Давно не приходили" hint={cfg.dormant + " " + tr("дней")}>
            {lost.length}
          </Line>
          {lost.map((c) => (
            <Line key={c.id} name={c.name} hint={c.last}>
              <Btn
                click={() => {
                  set(c.id);
                  group("one");
                  tab("Предложения");
                }}
              >
                Предложение
              </Btn>
            </Line>
          ))}
        </Panel>
      )}
      {page === "Карточки" && owner && <Import d={d} />}
      {page === "Предложения" && (
        <>
          <Panel title="Персональная акция">
            <Field
              label="Аудитория"
              value={segment}
              set={group}
              options={[
                ["lost", "Давно не приходили"],
                ["single", "Одна покупка"],
                ["vip", "VIP"],
                ["all", "Все участники"],
                ["one", "Один клиент"],
              ]}
            />
            {segment === "one" && (
              <Field
                label="Клиент"
                value={cid}
                set={set}
                options={[
                  ["", "—"],
                  ...people
                    .filter((x) => x.linked)
                    .map((x): [string, string] => [x.id, code(x)]),
                ]}
              />
            )}
            <p className="muted">
              Код отмечает участие в акции. Скидка автоматически не применяется.
            </p>
            <Form
              busy={d.busy}
              fields={[
                ["name", "Условия акции"],
                ["code", "Промокод"],
                ["ends", "Действует до", "date"],
                ["budget", "Бюджет, ₸", "number", "0"],
              ]}
              label="Отправить"
              submit={(p) =>
                d.run("offer", {
                  ...p,
                  segment,
                  client: segment === "one" ? cid || null : null,
                })
              }
            />
          </Panel>
          <Panel title="Результаты">
            {w.offers?.map((x) => {
              const rr = receipts.filter(
                (r) => r.campaign === x.id && !r.voided,
              );
              return (
                <Line
                  key={x.id}
                  name={x.title + " · " + x.code}
                  hint={
                    tr("Чеков") +
                    " · " +
                    rr.length +
                    " · " +
                    money(sum(rr, "paid"))
                  }
                >
                  {tr("После затрат")} ·{" "}
                  {money(sum(rr, "paid") - sum(rr, "cost") - x.budget)}
                </Line>
              );
            })}
          </Panel>
        </>
      )}
      {page === "Отчёт" && <Reports w={w} branch={loc} />}
      {page === "Записи" && (
        <Calendar d={d} rows={w.bookings || []} clients={people} />
      )}
      {page === "Условия" && (
        <Panel title="Условия программы">
          <Form
            key={JSON.stringify(cfg)}
            busy={d.busy}
            fields={[
              [
                "min_bill",
                "Минимальный чек для кэшбэка, ₸",
                "number",
                String(cfg.min_bill),
              ],
              ["cap", "Лимит оплаты бонусами, %", "number", String(cfg.cap)],
              [
                "vip",
                "VIP-рассылка от числа покупок",
                "number",
                String(cfg.vip),
              ],
              [
                "dormant",
                "Период отсутствия, дней",
                "number",
                String(cfg.dormant),
              ],
              ["goal", "Цель выручки на месяц, ₸", "number", String(cfg.goal)],
            ]}
            submit={(p) => d.run("settings", p)}
          />
        </Panel>
      )}
      {page === "Филиалы" && (
        <Panel title="Филиалы">
          <Form
            busy={d.busy}
            fields={[["name", "Название"]]}
            submit={(p) => d.run("branch", p)}
          />
          {w.branches?.map((b) => (
            <Line key={b.id} name={b.name} />
          ))}
        </Panel>
      )}
      {page === "Сотрудники" && (
        <Panel title="Сотрудники">
          <p className="muted">
            Сотрудник входит через подтверждённый аккаунт покупателя.
          </p>
          <Form
            busy={d.busy}
            fields={[
              ["email", "Email", "email"],
              [
                "permission",
                "Роль",
                [
                  ["cashier", "Кассир"],
                  ["manager", "Менеджер"],
                  ["analyst", "Аналитик"],
                ],
                "cashier",
              ],
            ]}
            submit={(p) => d.run("team", p)}
          />
          {w.team?.map((t) => (
            <Line
              key={t.member}
              name={t.name}
              hint={t.email + " · " + t.permission}
            >
              <Btn
                click={() =>
                  d.run("team", { permission: "remove", id: t.member })
                }
              >
                Отозвать
              </Btn>
            </Line>
          ))}
        </Panel>
      )}
      {page === "Журнал" && (
        <Panel title="Журнал">
          {w.logs?.map((l) => (
            <Line
              key={l.id}
              name={tr(l.kind) + " · " + (l.detail || "")}
              hint={
                date(l.at) +
                " · " +
                (l.actor === shop
                  ? tr("Владелец")
                  : w.team?.find((t) => t.member === l.actor)?.name ||
                    l.actor?.slice(0, 8))
              }
            />
          ))}
        </Panel>
      )}
    </div>
  );
}
