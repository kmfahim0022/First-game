import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import {
  ArrowLeft,
  Check,
  Play,
  RotateCcw,
  RotateCw,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { CharacterCustomization, CharacterGender } from '../core/types';
import {
  ACCESSORY_OPTIONS,
  CLOTHING_COLORS,
  getDefaultCharacter,
  HAIR_COLORS,
  HAIR_STYLE_OPTIONS,
  PANTS_STYLE_OPTIONS,
  SHOE_STYLE_OPTIONS,
  SKIN_FINISH_OPTIONS,
  SKIN_TONES,
  TOP_STYLE_OPTIONS,
} from '../characters/CharacterPresets';
import {
  createDetailedHuman,
  DetailedHumanResult,
  disposeDetailedHuman,
} from '../modeling/CharacterModeler';
import { CharacterRig } from '../characters/CharacterRig';
import { CharacterAnimation } from '../characters/CharacterAnimation';

interface CharacterSelectModalProps {
  initialProfile: CharacterCustomization;
  onConfirmCharacter: (profile: CharacterCustomization) => void;
  onEnterWorld: (profile: CharacterCustomization) => void;
  onBack: () => void;
}

type StudioTab = 'appearance' | 'outfit' | 'palette';

const EYE_COLORS: Array<{ label: string; hex: number }> = [
  { label: 'Steel Blue', hex: 0x3b6e8c },
  { label: 'Emerald', hex: 0x2e7d6b },
  { label: 'Amber Hazel', hex: 0x8b5e34 },
  { label: 'Deep Onyx', hex: 0x231f20 },
];

function toCssHex(hex: number): string {
  return `#${hex.toString(16).padStart(6, '0')}`;
}

export const CharacterSelectModal: React.FC<CharacterSelectModalProps> = ({
  initialProfile,
  onConfirmCharacter,
  onEnterWorld,
  onBack,
}) => {
  const [profile, setProfile] = useState<CharacterCustomization>(() => ({ ...initialProfile }));
  const [activeTab, setActiveTab] = useState<StudioTab>('appearance');
  const [autoRotate, setAutoRotate] = useState(true);
  const [closeUp, setCloseUp] = useState(false);
  const [confirmedSaved, setConfirmedSaved] = useState(false);

  const previewMountRef = useRef<HTMLDivElement | null>(null);
  const yawRef = useRef(0.28);
  const autoRotateRef = useRef(true);
  const closeUpRef = useRef(false);
  const sceneRef = useRef<THREE.Scene | null>(null);
  const humanRef = useRef<DetailedHumanResult | null>(null);
  const rigRef = useRef<CharacterRig | null>(null);
  const animRef = useRef<CharacterAnimation | null>(null);

  useEffect(() => {
    autoRotateRef.current = autoRotate;
  }, [autoRotate]);

  useEffect(() => {
    closeUpRef.current = closeUp;
  }, [closeUp]);

  // Mount isolated Three.js character studio viewport
  useEffect(() => {
    const mount = previewMountRef.current;
    if (!mount) return;

    const width = Math.max(240, mount.clientWidth);
    const height = Math.max(220, mount.clientHeight);

    const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    const gl = renderer.getContext();
    const dbg = gl.getExtension('WEBGL_debug_renderer_info');
    const rendererStr = dbg ? String(gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) ?? '') : '';
    const isSoftwareGl = /swiftshader|llvmpipe|softpipe|mesa/i.test(rendererStr);

    renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(width, height);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.12;
    renderer.shadowMap.enabled = !isSoftwareGl;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    mount.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x091120);
    scene.fog = new THREE.FogExp2(0x091120, 0.045);
    sceneRef.current = scene;

    const pmrem = new THREE.PMREMGenerator(renderer);
    const envRT = pmrem.fromScene(new RoomEnvironment(), 0.04);
    scene.environment = envRT.texture;
    scene.environmentIntensity = 0.72;

    const camera = new THREE.PerspectiveCamera(36, width / height, 0.1, 40);
    camera.position.set(0, 1.18, 3.05);
    camera.lookAt(0, 0.96, 0);

    // 3-point studio illumination
    const hemiLight = new THREE.HemisphereLight(0xdbeafe, 0x0f172a, 0.75);
    scene.add(hemiLight);

    const keyLight = new THREE.DirectionalLight(0xfff6e8, 1.65);
    keyLight.position.set(2.8, 4.2, 3.2);
    keyLight.castShadow = !isSoftwareGl;
    keyLight.shadow.mapSize.set(1024, 1024);
    keyLight.shadow.bias = -0.0004;
    scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight(0x22d3ee, 1.2);
    rimLight.position.set(-2.6, 2.8, -2.5);
    scene.add(rimLight);

    const fillLight = new THREE.DirectionalLight(0xa855f7, 0.45);
    fillLight.position.set(2.4, 1.5, -2.2);
    scene.add(fillLight);

    // Cyber holographic turntable pedestal
    const stageMat = new THREE.MeshStandardMaterial({
      color: 0x111a2e,
      roughness: 0.42,
      metalness: 0.68,
    });
    const ringMat = new THREE.MeshStandardMaterial({
      color: 0x06b6d4,
      emissive: 0x0891b2,
      emissiveIntensity: 1.4,
      roughness: 0.25,
    });
    const baseDisc = new THREE.Mesh(new THREE.CylinderGeometry(0.86, 0.96, 0.12, 36), stageMat);
    baseDisc.position.y = -0.06;
    baseDisc.receiveShadow = true;
    scene.add(baseDisc);

    const neonRing = new THREE.Mesh(new THREE.TorusGeometry(0.84, 0.015, 8, 48), ringMat);
    neonRing.rotation.x = Math.PI / 2;
    neonRing.position.y = 0.005;
    scene.add(neonRing);

    const outerTickRing = new THREE.Mesh(
      new THREE.TorusGeometry(1.12, 0.008, 6, 48),
      new THREE.MeshBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.35 })
    );
    outerTickRing.rotation.x = Math.PI / 2;
    outerTickRing.position.y = -0.08;
    scene.add(outerTickRing);

    // Initial human spawn
    const initialHuman = createDetailedHuman(profile);
    initialHuman.root.rotation.y = yawRef.current;
    scene.add(initialHuman.root);
    humanRef.current = initialHuman;
    rigRef.current = new CharacterRig(initialHuman);
    animRef.current = new CharacterAnimation(initialHuman);

    let dragging = false;
    let lastX = 0;

    const onPointerDown = (e: PointerEvent) => {
      dragging = true;
      lastX = e.clientX;
      setAutoRotate(false);
    };
    const onPointerMove = (e: PointerEvent) => {
      if (!dragging) return;
      const dx = e.clientX - lastX;
      lastX = e.clientX;
      yawRef.current += dx * 0.012;
    };
    const onPointerUp = () => {
      dragging = false;
    };

    renderer.domElement.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', onPointerUp);

    const ro = new ResizeObserver((entries) => {
      const entry = entries[0];
      if (!entry) return;
      const w = Math.max(200, Math.floor(entry.contentRect.width));
      const h = Math.max(200, Math.floor(entry.contentRect.height));
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    });
    ro.observe(mount);

    let rafId = 0;
    let prevTime = performance.now();
    const startTime = prevTime;

    const animate = () => {
      rafId = requestAnimationFrame(animate);
      const now = performance.now();
      const dt = Math.min(0.05, Math.max(0.001, (now - prevTime) / 1000));
      const elapsed = (now - startTime) / 1000;
      prevTime = now;

      if (autoRotateRef.current && !dragging) {
        yawRef.current += dt * 0.42;
      }

      if (humanRef.current) {
        humanRef.current.root.rotation.y = yawRef.current;
      }
      if (animRef.current) {
        animRef.current.setLocomotionState(0, true, false, false, false);
        animRef.current.update(dt);
      }
      if (rigRef.current) {
        rigRef.current.updateProceduralDetails(dt, elapsed, false);
      }

      outerTickRing.rotation.z = elapsed * 0.18;

      const targetCamZ = closeUpRef.current ? 1.35 : 2.95;
      const targetCamY = closeUpRef.current ? 1.54 : 1.12;
      const targetLookY = closeUpRef.current ? 1.48 : 0.94;
      camera.position.z = THREE.MathUtils.damp(camera.position.z, targetCamZ, 7, dt);
      camera.position.y = THREE.MathUtils.damp(camera.position.y, targetCamY, 7, dt);
      camera.lookAt(0, targetLookY, 0);

      renderer.render(scene, camera);
    };
    animate();

    return () => {
      cancelAnimationFrame(rafId);
      ro.disconnect();
      renderer.domElement.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUp);

      if (humanRef.current) {
        scene.remove(humanRef.current.root);
        disposeDetailedHuman(humanRef.current);
        humanRef.current = null;
      }
      scene.traverse((obj) => {
        const m = obj as THREE.Mesh;
        if (m.geometry) m.geometry.dispose();
        const mats = Array.isArray(m.material) ? m.material : m.material ? [m.material] : [];
        mats.forEach((mat) => mat.dispose());
      });
      envRT.dispose();
      pmrem.dispose();
      renderer.dispose();
      if (renderer.domElement.parentNode === mount) {
        mount.removeChild(renderer.domElement);
      }
      sceneRef.current = null;
      rigRef.current = null;
      animRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Live rebuild procedural character mesh whenever customization changes
  useEffect(() => {
    const scene = sceneRef.current;
    if (!scene) return;

    if (humanRef.current) {
      scene.remove(humanRef.current.root);
      disposeDetailedHuman(humanRef.current);
    }

    const nextHuman = createDetailedHuman(profile);
    nextHuman.root.rotation.y = yawRef.current;
    scene.add(nextHuman.root);
    humanRef.current = nextHuman;
    rigRef.current = new CharacterRig(nextHuman);
    animRef.current = new CharacterAnimation(nextHuman);
    setConfirmedSaved(false);
  }, [profile]);

  const updateProfile = (patch: Partial<CharacterCustomization>) => {
    setProfile((prev) => ({ ...prev, ...patch }));
  };

  const handleSelectGender = (gender: CharacterGender) => {
    if (profile.gender === gender) return;
    setProfile(getDefaultCharacter(gender));
  };

  const handleConfirm = () => {
    onConfirmCharacter(profile);
    setConfirmedSaved(true);
  };

  return (
    <div className="fixed inset-0 z-30 flex flex-col lg:flex-row bg-slate-950 text-slate-100 select-none">
      {/* LEFT / TOP: 3D INTERACTIVE CHARACTER PREVIEW */}
      <div className="relative h-[42vh] min-h-[260px] lg:h-full lg:flex-1 bg-slate-950 overflow-hidden">
        <div ref={previewMountRef} className="w-full h-full touch-none cursor-grab active:cursor-grabbing" />

        {/* Preview Header Overlay */}
        <div className="absolute top-3 left-3 right-3 flex items-center justify-between pointer-events-none">
          <button
            type="button"
            onClick={onBack}
            className="pointer-events-auto flex items-center gap-2 min-h-[44px] px-3.5 py-2 rounded-lg bg-slate-900/92 border border-white/15 text-slate-100 text-xs font-semibold hover:bg-slate-800 transition-colors"
          >
            <ArrowLeft className="w-4 h-4 text-cyan-400" />
            <span>Main Menu</span>
          </button>

          <div className="px-3 py-1.5 rounded-lg bg-slate-900/90 border border-white/12 text-right">
            <div className="font-display font-bold text-xs tracking-wider text-cyan-300 uppercase">
              NEXORA Identity Studio
            </div>
            <div className="text-[11px] font-mono-tabular text-slate-400">
              Drag preview to rotate · {profile.gender === 'female' ? 'Female Rig' : 'Male Rig'}
            </div>
          </div>
        </div>

        {/* Preview Rotation & Camera Zoom Controls */}
        <div className="absolute bottom-3 left-1/2 -translate-x-1/2 flex items-center gap-2 bg-slate-900/92 border border-white/15 rounded-xl p-1.5">
          <button
            type="button"
            onClick={() => {
              setAutoRotate(false);
              yawRef.current -= 0.55;
            }}
            className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-100"
            aria-label="Rotate Character Left"
            title="Rotate Left"
          >
            <RotateCcw className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() => setAutoRotate((v) => !v)}
            className={`min-h-[44px] px-3.5 rounded-lg text-xs font-semibold border transition-colors whitespace-nowrap ${
              autoRotate
                ? 'bg-cyan-500/20 border-cyan-400/50 text-cyan-300'
                : 'bg-slate-800 border-white/10 text-slate-300'
            }`}
          >
            {autoRotate ? 'Spin On' : 'Spin Off'}
          </button>
          <button
            type="button"
            onClick={() => {
              setAutoRotate(false);
              yawRef.current += 0.55;
            }}
            className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-100"
            aria-label="Rotate Character Right"
            title="Rotate Right"
          >
            <RotateCw className="w-4 h-4" />
          </button>
          <div className="w-px h-6 bg-white/15 mx-0.5" />
          <button
            type="button"
            onClick={() => setCloseUp((v) => !v)}
            className={`min-h-[44px] px-3 flex items-center gap-1.5 rounded-lg text-xs font-semibold border transition-colors whitespace-nowrap ${
              closeUp
                ? 'bg-amber-500 text-slate-950 border-amber-300'
                : 'bg-slate-800 border-white/10 text-slate-200 hover:bg-slate-700'
            }`}
            aria-label="Toggle Face Close-Up"
          >
            {closeUp ? <ZoomOut className="w-4 h-4" /> : <ZoomIn className="w-4 h-4" />}
            <span>{closeUp ? 'Full Body' : 'Close-Up'}</span>
          </button>
        </div>
      </div>

      {/* RIGHT / BOTTOM: CHARACTER SELECTION & CUSTOMIZATION PANEL */}
      <div className="flex-1 lg:flex-none lg:w-[448px] flex flex-col bg-slate-900 border-t lg:border-t-0 lg:border-l border-white/12 min-h-0">
        {/* Gender Selector */}
        <div className="p-4 border-b border-white/10 space-y-2.5">
          <div className="flex items-center justify-between">
            <h2 className="font-display font-bold text-base tracking-wide text-slate-100">
              Select Playable Character
            </h2>
            {confirmedSaved && (
              <span className="text-xs font-semibold text-emerald-400 flex items-center gap-1">
                <Check className="w-3.5 h-3.5" />
                Saved
              </span>
            )}
          </div>
          <div className="grid grid-cols-2 gap-2.5">
            <button
              type="button"
              onClick={() => handleSelectGender('male')}
              className={`min-h-[46px] px-4 py-2.5 rounded-xl font-display font-bold text-sm tracking-wide border transition-colors ${
                profile.gender === 'male'
                  ? 'bg-cyan-500 text-slate-950 border-cyan-300'
                  : 'bg-slate-950/75 text-slate-200 border-white/15 hover:bg-slate-800'
              }`}
            >
              Male Character
            </button>
            <button
              type="button"
              onClick={() => handleSelectGender('female')}
              className={`min-h-[46px] px-4 py-2.5 rounded-xl font-display font-bold text-sm tracking-wide border transition-colors ${
                profile.gender === 'female'
                  ? 'bg-cyan-500 text-slate-950 border-cyan-300'
                  : 'bg-slate-950/75 text-slate-200 border-white/15 hover:bg-slate-800'
              }`}
            >
              Female Character
            </button>
          </div>
        </div>

        {/* Customization Section Tabs */}
        <div className="grid grid-cols-3 gap-1.5 px-4 py-2.5 border-b border-white/10 bg-slate-950/40">
          {(
            [
              ['appearance', 'Hair & Skin'],
              ['outfit', 'Clothing & Gear'],
              ['palette', 'Colors'],
            ] as Array<[StudioTab, string]>
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => setActiveTab(id)}
              className={`min-h-[40px] px-2 rounded-lg text-xs font-semibold transition-colors ${
                activeTab === id
                  ? 'bg-amber-500 text-slate-950'
                  : 'bg-slate-800/80 text-slate-300 hover:bg-slate-800'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        {/* Scrollable Customization Controls */}
        <div className="flex-1 overflow-y-auto p-4 space-y-5">
          {activeTab === 'appearance' && (
            <>
              <div>
                <div className="text-xs font-semibold text-slate-300 mb-2">Hairstyle</div>
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                  {HAIR_STYLE_OPTIONS.map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => updateProfile({ hairStyle: opt.id })}
                      className={`min-h-[42px] px-2.5 py-2 rounded-lg text-xs font-medium border transition-colors ${
                        profile.hairStyle === opt.id
                          ? 'bg-cyan-500 text-slate-950 border-cyan-300 font-bold'
                          : 'bg-slate-950/65 text-slate-200 border-white/12 hover:bg-slate-800'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <div className="text-xs font-semibold text-slate-300 mb-2">Hair Color</div>
                <div className="flex flex-wrap gap-2.5">
                  {HAIR_COLORS.map((c) => (
                    <button
                      key={c.label}
                      type="button"
                      onClick={() => updateProfile({ hairColor: c.hex })}
                      title={c.label}
                      aria-label={`Hair color ${c.label}`}
                      className={`w-10 h-10 rounded-lg border-2 transition-transform ${
                        profile.hairColor === c.hex
                          ? 'border-cyan-400 scale-105'
                          : 'border-white/20 hover:border-white/50'
                      }`}
                      style={{ backgroundColor: toCssHex(c.hex) }}
                    />
                  ))}
                </div>
              </div>

              <div>
                <div className="text-xs font-semibold text-slate-300 mb-2">Skin Tone</div>
                <div className="flex flex-wrap gap-2.5">
                  {SKIN_TONES.map((s) => (
                    <button
                      key={s.label}
                      type="button"
                      onClick={() => updateProfile({ skinColor: s.hex })}
                      title={s.label}
                      aria-label={`Skin tone ${s.label}`}
                      className={`w-10 h-10 rounded-lg border-2 transition-transform ${
                        profile.skinColor === s.hex
                          ? 'border-cyan-400 scale-105'
                          : 'border-white/20 hover:border-white/50'
                      }`}
                      style={{ backgroundColor: toCssHex(s.hex) }}
                    />
                  ))}
                </div>
              </div>

              <div>
                <div className="text-xs font-semibold text-slate-300 mb-2">Skin Finish</div>
                <div className="grid grid-cols-3 gap-2">
                  {SKIN_FINISH_OPTIONS.map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => updateProfile({ skinFinish: opt.id })}
                      className={`min-h-[40px] px-2 rounded-lg text-xs font-medium border transition-colors ${
                        profile.skinFinish === opt.id
                          ? 'bg-cyan-500 text-slate-950 border-cyan-300 font-bold'
                          : 'bg-slate-950/65 text-slate-200 border-white/12 hover:bg-slate-800'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <div className="text-xs font-semibold text-slate-300 mb-2">Eye Color</div>
                <div className="flex flex-wrap gap-2.5">
                  {EYE_COLORS.map((ec) => (
                    <button
                      key={ec.label}
                      type="button"
                      onClick={() => updateProfile({ eyeColor: ec.hex })}
                      className={`min-h-[40px] flex items-center gap-2 px-3 rounded-lg text-xs font-medium border ${
                        profile.eyeColor === ec.hex
                          ? 'bg-slate-800 border-cyan-400 text-cyan-200'
                          : 'bg-slate-950/65 border-white/12 text-slate-300 hover:bg-slate-800'
                      }`}
                    >
                      <span
                        className="w-3.5 h-3.5 rounded-full border border-white/30"
                        style={{ backgroundColor: toCssHex(ec.hex) }}
                      />
                      <span>{ec.label}</span>
                    </button>
                  ))}
                </div>
              </div>
            </>
          )}

          {activeTab === 'outfit' && (
            <>
              <div>
                <div className="text-xs font-semibold text-slate-300 mb-2">Shirt &amp; Jacket</div>
                <div className="grid grid-cols-2 gap-2">
                  {TOP_STYLE_OPTIONS.map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => updateProfile({ topStyle: opt.id })}
                      className={`min-h-[42px] px-3 rounded-lg text-xs font-medium border transition-colors ${
                        profile.topStyle === opt.id
                          ? 'bg-cyan-500 text-slate-950 border-cyan-300 font-bold'
                          : 'bg-slate-950/65 text-slate-200 border-white/12 hover:bg-slate-800'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <div className="text-xs font-semibold text-slate-300 mb-2">Pants Style</div>
                <div className="grid grid-cols-3 gap-2">
                  {PANTS_STYLE_OPTIONS.map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => updateProfile({ pantsStyle: opt.id })}
                      className={`min-h-[42px] px-2 rounded-lg text-xs font-medium border transition-colors ${
                        profile.pantsStyle === opt.id
                          ? 'bg-cyan-500 text-slate-950 border-cyan-300 font-bold'
                          : 'bg-slate-950/65 text-slate-200 border-white/12 hover:bg-slate-800'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <div className="text-xs font-semibold text-slate-300 mb-2">Footwear</div>
                <div className="grid grid-cols-3 gap-2">
                  {SHOE_STYLE_OPTIONS.map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => updateProfile({ shoeStyle: opt.id })}
                      className={`min-h-[42px] px-2 rounded-lg text-xs font-medium border transition-colors ${
                        profile.shoeStyle === opt.id
                          ? 'bg-cyan-500 text-slate-950 border-cyan-300 font-bold'
                          : 'bg-slate-950/65 text-slate-200 border-white/12 hover:bg-slate-800'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <div className="text-xs font-semibold text-slate-300 mb-2">Accessories</div>
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                  {ACCESSORY_OPTIONS.map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => updateProfile({ accessory: opt.id })}
                      className={`min-h-[42px] px-2.5 rounded-lg text-xs font-medium border transition-colors ${
                        profile.accessory === opt.id
                          ? 'bg-amber-500 text-slate-950 border-amber-300 font-bold'
                          : 'bg-slate-950/65 text-slate-200 border-white/12 hover:bg-slate-800'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>
            </>
          )}

          {activeTab === 'palette' && (
            <>
              <div>
                <div className="text-xs font-semibold text-slate-300 mb-2">Jacket / Outer Layer Color</div>
                <div className="flex flex-wrap gap-2.5">
                  {CLOTHING_COLORS.map((c) => (
                    <button
                      key={`j_${c.label}`}
                      type="button"
                      onClick={() => updateProfile({ jacketColor: c.hex })}
                      title={c.label}
                      aria-label={`Jacket color ${c.label}`}
                      className={`w-10 h-10 rounded-lg border-2 ${
                        profile.jacketColor === c.hex
                          ? 'border-cyan-400 scale-105'
                          : 'border-white/20 hover:border-white/50'
                      }`}
                      style={{ backgroundColor: toCssHex(c.hex) }}
                    />
                  ))}
                </div>
              </div>

              <div>
                <div className="text-xs font-semibold text-slate-300 mb-2">Shirt Color</div>
                <div className="flex flex-wrap gap-2.5">
                  {CLOTHING_COLORS.map((c) => (
                    <button
                      key={`s_${c.label}`}
                      type="button"
                      onClick={() => updateProfile({ shirtColor: c.hex })}
                      title={c.label}
                      aria-label={`Shirt color ${c.label}`}
                      className={`w-10 h-10 rounded-lg border-2 ${
                        profile.shirtColor === c.hex
                          ? 'border-cyan-400 scale-105'
                          : 'border-white/20 hover:border-white/50'
                      }`}
                      style={{ backgroundColor: toCssHex(c.hex) }}
                    />
                  ))}
                </div>
              </div>

              <div>
                <div className="text-xs font-semibold text-slate-300 mb-2">Pants Color</div>
                <div className="flex flex-wrap gap-2.5">
                  {CLOTHING_COLORS.map((c) => (
                    <button
                      key={`p_${c.label}`}
                      type="button"
                      onClick={() => updateProfile({ pantsColor: c.hex })}
                      title={c.label}
                      aria-label={`Pants color ${c.label}`}
                      className={`w-10 h-10 rounded-lg border-2 ${
                        profile.pantsColor === c.hex
                          ? 'border-cyan-400 scale-105'
                          : 'border-white/20 hover:border-white/50'
                      }`}
                      style={{ backgroundColor: toCssHex(c.hex) }}
                    />
                  ))}
                </div>
              </div>

              <div>
                <div className="text-xs font-semibold text-slate-300 mb-2">Shoes Color</div>
                <div className="flex flex-wrap gap-2.5">
                  {CLOTHING_COLORS.map((c) => (
                    <button
                      key={`f_${c.label}`}
                      type="button"
                      onClick={() => updateProfile({ shoeColor: c.hex })}
                      title={c.label}
                      aria-label={`Shoes color ${c.label}`}
                      className={`w-10 h-10 rounded-lg border-2 ${
                        profile.shoeColor === c.hex
                          ? 'border-cyan-400 scale-105'
                          : 'border-white/20 hover:border-white/50'
                      }`}
                      style={{ backgroundColor: toCssHex(c.hex) }}
                    />
                  ))}
                </div>
              </div>
            </>
          )}
        </div>

        {/* Bottom Confirmation & Enter City Footer */}
        <div className="p-4 border-t border-white/12 bg-slate-950/75 flex flex-col sm:flex-row gap-2.5">
          <button
            type="button"
            onClick={handleConfirm}
            className="min-h-[46px] flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 border border-white/15 text-slate-100 font-display font-semibold text-sm transition-colors"
          >
            <Check className="w-4 h-4 text-emerald-400" />
            <span>Confirm Character</span>
          </button>
          <button
            type="button"
            onClick={() => onEnterWorld(profile)}
            className="min-h-[46px] flex-1 flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-display font-bold text-sm tracking-wide transition-colors"
          >
            <Play className="w-4 h-4 fill-current" />
            <span>Enter NEXORA CITY</span>
          </button>
        </div>
      </div>
    </div>
  );
};
