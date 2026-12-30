import forge from "node-forge";
import { inspectA1 } from "../server/vault.mjs";
import assert from "node:assert/strict";
import test from "node:test";
test("certificado sintético com CNPJ, senha e raiz verificados", () => {
  const { pki, asn1: a } = forge;
  const ca = pki.rsa.generateKeyPair(2048),
    user = pki.rsa.generateKeyPair(2048);
  const cert = (key, name, root) => {
    const c = pki.createCertificate();
    c.publicKey = key.publicKey;
    c.serialNumber = root ? "01" : "02";
    c.validity.notBefore = new Date(Date.now() - 60000);
    c.validity.notAfter = new Date(Date.now() + 3600000);
    c.setSubject([{ name: "commonName", value: name }]);
    c.setIssuer([{ name: "commonName", value: "TEST CA" }]);
    const san = a.create(0, 16, true, [
      a.create(128, 0, true, [
        a.create(0, 6, false, a.oidToDer("2.16.76.1.3.3").getBytes()),
        a.create(128, 0, true, [a.create(0, 12, false, "11222333000181")]),
      ]),
    ]);
    c.setExtensions([
      { name: "basicConstraints", cA: root },
      { name: "keyUsage", keyCertSign: root, digitalSignature: true },
      ...(root ? [] : [{ id: "2.5.29.17", value: a.toDer(san).getBytes() }]),
    ]);
    c.sign(ca.privateKey, forge.md.sha256.create());
    return c;
  };
  const root = cert(ca, "TEST CA", true),
    leaf = cert(user, "TEST", false);
  const file = forge.util.encode64(
    a
      .toDer(
        forge.pkcs12.toPkcs12Asn1(user.privateKey, [leaf], "test", {
          algorithm: "3des",
        }),
      )
      .getBytes(),
  );
  const pem = pki.certificateToPem(root);
  assert.equal(inspectA1(file, "test", "11222333000181", pem).hash.length, 64);
  assert.throws(() => inspectA1(file, "test", "00000000000000", pem));
  assert.throws(() => inspectA1(file, "wrong", "11222333000181", pem));
  assert.throws(() => inspectA1(file, "test", "11222333000181", ""));
});
