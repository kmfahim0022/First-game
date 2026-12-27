import * as THREE from 'three';
import { createBeveledBox, createTubeFromPoints, mergeStaticGeometries } from '../modeling/GeometryBuilder';
import { PhysicsWorld } from '../physics/PhysicsWorld';
import {
  CANAL_BRIDGES_Z,
  ROAD_Y,
  ROUNDABOUTS,
  TUNNEL_SPEC,
} from './CityBlueprint';

export interface TrafficSignalGroup {
  nsRed: THREE.MeshStandardMaterial;
  nsAmber: THREE.MeshStandardMaterial;
  nsGreen: THREE.MeshStandardMaterial;
  ewRed: THREE.MeshStandardMaterial;
  ewAmber: THREE.MeshStandardMaterial;
  ewGreen: THREE.MeshStandardMaterial;
}

export interface MetroRoadBuildResult {
  group: THREE.Group;
  signals: TrafficSignalGroup;
  tunnelLights: THREE.MeshStandardMaterial[];
}

export function buildMetropolitanInfrastructure(
  roadMaterial: THREE.MeshStandardMaterial,
  sidewalkMat: THREE.MeshStandardMaterial,
  markingMat: THREE.MeshStandardMaterial,
  whiteMarkMat: THREE.MeshStandardMaterial,
  physics: PhysicsWorld
): MetroRoadBuildResult {
  const group = new THREE.Group();
  group.name = 'MetropolitanRoadNetwork';

  const steelMat = new THREE.MeshStandardMaterial({
    color: 0x334155,
    metalness: 0.84,
    roughness: 0.32,
  });
  const pylonConcreteMat = new THREE.MeshStandardMaterial({
    color: 0x64748b,
    roughness: 0.86,
    metalness: 0.06,
  });
  const barrierMat = new THREE.MeshStandardMaterial({
    color: 0x94a3b8,
    roughness: 0.78,
    metalness: 0.1,
  });

  const roadGeoms: THREE.BufferGeometry[] = [];
  const markGeoms: THREE.BufferGeometry[] = [];
  const whiteGeoms: THREE.BufferGeometry[] = [];
  const swGeoms: THREE.BufferGeometry[] = [];
  const concreteGeoms: THREE.BufferGeometry[] = [];
  const steelGeoms: THREE.BufferGeometry[] = [];

  const pushBox = (
    list: THREE.BufferGeometry[],
    w: number,
    h: number,
    d: number,
    x: number,
    y: number,
    z: number,
    ry = 0,
    rx = 0,
    rz = 0
  ) => {
    const g = createBeveledBox(w, h, d, 0.03, 1);
    if (rx !== 0) g.rotateX(rx);
    if (ry !== 0) g.rotateY(ry);
    if (rz !== 0) g.rotateZ(rz);
    g.translate(x, y, z);
    list.push(g);
  };

  const addMergedStrip = (
    cx: number,
    cz: number,
    width: number,
    length: number,
    rotY = 0,
    hasSidewalk = true,
    multiLane = false
  ) => {
    const p = new THREE.PlaneGeometry(width, length);
    p.rotateX(-Math.PI / 2);
    if (rotY !== 0) p.rotateY(rotY);
    p.translate(cx, ROAD_Y, cz);
    roadGeoms.push(p);

    const dashCount = Math.floor(length / 7.0);
    for (let i = 0; i < dashCount; i++) {
      const dz = -length * 0.5 + 3.5 + i * 7.0;
      const dg = new THREE.PlaneGeometry(multiLane ? 0.22 : 0.18, 2.8);
      dg.rotateX(-Math.PI / 2);
      dg.translate(0, 0.015, dz);
      if (rotY !== 0) dg.rotateY(rotY);
      dg.translate(cx, ROAD_Y, cz);
      markGeoms.push(dg);

      if (multiLane) {
        for (const lx of [-width * 0.25, width * 0.25]) {
          const wg = new THREE.PlaneGeometry(0.14, 2.4);
          wg.rotateX(-Math.PI / 2);
          wg.translate(lx, 0.015, dz);
          if (rotY !== 0) wg.rotateY(rotY);
          wg.translate(cx, ROAD_Y, cz);
          whiteGeoms.push(wg);
        }
      }
    }

    if (hasSidewalk) {
      for (const side of [-1, 1]) {
        const sw = createBeveledBox(1.9, 0.16, length, 0.02, 1);
        sw.translate(side * (width * 0.5 + 0.95), 0.07, 0);
        if (rotY !== 0) sw.rotateY(rotY);
        sw.translate(cx, ROAD_Y, cz);
        swGeoms.push(sw);
      }
    }
  };

  // 1. Expanded City Arterial Boulevards & Suburban Highways
  // Extended West Highway (-580..-74) & Far East Highway (94..580) on z = 0
  addMergedStrip(-327, 0, 12.2, 506, Math.PI / 2, true, true);
  addMergedStrip(337, 0, 12.2, 486, Math.PI / 2, true, true);

  // Extended Central Spine N-S (x = -18): North (-580..-66) & South (66..580)
  addMergedStrip(-18, -323, 11.4, 514, 0, true, true);
  addMergedStrip(-18, 323, 11.4, 514, 0, true, true);

  // Extended West Avenue (x = -56): North (-340..-50) & South (50..340)
  addMergedStrip(-56, -195, 8.6, 290, 0, true, false);
  addMergedStrip(-56, 195, 8.6, 290, 0, true, false);

  // Commercial / University Avenue (x = -150): North (-390..105) & South (225..390) - leaves tunnel dip open!
  addMergedStrip(-150, -142.5, 11.0, 495, 0, true, true);
  addMergedStrip(-150, 307.5, 11.0, 165, 0, true, true);

  // West Tech & Mall Avenue (x = -270, z = -350..350)
  addMergedStrip(-270, 0, 9.6, 700, 0, true, false);

  // East Harbor / Residential / Industrial Avenues
  addMergedStrip(76, -193, 9.4, 294, 0, true, false); // x = 76 north of Plaza
  addMergedStrip(195, 0, 10.6, 680, 0, true, true); // x = 195 Industrial & East Residential
  addMergedStrip(315, 20, 9.2, 560, 0, false, false); // x = 315 East Logistics Perimeter

  // Cross-City E-W Boulevards
  addMergedStrip(-161, -150, 11.8, 358, Math.PI / 2, true, true); // West Downtown CBD Blvd (-340..18)
  addMergedStrip(200, -150, 11.8, 300, Math.PI / 2, true, true); // East CBD/Residential Blvd (50..350)
  addMergedStrip(-161, -265, 10.4, 358, Math.PI / 2, true, false); // West North Skyline Blvd
  addMergedStrip(200, -265, 10.4, 300, Math.PI / 2, true, false); // East North Blvd
  addMergedStrip(-190, 150, 10.2, 416, Math.PI / 2, true, false); // University / Park Blvd (-398..18) (runs cleanly over tunnel roof!)
  addMergedStrip(-161, 310, 10.4, 358, Math.PI / 2, true, false); // South Suburban Parkway West
  addMergedStrip(200, 310, 10.4, 300, Math.PI / 2, true, false); // South Harbor Parkway East
  addMergedStrip(-200, -46, 8.4, 280, Math.PI / 2, true, false);
  addMergedStrip(-200, 46, 8.4, 280, Math.PI / 2, true, false);

  // Suburban Outer Loop Roads
  addMergedStrip(-410, 0, 8.4, 720, 0, false, false);
  addMergedStrip(410, 0, 8.4, 720, 0, false, false);
  addMergedStrip(0, -390, 8.4, 820, Math.PI / 2, false, false);
  addMergedStrip(0, 390, 8.4, 820, Math.PI / 2, false, false);

  // 2. Three Arch Steel Bridges spanning the Canal (z = -150, -265, 310) with Neon Guides
  const neonGuideMat = new THREE.MeshStandardMaterial({
    color: 0x22d3ee,
    emissive: 0x06b6d4,
    emissiveIntensity: 1.25,
    roughness: 0.2,
  });
  const neonAmberMat = new THREE.MeshStandardMaterial({
    color: 0xf59e0b,
    emissive: 0xd97706,
    emissiveIntensity: 1.15,
    roughness: 0.2,
  });
  const tunnelLights: THREE.MeshStandardMaterial[] = [neonGuideMat, neonAmberMat];

  for (const bz of CANAL_BRIDGES_Z) {
    if (bz === 0) continue; // Original fracture bridge already built by EnvironmentModeler + RealityEngine
    const deckW = 34;
    const deckD = 12.2;
    pushBox(swGeoms, deckW, 0.6, deckD, 34, ROAD_Y - 0.24, bz);
    const roadPlane = new THREE.PlaneGeometry(deckW, deckD - 1.8);
    roadPlane.rotateX(-Math.PI / 2);
    roadPlane.translate(34, ROAD_Y + 0.08, bz);
    roadGeoms.push(roadPlane);

    for (const sz of [-5.6, 5.6]) {
      const archPts = [
        new THREE.Vector3(18, ROAD_Y - 0.2, bz + sz),
        new THREE.Vector3(26, ROAD_Y + 4.2, bz + sz),
        new THREE.Vector3(34, ROAD_Y + 5.5, bz + sz),
        new THREE.Vector3(42, ROAD_Y + 4.2, bz + sz),
        new THREE.Vector3(50, ROAD_Y - 0.2, bz + sz),
      ];
      steelGeoms.push(createTubeFromPoints(archPts, 0.24, 20, 8, false));
      pushBox(steelGeoms, deckW + 0.4, 0.95, 0.24, 34, ROAD_Y + 0.56, bz + sz);
      const bridgeStrip = new THREE.Mesh(new THREE.BoxGeometry(deckW, 0.1, 0.1), neonGuideMat);
      bridgeStrip.position.set(34, ROAD_Y + 1.06, bz + sz);
      group.add(bridgeStrip);
      physics.addStaticBox(34, ROAD_Y + 0.68, bz + sz, deckW * 0.5, 0.65, 0.22, 0, 0.4);
    }
    physics.addStaticBox(34, ROAD_Y - 0.24, bz, deckW * 0.5, 0.3, deckD * 0.5, 0, 0.9);
  }

  // 3. Monumental Futuristic Roundabouts
  for (const rb of ROUNDABOUTS) {
    const ringGeom = new THREE.RingGeometry(rb.innerR, rb.outerR, 36);
    ringGeom.rotateX(-Math.PI / 2);
    ringGeom.translate(rb.x, ROAD_Y + 0.025, rb.z);
    roadGeoms.push(ringGeom);

    const dashRing = new THREE.RingGeometry(
      (rb.innerR + rb.outerR) * 0.5 - 0.14,
      (rb.innerR + rb.outerR) * 0.5 + 0.14,
      36
    );
    dashRing.rotateX(-Math.PI / 2);
    dashRing.translate(rb.x, ROAD_Y + 0.035, rb.z);
    whiteGeoms.push(dashRing);

    const islandPlinth = new THREE.CylinderGeometry(rb.innerR, rb.innerR + 0.4, 0.45, 24);
    islandPlinth.translate(rb.x, ROAD_Y + 0.22, rb.z);
    swGeoms.push(islandPlinth);

    const neonOrbRing = new THREE.Mesh(new THREE.TorusGeometry(rb.innerR - 0.35, 0.12, 8, 28), neonGuideMat);
    neonOrbRing.rotation.x = Math.PI / 2;
    neonOrbRing.position.set(rb.x, ROAD_Y + 0.48, rb.z);
    group.add(neonOrbRing);

    const monumentPed = new THREE.CylinderGeometry(1.8, 2.4, 1.4, 12);
    monumentPed.translate(rb.x, ROAD_Y + 1.0, rb.z);
    concreteGeoms.push(monumentPed);

    const spire = new THREE.ConeGeometry(1.2, 6.8, 6);
    spire.translate(rb.x, ROAD_Y + 5.1, rb.z);
    steelGeoms.push(spire);

    const spireTip = new THREE.Mesh(new THREE.OctahedronGeometry(0.65, 0), neonAmberMat);
    spireTip.position.set(rb.x, ROAD_Y + 9.2, rb.z);
    group.add(spireTip);

    physics.addStaticBox(rb.x, ROAD_Y + 2.5, rb.z, rb.innerR * 0.65, 2.5, rb.innerR * 0.65, 0, 0.7);
  }

  // 4. Elevated Ring Expressway (y = 9.8m around x = ±215, z = ±215) + Neon Edge Guides & Ramps!
  const elevY = 9.8;
  const elevSegments: Array<{ cx: number; cz: number; w: number; l: number; rotY: number }> = [
    // North Ring (split around x=140 for Dual-Reality Expressway Fracture!)
    { cx: -47, cz: -215, w: 12.6, l: 350, rotY: Math.PI / 2 }, // x = -222..128
    { cx: 185, cz: -215, w: 12.6, l: 74, rotY: Math.PI / 2 }, // x = 148..222
    // South Ring
    { cx: 0, cz: 215, w: 12.6, l: 444, rotY: Math.PI / 2 },
    // West Ring
    { cx: -215, cz: 0, w: 12.6, l: 430, rotY: 0 },
    // East Ring
    { cx: 215, cz: 0, w: 12.6, l: 430, rotY: 0 },
  ];

  for (const es of elevSegments) {
    const isEW = Math.abs(es.rotY) > 0.5;
    const spanX = isEW ? es.l : es.w;
    const spanZ = isEW ? es.w : es.l;

    // Concrete Box Girder Deck
    pushBox(concreteGeoms, spanX, 0.85, spanZ, es.cx, elevY - 0.42, es.cz);
    const topRoad = new THREE.PlaneGeometry(es.w - 1.4, es.l);
    topRoad.rotateX(-Math.PI / 2);
    if (es.rotY !== 0) topRoad.rotateY(es.rotY);
    topRoad.translate(es.cx, elevY + 0.02, es.cz);
    roadGeoms.push(topRoad);

    // Center median line
    const line = new THREE.PlaneGeometry(0.24, es.l - 4);
    line.rotateX(-Math.PI / 2);
    if (es.rotY !== 0) line.rotateY(es.rotY);
    line.translate(es.cx, elevY + 0.035, es.cz);
    markGeoms.push(line);

    // Side Jersey Guardrails + Glowing Cyan Neon Skyway Rails
    for (const side of [-1, 1]) {
      const gw = isEW ? es.l : 0.45;
      const gd = isEW ? 0.45 : es.l;
      const gx = es.cx + (isEW ? 0 : side * (es.w * 0.5 - 0.3));
      const gz = es.cz + (isEW ? side * (es.w * 0.5 - 0.3) : 0);
      pushBox(barrierMat === barrierMat ? concreteGeoms : concreteGeoms, gw, 0.85, gd, gx, elevY + 0.42, gz);
      const neonRail = new THREE.Mesh(
        new THREE.BoxGeometry(isEW ? es.l : 0.14, 0.12, isEW ? 0.14 : es.l),
        neonGuideMat
      );
      neonRail.position.set(gx, elevY + 0.9, gz);
      group.add(neonRail);
      physics.addStaticBox(gx, elevY + 0.42, gz, gw * 0.5, 0.42, gd * 0.5, 0, 0.4);
    }

    // Solid Deck Collider
    physics.addStaticBox(es.cx, elevY - 0.42, es.cz, spanX * 0.5, 0.42, spanZ * 0.5, 0, 0.9);

    // Support Concrete Columns spaced every 48m along deck
    const count = Math.max(2, Math.floor(es.l / 48));
    for (let i = 0; i <= count; i++) {
      const offset = -es.l * 0.5 + 18 + (i / count) * (es.l - 36);
      const px = es.cx + (isEW ? offset : 0);
      const pz = es.cz + (isEW ? 0 : offset);
      if (Math.abs(px + 18) < 9 || Math.abs(pz) < 9 || Math.abs(px - 34) < 16) continue;
      pushBox(concreteGeoms, 1.8, elevY - 1.5, 2.4, px, (elevY + 1.5) * 0.5, pz);
      physics.addStaticBox(px, (elevY + 1.5) * 0.5, pz, 0.9, (elevY - 1.5) * 0.5, 1.2, 0, 0.8);
    }
  }

  // Two Driveable On/Off Ramps connecting Ground Highways up to the Elevated Expressway (y=2.04 -> 9.8)
  const addSkywayRamp = (x: number, z: number, length: number, width: number, dirSign: number, axis: 'x' | 'z') => {
    const rise = elevY - ROAD_Y;
    const slopeAngle = Math.atan2(rise, length);
    const hyp = Math.hypot(length, rise);
    const midY = (elevY + ROAD_Y) * 0.5 - 0.25;

    const mesh = new THREE.Mesh(createBeveledBox(width, 0.5, hyp, 0.04, 1), sidewalkMat);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    const roadTop = new THREE.Mesh(new THREE.PlaneGeometry(width - 1.2, hyp), roadMaterial);
    roadTop.rotation.x = -Math.PI / 2;
    roadTop.position.y = 0.26;
    mesh.add(roadTop);

    for (const sx of [-1, 1]) {
      const strip = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.14, hyp), neonAmberMat);
      strip.position.set(sx * (width * 0.5 - 0.2), 0.34, 0);
      mesh.add(strip);
    }

    const ry = axis === 'z' ? (dirSign > 0 ? 0 : Math.PI) : dirSign > 0 ? Math.PI / 2 : -Math.PI / 2;
    mesh.position.set(x, midY, z);
    mesh.rotation.order = 'YXZ';
    mesh.rotation.y = ry;
    mesh.rotation.x = -slopeAngle;
    group.add(mesh);

    const q = new THREE.Quaternion().setFromEuler(mesh.rotation);
    const bodyDesc = physics.rapier.RigidBodyDesc.fixed()
      .setTranslation(x, midY, z)
      .setRotation({ x: q.x, y: q.y, z: q.z, w: q.w });
    const body = physics.world.createRigidBody(bodyDesc);
    const col = physics.rapier.ColliderDesc.cuboid(width * 0.5, 0.26, hyp * 0.5).setFriction(0.95);
    physics.world.createCollider(col, body);
  };

  addSkywayRamp(-204, -155, 58, 7.6, -1, 'z');
  addSkywayRamp(204, -155, 58, 7.6, -1, 'z');
  pushBox(concreteGeoms, 16, 0.8, 12, -208, elevY - 0.42, -196);
  physics.addStaticBox(-208, elevY - 0.42, -196, 8, 0.4, 6, 0, 0.9);
  pushBox(concreteGeoms, 16, 0.8, 12, 208, elevY - 0.42, -196);
  physics.addStaticBox(208, elevY - 0.42, -196, 8, 0.4, 6, 0, 0.9);

  // 4b. High-Altitude NEXORA Monorail Spine (z = -96, y = 18.5m, x = -340..340)
  const monoY = 18.5;
  const monoZ = -96;
  pushBox(steelGeoms, 680, 0.9, 1.4, 0, monoY - 0.45, monoZ);
  const monoRailGlow = new THREE.Mesh(new THREE.BoxGeometry(680, 0.14, 1.56), neonGuideMat);
  monoRailGlow.position.set(0, monoY + 0.04, monoZ);
  group.add(monoRailGlow);
  for (const px of [-310, -210, -105, 10, 135, 255]) {
    pushBox(concreteGeoms, 1.35, monoY - ROAD_Y, 1.6, px, (monoY + ROAD_Y) * 0.5, monoZ);
    physics.addStaticBox(px, (monoY + ROAD_Y) * 0.5, monoZ, 0.68, (monoY - ROAD_Y) * 0.5, 0.8, 0, 0.8);
  }

  // 5. Underground Metro Station & Subterranean Cyber-Parking Vault along x = -150, z = 105..225
  const tunnelCeilingMat = new THREE.MeshStandardMaterial({
    color: 0xe0f2fe,
    emissive: 0x22d3ee,
    emissiveIntensity: 1.55,
    roughness: 0.2,
  });
  tunnelLights.push(tunnelCeilingMat);

  const tx = TUNNEL_SPEC.x;
  const tzMid = (TUNNEL_SPEC.zFlatStart + TUNNEL_SPEC.zFlatEnd) * 0.5;
  const tLen = TUNNEL_SPEC.zFlatEnd - TUNNEL_SPEC.zFlatStart; // 66m enclosed tunnel vault!
  // Surface Road Roof Deck spanning right over the sunken tunnel so overhead University Blvd crosses cleanly!
  pushBox(concreteGeoms, TUNNEL_SPEC.halfWidth * 2 + 2.4, 0.55, tLen + 10, tx, ROAD_Y - 0.28, tzMid);
  physics.addStaticBox(tx, ROAD_Y - 0.28, tzMid, TUNNEL_SPEC.halfWidth + 1.2, 0.28, (tLen + 10) * 0.5, 0, 0.9);

  // Tunnel Concrete Side Walls, Glowing Sub-Level Metro Platform & Parking Bays
  for (const sx of [-1, 1]) {
    pushBox(concreteGeoms, 0.8, 5.4, tLen + 10, tx + sx * (TUNNEL_SPEC.halfWidth + 0.5), -0.6, tzMid);
    physics.addStaticBox(tx + sx * (TUNNEL_SPEC.halfWidth + 0.5), -0.6, tzMid, 0.4, 2.7, (tLen + 10) * 0.5, 0, 0.7);
    const wallNeon = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.14, tLen + 6), sx < 0 ? neonGuideMat : neonAmberMat);
    wallNeon.position.set(tx + sx * (TUNNEL_SPEC.halfWidth - 0.05), -0.8, tzMid);
    group.add(wallNeon);
  }

  // Raised Walkable Underground Metro Boarding Platform along West Wall (-156.1..-154.0)
  pushBox(swGeoms, 2.3, 0.52, tLen - 6, tx - 5.4, TUNNEL_SPEC.floorY + 0.26, tzMid);
  physics.addStaticBox(tx - 5.4, TUNNEL_SPEC.floorY + 0.26, tzMid, 1.15, 0.26, (tLen - 6) * 0.5, 0, 0.9);
  const platSafetyLine = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.04, tLen - 6), neonAmberMat);
  platSafetyLine.position.set(tx - 4.35, TUNNEL_SPEC.floorY + 0.53, tzMid);
  group.add(platSafetyLine);

  // Subterranean Parking Stall Bays & Metro Ticket Kiosks along East Wall
  for (let pz = TUNNEL_SPEC.zFlatStart + 10; pz <= TUNNEL_SPEC.zFlatEnd - 10; pz += 14) {
    const bayLine = new THREE.Mesh(new THREE.PlaneGeometry(3.2, 0.16), whiteMarkMat);
    bayLine.rotation.x = -Math.PI / 2;
    bayLine.position.set(tx + 5.0, TUNNEL_SPEC.floorY + 0.06, pz);
    group.add(bayLine);

    const kiosk = new THREE.Mesh(createBeveledBox(0.55, 1.85, 0.9, 0.03, 1), steelMat);
    kiosk.position.set(tx - 5.8, TUNNEL_SPEC.floorY + 1.4, pz);
    group.add(kiosk);
    const kioskScreen = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.65, 0.62), neonGuideMat);
    kioskScreen.position.set(tx - 5.5, TUNNEL_SPEC.floorY + 1.6, pz);
    group.add(kioskScreen);
  }

  // Metro Station Portal Signage Beams at North & South Tunnel Entrances
  const signCanvas = document.createElement('canvas');
  signCanvas.width = 512;
  signCanvas.height = 96;
  const sCtx = signCanvas.getContext('2d')!;
  sCtx.fillStyle = '#050b16';
  sCtx.fillRect(0, 0, 512, 96);
  sCtx.strokeStyle = '#22d3ee';
  sCtx.lineWidth = 4;
  sCtx.strokeRect(4, 4, 504, 88);
  sCtx.fillStyle = '#f8fafc';
  sCtx.font = 'bold 30px sans-serif';
  sCtx.textAlign = 'center';
  sCtx.textBaseline = 'middle';
  sCtx.fillText('NEXORA METRO · SUB-LEVEL B1 PARKING', 256, 49);
  const metroTex = new THREE.CanvasTexture(signCanvas);
  metroTex.colorSpace = THREE.SRGBColorSpace;
  const metroSignMat = new THREE.MeshStandardMaterial({
    map: metroTex,
    emissive: 0xffffff,
    emissiveMap: metroTex,
    emissiveIntensity: 0.78,
    roughness: 0.25,
  });
  for (const portalZ of [TUNNEL_SPEC.zFlatStart - 4.5, TUNNEL_SPEC.zFlatEnd + 4.5]) {
    const portalSign = new THREE.Mesh(new THREE.BoxGeometry(11.6, 1.15, 0.35), metroSignMat);
    portalSign.position.set(tx, ROAD_Y - 0.85, portalZ);
    group.add(portalSign);
  }

  const flatFloor = new THREE.PlaneGeometry(TUNNEL_SPEC.halfWidth * 1.85, tLen);
  flatFloor.rotateX(-Math.PI / 2);
  flatFloor.translate(tx, TUNNEL_SPEC.floorY + 0.05, tzMid);
  roadGeoms.push(flatFloor);

  for (let lz = TUNNEL_SPEC.zFlatStart + 6; lz < TUNNEL_SPEC.zFlatEnd; lz += 11) {
    const strip = new THREE.Mesh(new THREE.BoxGeometry(4.2, 0.14, 1.4), tunnelCeilingMat);
    strip.position.set(tx, ROAD_Y - 0.65, lz);
    group.add(strip);
  }

  // Merge all static road / sidewalk / marking / concrete / steel batches
  const flushBatch = (geoms: THREE.BufferGeometry[], mat: THREE.Material, cast = false) => {
    if (geoms.length === 0) return;
    const merged = mergeStaticGeometries(geoms);
    for (const g of geoms) g.dispose();
    const m = new THREE.Mesh(merged, mat);
    m.castShadow = cast;
    m.receiveShadow = true;
    group.add(m);
  };

  flushBatch(roadGeoms, roadMaterial, false);
  flushBatch(markGeoms, markingMat, false);
  flushBatch(whiteGeoms, whiteMarkMat, false);
  flushBatch(swGeoms, sidewalkMat, false);
  flushBatch(concreteGeoms, pylonConcreteMat, true);
  flushBatch(steelGeoms, steelMat, true);

  // 6. Working 4-Way Traffic Signals at Major Intersections
  const signals: TrafficSignalGroup = {
    nsRed: new THREE.MeshStandardMaterial({ color: 0x220505, emissive: 0xef4444, emissiveIntensity: 0 }),
    nsAmber: new THREE.MeshStandardMaterial({ color: 0x2a1802, emissive: 0xf59e0b, emissiveIntensity: 0 }),
    nsGreen: new THREE.MeshStandardMaterial({ color: 0x052e16, emissive: 0x22c55e, emissiveIntensity: 1.6 }),
    ewRed: new THREE.MeshStandardMaterial({ color: 0x220505, emissive: 0xef4444, emissiveIntensity: 1.6 }),
    ewAmber: new THREE.MeshStandardMaterial({ color: 0x2a1802, emissive: 0xf59e0b, emissiveIntensity: 0 }),
    ewGreen: new THREE.MeshStandardMaterial({ color: 0x052e16, emissive: 0x22c55e, emissiveIntensity: 0 }),
  };

  const signalIntersections: Array<[number, number]> = [
    [-18, 0],
    [-18, -265],
    [-150, -150],
    [195, 0],
    [195, -150],
    [-270, 0],
  ];

  const lensGeom = new THREE.SphereGeometry(0.14, 8, 8);
  const housingMat = new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.4, metalness: 0.7 });

  for (const [ix, iz] of signalIntersections) {
    for (const [ox, oz, isNS] of [
      [-7.2, -7.2, true],
      [7.2, 7.2, false],
    ] as Array<[number, number, boolean]>) {
      const sg = new THREE.Group();
      sg.position.set(ix + ox, ROAD_Y, iz + oz);
      sg.rotation.y = isNS ? 0 : Math.PI / 2;

      const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.13, 5.8, 8), steelMat);
      mast.position.y = 2.9;
      sg.add(mast);

      const arm = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.14, 4.2), steelMat);
      arm.position.set(0, 5.65, 2.0);
      sg.add(arm);

      const box = new THREE.Mesh(new THREE.BoxGeometry(0.36, 1.05, 0.42), housingMat);
      box.position.set(0, 5.2, 3.6);
      sg.add(box);

      const rMat = isNS ? signals.nsRed : signals.ewRed;
      const aMat = isNS ? signals.nsAmber : signals.ewAmber;
      const gMat = isNS ? signals.nsGreen : signals.ewGreen;

      [
        [5.5, rMat],
        [5.2, aMat],
        [4.9, gMat],
      ].forEach(([ly, mat]) => {
        const b1 = new THREE.Mesh(lensGeom, mat as THREE.Material);
        b1.position.set(0, ly as number, 3.8);
        sg.add(b1);
        const b2 = new THREE.Mesh(lensGeom, mat as THREE.Material);
        b2.position.set(0, ly as number, 3.4);
        sg.add(b2);
      });

      group.add(sg);
    }
  }

  return { group, signals, tunnelLights };
}
