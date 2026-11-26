import JSZip from "jszip";
import type { Filament } from "./types";
import { decodeFilamentSlot, encodeFilamentSlot } from "./paint-color";
import { meshStats, weldPositions } from "./mesh";

export type ParsedModel = {
  verts: Float32Array;
  tris: Uint32Array;
  paint: Uint8Array;
  filamentHexes: string[];
};

function xmlEscape(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function num(value: number): string {
  if (!Number.isFinite(value)) return "0";
  const rounded = Math.round(value * 1000) / 1000;
  return String(rounded);
}

function attr(source: string, name: string): string {
  const match = new RegExp(`${name}\\s*=\\s*"([^"]*)"`).exec(source);
  return match ? match[1] : "";
}

function repeat(count: number, value: string): string[] {
  return Array.from({ length: count }, () => value);
}

function projectSettings(filaments: Filament[], bed: { x: number; y: number; z: number }): string {
  const count = Math.max(1, filaments.length);
  const colours = filaments.map((filament) => filament.hex);
  const settings = {
    from: "project",
    version: "2.2.0.0",
    printer_model: "Bambu Lab H3C",
    printer_settings_id: "Bambu Lab H3C 0.4 nozzle",
    printable_height: String(bed.z),
    printable_area: ["0x0", `${bed.x}x0`, `${bed.x}x${bed.y}`, `0x${bed.y}`],
    bed_exclude_area: [] as string[],
    nozzle_diameter: ["0.4"],
    filament_colour: colours,
    filament_type: repeat(count, "PLA"),
    filament_vendor: repeat(count, "Bambu Lab"),
    filament_density: repeat(count, "1.24"),
    filament_diameter: repeat(count, "1.75"),
    filament_cost: repeat(count, "20"),
    filament_settings_id: repeat(count, "Bambu PLA Basic @BBL X1C"),
    filament_ids: repeat(count, "GFA00"),
    filament_is_support: repeat(count, "0"),
    filament_soluble: repeat(count, "0"),
    filament_multi_colour: repeat(count, "0"),
    filament_map: repeat(count, "1"),
  };
  return JSON.stringify(settings, null, 2);
}

function modelSettings(name: string, triangles: number, filamentCount: number): string {
  const safe = xmlEscape(name);
  const maps = Array.from({ length: filamentCount }, () => "1").join(" ");
  return `<?xml version="1.0" encoding="UTF-8"?>
<config>
  <object id="2">
    <metadata key="name" value="${safe}"/>
    <metadata key="extruder" value="1"/>
    <metadata face_count="${triangles}"/>
    <part id="1" subtype="normal_part">
      <metadata key="name" value="${safe}"/>
      <metadata key="matrix" value="1 0 0 0 0 1 0 0 0 0 1 0 0 0 0 1"/>
      <mesh_stat face_count="${triangles}" edges_fixed="0" degenerate_facets="0" facets_removed="0" facets_reversed="0" backwards_edges="0"/>
    </part>
  </object>
  <plate>
    <metadata key="plater_id" value="1"/>
    <metadata key="plater_name" value=""/>
    <metadata key="locked" value="false"/>
    <metadata key="filament_maps" value="${maps}"/>
    <model_instance>
      <metadata key="object_id" value="2"/>
      <metadata key="instance_id" value="0"/>
      <metadata key="identify_id" value="1"/>
    </model_instance>
  </plate>
  <assemble>
    <assemble_item object_id="2" instance_id="0" transform="1 0 0 0 1 0 0 0 1 0 0 0" offset="0 0 0"/>
  </assemble>
</config>
`;
}

function placeOnBed(verts: Float32Array, bed: { x: number; y: number }) {
  let minX = Infinity;
  let minY = Infinity;
  let minZ = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (let i = 0; i < verts.length; i += 3) {
    const x = verts[i];
    const y = verts[i + 1];
    const z = verts[i + 2];
    if (x < minX) minX = x;
    if (y < minY) minY = y;
    if (z < minZ) minZ = z;
    if (x > maxX) maxX = x;
    if (y > maxY) maxY = y;
  }
  const shiftX = bed.x / 2 - (minX + maxX) / 2;
  const shiftY = bed.y / 2 - (minY + maxY) / 2;
  const shiftZ = -minZ;
  const placed = new Float32Array(verts.length);
  for (let i = 0; i < verts.length; i += 3) {
    placed[i] = verts[i] + shiftX;
    placed[i + 1] = verts[i + 1] + shiftY;
    placed[i + 2] = verts[i + 2] + shiftZ;
  }
  return placed;
}

export function compactAssignment(paint: Uint8Array, palette: Filament[]) {
  const used: number[] = [];
  const seen = new Set<number>();
  for (const slot of paint) {
    if (slot > 0 && slot <= palette.length && !seen.has(slot)) {
      seen.add(slot);
      used.push(slot);
    }
  }
  if (!used.length) used.push(1);
  used.sort((a, b) => a - b);
  const remap = new Map(used.map((slot, index) => [slot, index + 1]));
  const next = new Uint8Array(paint.length);
  for (let i = 0; i < paint.length; i++) next[i] = remap.get(paint[i]) ?? 1;
  const filaments = used.map((slot) => palette[slot - 1]).filter((item): item is Filament => Boolean(item));
  if (!filaments.length && palette[0]) filaments.push(palette[0]);
  return { paint: next, filaments };
}

export async function buildPainted3mf(input: {
  name: string;
  verts: Float32Array;
  tris: Uint32Array;
  paint: Uint8Array;
  filaments: Filament[];
  bed: { x: number; y: number; z: number };
}): Promise<Uint8Array> {
  const packed = compactAssignment(input.paint, input.filaments);
  const placed = placeOnBed(input.verts, input.bed);
  const triangles = input.tris.length / 3;
  const names = packed.filaments.map((filament) => `${filament.name}|${filament.hex}`).join(";");
  const objectLines: string[] = [];
  objectLines.push(`<?xml version="1.0" encoding="UTF-8"?>
<model unit="millimeter" xml:lang="en-US" xmlns="http://schemas.microsoft.com/3dmanufacturing/core/2015/02" xmlns:BambuStudio="http://schemas.bambulab.com/package/2021" xmlns:p="http://schemas.microsoft.com/3dmanufacturing/production/2015/06" requiredextensions="p">
 <metadata name="BambuStudio:3mfVersion">1</metadata>
 <resources>
  <object id="1" type="model">
   <mesh>
    <vertices>`);
  for (let i = 0; i < placed.length / 3; i++) {
    objectLines.push(
      `     <vertex x="${num(placed[i * 3])}" y="${num(placed[i * 3 + 1])}" z="${num(placed[i * 3 + 2])}"/>`,
    );
  }
  objectLines.push(`    </vertices>
    <triangles>`);
  for (let t = 0; t < triangles; t++) {
    const code = encodeFilamentSlot(packed.paint[t] || 1);
    const painted = code ? ` paint_color="${code}"` : "";
    objectLines.push(
      `     <triangle v1="${input.tris[t * 3]}" v2="${input.tris[t * 3 + 1]}" v3="${input.tris[t * 3 + 2]}"${painted}/>`,
    );
  }
  objectLines.push(`    </triangles>
   </mesh>
  </object>
 </resources>
 <build/>
</model>`);

  const today = new Date().toISOString().slice(0, 10);
  const root = `<?xml version="1.0" encoding="UTF-8"?>
<model unit="millimeter" xml:lang="en-US" xmlns="http://schemas.microsoft.com/3dmanufacturing/core/2015/02" xmlns:BambuStudio="http://schemas.bambulab.com/package/2021" xmlns:p="http://schemas.microsoft.com/3dmanufacturing/production/2015/06" requiredextensions="p">
 <metadata name="Application">BambuStudio-02.02.00.00</metadata>
 <metadata name="BambuStudio:3mfVersion">1</metadata>
 <metadata name="CreationDate">${today}</metadata>
 <metadata name="ModificationDate">${today}</metadata>
 <metadata name="Title">${xmlEscape(input.name)}</metadata>
 <metadata name="STLWKR:filaments">${xmlEscape(names)}</metadata>
 <resources>
  <object id="2" type="model">
   <components>
    <component p:path="/3D/Objects/object_1.model" objectid="1" transform="1 0 0 0 1 0 0 0 1 0 0 0"/>
   </components>
  </object>
 </resources>
 <build>
  <item objectid="2" transform="1 0 0 0 1 0 0 0 1 0 0 0" printable="1"/>
 </build>
</model>
`;

  const zip = new JSZip();
  zip.file(
    "[Content_Types].xml",
    `<?xml version="1.0" encoding="UTF-8"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
 <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
 <Default Extension="model" ContentType="application/vnd.ms-package.3dmanufacturing-3dmodel+xml"/>
</Types>
`,
  );
  zip.file(
    "_rels/.rels",
    `<?xml version="1.0" encoding="UTF-8"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
 <Relationship Target="/3D/3dmodel.model" Id="rel-1" Type="http://schemas.microsoft.com/3dmanufacturing/2013/01/3dmodel"/>
</Relationships>
`,
  );
  zip.file("3D/3dmodel.model", root);
  zip.file(
    "3D/_rels/3dmodel.model.rels",
    `<?xml version="1.0" encoding="UTF-8"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
 <Relationship Target="/3D/Objects/object_1.model" Id="rel-1" Type="http://schemas.microsoft.com/3dmanufacturing/2013/01/3dmodel"/>
</Relationships>
`,
  );
  zip.file("3D/Objects/object_1.model", objectLines.join("\n"));
  zip.file("Metadata/project_settings.config", projectSettings(packed.filaments, input.bed));
  zip.file("Metadata/model_settings.config", modelSettings(input.name, triangles, packed.filaments.length));
  return zip.generateAsync({ type: "uint8array", compression: "DEFLATE", compressionOptions: { level: 6 } });
}

function collectMeshes(xml: string, positions: number[], indices: number[], paint: number[]) {
  const vertexStart = positions.length / 3;
  const vertexRe = /<vertex\b([^>]*)\/?>/g;
  const local: number[] = [];
  let vertexMatch: RegExpExecArray | null;
  while ((vertexMatch = vertexRe.exec(xml))) {
    const x = Number(attr(vertexMatch[1], "x"));
    const y = Number(attr(vertexMatch[1], "y"));
    const z = Number(attr(vertexMatch[1], "z"));
    if (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(z)) {
      throw new Error("This 3MF has a vertex that is not a real number.");
    }
    local.push(x, y, z);
  }
  if (!local.length) return;
  positions.push(...local);
  const triRe = /<triangle\b([^>]*)\/?>/g;
  let triMatch: RegExpExecArray | null;
  while ((triMatch = triRe.exec(xml))) {
    const v1 = Number(attr(triMatch[1], "v1"));
    const v2 = Number(attr(triMatch[1], "v2"));
    const v3 = Number(attr(triMatch[1], "v3"));
    if (![v1, v2, v3].every((index) => Number.isInteger(index) && index >= 0 && index < local.length / 3)) {
      throw new Error("This 3MF has a triangle that points past its vertices.");
    }
    indices.push(vertexStart + v1, vertexStart + v2, vertexStart + v3);
    const code = attr(triMatch[1], "paint_color");
    paint.push(code ? decodeFilamentSlot(code) : 1);
  }
}

export async function parse3mf(bytes: ArrayBuffer | Uint8Array): Promise<ParsedModel> {
  const zip = await JSZip.loadAsync(bytes);
  const models: { name: string; xml: string }[] = [];
  const reads: Promise<void>[] = [];
  zip.forEach((name, file) => {
    if (!name.toLowerCase().endsWith(".model") || file.dir) return;
    reads.push(
      file.async("string").then((xml) => {
        models.push({ name, xml });
      }),
    );
  });
  await Promise.all(reads);
  if (!models.length) throw new Error("This 3MF has no 3D model.");
  const positions: number[] = [];
  const indices: number[] = [];
  const paint: number[] = [];
  const withTriangles = models.filter((model) => model.xml.includes("<triangle"));
  for (const model of withTriangles) collectMeshes(model.xml, positions, indices, paint);
  if (indices.length < 3) throw new Error("This 3MF has no triangles.");
  const filamentHexes: string[] = [];
  const settingsFile = zip.file("Metadata/project_settings.config");
  if (settingsFile) {
    try {
      const parsed = JSON.parse(await settingsFile.async("string")) as { filament_colour?: string[] };
      if (Array.isArray(parsed.filament_colour)) {
        for (const color of parsed.filament_colour) {
          if (typeof color === "string") filamentHexes.push(color);
        }
      }
    } catch {
      // A 3MF without Bambu project settings still has geometry.
    }
  }
  const welded = weldPositions(Float32Array.from(positions.length ? expandIndexed(positions, indices) : new Float32Array()));
  const stats = meshStats(welded.verts, welded.tris);
  if (!stats.triangles) throw new Error("This 3MF has no triangles.");
  const weldedPaint = new Uint8Array(stats.triangles);
  // weldPositions keeps triangle order, so paint follows the expanded triangles.
  for (let i = 0; i < stats.triangles; i++) weldedPaint[i] = paint[i] || 1;
  return { verts: welded.verts, tris: welded.tris, paint: weldedPaint, filamentHexes };
}

function expandIndexed(positions: number[], indices: number[]): Float32Array {
  const out = new Float32Array(indices.length * 3);
  for (let i = 0; i < indices.length; i++) {
    const vertex = indices[i] * 3;
    out[i * 3] = positions[vertex];
    out[i * 3 + 1] = positions[vertex + 1];
    out[i * 3 + 2] = positions[vertex + 2];
  }
  return out;
}

export function assertMeshLimits(triangles: number, bytes: number) {
  const maxBytes = 25 * 1024 * 1024;
  const maxTriangles = 250_000;
  if (bytes > maxBytes) throw new Error("That file is over 25 MB. Send a smaller STL or 3MF.");
  if (triangles > maxTriangles) {
    throw new Error(`That model has ${triangles.toLocaleString()} triangles. The painter stops at 250,000.`);
  }
  if (triangles < 1) throw new Error("That model has no triangles.");
}
