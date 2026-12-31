import { Training } from "./Training";
import { Requests } from "./Checkout";
import React, { useState } from "react";
import {
  useDesk,
  Line,
  Btn,
  Form,
  Panel,
  Receipts,
  Support,
  Calendar,
  Row,
  date,
  Field,
  Ticket,
} from "./core";
import { Shop } from "./Shop";
import { money } from "../utils";
import { tr } from "../i18n";

export function PortalTools({
  cards,
  viewer,
  onRequest,
  refresh,
}: {
  cards: Row[];
  viewer: string;
  onRequest: () => void;
  refresh: () => Promise<void>;
}) {
  const d = useDesk("inbox", undefined, refresh),
    [tab, set] = useState(""),
    [choice, pick] = useState("");
  const card = cards.find((x) => x.id === choice) || cards[0],
    data = d.data;
  const sync = React.useCallback(async () => {
    await Promise.all([refresh(), d.reload()]);
  }, [refresh, d.reload]);
  return (
    <>
      <Requests onRequest={onRequest} refresh={sync} />
      <div className="chips" style={{ flexWrap: "wrap" }}>
        <Training id={viewer} role="buyer" />
        {[
          ...(cards.length
            ? ["Мои чеки", "Бонусы", "Предложения", "Записи"]
            : []),
          "Поддержка",
        ].map((t) => (
          <button
            key={t}
            className={tab === t ? "chip active" : "chip"}
            onClick={() => set(t === tab ? "" : t)}
          >
            {t}
          </button>
        ))}
        {data?.jobs?.map((j: Row) => (
          <button
            key={j.shop}
            className="chip"
            onClick={() => set(tab === j.shop ? "" : j.shop)}
          >
            {tr("Работа")} · {j.name}
          </button>
        ))}
      </div>
      {tab && (
        <div className="page">
          {tab !== "Записи" && d.feedback}
          {tab === "Поддержка" ? (
            <Support d={d} />
          ) : data?.jobs?.some((j: Row) => j.shop === tab) ? (
            <>
              <Training key={tab} id={viewer + tab} role="staff" />
              <Shop key={tab} shop={tab} after={refresh} />
            </>
          ) : (
            card && (
              <>
                <Panel title={tab}>
                  <Field
                    value={card.id}
                    set={pick}
                    label="Компания"
                    options={cards.map((x) => [x.id, x.company_name])}
                  />
                  {tab === "Предложения" && (
                    <>
                      {!(data?.offers || []).some(
                        (o: Row) => o.shop === card.company_id,
                      ) && <p>Пока нет предложений</p>}
                      {data?.offers
                        ?.filter((o: Row) => o.shop === card.company_id)
                        .map((o: Row) => (
                          <Line key={o.id} name={o.title} hint={o.ends}>
                            {o.code}{" "}
                            {o.discount > 0 ? "−" + o.discount + "%" : ""}
                          </Line>
                        ))}
                    </>
                  )}
                  {tab === "Мои чеки" && (
                    <Receipts
                      rows={(data?.receipts || []).filter(
                        (r: Row) => r.client === card.id,
                      )}
                    />
                  )}
                  {tab === "Бонусы" && (
                    <>
                      <Line
                        name={card.company_name}
                        hint="Бонусы действуют только в этой компании"
                      >
                        {money(card.bonuses_balance)}
                      </Line>
                      <p className="muted">
                        Сумму вводит кассир. Подтвердите запрос в кабинете в
                        течение трёх минут.
                      </p>
                      {data?.receipts
                        ?.filter((r: Row) => r.client === card.id)
                        .map((r: Row) => (
                          <Line
                            key={r.id}
                            name={date(r.at)}
                            hint={
                              r.voided ? tr("Возврат") : "#" + r.id.slice(0, 8)
                            }
                          >
                            {r.voided
                              ? "0"
                              : "+" + money(r.earned) + " / −" + money(r.used)}
                          </Line>
                        ))}
                    </>
                  )}
                </Panel>
                {tab === "Записи" && (
                  <Calendar
                    key={card.id}
                    d={d}
                    rows={(data?.bookings || []).filter(
                      (b: Row) => b.client === card.id,
                    )}
                    member={card.id}
                    shop={card.company_id}
                  />
                )}
              </>
            )
          )}
        </div>
      )}
    </>
  );
}
export function AdminTools() {
  const d = useDesk("admin"),
    [open, set] = useState(false);
  return (
    <Panel
      title="Операции платформы"
      action={
        <Btn
          click={() => {
            set(!open);
            d.reload();
          }}
        >
          {open ? "Закрыть" : "Подробнее"}
        </Btn>
      }
    >
      {d.feedback}
      {open && (
        <>
          <Line name="Чеков">{d.data?.count}</Line>
          <Line name="Возвраты">{d.data?.refunds}</Line>
          <h3>Регистрации по дням</h3>
          {d.data?.daily?.map((r: Row) => (
            <Line key={r.day} name={r.day}>
              {r.registrations}
            </Line>
          ))}
          {d.data?.tickets?.map((t: Ticket) => (
            <div key={t.id}>
              <Line name={t.body} hint={date(t.at)} />
              {t.reply ? (
                <p>{t.reply}</p>
              ) : (
                <Form
                  label="Отправить"
                  busy={d.busy}
                  fields={[["text", "Ответ"]]}
                  submit={(p) => d.run("reply", { ...p, id: t.id })}
                />
              )}
            </div>
          ))}
          {d.data?.logs?.map((a: Row) => (
            <Line key={a.id} name={a.kind} hint={date(a.at)}>
              {a.shop?.slice(0, 8)}
            </Line>
          ))}
        </>
      )}
    </Panel>
  );
}
export function Help() {
  const desk = useDesk("inbox");
  return (
    <>
      {desk.feedback}
      <Support d={desk} />
    </>
  );
}
