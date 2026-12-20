import { put, get, del } from "@vercel/blob";
import { Binary } from "mongodb";
import { mongo } from "./core";

const useBlob = () => Boolean(process.env.BLOB_READ_WRITE_TOKEN || process.env.BLOB_STORE_ID);
type Row = { _id: string; data: Binary };

/** Private Vercel Blob in production; MongoDB when no Blob store is configured (local development and tests). */
export async function saveFile(path: string, data: Buffer, contentType: string) {
  if (useBlob()) {
    try { await put(path, data, { access: "private", contentType, allowOverwrite: true, addRandomSuffix: false }); return; }
    catch (e) {
      // A store that refuses the write (for example one created as public, or a token without access) must not stop the work:
      // small files fall back to MongoDB, which is private and always available.
      console.error("blob write failed, storing in MongoDB instead:", (e as Error).message);
      if (data.length > 8_000_000) throw e;
    }
  }
  await (await mongo()).db.collection<Row>("files").replaceOne({ _id: path }, { data: new Binary(data) }, { upsert: true });
}
export async function readFile(path: string): Promise<Buffer | null> {
  if (useBlob()) {
    try {
      const r = await get(path, { access: "private", useCache: false });
      if (r?.stream) return Buffer.from(await new Response(r.stream).arrayBuffer());
    } catch { /* not in Blob: look in MongoDB below */ }
  }
  const d = await (await mongo()).db.collection<Row>("files").findOne({ _id: path });
  return d ? Buffer.from(d.data.buffer) : null;
}
export async function removeFile(path: string) {
  if (useBlob()) { try { await del(path); } catch { /* may only exist in MongoDB */ } }
  await (await mongo()).db.collection<Row>("files").deleteOne({ _id: path });
}
