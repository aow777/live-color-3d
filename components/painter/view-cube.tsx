"use client";

const faces = [
  { id: "front", label: "F", transform: "translateZ(28px)" },
  { id: "back", label: "B", transform: "rotateY(180deg) translateZ(28px)" },
  { id: "right", label: "R", transform: "rotateY(90deg) translateZ(28px)" },
  { id: "left", label: "L", transform: "rotateY(-90deg) translateZ(28px)" },
  { id: "top", label: "T", transform: "rotateX(90deg) translateZ(28px)" },
  { id: "bottom", label: "U", transform: "rotateX(-90deg) translateZ(28px)" },
] as const;

export type CubeFace = (typeof faces)[number]["id"];

export function ViewCube({
  theta,
  phi,
  onSnap,
}: {
  theta: number;
  phi: number;
  onSnap: (face: CubeFace) => void;
}) {
  const rotX = ((Math.PI / 2 - phi) * 180) / Math.PI;
  const rotY = (-theta * 180) / Math.PI;
  return (
    <div className="pointer-events-none absolute right-4 bottom-28 z-20 h-24 w-24" style={{ perspective: "320px" }} data-testid="view-cube">
      <div
        className="relative mx-auto mt-4 h-14 w-14"
        style={{ transformStyle: "preserve-3d", transform: `rotateX(${rotX}deg) rotateY(${rotY}deg)` }}
      >
        {faces.map((face) => (
          <button
            key={face.id}
            type="button"
            aria-label={`${face.id} view`}
            data-testid={`cube-${face.id}`}
            onClick={() => onSnap(face.id)}
            className="pointer-events-auto absolute inset-0 flex items-center justify-center rounded-md border border-primary/50 bg-card/90 font-heading text-xs text-foreground"
            style={{ transform: face.transform, backfaceVisibility: "hidden" }}
          >
            {face.label}
          </button>
        ))}
      </div>
    </div>
  );
}
