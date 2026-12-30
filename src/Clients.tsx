import { useId, useState } from "react";
import { useStore } from "./store";
import { person, address, type Fields } from "./cadastro";
import { saveCustomer } from "./domain";
import { money, when } from "./format";
export function Inputs({
  labels,
  data,
  set,
}: {
  labels: Fields;
  data: Fields;
  set: (v: Fields) => void;
}) {
  return (
    <div className="inputs">
      {Object.entries(labels).map(([k, title]) => (
        <label className="field" key={k}>
          {title}
          <input
            className="control"
            maxLength={180}
            type={k === "opened" ? "date" : k === "email" ? "email" : "text"}
            value={data[k] || ""}
            onChange={(e) =>
              set({
                ...data,
                [k]: ["uf", "doc", "cnpj"].includes(k)
                  ? e.target.value.toUpperCase()
                  : e.target.value,
              })
            }
          />
        </label>
      ))}
    </div>
  );
}
export function CustomerFields({
  value,
  set,
  short = false,
}: {
  value: Fields;
  set: (v: Fields) => void;
  short?: boolean;
}) {
  const { db, ctx } = useStore(),
    id = useId();
  const items = (db?.customers || []).filter(
    (p) => p.companyId === ctx?.companyId,
  );
  const option = (p: Fields) => p.name + " · " + (p.phone || p.id);
  const name = "Nome do cliente",
    more = { phone: person.phone, email: person.email };
  const { ibge, ...delivery } = address;
  return (
    <div className="grid gap-3">
      <label className="field">
        {short ? "Nome do cliente" : name}
        <input
          className="control"
          maxLength={160}
          list={id}
          autoComplete="off"
          placeholder="Escolha ou digite o nome"
          value={value.name || ""}
          onChange={(e) => {
            const text = e.target.value;
            const match = items.find((p) => option(p) === text);
            set(
              match
                ? { ...match }
                : value.id
                  ? { name: text }
                  : { ...value, name: text },
            );
          }}
        />
      </label>
      <datalist id={id}>
        {items.map((p) => (
          <option key={p.id} value={option(p)}>
            {p.phone}
          </option>
        ))}
      </datalist>
      {value.id && <small>Cliente selecionado</small>}
      {!short && (
        <details>
          <summary>Contato e endereço (opcional)</summary>
          <Inputs labels={{ ...more, ...delivery }} data={value} set={set} />
        </details>
      )}
    </div>
  );
}
export function Clients() {
  const { db, ctx, run } = useStore();
  const [f, set] = useState<Fields>({}),
    [q, Q] = useState(""),
    [msg, M] = useState("");
  const items = (db!.customers || []).filter(
    (c) => c.companyId === ctx!.companyId,
  );
  return (
    <>
      <form
        className="panel grid gap-3 mb-4"
        onSubmit={async (e) => {
          e.preventDefault();
          const r = await run((b, c) => saveCustomer(b, c, f));
          M(r.ok ? "Cliente salvo." : r.error);
          if (r.ok) set({});
        }}
      >
        <h2>{f.id ? "Editar cliente" : "Novo cliente"}</h2>
        <Inputs
          labels={{
            name: "Nome",
            phone: "Telefone (opcional)",
            email: "E-mail (opcional)",
          }}
          data={f}
          set={set}
        />
        <details>
          <summary>Endereço</summary>
          <Inputs
            labels={Object.fromEntries(
              Object.entries(address).filter(([key]) => key !== "ibge"),
            )}
            data={f}
            set={set}
          />
        </details>
        <div className="flex gap-2">
          <button className="btn">Salvar cliente</button>
          <button type="button" className="btn-ghost" onClick={() => set({})}>
            Limpar
          </button>
        </div>
        {msg && <p role="status">{msg}</p>}
      </form>
      <input
        className="control"
        aria-label="Buscar clientes"
        placeholder="Nome ou telefone"
        value={q}
        onChange={(e) => Q(e.target.value)}
      />
      {items
        .filter((p) =>
          (p.name + " " + (p.phone || ""))
            .toLowerCase()
            .includes(q.toLowerCase()),
        )
        .map((p) => (
          <section key={p.id} className="panel grid gap-3">
            <div className="flex flex-wrap justify-between items-center">
              <strong>{p.name}</strong>
              <button
                className="btn-ghost"
                onClick={() => {
                  set(p);
                  M("");
                  window.scrollTo(0, 0);
                }}
              >
                Editar cadastro
              </button>
            </div>
            <details>
              <summary>Histórico de pedidos e vendas</summary>
              {db!.orders
                .filter(
                  (o) =>
                    o.companyId === ctx!.companyId && o.customerId === p.id,
                )
                .map((o) => (
                  <p key={o.id}>
                    {when(o.at)} · Pedido {o.reference} · {money(o.valueCents)}{" "}
                    ·{" "}
                    {o.stage === "recebido" || o.stage === "preparacao"
                      ? "Em preparação"
                      : o.stage}
                  </p>
                ))}
              {db!.sales
                .filter(
                  (o) =>
                    o.companyId === ctx!.companyId && o.customerId === p.id,
                )
                .map((o) => (
                  <p key={o.id}>
                    {when(o.at)} · Venda {o.number} · {money(o.totalCents)} ·{" "}
                    {o.status}
                  </p>
                ))}
            </details>
          </section>
        ))}
    </>
  );
}
