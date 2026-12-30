import { createHmac } from "node:crypto";
export function signedList(
  cfg,
  now = Math.floor(Date.now() / 1000),
  cursor = "",
) {
  const path = "/order/202309/orders/search";
  const params = {
    app_key: cfg.appKey,
    timestamp: String(now),
    shop_cipher: cfg.cipher,
    page_size: "20",
  };
  if (cursor) params.page_token = cursor;
  const body = JSON.stringify({
    create_time_ge: now - 86400,
    create_time_lt: now,
  });
  const input =
    path +
    Object.keys(params)
      .sort()
      .map((k) => k + params[k])
      .join("") +
    body;
  const sign = createHmac("sha256", cfg.secret)
    .update(cfg.secret + input + cfg.secret)
    .digest("hex");
  return {
    url:
      "https://open-api.tiktokglobalshop.com" +
      path +
      "?" +
      new URLSearchParams({ ...params, sign }),
    body,
  };
}
export async function importShop(cfg, save, request = fetch) {
  if (
    !cfg?.enabled ||
    !cfg.token ||
    !cfg.secret ||
    !cfg.appKey ||
    !cfg.cipher ||
    !cfg.shopId
  )
    throw Error("Loja não autorizada");
  let cursor = "",
    count = 0,
    skipped = 0;
  const now = Math.floor(Date.now() / 1000);
  for (let page = 0; page < 5; page++) {
    const { url, body } = signedList(cfg, now, cursor);
    const r = await request(url, {
      method: "POST",
      redirect: "error",
      headers: {
        "Content-Type": "application/json",
        "x-tts-access-token": cfg.token,
      },
      body,
      signal: AbortSignal.timeout(8000),
    });
    if (!r.ok) throw Error("TikTok indisponível");
    const data = await r.json();
    if (data.code !== 0 || !Array.isArray(data.data?.orders))
      throw Error("Pedidos indisponíveis");
    for (const order of data.data.orders) {
      if (
        typeof order.id !== "string" ||
        !order.id ||
        (order.shop_id && String(order.shop_id) !== String(cfg.shopId))
      )
        throw Error("Origem inválida");
      const items = (order.line_items || []).map((l) => ({
        sku: l.seller_sku,
        external: l.sku_id,
        price: l.sale_price,
        quantity: l.quantity,
      }));
      const record = {
        id: order.id,
        status: order.status,
        items,
        currency: order.payment?.currency,
        total: order.payment?.total_amount,
        recipient: order.recipient_address,
      };
      if (await save(cfg.shopId, record)) count++;
      else skipped++;
    }
    cursor = data.data.next_page_token;
    if (!cursor) break;
  }
  return { count, skipped, more: !!cursor };
}
