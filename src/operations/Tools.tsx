import React, { useEffect, useRef, useState } from "react";
import { Modal } from "../components/ui";
import { Desk, Btn, Line, Panel } from "./core";

export function Scanner({ accept }: { accept: (code: string) => void }) {
  const video = useRef<HTMLVideoElement>(null),
    [open, show] = useState(false),
    [failed, fail] = useState(false);
  const done = useRef(accept);
  done.current = accept;
  useEffect(() => {
    if (!open) return;
    let alive = true,
      stream: MediaStream | undefined,
      timer: number;
    async function init() {
      try {
        const Detector = (window as any).BarcodeDetector;
        if (!Detector) throw Error();
        const detector = new Detector({ formats: ["qr_code"] });
        stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: { ideal: "environment" } },
        });
        if (!alive) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        const v = video.current!;
        v.srcObject = stream;
        await v.play();
        async function scan() {
          if (!alive) return;
          try {
            const codes = await detector.detect(v);
            const code = codes[0]?.rawValue;
            if (alive && code && !/^[A-F0-9]{6}$/i.test(code)) {
              fail(true);
              stream?.getTracks().forEach((t) => t.stop());
              return;
            }
            if (alive && code && /^[A-F0-9]{6}$/i.test(code)) {
              done.current(code);
              show(false);
              return;
            }
          } catch {}
          if (alive) timer = window.setTimeout(scan, 350);
        }
        scan();
      } catch {
        if (alive) fail(true);
      }
    }
    init();
    return () => {
      alive = false;
      clearTimeout(timer);
      stream?.getTracks().forEach((t) => t.stop());
    };
  }, [open]);
  return (
    <>
      <Btn
        click={() => {
          fail(false);
          show(true);
        }}
      >
        Сканировать QR
      </Btn>
      {open && (
        <Modal title="Код клиента" onClose={() => show(false)}>
          {failed ? (
            <p>
              Не удалось считать карту. Закройте окно и введите шестизначный код
              покупателя.
            </p>
          ) : (
            <video ref={video} muted playsInline width="100%" />
          )}
        </Modal>
      )}
    </>
  );
}
export function Import({ d }: { d: Desk }) {
  const [rows, set] = useState<
      { name: string; phone: string; email: string }[]
    >([]),
    [invalid, bad] = useState(false);
  return (
    <Panel title="Импорт CSV">
      <p className="muted">UTF-8 · Имя;Телефон;Email · 500</p>
      <input
        className="input"
        type="file"
        accept=".csv"
        onChange={async (e) => {
          const file = e.currentTarget.files?.[0];
          set([]);
          bad(false);
          if (!file) return;
          if (file.size > 500000) {
            bad(true);
            return;
          }
          const lines = (await file.text()).trim().split(/\r?\n/);
          const parsed = lines.map((l) =>
            l.split(/;(?=(?:[^"]*"[^"]*")*[^"]*$)/).map((x) =>
              x
                .trim()
                .replace(/^"|"$/g, "")
                .replace(/""/g, '"')
                .replace(/^'(?=\+)/, ""),
            ),
          );
          if (/^(name|имя|аты)$/i.test(parsed[0][0])) parsed.shift();
          if (
            !parsed.length ||
            parsed.length > 500 ||
            parsed.some(
              (r) =>
                !r[0] || !r[1] || !/^\d{7,15}$/.test(r[1].replace(/\D/g, "")),
            )
          ) {
            bad(true);
            return;
          }
          set(
            parsed.map(([name, phone, email]) => ({
              name,
              phone,
              email: email || "",
            })),
          );
        }}
      />
      {invalid && (
        <p className="neg">Проверьте формат файла и номера телефонов</p>
      )}
      {!!rows.length && (
        <>
          <Line name={rows[0].name} hint={rows[0].phone}>
            {rows.length}
          </Line>
          <Btn
            disabled={d.busy}
            click={async () => {
              if (await d.run("import", { rows })) set([]);
            }}
          >
            Добавить без дублей
          </Btn>
        </>
      )}
    </Panel>
  );
}
