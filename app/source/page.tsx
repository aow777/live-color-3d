export default function SourcePage() {
  return (
    <main className="mx-auto flex w-full max-w-3xl flex-col gap-4 px-4 py-12 text-foreground/80">
      <p className="font-mono text-xs tracking-[0.2em] text-primary">SOURCE</p>
      <h1 className="text-3xl font-medium text-foreground">This shop is original software</h1>
      <p>
        Live Color 3D, by STLWKR, was written for William Steele’s home print business. The painter, quote, checkout, order store, and shop
        desk are new code. It is not a fork of CthulHue and it does not include CthulHue’s source.
      </p>
      <p>
        The idea — paint a mesh with filament colors, then hand Bambu Studio a 3MF — comes from that kind of tool.
        The per-triangle <code className="font-mono text-primary">paint_color</code> values follow the public
        TriangleSelector encoding used by Bambu Studio and PrusaSlicer: slot 1 is <code className="font-mono">4</code>,
        slot 2 is <code className="font-mono">8</code>, and later slots use the escape nibble. That encoding was
        reimplemented here. No CthulHue file was copied.
      </p>
      <p>
        Libraries: three.js, three-mesh-bvh, and JSZip, all MIT. Bambu Lab, the H3C, and PLA color names are their
        owners’ trademarks. STLWKR is not affiliated with Bambu Lab or Labcraft Studio.
      </p>
      <p>
        The app’s own source is this repository, under the MIT license in <code className="font-mono">LICENSE</code>.
        Set <code className="font-mono">SOURCE_REPO_URL</code> when the public git address exists so customers can find
        it. Until then, anyone with the deployment can read the files that were shipped.
      </p>
    </main>
  );
}
