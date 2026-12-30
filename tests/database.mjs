import { PGlite } from "@electric-sql/pglite";
import fs from "node:fs";
import assert from "node:assert/strict";
const db = new PGlite();
await db.exec(
  "create role anon;create role authenticated;create schema auth;create table auth.users(id uuid primary key,email text, email_confirmed_at timestamptz,deleted_at timestamptz);create function auth.uid() returns uuid language sql as $$select current_setting('request.jwt.claim.sub')::uuid$$;grant usage on schema auth to authenticated;grant all on all functions in schema auth to authenticated;",
);
for (const file of fs.readdirSync("supabase/migrations").sort()) {
  try {
    await db.exec(
      fs.readFileSync("supabase/migrations/" + file, "utf8").trim(),
    );
    console.log(file, "OK");
  } catch (e) {
    console.error(file, e.message, e.position, e.where);
    process.exit(1);
  }
}
const uid = "00000000-0000-4000-8000-000000000001",
  other = "00000000-0000-4000-8000-000000000002";
const get = async (q, args = []) => (await db.query(q, args)).rows;
const user = async (id) =>
  db.exec(
    "reset role;set role authenticated;set request.jwt.claim.sub='" + id + "'",
  );
const rpc = async (id, act = "ler", v = "", alvo = null) =>
  (
    await get("select public.gce_contexto($1,$2,$3,$4) as r", [
      id,
      act,
      v,
      alvo,
    ])
  )[0].r;
await db.exec(
  "insert into auth.users values ('" +
    uid +
    "','teste@example.invalid',now(),null),('" +
    other +
    "','teste2@example.invalid',now(),null)",
);
await user(uid);
const a = (await rpc(null, "criar", "Loja 1")).empresa;
assert.equal((await get("select gce_conta() as r"))[0].r.empresa, a);
const b = (await rpc(null, "criar", "Loja 2")).empresa;
await assert.rejects(get("select gce_conta()"), /Central/);
assert.equal((await get("select * from gce_central()")).length, 2);
assert.equal((await rpc(b)).titulo, "Loja 2");
await assert.rejects(rpc(null, "criar", "Loja 1"));
const invite = (await rpc(a, "convidar", "teste2@example.invalid")).codigo;
const save = (id, ver, doc) =>
  get("select salvar_emitente($1,$2,$3)", [
    id,
    ver,
    JSON.stringify({ cnpj: doc }),
  ]);
await save(a, 0, "11222333000181");
await assert.rejects(save(a, 1, "11222333000180"));
await assert.rejects(save(a, 2, "11222333000181"));
await assert.rejects(save(b, 0, "11222333000181"));
await assert.rejects(
  get("update gce_estado set revisao=1,dados=$1 where empresa_id=$2", [
    JSON.stringify({ customers: [{ name: "teste", id: "c", companyId: b }] }),
    a,
  ]),
);
await user(other);
await rpc(null, "entrar", "", invite);
assert.equal((await rpc(null)).admin, false);
await assert.rejects(rpc(b));
await assert.rejects(save(a, 1, "11222333000181"));
assert.equal((await get("select * from gce_estado")).length, 0);
assert.equal((await get("select * from gce_fiscal")).length, 0);
await assert.rejects(get("select * from gce_priv.a1"));
await db.exec(
  "reset role;set role gce_fiscal_backend;set gce.usuario='" +
    uid +
    "';set gce.empresa='" +
    a +
    "'",
);
assert.equal((await get("select * from gce_estado")).length, 1);
const issue = (id) =>
  get(
    "insert into gce_priv.notas(empresa_id,venda,ambiente,requisicao) values ($1,'v1','homologacao','mock')",
    [id],
  );
await issue(a);
await assert.rejects(issue(a));
await assert.rejects(issue(b));
await db.exec("set gce.usuario='" + other + "'");
assert.equal((await get("select * from gce_priv.notas")).length, 0);
console.log(
  "OK: central, duplicidades, cadastro, permissões, isolamento e notas",
);
await db.close();
