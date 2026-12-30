import { supabase } from "./supabase";
export async function fiscal(
  company: string,
  action: string,
  body: Record<string, unknown> = {},
) {
  if (import.meta.env.VITE_FISCAL_PAUSED) {
    if (action === "status") return {configured:false,shop:false,notes:[],events:[],queue:[]}
    throw Error("Integração fiscal ainda não habilitada.")
  }
  const { data } = await supabase.auth.getSession();
  if (!data.session) throw Error("Entre novamente.");
  const res = await fetch("/api/fiscal", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: "Bearer " + data.session.access_token,
    },
    body: JSON.stringify({ company, action, ...body }),
  });
  if (!res.headers.get("content-type")?.includes("json"))
    throw Error(
      "Servidor fiscal indisponível. Use o ambiente de homologação configurado.",
    );
  const result = await res.json();
  if (!res.ok) throw Error(result.error || "Falha na operação fiscal.");
  return result;
}

