import * as THREE from "three";
import { acceleratedRaycast, computeBoundsTree, disposeBoundsTree } from "three-mesh-bvh";
import { nearestFilament } from "@/lib/color";
import { decalSample, type DecalPose } from "@/lib/decal";
import { pointInPolygon } from "@/lib/mixes";
import {
  buildAdjacency,
  colorRegions,
  fillRegion,
  paintDisk,
  paintGradient,
  paintSoft,
  triangleFrames,
  weldPositions,
} from "@/lib/mesh";
import { parseStl } from "@/lib/stl";
import { parse3mf } from "@/lib/threemf";
import type { Filament } from "@/lib/types";

type Geo = THREE.BufferGeometry & {
  computeBoundsTree?: () => void;
  disposeBoundsTree?: () => void;
};

let raycastReady = false;

function enableBvh() {
  if (raycastReady) return;
  const geometry = THREE.BufferGeometry.prototype as Geo;
  geometry.computeBoundsTree = computeBoundsTree;
  geometry.disposeBoundsTree = disposeBoundsTree;
  THREE.Mesh.prototype.raycast = acceleratedRaycast;
  raycastReady = true;
}

export type LoadedModel = {
  verts: Float32Array;
  tris: Uint32Array;
  paint: Uint8Array;
};

export type PaintTool = "brush" | "soft" | "fill" | "select" | "gradient";

type Hooks = {
  getTool: () => PaintTool;
  getSlot: () => number;
  getBaseSlot: () => number;
  getRadius: () => number;
  getSteps: () => number;
  getSymmetry: () => "off" | "x" | "y";
  getOutline: () => boolean;
  ensureRamp: (base: number, shade: number, steps: number) => number[] | null;
  onChange: (info: { triangles: number; colors: number; canUndo: boolean; canRedo: boolean; selected: number }) => void;
  onCamera: (theta: number, phi: number) => void;
};

export class PaintViewport {
  private renderer: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private camera = new THREE.PerspectiveCamera(40, 1, 0.1, 5000);
  private mesh: THREE.Mesh | null = null;
  private colors: THREE.BufferAttribute | null = null;
  private verts: Float32Array<ArrayBufferLike> = new Float32Array();
  private tris: Uint32Array<ArrayBufferLike> = new Uint32Array();
  private paint: Uint8Array<ArrayBufferLike> = new Uint8Array();
  private centroids: Float32Array<ArrayBufferLike> = new Float32Array();
  private normals: Float32Array<ArrayBufferLike> = new Float32Array();
  private adj: Int32Array<ArrayBufferLike> = new Int32Array();
  private palette: Filament[] = [];
  private undoStack: Uint8Array<ArrayBufferLike>[] = [];
  private redoStack: Uint8Array<ArrayBufferLike>[] = [];
  private theta = 0.6;
  private phi = 1.05;
  private radius = 80;
  private target = new THREE.Vector3();
  private painting = false;
  private orbiting = false;
  private panning = false;
  private lastX = 0;
  private lastY = 0;
  private pointers = new Map<number, { x: number; y: number }>();
  private pinch: number | null = null;
  private selection = new Uint8Array();
  private lasso: { x: number; y: number }[] = [];
  private gradientStart: { local: [number, number, number]; x: number; y: number } | null = null;
  private outline: THREE.LineSegments | null = null;
  private frame = 0;
  private disposed = false;
  private raycaster = new THREE.Raycaster();
  private pointer = new THREE.Vector2();

  constructor(
    private canvas: HTMLCanvasElement,
    private hooks: Hooks,
  ) {
    enableBvh();
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: false });
    this.renderer.setClearColor(0xe8e5df, 1);
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.scene.add(new THREE.AmbientLight(0xffffff, 0.45));
    const key = new THREE.DirectionalLight(0xffffff, 1.1);
    key.position.set(40, 80, 30);
    this.scene.add(key);
    const rim = new THREE.DirectionalLight(0xffd7a8, 0.45);
    rim.position.set(-30, 20, -40);
    this.scene.add(rim);
    const grid = new THREE.GridHelper(240, 24, 0xb7aa98, 0xe4ddd2);
    grid.position.y = 0;
    this.scene.add(grid);
    this.canvas.addEventListener("pointerdown", this.onDown);
    this.canvas.addEventListener("pointermove", this.onMove);
    this.canvas.addEventListener("pointerup", this.onUp);
    this.canvas.addEventListener("pointercancel", this.onUp);
    this.canvas.addEventListener("wheel", this.onWheel, { passive: false });
    this.canvas.addEventListener("contextmenu", (event) => event.preventDefault());
    window.addEventListener("keydown", this.onKey);
    this.resize();
    this.loop();
  }

  resize() {
    const width = this.canvas.clientWidth || 1;
    const height = this.canvas.clientHeight || 1;
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.setSize(width, height, false);
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
  }

  async load(buffer: ArrayBuffer, kind: "stl" | "3mf", palette: Filament[]): Promise<Filament[] | null> {
    this.palette = palette;
    let verts: Float32Array;
    let tris: Uint32Array;
    let paint: Uint8Array;
    let imported: Filament[] | null = null;
    if (kind === "stl") {
      const welded = weldPositions(parseStl(buffer));
      verts = welded.verts;
      tris = welded.tris;
      paint = new Uint8Array(tris.length / 3);
      paint.fill(1);
    } else {
      const parsed = await parse3mf(buffer);
      verts = parsed.verts;
      tris = parsed.tris;
      paint = parsed.paint;
      if (parsed.filaments.length) {
        imported = parsed.filaments;
        this.palette = imported;
      } else if (parsed.filamentHexes.length) {
        const mapped = parsed.filamentHexes.map((hex) => nearestFilament(hex, palette));
        for (let i = 0; i < paint.length; i++) {
          const slot = paint[i];
          paint[i] = slot >= 1 && slot <= mapped.length ? mapped[slot - 1] : 1;
        }
      } else {
        paint.fill(1);
      }
    }
    this.mount(verts, tris, paint);
    return imported;
  }

  setPalette(palette: Filament[]) {
    this.palette = palette;
    this.recolorAll();
  }

  setView(which: "front" | "back" | "left" | "right" | "top" | "bottom") {
    if (which === "front") this.theta = 0;
    if (which === "back") this.theta = Math.PI;
    if (which === "left") this.theta = -Math.PI / 2;
    if (which === "right") this.theta = Math.PI / 2;
    if (which === "bottom") this.theta = 0;
    this.phi = which === "top" ? 0.12 : which === "bottom" ? Math.PI - 0.12 : 1.15;
    this.placeCamera();
  }

  paintSelection() {
    if (!this.selection.some((on) => on)) return;
    this.pushUndo();
    const slot = this.hooks.getSlot();
    const touched: number[] = [];
    for (let tri = 0; tri < this.paint.length; tri++) {
      if (!this.selection[tri] || this.paint[tri] === slot) continue;
      this.paint[tri] = slot;
      touched.push(tri);
    }
    this.mirrorSlots(touched, slot);
    this.applyTouched(touched);
    this.refreshOutline();
    this.emit();
  }

  paintPart(triangles: number[]) {
    this.pushUndo();
    const slot = this.hooks.getSlot();
    for (const tri of triangles) this.paint[tri] = slot;
    this.applyTouched(triangles);
    this.refreshOutline();
    this.emit();
  }

  parts() {
    return colorRegions(this.paint, this.adj).slice(0, 24).map((region) => ({
      slot: region.slot,
      count: region.triangles.length,
      triangles: region.triangles,
    }));
  }

  private decalHits(pixels: Uint8ClampedArray, pose: DecalPose) {
    const hits: { tri: number; hex: string }[] = [];
    if (!this.mesh) return hits;
    const camera = this.localCamera();
    const width = this.canvas.clientWidth || 1;
    const height = this.canvas.clientHeight || 1;
    for (let tri = 0; tri < this.paint.length; tri++) {
      const facing =
        this.normals[tri * 3] * (camera.x - this.centroids[tri * 3]) +
        this.normals[tri * 3 + 1] * (camera.y - this.centroids[tri * 3 + 1]) +
        this.normals[tri * 3 + 2] * (camera.z - this.centroids[tri * 3 + 2]);
      if (facing <= 0) continue;
      const screen = this.projectCentroid(tri);
      if (!screen) continue;
      const uv = decalSample(screen.x * width, screen.y * height, pose);
      if (!uv) continue;
      const offset = (Math.floor(uv.v) * pose.width + Math.floor(uv.u)) * 4;
      if ((pixels[offset + 3] ?? 0) < 128) continue;
      const hex = `#${pixels[offset].toString(16).padStart(2, "0")}${pixels[offset + 1].toString(16).padStart(2, "0")}${pixels[offset + 2].toString(16).padStart(2, "0")}`;
      hits.push({ tri, hex });
    }
    return hits;
  }

  sampleDecal(pixels: Uint8ClampedArray, pose: DecalPose): string[] {
    return this.decalHits(pixels, pose).map((hit) => hit.hex);
  }

  applyDecal(pixels: Uint8ClampedArray, pose: DecalPose): number {
    const hits = this.decalHits(pixels, pose);
    this.pushUndo();
    const touched: number[] = [];
    for (const hit of hits) {
      const slot = nearestFilament(hit.hex, this.palette);
      if (this.paint[hit.tri] !== slot) {
        this.paint[hit.tri] = slot;
        touched.push(hit.tri);
      }
    }
    this.applyTouched(touched);
    this.refreshOutline();
    this.emit();
    return touched.length;
  }

  projectImage(pixels: Uint8ClampedArray, width: number, height: number) {
    if (!this.mesh) return 0;
    this.pushUndo();
    const touched: number[] = [];
    const camera = this.localCamera();
    for (let tri = 0; tri < this.paint.length; tri++) {
      const facing =
        this.normals[tri * 3] * (camera.x - this.centroids[tri * 3]) +
        this.normals[tri * 3 + 1] * (camera.y - this.centroids[tri * 3 + 1]) +
        this.normals[tri * 3 + 2] * (camera.z - this.centroids[tri * 3 + 2]);
      if (facing <= 0) continue;
      const screen = this.projectCentroid(tri);
      if (!screen) continue;
      const px = Math.max(0, Math.min(width - 1, Math.round(screen.x * width)));
      const py = Math.max(0, Math.min(height - 1, Math.round(screen.y * height)));
      const offset = (py * width + px) * 4;
      const slot = nearestFilament(
        `#${pixels[offset].toString(16).padStart(2, "0")}${pixels[offset + 1].toString(16).padStart(2, "0")}${pixels[offset + 2].toString(16).padStart(2, "0")}`,
        this.palette,
      );
      if (this.paint[tri] !== slot) {
        this.paint[tri] = slot;
        touched.push(tri);
      }
    }
    this.applyTouched(touched);
    this.refreshOutline();
    this.emit();
    return touched.length;
  }

  snapshot(): LoadedModel {
    return { verts: this.verts, tris: this.tris, paint: this.paint.slice() };
  }

  undo() {
    const previous = this.undoStack.pop();
    if (!previous) return;
    this.redoStack.push(this.paint.slice());
    this.paint = previous;
    this.recolorAll();
    this.emit();
  }

  redo() {
    const next = this.redoStack.pop();
    if (!next) return;
    this.undoStack.push(this.paint.slice());
    this.paint = next;
    this.recolorAll();
    this.emit();
  }

  fillAll() {
    if (!this.paint.length) return;
    this.pushUndo();
    this.paint.fill(this.hooks.getSlot());
    this.recolorAll();
    this.emit();
  }

  dispose() {
    this.disposed = true;
    cancelAnimationFrame(this.frame);
    this.canvas.removeEventListener("pointerdown", this.onDown);
    this.canvas.removeEventListener("pointermove", this.onMove);
    this.canvas.removeEventListener("pointerup", this.onUp);
    this.canvas.removeEventListener("pointercancel", this.onUp);
    this.canvas.removeEventListener("wheel", this.onWheel);
    window.removeEventListener("keydown", this.onKey);
    this.clearMesh();
    this.renderer.dispose();
  }

  private mount(verts: Float32Array, tris: Uint32Array, paint: Uint8Array) {
    this.clearMesh();
    this.verts = verts;
    this.tris = tris;
    this.paint = paint;
    this.selection = new Uint8Array(paint.length);
    this.undoStack = [];
    this.redoStack = [];
    const frames = triangleFrames(verts, tris);
    this.centroids = frames.centroids;
    this.normals = frames.normals;
    this.adj = buildAdjacency(tris);
    const expanded = new Float32Array(tris.length * 3);
    for (let i = 0; i < tris.length; i++) {
      const vertex = tris[i] * 3;
      expanded[i * 3] = verts[vertex];
      expanded[i * 3 + 1] = verts[vertex + 1];
      expanded[i * 3 + 2] = verts[vertex + 2];
    }
    const geometry = new THREE.BufferGeometry() as Geo;
    geometry.setAttribute("position", new THREE.BufferAttribute(expanded, 3));
    const colors = new Float32Array((tris.length / 3) * 9);
    this.colors = new THREE.BufferAttribute(colors, 3);
    geometry.setAttribute("color", this.colors);
    geometry.computeVertexNormals();
    geometry.computeBoundsTree?.();
    const material = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.48, metalness: 0.04 });
    this.mesh = new THREE.Mesh(geometry, material);
    this.mesh.rotation.x = -Math.PI / 2;
    this.scene.add(this.mesh);
    this.recolorAll();
    this.frameModel();
    this.emit();
  }

  private clearMesh() {
    if (this.outline) {
      this.scene.remove(this.outline);
      this.outline.geometry.dispose();
      (this.outline.material as THREE.Material).dispose();
      this.outline = null;
    }
    if (!this.mesh) return;
    this.scene.remove(this.mesh);
    const geometry = this.mesh.geometry as Geo;
    geometry.disposeBoundsTree?.();
    geometry.dispose();
    (this.mesh.material as THREE.Material).dispose();
    this.mesh = null;
    this.colors = null;
  }

  private frameModel() {
    if (!this.mesh) return;
    this.mesh.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(this.mesh);
    const center = box.getCenter(new THREE.Vector3());
    const size = box.getSize(new THREE.Vector3());
    this.mesh.position.x -= center.x;
    this.mesh.position.y -= box.min.y;
    this.mesh.position.z -= center.z;
    this.target.set(0, size.y * 0.35, 0);
    this.radius = Math.max(size.x, size.y, size.z, 20) * 1.7;
    this.theta = 0.55;
    this.phi = 1.05;
    this.placeCamera();
  }

  private placeCamera() {
    const sin = Math.sin(this.phi);
    this.camera.position.set(
      this.target.x + this.radius * sin * Math.sin(this.theta),
      this.target.y + this.radius * Math.cos(this.phi),
      this.target.z + this.radius * sin * Math.cos(this.theta),
    );
    this.camera.lookAt(this.target);
    this.hooks.onCamera(this.theta, this.phi);
  }

  private loop = () => {
    if (this.disposed) return;
    this.frame = requestAnimationFrame(this.loop);
    const night = document.documentElement.dataset.theme === "night";
    this.renderer.setClearColor(night ? 0x2a2b2f : 0xe8e5df, 1);
    this.renderer.render(this.scene, this.camera);
  };

  private hit(event: PointerEvent) {
    if (!this.mesh) return null;
    const rect = this.canvas.getBoundingClientRect();
    this.pointer.x = ((event.clientX - rect.left) / rect.width) * 2 - 1;
    this.pointer.y = -((event.clientY - rect.top) / rect.height) * 2 + 1;
    this.raycaster.setFromCamera(this.pointer, this.camera);
    const hit = this.raycaster.intersectObject(this.mesh, false)[0];
    if (!hit || hit.faceIndex == null) return null;
    return hit;
  }

  private localPoint(point: THREE.Vector3) {
    return this.mesh ? this.mesh.worldToLocal(point.clone()) : point;
  }

  private localCamera() {
    return this.mesh ? this.mesh.worldToLocal(this.camera.position.clone()) : this.camera.position;
  }

  private pushUndo() {
    this.undoStack.push(this.paint.slice());
    if (this.undoStack.length > 25) this.undoStack.shift();
    this.redoStack.length = 0;
  }

  private applyTouched(indexes: number[]) {
    if (!this.colors) return;
    for (const index of indexes) this.writeTriangle(index);
    this.colors.needsUpdate = true;
  }

  private writeTriangle(index: number) {
    if (!this.colors) return;
    const slot = this.paint[index] || 1;
    const filament = this.palette[slot - 1];
    const hex = filament?.hex ?? "#d4d4d8";
    const n = Number.parseInt(hex.slice(1), 16);
    const r = ((n >> 16) & 255) / 255;
    const g = ((n >> 8) & 255) / 255;
    const b = (n & 255) / 255;
    for (let corner = 0; corner < 3; corner++) this.colors.setXYZ(index * 3 + corner, r, g, b);
  }

  private recolorAll() {
    for (let i = 0; i < this.paint.length; i++) this.writeTriangle(i);
    if (this.colors) this.colors.needsUpdate = true;
  }

  private paintAt(event: PointerEvent, freshStroke: boolean) {
    const hit = this.hit(event);
    if (!hit || !this.mesh) return;
    if (freshStroke) this.pushUndo();
    const local = this.localPoint(hit.point);
    const camera = this.localCamera();
    const touched: number[] = [];
    const tool = this.hooks.getTool();
    const pressure = event.pointerType === "pen" ? Math.max(0.25, event.pressure || 0.5) : 1;
    if (tool === "fill") {
      fillRegion({
        seed: hit.faceIndex as number,
        slot: this.hooks.getSlot(),
        paint: this.paint,
        normals: this.normals,
        adj: this.adj,
        creaseCos: 0.82,
        touched,
      });
    } else if (tool === "soft") {
      const ramp = this.hooks.ensureRamp(this.hooks.getBaseSlot(), this.hooks.getSlot(), this.hooks.getSteps());
      if (ramp) {
        paintSoft({
          seed: hit.faceIndex as number,
          point: [local.x, local.y, local.z],
          radius: this.hooks.getRadius() * (0.45 + pressure),
          verts: this.verts,
          tris: this.tris,
          centroids: this.centroids,
          normals: this.normals,
          adj: this.adj,
          paint: this.paint,
          camera: [camera.x, camera.y, camera.z],
          ramp,
          touched,
        });
      }
    } else if (tool === "brush") {
      paintDisk({
        seed: hit.faceIndex as number,
        slot: this.hooks.getSlot(),
        point: [local.x, local.y, local.z],
        radius: this.hooks.getRadius() * pressure,
        verts: this.verts,
        tris: this.tris,
        centroids: this.centroids,
        normals: this.normals,
        adj: this.adj,
        paint: this.paint,
        camera: [camera.x, camera.y, camera.z],
        touched,
      });
    }
    if (!touched.length && freshStroke) this.undoStack.pop();
    else {
      this.mirrorSlots(touched, this.hooks.getSlot());
      this.applyTouched(touched);
    }
    this.emit();
  }

  private mirrorSlots(indexes: number[], slot: number) {
    const mode = this.hooks.getSymmetry();
    if (mode === "off" || !indexes.length) return;
    let min = Infinity;
    let max = -Infinity;
    for (let i = 0; i < this.centroids.length; i += 3) {
      const value = mode === "x" ? this.centroids[i] : this.centroids[i + 1];
      if (value < min) min = value;
      if (value > max) max = value;
    }
    const center = (min + max) / 2;
    for (const tri of indexes.slice()) {
      const x = this.centroids[tri * 3];
      const y = this.centroids[tri * 3 + 1];
      const z = this.centroids[tri * 3 + 2];
      const mx = mode === "x" ? center * 2 - x : x;
      const my = mode === "y" ? center * 2 - y : y;
      let best = -1;
      let bestD = 4;
      for (let other = 0; other < this.paint.length; other++) {
        const dx = this.centroids[other * 3] - mx;
        const dy = this.centroids[other * 3 + 1] - my;
        const dz = this.centroids[other * 3 + 2] - z;
        const dist = dx * dx + dy * dy + dz * dz;
        if (dist < bestD) {
          bestD = dist;
          best = other;
        }
      }
      if (best >= 0 && this.paint[best] !== slot) {
        this.paint[best] = slot;
        indexes.push(best);
      }
    }
  }

  private projectCentroid(tri: number) {
    if (!this.mesh) return null;
    const local = new THREE.Vector3(this.centroids[tri * 3], this.centroids[tri * 3 + 1], this.centroids[tri * 3 + 2]);
    const world = this.mesh.localToWorld(local);
    world.project(this.camera);
    if (world.z > 1) return null;
    return { x: world.x * 0.5 + 0.5, y: -world.y * 0.5 + 0.5 };
  }

  private refreshOutline() {
    if (this.outline) {
      this.scene.remove(this.outline);
      this.outline.geometry.dispose();
      (this.outline.material as THREE.Material).dispose();
      this.outline = null;
    }
    if (!this.hooks.getOutline()) return;
    const positions: number[] = [];
    for (let tri = 0; tri < this.paint.length; tri++) {
      for (let edge = 0; edge < 3; edge++) {
        const next = this.adj[tri * 3 + edge];
        if (next >= 0 && next < tri) continue;
        if (next >= 0 && this.paint[next] === this.paint[tri]) continue;
        const a = this.tris[tri * 3 + edge];
        const b = this.tris[tri * 3 + ((edge + 1) % 3)];
        positions.push(this.verts[a * 3], this.verts[a * 3 + 1], this.verts[a * 3 + 2], this.verts[b * 3], this.verts[b * 3 + 1], this.verts[b * 3 + 2]);
      }
    }
    if (!positions.length || !this.mesh) return;
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
    this.outline = new THREE.LineSegments(geometry, new THREE.LineBasicMaterial({ color: 0x5eead4 }));
    this.outline.rotation.copy(this.mesh.rotation);
    this.outline.position.copy(this.mesh.position);
    this.scene.add(this.outline);
  }

  private emit() {
    const seen = new Set<number>();
    for (const slot of this.paint) if (slot > 0) seen.add(slot);
    let selected = 0;
    for (const on of this.selection) if (on) selected++;
    this.hooks.onChange({
      triangles: this.paint.length,
      colors: seen.size || (this.paint.length ? 1 : 0),
      canUndo: this.undoStack.length > 0,
      canRedo: this.redoStack.length > 0,
      selected,
    });
  }

  private onDown = (event: PointerEvent) => {
    this.pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
    this.canvas.setPointerCapture(event.pointerId);
    this.lastX = event.clientX;
    this.lastY = event.clientY;
    if (event.pointerType === "touch") {
      if (this.pointers.size === 2) this.pinch = this.span();
      return;
    }
    const orbit = event.button === 2 || event.button === 1 || event.shiftKey || event.altKey;
    if (orbit) {
      this.orbiting = event.button !== 1 && !event.shiftKey;
      this.panning = event.button === 1 || event.shiftKey;
      return;
    }
    if (event.button !== 0) return;
    const tool = this.hooks.getTool();
    if (tool === "select") {
      this.lasso = [{ x: event.clientX, y: event.clientY }];
      this.painting = true;
      return;
    }
    if (tool === "gradient") {
      const hit = this.hit(event);
      if (!hit) return;
      const local = this.localPoint(hit.point);
      this.gradientStart = { local: [local.x, local.y, local.z], x: event.clientX, y: event.clientY };
      this.painting = true;
      return;
    }
    this.painting = true;
    this.paintAt(event, true);
  };

  private onMove = (event: PointerEvent) => {
    const previous = this.pointers.get(event.pointerId);
    this.pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
    if (event.pointerType === "touch" && this.pointers.size >= 2) {
      const span = this.span();
      if (this.pinch && span > 0) this.radius = Math.min(2000, Math.max(8, this.radius * (this.pinch / span)));
      this.pinch = span;
      if (previous) {
        this.theta -= (event.clientX - previous.x) * 0.005;
        this.phi = Math.min(Math.PI - 0.08, Math.max(0.08, this.phi - (event.clientY - previous.y) * 0.005));
      }
      this.placeCamera();
      return;
    }
    if (event.pointerType === "touch" && this.pointers.size === 1 && previous) {
      this.theta -= (event.clientX - previous.x) * 0.008;
      this.phi = Math.min(Math.PI - 0.08, Math.max(0.08, this.phi - (event.clientY - previous.y) * 0.008));
      this.placeCamera();
      return;
    }
    const dx = event.clientX - this.lastX;
    const dy = event.clientY - this.lastY;
    this.lastX = event.clientX;
    this.lastY = event.clientY;
    if (this.orbiting) {
      this.theta -= dx * 0.008;
      this.phi = Math.min(Math.PI - 0.08, Math.max(0.08, this.phi - dy * 0.008));
      this.placeCamera();
      return;
    }
    if (this.panning) {
      const right = new THREE.Vector3().setFromMatrixColumn(this.camera.matrix, 0);
      const up = new THREE.Vector3().setFromMatrixColumn(this.camera.matrix, 1);
      const scale = this.radius * 0.0015;
      this.target.addScaledVector(right, -dx * scale);
      this.target.addScaledVector(up, dy * scale);
      this.placeCamera();
      return;
    }
    const tool = this.hooks.getTool();
    if (this.painting && tool === "select") {
      this.lasso.push({ x: event.clientX, y: event.clientY });
      return;
    }
    if (this.painting && (tool === "brush" || tool === "soft")) this.paintAt(event, false);
  };

  private onUp = (event: PointerEvent) => {
    const tool = this.hooks.getTool();
    if (this.painting && tool === "select" && this.lasso.length > 2) this.finishLasso();
    if (this.painting && tool === "gradient" && this.gradientStart) this.finishGradient(event);
    this.pointers.delete(event.pointerId);
    if (this.pointers.size < 2) this.pinch = null;
    this.painting = false;
    this.orbiting = false;
    this.panning = false;
    this.gradientStart = null;
    this.refreshOutline();
  };

  private finishLasso() {
    this.selection = new Uint8Array(this.paint.length);
    for (let tri = 0; tri < this.paint.length; tri++) {
      const screen = this.projectCentroid(tri);
      if (!screen) continue;
      const rect = this.canvas.getBoundingClientRect();
      const x = rect.left + screen.x * rect.width;
      const y = rect.top + screen.y * rect.height;
      if (pointInPolygon(x, y, this.lasso)) this.selection[tri] = 1;
    }
    this.lasso = [];
    this.emit();
  }

  private finishGradient(event: PointerEvent) {
    if (!this.gradientStart) return;
    const hit = this.hit(event);
    const end = hit ? this.localPoint(hit.point) : null;
    const origin = this.gradientStart.local;
    const direction: [number, number, number] = end
      ? [end.x - origin[0], end.y - origin[1], end.z - origin[2]]
      : [0, 0, this.gradientStart.y - event.clientY];
    const span = Math.hypot(direction[0], direction[1], direction[2]) || this.hooks.getRadius();
    const ramp = this.hooks.ensureRamp(this.hooks.getBaseSlot(), this.hooks.getSlot(), this.hooks.getSteps());
    if (!ramp) return;
    this.pushUndo();
    const touched: number[] = [];
    paintGradient({
      origin,
      direction,
      span,
      ramp,
      centroids: this.centroids,
      paint: this.paint,
      only: this.selection.some((on) => on) ? this.selection : undefined,
      touched,
    });
    this.applyTouched(touched);
    this.emit();
  }

  private onWheel = (event: WheelEvent) => {
    event.preventDefault();
    this.radius = Math.min(2000, Math.max(8, this.radius * (event.deltaY > 0 ? 1.08 : 0.92)));
    this.placeCamera();
  };

  private onKey = (event: KeyboardEvent) => {
    const meta = event.metaKey || event.ctrlKey;
    if (!meta) return;
    if (event.key.toLowerCase() === "z" && !event.shiftKey) {
      event.preventDefault();
      this.undo();
    } else if (event.key.toLowerCase() === "z" || event.key.toLowerCase() === "y") {
      event.preventDefault();
      this.redo();
    }
  };

  private span() {
    const points = [...this.pointers.values()];
    if (points.length < 2) return 0;
    return Math.hypot(points[0].x - points[1].x, points[0].y - points[1].y);
  }
}
