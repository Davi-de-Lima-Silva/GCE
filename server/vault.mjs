import forge from "node-forge";
import {
  createCipheriv,
  createDecipheriv,
  randomBytes,
  createHash,
  createPrivateKey,
  createPublicKey,
  X509Certificate,
} from "node:crypto";
export function seal(value, context, key) {
  const iv = randomBytes(12),
    cipher = createCipheriv("aes-256-gcm", Buffer.from(key, "base64"), iv);
  cipher.setAAD(Buffer.from(context));
  return Buffer.concat([
    iv,
    cipher.update(Buffer.from(value)),
    cipher.final(),
    cipher.getAuthTag(),
  ]).toString("base64");
}
export function unseal(blob, context, key) {
  const b = Buffer.from(blob, "base64"),
    cipher = createDecipheriv(
      "aes-256-gcm",
      Buffer.from(key, "base64"),
      b.subarray(0, 12),
    );
  cipher.setAAD(Buffer.from(context));
  cipher.setAuthTag(b.subarray(-16));
  return Buffer.concat([cipher.update(b.subarray(12, -16)), cipher.final()]);
}
export function inspectA1(file, password, cnpj, roots) {
  if (
    !roots ||
    !password ||
    !cnpj ||
    typeof file !== "string" ||
    file.length > 1400000
  )
    throw Error();
  const bytes = Buffer.from(file, "base64");
  const p = forge.pkcs12.pkcs12FromAsn1(
    forge.asn1.fromDer(bytes.toString("binary")),
    true,
    password,
  );
  const bags = p.safeContents.flatMap((c) => c.safeBags);
  const keys = bags.filter((b) => b.key),
    certs = bags.filter((b) => b.cert).map((b) => b.cert);
  if (keys.length !== 1) throw Error();
  const key = createPrivateKey(forge.pki.privateKeyToPem(keys[0].key));
  const leaf = certs.find((c) =>
    new X509Certificate(forge.pki.certificateToPem(c)).checkPrivateKey(key),
  );
  if (
    !leaf ||
    leaf.getExtension("basicConstraints")?.cA ||
    !leaf.getExtension("keyUsage")?.digitalSignature
  )
    throw Error();
  const pem = forge.pki.certificateToPem(leaf);
  const x = new X509Certificate(pem);
  if (!x.checkPrivateKey(key) || !x.publicKey.equals(createPublicKey(key)))
    throw Error();
  const san = forge.asn1.fromDer(leaf.getExtension("subjectAltName").value);
  const other = san.value.find(
    (n) =>
      n.tagClass === 128 &&
      n.type === 0 &&
      n.constructed &&
      n.value[0]?.type === 6 &&
      forge.asn1.derToOid(n.value[0].value) === "2.16.76.1.3.3",
  );
  if (
    !/^([A-Z0-9]{12}[0-9]{2})$/.test(cnpj) ||
    other?.value[1]?.value[0]?.value !== cnpj
  )
    throw Error();
  const chain = [leaf];
  while (chain.length < certs.length) {
    const next = certs.find(
      (c) => !chain.includes(c) && chain.at(-1).isIssuer(c),
    );
    if (!next) break;
    chain.push(next);
  }
  const anchors = roots.match(
    /-----BEGIN CERTIFICATE-----[\s\S]+?-----END CERTIFICATE-----/g,
  );
  if (!anchors?.length) throw Error();
  forge.pki.verifyCertificateChain(forge.pki.createCaStore(anchors), chain);
  if (
    leaf.validity.notAfter <= new Date() ||
    leaf.validity.notBefore > new Date()
  )
    throw Error();
  return {
    expires: leaf.validity.notAfter,
    hash: createHash("sha256").update(x.raw).digest("hex"),
  };
}
