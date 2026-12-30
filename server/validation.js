export function clean(v = "") {
  return v.toUpperCase().replace(/[.\/\s-]/g, "");
}
export function documentOK(raw = "", company = false) {
  const s = clean(raw);
  if (/^(.)\1+$/.test(s)) return false;
  const cpf = !company && /^\d{11}$/.test(s);
  if (!cpf && !/^[0-9A-Z]{12}\d{2}$/.test(s)) return false;
  for (const n of [s.length - 2, s.length - 1]) {
    let sum = 0;
    for (let j = 0; j < n; j++)
      sum += (s.charCodeAt(j) - 48) * (cpf ? n + 1 - j : 2 + ((n - 1 - j) % 8));
    const mod = sum % 11;
    if (Number(s[n]) !== (mod < 2 ? 0 : 11 - mod)) return false;
  }
  return true;
}
export function invalid(f) {
  if (f.doc && !documentOK(f.doc)) return "CPF ou CNPJ inválido.";
  if (f.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(f.email))
    return "Confira o e-mail.";
  if (f.cep && !/^\d{8}$/.test(clean(f.cep)))
    return "Informe 8 dígitos no CEP.";
  if (
    f.uf &&
    !/^(AC|AL|AP|AM|BA|CE|DF|ES|GO|MA|MT|MS|MG|PA|PB|PR|PE|PI|RJ|RN|RS|RO|RR|SC|SP|SE|TO)$/i.test(
      f.uf,
    )
  )
    return "Confira a UF.";
  if (f.ibge && !/^\d{7}$/.test(f.ibge)) return "Código IBGE inválido.";
  if (f.phone && !/^\d{10,13}$/.test(f.phone.replace(/\D/g, "")))
    return "Confira o telefone e o DDD.";
  return "";
}
