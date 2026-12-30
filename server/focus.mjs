import { review } from "./review.js";
import { documentOK, invalid } from "./validation.js";
import { createHash } from "node:crypto";
const host = "https://homologacao.focusnfe.com.br";
export function classify(r, prior = "pendente") {
  if (prior === "cancelada") return prior;
  if (
    r.status === "cancelado" &&
    prior === "autorizada" &&
    ["101", "135", "155"].includes(String(r.status_sefaz))
  )
    return "cancelada";
  if (prior === "autorizada") return prior;
  if (
    r.status === "autorizado" &&
    String(r.status_sefaz) === "100" &&
    /^\d{44}$/.test(String(r.chave_nfe || "").replace(/^NFe/, "")) &&
    /^\d{15}$/.test(String(r.protocolo || ""))
  )
    return "autorizada";
  return r.status === "erro_autorizacao" ? "rejeitada" : "pendente";
}
export function prepare(state, id, f, rules) {
  const v = review(state, id, f),
    c = v.customer;
  if (
    v.missing.length ||
    !documentOK(f.cnpj, true) ||
    !c ||
    !documentOK(c.doc) ||
    invalid(c) ||
    invalid(f) ||
    !/^\d{7}$/.test(f.cnae) ||
    !/^\d{1,3}$/.test(f.series)
  )
    throw Error("Cadastro incompleto");
  const rule = rules?.find(
    (r) =>
      r.cnpj === f.cnpj &&
      r.regime === f.regime &&
      r.uf === f.uf &&
      r.destination === c.uf &&
      r.operation === f.operation &&
      r.buyer === (c.doc.length === 11 ? "cpf" : "cnpj") &&
      r.ie === (c.ie || "") &&
      r.sale === id &&
      r.total === v.total &&
      r.payment === v.payment &&
      r.method === (v.method || ""),
  );
  if (!rule?.approved || !rule.header || !rule.lines)
    throw Error("Sem regra aprovada");
  const payload = {
    ...rule.header,
    natureza_operacao: f.operation,
    serie: f.series,
    cnpj_emitente: f.cnpj,
    regime_tributario_emitente: f.regime,
    nome_destinatario:
      "NF-E EMITIDA EM AMBIENTE DE HOMOLOGACAO - SEM VALOR FISCAL",
    [c.doc.length === 11 ? "cpf_destinatario" : "cnpj_destinatario"]: c.doc,
    inscricao_estadual_destinatario: c.ie || undefined,
    logradouro_destinatario: c.street,
    numero_destinatario: c.number,
    bairro_destinatario: c.district,
    municipio_destinatario: c.city,
    uf_destinatario: c.uf,
    cep_destinatario: c.cep.replace(/\D/g, ""),
    complemento_destinatario: c.extra || undefined,
    valor_total: (v.total / 100).toFixed(2),
    items: [],
  };
  for (const k of [
    "tipo_documento",
    "local_destino",
    "finalidade_emissao",
    "consumidor_final",
    "presenca_comprador",
    "indicador_inscricao_estadual_destinatario",
    "modalidade_frete",
  ])
    if (!String(payload[k] ?? "").trim()) throw Error("Operação incompleta");
  payload.items = v.items.map((item, i) => {
    const t = item.tax,
      validated = rule.lines.find(
        (l) =>
          l.code === item.code &&
          l.qty === item.qty &&
          l.total === item.total &&
          l.ncm === t.ncm &&
          l.cfop === t.cfop &&
          l.origin === t.origem &&
          l.cst === (t.cst || t.csosn),
      );
    if (
      !validated?.fields ||
      t.unidade !== t.tributavel ||
      !item.name ||
      !item.code
    )
      throw Error("Item sem validação");
    const price = (item.total / 100 / item.qty).toFixed(10);
    return {
      ...validated.fields,
      numero_item: i + 1,
      codigo_produto: item.code,
      descricao: item.name,
      codigo_ncm: t.ncm,
      cest: t.cest || undefined,
      cfop: t.cfop,
      icms_origem: t.origem,
      icms_situacao_tributaria: t.cst || t.csosn,
      unidade_comercial: t.unidade,
      unidade_tributavel: t.tributavel,
      quantidade_comercial: item.qty,
      quantidade_tributavel: item.qty,
      valor_unitario_comercial: price,
      valor_unitario_tributavel: price,
      valor_bruto: (item.total / 100).toFixed(2),
      codigo_barras_comercial: t.gtin || undefined,
      codigo_barras_tributavel: t.gtin || undefined,
    };
  });
  const digest = createHash("sha256")
    .update(JSON.stringify({ payload, v }))
    .digest("hex");
  return { digest, payload };
}
export async function focus(token, action, ref, body, request = fetch) {
  const path =
    "/v2/nfe" +
    (action === "issue" ? "?ref=" : "/" + "") +
    encodeURIComponent(ref);
  const headers = {
    Authorization: "Basic " + Buffer.from(token + ":").toString("base64"),
    "Content-Type": "application/json",
  };
  const options = {
    headers,
    redirect: "error",
    signal: AbortSignal.timeout(12000),
  };
  const r = await request(host + path, {
    ...options,
    method:
      action === "issue" ? "POST" : action === "cancel" ? "DELETE" : "GET",
    body: body ? JSON.stringify(body) : undefined,
  });
  if (!r.ok) throw Error("Provedor HTTP " + r.status);
  const result = await r.json();
  if (result.ref && result.ref !== ref) throw Error("Referência divergente");
  async function file(p, xml) {
    if (!p) return null;
    const url = new URL(p, host);
    if (url.origin !== host || !url.pathname.startsWith("/arquivos/"))
      return null;
    try {
      const f = await request(url, options);
      if (!f.ok) return null;
      const bytes = Buffer.from(await f.arrayBuffer());
      if (bytes.length > 2500000) return null;
      if (
        xml
          ? !bytes.toString().includes("nfeProc") ||
            !bytes
              .toString()
              .includes(String(result.chave_nfe).replace(/^NFe/, ""))
          : !bytes.toString("ascii", 0, 5).startsWith("%PDF-")
      )
        return null;
      return bytes;
    } catch {
      return null;
    }
  }
  return {
    result,
    xml: await file(result.caminho_xml_nota_fiscal, true),
    danfe: await file(result.caminho_danfe, false),
  };
}
