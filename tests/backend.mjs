import { test } from "node:test";
import assert from "node:assert/strict";
import { classify, focus, prepare } from "../server/focus.mjs";
import { seal, unseal, inspectA1 } from "../server/vault.mjs";
import { importShop } from "../server/tiktok.mjs";
import { randomBytes } from "node:crypto";
import handler from "../api/fiscal.mjs";
test("nenhum simples aceite equivale a autorização", () => {
  const v = {
    status: "autorizado",
    status_sefaz: "100",
    chave_nfe: "1".repeat(44),
  };
  assert.equal(classify(v), "pendente");
  assert.equal(classify({ ...v, protocolo: "2".repeat(15) }), "autorizada");
  assert.equal(classify({ status: "processando_autorizacao" }), "pendente");
  assert.equal(classify({ status: "erro_autorizacao" }), "rejeitada");
  assert.equal(
    classify({ status: "cancelado", status_sefaz: 135 }, "autorizada"),
    "cancelada",
  );
  assert.equal(
    classify({ status: "erro_autorizacao" }, "autorizada"),
    "autorizada",
  );
});
test("provedor simulado, timeout e recusa de download de origem externa", async () => {
  const r = await focus("test", "issue", "abc", {}, async (url) => {
    assert.equal(url, "https://homologacao.focusnfe.com.br/v2/nfe?ref=abc");
    return Response.json({
      status: "processando_autorizacao",
      caminho_danfe: "https://example.invalid/d.pdf",
    });
  });
  assert.equal(r.danfe, null);
  await assert.rejects(
    focus("test", "consult", "abc", null, async () => {
      throw Error("timeout");
    }),
  );
  await assert.rejects(
    focus(
      "test",
      "consult",
      "abc",
      null,
      async () => new Response("", { status: 401 }),
    ),
  );
  assert.throws(() => prepare({ sales: [] }, "invalida", {}, []));
});
test("cofre não aceita contexto diferente, arquivo inválido ou alteração", () => {
  const key = randomBytes(32).toString("base64");
  const v = seal("fixture", "a", key);
  assert.equal(unseal(v, "a", key).toString(), "fixture");
  assert.throws(() => unseal(v, "b", key));
  assert.throws(() => unseal(v.slice(3), "a", key));
  assert.throws(() =>
    inspectA1("invalido", "teste", "11222333000181", "invalido"),
  );
});
test("TikTok sem autorização não importa e nova leitura ignora ID repetido", async () => {
  const ids = new Set();
  await assert.rejects(importShop({}, () => true));
  const r = await importShop(
    {
      enabled: true,
      token: "teste",
      appKey: "teste",
      secret: "teste",
      cipher: "x",
      shopId: "a",
    },
    async (loja, o) => {
      if (ids.has(loja + o.id)) return false;
      ids.add(loja + o.id);
      return true;
    },
    async () =>
      Response.json({
        code: 0,
        data: { orders: [{ id: "123" }, { id: "123" }] },
      }),
  );
  assert.equal(r.count, 1);
  assert.equal(r.skipped, 1);
});
test("endpoint sem autorização retorna 401", async () => {
  const res = {
    setHeader() {},
    status(n) {
      assert.equal(n, 401);
      return this;
    },
    json(x) {
      return x;
    },
  };
  await handler(
    {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: {
        action: "issue",
        company: "00000000-0000-4000-8000-000000000001",
      },
    },
    res,
  );
});
