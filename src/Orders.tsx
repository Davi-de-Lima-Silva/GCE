import { Clients, CustomerFields } from "./Clients";
import { VariantPicker } from "./Picker";
import { Hint } from "./Hint";
import { useState } from "react";
import { useStore } from "./store";
import * as d from "./domain";
import { attrText, money, parseIntField, parseMoney, when } from "./format";
import type { Order, Payment } from "./types";

const titles = {
  preparacao: "Em preparação",
  pronto: "Pronto",
  entregue: "Entregue",
  cancelado: "Cancelado",
};
const open = (o: Order) => o.stage !== "entregue" && o.stage !== "cancelado";

export function Orders() {
  const { db: source, ctx: context, run } = useStore();
  const db = source!,
    ctx = context!;
  const [client, C] = useState<Record<string, string>>({});
  const [clients, view] = useState(false);
  const [ref, R] = useState(""),
    [variant, V] = useState(""),
    [qty, Q] = useState("1"),
    [amount, A] = useState("");
  const [query, search] = useState(""),
    [filter, filterBy] = useState("ativos");
  const [busy, wait] = useState(false),
    [msg, say] = useState({ ok: true, text: "" });
  const [action, show] = useState(""),
    [payment, pay] = useState<Payment>("em_aberto");
  const [piece, kind] = useState<"lisa" | "personalizada">("lisa"),
    [reason, why] = useState("");
  const stock = d.dashboard(db, ctx.companyId, d.recifeDay(ctx.now));
  const row = stock.rows.find((r) => r.variant.id === variant);
  const count = parseIntField(qty) ?? 0,
    cents = parseMoney(amount);
  const valid =
    row &&
    count > 0 &&
    count <= row.free &&
    (client.name?.trim() || ref.trim()) &&
    cents !== null &&
    Number.isSafeInteger(cents);
  const orders = db.orders
    .filter((o) => o.companyId === ctx.companyId)
    .reverse();
  const label = (id: string) => {
    const v = db.variants.find((v) => v.id === id);
    return v
      ? [
          v.code,
          db.products.find((p) => p.id === v.productId)?.name,
          attrText(v.attrs),
        ]
          .filter(Boolean)
          .join(" · ")
      : "Variação arquivada";
  };
  const shown = orders.filter(
    (o) =>
      (filter === "todos" ||
        (filter === "ativos"
          ? open(o)
          : filter === (o.stage === "recebido" ? "preparacao" : o.stage))) &&
      (
        (db.customers?.find((c) => c.id === o.customerId)?.name || "") +
        " " +
        o.reference +
        " " +
        label(o.variantId) +
        " " +
        o.id
      )
        .toLowerCase()
        .includes(query.trim().toLowerCase()),
  );
  async function save() {
    if (!valid || busy || cents === null) return;
    wait(true);
    const out = await run((b, c) =>
      d.createOrder(b, c, {
        customer: client,
        reference: ref.trim() || client.name.trim().slice(0, 120),
        variantId: variant,
        qty: count,
        valueCents: cents,
      }),
    );
    wait(false);
    say({
      ok: out.ok,
      text: out.ok
        ? "Pedido reservado. Restam " +
          out.data.free +
          " peças livres nessa variação."
        : out.error,
    });
    if (out.ok) {
      C({});
      R("");
      Q("1");
      V("");
      A("");
      filterBy("ativos");
      search("");
      show("");
    }
  }
  async function update(o: Order, op: "avancar" | "entregar" | "cancelar") {
    if (busy) return;
    wait(true);
    const orderId = o.id;
    const result =
      op === "entregar"
        ? await run((b, c) =>
            d.deliverOrder(b, c, {
              orderId,
              idempotencyKey: "entrega-" + orderId,
              payment,
            }),
          )
        : op === "cancelar"
          ? await run((b, c) => d.cancelOrder(b, c, { orderId, piece, reason }))
          : await run((b, c) =>
              d.advanceOrder(b, c, { orderId, stage: "pronto" }),
            );
    wait(false);
    say({
      ok: result.ok,
      text: !result.ok
        ? result.error
        : o.reference +
          " · " +
          (op === "entregar"
            ? "Entrega concluída e venda registrada."
            : op === "cancelar"
              ? "Pedido cancelado."
              : "Etapa atualizada."),
    });
    if (result.ok) show("");
  }
  return (
    <>
      <div className="flex gap-2">
        {["Pedidos", "Clientes"].map((t, i) => (
          <button
            key={t}
            className={clients === !!i ? "btn" : "btn-ghost"}
            aria-pressed={clients === !!i}
            onClick={() => view(!!i)}
          >
            {t}
          </button>
        ))}
      </div>
      <div hidden={!clients}>
        <Clients />
      </div>
      {!clients && (
        <>
          <section className="grid grid-cols-3 gap-2">
            {[
              ["Em aberto", orders.filter(open).length],
              ["Reservadas", stock.reserved],
              ["Livres", stock.free],
            ].map(([k, n]) => (
              <div key={k} className="card !p-3">
                <p className="text-xs sm:text-sm">
                  <Hint
                    label={String(k)}
                    topic={k === "Em aberto" ? "Pedidos abertos" : String(k)}
                  />
                </p>
                <strong className="text-2xl">{n}</strong>
              </div>
            ))}
          </section>
          <form
            className="panel grid min-w-0 gap-4"
            onSubmit={(e) => {
              e.preventDefault();
              void save();
            }}
          >
            <h2 className="font-bold text-lg">Nova encomenda</h2>
            <CustomerFields value={client} set={C} />
            <div className="grid gap-3 lg:grid-cols-2">
              <details>
                <summary>Referência opcional</summary>
                <input
                  aria-label="Referência"
                  className="control w-full"
                  maxLength={120}
                  placeholder="Ex.: Camisa de formatura"
                  value={ref}
                  onChange={(e) => R(e.target.value)}
                />
              </details>
              <VariantPicker
                rows={stock.rows}
                label="Produto e variação"
                value={variant}
                onChange={V}
              />
              <label className="field">
                <Hint label="Quantidade" />
                <input
                  className="control"
                  inputMode="numeric"
                  required
                  value={qty}
                  onChange={(e) => Q(e.target.value)}
                />
              </label>
              <label className="field">
                <Hint label="Valor total combinado (R$)" />
                <input
                  className="control"
                  inputMode="decimal"
                  placeholder="0,00"
                  required
                  value={amount}
                  onChange={(e) => A(e.target.value)}
                />
              </label>
            </div>
            {row ? (
              <div className="card" aria-live="polite">
                <p>
                  Unitário estimado:{" "}
                  {count && cents !== null
                    ? money(Math.round(cents / count))
                    : "—"}
                </p>
                <p>
                  {row.balance.physical} físicas · {row.balance.reserved}{" "}
                  reservadas · {row.free} livres
                </p>
                {count > 0 && count <= row.free ? (
                  <strong className="text-emerald-300">
                    Após reservar: {row.balance.reserved + count} reservadas ·{" "}
                    {row.free - count} livres
                  </strong>
                ) : (
                  <p className="text-rose-300">
                    {count
                      ? "Estoque livre insuficiente."
                      : "Informe uma quantidade inteira positiva."}
                  </p>
                )}
              </div>
            ) : (
              <p className="text-sm">
                Reservar reduz o saldo livre. A entrega dá baixa no estoque
                físico e registra a venda.
              </p>
            )}
            <button disabled={!valid || busy} className="btn">
              Reservar pedido
            </button>
          </form>
          {msg.text && (
            <p
              role="status"
              className={"sticky top-2 z-10 " + (msg.ok ? "ok" : "alert")}
            >
              {msg.text}
            </p>
          )}
          <div className="flex flex-wrap gap-3">
            <input
              aria-label="Buscar pedidos"
              className="control flex-1"
              placeholder="Buscar cliente, código ou peça"
              value={query}
              onChange={(e) => search(e.target.value)}
            />
            <select
              aria-label="Filtrar por etapa"
              className="control"
              value={filter}
              onChange={(e) => filterBy(e.target.value)}
            >
              <option value="ativos">Em aberto</option>
              <option value="todos">Todos os pedidos</option>
              {Object.entries(titles).map(([id, title]) => (
                <option key={id} value={id}>
                  {title}
                </option>
              ))}
            </select>
          </div>
          {!shown.length && (
            <p className="panel">Nenhum pedido nesta seleção.</p>
          )}
          {shown.map((o) => {
            const sale = db.sales.find((s) => s.id === o.saleId);
            return (
              <article key={o.id} className="panel grid gap-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h2 className="font-bold break-all">
                    {[
                      ...new Set(
                        [
                          db.customers?.find((c) => c.id === o.customerId)
                            ?.name,
                          o.reference,
                        ].filter(Boolean),
                      ),
                    ].join(" · ")}
                  </h2>
                  <span className="rounded-full bg-purple/30 px-3 py-1 text-sm">
                    {titles[o.stage === "recebido" ? "preparacao" : o.stage]}
                  </span>
                </div>
                <p>
                  {o.qty} × {label(o.variantId)} · {money(o.valueCents)}
                </p>
                <small>
                  {when(o.at)} · {d.authorName(db, o.authorId)}
                  {sale &&
                    " · Venda " +
                      sale.number +
                      (sale.status === "cancelada" ? " (cancelada)" : "")}
                </small>
                {open(o) && (
                  <div className="flex flex-wrap gap-2">
                    {o.stage !== "pronto" && (
                      <button
                        className="btn-ghost"
                        disabled={busy}
                        onClick={() => update(o, "avancar")}
                      >
                        Marcar como pronto
                      </button>
                    )}
                    <button
                      disabled={busy}
                      className="btn"
                      onClick={() => {
                        show("e" + o.id);
                        pay("em_aberto");
                      }}
                    >
                      Entregar
                    </button>
                    <button
                      disabled={busy}
                      className="btn-ghost"
                      onClick={() => {
                        show("c" + o.id);
                        kind("lisa");
                        why("");
                      }}
                    >
                      Cancelar pedido
                    </button>
                  </div>
                )}
                {open(o) && action === "e" + o.id && (
                  <div className="card grid gap-3">
                    <p>
                      Dar baixa em {o.qty} peça(s) e registrar uma venda de{" "}
                      {money(o.valueCents)}.
                    </p>
                    <label className="field">
                      <Hint label="Pagamento" />
                      <select
                        className="control"
                        value={payment}
                        onChange={(e) => pay(e.target.value as Payment)}
                      >
                        <option value="em_aberto">Pendente</option>
                        <option value="recebido">Pago</option>
                      </select>
                    </label>
                    <button
                      className="btn"
                      disabled={busy}
                      onClick={() => update(o, "entregar")}
                    >
                      Confirmar entrega
                    </button>
                    <button onClick={() => show("")}>Voltar</button>
                  </div>
                )}
                {open(o) && action === "c" + o.id && (
                  <div className="card grid gap-3">
                    <label className="field">
                      <Hint label="Destino das peças" />
                      <select
                        className="control"
                        value={piece}
                        onChange={(e) => kind(e.target.value as typeof piece)}
                      >
                        <option value="lisa">Lisas • liberar para venda</option>
                        <option value="personalizada">
                          Personalizadas • enviar à quarentena
                        </option>
                      </select>
                    </label>
                    <label className="field">
                      <Hint label="Motivo do cancelamento" />
                      <input
                        className="control"
                        value={reason}
                        onChange={(e) => why(e.target.value)}
                      />
                    </label>
                    <button
                      className="btn"
                      disabled={busy || !reason.trim()}
                      onClick={() => update(o, "cancelar")}
                    >
                      Confirmar cancelamento
                    </button>
                    <button onClick={() => show("")}>Voltar</button>
                  </div>
                )}
              </article>
            );
          })}
        </>
      )}
    </>
  );
}
