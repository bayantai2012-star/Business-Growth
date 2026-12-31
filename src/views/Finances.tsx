import { invoke, Panel, Line, Row } from "../operations/core";
import { money } from "../utils";
import React, { useState } from "react";
import {
  Plus,
  Receipt,
  Trash2,
  TrendingDown,
  TrendingUp,
  Wallet,
} from "lucide-react";
import type { NewTransaction, Transaction, TransactionType } from "../types";
import { compact, dateNow } from "../utils";
import {
  Empty,
  Input,
  Modal,
  Segmented,
  Spinner,
  Stat,
} from "../components/ui";
import { TxRow } from "./Home";

const CATEGORIES: Record<TransactionType, string[]> = {
  income: ["Продажи", "Доставка", "Кейтеринг", "Прочее"],
  expense: ["Аренда", "Зарплата", "Закупки", "Маркетинг", "Коммуналка"],
};

export default function FinancesView({
  transactions,
  totalIncome,
  totalExpense,
  netProfit,
  onAddTransaction,
  onDeleteTransaction,
}: {
  transactions: Transaction[];
  totalIncome: number;
  totalExpense: number;
  netProfit: number;
  onAddTransaction: (d: NewTransaction) => Promise<void>;
  onDeleteTransaction: (id: string) => Promise<void>;
}) {
  const [open, setOpen] = useState(false);
  const [filter, setFilter] = useState<"all" | TransactionType>("all");
  const list = transactions.filter(
    (t) => filter === "all" || t.type === filter,
  );
  const [costs, set] = React.useState<Row[] | null>(null);
  React.useEffect(() => {
    let live = true;
    invoke("costs")
      .then((rows) => {
        if (live) set(rows);
      })
      .catch(() => {
        if (live) set(null);
      });
    return () => {
      live = false;
    };
  }, [transactions]);
  const ids = new Set(transactions.map((t) => t.id));
  const purchases = transactions
    .filter(
      (t) =>
        t.type === "expense" && t.category.trim().toLowerCase() === "закупки",
    )
    .reduce((a, t) => a + t.amount, 0);
  const cost = (costs || []).reduce(
    (a, t) => a + (ids.has(t.id) ? Number(t.cost) : 0),
    0,
  );

  return (
    <div className="page">
      <div className="stat-grid">
        <Stat
          title="Доходы"
          value={totalIncome}
          format={compact}
          icon={<TrendingUp size={18} />}
          tone="lime"
        />
        <Stat
          title="Расходы"
          value={totalExpense}
          format={compact}
          icon={<TrendingDown size={18} />}
          tone="pink"
        />
        <Stat
          title="Денежный поток"
          value={netProfit}
          format={compact}
          icon={<Wallet size={18} />}
          tone={netProfit >= 0 ? "violet" : "red"}
        />
        <Stat
          title="Операций"
          value={transactions.length}
          icon={<Receipt size={18} />}
          tone="cyan"
        />
      </div>

      <Panel title="Расчёт прибыли">
        {costs ? (
          <>
            <Line name="Закупки">{money(purchases)}</Line>
            <Line name="Себестоимость">{money(cost)}</Line>
            <Line name="Прочие расходы">{money(totalExpense - purchases)}</Line>
            <Line name="Прибыль до налогов">
              {money(netProfit + purchases - cost)}
            </Line>
            <p className="muted">
              Закупки учитываются в движении денег. Для прибыли вычитаем
              себестоимость из чеков и прочие расходы. Без указанной
              себестоимости прибыль завышена.
            </p>
          </>
        ) : (
          <p>Нет данных о себестоимости</p>
        )}
      </Panel>
      <div className="card">
        <div className="card-head">
          <h2 className="card-title">Операции</h2>
          <button
            className="btn btn-primary btn-sm"
            onClick={() => setOpen(true)}
          >
            <Plus size={16} /> Добавить
          </button>
        </div>
        <Segmented
          value={filter}
          onChange={setFilter}
          options={[
            { value: "all", label: "Все" },
            { value: "income", label: "Доходы" },
            { value: "expense", label: "Расходы" },
          ]}
        />
        {list.length === 0 ? (
          <Empty
            icon={<Receipt size={22} />}
            title="Операций нет"
            text="Добавьте доход или расход — прибыль посчитается сама."
          />
        ) : (
          <div className="list mt">
            {list.map((t) => (
              <TxRow
                key={t.id}
                t={t}
                action={
                  /^Чек [a-f0-9]{8}$/i.test(t.description || "") ||
                  costs?.some((c) => c.id === t.id) ? (
                    <span>Касса</span>
                  ) : (
                    <button
                      className="icon-btn danger sm"
                      aria-label="Удалить операцию"
                      onClick={() => {
                        if (window.confirm("Удалить операцию?"))
                          onDeleteTransaction(t.id);
                      }}
                    >
                      <Trash2 size={14} />
                    </button>
                  )
                }
              />
            ))}
          </div>
        )}
      </div>

      {open && (
        <TransactionModal
          onClose={() => setOpen(false)}
          onSubmit={onAddTransaction}
        />
      )}
    </div>
  );
}

function TransactionModal({
  onClose,
  onSubmit,
}: {
  onClose: () => void;
  onSubmit: (d: NewTransaction) => Promise<void>;
}) {
  const [type, setType] = useState<TransactionType>("income");
  const [amount, setAmount] = useState("");
  const [category, setCategory] = useState("Продажи");
  const [date, setDate] = useState(dateNow());
  const [description, setDescription] = useState("");
  const [saving, setSaving] = useState(false);

  return (
    <Modal title="Новая операция" onClose={onClose}>
      <form
        onSubmit={async (e) => {
          e.preventDefault();
          const value = Number(amount.replace(",", "."));
          if (!value || value <= 0) return;
          setSaving(true);
          try {
            await onSubmit({
              type,
              amount: value,
              category,
              date,
              description: description.trim(),
            });
            onClose();
          } catch {
            /* notice is displayed by App */
          } finally {
            setSaving(false);
          }
        }}
      >
        <Segmented
          value={type}
          onChange={(v) => {
            setType(v);
            setCategory(CATEGORIES[v][0]);
          }}
          options={[
            { value: "income", label: "Доход" },
            { value: "expense", label: "Расход" },
          ]}
        />
        <div className="amount-input">
          <input
            autoFocus
            inputMode="decimal"
            value={amount}
            placeholder="0"
            onChange={(e) => setAmount(e.target.value.replace(/[^\d.,]/g, ""))}
            aria-label="Сумма"
          />
          <span>₸</span>
        </div>
        <div className="chips center">
          {CATEGORIES[type].map((c) => (
            <button
              key={c}
              type="button"
              className={category === c ? "chip active" : "chip"}
              onClick={() => setCategory(c)}
            >
              {c}
            </button>
          ))}
        </div>
        <div className="form-row">
          <Input label="Категория" value={category} onChange={setCategory} />
          <Input label="Дата" type="date" value={date} onChange={setDate} />
        </div>
        <Input
          label="Комментарий"
          required={false}
          value={description}
          onChange={setDescription}
          placeholder="Например: выручка за смену"
        />
        <div className="modal-actions">
          <button type="button" className="btn btn-secondary" onClick={onClose}>
            Отмена
          </button>
          <button
            type="submit"
            className="btn btn-primary"
            disabled={saving || !amount}
          >
            {saving ? <Spinner /> : "Добавить"}
          </button>
        </div>
      </form>
    </Modal>
  );
}
