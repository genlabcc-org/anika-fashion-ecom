export function getIndianShippingNumber(phone) {
  const compact = String(phone ?? "").replace(/[\s().-]/g, "");
  const match = /^(?:\+?91|0)?(\d{10})$/.exec(compact);
  return match?.[1] ?? "";
}
