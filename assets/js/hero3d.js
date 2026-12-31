import * as THREE from "three";

/*
 * Hero3d — a living 3D greenhouse for the /greenhouse page.
 * Everything is built procedurally (no textures, models or other assets):
 * a glass greenhouse, a full IBC 1000L watering tank, tomato plants inside,
 * grapevines on the outside, a wheelbarrow with a fresh harvest — solarpunk:
 * everything runs on the sun, under a warm midday sky.
 */

export function init() {
  const canvas = document.getElementById("hero3d");
  if (!canvas || canvas.__hero3dInit) return;
  canvas.__hero3dInit = true;

  // 12-18: full-scene determinism. Every remaining Math.random user (distant
  // tree row, stones, pollen, ground texture, …) now draws from one seeded
  // stream, so two page loads render the same scene — nightly screenshots
  // become comparable and the grape/tomato seeds were the last of the old habit.
  Math.random = mulberry32(20261218);

  const container = canvas.parentElement;
  const reducedMotion =
    typeof window.matchMedia === "function" &&
    window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  let renderer;
  try {
    renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: true,
      alpha: false,
      powerPreference: "high-performance",
    });
  } catch (err) {
    // No WebGL: the CSS sky-gradient on the canvas stays as the fallback.
    return;
  }

  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.0;

  const scene = new THREE.Scene();
  scene.background = makeSkyTexture();
  scene.fog = new THREE.Fog(0xe9f3e4, 16, 42);

  const camera = new THREE.PerspectiveCamera(55, 1, 0.1, 100);
  const lookTarget = new THREE.Vector3(-0.35, 1.5, 0);

  /* ------------------------------------------------------------------ */
  /* Lights: warm midday sun + soft canopy/earth bounce                  */
  /* ------------------------------------------------------------------ */

  scene.add(new THREE.HemisphereLight(0xdff1ff, 0x3c4a33, 0.55));

  // Low-intensity sky envmap (architect plan item 5, 12-17): the left PV pair
  // reads grey because of sun specular at a shallow angle. A soft equirect sky
  // env at low intensity fills the dark angles with a faint sky reflection so
  // the panels read more consistent. Kept low so the direct sun still dominates.
  if ("environmentIntensity" in scene) {
    const envC = document.createElement("canvas");
    envC.width = 64;
    envC.height = 32;
    const ec = envC.getContext("2d");
    const eg = ec.createLinearGradient(0, 0, 0, 32);
    eg.addColorStop(0, "#a8d4ee");
    eg.addColorStop(0.55, "#dcecf2");
    eg.addColorStop(0.62, "#8ba06c");
    eg.addColorStop(1, "#5f6e48");
    ec.fillStyle = eg;
    ec.fillRect(0, 0, 64, 32);
    const envTex = new THREE.CanvasTexture(envC);
    envTex.mapping = THREE.EquirectangularReflectionMapping;
    envTex.colorSpace = THREE.SRGBColorSpace;
    scene.environment = envTex;
    scene.environmentIntensity = 0.25;
  }

  const sun = new THREE.DirectionalLight(0xfff1d6, 2.6);
  sun.position.set(5, 8, 4); // 12-19 A/B: (4,8,6) getest voor het linker PV-paar, geen effect — terug naar basis
  sun.castShadow = true;
  sun.shadow.mapSize.set(1024, 1024);
  sun.shadow.camera.left = -8;
  sun.shadow.camera.right = 8;
  sun.shadow.camera.top = 8;
  sun.shadow.camera.bottom = -8;
  sun.shadow.camera.near = 1;
  sun.shadow.camera.far = 25;
  sun.shadow.bias = -0.0005;
  sun.target.position.set(0, 1, 0);
  scene.add(sun, sun.target);

  // Soft fills: dappled daylight from the roof canopy + warm bounce off the beds
  const canopyFill = new THREE.PointLight(0xfff6dd, 10, 9, 2);
  canopyFill.position.set(0, 3.1, 0.4);
  const earthFill = new THREE.PointLight(0xffd9a8, 6, 7, 2);
  earthFill.position.set(0, 1.1, 1.9);
  scene.add(canopyFill, earthFill);

  /* ------------------------------------------------------------------ */
  /* Ground: packed earth + lawn under a warm sun                        */
  /* ------------------------------------------------------------------ */

  const groundMap = makeGroundTexture();
  const ground = new THREE.Mesh(
    new THREE.PlaneGeometry(70, 70),
    new THREE.MeshStandardMaterial({ map: groundMap, roughness: 0.95, metalness: 0.0 })
  );
  ground.rotation.x = -Math.PI / 2;
  ground.receiveShadow = true;
  scene.add(ground);

  /* ------------------------------------------------------------------ */
  /* Grass: instanced tufts ring around the greenhouse                  */
  /* ------------------------------------------------------------------ */

  function makeGrassTuftGeometry() {
    // 12-18: seeded like everything else (clouds 12-16, grapes 12-11) — the
    // last Math.random user left; the lawn now looks identical on every load.
    const rnd = mulberry32(20261201);
    const blades = [];
    for (let i = 0; i < 6; i++) {
      const h = 0.13 + rnd() * 0.09;
      const g = new THREE.ConeGeometry(0.016 + rnd() * 0.01, h, 3);
      g.translate(0, h / 2, 0); // base at origin so tilts pivot from the ground
      g.applyMatrix4(
        new THREE.Matrix4()
          .makeRotationZ((rnd() - 0.5) * 0.55)
          .multiply(new THREE.Matrix4().makeRotationY(i * 1.05 + rnd() * 0.5))
      );
      g.scale(1, 1, 0.45); // flatten each blade
      blades.push(g);
    }
    const parts = blades.map((b) => b.toNonIndexed());
    let total = 0;
    for (const p of parts) total += p.attributes.position.count;
    const pos = new Float32Array(total * 3);
    const nor = new Float32Array(total * 3);
    let off = 0;
    for (const p of parts) {
      pos.set(p.attributes.position.array, off);
      nor.set(p.attributes.normal.array, off);
      off += p.attributes.position.count * 3;
      p.dispose();
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    geo.setAttribute("normal", new THREE.BufferAttribute(nor, 3));
    return geo;
  }

  const GRASS_COUNT = 600; // 12-29 night: fps guard (4.9 < 5) — 640→600 A/B
  const FLOWER_COUNT = 60; // 12-28 night: fps guard, tweede hefbom — 70→60
  const grass = new THREE.InstancedMesh(
    makeGrassTuftGeometry(),
    new THREE.MeshStandardMaterial({ roughness: 0.95, metalness: 0 }),
    GRASS_COUNT
  );
  // Meadow flowers (12-15 night round 3): a few dozen blooms scattered through
  // the grass ring with the same exclusion/feather rules — the solarpunk lawn
  // reads as a tended meadow, not a matted turf. One extra draw call.
  const flowerGeo = new THREE.SphereGeometry(0.03, 6, 5);
  flowerGeo.scale(1, 0.7, 1);
  const flowers = new THREE.InstancedMesh(
    flowerGeo,
    new THREE.MeshStandardMaterial({ roughness: 0.6, metalness: 0 }),
    FLOWER_COUNT
  );
  {
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const pos = new THREE.Vector3();
    const scl = new THREE.Vector3();
    const col = new THREE.Color();
    let placed = 0;
    let flowersPlaced = 0;
    let guard = 0;
    const rnd = mulberry32(20261202);
    while (placed < GRASS_COUNT && guard++ < GRASS_COUNT * 12) {
      // Ring around the greenhouse: dense up close, sparse far out (biased).
      // 12-18: bias widened (7.5 → 10.5) — the old ring stopped at r≈11 and
      // left the mid-ground between lawn and tree row as bare olive bands at
      // the left/right of frame; same count, spread wider.
      const r = 3.4 + Math.pow(rnd(), 1.6) * 10.5;
      const a = rnd() * Math.PI * 2;
      const x = Math.cos(a) * r;
      const z = Math.sin(a) * r * 0.8;
      // Keep the greenhouse footprint + margin clear: the inside is an enclosed
      // room with soil beds, so grass only grows on the outside of the glass
      if (Math.abs(x) < 3.7 && Math.abs(z) < 2.9) continue;
      // Keep the objects that sit on the grass clear too (wheelbarrow, carrot
      // bed, IBC tank). Feathered: grass density falls off smoothly toward the
      // exclusion edge instead of stopping at a hard ellipse boundary (the hard
      // edge read as a dark "hole" in the lawn — 12-12 child-review).
      const feather = (ex, ez, rx, rz) => {
        const d = ((x - ex) / rx) ** 2 + ((z - ez) / rz) ** 2;
        return d < 1 ? 1 - d : 0; // 1 at centre, 0 at edge
      };
      const wFeather = feather(1.9, 2.8, 1.2, 1.0);
      const cFeather = feather(-2.1, 2.3, 1.05, 1.05);
      const tFeather = feather(-1.1, 2.75, 1.05, 0.95);
      // Rain barrel at the downpipe corner (12-19) — no grass through it.
      const bFeather = feather(3.38, 2.45, 0.62, 0.62);
      // Harvest crate beside the barrow (12-28 night).
      const hFeather = feather(2.45, 2.35, 0.75, 0.65);
      // Beehive boxes in the left meadow (12-28 night): feather covers both
      // colonies of the apiary row.
      const vFeather = feather(-4.95, 3.55, 1.05, 0.7);
      const maxFeather = Math.max(wFeather, cFeather, tFeather, bFeather, hFeather, vFeather);
      if (maxFeather > 0 && rnd() < maxFeather) continue;
      const s = 0.65 + rnd() * 1.0;
      pos.set(x, 0, z);
      q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), rnd() * Math.PI);
      scl.setScalar(s);
      m.compose(pos, q, scl);
      grass.setMatrixAt(placed, m);
      // Natural green spread, some slightly yellowed
      col.setHSL(0.22 + rnd() * 0.09, 0.42 + rnd() * 0.25, 0.24 + rnd() * 0.15);
      grass.setColorAt(placed, col);
      placed++;
      // A meadow flower now and then, in the same cleared spot (round 3).
      // 12-21: size up a notch (0.8→1.1 base) — the blooms read as tiny dots
      // at desktop distance; slightly larger keeps them legible as a meadow.
      if (flowersPlaced < FLOWER_COUNT && rnd() < 0.12) {
        pos.set(x, 0.1 + rnd() * 0.09, z);
        scl.setScalar(1.5 + rnd() * 1.0);
        q.identity();
        m.compose(pos, q, scl);
        flowers.setMatrixAt(flowersPlaced, m);
        const hue = [0.14, 0.14, 0.75, 0.95, 0.0][Math.floor(rnd() * 5)];
        const isWhite = hue === 0.0;
        col.setHSL(hue, isWhite ? 0 : 0.65, isWhite ? 0.92 : 0.6);
        flowers.setColorAt(flowersPlaced, col);
        flowersPlaced++;
      }
    }
    grass.count = placed;
    grass.instanceMatrix.needsUpdate = true;
    if (grass.instanceColor) grass.instanceColor.needsUpdate = true;
    flowers.count = flowersPlaced;
    flowers.instanceMatrix.needsUpdate = true;
    if (flowers.instanceColor) flowers.instanceColor.needsUpdate = true;
  }
  grass.castShadow = true;
  grass.receiveShadow = true;
  scene.add(grass, flowers);

  /* Butterflies over the meadow (night 2026-12-28): a handful of wing-pairs
     circling the flower ring — the solarpunk garden should hum with life.
     One InstancedMesh, matrices refreshed in the animate loop (6 instances =
     negligible CPU); wings "flap" via a scale pulse, which reads as motion at
     the check distance. Kept off the view corridor so the doorway stays clear. */
  const butterflies = (() => {
    const wingGeo = new THREE.BufferGeometry();
    wingGeo.setAttribute(
      "position",
      new THREE.Float32BufferAttribute(
        [
          -0.1, 0, 0.03, -0.03, 0, -0.05, -0.02, 0, 0.05,
          0.1, 0, 0.03, 0.03, 0, -0.05, 0.02, 0, 0.05,
        ],
        3
      )
    );
    wingGeo.computeVertexNormals();
    const mat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.7,
      side: THREE.DoubleSide,
    });
    const N = 6;
    const mesh = new THREE.InstancedMesh(wingGeo, mat, N);
    const rnd = mulberry32(2026122803);
    const seeds = [];
    const col = new THREE.Color();
    for (let i = 0; i < N; i++) {
      // two loose clusters over the meadow, left and right of the view corridor
      const side = i % 2 === 0 ? -1 : 1;
      seeds.push({
        bx: side * (4.2 + rnd() * 2.2),
        bz: 2.6 + rnd() * 3.4,
        by: 0.5 + rnd() * 0.9,
        r: 0.35 + rnd() * 0.5,
        sp: 0.25 + rnd() * 0.3,
        ph: rnd() * Math.PI * 2,
      });
      // colour: mostly white, every third one a monarch-orange
      if (i % 3 === 2) col.setHSL(0.06 + rnd() * 0.02, 0.7, 0.52);
      else col.setHSL(0.0, 0.0, 0.85 + rnd() * 0.12);
      mesh.setColorAt(i, col);
    }
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    return { mesh, seeds };
  })();
  scene.add(butterflies.mesh);
  {
    const up = new THREE.Vector3(0, 1, 0);
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const p = new THREE.Vector3();
    const sc = new THREE.Vector3();
    butterflies.update = (t) => {
      for (let i = 0; i < butterflies.seeds.length; i++) {
        const s = butterflies.seeds[i];
        const a = t * s.sp + s.ph;
        p.set(
          s.bx + Math.cos(a) * s.r,
          s.by + Math.sin(t * 0.7 + s.ph) * 0.12,
          s.bz + Math.sin(a * 0.8) * s.r * 0.6
        );
        q.setFromAxisAngle(up, a * 0.5);
        sc.set(0.35 + Math.abs(Math.sin(t * 7 + s.ph * 3)) * 0.75, 1, 1);
        m.compose(p, q, sc);
        butterflies.mesh.setMatrixAt(i, m);
      }
      butterflies.mesh.instanceMatrix.needsUpdate = true;
    };
    butterflies.update(0); // sane static frame even under reduced motion
  }

  /* Beehive boxes in the left meadow (night 2026-12-28): the solarpunk
     pollinator station — bees that pollinate the greenhouse crops have a home,
     and the left meadow gets a tended focal point instead of open dirt. One
     InstancedMesh of unit boxes, 6 instances = 1 draw call. */
  {
    const hiveBoxes = new THREE.InstancedMesh(
      new THREE.BoxGeometry(1, 1, 1),
      new THREE.MeshStandardMaterial({ roughness: 0.8 }),
      12
    );
    {
      const m = new THREE.Matrix4();
      const q = new THREE.Quaternion();
      const p = new THREE.Vector3();
      const sc = new THREE.Vector3();
      const col = new THREE.Color();
      const put = (n, x, y, z, sx, sy, sz, hex) => {
        p.set(x, y, z);
        q.identity();
        sc.set(sx, sy, sz);
        m.compose(p, q, sc);
        hiveBoxes.setMatrixAt(n, m);
        col.set(hex);
        hiveBoxes.setColorAt(n, col);
      };
      // two brood boxes, lid rim, roof slab, landing board, stand — twice:
      // an apiary is a row of colonies, not one stray box (12-28 night).
      let nn = 0;
      for (const row of [0, -0.78]) {
        put(nn++, row, 0.16, 0, 0.42, 0.28, 0.3, 0xe6ddcc);
        put(nn++, row, 0.44, 0, 0.42, 0.26, 0.3, 0xf2ece0);
        put(nn++, row, 0.6, 0, 0.45, 0.05, 0.33, 0xb0603c);
        put(nn++, row, 0.66, 0, 0.47, 0.04, 0.35, 0x7a8a55); // moss/sedum roof — the solarpunk green-roof touch
        put(nn++, row, 0.06, 0.21, 0.3, 0.02, 0.12, 0x8a6a45);
        put(nn++, row, 0.02, 0, 0.46, 0.04, 0.34, 0x9a9a92);
      }
      hiveBoxes.instanceMatrix.needsUpdate = true;
      if (hiveBoxes.instanceColor) hiveBoxes.instanceColor.needsUpdate = true;
    }
    hiveBoxes.castShadow = false; // contact blob grounds it; saves a shadow-pass draw (fps guard)
    hiveBoxes.position.set(-4.6, 0, 3.4);
    hiveBoxes.rotation.y = 0.5;
    scene.add(hiveBoxes);
  }

  /* ------------------------------------------------------------------ */
  /* Mid-ground shrub beds (12-19 night): the band between the lawn ring   */
  /* and the treeline read as empty bare ground at the left/right of       */
  /* frame. A few deliberate clusters of low squashed-sphere bushes give   */
  /* the solarpunk garden a tended, structured middle distance. One draw   */
  /* call, no shadows (same budget rule as the treeline).                  */
  /* ------------------------------------------------------------------ */
  {
    const bushGeo = new THREE.SphereGeometry(0.5, 8, 6);
    bushGeo.scale(1, 0.72, 1);
    const bushMat = new THREE.MeshStandardMaterial({ roughness: 1 });
    // Cluster centres, hand-placed so the beds sit in the middle distance,
    // never on the glasshouse footprint, never in the door strip.
    const CLUSTERS = [
      [-6.5, 4.5], [6.8, 4.2], [-4.6, -4.6], [5.6, -3.8],
      [-9.5, 0.5], [9.8, -0.6], [0.5, 7.5], [-3.5, 9.5],
    ];
    const PER = 7;
    const bushes = new THREE.InstancedMesh(bushGeo, bushMat, CLUSTERS.length * PER);
    {
      const m = new THREE.Matrix4();
      const q = new THREE.Quaternion();
      const pos = new THREE.Vector3();
      const scl = new THREE.Vector3();
      const col = new THREE.Color();
      const rnd = mulberry32(20261219);
      let i = 0;
      for (const [cx, cz] of CLUSTERS) {
        for (let k = 0; k < PER; k++) {
          const x = cx + (rnd() - 0.5) * 2.4;
          const z = cz + (rnd() - 0.5) * 2.0;
          pos.set(x, 0, z);
          q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), rnd() * Math.PI);
          const s = 0.8 + rnd() * 0.9;
          scl.set(s, s * (0.75 + rnd() * 0.5), s);
          m.compose(pos, q, scl);
          bushes.setMatrixAt(i, m);
          col.setHSL(0.26 + rnd() * 0.07, 0.35 + rnd() * 0.2, 0.13 + rnd() * 0.1);
          bushes.setColorAt(i, col);
          i++;
        }
      }
      bushes.instanceMatrix.needsUpdate = true;
      if (bushes.instanceColor) bushes.instanceColor.needsUpdate = true;
    }
    scene.add(bushes);
  }

  /* ------------------------------------------------------------------ */
  /* Tall flower stems (12-19): the meadow flowers are ground-hugging      */
  /* dots; a few dozen cosmos-like stems give the lawn vertical accent     */
  /* and read as a tended solarpunk flower garden. Two instanced meshes,   */
  /* no shadows, same ring + exclusion/feather rules as the grass.          */
  /* ------------------------------------------------------------------ */
  {
    const stemGeo = new THREE.CylinderGeometry(0.006, 0.011, 0.5, 4);
    stemGeo.translate(0, 0.25, 0);
    const headGeo = new THREE.IcosahedronGeometry(0.05, 0);
    headGeo.translate(0, 0.53, 0);
    const stemMat = new THREE.MeshStandardMaterial({ color: 0x6f9c38, roughness: 0.9 });
    const headMat = new THREE.MeshStandardMaterial({ roughness: 0.55 });
    const STEMS = 42;
    const stems = new THREE.InstancedMesh(stemGeo, stemMat, STEMS);
    const heads = new THREE.InstancedMesh(headGeo, headMat, STEMS);
    {
      const m = new THREE.Matrix4();
      const q = new THREE.Quaternion();
      const pos = new THREE.Vector3();
      const scl = new THREE.Vector3();
      const col = new THREE.Color();
      const rnd = mulberry32(20261222);
      let placed = 0;
      let guard = 0;
      const feather = (ex, ez, rx, rz) => {
        const d = ((pos.x - ex) / rx) ** 2 + ((pos.z - ez) / rz) ** 2;
        return d < 1 ? 1 - d : 0;
      };
      while (placed < STEMS && guard++ < STEMS * 12) {
        const r = 3.4 + Math.pow(rnd(), 1.6) * 10.5;
        const a = rnd() * Math.PI * 2;
        pos.set(Math.cos(a) * r, 0, Math.sin(a) * r * 0.8);
        if (Math.abs(pos.x) < 3.7 && Math.abs(pos.z) < 2.9) continue;
        const mf = Math.max(feather(1.9, 2.8, 1.2, 1.0), feather(-2.1, 2.3, 1.05, 1.05),
          feather(-1.1, 2.75, 1.05, 0.95), feather(3.38, 2.45, 0.62, 0.62));
        if (mf > 0 && rnd() < mf) continue;
        const s = 0.7 + rnd() * 0.7;
        pos.y = 0;
        q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), rnd() * Math.PI);
        scl.set(s, s * (0.8 + rnd() * 0.6), s);
        m.compose(pos, q, scl);
        stems.setMatrixAt(placed, m);
        heads.setMatrixAt(placed, m);
        const hue = [0.14, 0.14, 0.95, 0.08, 0.0][Math.floor(rnd() * 5)];
        col.setHSL(hue, hue === 0.0 ? 0 : 0.6, hue === 0.0 ? 0.92 : 0.62);
        heads.setColorAt(placed, col);
        placed++;
      }
      stems.count = placed;
      heads.count = placed;
      stems.instanceMatrix.needsUpdate = true;
      heads.instanceMatrix.needsUpdate = true;
      if (heads.instanceColor) heads.instanceColor.needsUpdate = true;
    }
    scene.add(stems, heads);
  }

  /* ------------------------------------------------------------------ */
  /* Distant treeline (12-15 night round 2): the horizon was a flat olive  */
  /* band meeting the sky. A ring of low hedgemounds plus a few taller      */
  /* cypresses at r 24-33 gives the solarpunk landscape depth; the scene    */
  /* fog (16..42) softens them into a soft green distance. No shadows —     */
  /* they are 25-35 m out, the sun shadow there is wasted detail.           */
  /* ------------------------------------------------------------------ */
  {
    const moundGeo = new THREE.SphereGeometry(1, 10, 8);
    moundGeo.scale(1, 0.5, 1); // squashed dome
    const treeMat = new THREE.MeshStandardMaterial({ roughness: 1 });
    const MOUND_COUNT = 82;
    const MID_COUNT = 18; // 12-22 round 5: mid-distance shrub band, see below
    const mounds = new THREE.InstancedMesh(moundGeo, treeMat, MOUND_COUNT);
    const cypGeo = new THREE.ConeGeometry(0.55, 2.8, 7);
    cypGeo.translate(0, 1.4, 0);
    const CYP_COUNT = 14;
    const cyps = new THREE.InstancedMesh(cypGeo, treeMat, CYP_COUNT);
    {
      const m = new THREE.Matrix4();
      const q = new THREE.Quaternion();
      const pos = new THREE.Vector3();
      const scl = new THREE.Vector3();
      const col = new THREE.Color();
      let placed = 0;
      for (let i = 0; i < MOUND_COUNT; i++) {
        // 12-22 round 5: the band r 12-20 (between lawn ring and horizon
        // treeline) was a wide flat brown expanse. MID_COUNT of the same
        // instanced mounds go mid-distance as small shrubs — but never in the
        // +z view corridor (camera side), or they would blob in front of the
        // greenhouse. Same draw call, ~negligible fps cost.
        const horizon = i < MOUND_COUNT - MID_COUNT;
        const a = horizon
          ? ((i) / (MOUND_COUNT - MID_COUNT)) * Math.PI * 2 + Math.random() * 0.09
          : Math.PI / 2 + 0.75 +
            ((i - (MOUND_COUNT - MID_COUNT)) / MID_COUNT) * (Math.PI * 2 - 1.5) +
            Math.random() * 0.08;
        const r = horizon ? 24 + Math.random() * 9 : 12 + Math.random() * 8;
        pos.set(Math.cos(a) * r, 0, Math.sin(a) * r);
        scl.set(
          horizon ? 2 + Math.random() * 3.5 : 0.9 + Math.random() * 1.4,
          horizon ? 0.7 + Math.random() * 1.1 : 0.45 + Math.random() * 0.5,
          horizon ? 1.6 + Math.random() * 2.4 : 0.8 + Math.random() * 1.2
        );
        q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.random() * Math.PI);
        m.compose(pos, q, scl);
        mounds.setMatrixAt(i, m);
        col.setHSL(
          0.25 + Math.random() * 0.08,
          0.35 + Math.random() * 0.2,
          horizon ? 0.16 + Math.random() * 0.1 : 0.19 + Math.random() * 0.08
        );
        mounds.setColorAt(i, col);
        placed++;
      }
      for (let i = 0; i < CYP_COUNT; i++) {
        const a = Math.random() * Math.PI * 2;
        const r = 28 + Math.random() * 6;
        pos.set(Math.cos(a) * r, 0, Math.sin(a) * r);
        const s = 0.8 + Math.random() * 0.9;
        // Round 10: lower + darker so the fog absorbs them into the treeline
        // instead of reading as sharp saturated spikes on the horizon.
        scl.set(s, s * (0.6 + Math.random() * 0.5), s);
        q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.random() * Math.PI);
        m.compose(pos, q, scl);
        cyps.setMatrixAt(i, m);
        col.setHSL(0.27 + Math.random() * 0.06, 0.3, 0.08 + Math.random() * 0.05);
        cyps.setColorAt(i, col);
      }
      mounds.instanceMatrix.needsUpdate = true;
      if (mounds.instanceColor) mounds.instanceColor.needsUpdate = true;
      cyps.instanceMatrix.needsUpdate = true;
      if (cyps.instanceColor) cyps.instanceColor.needsUpdate = true;
    }
    scene.add(mounds, cyps);
  }

  /* ------------------------------------------------------------------ */
  /* Greenhouse                                                         */
  /* ------------------------------------------------------------------ */

  const frameMat = new THREE.MeshStandardMaterial({
    color: 0xd8dee4,
    metalness: 0.85,
    roughness: 0.35,
  });
  const glassMat = new THREE.MeshPhysicalMaterial({
    color: 0xbfe6f0,
    transparent: true,
    opacity: 0.14,
    roughness: 0.08,
    metalness: 0,
    side: THREE.DoubleSide,
    depthWrite: false,
  });

  const greenhouse = new THREE.Group();
  const W = 6; // x length
  const D = 4; // z depth
  const EAVE = 2.2;
  const RIDGE = 3.4;
  const hw = W / 2;
  const hd = D / 2;
  // Door opening in the front wall (z = +hd)
  const DOOR_X0 = 0.55;
  const DOOR_X1 = 1.65;
  const DOOR_TOP = 2.0;

  function beam(a, b, mat = frameMat, radius = 0.03) {
    const dir = new THREE.Vector3().subVectors(b, a);
    const len = dir.length();
    const mesh = new THREE.Mesh(new THREE.CylinderGeometry(radius, radius, len, 6), mat);
    mesh.position.copy(a).add(b).multiplyScalar(0.5);
    mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize());
    mesh.castShadow = true;
    greenhouse.add(mesh);
    return mesh;
  }
  const V = (x, y, z) => new THREE.Vector3(x, y, z);

  // Vertical posts
  for (const x of [-hw, 0, hw]) {
    for (const z of [-hd, hd]) beam(V(x, 0, z), V(x, EAVE, z));
  }
  // Gable walls: girts + rafters
  for (const x of [-hw, hw]) {
    beam(V(x, EAVE, -hd), V(x, EAVE, hd));
    beam(V(x, EAVE, -hd), V(x, RIDGE, 0));
    beam(V(x, EAVE, hd), V(x, RIDGE, 0));
    beam(V(x, 1, -hd), V(x, 1, hd)); // mid rail
  }
  // Eave beams + mid rails along the long walls. The front wall's mid rail
  // (y=1) is split around the door opening: a frame bar must not cross the
  // doorway ("make sure no frameparts of the greenhouse are in the way" —
  // 12-11 child-review; the rail used to run straight through the opening).
  for (const z of [-hd, hd]) {
    beam(V(-hw, EAVE, z), V(hw, EAVE, z));
    if (z === hd) {
      beam(V(-hw, 1, z), V(DOOR_X0, 1, z));
      beam(V(DOOR_X1, 1, z), V(hw, 1, z));
    } else {
      beam(V(-hw, 1, z), V(hw, 1, z));
    }
  }
  // Ridge
  beam(V(-hw, RIDGE, 0), V(hw, RIDGE, 0), frameMat, 0.035);

  // Glass surfaces
  function glass(w, h, x, y, z, ry = 0, rx = 0) {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), glassMat);
    m.position.set(x, y, z);
    m.rotation.set(rx, ry, 0);
    greenhouse.add(m);
    return m;
  }
  glass(W, EAVE, 0, EAVE / 2, -hd);
  // Front wall (z = +hd): split around the door opening
  glass(DOOR_X0 + hw, EAVE, (-hw + DOOR_X0) / 2, EAVE / 2, hd); // panel left of door
  glass(hw - DOOR_X1, EAVE, (DOOR_X1 + hw) / 2, EAVE / 2, hd); // panel right of door
  glass(DOOR_X1 - DOOR_X0, EAVE - DOOR_TOP, (DOOR_X0 + DOOR_X1) / 2, (DOOR_TOP + EAVE) / 2, hd); // transom above door
  glass(D, EAVE, -hw, EAVE / 2, 0, Math.PI / 2);
  glass(D, EAVE, hw, EAVE / 2, 0, Math.PI / 2);
  const slopeLen = Math.hypot(hd, RIDGE - EAVE);
  const roofAngle = Math.atan2(RIDGE - EAVE, hd);
  const roofY = (EAVE + RIDGE) / 2;
  // The roof panes lie ON the slopes: a plane rotated only about X (ry = 0)
  // tilts its normal to (0, cos a, sin a) — exactly the slope normal. The
  // old code rotated Y by 90° as well, which turned both panes into tilted
  // walls standing through the ridge (the diagonal bands across the sky).
  // Dimensions are swapped to match: width W along x, slopeLen along the slope.
  const roofBack = glass(W, slopeLen, 0, roofY, -hd / 2, 0, Math.PI / 2 - roofAngle);
  const roofFront = glass(W, slopeLen, 0, roofY, hd / 2, 0, roofAngle - Math.PI / 2);

  // Door: frame around the opening + glass pane swung open on its hinge
  const doorW = DOOR_X1 - DOOR_X0;
  beam(V(DOOR_X0, 0, hd), V(DOOR_X0, DOOR_TOP, hd)); // left jamb
  beam(V(DOOR_X1, 0, hd), V(DOOR_X1, DOOR_TOP, hd)); // right jamb
  beam(V(DOOR_X0, DOOR_TOP, hd), V(DOOR_X1, DOOR_TOP, hd)); // header

  const doorPivot = new THREE.Group();
  doorPivot.position.set(DOOR_X0, 0, hd);
  const DOOR_OPEN = -1.85; // swung open toward the viewer, outside
  doorPivot.rotation.y = DOOR_OPEN;
  const doorW2 = doorW - 0.04;
  const doorH2 = DOOR_TOP - 0.04;
  // Frame members
  const jambL = new THREE.Mesh(new THREE.BoxGeometry(0.05, doorH2, 0.05), frameMat);
  jambL.position.set(0.025, doorH2 / 2, 0);
  const jambR = new THREE.Mesh(new THREE.BoxGeometry(0.05, doorH2, 0.05), frameMat);
  jambR.position.set(doorW2 - 0.025, doorH2 / 2, 0);
  const railB = new THREE.Mesh(new THREE.BoxGeometry(doorW2, 0.05, 0.05), frameMat);
  railB.position.set(doorW2 / 2, 0.025, 0);
  const railM = new THREE.Mesh(new THREE.BoxGeometry(doorW2, 0.05, 0.05), frameMat);
  railM.position.set(doorW2 / 2, doorH2 * 0.45, 0);
  const railT = new THREE.Mesh(new THREE.BoxGeometry(doorW2, 0.05, 0.05), frameMat);
  railT.position.set(doorW2 / 2, doorH2 - 0.025, 0);
  for (const m of [jambL, jambR, railB, railM, railT]) {
    m.castShadow = true;
    doorPivot.add(m);
  }
  // Glass panes (lower panel + upper, split by the mid rail)
  const paneLow = new THREE.Mesh(
    new THREE.PlaneGeometry(doorW2 - 0.1, doorH2 * 0.45 - 0.08),
    glassMat
  );
  paneLow.position.set(doorW2 / 2, doorH2 * 0.225, 0);
  const paneUp = new THREE.Mesh(
    new THREE.PlaneGeometry(doorW2 - 0.1, doorH2 * 0.5 - 0.1),
    glassMat
  );
  paneUp.position.set(doorW2 / 2, doorH2 * 0.45 + (doorH2 * 0.5 - 0.08) / 2, 0);
  doorPivot.add(paneLow, paneUp);
  // Handle on the outer edge
  const handleBar = new THREE.Mesh(
    new THREE.BoxGeometry(0.03, 0.22, 0.03),
    new THREE.MeshStandardMaterial({ color: 0x39424c, metalness: 0.9, roughness: 0.35 })
  );
  handleBar.position.set(doorW2 - 0.08, doorH2 * 0.5, 0.045);
  doorPivot.add(handleBar);
  greenhouse.add(doorPivot);

  // Step in front of the door
  const step = new THREE.Mesh(
    new THREE.BoxGeometry(doorW + 0.3, 0.09, 0.42),
    new THREE.MeshStandardMaterial({ color: 0x22302a, roughness: 0.95 })
  );
  step.position.set((DOOR_X0 + DOOR_X1) / 2, 0.045, hd + 0.3);
  step.castShadow = true;
  step.receiveShadow = true;
  greenhouse.add(step);

  /* -- Frame refinement ------------------------------------------------- */
  /* A real garden structure: concrete plinth, wood glass sills, gable    */
  /* bracing, glazing bars on every pane, and rain gutters with a         */
  /* downpipe.                                                             */
  /* ------------------------------------------------------------------ */

  const sillMat = new THREE.MeshStandardMaterial({
    color: 0x7d6a52,
    roughness: 0.9,
  });
  const concreteMat = new THREE.MeshStandardMaterial({
    color: 0x9b9b93,
    roughness: 0.95,
  });
  const gutterMat = new THREE.MeshStandardMaterial({
    color: 0x8f979e,
    metalness: 0.75,
    roughness: 0.4,
    side: THREE.DoubleSide,
  });

  // Low concrete plinth ring the whole structure stands on (posts sink into it)
  const plinthBox = (w, d, x, z) => {
    const p = new THREE.Mesh(new THREE.BoxGeometry(w, 0.12, d), concreteMat);
    p.position.set(x, 0.06, z);
    p.castShadow = true;
    p.receiveShadow = true;
    greenhouse.add(p);
  };
  plinthBox(W + 0.26, 0.16, 0, -hd - 0.05);
  plinthBox(W + 0.26, 0.16, 0, hd + 0.05);
  plinthBox(0.16, D + 0.26, -hw - 0.05, 0);
  plinthBox(0.16, D + 0.26, hw + 0.05, 0);
  // Wood sill plank just inside each glass line — the panes rest on it
  const sill = (w, d, x, z, ry = 0) => {
    const p = new THREE.Mesh(new THREE.BoxGeometry(w, 0.09, d), sillMat);
    p.position.set(x, 0.045, z);
    p.rotation.y = ry;
    p.castShadow = true;
    greenhouse.add(p);
  };
  sill(W, 0.12, 0, -hd + 0.06);
  sill(W, 0.12, 0, hd - 0.06);
  sill(D, 0.12, -hw + 0.06, 0, Math.PI / 2);
  sill(D, 0.12, hw - 0.06, 0, Math.PI / 2);

  // Gable bracing: diagonal from mid-rail corner up to the rafter
  for (const x of [-hw, hw]) {
    for (const sgn of [-1, 1]) {
      const zb = sgn * hd;
      const zr = sgn * (hd - 0.92);
      const yr = EAVE + (RIDGE - EAVE) * ((hd - Math.abs(zr)) / hd);
      beam(V(x, 1.02, zb), V(x, yr, zr), frameMat, 0.018);
    }
  }

  // Glazing bars (muntins) on the long walls: upper field (mid rail → eave)
  for (const x of [-2, -1, 0, 1, 2]) beam(V(x, 1.02, -hd), V(x, EAVE - 0.03, -hd), frameMat, 0.018);
  for (const x of [-2, -1, 2]) beam(V(x, 1.02, hd), V(x, EAVE - 0.03, hd), frameMat, 0.018);
  // One bar in the transom field above the door
  beam(V((DOOR_X0 + DOOR_X1) / 2, DOOR_TOP + 0.03, hd), V((DOOR_X0 + DOOR_X1) / 2, EAVE - 0.03, hd), frameMat, 0.018);
  // Lower field (sill → mid rail), every other bay
  for (const x of [-2, 0, 2]) beam(V(x, 0.09, -hd), V(x, 0.98, -hd), frameMat, 0.018);
  for (const x of [-2, 2]) beam(V(x, 0.09, hd), V(x, 0.98, hd), frameMat, 0.018);
  // Roof glazing bars, eave up to the ridge, both slopes
  for (const x of [-2, -1, 0, 1, 2]) {
    beam(V(x, EAVE + 0.01, -hd), V(x, RIDGE - 0.01, 0), frameMat, 0.018);
    beam(V(x, EAVE + 0.01, hd), V(x, RIDGE - 0.01, 0), frameMat, 0.018);
  }

  // Rain gutters under both long eaves (open-top half pipe) + fascia
  const gutterGeo = new THREE.CylinderGeometry(0.07, 0.07, W + 0.2, 12, 1, true, 0, Math.PI);
  gutterGeo.rotateZ(-Math.PI / 2); // axis along X, open side up
  for (const z of [-hd + 0.02, hd - 0.02]) {
    const g = new THREE.Mesh(gutterGeo, gutterMat);
    g.position.set(0, EAVE - 0.08, z);
    greenhouse.add(g);
    const fascia = new THREE.Mesh(new THREE.BoxGeometry(W + 0.24, 0.025, 0.13), sillMat);
    fascia.position.set(0, EAVE + 0.012, z);
    fascia.castShadow = true;
    greenhouse.add(fascia);
  }
  // Downpipe at the front-right corner, with a small top elbow into the gutter
  {
    const dpX = hw + 0.05;
    const dpZ = hd + 0.08;
    const pipe = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, EAVE - 0.06, 10), gutterMat);
    pipe.position.set(dpX, (EAVE - 0.12) / 2, dpZ);
    pipe.castShadow = true;
    greenhouse.add(pipe);
    const elbow = new THREE.Mesh(new THREE.CylinderGeometry(0.038, 0.038, 0.12, 10), gutterMat);
    elbow.rotation.x = Math.PI / 2;
    elbow.position.set(dpX, EAVE - 0.13, hd - 0.02);
    greenhouse.add(elbow);
  }

  // Rain barrel at the downpipe corner (12-19): roof → gutter → downpipe →
  // barrel closes the rainwater loop the way a thoughtfully-built garden
  // would run it. Wooden stave body (cylinder + two metal hoops) with a
  // water disc on top so the harvested level reads. Sits on the grass just
  // outside the front-right corner, clear of the door strip and frame edge.
  {
    const barrel = new THREE.Group();
    // Local materials: woodMat/gripMat are declared further down (barrow block),
    // so the barrel carries its own copies.
    const barrelWoodMat = new THREE.MeshStandardMaterial({ color: 0x8a6a45, roughness: 0.85 });
    const barrelHoopMat = new THREE.MeshStandardMaterial({ color: 0x39424c, metalness: 0.6, roughness: 0.6 });
    const body = new THREE.Mesh(
      new THREE.CylinderGeometry(0.3, 0.32, 0.62, 14, 1, true),
      barrelWoodMat
    );
    body.position.y = 0.31;
    body.castShadow = true;
    barrel.add(body);
    for (const hy of [0.16, 0.46]) {
      const hoop = new THREE.Mesh(new THREE.TorusGeometry(0.315, 0.016, 6, 18), barrelHoopMat);
      hoop.rotation.x = Math.PI / 2;
      hoop.position.y = hy;
      barrel.add(hoop);
    }
    const waterMat = new THREE.MeshStandardMaterial({
      color: 0x1f5c8f,
      roughness: 0.15,
      metalness: 0.1,
    });
    const water = new THREE.Mesh(new THREE.CircleGeometry(0.29, 14), waterMat);
    water.rotation.x = -Math.PI / 2;
    water.position.y = 0.56;
    barrel.add(water);
    barrel.position.set(3.38, 0, 2.45);
    scene.add(barrel);
  }

  // Gable glass: the triangular field above each eave is paneled too, so the
  // end walls read as built structure instead of an open steel frame. A bar
  // halfway up splits the field and a center vertical runs to the ridge —
  // each gable is three panes (two quadrilaterals + the top triangle).
  // The gable triangles read best with a slightly stronger tint than the
  // side panes — same glass, just a touch denser so the ends look closed.
  const gableGlassMat = glassMat.clone();
  // 12-11 plan item 2: 0.28→0.35. NB: de kruingaven staan vrijwel op de
  // beeldrand (vanaf de vaste camera bijna op de kop gezien), dus de tint is
  // in de screenshot niet meetbaar — wel meer consequent ten opzichte van de
  // wanden op andere viewports.
  gableGlassMat.opacity = 0.35;
  function gableGlass(xSide, pts) {
    // pts: (z, y) pairs of one closed polygon in the plane x = xSide
    const pos = [];
    for (let i = 1; i < pts.length - 1; i++) {
      pos.push(
        0, pts[0][1], pts[0][0],
        0, pts[i][1], pts[i][0],
        0, pts[i + 1][1], pts[i + 1][0]
      );
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    g.computeVertexNormals();
    const m = new THREE.Mesh(g, gableGlassMat);
    m.position.x = xSide;
    greenhouse.add(m);
  }
  {
    const yb = EAVE;
    const yh = EAVE + (RIDGE - EAVE) * 0.5; // halfway-up glazing bar
    for (const xSide of [-hw, hw]) {
      gableGlass(xSide, [[-hd, yb], [0, yb], [0, yh], [-1, yh]]);
      gableGlass(xSide, [[0, yb], [hd, yb], [1, yh], [0, yh]]);
      gableGlass(xSide, [[-1, yh], [1, yh], [0, RIDGE]]);
      // Muntins: center vertical up to the ridge + two half-bars at yh
      beam(V(xSide, yb, 0), V(xSide, RIDGE - 0.012, 0), frameMat, 0.018);
      beam(V(xSide, yh, -1), V(xSide, yh, 0), frameMat, 0.018);
      beam(V(xSide, yh, 0), V(xSide, yh, 1), frameMat, 0.018);
    }
  }

  scene.add(greenhouse);

  /* ------------------------------------------------------------------ */
  /* IBC tote — 1000 L watering tank, half-full per the brief            */
  /* ------------------------------------------------------------------ */

  const ibc = new THREE.Group();
  const S = 1.1; // tote cube size
  const baseY = 0.22; // top of the pallet/legs
  const center = new THREE.Vector3(0, baseY + S / 2, 0);

  const toteMat = new THREE.MeshPhysicalMaterial({
    color: 0x2e6db4,
    transparent: true,
    opacity: 0.55, // light enough that the half-full waterline reads through
    roughness: 0.35,
  });
  const gridMat = new THREE.MeshStandardMaterial({
    color: 0x9aa3ad,
    metalness: 0.9,
    roughness: 0.3,
  });

  // Legs + wheels
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      const leg = new THREE.Mesh(new THREE.BoxGeometry(0.07, baseY, 0.07), gridMat);
      leg.position.set(sx * (S / 2 - 0.1), baseY / 2, sz * (S / 2 - 0.1));
      leg.castShadow = true;
      ibc.add(leg);
    }
  }
  const wheelGeo = new THREE.CylinderGeometry(0.09, 0.09, 0.06, 12);
  wheelGeo.rotateX(Math.PI / 2);
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      const wheel = new THREE.Mesh(
        wheelGeo,
        new THREE.MeshStandardMaterial({ color: 0x22262b, roughness: 0.8 })
      );
      wheel.position.set(sx * (S / 2 - 0.1), 0.09, sz * (S / 2 - 0.1));
      wheel.castShadow = true;
      ibc.add(wheel);
    }
  }

  // Water inside — HALF-full, per the standing brief ("should be half-full").
  // A half-height column + a thin bright level line on the front face: the
  // waterline reads through the translucent tote, so the tank tells the
  // truth at a glance instead of reading as a solid blue block.
  const waterMat = new THREE.MeshStandardMaterial({
    color: 0x2f9ce8,
    transparent: true,
    opacity: 0.9,
    emissive: 0x14548f,
    emissiveIntensity: 0.18,
    roughness: 0.25,
  });
  const water = new THREE.Mesh(new THREE.BoxGeometry(S * 0.88, S * 0.5, S * 0.88), waterMat);
  water.position.set(0, baseY + S * 0.25, 0); // column fills the bottom half only
  ibc.add(water);
  // Bright level line right at the waterline (front face, just outside the
  // tote) — the translucent tote hides the box edge, so a dedicated band
  // makes the fill level unmistakable: lower half reads as "water"
  const levelLine = new THREE.Mesh(
    new THREE.PlaneGeometry(S * 0.88, 0.02),
    new THREE.MeshBasicMaterial({ color: 0x9fd9ff, transparent: true, opacity: 0.85 })
  );
  levelLine.position.set(0, baseY + S * 0.5, S / 2 + 0.008);
  ibc.add(levelLine);
  // A slightly deeper-blue fill band over the lower half of the tote: even
  // through the plastic, the bottom reads as "half full of water"
  const fillBand = new THREE.Mesh(
    new THREE.PlaneGeometry(S * 0.96, S * 0.48),
    new THREE.MeshBasicMaterial({ color: 0x0f5fa8, transparent: true, opacity: 0.6 })
  );
  fillBand.position.set(0, baseY + S * 0.25, S / 2 + 0.004);
  ibc.add(fillBand);
  // Bright waterline ring around the WHOLE tote at y = baseY + 0.5S: four
  // thin rails hugging the walls, so the half-full level reads from every
  // side (and through the translucent walls on the far side), not just as
  // the front panel's two-tone band. Architect plan item 1 (12-11).
  // 24-12: lighter + slightly thicker rails so the waterline ring reads as a
  // physical ring at check distance (0x87ceeb blended into the water hue).
  const waterlineMat = new THREE.MeshBasicMaterial({ color: 0xd8f4ff });
  const ringY = baseY + S * 0.5;
  const ringOff = S / 2 + 0.012;
  const ringLen = S + 0.03;
  const ringGeoX = new THREE.CylinderGeometry(0.018, 0.018, ringLen, 6);
  ringGeoX.rotateZ(Math.PI / 2); // rail along X
  const ringGeoZ = new THREE.CylinderGeometry(0.018, 0.018, ringLen, 6);
  ringGeoZ.rotateX(Math.PI / 2); // rail along Z
  for (const sz of [-1, 1]) {
    const rail = new THREE.Mesh(ringGeoX, waterlineMat);
    rail.position.set(0, ringY, sz * ringOff);
    ibc.add(rail);
  }
  for (const sx of [-1, 1]) {
    const rail = new THREE.Mesh(ringGeoZ, waterlineMat);
    rail.position.set(sx * ringOff, ringY, 0);
    ibc.add(rail);
  }

  // The tote body, slightly transparent so the water reads as full
  const tote = new THREE.Mesh(new THREE.BoxGeometry(S, S, S), toteMat);
  tote.position.copy(center);
  tote.castShadow = true;
  ibc.add(tote);

  // Corner verticals + edge grid of the tote
  const gridR = 0.045;
  const corners = [-1, 1];
  for (const sx of corners) {
    for (const sz of corners) {
      beam(
        V(sx * (S / 2 + gridR / 2), baseY, sz * (S / 2 + gridR / 2)),
        V(sx * (S / 2 + gridR / 2), baseY + S, sz * (S / 2 + gridR / 2)),
        gridMat,
        gridR
      ).parent = ibc;
    }
  }
  for (const sy of [baseY, baseY + S]) {
    for (const sx of corners) {
      beam(V(sx * (S / 2 + gridR / 2), sy, -(S / 2 + gridR / 2)), V(sx * (S / 2 + gridR / 2), sy, S / 2 + gridR / 2), gridMat, gridR).parent = ibc;
    }
    for (const sz of corners) {
      beam(V(-(S / 2 + gridR / 2), sy, sz * (S / 2 + gridR / 2)), V(S / 2 + gridR / 2, sy, sz * (S / 2 + gridR / 2)), gridMat, gridR).parent = ibc;
    }
  }

  // Top cap + handle
  const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.12, 0.08, 14), gridMat);
  cap.position.set(0, baseY + S + 0.04, 0);
  cap.castShadow = true;
  ibc.add(cap);
  const handle = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.05, 0.06), gridMat);
  handle.position.set(0, baseY + S + 0.09, 0);
  ibc.add(handle);

  // Spigot on the front, offset right of center (pump + label take the middle)
  const spigot = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.22, 8), gridMat);
  spigot.position.set(0.3, baseY + 0.06, S / 2 + 0.11);
  ibc.add(spigot);
  const spigotHandle = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.03, 0.03), gridMat);
  spigotHandle.position.set(0.3, baseY + 0.13, S / 2 + 0.11);
  ibc.add(spigotHandle);

  // "1000 L" label on the front face — lower LEFT, clear of the pump column
  // (pump + hose drop run down the centre; the spigot sits lower right, so
  // the front reads pump-centre / label-left / spigot-right, all separate)
  const label = new THREE.Mesh(
    new THREE.PlaneGeometry(0.52, 0.26),
    new THREE.MeshBasicMaterial({ map: makeTextLabelTexture("1000 L"), transparent: true })
  );
  label.position.set(-0.3, 0.34, S / 2 + 0.006);
  ibc.add(label);

  // Water surface shimmer: a thin translucent disc on top of the water
  // (sits exactly on the half-full waterline, not at the tank top) with a
  // faint concentric-ripple texture so the surface reads as liquid (12-16
  // night round 7).
  const waterTop = new THREE.Mesh(
    new THREE.CircleGeometry(S * 0.43, 24),
    new THREE.MeshBasicMaterial({
      color: 0x9fd9ff,
      map: makeWaterRippleTexture(),
      transparent: true,
      opacity: 0.5,
    })
  );
  waterTop.rotation.x = -Math.PI / 2;
  waterTop.position.set(0, baseY + S * 0.505, 0);
  ibc.add(waterTop);

  // Drops falling from the spigot
  const drops = [];
  const dropGeo = new THREE.SphereGeometry(0.02, 6, 6);
  const dropMat = new THREE.MeshBasicMaterial({ color: 0xbfe6ff, transparent: true, opacity: 0.9 });
  for (let i = 0; i < 3; i++) {
    const drop = new THREE.Mesh(dropGeo, dropMat);
    drop.position.set(0.3, baseY - 0.02 - i * 0.09, S / 2 + 0.11);
    ibc.add(drop);
    drops.push({ mesh: drop, offset: i / 3 });
  }

  // Opdracht: "The tank should be located just outside of the greenhouse."
  // The tank now stands just outside the front wall, left of the door
  // (brief-compliant): footprint x -1.65..-0.55, z 2.2..3.3 — close enough
  // to read as "just outside", clear of the door opening, the step, the
  // wheelbarrow and the carrot bed, and fully inside the frame at every
  // camera-drift phase from the fixed front camera.
  ibc.position.set(-1.1, 0, 2.75);
  ibc.rotation.y = 0.18;
  scene.add(ibc);

  // 12-23 (architect plan 5): small rust blooms on cage + pump — the "in
  // gebruik" signaal. Seeded own rng; tiny spheres, +6 draw calls total.
  const rustMat = new THREE.MeshStandardMaterial({ color: 0x7b4a2c, roughness: 1 });
  const rustGeo = new THREE.SphereGeometry(1, 6, 5);
  const rustRnd = mulberry32(20261223);
  const rustBlob = (r) => {
    const m = new THREE.Mesh(rustGeo, rustMat);
    m.scale.set(r * (0.8 + rustRnd() * 0.5), r * 0.7, r * (0.8 + rustRnd() * 0.5));
    return m;
  };
  for (const [x, y, z, r] of [
    [S / 2 + gridR / 2, baseY + 0.05, S / 2 + gridR / 2, 0.045], // front-right foot
    [-S / 2 - gridR / 2, baseY + 0.5, S / 2 + gridR / 2, 0.032], // front-left mid
    [0.18, baseY + S + 0.03, S / 2 + gridR / 2, 0.028], // top rail front
    [S / 2 + gridR / 2, baseY + 0.85, -S / 2 - gridR / 2, 0.028], // rear-right high
  ]) {
    const s = rustBlob(r);
    s.position.set(x + (rustRnd() - 0.5) * 0.02, y, z + (rustRnd() - 0.5) * 0.02);
    ibc.add(s);
  }

  /* ------------------------------------------------------------------ */
  /* Solar: roof panels → charge controller → automatic pump on the IBC   */
  /*                                                                      */
  /* Everything here runs on the sun. Five framed panels on the roof feed  */
  /* a small charge-controller post at the back-left, which drives the     */
  /* auto pump bolted to the front of the IBC tote. A single conduit runs  */
  /* panel → controller → ground → pump.                                  */
  /* ------------------------------------------------------------------ */

  const panelMat = new THREE.MeshStandardMaterial({
    map: makePanelTexture(),
    color: 0xffffff,
    roughness: 0.6, // 12-21: 0.75 getest (plan 3) → nihil (Δ≈0.5/255), terug naar 0.6
    metalness: 0.15,
  });
  const aluMat = new THREE.MeshStandardMaterial({
    color: 0xb9c2c9,
    metalness: 0.8,
    roughness: 0.35,
  });
  const conduitMat = new THREE.MeshStandardMaterial({
    color: 0x33383d,
    roughness: 0.6,
  });
  const controllerMat = new THREE.MeshStandardMaterial({
    color: 0x6a747c,
    metalness: 0.7,
    roughness: 0.35,
  });
  const pumpMat = new THREE.MeshStandardMaterial({
    color: 0x4a5560,
    metalness: 0.7,
    roughness: 0.4,
  });
  const ledGlow = new THREE.MeshStandardMaterial({
    color: 0x1f2933,
    emissive: 0x2fae5f,
    emissiveIntensity: 0.7,
  });

  // Roof surface height, by depth (back slope z<0, front slope z>0)
  const roofYAt = (z) =>
    z <= 0
      ? EAVE + (RIDGE - EAVE) * ((z + hd) / hd)
      : EAVE + (RIDGE - EAVE) * ((hd - z) / hd);

  function roofPanel(x, z, isBack) {
    const g = new THREE.Group();
    const slab = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.03, 0.8), panelMat);
    slab.castShadow = true;
    g.add(slab);
    // Aluminium frame
    for (const s of [-1, 1]) {
      const rail = new THREE.Mesh(new THREE.BoxGeometry(0.98, 0.032, 0.05), aluMat);
      rail.position.set(0, 0, s * 0.425);
      g.add(rail);
      const side = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.032, 0.8), aluMat);
      side.position.set(s * 0.465, 0, 0);
      g.add(side);
    }
    // Two mounting legs down into the roof (slightly buried — no float)
    for (const s of [-1, 1]) {
      const leg = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.18, 0.06), aluMat);
      leg.position.set(s * 0.33, -0.09, 0);
      g.add(leg);
    }
    g.position.set(x, roofYAt(z) + 0.1, z);
    g.rotation.x = isBack ? -roofAngle : roofAngle;
    scene.add(g);
    return g;
  }
  // Two panels on each slope, staggered around the ridge — plus one on the
  // back slope where nothing else blocks it, so the array is complete
  roofPanel(-2.2, -0.6, true);
  roofPanel(-0.9, -0.6, true);
  roofPanel(0.9, -0.6, true);
  roofPanel(0.9, 0.6, false);
  roofPanel(2.2, 0.6, false);

  // Charge controller on a short post at the back-left interior
  const controller = new THREE.Group();
  {
    const post = new THREE.Mesh(new THREE.BoxGeometry(0.05, 1.5, 0.05), aluMat);
    post.position.y = 0.75;
    post.castShadow = true;
    const base = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.05, 0.24), aluMat);
    base.position.y = 0.025;
    const box = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.26, 0.14), controllerMat);
    box.position.y = 1.62;
    box.castShadow = true;
    // Small status windows on the viewer-facing side (the bright one pulses)
    for (let i = 0; i < 2; i++) {
      const mat =
        i === 0
          ? ledGlow
          : new THREE.MeshStandardMaterial({
              color: 0x1f2933,
              emissive: 0x1b6b3a,
              emissiveIntensity: 0.3,
            });
      const win = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.05, 0.01), mat);
      win.position.set(-0.08 + i * 0.16, 1.66, 0.075);
      controller.add(win);
    }
    controller.add(post, base, box);
  }
  controller.position.set(-2.4, 0, -0.9);
  controller.rotation.y = 0.35; // face the viewer
  scene.add(controller);

  // Conduit: rear panel → controller → down the post → along the floor →
  // through the open doorway (over the step) → up to the pump on the tank.
  // The tank now stands outside the front wall, so the conduit makes the same
  // trip as the hose: the doorway is the only way in or out.
  const pumpPointLocal = ibc.localToWorld(V(0.0, baseY + 0.78, S / 2 + 0.02));
  const conduitCurve = new THREE.CatmullRomCurve3([
    V(-2.2, 2.9, -0.95), // rear-edge of the back-left panel
    V(-2.45, 2.3, -0.95),
    V(-2.4, 1.74, -0.9), // top of the controller post
    V(-2.4, 0.3, -0.9),
    V(-2.8, 0.12, -0.9),
    V(-2.82, 0.12, 0.2),
    V(-2.7, 0.12, 1.2),
    V(-2.2, 0.12, 1.8),
    V(-1.2, 0.12, 1.9),
    V(-0.2, 0.13, 1.95),
    V(0.7, 0.14, 1.98),
    V(1.35, 0.17, 2.3), // over the doorstep, through the open doorway
    V(1.35, 0.13, 2.75),
    V(0.6, 0.12, 3.1),
    V(-0.3, 0.12, 3.3),
    V(-0.85, 0.25, 3.35),
    pumpPointLocal, // up to the auto pump on the tote
  ]);
  const conduit = new THREE.Mesh(new THREE.TubeGeometry(conduitCurve, 80, 0.016, 6), conduitMat);
  conduit.castShadow = true;
  scene.add(conduit);

  // The automatic pump, bolted to the front of the IBC above the spigot line
  const pump = new THREE.Group();
  {
    const body = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.28, 0.14), pumpMat);
    body.castShadow = true;
    const inlet = new THREE.Mesh(
      new THREE.CylinderGeometry(0.03, 0.03, 0.08, 8),
      conduitMat
    );
    inlet.rotation.x = Math.PI / 2;
    inlet.position.set(0, -0.06, -0.1);
    const outlet = new THREE.Mesh(
      new THREE.CylinderGeometry(0.026, 0.026, 0.1, 8),
      conduitMat
    );
    outlet.position.set(0, 0.16, 0);
    // A little green "running" LED
    const led = new THREE.Mesh(
      new THREE.SphereGeometry(0.014, 8, 8),
      new THREE.MeshStandardMaterial({
        color: 0x2fae5f,
        emissive: 0x2fae5f,
        emissiveIntensity: 0.9,
      })
    );
    led.position.set(0.07, 0.09, 0.075);
    pump.add(body, inlet, outlet, led);
    // 12-23 (plan 5): worn-paint rust blooms on the pump housing corners
    for (const [x, y, z, r] of [
      [0.1, -0.12, 0.07, 0.026],
      [-0.09, 0.06, 0.068, 0.018],
      [0.02, 0.14, 0.05, 0.014],
    ]) {
      const s = rustBlob(r);
      s.position.set(x, y, z);
      pump.add(s);
    }
  }
  pump.position.copy(pumpPointLocal);
  scene.add(pump);

  // Hose from the pump outlet, laid along the floor to the tomato beds.
  // With the tank now OUTSIDE the front wall (opdracht), the hose leaves the
  // pump, drops to the ground, runs east along the outside of the front wall,
  // crosses OVER the doorstep at the open doorway (the only opening), and ends
  // ON the front-right bed's drip line — the water visibly reaches the plants.
  const pumpOutlet = pump.position.clone().add(V(0, 0.16, 0));
  const hoseCurve = new THREE.CatmullRomCurve3([
    pumpOutlet,
    V(-0.85, 0.5, 3.1),
    V(-0.75, 0.07, 2.8),
    V(-0.2, 0.06, 2.55),
    V(0.4, 0.07, 2.35),
    V(0.85, 0.15, 2.15), // over the doorstep, through the open doorway
    V(1.3, 0.06, 1.9),
    V(1.7, 0.05, 1.55),
    V(2.0, 0.2, 1.15), // ends on the bed's drip line — supply connected
  ]);
  const hose = new THREE.Mesh(
    new THREE.TubeGeometry(hoseCurve, 40, 0.028, 6),
    new THREE.MeshStandardMaterial({ color: 0x2e7d4f, roughness: 0.7 })
  );
  hose.castShadow = true;
  scene.add(hose);

  // 12-26 (architect plan 1): hose readability — the pump→floor→bed route read
  // as one vague arc at check distance. Three small connection points make the
  // water circuit read as connected: a collar where the hose leaves the pump,
  // two ground saddles pressing the hose down, and a tee at the drip-line end.
  {
    const fitMat = new THREE.MeshStandardMaterial({
      color: 0x23282e,
      roughness: 0.55,
      metalness: 0.35,
    });
    const collar = new THREE.Mesh(new THREE.CylinderGeometry(0.036, 0.036, 0.1, 8), fitMat);
    collar.position.copy(pumpOutlet);
    collar.rotation.z = 0.45; // lean with the hose drop out of the pump
    collar.castShadow = true;
    scene.add(collar);
    // ground saddles: the hose visibly rests here instead of floating
    for (const [x, z] of [
      [-0.72, 2.78],
      [0.42, 2.34],
    ]) {
      const saddle = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.13, 6), fitMat);
      saddle.rotation.z = Math.PI / 2;
      saddle.position.set(x, 0.04, z);
      saddle.castShadow = true;
      scene.add(saddle);
    }
    // tee where the hose clicks onto the bed's drip line
    const tee = new THREE.Mesh(new THREE.SphereGeometry(0.042, 8, 6), fitMat);
    tee.position.set(2.0, 0.2, 1.15);
    tee.castShadow = true;
    scene.add(tee);
  }

  /* ------------------------------------------------------------------ */
  /* Tomato plants (inside)                                             */
  /* ------------------------------------------------------------------ */

  const stemMat = new THREE.MeshStandardMaterial({ color: 0x5b8c3e, roughness: 0.8 });
  const leafMatA = new THREE.MeshStandardMaterial({ color: 0x3f8f3f, roughness: 0.85, side: THREE.DoubleSide });
  const leafMatB = new THREE.MeshStandardMaterial({ color: 0x54a24a, roughness: 0.85, side: THREE.DoubleSide });
  const soilMat = new THREE.MeshStandardMaterial({ map: makeSoilTexture(), roughness: 1 });
  const stakeMat = new THREE.MeshStandardMaterial({ color: 0x8a6a3f, roughness: 0.9 });

  // Serrated, lobed leaf blades (12-16 night rounds 1+5, architect plan
  // item 1): real tomato leaflets have saw-tooth edges and shallow lobes,
  // not smooth ellipses — and the grape/vine leaves were the last stylised
  // ovals left. One indexed flat fan per blade (~24 tris, cheaper than the
  // old 70-tri sphere); the DoubleSide leaf materials carry the back face.
  // Long axis X, blade flat in XZ.
  function serratedBlade(hl, hw, M, teethFreq, envExp) {
    const ring = [];
    for (let i = 0; i <= M; i++) {
      const u = i / M; // 0 = base end, 1 = tip end
      const x = -hl + 2 * hl * u;
      const env = Math.pow(Math.max(0, 1 - (x / hl) * (x / hl)), envExp);
      const teeth = 0.8 + 0.34 * Math.abs(Math.sin(u * teethFreq + 0.4));
      const lobe = 1 + 0.16 * Math.cos(u * 3 * Math.PI);
      ring.push([x, hw * env * teeth * lobe]);
    }
    for (let i = M - 1; i >= 1; i--) {
      const u = i / M;
      const x = -hl + 2 * hl * u;
      const env = Math.pow(Math.max(0, 1 - (x / hl) * (x / hl)), envExp);
      const teeth = 0.8 + 0.34 * Math.abs(Math.sin(u * teethFreq + 2.1));
      const lobe = 1 + 0.16 * Math.cos(u * 3 * Math.PI);
      ring.push([x, -hw * env * teeth * lobe * 0.92]);
    }
    const R = ring.length;
    const pos = [0, 0, 0];
    for (const [x, z] of ring) pos.push(x, 0, z);
    const idx = [];
    for (let i = 0; i < R; i++) {
      const a = 1 + i, b = 1 + ((i + 1) % R);
      idx.push(0, a, b);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    geo.setIndex(idx);
    geo.computeVertexNormals();
    return geo;
  }
  // Grape/vine leaves: broad and rounder; tomato leaflets: elongated.
  const leafGeo = serratedBlade(0.168, 0.12, 10, 5 * Math.PI, 0.5);
  const tomatoLeafGeo = serratedBlade(0.216, 0.102, 12, 6 * Math.PI, 0.7);

  /* Tomatoes in trusses: real 3-D fruits with a green star calyx and a
     short pedicel, ripening by height — red low, orange mid, green up   */

  function mergeGeos(parts) {
    let total = 0;
    for (const p of parts) total += p.attributes.position.count;
    const pos = new Float32Array(total * 3);
    const nor = new Float32Array(total * 3);
    let off = 0;
    for (const p of parts) {
      pos.set(p.attributes.position.array, off);
      nor.set(p.attributes.normal.array, off);
      off += p.attributes.position.count * 3;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    geo.setAttribute("normal", new THREE.BufferAttribute(nor, 3));
    return geo;
  }

  const tomatoGeo = new THREE.SphereGeometry(0.06, 8, 6);
  tomatoGeo.scale(1, 0.86, 1);
  // Five-lobe star calyx, merged into one buffer (one draw call per fruit)
  const calyxGeo = (() => {
    const parts = [];
    for (let k = 0; k < 5; k++) {
      const a = (k / 5) * Math.PI * 2 - 0.4;
      const lobe = new THREE.ConeGeometry(0.015, 0.055, 3);
      const q = new THREE.Quaternion().setFromUnitVectors(
        V(0, 1, 0),
        V(Math.sin(a), -0.28, Math.cos(a)).normalize()
      );
      lobe.applyMatrix4(
        new THREE.Matrix4()
          .makeRotationFromQuaternion(q)
          .setPosition(Math.sin(a) * 0.018, 0.05, Math.cos(a) * 0.018)
      );
      lobe.scale(1, 1, 0.55);
      parts.push(lobe.toNonIndexed());
    }
    return mergeGeos(parts);
  })();
  const pedicelGeo = new THREE.CylinderGeometry(0.006, 0.009, 0.06, 4);
  pedicelGeo.translate(0, 0.075, 0);

  const tomatoMatRed = new THREE.MeshStandardMaterial({
    color: 0xbe3423,
    roughness: 0.3,
    emissive: 0x2f0e08,
    emissiveIntensity: 0.18,
  });
  const tomatoMatOrange = new THREE.MeshStandardMaterial({ color: 0xd4691d, roughness: 0.42 });
  const tomatoMatGreen = new THREE.MeshStandardMaterial({ color: 0x6f9c38, roughness: 0.5 });
  const calyxMat = new THREE.MeshStandardMaterial({ color: 0x4d7c2f, roughness: 0.7 });

  function makeFruit(nodeY) {
    const f = new THREE.Group();
    const mat = nodeY < 0.45 ? tomatoMatRed : nodeY < 0.7 ? tomatoMatOrange : tomatoMatGreen;
    const body = new THREE.Mesh(tomatoGeo, mat);
    body.castShadow = true;
    f.add(body, new THREE.Mesh(calyxGeo, calyxMat), new THREE.Mesh(pedicelGeo, calyxMat));
    f.scale.setScalar(0.85 + Math.random() * 0.35);
    return f;
  }

  const swayers = [];
  function sway(obj, axis, amp, speed, phase = 0) {
    swayers.push({ obj, axis, amp, speed, phase, base: obj.rotation[axis] });
  }

  // Small seeded PRNG (mulberry32): every bed gets its own seed, so each
  // plant grows a different structure instead of four clones of one pattern.
  function mulberry32(seed) {
    let a = seed >>> 0;
    return () => {
      a = (a + 0x6d2b79f5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function tomatoPlant(x, z, scale = 1, seed = 1) {
    const rnd = mulberry32(seed * 2654435761);
    const plant = new THREE.Group();
    // Beds a touch deeper than before (0.16 → 0.2): the tomatoes no longer
    // read as "thin" from camera height (last night's note 4)
    const bed = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.2, 0.9), soilMat);
    bed.position.y = 0.1;
    bed.castShadow = true;
    bed.receiveShadow = true;
    plant.add(bed);

    const stake = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.02, 1.25, 6), stakeMat);
    stake.position.set(0.18, 0.78, -0.1);
    plant.add(stake);

    // Curved stem leaning onto the stake — lean and tip vary per plant
    const leanX = 0.12 + rnd() * 0.08;
    const stemCurve = new THREE.CatmullRomCurve3([
      V(0, 0.12, 0),
      V(0.02 + (rnd() - 0.5) * 0.04, 0.4, 0.03 + (rnd() - 0.5) * 0.04),
      V(-0.03 + (rnd() - 0.5) * 0.05, 0.7, -0.02 + (rnd() - 0.5) * 0.05),
      V(leanX * 0.6, 1.0, -0.04),
      V(leanX + 0.04, 1.22, -0.08),
    ]);
    const stem = new THREE.Mesh(new THREE.TubeGeometry(stemCurve, 12, 0.02, 5), stemMat);
    stem.castShadow = true;
    plant.add(stem);

    // Leaf tufts and fruit trusses along the stem. Truss counts and node
    // spacing vary per plant via the seed, so no two beds share a silhouette.
    const nodeGap = 0.15 + rnd() * 0.025;
    const trussFactor = 0.7 + rnd() * 0.6;
    for (let i = 1; i <= 6; i++) {
      const y = 0.22 + i * nodeGap;
      const cx = Math.sin(i * 1.7 + seed) * 0.05;
      const cz = Math.cos(i * 2.3 + seed) * 0.05;
      const tuft = new THREE.Group();
      for (let k = 0; k < 5; k++) {
        const leaf = new THREE.Mesh(tomatoLeafGeo, k % 2 ? leafMatA : leafMatB);
        const a = (k / 5) * Math.PI * 2 + i * 0.9;
        leaf.position.set(Math.cos(a) * 0.13, 0, Math.sin(a) * 0.13);
        // Radial layout with a drooping tip (12-15 round 1): azimuth -a points
        // the blade's long axis outward from the stem; the tangent-axis rotation
        // lets the tip hang like a real leaf instead of a flat pancake whorl.
        const droop = 0.10 + rnd() * 0.28;
        const qAz = new THREE.Quaternion().setFromAxisAngle(V(0, 1, 0), -a);
        const qDr = new THREE.Quaternion().setFromAxisAngle(
          V(-Math.sin(a), 0, Math.cos(a)),
          -droop
        );
        leaf.quaternion.copy(qAz).premultiply(qDr);
        leaf.scale.setScalar(0.8 + rnd() * 0.5);
        leaf.castShadow = true;
        tuft.add(leaf);
      }
      tuft.position.set(cx, y, cz);
      plant.add(tuft);
      sway(tuft, "z", 0.08, 1.1 + rnd() * 0.4, i);

      // A truss of fruit hangs under the leaf node; lower trusses carry most
      const nTruss = Math.max(1, Math.round([4, 4, 3, 2, 2, 1][i - 1] * trussFactor));
      for (let t = 0; t < nTruss; t++) {
        if (rnd() < 0.85) {
          const a = t * 2.4 + i * 1.3 + seed;
          const rad = 0.08 + rnd() * 0.05;
          const fruit = makeFruit(y);
          fruit.position.set(
            cx + Math.cos(a) * rad,
            y - 0.11 - rnd() * 0.04,
            cz + Math.sin(a) * rad
          );
          fruit.rotation.set(
            0.12 + rnd() * 0.1,
            rnd() * Math.PI * 2,
            0.12 + rnd() * 0.1
          );
          plant.add(fruit);
        }
      }
    }

    // Two string ties from stem to the stake, as in a real garden
    for (const [ty, sx, sz] of [[0.55, -0.01, 0.02], [0.92, 0.04, -0.03]]) {
      const a = V(sx, ty, sz);
      const b = V(0.18, ty - 0.04, -0.1);
      const dir = new THREE.Vector3().subVectors(b, a);
      const tie = new THREE.Mesh(new THREE.CylinderGeometry(0.005, 0.005, dir.length(), 4), calyxMat);
      tie.position.copy(a).add(b).multiplyScalar(0.5);
      tie.quaternion.setFromUnitVectors(V(0, 1, 0), dir.normalize());
      plant.add(tie);
    }

    plant.position.set(x, 0, z);
    plant.scale.setScalar(scale);
    scene.add(plant);
    sway(plant, "z", 0.015, 0.9, x * 3);
    return plant;
  }

  tomatoPlant(0.6, -1.2, 1.0, 11);
  tomatoPlant(2.25, -1.15, 0.85, 23);
  tomatoPlant(2.0, 0.85, 0.9, 37);
  tomatoPlant(0.6, 0.85, 0.9, 53);

  /* Potting bench (12-15 night round 6): a wooden workbench along the inner
     back-left wall with terracotta pots and a twine coil — the "somebody
     works here" detail the brief asks for. Kept clear of the central aisle,
     the door route and the beds (footprint x -1.93..-0.78, z -1.83..-1.41). */
  {
    const benchWood = new THREE.MeshStandardMaterial({ color: 0x96703f, roughness: 0.85 });
    const terraMat = new THREE.MeshStandardMaterial({ color: 0xb0603c, roughness: 0.8 });
    const bench = new THREE.Group();
    const top = new THREE.Mesh(new THREE.BoxGeometry(1.15, 0.05, 0.42), benchWood);
    top.position.y = 0.72;
    top.castShadow = true;
    bench.add(top);
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        const leg = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.72, 0.05), benchWood);
        leg.position.set(sx * 0.53, 0.36, sz * 0.17);
        bench.add(leg);
      }
    }
    // Two upright pots (one with a seedling) + one lying on its side
    const potGeo = new THREE.CylinderGeometry(0.075, 0.055, 0.11, 10);
    const pot1 = new THREE.Mesh(potGeo, terraMat);
    pot1.position.set(-0.32, 0.8, 0);
    bench.add(pot1);
    const pot2 = new THREE.Mesh(potGeo, terraMat);
    pot2.position.set(-0.1, 0.8, 0.06);
    bench.add(pot2);
    const pot3 = new THREE.Mesh(potGeo, terraMat);
    pot3.rotation.z = Math.PI / 2 - 0.1;
    pot3.position.set(0.3, 0.81, -0.02);
    bench.add(pot3);
    const seedling = new THREE.Mesh(new THREE.SphereGeometry(0.05, 6, 5), leafMatB);
    seedling.position.set(-0.32, 0.9, 0);
    bench.add(seedling);
    // Strawberry berries in the upright pot (opdracht: "all other kind of
    // vegetables"): three ripe berries spilling over the rim, merged into one
    // geometry = 1 draw call.
    {
      const parts = [];
      for (let i = 0; i < 3; i++) {
        const a = i * 2.1 + 0.7;
        const g = new THREE.SphereGeometry(0.022, 6, 5).toNonIndexed();
        g.translate(-0.32 + Math.cos(a) * 0.055, 0.87, Math.sin(a) * 0.055);
        parts.push(g);
      }
      const berries = new THREE.Mesh(
        mergeGeos(parts),
        new THREE.MeshStandardMaterial({ color: 0xc22f2f, roughness: 0.5 })
      );
      bench.add(berries);
    }
    // Lettuce heads (opdracht: "all other kind of vegetables"): one in the
    // empty upright pot, one sitting on the bench top as a just-picked head.
    // Bright yellow-green, squashed spheres with lobes = reads as lettuce.
    const lettuceMat = new THREE.MeshStandardMaterial({ color: 0x8fbf6a, roughness: 0.9 });
    const lettuceHead = (x, y, z, s) => {
      const g = new THREE.Group();
      const core = new THREE.Mesh(new THREE.SphereGeometry(0.07, 8, 6), lettuceMat);
      core.scale.set(1, 0.72, 1);
      g.add(core);
      for (let i = 0; i < 3; i++) {
        const lobe = new THREE.Mesh(new THREE.SphereGeometry(0.045, 6, 5), lettuceMat);
        const a = i * 2.1 + 0.4;
        lobe.position.set(Math.cos(a) * 0.05, 0.02, Math.sin(a) * 0.05);
        lobe.scale.set(1, 0.8, 1);
        g.add(lobe);
      }
      g.position.set(x, y, z);
      g.scale.setScalar(s);
      return g;
    };
    bench.add(lettuceHead(-0.1, 0.88, 0.06, 1));
    bench.add(lettuceHead(0.12, 0.78, -0.1, 0.8));
    bench.position.set(-1.35, 0, -1.62);
    scene.add(bench);
    // A coil of twine on the floor beside the bench
    const twine = new THREE.Mesh(
      new THREE.TorusGeometry(0.13, 0.028, 8, 18),
      new THREE.MeshStandardMaterial({ color: 0xc9b07a, roughness: 0.9 })
    );
    twine.rotation.x = -Math.PI / 2;
    twine.position.set(-0.55, 0.03, -1.45);
    scene.add(twine);
  }

  /* Hanging ivy baskets from the ridge beam (night 2026-12-28): the upper
     interior between the plant tops and the roof was an empty grey band seen
     through the front glass. Three terracotta baskets on short cords fill that
     void with trailing green — and stay above head height (lowest leaf ≈1.95 m,
     the aisle must stay walkable). Pots, cords and leaves each ride in ONE
     InstancedMesh = 3 draw calls. */
  {
    const BASKETS = [-1.0, 0.2, 1.4];
    const POT_Y = 2.5;
    const rnd = mulberry32(2026122802);
    const terra = new THREE.MeshStandardMaterial({ color: 0xb0603c, roughness: 0.8 });
    const cordMat = new THREE.MeshStandardMaterial({ color: 0x8a7a55, roughness: 0.9 });
    const ivyMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.8, side: THREE.DoubleSide });
    const pots = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.115, 0.075, 0.15, 10), terra, BASKETS.length);
    const cords = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.005, 0.005, 1, 4), cordMat, BASKETS.length * 2);
    const LEAVES_PER = 30;
    const ivy = new THREE.InstancedMesh(tomatoLeafGeo, ivyMat, BASKETS.length * LEAVES_PER);
    {
      const m = new THREE.Matrix4();
      const q = new THREE.Quaternion();
      const p = new THREE.Vector3();
      const sc = new THREE.Vector3();
      const eul = new THREE.Euler();
      const col = new THREE.Color();
      let ni = 0;
      let nc = 0;
      BASKETS.forEach((bx, bi) => {
        // pot on the ridge line
        p.set(bx, POT_Y, 0);
        q.identity();
        sc.setScalar(1);
        m.compose(p, q, sc);
        pots.setMatrixAt(bi, m);
        // two cords from the rim up to the ridge beam
        for (const cz of [-0.05, 0.05]) {
          p.set(bx + cz, (RIDGE + POT_Y) / 2, 0);
          sc.set(1, RIDGE - POT_Y, 1);
          m.compose(p, q, sc);
          cords.setMatrixAt(nc++, m);
        }
        // leaf dome spilling over the rim
        for (let i = 0; i < 18; i++) {
          const a = (i / 18) * Math.PI * 2 + rnd() * 0.4;
          const rr = 0.08 + rnd() * 0.07;
          p.set(bx + Math.cos(a) * rr, POT_Y + 0.02 + rnd() * 0.05, Math.sin(a) * rr);
          eul.set(-0.7 - rnd() * 0.5, a, (rnd() - 0.5) * 0.6);
          q.setFromEuler(eul);
          sc.setScalar(0.75 + rnd() * 0.5);
          m.compose(p, q, sc);
          ivy.setMatrixAt(ni, m);
          col.setHSL(0.25 + rnd() * 0.08, 0.45 + rnd() * 0.2, 0.3 + rnd() * 0.14);
          ivy.setColorAt(ni, col);
          ni++;
        }
        // two trailing strands, leaves stepping down and out
        for (let s = 0; s < 2; s++) {
          const a0 = rnd() * Math.PI * 2;
          for (let i = 0; i < 6; i++) {
            const a = a0 + i * 0.5 + rnd() * 0.3;
            const rr = 0.1 + i * 0.012;
            p.set(bx + Math.cos(a) * rr, POT_Y - 0.04 - i * 0.11, Math.sin(a) * rr);
            eul.set(-0.2 - rnd() * 0.3, a, (rnd() - 0.5) * 0.5);
            q.setFromEuler(eul);
            sc.setScalar(0.5 + rnd() * 0.35);
            m.compose(p, q, sc);
            ivy.setMatrixAt(ni, m);
            col.setHSL(0.26 + rnd() * 0.07, 0.45 + rnd() * 0.2, 0.28 + rnd() * 0.14);
            ivy.setColorAt(ni, col);
            ni++;
          }
        }
      });
      pots.instanceMatrix.needsUpdate = true;
      cords.instanceMatrix.needsUpdate = true;
      ivy.count = ni;
      ivy.instanceMatrix.needsUpdate = true;
      if (ivy.instanceColor) ivy.instanceColor.needsUpdate = true;
    }
    scene.add(pots, cords, ivy);
  }

  /* Drip irrigation: a thin black line runs through each bed along the
     soil line, so the pump → hose → beds story is complete — every plant
     gets fed, the way a setup like this is actually wired. */
  const dripMat = new THREE.MeshStandardMaterial({ color: 0x23262b, roughness: 0.7 });
  const BED_SOIL_TOP = 0.2; // bed height — drip lines lie on the soil surface
  for (const [bx, bz] of [[0.6, -1.2], [2.25, -1.15], [2.0, 0.85], [0.6, 0.85]]) {
    const drip = new THREE.Mesh(
      new THREE.TubeGeometry(
        new THREE.CatmullRomCurve3([
          V(bx - 0.4, BED_SOIL_TOP, bz + 0.18),
          V(bx, BED_SOIL_TOP, bz + 0.32),
          V(bx + 0.4, BED_SOIL_TOP, bz + 0.18),
        ]),
        16,
        0.012,
        5
      ),
      dripMat
    );
    drip.castShadow = false; // thin line inside a bed — its shadow never reads; saves 4 shadow-pass draws (fps guard 12-28)
    scene.add(drip);
  }

  // Cabbage/lettuce heads at the bed edges (12-19, opdracht: "all other kind
  // of vegetables ... growing inside"): the beds grew tomatoes only; a tended
  // bed also carries a couple of heads at its corners. Pale yellow-green,
  // squashed spheres, seeded sizes, resting on the soil top.
  {
    const cabbageMatA = new THREE.MeshStandardMaterial({ color: 0xa9c46f, roughness: 0.8, flatShading: true });
    const cabbageMatB = new THREE.MeshStandardMaterial({ color: 0x8fb45e, roughness: 0.8, flatShading: true });
    const rnd = mulberry32(20261221);
    for (const [bx, bz] of [[0.6, -1.2], [2.25, -1.15], [2.0, 0.85], [0.6, 0.85]]) {
      for (const [ox, oz] of [[0.33, 0.33], [-0.33, -0.33]]) {
        const head = new THREE.Mesh(
          new THREE.SphereGeometry(0.09 + rnd() * 0.05, 8, 6),
          rnd() < 0.5 ? cabbageMatA : cabbageMatB
        );
        head.scale.set(1, 0.78, 1);
        head.position.set(bx + ox, BED_SOIL_TOP + 0.055, bz + oz);
        head.castShadow = true;
        scene.add(head);
      }
    }
  }

  /* ------------------------------------------------------------------ */
  /* "Just been working here": wheelbarrow, carrot bed, watering can     */
  /* ------------------------------------------------------------------ */

  const trayMat = new THREE.MeshStandardMaterial({
    color: 0x9fb0a5,
    metalness: 0.55,
    roughness: 0.42,
  });
  const woodMat = new THREE.MeshStandardMaterial({ color: 0x8a6a45, roughness: 0.85 });
  const gripMat = new THREE.MeshStandardMaterial({
    color: 0x39424c,
    metalness: 0.6,
    roughness: 0.6,
  });
  const barrowWheelMat = new THREE.MeshStandardMaterial({ color: 0x22262b, roughness: 0.8 });
  const carrotBodyMat = new THREE.MeshStandardMaterial({ color: 0xe8722a, roughness: 0.6 });
  const carrotTopMat = new THREE.MeshStandardMaterial({ color: 0x7fae4d, roughness: 0.9 });

  // Barrel (wheelbarrow) sits on the grass in front of the right gable
  const barrow = new THREE.Group();
  function tube(a, b, mat, r = 0.02, parent = barrow) {
    const dir = new THREE.Vector3().subVectors(b, a);
    const len = dir.length();
    const m = new THREE.Mesh(new THREE.CylinderGeometry(r, r, len, 7), mat);
    m.position.copy(a).add(b).multiplyScalar(0.5);
    m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize());
    m.castShadow = true;
    parent.add(m);
    return m;
  }
  {
    // Tray: extruded trapezoid, wider at the back (handles) than at the front (wheel)
    function trayShape(f) {
      const s = new THREE.Shape();
      s.moveTo(-0.5 * f, -0.31 * f);
      s.lineTo(0.5 * f, -0.2 * f);
      s.lineTo(0.5 * f, 0.2 * f);
      s.lineTo(-0.5 * f, 0.31 * f);
      s.closePath();
      return s;
    }
    const trayFloor = new THREE.Mesh(
      new THREE.ExtrudeGeometry(trayShape(1), { depth: 0.035, bevelEnabled: false }),
      trayMat
    );
    trayFloor.geometry.rotateX(-Math.PI / 2);
    trayFloor.position.y = 0.36;
    trayFloor.castShadow = true;
    barrow.add(trayFloor);

    // Walls, following the same tapered outline
    const hWall = 0.28;
    const yWall = 0.395 + hWall / 2;
    for (const s of [-1, 1]) {
      const wall = new THREE.Mesh(new THREE.BoxGeometry(1.006, hWall, 0.03), trayMat);
      wall.position.set(0, yWall, s * 0.255);
      wall.rotation.y = s * 0.109;
      wall.castShadow = true;
      barrow.add(wall);
    }
    const backWall = new THREE.Mesh(new THREE.BoxGeometry(0.03, hWall, 0.62), trayMat);
    backWall.position.set(-0.5, yWall, 0);
    backWall.rotation.z = 0.1;
    backWall.castShadow = true;
    const frontWall = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.24, 0.4), trayMat);
    frontWall.position.set(0.5, 0.5, 0);
    frontWall.rotation.z = -0.25;
    frontWall.castShadow = true;
    barrow.add(backWall, frontWall);

      // Fresh soil in the tray
    const traySoil = new THREE.Mesh(
      new THREE.ExtrudeGeometry(trayShape(0.92), { depth: 0.05, bevelEnabled: false }),
      soilMat
    );
    traySoil.geometry.rotateX(-Math.PI / 2);
    traySoil.position.y = 0.4;
    traySoil.receiveShadow = true;
    barrow.add(traySoil);

    // Wheel, hub, fender, axle supports
    const wheel = new THREE.Mesh(new THREE.CylinderGeometry(0.17, 0.17, 0.11, 18), barrowWheelMat);
    wheel.geometry.rotateX(Math.PI / 2);
    wheel.position.set(0.58, 0.17, 0);
    wheel.castShadow = true;
    const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 0.17, 10), gripMat);
    hub.geometry.rotateX(Math.PI / 2);
    hub.position.copy(wheel.position);
    const fender = new THREE.Mesh(new THREE.TorusGeometry(0.21, 0.024, 8, 18, Math.PI), trayMat);
    fender.position.copy(wheel.position);
    fender.castShadow = true;
    barrow.add(wheel, hub, fender);
    tube(V(0.44, 0.37, -0.16), V(0.58, 0.17, -0.09));
    tube(V(0.44, 0.37, 0.16), V(0.58, 0.17, 0.09));

    // Rear legs
    tube(V(-0.46, 0.37, -0.27), V(-0.6, 0.03, -0.34));
    tube(V(-0.46, 0.37, 0.27), V(-0.6, 0.03, 0.34));

    // Handles with rubber grips (low, tucked — parked, not being pushed)
    for (const s of [-1, 1]) {
      const a = V(-0.46, 0.5, s * 0.29);
      const tip = V(-1.0, 0.62, s * 0.34);
      tube(a, tip);
      const grip = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.26, 10), gripMat);
      grip.position.lerpVectors(a, tip, 0.82);
      grip.quaternion.setFromUnitVectors(
        new THREE.Vector3(0, 1, 0),
        new THREE.Vector3().subVectors(tip, a).normalize()
      );
      grip.castShadow = true;
      barrow.add(grip);
    }

    // A harvest pile of carrots left inside, tops up
    for (let i = 0; i < 5; i++) {
      const c = new THREE.Group();
      const root = new THREE.Mesh(new THREE.ConeGeometry(0.034, 0.3, 8), carrotBodyMat);
      root.rotation.x = Math.PI; // tip down
      root.castShadow = true;
      const tuft = new THREE.Group();
      for (let k = 0; k < 4; k++) {
        const blade = new THREE.Mesh(new THREE.ConeGeometry(0.015, 0.15, 4), carrotTopMat);
        blade.geometry.translate(0, 0.075, 0);
        blade.rotation.x = (Math.random() - 0.5) * 0.9;
        blade.rotation.y = k * 0.9 + Math.random() * 0.5;
        tuft.add(blade);
      }
      tuft.position.y = 0.16;
      c.add(root, tuft);
      c.rotation.set(
        Math.PI / 2 + (Math.random() - 0.5) * 0.35,
        Math.random() * Math.PI * 2,
        (Math.random() - 0.5) * 0.3
      );
      c.position.set(-0.3 + Math.random() * 0.35, 0.48, (Math.random() - 0.5) * 0.28);
      barrow.add(c);
    }
  }
  barrow.position.set(1.35, 0, 2.55); // wheel nose toward the door; moved in so the nose/wheel stay inside the 1280x780 frame
  barrow.rotation.y = -2.45; // parked at an angle, as if just left mid-work
  barrow.scale.setScalar(0.72); // hand-cart sized; keeps the long handles in frame (was 0.8, nose clipped at the bottom edge)
  scene.add(barrow);

  // Three pulled carrots set down on the grass beside the barrow (12-19):
  // the tray holds five; these three are mid-work, lying where someone
  // dropped them. Seeded, on the ground, right of the barrow — kept clear
  // of the door strip and the frame's bottom-right cut zone (z <= 2.62).
  // Helper shared with the bed-side drop below (12-27 night, plan 1).
  function lyingCarrot(x, z, ry, rnd) {
    const c = new THREE.Group();
    const root = new THREE.Mesh(new THREE.ConeGeometry(0.032, 0.26, 8), carrotBodyMat);
    root.rotation.z = Math.PI / 2; // lying on its side
    root.castShadow = true;
    const tuft = new THREE.Group();
    for (let k = 0; k < 3; k++) {
      const blade = new THREE.Mesh(new THREE.ConeGeometry(0.013, 0.13, 4), carrotTopMat);
      blade.geometry.translate(0, 0.065, 0);
      blade.rotation.x = (rnd() - 0.5) * 0.8;
      blade.rotation.y = k * 1.1 + rnd() * 0.5;
      tuft.add(blade);
    }
    tuft.position.x = 0.14; // at the thick end
    tuft.rotation.z = -Math.PI / 2 + (rnd() - 0.5) * 0.4; // tuft lies down, not up
    c.add(root, tuft);
    c.rotation.y = ry;
    c.position.set(x, 0.035, z);
    scene.add(c);
  }
  {
    const rnd = mulberry32(20261220);
    const lying = [
      [2.02, 2.32, -2.2],
      [2.3, 2.48, -2.6],
      [2.06, 2.62, -2.0],
    ];
    for (const [x, z, ry] of lying) lyingCarrot(x, z, ry, rnd);
  }
  // 12-27 night (plan 1): three more pulled carrots lying on the ground in
  // front of the carrot bed, as if pulled and set down mid-work. Own seed;
  // the cFeather grass exclusion (-2.3, 2.4, 1.05) keeps this strip free of
  // grass blades, so the roots lie on bare ground like the barrow-side three.
  {
    const rnd = mulberry32(2026122801);
    const lying = [
      [-2.78, 2.98, 0.5],
      [-2.34, 3.12, 0.9],
      [-1.92, 2.88, 0.2],
    ];
    for (const [x, z, ry] of lying) lyingCarrot(x, z, ry, rnd);
  }

  // Carrot bed: a small raised planter laid out in tidy rows, left of the door
  const carrotBed = new THREE.Group();
  {
    const plankM = (w, d, x, z) => {
      const p = new THREE.Mesh(new THREE.BoxGeometry(w, 0.15, d), woodMat);
      p.position.set(x, 0.075, z);
      p.castShadow = true;
      p.receiveShadow = true;
      carrotBed.add(p);
    };
    plankM(1.3, 0.07, 0, -0.34);
    plankM(1.3, 0.07, 0, 0.34);
    plankM(0.07, 0.61, -0.615, 0);
    plankM(0.07, 0.61, 0.615, 0);
    const bedSoil = new THREE.Mesh(new THREE.BoxGeometry(1.16, 0.06, 0.61), soilMat);
    bedSoil.position.y = 0.14;
    bedSoil.receiveShadow = true;
    carrotBed.add(bedSoil);

    // Two rows of feathery carrot tops (instanced: one draw call)
    const bladeGeo = new THREE.ConeGeometry(0.016, 0.16, 4);
    bladeGeo.translate(0, 0.08, 0);
    bladeGeo.scale(1, 1, 0.5);
    const ROWS = 2, COLS = 6, BLADES = 4;
    const tops = new THREE.InstancedMesh(bladeGeo, carrotTopMat, ROWS * COLS * BLADES);
    {
      const m = new THREE.Matrix4();
      const q = new THREE.Quaternion();
      const p = new THREE.Vector3();
      const sc = new THREE.Vector3();
      const col = new THREE.Color();
      const eul = new THREE.Euler();
      let n = 0;
      for (let r = 0; r < ROWS; r++) {
        for (let ci = 0; ci < COLS; ci++) {
          const tx = -0.45 + ci * 0.18 + (Math.random() - 0.5) * 0.04;
          const tz = (r === 0 ? -0.16 : 0.16) + (Math.random() - 0.5) * 0.05;
          const baseS = 0.85 + Math.random() * 0.4;
          for (let b = 0; b < BLADES; b++) {
            eul.set(
              (Math.random() - 0.5) * 0.5,
              Math.random() * Math.PI * 2,
              (Math.random() - 0.5) * 0.5
            );
            q.setFromEuler(eul);
            p.set(tx + (Math.random() - 0.5) * 0.03, 0.15, tz + (Math.random() - 0.5) * 0.03);
            sc.setScalar(baseS * (0.8 + Math.random() * 0.5));
            m.compose(p, q, sc);
            tops.setMatrixAt(n, m);
            col.setHSL(0.25 + Math.random() * 0.06, 0.55, 0.38 + Math.random() * 0.15);
            tops.setColorAt(n, col);
            n++;
          }
        }
      }
      tops.count = n;
      tops.instanceMatrix.needsUpdate = true;
      if (tops.instanceColor) tops.instanceColor.needsUpdate = true;
    }
    tops.castShadow = true;
    carrotBed.add(tops);

    // A few roots still showing at the surface
    for (let i = 0; i < 4; i++) {
      const peek = new THREE.Mesh(new THREE.ConeGeometry(0.03, 0.1, 7), carrotBodyMat);
      peek.rotation.x = Math.PI;
      peek.position.set(
        -0.4 + Math.random() * 0.8,
        0.17,
        (Math.random() < 0.5 ? -0.16 : 0.16) + (Math.random() - 0.5) * 0.06
      );
      carrotBed.add(peek);
    }

    // 12-26 (architect plan 2): three hero carrot shoulders on the camera-side
    // row — a bigger orange cone + leaf sprout so the bed reads as carrots, not
    // only as a green clump. Seeded own rng; the global Math.random stream stays
    // untouched so grass/flower/tree placement does not shift.
    {
      const heroRnd = mulberry32(2026122602);
      for (const tx of [-0.4, -0.08, 0.26]) {
        const shoulder = new THREE.Mesh(new THREE.ConeGeometry(0.05, 0.13, 7), carrotBodyMat);
        shoulder.rotation.x = Math.PI; // tip down, into the soil
        shoulder.position.set(
          tx + (heroRnd() - 0.5) * 0.05,
          0.2 + heroRnd() * 0.02,
          0.16 + (heroRnd() - 0.5) * 0.04
        );
        shoulder.castShadow = true;
        const sprout = new THREE.Mesh(new THREE.ConeGeometry(0.022, 0.12, 4), carrotTopMat);
        sprout.position.set(shoulder.position.x, 0.3, shoulder.position.z);
        sprout.rotation.set((heroRnd() - 0.5) * 0.4, 0, (heroRnd() - 0.5) * 0.4);
        carrotBed.add(shoulder, sprout);
      }
    }

    // A hand trowel resting on the soil — work stopped a moment ago
    const trowel = new THREE.Group();
    const tHandle = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.015, 0.22, 8), woodMat);
    tHandle.castShadow = true;
    const tBlade = new THREE.Mesh(new THREE.ConeGeometry(0.05, 0.13, 10), gridMat);
    tBlade.scale.set(1, 1, 0.4);
    tBlade.position.y = -0.16;
    tBlade.rotation.x = Math.PI;
    tHandle.position.y = 0.02;
    trowel.add(tHandle, tBlade);
    trowel.position.set(0.32, 0.21, 0.14);
    trowel.rotation.set(1.35, -0.6, 0);
    carrotBed.add(trowel);
  }
  carrotBed.position.set(-2.1, 0, 2.3); // 12-27 night (plan 4): nudged toward center for mobile framing
  carrotBed.rotation.y = 0.35;
  scene.add(carrotBed);

  /* Harvest crate beside the wheelbarrow (night 2026-12-28): the barrow already
     carries a load of pulled carrots; a slatted crate of just-picked tomatoes
     next to it pushes the "someone was just working here" beat one step
     further. All slats + posts ride in ONE InstancedMesh, the fruit in another
     = 2 draw calls total (same budget rule as the treeline/grass). */
  const harvestCrate = new THREE.Group();
  {
    const W = 0.56, D = 0.4, H = 0.3;
    const slatGeo = new THREE.BoxGeometry(1, 1, 1);
    const slats = new THREE.InstancedMesh(slatGeo, woodMat, 13);
    {
      const m = new THREE.Matrix4();
      const q = new THREE.Quaternion();
      const p = new THREE.Vector3();
      const sc = new THREE.Vector3();
      let n = 0;
      const put = (x, y, z, sx, sy, sz) => {
        p.set(x, y, z);
        sc.set(sx, sy, sz);
        m.compose(p, q, sc);
        slats.setMatrixAt(n++, m);
      };
      // four corner posts
      for (const sx of [-1, 1])
        for (const sz of [-1, 1])
          put(sx * (W / 2 - 0.025), H / 2, sz * (D / 2 - 0.025), 0.05, H, 0.05);
      // two horizontal slats per side, gaps between (a real slatted crate)
      for (const y of [0.1, 0.22]) {
        put(0, y, -D / 2, W, 0.055, 0.03);
        put(0, y, D / 2, W, 0.055, 0.03);
        put(-W / 2, y, 0, 0.03, 0.055, D);
        put(W / 2, y, 0, 0.03, 0.055, D);
      }
      put(0, 0.03, 0, W, 0.04, D); // bottom board
      slats.count = n;
      slats.instanceMatrix.needsUpdate = true;
    }
    // no castShadow: the contact-shadow blob grounds the crate; saves a shadow-pass draw (fps guard)
    harvestCrate.add(slats);

    // Just-picked fruit: a loose mound of red/orange with one or two green
    // still ripening; per-instance colour jitter so no two read identical.
    const fruitGeo = new THREE.SphereGeometry(0.06, 8, 6);
    fruitGeo.scale(1, 0.86, 1);
    const fruitMat = new THREE.MeshStandardMaterial({ roughness: 0.42 });
    const fruit = new THREE.InstancedMesh(fruitGeo, fruitMat, 13);
    {
      const m = new THREE.Matrix4();
      const q = new THREE.Quaternion();
      const p = new THREE.Vector3();
      const sc = new THREE.Vector3(1, 1, 1);
      const col = new THREE.Color();
      const rnd = mulberry32(20261228);
      let n = 0;
      for (let i = 0; i < 10; i++) {
        const a = rnd() * Math.PI * 2;
        const rr = rnd() * 0.16;
        p.set(Math.cos(a) * rr, H - 0.03 + rnd() * 0.03, Math.sin(a) * rr * 0.7);
        m.compose(p, q, sc);
        fruit.setMatrixAt(n, m);
        col.setHSL(rnd() < 0.8 ? rnd() * 0.03 : 0.08 + rnd() * 0.04, 0.75, 0.42 + rnd() * 0.1);
        fruit.setColorAt(n, col);
        n++;
      }
      // three dropped tomatoes on the grass beside the crate (12-28): the
      // harvest does not land perfectly; same mesh, same draw call.
      const drops = [[0.5, 0.12], [0.62, -0.08], [0.4, 0.34]];
      for (const [dx, dz] of drops) {
        p.set(dx + (rnd() - 0.5) * 0.06, 0.05, dz + (rnd() - 0.5) * 0.06);
        m.compose(p, q, sc);
        fruit.setMatrixAt(n, m);
        col.setHSL(rnd() * 0.03, 0.75, 0.4 + rnd() * 0.1);
        fruit.setColorAt(n, col);
        n++;
      }
      fruit.instanceMatrix.needsUpdate = true;
      if (fruit.instanceColor) fruit.instanceColor.needsUpdate = true;
    }
    harvestCrate.add(fruit);
  }
  harvestCrate.position.set(2.45, 0, 2.35);
  harvestCrate.rotation.y = -0.35;
  scene.add(harvestCrate);

  /* Lettuce bed inside, front-left: the opdracht asks for "tomatoes, plus all
     other kind of vegetables ... growing inside" — with only tomatoes the
     interior was a one-crop row. The free floor strip on the left (x -3..-1)
     takes a tidy raised bed of loose-leaf lettuce: clear of the central aisle,
     the stone path, the controller and the conduit. Seeded like every other
     bed (mulberry32); all 72 leaves ride in one InstancedMesh = 1 draw call. */
  const lettuceBed = new THREE.Group();
  {
    // Planks + soil, same construction as the carrot bed outside
    const plank = (w, d, x, z) => {
      const p = new THREE.Mesh(new THREE.BoxGeometry(w, 0.15, d), woodMat);
      p.position.set(x, 0.075, z);
      p.castShadow = true;
      p.receiveShadow = true;
      lettuceBed.add(p);
    };
    plank(1.3, 0.07, 0, -0.315);
    plank(1.3, 0.07, 0, 0.315);
    plank(0.07, 0.56, -0.615, 0);
    plank(0.07, 0.56, 0.615, 0);
    const bedSoil = new THREE.Mesh(new THREE.BoxGeometry(1.16, 0.06, 0.56), soilMat);
    bedSoil.position.y = 0.14;
    bedSoil.receiveShadow = true;
    lettuceBed.add(bedSoil);

    // Loose-leaf lettuce: 2 rows x 4 heads, each a ring of flattened leaves
    // around a brighter heart. Per-instance colour + seeded jitter, so no two
    // heads are clones (the same habit as the tomato beds).
    const rnd = mulberry32(20261213);
    const leafGeo = new THREE.SphereGeometry(1, 8, 6);
    const leafMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.7 });
    const ROWS = [-0.16, 0.16];
    const COLS = [-0.45, -0.15, 0.15, 0.45];
    const LEAVES = 8;
    const heads = new THREE.InstancedMesh(leafGeo, leafMat, ROWS.length * COLS.length * (LEAVES + 1));
    {
      const m = new THREE.Matrix4();
      const q = new THREE.Quaternion();
      const p = new THREE.Vector3();
      const sc = new THREE.Vector3();
      const col = new THREE.Color();
      const eul = new THREE.Euler();
      let n = 0;
      for (const tz of ROWS) {
        for (const tx of COLS) {
          const cx = tx + (rnd() - 0.5) * 0.04;
          const cz = tz + (rnd() - 0.5) * 0.05;
          // Heart: the bright, compact centre of the head
          eul.set(0, rnd() * Math.PI * 2, 0);
          q.setFromEuler(eul);
          p.set(cx, 0.2 + rnd() * 0.015, cz);
          sc.set(0.05 + rnd() * 0.012, 0.042 + rnd() * 0.012, 0.05 + rnd() * 0.012);
          m.compose(p, q, sc);
          heads.setMatrixAt(n, m);
          col.setHSL(0.24 + rnd() * 0.04, 0.52, 0.46 + rnd() * 0.08);
          heads.setColorAt(n, col);
          n++;
          // Ring of loose outer leaves, arcing up and out over the rim
          for (let i = 0; i < LEAVES; i++) {
            const a = (i / LEAVES) * Math.PI * 2 + rnd() * 0.5;
            const rr = 0.075 + rnd() * 0.035;
            eul.set((rnd() - 0.5) * 0.55, a + (rnd() - 0.5) * 0.4, (rnd() - 0.5) * 0.55);
            q.setFromEuler(eul);
            p.set(cx + Math.cos(a) * rr, 0.175 + rnd() * 0.03, cz + Math.sin(a) * rr * 0.85);
            sc.set(0.05 + rnd() * 0.02, 0.018 + rnd() * 0.01, 0.07 + rnd() * 0.03);
            m.compose(p, q, sc);
            heads.setMatrixAt(n, m);
            col.setHSL(0.26 + rnd() * 0.07, 0.48 + rnd() * 0.18, 0.26 + rnd() * 0.16);
            heads.setColorAt(n, col);
            n++;
          }
        }
      }
      heads.count = n;
      heads.instanceMatrix.needsUpdate = true;
      if (heads.instanceColor) heads.instanceColor.needsUpdate = true;
    }
    heads.castShadow = true;
    lettuceBed.add(heads);
  }
  lettuceBed.position.set(-1.9, 0, 1.0);
  scene.add(lettuceBed);

  // Watering can by the door step, spout aimed at the beds inside
  const wateringCan = new THREE.Group();
  {
    const canMat = new THREE.MeshStandardMaterial({
      color: 0xb8c4bc,
      metalness: 0.65,
      roughness: 0.35,
    });
    const body = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.125, 0.26, 14), canMat);
    body.position.y = 0.13;
    body.castShadow = true;
    wateringCan.add(body);
    // Spout: tube up the side, rose head exactly at its tip, aligned with it
    const spoutFrom = V(0.08, 0.1, 0);
    const spoutTo = V(0.26, 0.27, 0);
    tube(spoutFrom, spoutTo, canMat, 0.024, wateringCan);
    const spoutDir = new THREE.Vector3().subVectors(spoutTo, spoutFrom).normalize();
    const rose = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.045, 0.04, 14), canMat);
    rose.position.copy(spoutTo).addScaledVector(spoutDir, 0.02);
    rose.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), spoutDir);
    rose.castShadow = true;
    wateringCan.add(rose);
    // Top handle: semicircle arching over the body
    const handle = new THREE.Mesh(new THREE.TorusGeometry(0.075, 0.014, 6, 14, Math.PI), canMat);
    handle.position.y = 0.26;
    handle.castShadow = true;
    wateringCan.add(handle);
  }
  // Moved out of the tank's new footprint (the tank now stands here):
  // the can sits between the tank and the door, still in the work zone.
  wateringCan.position.set(-0.3, 0, 2.4);
  wateringCan.rotation.y = -0.3;
  scene.add(wateringCan);

  /* Interior stepping-stone path, laid on the packed-earth floor: door
     step → down the left-centre aisle → on to the back row. The route clears
     every bed (the old straight line ran through the front-left bed's corner).
     The IBC tank now stands OUTSIDE the front wall (opdracht), so the path no
     longer runs between tank and bed; the hose + conduit make the same trip as
     a walker: over the doorstep, through the open doorway. */
  const stoneGeo = new THREE.CylinderGeometry(0.2, 0.21, 0.04, 9);
  const stoneMat = new THREE.MeshStandardMaterial({ color: 0x8d8a80, roughness: 0.9 });
  // Per-stone colour jitter (night 2026-12-20): real stepping stones are never
  // one uniform grey. Tiny HSL jitter per stone; seeded own rng so the global
  // Math.random stream (ground/trees/clouds) stays untouched.
  const stoneJit = mulberry32(20261221);
  const jitterStoneMat = (base) => {
    const m = base.clone();
    m.color.offsetHSL((stoneJit() - 0.5) * 0.02, (stoneJit() - 0.5) * 0.08, (stoneJit() - 0.5) * 0.08);
    return m;
  };
  const pathPts = [
    [1.05, 1.85],
    [0.55, 1.6],
    [-0.05, 1.4],
    [-0.4, 1.05],
    [-0.52, 0.72],
    [-0.55, 0.42],
    [-0.45, 0.08],
    [-0.3, -0.32],
  ];
  for (const [px, pz] of pathPts) {
    const st = new THREE.Mesh(stoneGeo, jitterStoneMat(stoneMat));
    st.position.set(px, 0.02, pz); // flat on the packed-earth floor
    st.rotation.y = Math.random() * Math.PI;
    st.scale.set(0.85 + Math.random() * 0.3, 1, 0.7 + Math.random() * 0.3);
    st.castShadow = true;
    st.receiveShadow = true;
    scene.add(st);
  }
  // Densifying stones (night 2026-12-20, architect plan item 1): the 8-stone
  // arch read as loose blobs at mid distance; these close the gaps so
  // door→aisle→back row reads as one deliberate stepping-stone route. Own
  // seeded rng so the global Math.random stream (ground/trees/clouds) is not
  // perturbed. All sit on the free centre-aisle strip, >0.2 m clear of every
  // bed footprint (front-left bed x 0.195..1.005, z 0.445..1.255).
  const densRnd = mulberry32(20261220);
  for (const [px, pz] of [
    [0.25, 1.5], // door→aisle, on the open strip in front of the left bed
    [-0.25, 1.25],
    [-0.54, 0.57],
    [-0.4, -0.12],
  ]) {
    const st = new THREE.Mesh(stoneGeo, jitterStoneMat(stoneMat));
    st.position.set(px, 0.02, pz);
    st.rotation.y = densRnd() * Math.PI;
    st.scale.set(0.7 + densRnd() * 0.25, 1, 0.6 + densRnd() * 0.25);
    st.castShadow = true;
    st.receiveShadow = true;
    scene.add(st);
  }
  // Two larger "landing stones" right inside the doorway (architect plan
  // item 3, 12-11): they anchor the door→aisle route as stepping stones
  // after the threshold. The plan proposed (1.0,1.5) and (0.7,1.0), but
  // (0.7,1.0) sits inside the front-left tomato bed's footprint
  // (x 0.195..1.005, z 0.445..1.255) — so the pair is shifted to clear
  // it: (1.35,1.5) and (0.85,1.62), both safely on the bare floor strip
  // between the bed's front edge and the front wall.
  const bigStoneGeo = new THREE.CylinderGeometry(0.3, 0.32, 0.05, 9);
  for (const [px, pz, ry] of [
    [1.35, 1.5, 0.4],
    [0.85, 1.62, 1.1],
  ]) {
    const st = new THREE.Mesh(bigStoneGeo, jitterStoneMat(stoneMat));
    st.position.set(px, 0.025, pz);
    st.rotation.y = ry;
    st.scale.set(1, 1, 0.85);
    st.castShadow = true;
    st.receiveShadow = true;
    scene.add(st);
  }

  // 12-23 (architect plan 5): a few fallen leaves on the interior path —
  // naturalisme: somebody walks through here. Seeded own rng; the fallen
  // blades reuse the serrated tomato-leaf geometry with duller colours,
  // flat on the packed-earth floor (blade geo is flat in XZ already).
  {
    const leafRnd = mulberry32(2026122301);
    const fallenMats = [
      new THREE.MeshStandardMaterial({ color: 0x77803c, roughness: 0.9, side: THREE.DoubleSide }),
      new THREE.MeshStandardMaterial({ color: 0x8a6a3a, roughness: 0.9, side: THREE.DoubleSide }),
    ];
    for (const [x, z] of [
      [0.02, 1.38], // aisle, between door stones and left-bed strip
      [-0.45, 0.3], // aisle mid, next to a stepping stone
      [0.7, 1.7], // doorway strip, as if trodden in from outside
    ]) {
      const lf = new THREE.Mesh(tomatoLeafGeo, fallenMats[(leafRnd() * 2) | 0]);
      lf.position.set(x, 0.012, z);
      lf.rotation.y = leafRnd() * Math.PI * 2;
      lf.scale.setScalar(0.9 + leafRnd() * 0.35);
      scene.add(lf);
    }
  }

  // 12-23 (round 4): two fallen blades on the outdoor doorway strip — the
  // trail already reads door→kar→wortelbak; a trodden-in leaf makes it feel
  // used. Seeded own rng; flat on the worn-earth band (y above the decal).
  {
    const outLeafRnd = mulberry32(2026122302);
    const outLeafMats = [
      new THREE.MeshStandardMaterial({ color: 0x77803c, roughness: 0.9, side: THREE.DoubleSide }),
      new THREE.MeshStandardMaterial({ color: 0x8a6a3a, roughness: 0.9, side: THREE.DoubleSide }),
    ];
    for (const [x, z] of [
      [0.42, 2.42],
      [-0.18, 2.68],
      // 12-26 (plan item 4): two more trodden-in blades near the barrow,
      // inside the grass-exclusion feather so they sit on bare earth and read.
      [1.62, 2.95],
      [2.12, 2.92],
      // 12-27 night (plan 1): two blades by the freshly pulled carrots in
      // front of the carrot bed — same feathered exclusion keeps them on
      // bare earth, reinforcing "someone was just working here".
      [-2.5, 2.72],
      [-1.72, 3.0],
    ]) {
      const lf = new THREE.Mesh(tomatoLeafGeo, outLeafMats[(outLeafRnd() * 2) | 0]);
      lf.position.set(x, 0.022, z);
      lf.rotation.y = outLeafRnd() * Math.PI * 2;
      lf.scale.setScalar(0.85 + outLeafRnd() * 0.3);
      scene.add(lf);
    }
  }

  /* Exterior trail (architect plan items 1+3, 12-17): the 12-16 attempt put
     four stones right in front of the doorway and they read as cut-off blobs
     at the frame's bottom edge. Two attempts tonight confirmed the constraint:
     the camera sits off-centre (lookTarget x=-0.35), so on the right of frame
     the bottom edge cuts the ground at z<2.2 — any flat stone at x>1.5 is
     half out of frame, and the left of the tank is sealed by tank+carrot bed.
     The only ground strip that reads fully is the doorway gap between can and
     step. So the "trail" is one honest stepping stone there (plan item 1's
     r≈0.6-0.9-from-hinge is already covered indoors by the landing stones +
     interior path); the outdoor bed→door link is documented in NOTES as
     physically impossible inside the frame, not forgotten. Seeded rng. */
  const extStoneGeo = new THREE.CylinderGeometry(0.26, 0.28, 0.035, 9);
  // 12-22 (plan 2): lichter grijs so the stepping stones read as a route at
  // desktop distance, not as faint patches on the earth (architect: "lichter
  // grijs, grotere diameter").
  const extStoneMat = new THREE.MeshStandardMaterial({
    color: 0xb3aea3,
    roughness: 0.95,
  });
  const extRnd = mulberry32(20261217);
  for (const [px, pz, s] of [
    [0.1, 2.25, 1.05], // doorway stepping stone, can↔step gap: fully in frame
    [0.12, 2.6, 1.1], // trail-tunnel: second stone, tighter route
    [-3.45, 2.62, 1.0], // 12-22 round 3: connector front-band↔left-diagonal
    // (a third stone at z≈2.9 was tried and dropped: it touches the bottom
    //  frame edge — the 12-16 failure mode; two stones read as a route)
  ]) {
    const st = new THREE.Mesh(extStoneGeo, jitterStoneMat(extStoneMat));
    st.position.set(px, 0.018, pz);
    st.rotation.y = extRnd() * Math.PI;
    st.scale.set(s, 1, s * (0.75 + extRnd() * 0.3));
    st.castShadow = true;
    st.receiveShadow = true;
    scene.add(st);
  }

  // Worn-earth trail decal (plan item 3, 12-17): the stone trail can't live
  // on the right of frame (the bottom edge cuts the ground at z<2.2 there), so
  // the door → wheelbarrow → carrot-bed link reads as a worn-earth band on the
  // ground instead. Ground texture never "clips" as a blob — it just continues
  // out of frame like the ground does. Soft radial blobs, seeded; transparent
  // standard material so it catches the same light as the ground plane.
  const trailC = document.createElement("canvas");
  trailC.width = 256;
  trailC.height = 64;
  const tc = trailC.getContext("2d");
  const trnd = mulberry32(97531);
  for (let i = 0; i < 34; i++) {
    const x = 6 + trnd() * 244;
    const y = 26 + trnd() * 12;
    const rx = 22 + trnd() * 30;
    const ry = 6 + trnd() * 6;
    const g = tc.createRadialGradient(x, y, 0, x, y, rx);
    // 12-18 (plan 4): stronger core alpha so the band also reads on the
    // far-away mobile framing (camera pulls back to ~19 on narrow screens).
    // 12-22 (plan 2): core harder + darker so the worn band keeps contrast
    // against the #6f6a4f earth at a glance (architect: Δ≈3/255 was unreadable).
    g.addColorStop(0, "rgba(44,33,21,1)");
    g.addColorStop(0.7, "rgba(52,40,28,0.75)");
    g.addColorStop(1, "rgba(52,40,28,0)");
    tc.save();
    tc.translate(x, y);
    tc.scale(1, ry / rx);
    tc.translate(-x, -y);
    tc.fillStyle = g;
    tc.fillRect(x - rx, y - rx, rx * 2, rx * 2);
    tc.restore();
  }
  const trailTex = new THREE.CanvasTexture(trailC);
  trailTex.colorSpace = THREE.SRGBColorSpace;
  const trailMat = new THREE.MeshStandardMaterial({
    map: trailTex,
    transparent: true,
    roughness: 1,
    depthWrite: false,
  });
  const trailMesh = new THREE.Mesh(new THREE.PlaneGeometry(7.5, 1.6), trailMat);
  trailMesh.rotation.x = -Math.PI / 2;
  trailMesh.position.set(0, 0.012, 2.45);
  trailMesh.receiveShadow = true;
  scene.add(trailMesh);

  // Diagonal left spur (architect plan 1, 12-21, round 6): the wall-parallel
  // strip collapses to a few px (view-parallel); this one crosses the view —
  // from the front-left corner out to the left of frame, like the route someone
  // took to the garden. Same worn-earth texture, rotated flat + yawed.
  const leftSpur = new THREE.Mesh(new THREE.PlaneGeometry(3.4, 1.4), trailMat);
  leftSpur.rotation.order = "YXZ";
  leftSpur.rotation.y = -2.42;
  leftSpur.rotation.x = -Math.PI / 2;
  leftSpur.position.set(-5.03, 0.012, 3.57);
  leftSpur.receiveShadow = true;
  scene.add(leftSpur);

  // Three stepping stones along the left spur (round 7): break the straight
  // worn band into a route, same trick as the doorway stones. Seeded; the left
  // ground is never cut by the bottom frame edge (only the right is), so these
  // are safe where the 12-16 right-side stones failed.
  for (let i = 0; i < 3; i++) {
    const st = new THREE.Mesh(extStoneGeo, jitterStoneMat(extStoneMat));
    st.position.set(-4.3 - i * 0.7, 0.018, 2.85 + i * 0.6);
    st.rotation.y = extRnd() * Math.PI;
    st.scale.set(0.8, 1, 0.8 * (0.75 + extRnd() * 0.3));
    st.castShadow = true;
    st.receiveShadow = true;
    scene.add(st);
  }

  /* ------------------------------------------------------------------ */
  /* Grapevines outside (front wall, above the eaves)                   */
  /* ------------------------------------------------------------------ */

  const grapeMat = new THREE.MeshStandardMaterial({
    color: 0x6a3d78,
    roughness: 0.5,
    emissive: 0x0,
    emissiveIntensity: 0,
  });
  const grapeGeo = new THREE.SphereGeometry(0.05, 8, 6);

  // Seeded per cluster (architect plan item 4, 12-11): the plan assumed
  // Math.random berry positions; the code actually used a fixed golden-angle
  // spiral (a = i * 2.4), so every cluster was an identical clone. Now each
  // cluster gets its own mulberry32 seed (like the tomato beds): berry count,
  // angle, radius and drop vary per cluster, yet stay identical across loads.
  function grapeCluster(parent, pos, seed = 1) {
    const rnd = mulberry32(seed * 2654435761);
    const cluster = new THREE.Group();
    const n = 9 + Math.floor(rnd() * 4); // 9–12 berries per bunch
    for (let i = 0; i < n; i++) {
      const g = i / n;
      const berry = new THREE.Mesh(grapeGeo, grapeMat);
      const a = i * 2.4 + rnd() * 0.9;
      const r = 0.055 * (0.8 + rnd() * 0.5) * (1 - g * 0.6);
      berry.position.set(Math.cos(a) * r, -g * 0.22 - rnd() * 0.02, Math.sin(a) * r);
      berry.castShadow = true;
      cluster.add(berry);
    }
    cluster.position.copy(pos);
    parent.add(cluster);
    sway(cluster, "z", 0.1, 1.4, pos.x * 5);
    return cluster;
  }

  const vineMat = new THREE.MeshStandardMaterial({ color: 0x4a6b34, roughness: 0.9 });
  const vineCurve = new THREE.CatmullRomCurve3(
    [
      V(-hw + 0.05, EAVE + 0.08, hd + 0.05),
      V(-hw + 0.8, EAVE + 0.22, hd + 0.06),
      V(-1.5, EAVE + 0.06, hd + 0.05),
      V(-0.4, EAVE + 0.26, hd + 0.06),
      V(0.8, EAVE + 0.1, hd + 0.05),
      V(1.9, EAVE + 0.3, hd + 0.06),
      V(hw - 0.05, EAVE + 0.12, hd + 0.05),
    ],
    false,
    "catmullrom",
    0.3
  );
  const vine = new THREE.Mesh(new THREE.TubeGeometry(vineCurve, 48, 0.028, 6), vineMat);
  vine.castShadow = true;
  scene.add(vine);
  // Training wire along the front vine (12-12 child-review: the vine garland
  // read as floating with no visible support along its span). A thin dark wire
  // just below the vine — what a real trellis has; the side vines ride the
  // mid rail, which is their support.
  const wireCurve = new THREE.CatmullRomCurve3(
    vineCurve.points.map((p) => V(p.x, p.y - 0.055, p.z + 0.012)),
    false,
    "catmullrom",
    0.3
  );
  const wire = new THREE.Mesh(
    new THREE.TubeGeometry(wireCurve, 48, 0.007, 5),
    new THREE.MeshStandardMaterial({ color: 0x3a4046, metalness: 0.8, roughness: 0.4 })
  );
  wire.castShadow = true;
  scene.add(wire);

  for (let i = 0; i < 16; i++) {
    const t = (i + 0.5) / 16;
    const p = vineCurve.getPoint(t);
    const leaf = new THREE.Mesh(leafGeo, i % 2 ? leafMatA : leafMatB);
    leaf.position.copy(p).add(V(0, 0.1, (i % 3 === 0 ? -1 : 1) * 0.06));
    leaf.rotation.set(0.5, t * 9, 0.3);
    leaf.scale.setScalar(0.55 + (i % 4) * 0.1);
    leaf.castShadow = true;
    scene.add(leaf);
    sway(leaf, "z", 0.12, 1.6, i);
  }
  grapeCluster(scene, vineCurve.getPoint(0.16).add(V(0, -0.05, 0)), 101);
  grapeCluster(scene, vineCurve.getPoint(0.3).add(V(0, -0.05, 0)), 102);
  grapeCluster(scene, vineCurve.getPoint(0.42).add(V(0, -0.05, 0)), 103);
  grapeCluster(scene, vineCurve.getPoint(0.9).add(V(0, -0.05, 0)), 104);

  // Side gable vines: the same vine runs along each gable's mid rail, with
  // clusters drooping over the glass — the structure reads as well-tended
  for (const gx of [-hw, hw]) {
    const sideCurve = new THREE.CatmullRomCurve3(
      [
        V(gx + (gx < 0 ? 0.05 : -0.05), 1.02, -hd + 0.1),
        V(gx + (gx < 0 ? 0.06 : -0.06), 1.2, -hd / 2),
        V(gx + (gx < 0 ? 0.05 : -0.05), 1.05, 0),
        V(gx + (gx < 0 ? 0.06 : -0.06), 1.24, hd / 2),
        V(gx + (gx < 0 ? 0.05 : -0.05), 1.04, hd - 0.1),
      ],
      false,
      "catmullrom",
      0.35
    );
    const sv = new THREE.Mesh(new THREE.TubeGeometry(sideCurve, 32, 0.024, 6), vineMat);
    sv.castShadow = true;
    scene.add(sv);
    for (let i = 0; i < 7; i++) {
      const t = (i + 0.5) / 7;
      const p = sideCurve.getPoint(t);
      const leaf = new THREE.Mesh(leafGeo, i % 2 ? leafMatA : leafMatB);
      leaf.position.copy(p).add(V(0, 0.08, (i % 2 ? 0.05 : -0.05)));
      leaf.rotation.set(0.4, t * 7, 0.25);
      leaf.scale.setScalar(0.5 + (i % 3) * 0.09);
      leaf.castShadow = true;
      scene.add(leaf);
      sway(leaf, "z", 0.11, 1.5, i + gx);
    }
    grapeCluster(scene, sideCurve.getPoint(0.28).add(V(0, -0.05, 0)), gx < 0 ? 201 : 211);
    grapeCluster(scene, sideCurve.getPoint(0.7).add(V(0, -0.05, 0)), gx < 0 ? 202 : 212);
  }

  /* ------------------------------------------------------------------ */
  /* Solarpunk dressing: wooden hanging sign over the door               */
  /* ------------------------------------------------------------------ */

  // A small hand-lettered sign hung from the front gable above the door
  const signMat = new THREE.MeshBasicMaterial({
    map: makeSignTexture(),
    transparent: true,
  });
  const sign = new THREE.Mesh(new THREE.PlaneGeometry(1.3, 0.32), signMat);
  sign.position.set((DOOR_X0 + DOOR_X1) / 2, 2.14, hd + 0.05);
  scene.add(sign);
  // Hangers from the eave beam to the sign's top corners
  for (const sx of [-0.52, 0.52]) {
    const hanger = new THREE.Mesh(
      new THREE.CylinderGeometry(0.008, 0.008, 0.3, 5),
      new THREE.MeshStandardMaterial({ color: 0x5a4632, roughness: 0.9 })
    );
    hanger.position.set((DOOR_X0 + DOOR_X1) / 2 + sx, 2.32, hd + 0.05);
    scene.add(hanger);
  }

  /* ------------------------------------------------------------------ */
  /* Floating pollen / ember particles                                  */
  /* ------------------------------------------------------------------ */

  const PARTICLES = 180;
  const pPositions = new Float32Array(PARTICLES * 3);
  const pSpeeds = new Float32Array(PARTICLES);
  for (let i = 0; i < PARTICLES; i++) {
    // Pollen drifts in the garden air, low and close to the plants (12-12
    // child-review: motes up at y≈4 read as white stars scattered across the
    // open sky). Kept below eye level (~1.7) so every mote projects against
    // the ground/greenhouse, never against the blue sky.
    pPositions[i * 3] = (Math.random() - 0.5) * 10;
    pPositions[i * 3 + 1] = 0.1 + Math.random() * 1.75;
    pPositions[i * 3 + 2] = (Math.random() - 0.5) * 7;
    pSpeeds[i] = 0.05 + Math.random() * 0.12;
  }
  const pGeo = new THREE.BufferGeometry();
  pGeo.setAttribute("position", new THREE.BufferAttribute(pPositions, 3));
  // Soft round sprite, so the motes read as drifting pollen — not square dots
  const pSprite = (() => {
    const c = document.createElement("canvas");
    c.width = c.height = 32;
    const ctx = c.getContext("2d");
    const g = ctx.createRadialGradient(16, 16, 0, 16, 16, 16);
    g.addColorStop(0, "rgba(255,242,201,1)");
    g.addColorStop(0.4, "rgba(255,242,201,0.55)");
    g.addColorStop(1, "rgba(255,242,201,0)");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 32, 32);
    return new THREE.CanvasTexture(c);
  })();
  const pMat = new THREE.PointsMaterial({
    map: pSprite,
    color: 0xfff2c9,
    size: 0.06,
    transparent: true,
    opacity: 0.55,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const particles = new THREE.Points(pGeo, pMat);
  scene.add(particles);

  /* Contact shadows (grounding): the sun sits high, so its real cast shadows
     fall tight under the props and barely read — every exterior object looked
     like it hovered on the flat ground. A soft radial AO blob under each one
     grounds it in a single cheap pass (flat plane, unlit, no shadow-map cost).
     Sizes are ~0.3 m wider than each footprint so a soft halo shows at the base. */
  {
    const shadowTex = makeContactShadowTexture();
    const shadowMat = new THREE.MeshBasicMaterial({
      map: shadowTex,
      transparent: true,
      depthWrite: false,
    });
    const blob = (x, z, sx, sz) => {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), shadowMat);
      m.rotation.x = -Math.PI / 2;
      m.position.set(x, 0.012, z);
      m.scale.set(sx, sz, 1);
      scene.add(m);
    };
    blob(ibc.position.x, ibc.position.z, 1.75, 1.75);
    blob(barrow.position.x, barrow.position.z, 1.55, 1.05);
    blob(wateringCan.position.x, wateringCan.position.z, 0.66, 0.66);
    blob(carrotBed.position.x, carrotBed.position.z, 1.75, 1.05);
    blob(harvestCrate.position.x, harvestCrate.position.z, 0.9, 0.75);
    blob(-4.95, 3.55, 1.6, 0.9);
  }

  /* ------------------------------------------------------------------ */
  /* Sizing, motion, lifecycle                                          */
  /* ------------------------------------------------------------------ */

  // 12-11: 5.6 → 6.5 — the tank moved outside the front wall (opdracht),
  // which put the whole foreground row (tank, gieter, emmerkar, slang) below
  // the desktop frame's bottom edge. Pulling the camera back restores it, the
  // same way the mobile view already frames the scene.
  let baseDistance = 6.5;
  let mouse = { x: 0, y: 0 }; // target
  let mouseSmooth = { x: 0, y: 0 }; // eased target
  let visible = true;

  function onResize() {
    const w = container.clientWidth || container.offsetWidth || window.innerWidth;
    const h = container.clientHeight || container.offsetHeight || window.innerHeight;
    if (!w || !h) return;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    // Pull the camera back so the whole greenhouse fits on narrow screens
    const halfFov = THREE.MathUtils.degToRad(camera.fov / 2);
    const widthNeeded = 7.8 / (2 * Math.tan(halfFov) * camera.aspect);
    baseDistance = Math.max(6.5, widthNeeded);
    camera.updateProjectionMatrix();
    // 12-18 (plan 4): on narrow screens the ground strip in front of the
    // house is seen at such a glancing angle that the worn-earth decal
    // collapses to a few pixels; widen it there so the trail stays readable.
    const s = w < 500 ? 1.9 : 1;
    trailMesh.scale.set(s, s, 1);
    leftSpur.scale.set(s, s, 1);
    if (reducedMotion || !visible) renderer.render(scene, camera);
  }

  if (typeof ResizeObserver === "function") {
    new ResizeObserver(onResize).observe(container);
  }
  window.addEventListener("resize", onResize);
  onResize();

  if (!reducedMotion) {
    window.addEventListener("pointermove", (e) => {
      mouse.x = (e.clientX / window.innerWidth - 0.5) * 2;
      mouse.y = (e.clientY / window.innerHeight - 0.5) * 2;
    });
  }

  /* ------------------------------------------------------------------ */
  /* Zoom UI: + / − / reset, overlaid on the canvas                       */
  /* ------------------------------------------------------------------ */

  // Only hero3d.js + greenhouse.html are in scope, so the button styles
  // travel here in a <style> tag (nothing global leaks out — #hero3dZoom).
  document.head.appendChild(
    (() => {
      const s = document.createElement("style");
      s.textContent =
        "#hero3dZoom{position:absolute;right:1rem;bottom:3.4rem;display:flex;flex-direction:row;gap:.5rem;z-index:5;}" +
        "#hero3dZoom button{width:2.4rem;height:2.4rem;border-radius:50%;border:1px solid rgba(255,255,255,.7);" +
        "background:rgba(255,255,255,.82);color:#20361f;font-size:1.25rem;line-height:1;cursor:pointer;padding:0;" +
        "display:flex;align-items:center;justify-content:center;" +
        "box-shadow:0 2px 8px rgba(20,40,25,.25);backdrop-filter:blur(4px);}" +
        "#hero3dZoom button:hover{background:#fff;}" +
        "#hero3dZoom button:focus-visible{outline:2px solid #2fae5f;outline-offset:2px;}" +
        "#hero3dZoom button.hero-zoom-reset{font-size:.95rem;}";
      return s;
    })()
  );
  const zoomBox = document.createElement("div");
  zoomBox.id = "hero3dZoom";
  zoomBox.setAttribute("role", "group");
  zoomBox.setAttribute("aria-label", "Vergroting");
  const zoomState = { target: 1, cur: 1 };
  const setZoom = (v) => {
    zoomState.target = THREE.MathUtils.clamp(v, 0.62, 2.4);
    if (reducedMotion) {
      // No animate loop: snap and render one frame so clicks work at all
      zoomState.cur = zoomState.target;
      camera.position.set(0.5, 1.7, baseDistance * zoomState.cur);
      camera.lookAt(lookTarget);
      renderer.render(scene, camera);
    }
  };
  const zoomBtn = (glyph, label, fn, extraCls) => {
    const b = document.createElement("button");
    b.type = "button";
    b.textContent = glyph;
    b.setAttribute("aria-label", label);
    if (extraCls) b.className = extraCls;
    b.addEventListener("click", fn);
    zoomBox.appendChild(b);
  };
  zoomBtn("+", "Inzoomen", () => setZoom(zoomState.target * 0.82));
  zoomBtn("−", "Uitzoomen", () => setZoom(zoomState.target * 1.22));
  zoomBtn("⌂", "Standafstand herstellen", () => setZoom(1), "hero-zoom-reset");
  // Mouse-wheel zoom (architect plan item 5, 12-11): scrolling over the hero
  // zooms like a 3D viewer. The event is only swallowed while the zoom state
  // actually changes — at the 0.62/2.4 clamp limits the wheel falls through to
  // normal page scrolling, so the hero can never trap the scroll.
  container.addEventListener(
    "wheel",
    (e) => {
      const before = zoomState.target;
      setZoom(zoomState.target * (e.deltaY < 0 ? 0.9 : 1.1));
      if (zoomState.target !== before) e.preventDefault();
    },
    { passive: false }
  );
  container.appendChild(zoomBox);

  /* ------------------------------------------------------------------ */
  /* Night log: calendar of run-nights + per-day tabs                      */
  /*                                                                      */
  /* The task asks for a calendar with the days the job has been running,  */
  /* clickable days showing the summary, and tabs per day. Only this file   */
  /* and greenhouse.html are in scope, so the whole widget (styles, data,   */
  /* behaviour) lives here and is injected under the hero figure.           */
  /* The calendar loads assets/js/nightlog.json (written nightly by the     */
  /* deployment gate) and merges it with the embedded list below by date —  */
  /* the json wins on overlap. The embedded list is only the fallback for    */
  /* local file:// use, where the fetch cannot run. (Opdracht: "remove the  */
  /* manual-data-refresh habit".)                                           */
  /* ------------------------------------------------------------------ */

  const NIGHT_LOG = [
    { date: "2026-12-01", llm: "Qwen3.8:27B Mtp", headline: "Gras rond de kas", items: ["620 geïnstanciate grassprietjes in een ring om de kas (1 draw call, schaduwen aan/uit)", "Gras alleen buiten het glas: binnen blijft het Kasvoetspoor vrij"] },
    { date: "2026-12-02", llm: "Qwen3.8:27B Mtp", headline: "De kas deurt", items: ["Glazen deur in de lange voorkant, op een scharnier naar buiten zwenkend (-1.85 rad)", "Voorkant-glasing in 3 delen gesplitst rond de deuropening + transom erboven", "Instaptreedje voor de deur"] },
    { date: "2026-12-03", llm: "Qwen3.8:27B Mtp", headline: "Iemand was net hier", items: ["Emmerkar met geoogste wortels op het gras, wiel naar de deur", "Wortelbak met 2 rijen plantjes + een handharkje op de aarde", "Gietkan met rose precies op de spout-tip"] },
    { date: "2026-12-04", llm: "Qwen3.8:27B Mtp", headline: "Solarpunk-themaswitch", items: ["Neon vervangen door warm daglicht; aarde-grondtextuur i.p.v. cyber-grid", "Houten bord 'De Groene Kas' aan de spruitbalk", "Compleet zonne-energiecircuit: 4 PV-panelen → laadregelaar → automatische pomp op de IBC", "Waternet herbedraad: pomp → slang → tomatenrij"] },
    { date: "2026-12-05", llm: "Qwen3.8:27B Mtp", headline: "Frame verfijnd + levendige tomaten", items: ["Betonnen sokkel, houten glasdrempels, diagonaal steunijzer op de gables", "Dakgoten + afvoerbuis; munties overal", "Tomaten als echte 3D-ballonnen met 5-lob kalux, rijping per hoogte (rood→oranje→groen)", "Wandeltest: bakken naar regelmatige rijen, centrale gang vrij, stenen pad deur→banken"] },
    { date: "2026-12-07", llm: "Qwen3.8:27B Mtp", headline: "Gable-glazering + 4e bak", items: ["Kruingeven geoglazen (3 panelen per gable + munties) — geen open staalframe meer", "4e tomatenbak voorrij links voor rij-symmetrie", "Zoom-UI (+ / − / ⌂) met easing en reduced-motion snap", "Prompt op de pagina vervangen door de volledige opdracht"] },
    { date: "2026-12-08", llm: "Qwen3.8:27B Mtp", headline: "Logica opgeschoond", items: ["Stenen pad herlegd in een boog: geen steen meer onder een bak", "IBC tank duidelijk VOL (lichter plastic, waterkolom tot boven)", "5e PV-paneel op de achterhelling — compleet array", "Drip-irrigatie per bak + zachte pollen-deeltjes"] },
    { date: "2026-12-09", llm: "Qwen3.8:27B Mtp", headline: "Dakglas-reparatie + kalender", items: ["Dakglas reparatie: de beide dakvlak-panen stonden als schuine muren door de spruit (Euler-order bug) — nu liggen ze op de helling", "'1000 L'-label verplaatst naar links-onder: pomp en slang kruisten de tekst", "Slang eindigt op de drip-lijn van de voorste bak; kabelbuis langs de linkerwand i.p.v. door het label", "Deur waait zachtjes in de bries; tomaten per bak een eigen seed (geen klonen meer); bakken dieper (0.16→0.2)", "Zoom-UI live getest (+ / − / ⌂, ook reduced-motion); deze kalender + tabs toegevoegd"] },
    { date: "2026-12-10", llm: "Qwen3.8:27B Mtp", headline: "Kar in beeld + nachtrust-regel", items: ["Emmerkar iets kleiner + naar de deur geschoven: wiel en neus volledig in beeld op 1280px", "Zoom-knoppen omhoog (bottom: 2.2rem): geen halve cirkels meer onder de screenshot", "Kalender-ui toont nu het 03:00-uurschema van de nachtdienst"] },
  ];

  {
    const style = document.createElement("style");
    style.textContent = `
      .hero-nightlog { max-width: 60rem; margin: 0 auto; padding: 1.5rem 1rem 3rem; font-family: "JetBrains Mono", monospace; }
      .hero-nightlog h2 { font-size: 1.4rem; margin: 0 0 .25rem; }
      .hero-nightlog .nl-sched { margin: 0 0 1rem; opacity: .7; font-size: .85rem; }
      .hero-nightlog .nl-cal { display: flex; flex-wrap: wrap; gap: .4rem; margin-bottom: 1.25rem; }
      .hero-nightlog .nl-day { border: 1px solid currentColor; background: transparent; color: inherit;
        font: inherit; font-size: .8rem; padding: .35rem .6rem; cursor: pointer; border-radius: .3rem; }
      .hero-nightlog .nl-day[aria-pressed="true"] { background: var(--brand-primary, #0de5a8); color: #10241c; border-color: transparent; }
      .hero-nightlog .nl-day:hover { outline: 2px solid var(--brand-primary, #0de5a8); outline-offset: 1px; }
      .hero-nightlog .nl-tabs { display: flex; flex-wrap: wrap; gap: .3rem; border-bottom: 1px solid currentColor; padding-bottom: .4rem; margin-bottom: 1rem; }
      .hero-nightlog .nl-tab { border: none; background: transparent; color: inherit; font: inherit; font-size: .85rem;
        padding: .3rem .7rem; cursor: pointer; border-bottom: 2px solid transparent; opacity: .65; }
      .hero-nightlog .nl-tab[aria-selected="true"] { opacity: 1; border-bottom-color: var(--brand-primary, #0de5a8); font-weight: 700; }
      .hero-nightlog .nl-panel h3 { font-size: 1.05rem; margin: 0 0 .5rem; }
      .hero-nightlog .nl-llm { margin: 0 0 .5rem; font-size: .8rem; opacity: .7; }
      .hero-nightlog .nl-panel ul { margin: 0; padding-left: 1.2rem; list-style: disc; }
      .hero-nightlog .nl-panel ol { margin: 0; padding-left: 1.4rem; list-style: decimal; }
      .hero-nightlog .nl-panel li { margin: .25rem 0; font-size: .9rem; }
      /* 12-25: the theme's base CSS strips list markers, so the night panels
         read as plain paragraphs. Force markers + style inline code / blocks
         so the gate-written markdown renders nicely. */
      .hero-nightlog .nl-panel code { background: rgba(127, 127, 127, .18); padding: 0 .3rem; border-radius: .25rem; font-size: .85em; }
      .hero-nightlog .nl-panel pre { background: rgba(127, 127, 127, .12); padding: .5rem .7rem; border-radius: .3rem; overflow-x: auto; }
      .hero-nightlog .nl-panel blockquote { border-left: 3px solid var(--brand-primary, #0de5a8); margin: .5rem 0; padding: 0 0 0 .75rem; opacity: .85; }
      .hero-nightlog .nl-empty { opacity: .6; font-size: .9rem; }
      /* 12-18 (architect plan 1+3): the hero used to be 60rem tall, so the
         calendar lived two viewports below the fold and never showed up in the
         check screenshots. Make the hero a banner instead: hero + calendar-row
         + first tab panel fit the first 800px (desktop) / 844px (mobile). */
      .hero-3d { height: 30rem; }
      @media (max-width: 480px) { .hero-3d { height: 44vh; } }
      .hero-nightlog { padding: .9rem 1rem 1.6rem; }
      .hero-nightlog h2 { font-size: 1.15rem; margin-bottom: .15rem; }
      .hero-nightlog .nl-sched { margin-bottom: .6rem; }
      .hero-nightlog .nl-cal { margin-bottom: .7rem; }
      .hero-nightlog .nl-day { font-size: .72rem; padding: .32rem .5rem; } /* 12-26: mobile touch target ≥24px (probe: 22px before) */
      .hero-nightlog .nl-tab { font-size: .78rem; padding: .2rem .5rem; }
    `;
    document.head.appendChild(style);

    const fig = document.querySelector(".hero-3d-figure");
    if (fig) {
      const wrap = document.createElement("section");
      wrap.className = "hero-nightlog";
      wrap.setAttribute("aria-label", "Nachten van de nachtelijke tuinman");

      const h2 = document.createElement("h2");
      h2.textContent = "Nachten van de tuinman";
      wrap.appendChild(h2);
      // The UI should reflect the schedule (task: "runs every night at 23:00
      // o clock CET") — a quiet caption under the heading says so.
      const sched = document.createElement("p");
      sched.className = "nl-sched";
      sched.textContent = "Een nachtdienst: elke nacht om 23:00 CET verbetert de tuinman deze kas.";
      wrap.appendChild(sched);

      // Calendar row: one button per run-night
      const cal = document.createElement("div");
      cal.className = "nl-cal";
      cal.setAttribute("role", "group");
      cal.setAttribute("aria-label", "Kalender van nachten");
      wrap.appendChild(cal);

      // Tab row: same days, as tabs over the detail panel
      const tabs = document.createElement("div");
      tabs.className = "nl-tabs";
      tabs.setAttribute("role", "tablist");
      tabs.setAttribute("aria-label", "Nachten");
      wrap.appendChild(tabs);

      const panel = document.createElement("div");
      panel.className = "nl-panel";
      panel.setAttribute("role", "tabpanel");
      wrap.appendChild(panel);

      const fmt = (iso) => {
        const [, m, d] = iso.split("-");
        return `${d}-${m}`; // compact day-month label
      };
      const fmtFull = (iso) => {
        const dt = new Date(iso + "T12:00:00");
        return dt.toLocaleDateString("nl-NL", { weekday: "long", day: "numeric", month: "long" });
      };
      // Tiny inline-markdown renderer for the night-log lists (opdracht:
      // "make sure the markdown renders nicely"). The gate writes items/plan
      // with **bold** markers; without this they showed as literal asterisks.
      // No dependencies: escape HTML first (so nothing injected can execute),
      // then apply the few inline markers the log actually uses.
      const mdInline = (s) => {
        let h = String(s == null ? "" : s)
          .replace(/&/g, "&amp;")
          .replace(/</g, "&lt;")
          .replace(/>/g, "&gt;");
        h = h.replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>"); // bold
        h = h.replace(/\*([^*\n]+)\*/g, "<em>$1</em>"); // italic
        h = h.replace(/`([^`\n]+)`/g, "<code>$1</code>"); // inline code
        return h;
      };

      // Merged night list: starts as the embedded fallback, then the fetched
      // nightlog.json is merged in by date (the json wins on overlap).
      let nights = NIGHT_LOG.slice();
      let current = nights.length - 1; // open the newest night by default
      let dayBtns = [];
      let tabBtns = [];

      const select = (i) => {
        current = i;
        dayBtns.forEach((b, j) => b.setAttribute("aria-pressed", String(j === i)));
        tabBtns.forEach((b, j) => b.setAttribute("aria-selected", String(j === i)));
        panel.textContent = "";
        const night = nights[i];
        if (!night) return;
        const h3 = document.createElement("h3");
        h3.textContent = `${fmtFull(night.date)} — ${night.headline || ""}`;
        panel.appendChild(h3);
        // Both LLMs per night when present: the executor and the architect.
        if (night.llm) {
          const llmLine = document.createElement("p");
          llmLine.className = "nl-llm";
          llmLine.textContent = `LLM: ${night.llm}`;
          panel.appendChild(llmLine);
        }
        if (night.architect) {
          const archLine = document.createElement("p");
          archLine.className = "nl-llm";
          archLine.textContent = `Architect: ${night.architect}` +
            (night.architectMinutes ? ` (${night.architectMinutes} min)` : "");
          panel.appendChild(archLine);
        }
        const ul = document.createElement("ul");
        for (const item of night.items || []) {
          const li = document.createElement("li");
          li.innerHTML = mdInline(item);
          ul.appendChild(li);
        }
        if ((night.items || []).length) panel.appendChild(ul);
        // The architect's plan for that night — shown when it adds something
        // beyond the items (nightlog.py currently fills both with the plan).
        if (Array.isArray(night.plan) && night.plan.length &&
            JSON.stringify(night.plan) !== JSON.stringify(night.items)) {
          const planH = document.createElement("p");
          planH.className = "nl-llm";
          planH.textContent = "Plan van de architect:";
          panel.appendChild(planH);
          const ol = document.createElement("ol");
          for (const p of night.plan) {
            const li = document.createElement("li");
            li.innerHTML = mdInline(p);
            ol.appendChild(li);
          }
          panel.appendChild(ol);
        }
        if (night.result) {
          const resLine = document.createElement("p");
          resLine.className = "nl-llm";
          resLine.textContent = `Resultaat: ${night.result}`;
          panel.appendChild(resLine);
        }
      };

      const render = () => {
        cal.textContent = "";
        tabs.textContent = "";
        dayBtns = [];
        tabBtns = [];
        nights.forEach((night, i) => {
          const b = document.createElement("button");
          b.type = "button";
          b.className = "nl-day";
          b.textContent = fmt(night.date);
          b.setAttribute("aria-pressed", "false");
          b.setAttribute("aria-label", fmtFull(night.date));
          b.addEventListener("click", () => select(i));
          cal.appendChild(b);
          dayBtns.push(b);

          const t = document.createElement("button");
          t.type = "button";
          t.className = "nl-tab";
          t.textContent = fmt(night.date);
          t.setAttribute("role", "tab");
          t.setAttribute("aria-selected", "false");
          t.addEventListener("click", () => select(i));
          tabs.appendChild(t);
          tabBtns.push(t);
        });
        select(Math.min(current, nights.length - 1));
      };

      render();
      // Live data: same-origin fetch of the gate-written nightlog.json. On
      // file:// (local use) or when offline the fetch fails silently and the
      // embedded fallback list stays.
      fetch("assets/js/nightlog.json", { cache: "no-cache" })
        .then((r) => (r.ok ? r.json() : Promise.reject(new Error("HTTP " + r.status))))
        .then((json) => {
          if (!Array.isArray(json) || !json.length) return;
          const byDate = new Map();
          for (const n of nights) if (n && n.date) byDate.set(n.date, n);
          for (const n of json) if (n && n.date) byDate.set(n.date, n); // json wins
          nights = Array.from(byDate.values()).sort((a, b) => (a.date < b.date ? -1 : 1));
          current = nights.length - 1;
          render();
        })
        .catch(() => { /* embedded fallback stays */ });

      // 12-18: keep the calendar in the first viewport by putting it between
      // the canvas and the prompt blockquote (figcaption), not after the whole
      // figure (the blockquote is tall and used to push the calendar away).
      const cap = fig.querySelector("figcaption");
      if (cap) fig.insertBefore(wrap, cap); else fig.after(wrap);
    }
  }

  let lastTime = 0;
  function animate(time) {
    const t = time * 0.001;
    const dt = Math.min(lastTime ? (time - lastTime) * 0.001 : 0.016, 0.05);
    lastTime = time;

    // Camera: slow drift + smoothed mouse parallax + eased zoom
    mouseSmooth.x += (mouse.x - mouseSmooth.x) * 0.04;
    mouseSmooth.y += (mouse.y - mouseSmooth.y) * 0.04;
    zoomState.cur += (zoomState.target - zoomState.cur) * 0.09;
    const dist = baseDistance * zoomState.cur;
    const angle = t * 0.06;
    camera.position.set(
      Math.sin(angle) * 1.6 + mouseSmooth.x * 0.45,
      1.7 + Math.cos(angle * 0.7) * 0.2 - mouseSmooth.y * 0.3,
      dist
    );
    camera.lookAt(lookTarget);

    // Plant & grape sway
    for (const s of swayers) {
      s.obj.rotation[s.axis] = s.base + Math.sin(t * s.speed + s.phase) * s.amp;
    }

    // Gentle sun shimmer through the glass (no hard pulse — it's a lazy day)
    canopyFill.intensity = 10 + Math.sin(t * 0.7) * 0.8;
    earthFill.intensity = 6 + Math.sin(t * 0.5 + 1.2) * 0.5;
    // Water-surface shimmer (12-15 round 9): the half-full waterline breathes
    // gently so the tank's water reads as liquid, not a static blue block
    waterTop.material.opacity = 0.42 + Math.sin(t * 1.1) * 0.1;
    // The charge controller's "sun is in" LED breathes
    ledGlow.emissiveIntensity = 0.55 + Math.sin(t * 2.2) * 0.3;
    // The open door drifts a few degrees with the breeze — the house feels
    // inhabited, like someone keeps slipping in and out (last night's note 3)
    doorPivot.rotation.y = DOOR_OPEN + Math.sin(t * 0.35) * 0.05 + Math.sin(t * 0.9 + 1.7) * 0.02;

    // Water shimmer + drip (the disc opacity breathes once per frame; the
    // duplicate assignment was removed 12-16 round 7)
    waterMat.emissiveIntensity = 0.15 + Math.sin(t * 1.3) * 0.07;
    for (const d of drops) {
      d.mesh.position.y -= dt * 0.55;
      if (d.mesh.position.y < 0.02) {
        d.mesh.position.y = baseY - 0.02;
      }
    }

    // Drifting pollen (wrapped low: see the spawn range in init)
    const pos = pGeo.attributes.position;
    for (let i = 0; i < PARTICLES; i++) {
      let y = pos.getY(i) + pSpeeds[i] * dt * 3;
      if (y > 1.9) y = 0.08;
      pos.setY(i, y);
      pos.setX(i, pos.getX(i) + Math.sin(t * 0.5 + i) * 0.0008);
    }
    pos.needsUpdate = true;

    // Butterflies circling the meadow (night 2026-12-28)
    butterflies.update(t);

    renderer.render(scene, camera);
  }

  function startLoop() {
    if (visible && !reducedMotion && renderer.setAnimationLoop) {
      renderer.setAnimationLoop(animate);
    }
  }
  function stopLoop() {
    renderer.setAnimationLoop(null);
  }

  // Pause when the hero is scrolled out of view
  if (typeof IntersectionObserver === "function") {
    const io = new IntersectionObserver(
      (entries) => {
        visible = entries[0].isIntersecting;
        if (visible) startLoop();
        else stopLoop();
      },
      { threshold: 0.02 }
    );
    io.observe(container);
  }

  if (reducedMotion) {
    // One nice static frame instead of animation
    lastTime = 2000;
    camera.position.set(0.5, 1.7, baseDistance);
    camera.lookAt(lookTarget);
    renderer.render(scene, camera);
  } else {
    startLoop();
  }
}

/* ---------------------------------------------------------------------- */
/* Texture helpers (all generated on a canvas — zero external assets)     */
/* ---------------------------------------------------------------------- */

function makeCanvasTexture(width, height, draw) {
  const c = document.createElement("canvas");
  c.width = width;
  c.height = height;
  draw(c.getContext("2d"), width, height);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeSkyTexture() {
  // 12-15 night round 4: wider canvas so soft clouds can live in the sky band;
  // still a pure vertical gradient underneath (deep blue → pale → warm horizon).
  // 12-16 night: fixed seed for the cloud jitter (mulberry32), so the sky is
  // reproducible between loads instead of Math.random per load.
  let seed = 20261216 >>> 0;
  const rnd = () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  return makeCanvasTexture(512, 256, (ctx, w, h) => {
    const g = ctx.createLinearGradient(0, 0, 0, h);
    g.addColorStop(0, "#79bdea");
    g.addColorStop(0.55, "#c9e9f4");
    g.addColorStop(1, "#fdf2d3");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
    // Soft clouds: clusters of radial-gradient blobs, kept in the upper band
    // (the ground plane covers the lower half of the screen anyway).
    const cloud = (cx, cy, s, a) => {
      ctx.save();
      // Pre-squash vertically so the portrait mobile stretch (3x taller) turns
      // the blobs round-ish again instead of vertical rain-streaks.
      ctx.translate(cx, cy);
      ctx.scale(1, 0.35);
      for (let i = 0; i < 5; i++) {
        const ox = (rnd() - 0.5) * 90 * s;
        const oy = (rnd() - 0.5) * 16 * s;
        const r = (18 + rnd() * 26) * s;
        const rg = ctx.createRadialGradient(ox, oy, 0, ox, oy, r);
        rg.addColorStop(0, `rgba(255,255,255,${a})`);
        rg.addColorStop(1, "rgba(255,255,255,0)");
        ctx.fillStyle = rg;
        ctx.beginPath();
        ctx.arc(ox, oy, r, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    };
    cloud(90, 52, 1.1, 0.5);
    cloud(300, 34, 0.9, 0.42);
    cloud(452, 70, 1.2, 0.5);
    cloud(190, 96, 0.7, 0.3);
    cloud(380, 118, 0.6, 0.22);
    // 12-22 round 2: the desktop sky read as an empty gradient; three more
    // soft clusters give the horizon band some composition without new draw calls.
    cloud(30, 96, 0.8, 0.3);
    cloud(245, 118, 0.7, 0.24);
    cloud(492, 40, 0.8, 0.34);
  });
}

function makeWaterRippleTexture() {
  // Faint concentric ripples + speckle for the tank's water surface disc
  // (12-16 night round 7). White-based so it only modulates the disc colour.
  let seed = 777001 >>> 0;
  const rnd = () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  return makeCanvasTexture(128, 128, (ctx) => {
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, 128, 128);
    // Concentric ripples from a slightly off-centre point
    const cx = 64 + (rnd() - 0.5) * 20, cy = 64 + (rnd() - 0.5) * 20;
    for (let r = 6; r < 90; r += 7) {
      ctx.strokeStyle = `rgba(190,225,250,${0.35 + rnd() * 0.2})`;
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
      ctx.stroke();
    }
    // A few bright glints
    for (let i = 0; i < 14; i++) {
      ctx.fillStyle = `rgba(255,255,255,${0.25 + rnd() * 0.3})`;
      ctx.beginPath();
      ctx.arc(rnd() * 128, rnd() * 128, 1 + rnd() * 2.4, 0, Math.PI * 2);
      ctx.fill();
    }
  });
}

function makeSoilTexture() {
  // Bed soil (12-16 night round 6): warm dark earth with speckle and clumps,
  // so the raised beds and the wheelbarrow load read as soil, not a flat
  // brown slab. Seeded, so it is identical across loads.
  let seed = 424242 >>> 0;
  const rnd = () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  return makeCanvasTexture(256, 256, (ctx) => {
    ctx.fillStyle = "#41301f";
    ctx.fillRect(0, 0, 256, 256);
    const tones = ["#57422a", "#332415", "#6b5433", "#4a3626", "#2c1f12", "#7a6039"];
    for (let i = 0; i < 700; i++) {
      ctx.fillStyle = tones[(rnd() * tones.length) | 0];
      const r = 0.8 + rnd() * 2.4;
      ctx.beginPath();
      ctx.arc(rnd() * 256, rnd() * 256, r, 0, Math.PI * 2);
      ctx.fill();
    }
    // A few soft clumps of lighter/darker soil
    for (let i = 0; i < 50; i++) {
      const x = rnd() * 256, y = rnd() * 256, r = 6 + rnd() * 16;
      const g = ctx.createRadialGradient(x, y, 0, x, y, r);
      const light = rnd() < 0.5;
      g.addColorStop(0, light ? "rgba(122,96,57,0.20)" : "rgba(30,20,12,0.22)");
      g.addColorStop(1, "rgba(0,0,0,0)");
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();
    }
    // 12-23 (architect plan 5): coarser tonal blotches on top of the fine
    // speckle — worked bed soil shows larger moist/dry patches, not only
    // grain. Local seed only, global Math.random stream untouched.
    for (let i = 0; i < 26; i++) {
      ctx.fillStyle = tones[(rnd() * tones.length) | 0];
      ctx.globalAlpha = 0.3 + rnd() * 0.25;
      const x = rnd() * 256, y = rnd() * 256;
      const rx = 10 + rnd() * 22, ry = 8 + rnd() * 16;
      ctx.beginPath();
      ctx.ellipse(x, y, rx, ry, rnd() * Math.PI, 0, Math.PI * 2);
      ctx.fill();
    }
    // 12-27 night (plan 3): another 18 coarser patches, a step larger still —
    // at extreme close-up (zoom −) the beds read marbled, not smooth speckle.
    for (let i = 0; i < 18; i++) {
      ctx.fillStyle = tones[(rnd() * tones.length) | 0];
      ctx.globalAlpha = 0.25 + rnd() * 0.3;
      const x = rnd() * 256, y = rnd() * 256;
      const rx = 22 + rnd() * 34, ry = 16 + rnd() * 26;
      ctx.beginPath();
      ctx.ellipse(x, y, rx, ry, rnd() * Math.PI, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  });
}

function makeGroundTexture() {
  // Packed earth and worn lawn, no neon grid — warm, sun-dried, a little patchy
  const tex = makeCanvasTexture(512, 512, (ctx) => {
    ctx.fillStyle = "#6f6a4f";
    ctx.fillRect(0, 0, 512, 512);
    // Large soft blotches of grass vs bare earth.
    // 12-19: alpha + contrast bumped so the patchwork reads at desktop
    // distance (before: the ground was one flat chocolate colour). Blobs
    // stay small enough that the 9x9 repeat doesn't tile visibly.
    for (let i = 0; i < 300; i++) {
      const x = Math.random() * 512;
      const y = Math.random() * 512;
      const r = 12 + Math.random() * 44;
      const g = ctx.createRadialGradient(x, y, 0, x, y, r);
      const grassy = Math.random() < 0.5;
      const base = grassy ? "96,116,58" : "128,108,70";
      const a = 0.14 + Math.random() * 0.16;
      g.addColorStop(0, `rgba(${base},${a})`);
      g.addColorStop(1, `rgba(${base},0)`);
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();
    }
    // Faint dry-crack / tread marks, subtle
    ctx.strokeStyle = "rgba(58,50,34,0.10)";
    ctx.lineWidth = 1;
    for (let i = 0; i < 40; i++) {
      const x = Math.random() * 512;
      const y = Math.random() * 512;
      ctx.beginPath();
      ctx.moveTo(x, y);
      let px = x, py = y;
      for (let s = 0; s < 4; s++) {
        px += (Math.random() - 0.5) * 30;
        py += (Math.random() - 0.5) * 30;
        ctx.lineTo(px, py);
      }
      ctx.stroke();
    }
  });
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(9, 9);
  tex.anisotropy = 4;
  return tex;
}

function makeContactShadowTexture() {
  // Soft radial ambient-occlusion blob: dark in the middle, fully transparent
  // at the rim. The sun sits high, so real cast shadows fall tight under the
  // props and barely read; these blobs give each one a soft dark base so
  // nothing hovers on the flat ground. One texture, reused by every blob.
  return makeCanvasTexture(128, 128, (ctx, w, h) => {
    const g = ctx.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, w / 2);
    g.addColorStop(0.0, "rgba(14,18,10,0.55)");
    g.addColorStop(0.55, "rgba(14,18,10,0.22)");
    g.addColorStop(1.0, "rgba(14,18,10,0)");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
  });
}

function makeTextLabelTexture(text) {
  return makeCanvasTexture(256, 128, (ctx) => {
    ctx.clearRect(0, 0, 256, 128);
    ctx.fillStyle = "#ffffff";
    ctx.font = "bold 52px monospace";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(text, 128, 58);
    ctx.fillStyle = "rgba(255,255,255,0.7)";
    ctx.font = "20px monospace";
    ctx.fillText("DRINK / GROW", 128, 100);
  });
}

function makePanelTexture() {
  // Photovoltaic cell grid on an aluminium cell — dark blue with a faint sheen
  const tex = makeCanvasTexture(256, 256, (ctx) => {
    ctx.fillStyle = "#0f2a4a";
    ctx.fillRect(0, 0, 256, 256);
    const cols = 6, rows = 4;
    const cw = 256 / cols, ch = 256 / rows;
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        ctx.fillStyle = `rgba(${30 + (c + r) % 3 * 8},${70 + (c + r) % 3 * 10},${120 + (c + r) % 3 * 14},1)`;
        ctx.fillRect(c * cw + 2, r * ch + 2, cw - 4, ch - 4);
      }
    }
    // Silver busbars between cells
    ctx.strokeStyle = "rgba(200,210,220,0.5)";
    ctx.lineWidth = 1.5;
    for (let c = 0; c <= cols; c++) {
      ctx.beginPath();
      ctx.moveTo(c * cw, 0);
      ctx.lineTo(c * cw, 256);
      ctx.stroke();
    }
    for (let r = 0; r <= rows; r++) {
      ctx.beginPath();
      ctx.moveTo(0, r * ch);
      ctx.lineTo(256, r * ch);
      ctx.stroke();
    }
  });
  return tex;
}

function makeSignTexture() {
  return makeCanvasTexture(512, 128, (ctx) => {
    ctx.clearRect(0, 0, 512, 128);
    // Weathered wood plank
    ctx.fillStyle = "#8a6a45";
    ctx.fillRect(0, 0, 512, 128);
    for (let i = 0; i < 6; i++) {
      ctx.strokeStyle = `rgba(90,66,42,${0.25 + Math.random() * 0.2})`;
      ctx.lineWidth = 1 + Math.random() * 1.5;
      ctx.beginPath();
      const y = Math.random() * 128;
      ctx.moveTo(0, y);
      ctx.lineTo(512, y + (Math.random() - 0.5) * 8);
      ctx.stroke();
    }
    ctx.strokeStyle = "rgba(58,42,28,0.8)";
    ctx.lineWidth = 6;
    ctx.strokeRect(3, 3, 506, 122);
    // Hand-lettered green name
    ctx.fillStyle = "#2f4a24";
    ctx.font = "bold 52px serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText("De Groene Kas", 256, 68);
  });
}

/* ---------------------------------------------------------------------- */
/* Self-start                                                              */
/* ---------------------------------------------------------------------- */

function selfStart() {
  init();
}
if (typeof document !== "undefined") {
  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", selfStart, { once: true });
  } else {
    selfStart();
  }
}
