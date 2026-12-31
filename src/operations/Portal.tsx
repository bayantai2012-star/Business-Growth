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
  refresh,
}: {
  cards: Row[];
  refresh: () => Promise<void>;
}) {
  const d = useDesk("inbox", undefined, refresh),
    [tab, set] = useState(""),
    [choice, pick] = useState("");
  const card = cards.find((x) => x.id === choice) || cards[0],
    data = d.data;
  const approval = data?.approvals?.find((a: Row) => a.client === card?.id);
  return (
    <>
      <div className="chips">
        {[
          ...(cards.length
            ? ["Мои чеки", "Подтвердить списание", "Записи"]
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
          {d.feedback}
          {tab === "Поддержка" ? (
            <Support d={d} />
          ) : data?.jobs?.some((j: Row) => j.shop === tab) ? (
            <Shop key={tab} shop={tab} after={refresh} />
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
                  {tab === "Мои чеки" && (
                    <>
                      {data?.offers
                        ?.filter((o: Row) => o.shop === card.company_id)
                        .map((o: Row) => (
                          <Line key={o.id} name={o.title} hint={o.ends}>
                            {o.code}
                          </Line>
                        ))}
                      <Receipts
                        rows={(data?.receipts || []).filter(
                          (r: Row) => r.client === card.id,
                        )}
                      />
                    </>
                  )}
                  {tab === "Подтвердить списание" && (
                    <>
                      <Line
                        name={card.company_name}
                        hint="Разрешение на одну покупку действует 3 минуты"
                      >
                        {money(card.bonuses_balance)}
                      </Line>
                      {approval ? (
                        <Line
                          name={money(approval.amount)}
                          hint={date(approval.expires)}
                        >
                          <Btn
                            click={() =>
                              d.run("approve", { client: card.id, use: 0 })
                            }
                          >
                            Отозвать
                          </Btn>
                        </Line>
                      ) : (
                        <Form
                          key={card.id}
                          busy={d.busy}
                          label="Подтвердить"
                          fields={[["use", "Сумма бонусов, ₸", "number"]]}
                          submit={(p) =>
                            d.run("approve", { ...p, client: card.id })
                          }
                        />
                      )}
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
