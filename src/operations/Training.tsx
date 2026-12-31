import React, { useState } from "react";
import { Modal } from "../components/ui";
import { getLang, tr } from "../i18n";
import { storage, money } from "../utils";
import { Line, Btn, Field } from "./core";
const tips: Record<string, string> = {
  dashboard:
    "Первая продажа? Откройте кассу и введите сумму. Товар и карту добавлять необязательно.",
  clients:
    "Выберите клиента для продажи. В карточках доступны заметки, чеки и импорт.",
  campaigns: "В предложениях можно отправить персональный промокод со скидкой.",
  analytics: "Откройте отчёт для разбора продаж по чекам и себестоимости.",
  profile:
    "В управлении находятся условия бонусов, филиалы, сотрудники, смены и журнал.",
  stock: "Создайте товар в каталоге кассы и задайте начальный остаток.",
  finances:
    "Продажи из кассы попадают сюда автоматически. Возврат оформляйте в чеках.",
  qr: "Покупатель сканирует этот QR, чтобы присоединиться. На кассе сканируйте его карту.",
  bookings: "Запись бронирует время. Оплату за услугу проведите через кассу.",
  register:
    "Начните с суммы. Черновик хранится на этом устройстве отдельно для каждого филиала.",
};
export function Tip({ page, id }: { page: string; id: string }) {
  const key = "bg31:tip:" + id + page;
  const [hide, close] = useState(!!storage.get(key));
  return hide || !tips[page] ? null : (
    <div className="row gap wrap">
      <p className="muted">{tr(tips[page])}</p>
      <Btn
        click={() => {
          storage.set(key, "1");
          close(true);
        }}
      >
        Понятно
      </Btn>
    </div>
  );
}
type Role = "owner" | "buyer" | "staff";
const order = {
  owner: [
    "home",
    "create",
    "price",
    "cart",
    "card",
    "earn",
    "pay",
    "receipt",
    "finance",
    "report",
    "offer",
    "join",
  ],
  buyer: [
    "join",
    "show",
    "earn",
    "confirm",
    "balance",
    "receipt",
    "offers",
    "shops",
  ],
  staff: ["find", "cart", "card", "use", "pay", "receipt"],
};
const words: Record<string, string[]> = {
  home: [
    "Главная|Overview|Басты бет",
    "В учебной кофейне пока 0 продаж. Откройте кассу.|No demo sales yet. Open checkout.|Оқу кофеханасында сатылым әлі жоқ. Кассаны ашыңыз.",
    "Касса|Checkout|Касса",
  ],
  create: [
    "Каталог|Catalog|Каталог",
    "Создайте товар. Введите название напитка.|Enter a drink name to create a product.|Сусын атауын енгізіңіз.",
    "Добавить товар|Add product|Тауар қосу",
  ],
  price: [
    "Цена и себестоимость|Price and cost|Баға және өзіндік құн",
    "Установите цену 1500 ₸ и себестоимость 600 ₸.|Set the price to 1500 ₸ and cost to 600 ₸.|Бағасы 1500 ₸, өзіндік құны 600 ₸ болсын.",
    "Сохранить|Save|Сақтау",
  ],
  find: [
    "Поиск|Search|Іздеу",
    "Найдите капучино. Введите первые три буквы.|Find Cappuccino. Type the first three letters.|Капучиноны табу үшін алғашқы үш әріпті жазыңыз.",
    "Найти|Search|Іздеу",
  ],
  cart: [
    "Заказ|Order|Тапсырыс",
    "Добавьте один напиток кнопкой + и проверьте сумму.|Tap + to add one drink and check the total.|+ арқылы бір сусын қосып, соманы тексеріңіз.",
    "Далее|Next|Келесі",
  ],
  card: [
    "Покупатель|Customer|Сатып алушы",
    "Введите код 12AB34 с карты Айши. Гостя можно обслужить без карты.|Enter 12AB34 from Aisha’s card. Guests can skip this.|Айшаның карта кодын енгізіңіз — 12AB34. Қонаққа карта қажет емес.",
    "Выбрать карту|Select card|Картаны таңдау",
  ],
  earn: [
    "Кэшбэк|Cashback|Кэшбэк",
    "За покупку 1500 ₸ начисляется 5%. Сколько это в тенге?|How much is 5% of 1500 ₸ in tenge?|1500 ₸ сомасының 5%-ы қанша теңге?",
    "Проверить|Check|Тексеру",
  ],
  use: [
    "Бонусы|Rewards|Бонустар",
    "Айша просит списать 100 ₸ из 800 ₸. Введите 100 и отправьте запрос.|Aisha asks to use 100 ₸ of 800 ₸. Enter 100 and send a request.|Айша 800 ₸ ішінен 100 ₸ жұмсағысы келеді. 100 енгізіп, сұрау жіберіңіз.",
    "Запросить списание|Request approval|Сұрау жіберу",
  ],
  pay: [
    "Оплата|Payment|Төлем",
    "Выберите способ оплаты. В настоящей кассе сначала примите деньги.|Choose the payment method. In real checkout collect payment first.|Төлем әдісін таңдаңыз. Нақты кассада алдымен ақшаны алыңыз.",
    "Оплата получена · Записать|Paid · Record|Төлем алынды · Жазу",
  ],
  receipt: [
    "Мои чеки|Receipts|Түбіртектер",
    "Откройте учебный чек и проверьте начисление.|Open the practice receipt and check rewards.|Оқу түбіртегін ашып, бонусты тексеріңіз.",
    "Готово|Done|Дайын",
  ],
  finance: [
    "Финансы|Finances|Қаржы",
    "В доходах уже есть 1500 ₸. Сколько останется после вычета себестоимости 600 ₸?|Income already includes 1500 ₸. How much remains after 600 ₸ in costs?|Кіріс 1500 ₸. Өзіндік құны 600 ₸ болса, қанша қалады?",
    "Проверить|Check|Тексеру",
  ],
  report: [
    "Аналитика|Analytics|Талдау",
    "Одна продажа на 1500 ₸. Найдите средний чек.|One sale for 1500 ₸. Find the average receipt.|1500 ₸ бір сатылым. Орташа чекті табыңыз.",
    "Проверить|Check|Тексеру",
  ],
  offer: [
    "Предложения|Offers|Ұсыныстар",
    "Создайте учебную скидку 10%. Введите код COFFEE.|Create a 10% offer. Enter COFFEE.|10% жеңілдік жасаңыз. COFFEE кодын енгізіңіз.",
    "Создать акцию|Create offer|Акция жасау",
  ],
  join: [
    "QR компании|Business QR|Компания QR коды",
    "Чтобы вступить в программу, покупатель сканирует QR компании. Выберите его.|To join, scan the business QR. Select it.|Бағдарламаға қосылу үшін компания QR кодын таңдаңыз.",
    "Готово|Done|Дайын",
  ],
  show: [
    "Моя карта|My card|Менің картам",
    "Откройте карту кофейни. Покажите её QR или код кассиру.|Open the café card. Show the QR or code at checkout.|Кофехана картасын ашып, кассирге QR немесе кодты көрсетіңіз.",
    "Показать карту|Show card|Картаны көрсету",
  ],
  confirm: [
    "Запрос кофейни|Café request|Кофехана сұрауы",
    "Новая покупка на 5000 ₸. Вы попросили списать 500 ₸. Проверьте запрос и подтвердите.|New purchase of 5000 ₸. You asked to use 500 ₸. Check and confirm.|Жаңа сатып алу 5000 ₸. Сіз 500 ₸ жұмсауды сұрадыңыз. Тексеріп, растаңыз.",
    "Подтвердить|Confirm|Растау",
  ],
  balance: [
    "Баланс|Balance|Қалдық",
    "Было 800 ₸. Списали 500 ₸, начислили 225 ₸. Сколько осталось?|Start with 800 ₸, spend 500 ₸ and earn 225 ₸. What remains?|800 ₸ болды, 500 ₸ жұмсалды, 225 ₸ қосылды. Қанша қалды?",
    "Проверить|Check|Тексеру",
  ],
  offers: [
    "Предложения|Offers|Ұсыныстар",
    "Покажите кассиру промокод из предложений до оплаты.|Show the cashier your offer code before paying.|Төлемге дейін кассирге промокод көрсетіңіз.",
    "Показать COFFEE|Show COFFEE|COFFEE көрсету",
  ],
  shops: [
    "Бонусы компаний|Separate balances|Бөлек бонустар",
    "В кофейне 525 ₸, в магазине 0 ₸. Сколько можно списать в магазине?|Café 525 ₸, store 0 ₸. How much can you spend at the store?|Кофеханада 525 ₸, дүкенде 0 ₸. Дүкенде қанша жұмсауға болады?",
    "Проверить|Check|Тексеру",
  ],
};
export function Training({
  id,
  role,
  onClose,
}: {
  id: string;
  role: Role;
  onClose?: () => void;
}) {
  const key = "bg31:learn:" + role + ":" + id,
    saved = storage.get(key),
    steps = order[role];
  const [index, set] = useState(
      Math.min(steps.length - 1, Math.max(0, Number(saved) || 0)),
    ),
    [open, toggle] = useState(!!onClose || !saved),
    [v, put] = useState(""),
    [other, change] = useState(""),
    [error, hint] = useState(false),
    [finished, end] = useState(false);
  const [name, rename] = useState(
    storage.get(key + ":drink") ||
      (getLang() === "en" ? "Cappuccino" : "Капучино"),
  );
  function t(s: string) {
    return s.split("|")[{ ru: 0, en: 1, kk: 2 }[getLang()]] || s.split("|")[0];
  }
  const step = steps[index],
    [title, instruction, action] = words[step].map(t);
  const amounts: Record<string, string> = {
    price: "1500",
    earn: "75",
    finance: "900",
    report: "1500",
    use: "100",
    balance: "525",
    shops: "0",
    card: "12AB34",
    offer: "COFFEE",
    find: getLang() === "en" ? "Cap" : "Кап",
  };
  const target = amounts[step],
    buyer = role === "buyer",
    staff = role === "staff";
  function move(n: number) {
    put("");
    change("");
    hint(false);
    end(n === steps.length);
    set(n % steps.length);
    storage.set(key, n === steps.length ? "done" : String(n));
  }
  function close() {
    if (!storage.get(key)) storage.set(key, String(index));
    toggle(false);
    onClose?.();
  }
  function next() {
    if (
      (target && v.trim().toUpperCase() !== target.toUpperCase()) ||
      (step === "price" && other !== "600") ||
      (["pay", "create", "cart", "receipt"].includes(step) && !v.trim())
    ) {
      hint(true);
      return;
    }
    if (step === "create") {
      rename(v.trim());
      storage.set(key + ":drink", v.trim());
    }
    if (step === "show" && !v) {
      put("12AB34");
      return;
    }
    move(index + 1);
  }
  const paid = buyer ? 4500 : staff ? 1400 : 1500;
  const label = t("Обучение|Practice|Оқу");
  if (!open)
    return (
      <button
        className="chip"
        onClick={() => {
          end(false);
          toggle(true);
        }}
      >
        {label}
      </button>
    );
  return (
    <Modal
      title={label}
      subtitle={t(
        "Тренировка без реальных операций|Practice only. No real transactions|Нақты операциясыз жаттығу",
      )}
      onClose={close}
    >
      {!finished ? (
        <div className="page" key={step}>
          <Field
            label={index + 1 + " / " + steps.length}
            options={steps.map((k, i) => [String(i), t(words[k][0])])}
            value={String(index)}
            set={(n) => move(+n)}
          />
          <p>{instruction}</p>
          {step === "home" && <Line name="Demo Coffee">0 ₸</Line>}
          {step === "cart" && (
            <>
              <Line name={name} hint="1 500 ₸">
                <Btn
                  primary
                  click={() => {
                    put("1");
                    hint(false);
                  }}
                >
                  +
                </Btn>
              </Line>
              <Line name="Итого">{money(v ? 1500 : 0)}</Line>
            </>
          )}
          {(target || step === "create") && (
            <Field
              label={step === "price" ? tr("Цена, ₸") : title}
              type={
                target && !["find", "card", "offer"].includes(step)
                  ? "number"
                  : "text"
              }
              value={v}
              set={put}
            />
          )}
          {step === "price" && (
            <Field
              label="Себестоимость, ₸"
              value={other}
              set={change}
              type="number"
            />
          )}
          {step === "pay" && (
            <>
              {staff && <p className="pos">Покупатель подтвердил</p>}
              <Line name="К оплате">{money(paid)}</Line>
              <Field
                label="Способ оплаты"
                options={[
                  ["", "—"],
                  ["cash", "Наличные"],
                  ["card", "Карта"],
                  ["qr", "QR"],
                ]}
                value={v}
                set={put}
              />
            </>
          )}
          {step === "receipt" && (
            <>
              <Btn click={() => put("ok")}>Чек</Btn>
              {v && (
                <>
                  <Line name={buyer ? "Demo Coffee" : name}>{money(paid)}</Line>
                  <Line name="Начислено">{money(paid * 0.05)}</Line>
                </>
              )}
            </>
          )}
          {step === "confirm" && (
            <>
              <Line name="Demo Coffee">−500 ₸</Line>
              <Line name="К оплате">4 500 ₸</Line>
              <Line name="Баланс после покупки">525 ₸</Line>
            </>
          )}
          {step === "show" && v && <Line name="Demo Coffee">#12AB34</Line>}
          {error && (
            <p role="alert" className="neg">
              {t("Подсказка|Hint|Кеңес")} ·{" "}
              {target
                ? target + (step === "price" ? " / 600" : "")
                : instruction}
            </p>
          )}
          <div className="row gap wrap">
            {step === "join" ? (
              <>
                <Btn click={() => hint(true)}>
                  {t("QR покупателя|Customer QR|Сатып алушы QR коды")}
                </Btn>
                <Btn primary click={next}>
                  {title}
                </Btn>
              </>
            ) : (
              <Btn primary click={next}>
                {step === "show" && v ? tr("Далее") : action}
              </Btn>
            )}
            {index > 0 && <Btn click={() => move(index - 1)}>Назад</Btn>}
          </div>
          <div className="row gap wrap">
            <Btn click={close}>
              {t("Продолжить позже|Continue later|Кейін жалғастыру")}
            </Btn>
            <Btn
              click={() => {
                move(0);
                close();
              }}
            >
              {t("Пропустить|Skip|Өткізу")}
            </Btn>
          </div>
        </div>
      ) : (
        <>
          <p>
            {t(
              "Готово! Учебные данные остались в тренировке.|Done! Practice data stays separate.|Дайын! Оқу деректері бөлек сақталды.",
            )}
          </p>
          <div className="row wrap gap">
            <Btn click={() => move(0)}>Повторить</Btn>
            <Btn primary click={close}>
              Закрыть
            </Btn>
          </div>
        </>
      )}
    </Modal>
  );
}
