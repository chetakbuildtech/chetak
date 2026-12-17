import { api, Row } from "./lib";

/** Fills a business form from its GSTIN. Text the person already typed is kept. */
export const gstFill = (nameField = "name") => async (v: Row) => {
  const r = await api<Row>(`gst/${encodeURIComponent(String(v.gstin).trim())}`);
  const d = r.details;
  const keep = (key: string, value?: string) => (v[key] ? v[key] : value ?? "");
  return {
    values: {
      gstin: r.gstin, stateCode: r.stateCode,
      ...(d ? { [nameField]: keep(nameField, d.tradeName || d.legalName), address: keep("address", d.address), city: keep("city", d.city), legalName: d.legalName, gstRegisteredOn: d.registeredOn, gstStatus: d.status } : {}),
    },
    note: d ? `${d.legalName} · ${d.status}${d.registeredOn ? ` · GST registered ${d.registeredOn}` : ""}${d.constitution ? ` · ${d.constitution}` : ""}` : `PAN ${r.pan}. ${r.message}`,
  };
};
