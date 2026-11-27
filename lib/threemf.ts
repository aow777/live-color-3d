import JSZip from "jszip";
import { shopPrinter, type ShopPrinterId } from "./printers";
import type { Filament } from "./types";
import { decodeFilamentSlot, encodeFilamentSlot } from "./paint-color";
import { meshStats, weldPositions } from "./mesh";

export type ParsedModel = {
  verts: Float32Array;
  tris: Uint32Array;
  paint: Uint8Array;
  filamentHexes: string[];
  filaments: Filament[];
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

function padToolchanger(packed: { paint: Uint8Array; filaments: Filament[] }) {
  const physical = packed.filaments.filter((filament) => !filament.mixed);
  const mixes = packed.filaments.filter((filament) => filament.mixed);
  const heads = physical.slice(0, 4);
  while (heads.length < 4) {
    heads.push({ name: "Empty head", hex: "#FFFFFF", line: "PLA", mixed: false });
  }
  const shift = 4 - physical.length;
  const paint = packed.paint.slice();
  if (shift > 0) {
    const physicalCount = physical.length;
    for (let i = 0; i < paint.length; i++) {
      if (paint[i] > physicalCount) paint[i] += shift;
    }
  }
  const filaments = [
    ...heads,
    ...mixes.map((mix) => ({
      ...mix,
      components: (mix.components ?? []).map((slot) => (slot <= physical.length ? slot : slot)),
    })),
  ];
  return { paint, filaments };
}

function ratioList(filament: Filament): string {
  const percents = filament.percents ?? [];
  const sum = percents.reduce((total, value) => total + value, 0) || 1;
  return percents.map((value) => (value / sum).toFixed(4)).join(",");
}

function projectSettings(
  filaments: Filament[],
  bed: { x: number; y: number; z: number },
  mode: "bambu" | "toolchanger",
  printer: ShopPrinterId = "h3c",
): string {
  const count = Math.max(1, filaments.length);
  const anyMix = filaments.some((filament) => filament.mixed);
  const machine = shopPrinter(printer);
  const settings: Record<string, unknown> = {
    from: "project",
    version: "2.2.0.0",
    printer_model: mode === "toolchanger" ? "Snapmaker U1" : machine.name,
    printer_settings_id: mode === "toolchanger" ? "Snapmaker U1 0.4 nozzle" : machine.settingsId,
    printable_height: String(bed.z),
    printable_area: ["0x0", `${bed.x}x0`, `${bed.x}x${bed.y}`, `0x${bed.y}`],
    bed_exclude_area: [] as string[],
    nozzle_diameter: ["0.4"],
    filament_colour: filaments.map((filament) => filament.hex),
    filament_type: repeat(count, "PLA"),
    filament_vendor: repeat(count, mode === "toolchanger" ? "Generic" : "Bambu Lab"),
    filament_density: repeat(count, "1.24"),
    filament_diameter: repeat(count, "1.75"),
    filament_cost: repeat(count, "20"),
    filament_settings_id: filaments.map((filament) => filament.name),
    filament_ids: repeat(count, "GFA00"),
    filament_is_support: repeat(count, "0"),
    filament_soluble: repeat(count, "0"),
    filament_multi_colour: filaments.map((filament) => filament.hex),
    filament_map: repeat(count, "1"),
    filament_is_mixed: filaments.map((filament) => (filament.mixed ? "1" : "0")),
    filament_mixed_components: filaments.map((filament) => (filament.mixed ? (filament.components ?? []).join(",") : "")),
    filament_mixed_sublayer_ratios: filaments.map((filament) => (filament.mixed ? ratioList(filament) : "")),
    filament_mixed_gradient: filaments.map((filament) => (filament.gradient ? "1" : "0")),
    filament_mixed_gradient_range: filaments.map((filament) => filament.gradient ?? ""),
    filament_mixed_gradient_curve: repeat(count, ""),
    filament_mixed_gradient_per_part: repeat(count, "0"),
    enable_mixed_color_sublayer: anyMix ? "1" : "0",
  };
  if (mode === "toolchanger") settings.mixed_filament_definitions = toolchangerRows(filaments);
  return JSON.stringify(settings, null, 2);
}

function toolchangerRows(filaments: Filament[]): string {
  const heads = filaments.filter((filament) => !filament.mixed);
  const idOf = new Map(heads.map((_, index) => [index + 1, index + 1]));
  return filaments
    .filter((filament) => filament.mixed)
    .map((filament, index) => {
      const ids = (filament.components ?? []).map((slot) => idOf.get(slot) ?? slot);
      const percents = normalizeShare(filament.percents ?? ids.map(() => 1));
      const tail = `,z0,xa0,xb0,d0,o0,u${index + 1},cm0`;
      if (ids.length === 2) return `${ids[0]},${ids[1]},1,1,${percents[1]},0,g,w,m2${tail}`;
      return `${ids[0] ?? 1},${ids[1] ?? 1},1,1,50,0,g${ids.join("")},w${percents.join("/")},m0${tail}`;
    })
    .join(";");
}

function normalizeShare(values: number[]): number[] {
  const sum = values.reduce((total, value) => total + value, 0) || 1;
  const shares = values.map((value) => Math.round((100 * value) / sum));
  const drift = 100 - shares.reduce((total, value) => total + value, 0);
  if (shares.length) shares[0] += drift;
  return shares;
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
  const needed = new Set<number>();
  for (const slot of paint) if (slot > 0 && slot <= palette.length) needed.add(slot);
  let grew = true;
  while (grew) {
    grew = false;
    for (const slot of needed) {
      const filament = palette[slot - 1];
      for (const component of filament?.components ?? []) {
        if (component > 0 && component <= palette.length && !needed.has(component)) {
          needed.add(component);
          grew = true;
        }
      }
    }
  }
  if (!needed.size && palette[0]) needed.add(1);
  const physical = [...needed].filter((slot) => !palette[slot - 1]?.mixed).sort((a, b) => a - b);
  const mixes = [...needed].filter((slot) => palette[slot - 1]?.mixed).sort((a, b) => a - b);
  const order = [...physical, ...mixes];
  const remap = new Map(order.map((slot, index) => [slot, index + 1]));
  const next = new Uint8Array(paint.length);
  for (let i = 0; i < paint.length; i++) next[i] = remap.get(paint[i]) ?? 1;
  const filaments = order.map((slot) => {
    const filament = palette[slot - 1];
    if (!filament?.mixed) return { ...filament, mixed: false };
    return {
      ...filament,
      components: (filament.components ?? []).map((component) => remap.get(component) ?? 1),
    };
  });
  if (!filaments.length && palette[0]) filaments.push({ ...palette[0], mixed: false });
  return { paint: next, filaments };
}

export async function buildPainted3mf(input: {
  name: string;
  verts: Float32Array;
  tris: Uint32Array;
  paint: Uint8Array;
  filaments: Filament[];
  bed: { x: number; y: number; z: number };
  mode?: "bambu" | "toolchanger";
  printer?: ShopPrinterId;
  /** Uniform scale applied before the model is centered on the bed. */
  scale?: number;
}): Promise<Uint8Array> {
  const printer = input.printer ?? "h3c";
  const mode = input.mode === "toolchanger" || printer === "u1" ? "toolchanger" : "bambu";
  const scale = input.scale && input.scale > 0 && input.scale < 1 ? input.scale : 1;
  const verts = scale === 1 ? input.verts : input.verts.map((value) => value * scale);
  const packed = mode === "toolchanger" ? padToolchanger(compactAssignment(input.paint, input.filaments)) : compactAssignment(input.paint, input.filaments);
  const placed = placeOnBed(verts, input.bed);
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
 <metadata name="Application">${mode === "toolchanger" ? "Snapmaker_Orca-2.4.1" : "BambuStudio-02.02.00.00"}</metadata>
 <metadata name="${mode === "toolchanger" ? "Snapmaker_Orca:3mfVersion" : "BambuStudio:3mfVersion"}">1</metadata>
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
  let objectXml = objectLines.join("\n");
  if (mode === "toolchanger") {
    objectXml = objectXml
      .replace(' xmlns:BambuStudio="http://schemas.bambulab.com/package/2021"', "")
      .replace(/BambuStudio:3mfVersion/g, "Snapmaker_Orca:3mfVersion");
  }
  zip.file("3D/Objects/object_1.model", objectXml);
  zip.file("Metadata/project_settings.config", projectSettings(packed.filaments, input.bed, mode, printer));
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
  let filaments: Filament[] = [];
  const settingsFile = zip.file("Metadata/project_settings.config");
  if (settingsFile) {
    try {
      const parsed = JSON.parse(await settingsFile.async("string")) as {
        filament_colour?: string[];
        filament_settings_id?: string[];
        filament_is_mixed?: string[];
        filament_mixed_components?: string[];
        filament_mixed_sublayer_ratios?: string[];
        filament_mixed_gradient_range?: string[];
      };
      const colours = parsed.filament_colour ?? [];
      filaments = colours.map((color, index) => {
        const mixed = parsed.filament_is_mixed?.[index] === "1";
        const components = (parsed.filament_mixed_components?.[index] || "")
          .split(",")
          .map((part) => Number(part))
          .filter((part) => part > 0);
        const ratios = (parsed.filament_mixed_sublayer_ratios?.[index] || "")
          .split(",")
          .map((part) => Number(part))
          .filter((part) => Number.isFinite(part));
        const percents = ratios.length
          ? ratios.map((ratio) => Math.round(ratio * 100))
          : components.map(() => Math.round(100 / Math.max(1, components.length)));
        return {
          name: parsed.filament_settings_id?.[index] || `Filament ${index + 1}`,
          hex: color,
          line: mixed ? "Imported mix" : "Imported",
          mixed,
          components: mixed ? components : undefined,
          percents: mixed ? percents : undefined,
          gradient: parsed.filament_mixed_gradient_range?.[index] || undefined,
        };
      });
      for (const color of colours) if (typeof color === "string") filamentHexes.push(color);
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
  return { verts: welded.verts, tris: welded.tris, paint: weldedPaint, filamentHexes, filaments };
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
