import React, { useState, useEffect, useRef } from "react";
import { Scanner } from "./Tools";
import {
  Desk,
  Workspace,
  Btn,
  Line,
  Panel,
  Field,
  code,
  defaults,
  cash,
  invoke,
  Row,
} from "./core";
import { money, storage, errorText, clientCode } from "../utils";
import { tr } from "../i18n";
type Draft = {
  cart: Record<string, number>;
  quick: string;
  name: string;
  cost: string;
  cid: string;
  used: string;
  promo: string;
  payment: string;
  id: string;
  asked: boolean;
};
function fresh(cid = ""): Draft {
  return {
    cart: {},
    quick: "",
    name: "",
    cost: "",
    cid,
    used: "",
    promo: "",
    payment: "card",
    id: crypto.randomUUID(),
    asked: false,
  };
}
function load(key: string, cid: string) {
  try {
    const old = JSON.parse(storage.get(key) || "null");
    if (old?.id)
      return cid && old.cid !== cid && !old.asked
        ? { ...old, cid, used: "", promo: "", id: crypto.randomUUID() }
        : old;
  } catch {}
  return fresh(cid);
}
export function Timer({ expires }: { expires: string }) {
  const [now, tick] = useState(Date.now);
  useEffect(() => {
    const t = setInterval(() => tick(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);
  const n = Math.max(0, Math.ceil((Date.parse(expires) - now) / 1000));
  return (
    <b>
      {Math.floor(n / 60)}:{String(n % 60).padStart(2, "0")}
    </b>
  );
}
export function Requests({
  refresh,
  onRequest,
}: {
  onRequest: () => void;
  refresh: () => Promise<void>;
}) {
  const [rows, set] = useState<Row[]>([]),
    [err, fail] = useState(""),
    [busy, wait] = useState(false);
  const seen = useRef(false),
    panel = useRef<HTMLDivElement>(null);
  useEffect(() => {
    let ok = true,
      working = false;
    async function check() {
      if (document.hidden || working) return;
      working = true;
      try {
        const r = await invoke("pending");
        if (ok) {
          if (!seen.current && r.length) {
            onRequest();
            setTimeout(
              () => panel.current?.scrollIntoView({ block: "center" }),
              120,
            );
          }
          set(r);
          if (seen.current && !r.length) await refresh();
          seen.current = r.length > 0;
          fail("");
        }
      } catch (e) {
        if (ok) fail(errorText(e));
      } finally {
        working = false;
      }
    }
    check();
    const t = setInterval(check, 3500);
    window.addEventListener("focus", check);
    return () => {
      ok = false;
      clearInterval(t);
      window.removeEventListener("focus", check);
    };
  }, [refresh, onRequest]);
  async function decide(id: string, op: string) {
    wait(true);
    try {
      await invoke(op, { id });
      set(await invoke("pending"));
      fail("");
    } catch (e) {
      fail(errorText(e));
    } finally {
      wait(false);
    }
  }
  return (
    <>
      {!!rows.length && <div ref={panel} />}
      {err && (
        <p role="alert" className="neg">
          {tr(err)}
        </p>
      )}
      {rows.map((r) => (
        <Panel key={r.id} title={r.shop} action={<Timer expires={r.expires} />}>
          <Line name="Стоимость покупки">{money(r.due + r.amount)}</Line>
          <Line name="Списать бонусы">{money(r.amount)}</Line>
          <Line name="К оплате">{money(r.due)}</Line>
          <Line name="Баланс после покупки">
            {money(r.balance - r.amount + r.earned)}
          </Line>
          <div className="row wrap gap">
            {r.state === "yes" ? (
              <b className="pos">Подтверждено. Ждём кассира.</b>
            ) : (
              <Btn primary disabled={busy} click={() => decide(r.id, "yes")}>
                Подтвердить
              </Btn>
            )}
            <Btn disabled={busy} click={() => decide(r.id, "no")}>
              {r.state === "yes" ? "Отозвать" : "Отклонить"}
            </Btn>
          </div>
        </Panel>
      ))}
    </>
  );
}
export function Register({
  w,
  d,
  branch,
  customer,
  shop,
  catalog,
}: {
  w: Workspace;
  d: Desk;
  branch: string;
  customer: string;
  shop: string;
  catalog: () => void;
}) {
  const key = ["bg31", w.viewer, shop, branch].join(":");
  const [x, set] = useState<Draft>(() => load(key, customer)),
    [step, go] = useState(x.asked ? 2 : 0),
    [find, lookup] = useState(""),
    [q, search] = useState(""),
    [status, state] = useState<Row>({}),
    [err, fail] = useState(""),
    [busy, wait] = useState(false),
    [done, finish] = useState<Row | null>(null);
  const lock = useRef(false);
  function save(next: Draft) {
    storage.set(key, JSON.stringify(next));
    set(next);
  }
  function edit(change: Partial<Draft>) {
    if (lock.current || x.asked) return;
    fail("");
    save({ ...x, ...change, id: crypto.randomUUID() });
  }
  const people = w.customers || [],
    person = people.find((c) => c.id === x.cid),
    cfg = w.settings || defaults;
  const goods = (w.products || []).filter(
    (a) => !a.archived && (a.branch || "") === branch,
  );
  const basket = goods.filter((a) => x.cart[a.id] > 0);
  const missing = Object.keys(x.cart).some(
    (id) => x.cart[id] > 0 && !goods.some((a) => a.id === id),
  );
  const gross = cash(
    basket.reduce((s, a) => s + x.cart[a.id] * a.price, Number(x.quick)),
  );
  const promo =
    person && x.promo.trim()
      ? (w.offers || []).find((p) => p.code === x.promo.trim().toUpperCase())
      : null;
  const savings = cash((gross * (promo?.discount || 0)) / 100);
  const spend = person ? Number(x.used) : 0,
    due = cash(gross - savings - spend);
  const earned = person && due >= cfg.min_bill ? cash((due * w.rate) / 100) : 0;
  const limit = Math.max(
    0,
    Math.min(
      person?.balance || 0,
      cash(((gross - savings) * cfg.cap) / 100),
      cash(gross - savings - 0.01),
    ),
  );
  const needs = x.asked || (!!person?.linked && spend > 0);
  const items: Row[] = basket.map((a) => ({ id: a.id, qty: x.cart[a.id] }));
  if (Number(x.quick) > 0)
    items.push({
      id: "quick",
      name: x.name || "Быстрая продажа",
      qty: 1,
      price: Number(x.quick),
      cost: Number(x.cost),
    });
  const payload = {
    shop,
    branch: branch || null,
    id: x.id,
    client: x.cid || null,
    items,
    expected: gross,
    use: spend,
    savings,
    code: person ? x.promo : "",
    payment: x.payment,
  };
  const invalid =
    ![Number(x.quick), Number(x.cost)].every(
      (v) => v === cash(v) && v >= 0 && v <= 999999999,
    ) ||
    missing ||
    basket.some((a) => a.stock !== null && x.cart[a.id] > a.stock) ||
    Number(x.quick) < 0 ||
    Number(x.cost) < 0 ||
    gross <= 0 ||
    !Number.isFinite(gross);
  function pick(v: string) {
    lookup(v);
    const hits = people.filter(
      (c) => clientCode(c.id) === v.toUpperCase().replace("#", ""),
    );
    edit({ cid: hits.length === 1 ? hits[0].id : "", used: "", promo: "" });
  }
  useEffect(() => {
    if (!x.asked) return;
    let live = true,
      seq = 0;
    async function poll() {
      if (document.hidden) return;
      const n = ++seq;
      try {
        const a = await invoke("status", { id: x.id, shop });
        if (live && n === seq) {
          state(a);
          fail("");
        }
      } catch (e) {
        if (live) fail(errorText(e));
      }
    }
    poll();
    const t = setInterval(poll, 3000);
    return () => {
      live = false;
      clearInterval(t);
    };
  }, [shop, x.asked, x.id]);
  async function act(op: string) {
    if (lock.current) return;
    lock.current = true;
    wait(true);
    fail("");
    try {
      const res = await invoke(op, payload);
      if (op === "request") {
        state(res);
        save({ ...x, asked: true });
      }
      if (op === "withdraw") {
        state({});
        save({ ...x, asked: false, id: crypto.randomUUID() });
        go(1);
      }
      if (op === "sale") {
        storage.remove(key);
        finish({ id: x.id, paid: due, earned, ...res });
        set(fresh());
        lookup("");
        search("");
        go(0);
        state({});
        await d.reload();
        await d.after?.();
      }
    } catch (e) {
      fail(errorText(e));
    } finally {
      lock.current = false;
      wait(false);
    }
  }
  if (done)
    return (
      <Panel title="Продажа записана">
        <Line name={"#" + done.id.slice(0, 8)}>{money(done.paid)}</Line>
        <Line name="Начислено">{money(done.earned)}</Line>
        <Btn primary click={() => finish(null)}>
          Следующая продажа
        </Btn>
      </Panel>
    );
  return (
    <Panel
      title={["1 / 3 · Заказ", "2 / 3 · Покупатель", "3 / 3 · Оплата"][step]}
      action={
        !x.asked && (gross > 0 || missing) ? (
          <Btn
            disabled={busy}
            click={() => {
              if (window.confirm(tr("Очистить этот заказ?"))) {
                storage.remove(key);
                set(fresh());
                lookup("");
                state({});
                fail("");
                go(0);
              }
            }}
          >
            Очистить
          </Btn>
        ) : null
      }
    >
      {step === 0 && (
        <>
          <Field
            label="Быстрая продажа · сумма, ₸"
            type="number"
            min={0}
            optional
            value={x.quick}
            set={(quick) => edit({ quick })}
          />
          <p className="muted">
            Введите сумму или добавьте товары ниже. Если заполнить оба варианта,
            суммы сложатся.
          </p>
          {Number(x.quick) > 0 && (
            <div className="form-row">
              <Field
                label="Название (по желанию)"
                optional
                value={x.name}
                set={(name) => edit({ name })}
              />
              <Field
                label="Себестоимость, ₸"
                optional
                type="number"
                min={0}
                value={x.cost}
                set={(cost) => edit({ cost })}
              />
            </div>
          )}
          {!!goods.length && (
            <Field
              label="Поиск по названию или артикулу"
              optional
              value={q}
              set={search}
            />
          )}
          {goods
            .filter(
              (a) =>
                x.cart[a.id] ||
                [a.name, a.sku]
                  .join(" ")
                  .toLowerCase()
                  .includes(q.toLowerCase()),
            )
            .map((a) => (
              <Line
                key={a.id}
                name={a.name}
                hint={
                  money(a.price) +
                  (a.stock === null ? "" : " · " + a.stock + " " + tr("шт."))
                }
              >
                {x.cart[a.id] > 0 && (
                  <>
                    <Btn
                      click={() =>
                        edit({ cart: { ...x.cart, [a.id]: x.cart[a.id] - 1 } })
                      }
                    >
                      −
                    </Btn>
                    <b>{x.cart[a.id]}</b>
                  </>
                )}
                <Btn
                  disabled={a.stock !== null && (x.cart[a.id] || 0) >= a.stock}
                  primary
                  click={() =>
                    edit({
                      cart: { ...x.cart, [a.id]: (x.cart[a.id] || 0) + 1 },
                    })
                  }
                >
                  +
                </Btn>
              </Line>
            ))}
          {w.role !== "cashier" && (
            <Btn click={catalog}>Добавить в каталог</Btn>
          )}
          {invalid && gross > 0 && !missing && (
            <p role="alert" className="neg">
              Проверьте количество и сумму. После запятой допустимы две цифры.
            </p>
          )}
          {missing && (
            <p className="neg">Товар больше не доступен. Очистите заказ.</p>
          )}
          <Line name="Итого">{money(gross)}</Line>
          <div className="row gap wrap">
            <Btn primary disabled={invalid} click={() => go(1)}>
              Далее
            </Btn>
            {!x.cid && (
              <Btn disabled={invalid} click={() => go(2)}>
                Сразу без карты
              </Btn>
            )}
          </div>
        </>
      )}
      {step === 1 && (
        <>
          <p className="muted">
            Для кэшбэка отсканируйте QR покупателя или выберите клиента. Гостю
            карта не нужна.
          </p>
          <Scanner accept={pick} />
          <Field label="Код или имя клиента" optional value={find} set={pick} />
          <Field
            label="Клиент"
            optional
            value={x.cid}
            set={(cid) => {
              lookup("");
              edit({ cid, used: "", promo: "" });
            }}
            options={[
              ["", "Без карты"],
              ...people
                .filter(
                  (c) =>
                    c.id === x.cid ||
                    code(c)
                      .toLowerCase()
                      .includes(find.replace("#", "").toLowerCase()),
                )
                .map((c): [string, string] => [c.id, code(c)]),
            ]}
          />
          {find && !person && (
            <p className="muted">
              Проверьте код или выберите клиента из списка.
            </p>
          )}{" "}
          {person && (
            <>
              <Field
                label="Промокод"
                optional
                value={x.promo}
                set={(promo) => edit({ promo })}
              />
              {!!x.promo.trim() && !promo && (
                <p className="neg">Код не найден. Исправьте или удалите его.</p>
              )}
              <Line
                name="Доступно"
                hint={tr("Баланс") + " · " + money(person.balance)}
              >
                {money(limit)}
              </Line>
              <Field
                type="number"
                optional
                min={0}
                max={limit}
                label="Списать бонусы"
                value={x.used}
                set={(used) => edit({ used })}
              />
              {spend !== cash(spend) && (
                <p className="neg">После запятой допустимы две цифры.</p>
              )}{" "}
              {spend > limit && (
                <p className="neg">Сумма больше доступного лимита</p>
              )}
            </>
          )}
          <div className="row gap wrap">
            <Btn click={() => go(0)}>Назад</Btn>
            <Btn
              primary
              disabled={
                !!person &&
                (invalid ||
                  spend !== cash(spend) ||
                  spend < 0 ||
                  spend > limit ||
                  (!!x.promo.trim() && !promo))
              }
              click={() => {
                if (!person) {
                  lookup("");
                  edit({ cid: "", used: "", promo: "" });
                }
                go(2);
              }}
            >
              {person ? "К оплате" : "Продолжить без карты"}
            </Btn>
          </div>
        </>
      )}
      {step === 2 && (
        <>
          <Line name={person ? code(person) : tr("Без карты")}>
            {money(gross)}
          </Line>
          {savings > 0 && <Line name="Скидка">−{money(savings)}</Line>}
          {spend > 0 && <Line name="Списать бонусы">−{money(spend)}</Line>}
          {person && <Line name="Кэшбэк">+{money(earned)}</Line>}
          <Line name="К оплате">
            <b>{money(due)}</b>
          </Line>
          {!x.asked ? (
            <Field
              label="Способ оплаты"
              value={x.payment}
              set={(payment) => edit({ payment })}
              options={[
                ["card", "Карта"],
                ["cash", "Наличные"],
                ["qr", "QR"],
              ]}
            />
          ) : (
            <Line name="Способ оплаты">
              {tr(
                ({ card: "Карта", cash: "Наличные", qr: "QR" } as Row)[
                  x.payment
                ],
              )}
            </Line>
          )}
          <p className="muted">
            Примите деньги наличными, на терминале или через банковский QR. Сайт
            только записывает оплату.
          </p>
          {needs && x.asked && (
            <Line
              name={
                status.state === "yes"
                  ? "Покупатель подтвердил"
                  : status.state === "pending"
                    ? "Ждём подтверждения в кабинете покупателя"
                    : status.state === "no"
                      ? "Покупатель отказался"
                      : "Запрос неактивен"
              }
            >
              {status.expires && <Timer expires={status.expires} />}
            </Line>
          )}
          {invalid && (
            <p className="neg">Проверьте остатки товара и сумму заказа</p>
          )}
          <div className="row gap wrap">
            <Btn
              disabled={busy}
              click={() => (x.asked ? act("withdraw") : go(1))}
            >
              {x.asked ? "Снять запрос" : "Назад"}
            </Btn>
            {needs && !x.asked ? (
              <Btn
                primary
                disabled={busy || invalid}
                click={() => act("request")}
              >
                Запросить списание
              </Btn>
            ) : (
              <Btn
                primary
                disabled={
                  busy ||
                  invalid ||
                  (needs &&
                    (status.state !== "yes" ||
                      Date.parse(status.expires) <= Date.now())) ||
                  (!!x.cid && !person)
                }
                click={() => act("sale")}
              >
                Оплата получена · Записать
              </Btn>
            )}
          </div>
        </>
      )}
      {err && (
        <p role="alert" className="neg">
          {tr(err)}
        </p>
      )}
    </Panel>
  );
}
