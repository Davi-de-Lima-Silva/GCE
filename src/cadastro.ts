export { clean, documentOK, invalid } from "../server/validation.js";
export type Fields = Record<string, string>;
export const address = {
  cep: "CEP",
  uf: "UF",
  city: "Município",
  ibge: "Código IBGE",
  district: "Bairro",
  street: "Logradouro",
  number: "Número",
  extra: "Complemento",
};
export const person = {
  name: "Nome completo ou razão social",
  doc: "CPF ou CNPJ",
  ie: "Inscrição estadual",
  phone: "Telefone / WhatsApp",
  email: "E-mail",
};
