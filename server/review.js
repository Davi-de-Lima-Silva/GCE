export function ready(data, keys) {
  return keys.split(" ").filter((k) => !String(data?.[k] ?? "").trim());
}
export const issuerKeys =
  "legal cnpj ie cnae nature regime opened cep uf city ibge district street number email phone responsible";
export const recipientKeys = "name doc cep uf city ibge district street number";
export const taxKeys = "ncm origem cfop unidade tributavel";
export function checkTax(f = {}) {
  const errors = ready(f, taxKeys);
  for (const [k, re] of Object.entries({
    ncm: /^\d{8}$/,
    cest: /^\d{7}$/,
    origem: /^[0-8]$/,
    cfop: /^\d{4}$/,
    cst: /^\d{2}$/,
    csosn: /^\d{3}$/,
  }))
    if (f[k] && !re.test(f[k])) errors.push(k);
  if (!!f.cst === !!f.csosn) errors.push("CST ou CSOSN (somente um)");
  if (f.gtin) {
    const a = f.gtin.split("").reverse().map(Number);
    if (
      ![8, 12, 13, 14].includes(a.length) ||
      a.reduce((n, x, i) => n + x * (i % 2 ? 3 : 1), 0) % 10 !== 0
    )
      errors.push("GTIN");
  }
  return errors;
}
export function review(state, venda, company) {
  const sale = state.sales?.find(
    (s) => s.id === venda && s.status === "valida",
  );
  if (!sale) throw Error("Venda inválida ou cancelada.");
  const customer = state.customers?.find((c) => c.id === sale.customerId);
  const missing = [
    ...ready(company, issuerKeys + " operation series").map(
      (k) => "Emitente: " + k,
    ),
    ...ready(customer, recipientKeys).map((k) => "Destinatário: " + k),
  ];
  const items = sale.lines
    .filter((l) => l.qty > 0)
    .map((l) => {
      const variant = state.variants.find((v) => v.id === l.variantId);
      const product = state.products.find((p) => p.id === variant?.productId);
      const tax = product?.fiscal || {};
      missing.push(
        ...checkTax(tax).map((k) => (variant?.code || l.id) + ": " + k),
      );
      if (
        !product ||
        !variant ||
        !Number.isSafeInteger(l.qty) ||
        !Number.isSafeInteger(l.totalCents) ||
        l.totalCents < 0
      )
        missing.push("Item inválido");
      return {
        id: l.id,
        code: variant?.code,
        name: product?.name,
        qty: l.qty,
        total: l.totalCents,
        tax,
      };
    });
  if (
    !items.length ||
    sale.totalCents <= 0 ||
    items.reduce((n, i) => n + i.total, 0) !== sale.totalCents
  )
    missing.push("Confira o total dos itens");
  return {
    sale: sale.id,
    number: sale.number,
    payment: sale.payment,
    method: sale.method,
    total: sale.totalCents,
    customer,
    company,
    items,
    missing,
  };
}
