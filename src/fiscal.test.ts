import { it, expect } from "vitest";
import { createOrder, deliverOrder, saveCustomer, createSale } from "./domain";
import { demoDb } from "./seed";
import { documentOK } from "./cadastro";
import { review, checkTax } from "../server/review.js";
const now = new Date().toISOString(),
  ctx = { now, userId: "usr_ana", companyId: "emp_oficina" },
  db = demoDb(now);
const variantId = db.variants.find((v) => v.code === "CAM-PT-M")!.id;
const client = { name: "Cliente teste", doc: "529.982.247-25", city: "Teste" };
it("valida documentos numéricos e alfanuméricos e rejeita dígitos incorretos", () => {
  expect(documentOK(client.doc)).toBe(true);
  expect(documentOK("12.ABC.345/01DE-35", true)).toBe(true);
  expect(documentOK("00000000000")).toBe(false);
  expect(documentOK("11222333000180", true)).toBe(false);
});
it("preserva cliente e reserva ao entregar sem repetir cadastro", () => {
  const o = createOrder(db, ctx, {
    customer: client,
    variantId,
    qty: 1,
    valueCents: 3000,
    reference: "P",
  });
  if (!o.ok) throw Error(o.error);
  expect(o.db.orders.find(x=>x.id===o.data.id)?.stage).toBe("preparacao");
  const done = deliverOrder(o.db, ctx, {
    orderId: o.data.id,
    idempotencyKey: "pedido-fiscal",
    payment: "recebido",
  });
  if (!done.ok) throw Error(done.error);
  expect(done.db.customers).toHaveLength(1);
  expect(done.data.sale.customerId).toBe(done.db.customers![0].id);
  expect(done.db.customers![0].city).toBe("Teste");
  expect(saveCustomer(done.db, ctx, client).ok).toBe(false);
  const before = structuredClone(done.db);
  const p = review(done.db, done.data.sale.id, {});
  expect(p.missing.length).toBeGreaterThan(0);
  expect(done.db).toEqual(before);
});
it("não reserva se o CPF é inválido e não aceita cliente de outra empresa", () => {
  const old = structuredClone(db);
  expect(
    createOrder(db, ctx, {
      customer: { ...client, doc: "123" },
      variantId,
      qty: 1,
      valueCents: 3000,
      reference: "P",
    }).ok,
  ).toBe(false);
  expect(db).toEqual(old);
  expect(saveCustomer(db, ctx, { name: "X", id: "inexistente" }).ok).toBe(
    false,
  );
});
it("venda com apenas nome aceita reenvio e mantém o cliente único", () => {
  const data = {
    customer: { name: "Teste" },
    lines: [{ variantId, qty: 1, totalCents: 900 }],
    payment: "recebido" as const,
    idempotencyKey: "cliente",
    reference: "",
  };
  const s = createSale(db, ctx, data);
  if (!s.ok) throw Error(s.error);
  const r = createSale(s.db, ctx, data);
  if (!r.ok) throw Error(r.error);
  expect(r.db.customers).toHaveLength(1);
  expect(s.db.balances).toEqual(r.db.balances);
  expect(r.data.replayed).toBe(true);
});
it("impede CST e CSOSN simultâneos e GTIN inválido", () => {
  const failures = checkTax({ cst: "00", csosn: "102", gtin: "123" });
  expect(failures).toContain("GTIN");
  expect(failures).toContain("CST ou CSOSN (somente um)");
});
