import { useState, useEffect } from "react";
import { useStore } from "./store";
import { supabase } from "./supabase";
import { account } from "./Team";
import { dashboard, addCategory } from "./domain";
import { attrText } from "./format";
import { Hint } from "./Hint";
export function Theme() {
  const [light, L] = useState(
    () =>
      typeof document !== "undefined" &&
      document.documentElement.dataset.theme === "light",
  );
  return (
    <button
      type="button"
      className="btn-ghost theme no-print"
      aria-pressed={light}
      onClick={() => {
        const t = light ? "dark" : "light";
        document.documentElement.dataset.theme = t;
        L(!light);
        try {
          localStorage.setItem("gce.theme", t);
        } catch {}
      }}
    >
      {light ? "☾ Tema escuro" : "☀ Tema claro"}
    </button>
  );
}
export function Central() {
  const { me, switchTo, signOut } = useStore();
  const [rows, list] = useState<{ id: string; nome: string }[]>([]),
    [q, Q] = useState(""),
    [name, N] = useState(""),
    [msg, M] = useState("Carregando empresas…"),
    [busy, B] = useState(false);
  useEffect(() => {
    let live = true;
    supabase.rpc("gce_central").then(({ data, error }) => {
      if (live) {
        list(data || []);
        M(error ? "Não foi possível carregar. Atualize a página." : "");
      }
    });
    return () => {
      live = false;
    };
  }, []);
  const visible = rows.filter((o) =>
    o.nome.toLowerCase().includes(q.trim().toLowerCase()),
  );
  return (
    <main className="central">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <img className="w-40" src="/logo-prata-magenta.png" alt="GCE" />
        <Theme />
        <button className="btn-ghost" onClick={signOut}>
          {me?.nome} · Sair
        </button>
      </header>
      <section className="lead">
        <small>GCE / ADMINISTRAÇÃO</small>
        <h1>Central de Empresas</h1>
        <p>
          Escolha onde trabalhar. Cada empresa tem seu próprio estoque, equipe e
          histórico.
        </p>
      </section>
      <input
        className="control"
        placeholder="Buscar empresa"
        aria-label="Buscar empresa"
        value={q}
        onChange={(e) => Q(e.target.value)}
      />
      {msg && <p role="status">{msg}</p>}
      <div className="inputs">
        {visible.map((o) => (
          <article key={o.id} className="panel grid gap-3">
            <h2>{o.nome}</h2>
            <button className="btn" onClick={() => switchTo?.(o.id)}>
              Acessar {o.nome}
            </button>
          </article>
        ))}
      </div>
      {!msg && !visible.length && <p>Nenhuma empresa encontrada.</p>}
      <details className="panel">
        <summary>Cadastrar nova empresa</summary>
        <form
          className="grid gap-3"
          onSubmit={async (e) => {
            e.preventDefault();
            B(true);
            try {
              const r = await account("criar", name.trim());
              switchTo?.(r.empresa);
            } catch (e) {
              M(e instanceof Error ? e.message : "Falha ao criar empresa");
            } finally {
              B(false);
            }
          }}
        >
          <label className="field">
            Nome da empresa
            <input
              className="control"
              required
              minLength={2}
              maxLength={90}
              value={name}
              onChange={(e) => N(e.target.value)}
            />
          </label>
          <button disabled={busy} className="btn">
            Criar e acessar
          </button>
        </form>
      </details>
    </main>
  );
}
export function Category({
  value,
  choose,
}: {
  value: string;
  choose: (s: string) => void;
}) {
  const { db, ctx, run } = useStore();
  const options = db!.categories
    .filter((x) => x.companyId === ctx!.companyId)
    .sort((a, b) => a.name.localeCompare(b.name, "pt-BR"));
  const [adding, A] = useState(false),
    [name, N] = useState(""),
    [msg, M] = useState(""),
    [busy, B] = useState(false);
  async function save() {
    B(true);
    try {
      const r = await run((b, c) => addCategory(b, c, name));
      if (r.ok) {
        choose(r.data);
        A(false);
        N("");
        M("");
      } else M(r.error);
    } finally {
      B(false);
    }
  }
  return (
    <div className="grid gap-2">
      <label className="field">
        <Hint label="Categoria" />
        <select
          className="control"
          value={
            adding ? "add" : options.find((o) => o.name === value)?.id || ""
          }
          onChange={(e) => {
            const id = e.target.value;
            A(id === "add");
            if (id === "add") choose("");
            else choose(options.find((o) => o.id === id)?.name || "");
          }}
        >
          <option value="">Escolha a categoria</option>
          {options.map((o) => (
            <option key={o.id} value={o.id}>
              {o.name}
            </option>
          ))}
          <option value="add">+ Adicionar categoria</option>
        </select>
      </label>
      {adding && (
        <div className="flex flex-wrap gap-2">
          <input
            className="control min-w-0 flex-1"
            aria-label="Nova categoria"
            autoFocus
            placeholder="Ex.: Camisas"
            maxLength={80}
            value={name}
            onChange={(e) => N(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !busy) {
                e.preventDefault();
                void save();
              }
            }}
          />
          <button
            className="btn"
            disabled={busy || !name.trim()}
            onClick={save}
          >
            Salvar categoria
          </button>
          {msg && <p role="alert">{msg}</p>}
        </div>
      )}
    </div>
  );
}
type Rows = ReturnType<typeof dashboard>["rows"];
function summary(rows: Rows) {
  const low = rows.filter((r) => r.situation !== "Normal");
  return (
    <span className="totals">
      {rows.reduce((n, r) => n + r.balance.physical, 0)} peças ·{" "}
      {rows.reduce((n, r) => n + r.free, 0)} livres{" "}
      {low.length > 0 && (
        <strong className="warning">
          ⚠ {low.length}{" "}
          {low.length === 1
            ? "variação com estoque baixo ou zerado"
            : "variações com estoque baixo ou zerado"}
        </strong>
      )}
    </span>
  );
}
export function Catalog({ rows, search }: { rows: Rows; search: string }) {
  const groups = new Map<string, Map<string, Rows>>();
  for (const r of rows) {
    const id = r.variant.productId,
      size = r.variant.attrs.Tamanho || "Único";
    if (!groups.has(id)) groups.set(id, new Map());
    const sizes = groups.get(id)!;
    if (!sizes.has(size)) sizes.set(size, []);
    sizes.get(size)!.push(r);
  }
  return (
    <section className="grid gap-3">
      <small>
        {groups.size} produto(s) · {rows.length} variações{" "}
        {search && "nos resultados"}
      </small>
      {[...groups].map(([id, sizes]) => {
        const all = [...sizes.values()].flat(),
          p = all[0].product;
        return (
          <details className="panel folder" key={id + search} open={!!search}>
            <summary>
              <b>{[p?.name, p?.model, p?.code].filter(Boolean).join(" · ")}</b>
              {summary(all)}
            </summary>
            {[...sizes].map(([size, items]) => (
              <details className="card folder" key={size} open={!!search}>
                <summary>
                  <b>Tamanho {size}</b>
                  {summary(items)}
                </summary>
                {items.map((r) => (
                  <div className="colorrow" key={r.variant.id}>
                    <div>
                      <b>
                        {attrText(
                          Object.fromEntries(
                            Object.entries(r.variant.attrs).filter(
                              ([k]) => k !== "Tamanho",
                            ),
                          ),
                        ) || "Padrão"}
                      </b>
                      <small className="block">{r.variant.code}</small>
                    </div>
                    <div>
                      {r.balance.physical} físicas · {r.balance.reserved}{" "}
                      reservadas · {r.free} livres{" "}
                      {r.situation !== "Normal" && (
                        <strong className="warning">{r.situation}</strong>
                      )}
                    </div>
                  </div>
                ))}
              </details>
            ))}
          </details>
        );
      })}
    </section>
  );
}
