import { importShop } from "../server/tiktok.mjs";
import postgres from "postgres";
import { inspectA1, seal, unseal } from "../server/vault.mjs";
import { prepare, classify, focus } from "../server/focus.mjs";
let pool;
const env = process.env;
const uuid = /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;
export default async function handler(req, res) {
  res.setHeader("Cache-Control", "private, no-store");
  const fail = (status, error) => res.status(status).json({ error });
  if (
    req.method !== "POST" ||
    !req.headers["content-type"]?.startsWith("application/json")
  )
    return fail(405, "Use JSON por POST.");
  const { action, company, sale, ref, reason } = req.body || {};
  const bearer = req.headers.authorization;
  if (!uuid.test(company) || !bearer?.startsWith("Bearer "))
    return fail(401, "Sessão necessária.");
  if (
    !env.GCE_DB_URL ||
    !env.SUPABASE_URL ||
    !env.SUPABASE_PUBLISHABLE_KEY ||
    Buffer.from(env.GCE_VAULT_KEY || "", "base64").length !== 32
  )
    return fail(503, "Backend fiscal não configurado.");
  try {
    const r = await fetch(env.SUPABASE_URL + "/auth/v1/user", {
      headers: { apikey: env.SUPABASE_PUBLISHABLE_KEY, Authorization: bearer },
      redirect: "error",
      signal: AbortSignal.timeout(7000),
    });
    if (!r.ok) return fail(401, "Sessão inválida.");
    const { id, email_confirmed_at } = await r.json();
    if (!uuid.test(id) || !email_confirmed_at)
      return fail(403, "Confirme a conta.");
    pool ??= postgres(env.GCE_DB_URL, {
      max: 2,
      prepare: false,
      ssl: { rejectUnauthorized: true },
      idle_timeout: 10,
      connect_timeout: 8,
      onnotice: () => {},
    });
    const tx = (fn) =>
      pool.begin(async (sql) => {
        await sql.unsafe("set local role gce_fiscal_backend");
        await sql`select set_config('gce.usuario',${id},true),set_config('gce.empresa',${company},true)`;
        if (!(await sql`select gce_priv.permitido(${company}) ok`)[0].ok)
          throw Error("denied");
        return fn(sql);
      });
    const lock = (data, tag) =>
      seal(data, company + ":" + tag, env.GCE_VAULT_KEY);
    const event = (sql, action, key = null, detail = null) =>
      sql`insert into gce_priv.eventos(empresa_id,autor,ref,acao,detalhes) values(${company},${id},${key},${action},${detail})`;
    const cfg = JSON.parse(env.GCE_PROVIDERS_JSON || "{}")[company];
    const configured = !!(
      cfg?.token &&
      cfg?.rules?.length &&
      cfg?.enabled === true &&
      cfg?.environment === "homologacao"
    );
    const shop = JSON.parse(env.GCE_SHOPS_JSON || "{}")[company];
    if (action === "import") {
      await tx((sql) => event(sql, "Importação solicitada"));
      const stats = await importShop(shop, (loja, order) =>
        tx(async (sql) => {
          const saved =
            await sql`insert into gce_priv.importacoes(empresa_id,loja,pedido,conteudo) values(${company},${loja},${order.id},${lock(JSON.stringify(order), "tk:" + loja + ":" + order.id)}) on conflict do nothing returning pedido`;
          return saved.length > 0;
        }),
      );
      return res.json(stats);
    }
    const response = await tx(async (sql) => {
      const [a] =
        await sql`select cnpj,vence,impressao from gce_priv.a1 where empresa_id=${company}`;
      const [profile] =
        await sql`select cadastro from public.gce_fiscal where empresa_id=${company}`;
      const f = profile?.cadastro;
      if (action === "status")
        return {
          configured,
          shop: !!shop?.enabled,
          queue:
            await sql`select pedido,situacao from gce_priv.importacoes where empresa_id=${company} order by criado desc limit 30`,
          cert: a && { cnpj: a.cnpj, vence: a.vence },
          notes:
            await sql`select ref,venda,estado,criado,protocolo,chave,xml is not null as xml,danfe is not null as danfe from gce_priv.notas where ambiente='homologacao' order by criado desc`,
          events:
            await sql`select acao,data from gce_priv.eventos order by data desc limit 50`,
        };
      if (action === "certificate") {
        const { file, password } = req.body;
        const { hash, expires } = inspectA1(
          file,
          password,
          f?.cnpj,
          env.GCE_CA_PEM,
        );
        const box = lock(JSON.stringify({ file, password }), "a1");
        await sql`insert into gce_priv.a1(empresa_id,cnpj,vence,impressao,cofre) values(${company},${f.cnpj},${expires},${hash},${box}) on conflict(empresa_id) do update set cnpj=excluded.cnpj,vence=excluded.vence,impressao=excluded.impressao,cofre=excluded.cofre`;
        await event(sql, "A1 validado e armazenado");
        return { ok: true };
      }
      if (action === "preview" || action === "issue") {
        if (
          !configured ||
          !a ||
          a.cnpj !== f?.cnpj ||
          a.cnpj !== cfg.cnpj ||
          a.impressao !== cfg.fingerprint ||
          new Date(a.vence) <= new Date()
        )
          throw Error("setup");
        const [state] =
          await sql`select dados from public.gce_estado where empresa_id=${company}`;
        const p = prepare(state.dados, sale, f, cfg.rules);
        if (action === "preview") return p;
        if (req.body.digest !== p.digest) throw Error("review");
        const actual = { ...p.payload, data_emissao: new Date().toISOString() };
        const [row] =
          await sql`insert into gce_priv.notas(empresa_id,venda,ambiente,requisicao) values(${company},${sale},'homologacao',${lock(JSON.stringify(actual), "request:" + sale)}) on conflict do nothing returning ref`;
        if (!row) throw Error("duplicate");
        await event(sql, "Envio solicitado", row.ref);
        return { send: true, key: row.ref, body: actual };
      }
      if (!uuid.test(ref)) throw Error();
      const [n] =
        await sql`select * from gce_priv.notas where ref=${ref} and ambiente='homologacao' and empresa_id=${company}`;
      if (!n) throw Error("denied");
      if (
        ["xml", "danfe"].includes(action) &&
        n[action] &&
        ["autorizada", "cancelada"].includes(n.estado)
      ) {
        await event(sql, "Download " + action, ref);
        return {
          file: unseal(
            n[action],
            company + ":" + ref + action,
            env.GCE_VAULT_KEY,
          ).toString("base64"),
        };
      }
      if (!configured || !["consult", "cancel"].includes(action)) throw Error();
      if (
        action === "cancel" &&
        (n.estado !== "autorizada" ||
          typeof reason !== "string" ||
          reason.trim().length < 15 ||
          reason.length > 255)
      )
        throw Error("reason");
      await event(
        sql,
        action === "cancel" ? "Cancelamento solicitado" : "Consulta",
        ref,
        action === "cancel" ? lock(reason, ref + "reason") : null,
      );
      return {
        send: true,
        key: ref,
        body: action === "cancel" ? { justificativa: reason } : undefined,
      };
    });
    if (!response.send) return res.json(response);
    const key = response.key;
    let out;
    try {
      out = await focus(cfg.token, action, key, response.body);
    } catch {
      await tx((sql) =>
        event(
          sql,
          "Comunicação inconclusiva. Consultar antes de reenviar.",
          key,
        ),
      );
      return fail(
        502,
        "Sem confirmação do provedor. Consulte a nota antes de repetir.",
      );
    }
    const final = await tx(async (sql) => {
      const [n] =
        await sql`select estado from gce_priv.notas where ref=${key} for update`;
      const v = out.result;
      const estado = classify(v, n.estado);
      const reply = lock(JSON.stringify(v), key + "response");
      const xml = out.xml && lock(out.xml, key + "xml"),
        pdf = out.danfe && lock(out.danfe, key + "danfe");
      const protocol = estado === "autorizada" ? v.protocolo || null : null;
      await sql`update gce_priv.notas set estado=${estado},resposta=${reply},protocolo=coalesce(protocolo,${protocol}),chave=coalesce(chave,${v.chave_nfe || null}),xml=coalesce(xml,${xml}),danfe=coalesce(danfe,${pdf}) where ref=${key}`;
      await event(sql, "Retorno · " + estado, key, reply);
      return { estado };
    });
    return res.json(final);
  } catch (e) {
    const errors = {
      denied: "Empresa não autorizada.",
      setup: "Verifique A1, CNPJ, validade e integração de homologação.",
      duplicate:
        "Já existe uma solicitação para esta venda. Consulte Notas fiscais.",
      review: "A venda ou o cadastro mudou. Revise novamente.",
      reason:
        "Informe de 15 a 255 caracteres para cancelar uma nota autorizada.",
    };
    return fail(
      e.message === "denied" ? 403 : 409,
      errors[e.message] ||
        (action === "certificate"
          ? "Confira o A1, senha, titular, validade e cadeia de confiança."
          : "Operação recusada. Confira o cadastro, as regras aprovadas e o servidor."),
    );
  }
}
