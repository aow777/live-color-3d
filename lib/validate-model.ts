import { HttpError } from "./http";
import { meshStats, weldPositions } from "./mesh";
import { parseStl } from "./stl";
import { assertMeshLimits, parse3mf } from "./threemf";

function asBuffer(bytes: Uint8Array): ArrayBuffer {
  return bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer;
}

export async function inspectModel(filename: string, bytes: Uint8Array) {
  if (bytes.byteLength > 25 * 1024 * 1024) {
    throw new HttpError(400, "That file is over 25 MB. Send a smaller STL or 3MF.");
  }
  const ext = filename.toLowerCase().split(".").pop();
  if (ext === "stl") {
    const welded = weldPositions(parseStl(asBuffer(bytes)));
    const stats = meshStats(welded.verts, welded.tris);
    try {
      assertMeshLimits(stats.triangles, bytes.byteLength);
    } catch (error) {
      throw new HttpError(400, error instanceof Error ? error.message : "That STL can't be painted.");
    }
    return { kind: "stl" as const, stats };
  }
  if (ext === "3mf") {
    const model = await parse3mf(bytes);
    const stats = meshStats(model.verts, model.tris);
    try {
      assertMeshLimits(stats.triangles, bytes.byteLength);
    } catch (error) {
      throw new HttpError(400, error instanceof Error ? error.message : "That 3MF can't be painted.");
    }
    return { kind: "3mf" as const, stats };
  }
  throw new HttpError(400, "Upload an .stl or .3mf file.");
}
