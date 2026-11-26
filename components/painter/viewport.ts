import * as THREE from "three";
import { acceleratedRaycast, computeBoundsTree, disposeBoundsTree } from "three-mesh-bvh";
import { nearestFilament } from "@/lib/color";
import { buildAdjacency, fillRegion, paintDisk, triangleFrames, weldPositions } from "@/lib/mesh";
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

type Hooks = {
  getTool: () => "brush" | "fill";
  getSlot: () => number;
  getRadius: () => number;
  onChange: (info: { triangles: number; colors: number; canUndo: boolean; canRedo: boolean }) => void;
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
    this.renderer.setClearColor(0x000000, 1);
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.scene.add(new THREE.AmbientLight(0xffffff, 0.45));
    const key = new THREE.DirectionalLight(0xffffff, 1.1);
    key.position.set(40, 80, 30);
    this.scene.add(key);
    const rim = new THREE.DirectionalLight(0x5eead4, 0.55);
    rim.position.set(-30, 20, -40);
    this.scene.add(rim);
    const grid = new THREE.GridHelper(240, 24, 0x115e59, 0x102220);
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

  async load(buffer: ArrayBuffer, kind: "stl" | "3mf", palette: Filament[]) {
    this.palette = palette;
    let verts: Float32Array;
    let tris: Uint32Array;
    let paint: Uint8Array;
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
      if (parsed.filamentHexes.length) {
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
  }

  private loop = () => {
    if (this.disposed) return;
    this.frame = requestAnimationFrame(this.loop);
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
    } else {
      const pressure = event.pointerType === "pen" ? Math.max(0.25, event.pressure || 0.5) : 1;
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
    else this.applyTouched(touched);
    this.emit();
  }

  private emit() {
    const seen = new Set<number>();
    for (const slot of this.paint) if (slot > 0) seen.add(slot);
    this.hooks.onChange({
      triangles: this.paint.length,
      colors: seen.size || (this.paint.length ? 1 : 0),
      canUndo: this.undoStack.length > 0,
      canRedo: this.redoStack.length > 0,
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
    if (this.painting && this.hooks.getTool() === "brush") this.paintAt(event, false);
  };

  private onUp = (event: PointerEvent) => {
    this.pointers.delete(event.pointerId);
    if (this.pointers.size < 2) this.pinch = null;
    this.painting = false;
    this.orbiting = false;
    this.panning = false;
  };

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
