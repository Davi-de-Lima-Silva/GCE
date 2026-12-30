import { useState, useEffect } from "react";
import { useStore } from "./store";
import { supabase } from "./supabase";
import { account } from "./Team";
import { saveCustomer } from "./domain";
import { Inputs } from "./Clients";
import {
  person,
  address,
  invalid,
  documentOK,
  clean,
  type Fields,
} from "./cadastro";
import { money, when } from "./format";
import { fiscal } from "./gateway";
import { issuerKeys, ready, review, checkTax } from "../server/review.js";

const labels = {
  legal: "Razão social",
  cnpj: "CNPJ",
  ie: "Inscrição estadual",
  im: "Inscrição municipal",
  cnae: "CNAE principal",
  secondary: "CNAEs secundários",
  nature: "Natureza jurídica",
  regime: "Regime tributário (CRT)",
  opened: "Data de abertura",
  ...address,
  email: "E-mail empresarial",
  phone: "Telefone",
  responsible: "Responsável",
  operation: "Natureza da operação",
  series: "Série",
};
const taxLabels = {
  ncm: "NCM",
  cest: "CEST",
  origem: "Origem",
  cfop: "CFOP",
  cst: "CST",
  csosn: "CSOSN",
  unidade: "Unidade comercial",
  tributavel: "Unidade tributável",
  gtin: "GTIN / EAN",
};
const title = (k: string) =>
  (labels as Fields)[k] ||
  ({ name: "Nome", doc: "CPF/CNPJ" } as Fields)[k] ||
  k.toUpperCase();
function error(e: unknown) {
  return e instanceof Error ? e.message : "Falha de conexão.";
}
type Org = { id: string; nome: string };
type Config = { empresa_id: string; versao: number; cadastro: Fields };
function Recipient({
  sale,
  initial,
  reset,
}: {
  sale: string;
  initial: Fields;
  reset: () => void;
}) {
  const { run } = useStore();
  const [form, set] = useState(initial),
    [msg, M] = useState(""),
    [busy, B] = useState(false);
  return (
    <details>
      <summary>Completar cadastro do destinatário</summary>
      <Inputs labels={{ ...person, ...address }} data={form} set={set} />
      <button
        className="btn"
        disabled={busy}
        onClick={async () => {
          if (
            !confirm(
              "Salvar o cadastro compartilhado deste cliente e vinculá-lo à venda?",
            )
          )
            return;
          B(true);
          try {
            const r = await run((b, c) => {
              const result = saveCustomer(b, c, form);
              if (!result.ok) return result;
              const s = result.db.sales.find(
                (x) =>
                  x.id === sale &&
                  x.companyId === c.companyId &&
                  x.status === "valida",
              );
              if (!s) return { ok: false, error: "Venda indisponível" };
              s.customerId = result.data;
              return result;
            });
            if (r.ok) reset();
            M(
              r.ok
                ? "Cadastro atualizado. Revise os dados antes de continuar."
                : r.error,
            );
          } finally {
            B(false);
          }
        }}
      >
        Salvar e vincular
      </button>
      <p role="status">{msg}</p>
    </details>
  );
}
export function Central() {
  const { switchTo, signOut, me } = useStore();
  const [rows, list] = useState<Org[]>([]),
    [cfg, configs] = useState<Config[]>([]),
    [q, Q] = useState(""),
    [name, N] = useState(""),
    [msg, M] = useState("Carregando empresas…"),
    [busy, B] = useState(false);
  const [health, H] = useState<Fields>({});
  useEffect(() => {
    let live = true;
    async function load() {
      const a = await supabase.rpc("gce_central"),
        b = await supabase
          .from("gce_fiscal")
          .select("empresa_id,versao,cadastro");
      if (!live) return;
      if (a.error || b.error) {
        M("Não foi possível carregar empresas. Confira as migrações.");
        return;
      }
      list(a.data);
      configs(b.data);
      M("");
      for (const o of a.data) {
        if (!live) return;
        try {
          const r = await fiscal(o.id, "status");
          if (live)
            H((x) => ({
              ...x,
              [o.id]: r.configured
                ? "Homologação configurada"
                : "Integração pendente",
            }));
        } catch {
          if (live) H((x) => ({ ...x, [o.id]: "Servidor indisponível" }));
        }
      }
    }
    void load();
    return () => {
      live = false;
    };
  }, []);
  const visible = rows.filter(
    (o) =>
      o.nome.toLowerCase().includes(q.toLowerCase()) ||
      (!!clean(q) &&
        cfg
          .find((c) => c.empresa_id === o.id)
          ?.cadastro.cnpj?.includes(clean(q))),
  );
  return (
    <main className="central">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <img className="w-40" src="/logo-prata-magenta.png" alt="GCE" />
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
        type="search"
        aria-label="Pesquisar empresas"
        className="control w-full"
        placeholder="Pesquisar por nome ou CNPJ"
        value={q}
        onChange={(e) => Q(e.target.value)}
      />
      {msg && <p role="status">{msg}</p>}
      <div className="inputs">
        {visible.map((o) => {
          const f = cfg.find((c) => c.empresa_id === o.id)?.cadastro || {};
          const missing = ready(f, issuerKeys);
          return (
            <article key={o.id} className="panel grid gap-3">
              <h2>{o.nome}</h2>
              <p>
                {f.legal || "Razão social pendente"} · {f.cnpj || "Sem CNPJ"}
              </p>
              <small>{[f.city, f.uf].filter(Boolean).join(" / ")}</small>
              <p>
                {missing.length
                  ? missing.length + " campos empresariais pendentes"
                  : "Cadastro preenchido"}
              </p>
              <p>
                {ready(f, issuerKeys + " operation series").length
                  ? "Dados fiscais incompletos"
                  : "Emitente preenchido"}{" "}
                · {health[o.id] || "Verificando integração"}
              </p>
              <button className="btn" onClick={() => switchTo?.(o.id)}>
                Acessar {o.nome}
              </button>
            </article>
          );
        })}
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
              M(error(e));
            } finally {
              B(false);
            }
          }}
        >
          <label className="field">
            Nome fantasia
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
const tabs = [
  "Visão geral",
  "Dados da empresa",
  "Certificado A1",
  "Tributos dos produtos",
  "Notas fiscais",
  "Configurações",
  "Integrações",
  "Emitir NF-e",
];
type Note = {
  ref: string;
  venda: string;
  estado: string;
  criado: string;
  protocolo: string;
  chave: string;
  xml: boolean;
  danfe: boolean;
};
type Health = {
  shop?: boolean;
  queue?: { pedido: string; situacao: string }[];
  configured: boolean;
  cert?: { vence: string; cnpj: string };
  notes: Note[];
  events: { acao: string; data: string }[];
};
export function Fiscal() {
  const { db: base, ctx, me, run } = useStore(),
    db = base!,
    id = ctx!.companyId;
  const [tab, T] = useState(0),
    [data, D] = useState<Fields>({}),
    [version, V] = useState(-1),
    [dirty, dirtySet] = useState(false);
  const [status, H] = useState<Health>(),
    [msg, M] = useState(""),
    [busy, B] = useState(false),
    [product, P] = useState(""),
    [tax, X] = useState<Fields>({}),
    [sale, S] = useState(""),
    [digest, G] = useState("");
  const [payload, L] = useState(""),
    [checked, F] = useState(false);
  function change(v: Fields) {
    D(v);
    dirtySet(true);
    G("");
  }
  async function act(fn: () => Promise<void>) {
    if (busy) return;
    M("");
    B(true);
    try {
      await fn();
    } catch (e) {
      M(error(e));
    } finally {
      B(false);
    }
  }
  async function refresh() {
    H(await fiscal(id, "status"));
  }
  useEffect(() => {
    void act(async () => {
      const { data: r, error: e } = await supabase
        .from("gce_fiscal")
        .select("versao,cadastro")
        .eq("empresa_id", id)
        .maybeSingle();
      if (e) throw Error("Falha ao carregar cadastro fiscal.");
      V(r?.versao || 0);
      D(r?.cadastro || {});
      await refresh();
    });
  }, [id]);
  const missing = ready(data, issuerKeys + " operation series");
  const products = db.products.filter((p) => p.companyId === id && !p.deleted);
  const sales = db.sales.filter(
    (s) => s.status === "valida" && s.companyId === id,
  );
  const notes = status?.notes || [];
  const selected = sales.find((s) => s.id === sale);
  const preview = selected ? review(db, selected.id, data) : null;
  const cert = status?.cert;
  async function save() {
    const f = {
      ...data,
      cnpj: clean(data.cnpj),
      cep: clean(data.cep),
      uf: (data.uf || "").toUpperCase(),
      cnae: clean(data.cnae),
    };
    const problem = invalid(f);
    if (problem) throw Error(problem);
    if (f.cnpj && !documentOK(f.cnpj, true)) throw Error("CNPJ inválido.");
    if (f.cnae && !/^\d{7}$/.test(f.cnae))
      throw Error("Confira o CNAE principal.");
    const { error: e, data: v } = await supabase.rpc("salvar_emitente", {
      empresa: id,
      esperada: version,
      campos: f,
    });
    if (e)
      throw Error(
        e.code === "23505"
          ? "CNPJ já cadastrado."
          : "Cadastro recusado. Confira os campos e recarregue se outra pessoa editou.",
      );
    V(v);
    D(f);
    dirtySet(false);
    M("Cadastro salvo.");
  }
  async function lookup() {
    const c = clean(data.cnpj);
    if (!documentOK(c, true) || !/^\d+$/.test(c))
      throw Error("Consulta disponível para CNPJ numérico válido.");
    const r = await fetch("https://brasilapi.com.br/api/cnpj/v1/" + c, {
      signal: AbortSignal.timeout(12000),
    });
    if (!r.ok) throw Error("Consulta indisponível. Preencha manualmente.");
    const f = await r.json();
    if (clean(String(f.cnpj)) !== c) throw Error("CNPJ incompatível.");
    const values = {
      legal: f.razao_social,
      cnae: f.cnae_fiscal,
      nature: f.natureza_juridica,
      opened: f.data_inicio_atividade,
      cep: f.cep,
      uf: f.uf,
      city: f.municipio,
      ibge: f.codigo_municipio_ibge,
      district: f.bairro,
      street: f.logradouro,
      number: f.numero,
      extra: f.complemento,
      phone: f.ddd_telefone_1,
      email: f.email,
    };
    change({
      ...data,
      ...Object.fromEntries(
        Object.entries(values)
          .filter(([, v]) => v)
          .map(([k, v]) => [k, String(v)]),
      ),
    });
    M("Dados sugeridos pela BrasilAPI. Confira antes de salvar.");
  }
  async function noteAction(action: string, n: Note) {
    const reason =
      action === "cancel"
        ? prompt(
            "Justificativa do cancelamento em homologação (mínimo de 15 caracteres)",
          )
        : null;
    if (action === "cancel" && !reason) return;
    const r = await fiscal(id, action, { ref: n.ref, reason });
    if (r.file) {
      const a = document.createElement("a");
      a.href = "data:application/octet-stream;base64," + r.file;
      a.download = n.ref + (action === "xml" ? ".xml" : ".pdf");
      a.click();
    } else {
      await refresh();
      M("Situação consultada: " + r.estado);
    }
  }
  return (
    <div className="fiscal grid gap-4">
      <section className="lead">
        <small>NF-e · MODELO 55</small>
        <h2>{me?.titulo}</h2>
        <p>
          Homologação · Sem valor fiscal. A emissão em produção está bloqueada.
        </p>
      </section>
      <div className="flex flex-wrap gap-2">
        {tabs.map((t, i) => (
          <button
            key={i}
            className={tab === i ? "btn" : "btn-ghost"}
            onClick={() => {
              T(i);
              M("");
            }}
          >
            {t}
          </button>
        ))}
      </div>
      {msg && (
        <p className="card" role="status">
          {msg}
        </p>
      )}
      {dirty && (
        <p className="alert">
          Há dados não salvos. Confira e salve antes da revisão.
        </p>
      )}
      {tab === 0 && (
        <>
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
            {[
              "Total",
              "Autorizadas",
              "Pendentes",
              "Rejeitadas",
              "Canceladas",
            ].map((n, i) => (
              <article className="card" key={n}>
                {n}
                <h2>
                  {!status
                    ? "—"
                    : i
                      ? notes.filter(
                          (x) => x.estado === n.slice(0, -1).toLowerCase(),
                        ).length
                      : notes.length}
                </h2>
              </article>
            ))}
          </div>
          <section className="panel">
            <h2>Preparação fiscal</h2>
            <p>
              {missing.length
                ? "Falta preencher: " + missing.map(title).join(", ")
                : "Emitente preenchido"}
            </p>
            <p>
              {status?.configured
                ? "Integração de homologação configurada"
                : "Integração não confirmada"}{" "}
              · {cert ? "A1 até " + when(cert.vence) : "A1 não verificado"}
            </p>
          </section>
        </>
      )}
      {(tab === 1 || tab === 5) && (
        <section className="panel grid gap-4">
          <h2>
            {tab === 1
              ? "Nome fantasia · " + me?.titulo
              : "Configurações de emissão"}
          </h2>
          {tab === 1 ? (
            <>
              <small>Altere o nome fantasia na aba Empresa.</small>
              <Inputs data={data} set={change} labels={{ cnpj: "CNPJ" }} />
              <button
                disabled={busy}
                className="btn-ghost"
                onClick={() => act(lookup)}
              >
                Consultar CNPJ na BrasilAPI
              </button>
              <Inputs
                data={data}
                set={change}
                labels={Object.fromEntries(
                  Object.entries(labels)
                    .slice(0, 9)
                    .filter(([k]) => k !== "cnpj"),
                )}
              />
              <h3>Endereço</h3>
              <Inputs data={data} set={change} labels={address} />
              <h3>Contato</h3>
              <Inputs
                data={data}
                set={change}
                labels={{
                  email: labels.email,
                  phone: labels.phone,
                  responsible: labels.responsible,
                }}
              />
            </>
          ) : (
            <Inputs
              data={data}
              set={change}
              labels={{ operation: labels.operation, series: labels.series }}
            />
          )}
          <button
            className="btn"
            disabled={busy || version < 0 || !dirty}
            onClick={() => act(save)}
          >
            Conferi os dados · Salvar
          </button>
        </section>
      )}
      {tab === 2 && (
        <form
          className="panel grid gap-4"
          onSubmit={(e) => {
            e.preventDefault();
            const form = e.currentTarget;
            void act(async () => {
              const fields = new FormData(form),
                file = fields.get("pfx") as File;
              if (file.size > 1024 * 1024)
                throw Error("Arquivo maior que 1 MB.");
              const bytes = new Uint8Array(await file.arrayBuffer());
              let raw = "";
              for (const b of bytes) raw += String.fromCharCode(b);
              try {
                await fiscal(id, "certificate", {
                  file: btoa(raw),
                  password: fields.get("pass"),
                });
                await refresh();
                M("Certificado recebido pelo cofre de testes.");
              } finally {
                form.reset();
              }
            });
          }}
        >
          <h2>{cert ? "Substituir A1" : "Certificado A1"}</h2>
          <p>
            {cert
              ? cert.cnpj +
                " · " +
                (Date.parse(cert.vence) < Date.now()
                  ? "Expirado"
                  : "Validade até " + when(cert.vence))
              : "Sem certificado confirmado"}
          </p>
          <p>
            Use somente material de teste. O cofre local não cadastra
            automaticamente o certificado no provedor.
          </p>
          <label className="field">
            {import.meta.env.VITE_FISCAL_PAUSED && <span>Envio desativado até a homologação. </span>}Arquivo A1
            <input
              disabled={!!import.meta.env.VITE_FISCAL_PAUSED || !status}
              required
              type="file"
              name="pfx"
              accept=".pfx,.p12"
            />
          </label>
          <label className="field">
            Senha do certificado
            <input
              disabled={!!import.meta.env.VITE_FISCAL_PAUSED || !status}
              required
              className="control"
              type="password"
              name="pass"
              autoComplete="off"
            />
          </label>
          <button
            className="btn"
            disabled={!!import.meta.env.VITE_FISCAL_PAUSED || !status || busy || dirty || !data.cnpj}
          >
            Validar e salvar no cofre
          </button>
        </form>
      )}
      {tab === 3 && (
        <section className="panel grid gap-3">
          <h2>Tributos por produto</h2>
          <p>
            Confira a operação e o regime com seu contador. Os valores não são
            sugeridos automaticamente.
          </p>
          <select
            aria-label="Produto fiscal"
            className="control"
            value={product}
            onChange={(e) => {
              P(e.target.value);
              X(products.find((p) => p.id === e.target.value)?.fiscal || {});
            }}
          >
            <option value="">Escolha o produto</option>
            {products.map((p) => (
              <option key={p.id} value={p.id}>
                {p.code} · {p.name}
              </option>
            ))}
          </select>
          {product && (
            <>
              <Inputs labels={taxLabels} data={tax} set={X} />
              <p>
                {checkTax(tax).length
                  ? "Revisar: " + checkTax(tax).join(", ")
                  : "Formato básico conferido"}
              </p>
              <button
                className="btn"
                disabled={busy}
                onClick={() =>
                  act(async () => {
                    const r = await run((b, c) => {
                      const p = b.products.find(
                        (x) =>
                          x.id === product &&
                          x.companyId === c.companyId &&
                          !x.deleted,
                      );
                      if (!p)
                        return { ok: false, error: "Produto indisponível." };
                      p.fiscal = tax;
                      return { ok: true, data: true, db: b };
                    });
                    M(r.ok ? "Dados fiscais salvos no produto." : r.error);
                  })
                }
              >
                Salvar cadastro tributário
              </button>
            </>
          )}
        </section>
      )}
      {(tab === 0 || tab === 4) && (
        <section className="panel grid gap-3">
          <h2>{tab ? "Notas fiscais" : "Últimas solicitações"}</h2>
          {!status
            ? "Conecte o servidor fiscal para consultar notas."
            : !notes.length
              ? "Nenhuma solicitação neste ambiente."
              : notes.slice(0, tab ? notes.length : 5).map((n) => (
                  <div className="card grid gap-2" key={n.ref}>
                    <strong>
                      {db.sales.find((s) => s.id === n.venda)?.number} ·{" "}
                      {n.estado} · {when(n.criado)}
                    </strong>
                    <small className="break-all">
                      {n.chave} {n.protocolo}
                    </small>
                    <div className="flex flex-wrap gap-2">
                      {[
                        "consult",
                        ...(n.estado === "autorizada" ? ["cancel"] : []),
                        ...(n.xml ? ["xml"] : []),
                        ...(n.danfe ? ["danfe"] : []),
                      ].map((a) => (
                        <button
                          key={a}
                          disabled={busy}
                          className="btn-ghost"
                          onClick={() => act(() => noteAction(a, n))}
                        >
                          {
                            (
                              {
                                consult: "Consultar",
                                cancel: "Cancelar NF-e",
                                xml: "XML",
                                danfe: "DANFE",
                              } as Fields
                            )[a]
                          }
                        </button>
                      ))}
                    </div>
                  </div>
                ))}
          {tab === 4 &&
            status?.events.map((e, i) => (
              <small key={i}>
                {when(e.data)} · {e.acao}
              </small>
            ))}
        </section>
      )}
      {tab === 6 && (
        <section className="panel grid gap-3">
          <h2>Focus NFe</h2>
          <p>
            {status?.configured
              ? "Homologação configurada"
              : "Aguardando credenciais e validação fiscal."}
          </p>
          <h2>TikTok Shop</h2>
          <p>
            Automação desativada. Requer aplicativo aprovado, autorização da
            loja e mapeamento de SKUs.
          </p>
          {status?.shop && (
            <button
              className="btn"
              disabled={busy}
              onClick={() =>
                act(async () => {
                  const r = await fiscal(id, "import");
                  M(
                    r.count +
                      " novos · " +
                      r.skipped +
                      " repetidos" +
                      (r.more ? " · há mais páginas" : ""),
                  );
                  await refresh();
                })
              }
            >
              Importar últimas 24 horas para revisão
            </button>
          )}
          {status?.queue?.map((o) => (
            <p key={o.pedido}>
              {o.pedido} · {o.situacao}
            </p>
          ))}
          <button
            className="btn-ghost"
            disabled={busy}
            onClick={() => act(refresh)}
          >
            Atualizar situação
          </button>
        </section>
      )}
      {tab === 7 && (
        <section className="panel grid gap-3">
          <h2>Revisar venda</h2>
          <select
            aria-label="Venda para NF-e"
            className="control"
            value={sale}
            onChange={(e) => {
              S(e.target.value);
              G("");
              L("");
              F(false);
            }}
          >
            <option value="">Escolha uma venda</option>
            {sales.map((s) => (
              <option key={s.id} value={s.id}>
                {s.number} · {money(s.totalCents)} · {s.reference}
              </option>
            ))}
          </select>
          {preview && selected && (
            <>
              <h3>Destinatário</h3>
              <p>
                {preview.customer?.name || "Vincule um cliente cadastrado"} ·{" "}
                {preview.customer?.doc}
              </p>
              <select
                aria-label="Vincular destinatário"
                className="control"
                value={selected.customerId || ""}
                onChange={(e) => {
                  const cid = e.target.value;
                  if (
                    !cid ||
                    !confirm(
                      "Vincular o cliente a esta venda sem alterar o estoque?",
                    )
                  )
                    return;
                  void act(async () => {
                    const r = await run((b, c) => {
                      const x = b.sales.find(
                        (y) => y.companyId === c.companyId && y.id === sale,
                      );
                      if (
                        !x ||
                        !b.customers?.some(
                          (y) => y.id === cid && y.companyId === c.companyId,
                        )
                      )
                        return {
                          ok: false,
                          error: "Cliente ou venda indisponível",
                        };
                      x.customerId = cid;
                      return { ok: true, data: true, db: b };
                    });
                    G("");
                    if (!r.ok) M(r.error);
                  });
                }}
              >
                <option value="">Escolher cliente</option>
                {db.customers
                  ?.filter((c) => c.companyId === id)
                  .map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name} · {c.id}
                    </option>
                  ))}
              </select>
              <Recipient
                key={sale + "-" + selected.customerId}
                sale={sale}
                initial={preview.customer || {}}
                reset={() => {
                  G("");
                  L("");
                  F(false);
                }}
              />
              <h3>Itens · {money(preview.total)}</h3>
              {preview.items.map((i: any) => (
                <div className="card" key={i.id}>
                  {i.qty} × {i.code} · {i.name} · {money(i.total)}
                  <p>
                    NCM {i.tax.ncm} · CFOP {i.tax.cfop} ·{" "}
                    {i.tax.cst || i.tax.csosn}
                  </p>
                </div>
              ))}
              {preview.missing.length > 0 && (
                <div className="alert">
                  {preview.missing.map((s: string) => (
                    <p key={s}>
                      {s
                        .split(": ")
                        .map((p: string) =>
                          p in labels || ["doc", "name"].includes(p)
                            ? title(p)
                            : p,
                        )
                        .join(": ")}
                    </p>
                  ))}
                </div>
              )}
              <p>
                Regra fiscal do servidor e A1 válidos são obrigatórios. Nenhuma
                emissão altera o estoque.
              </p>
              <button
                className="btn-ghost"
                disabled={
                  busy ||
                  dirty ||
                  !status?.configured ||
                  !cert ||
                  !!preview.missing.length
                }
                onClick={() =>
                  act(async () => {
                    const r = await fiscal(id, "preview", { sale });
                    L(JSON.stringify(r.payload, null, 2));
                    G(r.digest);
                    F(false);
                  })
                }
              >
                Preparar revisão fiscal
              </button>
              {digest && (
                <>
                  <pre className="text-xs whitespace-pre-wrap break-all">
                    {payload}
                  </pre>
                  <label>
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={(e) => F(e.target.checked)}
                    />{" "}
                    Conferi os itens, destinatário, valores e impostos
                  </label>
                  <button
                    className="btn"
                    disabled={
                      busy || dirty || !checked || !!preview.missing.length
                    }
                    onClick={() =>
                      act(async () => {
                        if (!confirm("Enviar NF-e de teste para homologação?"))
                          return;
                        const r = await fiscal(id, "issue", { sale, digest });
                        G("");
                        M("Situação: " + r.estado);
                        T(4);
                        await refresh();
                      })
                    }
                  >
                    Confirmar emissão em homologação
                  </button>
                </>
              )}
            </>
          )}
        </section>
      )}
    </div>
  );
}

