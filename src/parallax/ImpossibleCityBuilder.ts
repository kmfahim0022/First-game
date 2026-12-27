import * as THREE from 'three';
import { PhysicsWorld } from '../physics/PhysicsWorld';
import { createBeveledBox, mergeStaticGeometries } from '../modeling/GeometryBuilder';
import { createConcreteTextureSet } from '../modeling/ProceduralTexture';
import {
  CausalityNode,
  DualRealityNode,
  RealityEngine,
  SpatialFoldNode,
  createCubeCompressionHelper,
} from './RealityEngine';

function createSignCanvas(text: string, bg: string, fg = '#f8fafc'): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 128;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, 512, 128);
  ctx.strokeStyle = fg;
  ctx.lineWidth = 5;
  ctx.strokeRect(8, 8, 496, 112);
  ctx.fillStyle = fg;
  ctx.font = 'bold 42px sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, 256, 66);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function buildParallaxAnomalies(
  scene: THREE.Scene,
  physics: PhysicsWorld,
  reality: RealityEngine
): { windowMaterials: THREE.MeshStandardMaterial[] } {
  const windowMaterials: THREE.MeshStandardMaterial[] = [];

  const concreteTex = createConcreteTextureSet(0x64748b, 2, 8);
  const spireWallMat = new THREE.MeshStandardMaterial({
    map: concreteTex.map,
    normalMap: concreteTex.normalMap,
    roughness: 0.65,
    metalness: 0.18,
  });
  const spireGlassMat = new THREE.MeshStandardMaterial({
    color: 0x38bdf8,
    emissive: 0x0284c7,
    emissiveIntensity: 0.18,
    roughness: 0.12,
    metalness: 0.72,
  });
  windowMaterials.push(spireGlassMat);

  const darkSteelMat = new THREE.MeshStandardMaterial({
    color: 0x1e293b,
    roughness: 0.34,
    metalness: 0.84,
  });
  const magWallMat = new THREE.MeshStandardMaterial({
    color: 0x334155,
    emissive: 0xb45309,
    emissiveIntensity: 0.28,
    roughness: 0.35,
    metalness: 0.75,
  });

  // =========================================================================
  // 1. THE IMPOSSIBLE BUILDING (30-Story Skyscraper at x = -2, z = -34)
  // =========================================================================
  const bx = -2;
  const bz = -34;
  const baseY = 2.0;
  const totalFloors = 30;
  const floorH = 1.42; // 30 floors = 42.6m vertical tower -> top Apex at y = 44.6!
  const towerH = totalFloors * floorH;

  const spireGroup = new THREE.Group();
  spireGroup.position.set(bx, baseY, bz);

  // Main Structural Core Column (shifted slightly north so front Atrium & Wall-Walk face South toward Main Plaza)
  const coreMesh = new THREE.Mesh(createBeveledBox(9.2, towerH, 8.6, 0.12, 1), spireWallMat);
  coreMesh.position.set(0, towerH * 0.5, -1.6);
  coreMesh.castShadow = true;
  coreMesh.receiveShadow = true;
  spireGroup.add(coreMesh);
  const coreCol = physics.addStaticBox(bx, baseY + towerH * 0.5, bz - 1.6, 4.6, towerH * 0.5, 4.3, 0, 0.85);
  reality.registerGravitySurfaceCollider(coreCol.handle);

  // Merged Glass Facade Strips & Floor Band Rings for 30 crisp architectural tiers
  const bandGeoms: THREE.BufferGeometry[] = [];
  const glassGeoms: THREE.BufferGeometry[] = [];
  for (let f = 1; f <= totalFloors; f++) {
    const fy = f * floorH;
    const band = new THREE.BoxGeometry(9.6, 0.18, 9.0);
    band.translate(0, fy, -1.6);
    bandGeoms.push(band);

    if (f % 2 === 0) {
      const gPanel = new THREE.BoxGeometry(9.35, 0.85, 8.75);
      gPanel.translate(0, fy - floorH * 0.5, -1.6);
      glassGeoms.push(gPanel);
    }
  }
  const mergedBands = mergeStaticGeometries(bandGeoms);
  bandGeoms.forEach((g) => g.dispose());
  spireGroup.add(new THREE.Mesh(mergedBands, darkSteelMat));

  const mergedGlass = mergeStaticGeometries(glassGeoms);
  glassGeoms.forEach((g) => g.dispose());
  spireGroup.add(new THREE.Mesh(mergedGlass, spireGlassMat));

  // Lobby Podium + Sign ("APEX TOWER — 30F")
  const signMesh = new THREE.Mesh(
    new THREE.BoxGeometry(6.8, 1.35, 0.24),
    new THREE.MeshStandardMaterial({
      map: createSignCanvas('APEX SPIRE · 30F', '#0f172a', '#38bdf8'),
      emissive: 0x38bdf8,
      emissiveIntensity: 0.22,
      roughness: 0.35,
    })
  );
  signMesh.position.set(0, 4.6, 2.9);
  spireGroup.add(signMesh);

  // Floor 12 Terrace Platform (y = 18.4, reachable via Causality Cargo Lift)
  const f12Y = baseY + 11.5 * floorH; // ~18.33
  const f12Deck = new THREE.Mesh(createBeveledBox(11.6, 0.45, 5.8, 0.05, 1), spireWallMat);
  f12Deck.position.set(0, 11.5 * floorH - 0.22, 4.2);
  f12Deck.castShadow = true;
  f12Deck.receiveShadow = true;
  spireGroup.add(f12Deck);
  physics.addStaticBox(bx, f12Y - 0.22, bz + 4.2, 5.8, 0.23, 2.9, 0, 0.9);

  // Floor 20 Balcony Platform (y = 30.4, reachable via Reality B Staircase)
  const f20Y = baseY + 20 * floorH; // ~30.4
  const f20Deck = new THREE.Mesh(createBeveledBox(11.2, 0.45, 5.2, 0.05, 1), spireWallMat);
  f20Deck.position.set(0, 20 * floorH - 0.22, 4.0);
  f20Deck.castShadow = true;
  f20Deck.receiveShadow = true;
  spireGroup.add(f20Deck);
  physics.addStaticBox(bx, f20Y - 0.22, bz + 4.0, 5.6, 0.23, 2.6, 0, 0.9);

  // Magnetic Gravity-Walkable Sky Wall Strip (Floors 20 -> 28 on South Facade)
  // Walking with Gravity = NORTH (0, 0, -1) plants your feet right onto this illuminated facade at z = bz + 2.75!
  const magPanelH = 9.0 * floorH;
  const magPanel = new THREE.Mesh(createBeveledBox(6.2, magPanelH, 0.35, 0.04, 1), magWallMat);
  magPanel.position.set(0, 20 * floorH + magPanelH * 0.5, 2.78);
  spireGroup.add(magPanel);

  // Glowing Amber Chevron Strips on the Magnetic Wall to cue Gravity Reassignment [2]
  const amberGlowMat = new THREE.MeshStandardMaterial({
    color: 0xf59e0b,
    emissive: 0xf59e0b,
    emissiveIntensity: 1.4,
    roughness: 0.2,
  });
  for (let s = 0; s < 5; s++) {
    const strip = new THREE.Mesh(new THREE.BoxGeometry(4.4, 0.22, 0.42), amberGlowMat);
    strip.position.set(0, 21 * floorH + s * 2.2, 2.82);
    spireGroup.add(strip);
  }

  // Floor 28 Upper Landing Terrace (y = 40.3, catches wall-walkers when restoring Down gravity!)
  const f28Y = baseY + 27.5 * floorH; // ~41.05
  const f28Deck = new THREE.Mesh(createBeveledBox(10.8, 0.5, 6.2, 0.05, 1), darkSteelMat);
  f28Deck.position.set(0, 27.5 * floorH - 0.25, 4.4);
  f28Deck.castShadow = true;
  f28Deck.receiveShadow = true;
  spireGroup.add(f28Deck);
  physics.addStaticBox(bx, f28Y - 0.25, bz + 4.4, 5.4, 0.25, 3.1, 0, 0.9);

  // 30th Floor Apex Observatory Platform (Offset slightly West at x = bx - 9.5, y = 44.6 — bridged via Spatial Fold!)
  const apexX = bx - 9.2;
  const apexY = baseY + 30 * floorH; // ~44.6
  const apexZ = bz + 3.2;
  const apexDeck = new THREE.Mesh(createBeveledBox(7.2, 0.65, 7.2, 0.08, 1), darkSteelMat);
  apexDeck.position.set(apexX - bx, apexY - baseY - 0.32, apexZ - bz);
  apexDeck.castShadow = true;
  apexDeck.receiveShadow = true;
  spireGroup.add(apexDeck);
  physics.addStaticBox(apexX, apexY - 0.32, apexZ, 3.6, 0.33, 3.6, 0, 0.95);

  // Glowing Apex Convergence Ring on Floor 30
  const apexBeacon = new THREE.Mesh(
    new THREE.TorusGeometry(2.2, 0.14, 10, 32),
    new THREE.MeshStandardMaterial({
      color: 0x06b6d4,
      emissive: 0x06b6d4,
      emissiveIntensity: 1.5,
      roughness: 0.2,
    })
  );
  apexBeacon.rotation.x = Math.PI / 2;
  apexBeacon.position.set(apexX - bx, apexY - baseY + 0.16, apexZ - bz);
  spireGroup.add(apexBeacon);

  scene.add(spireGroup);

  // -------------------------------------------------------------------------
  // 1A. Causality Lobby Gate & Broken Atrium Lift (Mechanic 05: Causality)
  // -------------------------------------------------------------------------
  const createCausalityPlatform = (
    id: string,
    label: string,
    hx: number,
    hy: number,
    hz: number,
    brokenPos: THREE.Vector3,
    brokenRot: THREE.Euler,
    restoredPos: THREE.Vector3,
    restoredRot: THREE.Euler
  ): CausalityNode => {
    const g = new THREE.Group();
    const slabMat = new THREE.MeshStandardMaterial({
      color: 0x334155,
      roughness: 0.45,
      metalness: 0.65,
    });
    const roseTrimMat = new THREE.MeshStandardMaterial({
      color: 0xf43f5e,
      emissive: 0xe11d48,
      emissiveIntensity: 1.1,
      roughness: 0.25,
    });
    const bodyBox = new THREE.Mesh(createBeveledBox(hx * 2, hy * 2, hz * 2, 0.05, 1), slabMat);
    bodyBox.castShadow = true;
    bodyBox.receiveShadow = true;
    g.add(bodyBox);

    const trim = new THREE.Mesh(new THREE.BoxGeometry(hx * 2.04, hy * 0.45, hz * 2.04), roseTrimMat);
    g.add(trim);

    g.position.copy(brokenPos);
    g.rotation.copy(brokenRot);
    scene.add(g);

    const { body } = physics.addKinematicBox(
      brokenPos.x,
      brokenPos.y,
      brokenPos.z,
      hx,
      hy,
      hz,
      0,
      0.95
    );

    const trailGeom = new THREE.BufferGeometry().setFromPoints([brokenPos, restoredPos]);
    const trailMat = new THREE.LineBasicMaterial({
      color: 0xf43f5e,
      transparent: true,
      opacity: 0.7,
    });
    const trail = new THREE.Line(trailGeom, trailMat);
    trail.visible = false;
    scene.add(trail);

    return {
      id,
      label,
      anchorPos: brokenPos.clone(),
      rewound: false,
      progress: 0,
      brokenPos,
      brokenRot,
      restoredPos,
      restoredRot,
      mesh: g,
      body,
      trailParticles: trail,
    };
  };

  // Atrium Cargo Lift (Floor 1 y=2.3 -> Floor 12 y=18.25)
  reality.addCausalityNode(
    createCausalityPlatform(
      'causality_spire_lift',
      'Atrium Cargo Lift',
      1.7,
      0.28,
      1.7,
      new THREE.Vector3(bx - 4.2, baseY + 0.35, bz + 5.2),
      new THREE.Euler(0.08, 0, -0.06),
      new THREE.Vector3(bx - 4.2, f12Y - 0.15, bz + 5.2),
      new THREE.Euler(0, 0, 0)
    )
  );

  // Shattered Security Slab blocking Entrance Steps -> Rewinds up into raised overhead canopy!
  reality.addCausalityNode(
    createCausalityPlatform(
      'causality_spire_gate',
      'Collapsed Security Slab',
      2.1,
      1.1,
      0.45,
      new THREE.Vector3(bx + 0.5, baseY + 1.15, bz + 6.4),
      new THREE.Euler(0.28, 0.12, 0.15),
      new THREE.Vector3(bx + 0.5, baseY + 5.4, bz + 6.4),
      new THREE.Euler(0, 0, 0)
    )
  );

  // Fallen Metro Overpass Arch on West Avenue (-56, 2.0, 14) -> Rewinds into raised pedestrian arch!
  reality.addCausalityNode(
    createCausalityPlatform(
      'causality_metro_arch',
      'Collapsed Metro Monolith',
      2.6,
      0.45,
      1.8,
      new THREE.Vector3(-56, baseY + 0.45, 14),
      new THREE.Euler(0.22, 0.15, -0.35),
      new THREE.Vector3(-56, baseY + 3.6, 14),
      new THREE.Euler(0, 0, 0)
    )
  );

  // -------------------------------------------------------------------------
  // 1B. Dual-Reality Spiral/Switchback Stairs (Floors 12 -> 20)
  // -------------------------------------------------------------------------
  const buildDualRealityNode = (
    id: string,
    label: string,
    anchorPos: THREE.Vector3,
    requiredPlane: 'A' | 'B',
    steps: Array<{ x: number; y: number; z: number; hx: number; hy: number; hz: number; rotY?: number }>
  ): DualRealityNode => {
    const solidMat = new THREE.MeshStandardMaterial({
      color: 0xf59e0b,
      emissive: 0x7c3aed,
      emissiveIntensity: 0.45,
      roughness: 0.25,
      metalness: 0.72,
    });
    const ghostMat = new THREE.MeshBasicMaterial({
      color: 0xa855f7,
      wireframe: true,
      transparent: true,
      opacity: 0.45,
    });

    const meshes: THREE.Mesh[] = [];
    const ghostMeshes: THREE.Mesh[] = [];
    const colliders: any[] = [];

    for (const st of steps) {
      const boxG = createBeveledBox(st.hx * 2, st.hy * 2, st.hz * 2, 0.04, 1);
      const m = new THREE.Mesh(boxG, solidMat);
      m.position.set(st.x, st.y, st.z);
      m.rotation.y = st.rotY ?? 0;
      m.castShadow = true;
      m.receiveShadow = true;
      scene.add(m);
      meshes.push(m);

      const gm = new THREE.Mesh(new THREE.BoxGeometry(st.hx * 2, st.hy * 2, st.hz * 2), ghostMat);
      gm.position.set(st.x, st.y, st.z);
      gm.rotation.y = st.rotY ?? 0;
      scene.add(gm);
      ghostMeshes.push(gm);

      const col = physics.addStaticBox(st.x, st.y, st.z, st.hx, st.hy, st.hz, st.rotY ?? 0, 0.95);
      colliders.push(col);
    }

    return {
      id,
      label,
      anchorPos,
      requiredPlane,
      transferredToA: false,
      meshes,
      ghostMeshes,
      colliders,
    };
  };

  // Switchback staircase steps rising from Floor 12 (y=18.33) -> Floor 20 (y=30.4)
  const spireStairSteps = [];
  const stairCount = 10;
  for (let i = 0; i < stairCount; i++) {
    const t = (i + 0.5) / stairCount;
    const sx = THREE.MathUtils.lerp(bx + 3.6, bx - 3.6, t);
    const sy = THREE.MathUtils.lerp(f12Y + 0.6, f20Y - 0.3, t);
    const sz = bz + 5.1;
    spireStairSteps.push({ x: sx, y: sy, z: sz, hx: 1.05, hy: 0.22, hz: 1.3 });
  }
  reality.addDualObject(
    buildDualRealityNode(
      'dual_tower_stairs',
      'Impossible Building Staircase (12F-20F)',
      new THREE.Vector3(bx, f12Y + 3, bz + 5.1),
      'B',
      spireStairSteps
    )
  );

  // =========================================================================
  // 2. FRACTURED CANAL BRIDGE (Dual-Reality A <-> B at x = 34, z = 0)
  // =========================================================================
  reality.addDualObject(
    buildDualRealityNode(
      'dual_canal_bridge',
      'Canal Bridge Center Span',
      new THREE.Vector3(34, 2.3, 0),
      'B',
      [{ x: 34, y: 1.85, z: 0, hx: 5.8, hy: 0.28, hz: 5.6 }]
    )
  );

  // =========================================================================
  // 3. UNDERGROUND METRO FAULT ENTRANCE (West Avenue x = -56, z = 24)
  // =========================================================================
  const metroGroup = new THREE.Group();
  metroGroup.position.set(-56, baseY, 24);
  const metroPortal = new THREE.Mesh(createBeveledBox(8.8, 4.2, 6.5, 0.08, 1), darkSteelMat);
  metroPortal.position.set(0, 2.1, 0);
  metroPortal.castShadow = true;
  metroGroup.add(metroPortal);
  const metroSign = new THREE.Mesh(
    new THREE.BoxGeometry(5.6, 1.0, 0.2),
    new THREE.MeshStandardMaterial({
      map: createSignCanvas('METRO · LINE 04', '#082f49', '#22d3ee'),
      emissive: 0x06b6d4,
      emissiveIntensity: 0.35,
    })
  );
  metroSign.position.set(0, 3.6, 3.35);
  metroGroup.add(metroSign);
  scene.add(metroGroup);
  physics.addStaticBox(-56, baseY + 2.1, 24, 4.4, 2.1, 3.2, 0, 0.85);

  reality.addDualObject(
    buildDualRealityNode(
      'dual_metro_walkway',
      'Metro Roof Observation Deck',
      new THREE.Vector3(-56, baseY + 4.4, 24),
      'B',
      [
        { x: -56, y: baseY + 2.0, z: 29.2, hx: 1.8, hy: 0.22, hz: 2.2 },
        { x: -56, y: baseY + 4.3, z: 24.0, hx: 4.5, hy: 0.25, hz: 3.4 },
      ]
    )
  );

  // =========================================================================
  // 4. SPATIAL FOLDING BRIDGES (Mechanic 01)
  // =========================================================================
  const createSpatialFoldBridge = (
    id: string,
    label: string,
    anchorPos: THREE.Vector3,
    segSpecs: Array<{
      hx: number;
      hy: number;
      hz: number;
      unfoldedPos: THREE.Vector3;
      unfoldedRot: THREE.Euler;
      foldedPos: THREE.Vector3;
      foldedRot: THREE.Euler;
    }>
  ): SpatialFoldNode => {
    const segMat = new THREE.MeshStandardMaterial({
      color: 0x1e293b,
      emissive: 0x0891b2,
      emissiveIntensity: 0.28,
      roughness: 0.35,
      metalness: 0.72,
    });

    const segments = segSpecs.map((sp) => {
      const m = new THREE.Mesh(createBeveledBox(sp.hx * 2, sp.hy * 2, sp.hz * 2, 0.04, 1), segMat);
      m.position.copy(sp.unfoldedPos);
      m.rotation.copy(sp.unfoldedRot);
      m.castShadow = true;
      m.receiveShadow = true;
      scene.add(m);

      const { body } = physics.addKinematicBox(
        sp.unfoldedPos.x,
        sp.unfoldedPos.y,
        sp.unfoldedPos.z,
        sp.hx,
        sp.hy,
        sp.hz,
        0,
        0.95
      );

      return {
        mesh: m,
        body,
        unfoldedPos: sp.unfoldedPos,
        unfoldedRot: sp.unfoldedRot,
        foldedPos: sp.foldedPos,
        foldedRot: sp.foldedRot,
      };
    });

    const beacon = new THREE.Mesh(
      new THREE.OctahedronGeometry(0.45, 0),
      new THREE.MeshStandardMaterial({
        color: 0x06b6d4,
        emissive: 0x06b6d4,
        emissiveIntensity: 1.6,
        roughness: 0.2,
      })
    );
    beacon.position.copy(anchorPos);
    scene.add(beacon);

    return {
      id,
      label,
      anchorPos,
      folded: false,
      progress: 0,
      segments,
      beacon,
    };
  };

  // Spatial Fold 1: Street Viaduct that folds upward into a walkable elevated Spire Ramp!
  const streetFoldSpecs = [];
  for (let i = 0; i < 5; i++) {
    const t = i / 4;
    streetFoldSpecs.push({
      hx: 1.6,
      hy: 0.25,
      hz: 1.8,
      unfoldedPos: new THREE.Vector3(-12, baseY + 0.18, -10 - i * 3.8),
      unfoldedRot: new THREE.Euler(0, 0, 0),
      foldedPos: new THREE.Vector3(-9.5, THREE.MathUtils.lerp(baseY + 0.8, baseY + 8.5, t), -14 - i * 2.7),
      foldedRot: new THREE.Euler(0.46, 0, 0),
    });
  }
  reality.addSpatialFold(
    createSpatialFoldBridge(
      'fold_street_viaduct',
      'Plaza Street Spatial Fold',
      new THREE.Vector3(-11, baseY + 1.4, -14),
      streetFoldSpecs
    )
  );

  // Spatial Fold 2: Floor 28 -> Floor 30 Apex Sky-Bridge inside The Impossible Building!
  const apexFoldSpecs = [];
  for (let i = 0; i < 4; i++) {
    const t = (i + 0.5) / 4;
    apexFoldSpecs.push({
      hx: 1.15,
      hy: 0.22,
      hz: 1.5,
      unfoldedPos: new THREE.Vector3(
        bx - 2.0 - i * 2.4,
        f28Y + 5.2 + (i % 2) * 2.5,
        bz + 3.6 + (i - 1.5) * 3.5
      ),
      unfoldedRot: new THREE.Euler(0.25 * i, 0.4 * i, 0.35),
      foldedPos: new THREE.Vector3(
        THREE.MathUtils.lerp(bx - 1.8, apexX + 2.2, t),
        THREE.MathUtils.lerp(f28Y + 0.3, apexY - 0.1, t),
        bz + 3.6
      ),
      foldedRot: new THREE.Euler(0, 0, -0.34),
    });
  }
  reality.addSpatialFold(
    createSpatialFoldBridge(
      'fold_apex_bridge',
      'Floor 30 Apex Sky-Bridge',
      new THREE.Vector3(bx - 2.2, f28Y + 1.4, bz + 4.0),
      apexFoldSpecs
    )
  );

  // =========================================================================
  // 5. DIMENSIONAL COMPRESSION CUBES (Mechanic 04)
  // =========================================================================
  reality.addCompressionNode(
    createCubeCompressionHelper(
      scene,
      physics,
      'comp_plaza_stair',
      'Plaza Compression Monolith',
      -22,
      baseY,
      -18,
      1.6,
      1.4,
      1.6,
      new THREE.Vector3(0.35, 0.35, 0.35),
      new THREE.Vector3(2.2, 2.5, 2.2),
      false
    )
  );

  reality.addCompressionNode(
    createCubeCompressionHelper(
      scene,
      physics,
      'comp_harbor_span',
      'Harbor Compression Block',
      60,
      baseY,
      -6,
      1.5,
      1.2,
      1.5,
      new THREE.Vector3(0.38, 0.38, 0.38),
      new THREE.Vector3(2.4, 2.0, 2.4),
      false
    )
  );

  reality.addCompressionNode(
    createCubeCompressionHelper(
      scene,
      physics,
      'comp_spire_step',
      'Atrium Compression Pylon',
      bx + 4.2,
      f12Y,
      bz + 4.2,
      1.1,
      1.0,
      1.1,
      new THREE.Vector3(0.35, 0.35, 0.35),
      new THREE.Vector3(1.6, 2.4, 1.6),
      false
    )
  );

  // =========================================================================
  // 6. EXPANDED METROPOLIS REALITY ANOMALY ZONES (District Landmarks)
  // =========================================================================
  // A. Elevated Expressway Fracture on North-East Ring (x = 138, y = 9.8, z = -215)
  reality.addDualObject(
    buildDualRealityNode(
      'dual_expressway_span',
      'NE Expressway Fracture (Reality B)',
      new THREE.Vector3(138, 9.8, -215),
      'B',
      [{ x: 138, y: 9.4, z: -215, hx: 10.2, hy: 0.42, hz: 6.2 }]
    )
  );

  // B. Grand Lake Park Compression Monolith (x = 12, y = 2.0, z = 190)
  reality.addCompressionNode(
    createCubeCompressionHelper(
      scene,
      physics,
      'comp_park_monolith',
      'Lakeside Compression Spire',
      12,
      baseY,
      190,
      1.5,
      1.4,
      1.5,
      new THREE.Vector3(0.4, 0.4, 0.4),
      new THREE.Vector3(2.2, 3.0, 2.2),
      false
    )
  );

  // C. Downtown CBD Skybridge Spatial Fold (x = -88, y = 2.2, z = -195)
  const cbdFoldSpecs = [];
  for (let i = 0; i < 4; i++) {
    const t = i / 3;
    cbdFoldSpecs.push({
      hx: 1.5,
      hy: 0.25,
      hz: 1.8,
      unfoldedPos: new THREE.Vector3(-88 - i * 4.2, baseY + 0.2, -195),
      unfoldedRot: new THREE.Euler(0, 0, 0),
      foldedPos: new THREE.Vector3(-88 - i * 3.2, THREE.MathUtils.lerp(baseY + 0.8, 12.5, t), -195),
      foldedRot: new THREE.Euler(0, 0, -0.44),
    });
  }
  reality.addSpatialFold(
    createSpatialFoldBridge(
      'fold_cbd_skybridge',
      'Downtown Financial Fold Ramp',
      new THREE.Vector3(-90, baseY + 1.4, -195),
      cbdFoldSpecs
    )
  );

  // D. Industrial Port Fallen Crane Ramp (x = 148, z = 58) — Causality Rewind [5]!
  reality.addCausalityNode(
    createCausalityPlatform(
      'causality_industrial_crane',
      'Port Gantry Crane Ramp',
      3.4,
      0.38,
      2.2,
      new THREE.Vector3(148, baseY + 0.42, 58),
      new THREE.Euler(0.14, 0.2, -0.25),
      new THREE.Vector3(148, baseY + 5.8, 58),
      new THREE.Euler(0, 0, 0)
    )
  );

  return { windowMaterials };
}
