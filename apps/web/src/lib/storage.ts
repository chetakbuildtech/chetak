import { put, get, del } from "@vercel/blob";
import { Binary } from "mongodb";
import { mongo } from "./core";

const useBlob = () => Boolean(process.env.BLOB_READ_WRITE_TOKEN || process.env.BLOB_STORE_ID);
type Row = { _id: string; data: Binary };

/** Private Vercel Blob in production; MongoDB when no Blob store is configured (local development and tests). */
export async function saveFile(path: string, data: Buffer, contentType: string) {
  if (useBlob()) await put(path, data, { access: "private", contentType, allowOverwrite: true, addRandomSuffix: false });
  else await (await mongo()).db.collection<Row>("files").replaceOne({ _id: path }, { data: new Binary(data) }, { upsert: true });
}
export async function readFile(path: string): Promise<Buffer | null> {
  if (useBlob()) {
    const r = await get(path, { access: "private", useCache: false });
    return r?.stream ? Buffer.from(await new Response(r.stream).arrayBuffer()) : null;
  }
  const d = await (await mongo()).db.collection<Row>("files").findOne({ _id: path });
  return d ? Buffer.from(d.data.buffer) : null;
}
export async function removeFile(path: string) {
  if (useBlob()) await del(path);
  else await (await mongo()).db.collection<Row>("files").deleteOne({ _id: path });
}
