import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';

export type StagePreset = 'compact' | 'exploded' | 'unfold';

export interface LandingStage3DProps {
  preset: StagePreset;
  onChangePreset: (preset: StagePreset) => void;
}

const PRESET_CONFIG: Record<
  StagePreset,
  {
    explode: number;
    unfold: number;
    cam: [number, number, number];
    look: [number, number, number];
    yaw: number;
    pitch: number;
  }
> = {
  compact: { explode: 0.08, unfold: 0.0, cam: [3.15, 3.35, 5.65], look: [0, 0.32, 0], yaw: -0.14, pitch: 0.04 },
  exploded: { explode: 0.78, unfold: 0.26, cam: [4.25, 2.95, 5.75], look: [0, 0.68, 0], yaw: -0.22, pitch: -0.02 },
  unfold: { explode: 0.56, unfold: 1.0, cam: [2.8, 3.85, 4.65], look: [0.38, 0.84, -0.02], yaw: -0.06, pitch: 0.08 }
};

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
  ctx.closePath();
}

function createScreenTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 1024;
  canvas.height = 716;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#FAF9F5';
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  // Subtle architectural dot grid
  ctx.fillStyle = '#D5DCE8';
  for (let gx = 44; gx < canvas.width - 36; gx += 34) {
    for (let gy = 48; gy < canvas.height - 36; gy += 34) {
      ctx.beginPath();
      ctx.arc(gx, gy, 1.7, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // Calm margin ruling line
  ctx.strokeStyle = 'rgba(37, 99, 235, 0.14)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(86, 56);
  ctx.lineTo(86, canvas.height - 48);
  ctx.stroke();

  ctx.fillStyle = '#111827';
  ctx.font = '700 30px "HarmonyOS Sans SC", "PingFang SC", system-ui, sans-serif';
  ctx.fillText('拉格朗日中值定理', 114, 110);

  ctx.fillStyle = '#6B7280';
  ctx.font = '400 18px "HarmonyOS Sans SC", "PingFang SC", system-ui, sans-serif';
  ctx.fillText('导图节点 · 压感墨迹 · 立体几何空间推演', 114, 146);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}

function createNodeCardTexture(title: string, subtitle: string): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 188;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#FFFFFF';
  drawRoundedRect(ctx, 6, 6, 500, 176, 30);
  ctx.fill();

  ctx.strokeStyle = '#2563EB';
  ctx.lineWidth = 5;
  drawRoundedRect(ctx, 6, 6, 500, 176, 30);
  ctx.stroke();

  ctx.fillStyle = '#2563EB';
  ctx.beginPath();
  ctx.arc(44, 62, 9, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = '#111827';
  ctx.font = '700 34px "HarmonyOS Sans SC", "PingFang SC", system-ui, sans-serif';
  ctx.fillText(title, 68, 74);

  ctx.fillStyle = '#4B5563';
  ctx.font = '500 23px "HarmonyOS Sans SC", "PingFang SC", system-ui, sans-serif';
  ctx.fillText(subtitle, 36, 132);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

function createFormulaPlaqueTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 640;
  canvas.height = 220;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = 'rgba(255, 255, 255, 0.96)';
  drawRoundedRect(ctx, 6, 6, 628, 208, 28);
  ctx.fill();

  ctx.strokeStyle = 'rgba(37, 99, 235, 0.35)';
  ctx.lineWidth = 4;
  drawRoundedRect(ctx, 6, 6, 628, 208, 28);
  ctx.stroke();

  ctx.fillStyle = '#0F172A';
  ctx.font = 'italic 700 44px Georgia, "Times New Roman", serif';
  ctx.fillText("f'(ξ) = [f(b) − f(a)] / (b − a)", 34, 116);

  ctx.fillStyle = '#2563EB';
  ctx.font = '600 24px Georgia, "Times New Roman", serif';
  ctx.fillText('∫ e^(−x²) dx = √π', 34, 172);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}

function createShadowTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext('2d')!;
  const grad = ctx.createRadialGradient(256, 256, 18, 256, 256, 246);
  grad.addColorStop(0, 'rgba(15, 23, 42, 0.24)');
  grad.addColorStop(0.55, 'rgba(15, 23, 42, 0.08)');
  grad.addColorStop(1, 'rgba(15, 23, 42, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 512, 512);
  return new THREE.CanvasTexture(canvas);
}

function makeRoundedRectShape(w: number, h: number, r: number): THREE.Shape {
  const s = new THREE.Shape();
  const hw = w / 2;
  const hh = h / 2;
  s.moveTo(-hw + r, -hh);
  s.lineTo(hw - r, -hh);
  s.quadraticCurveTo(hw, -hh, hw, -hh + r);
  s.lineTo(hw, hh - r);
  s.quadraticCurveTo(hw, hh, hw - r, hh);
  s.lineTo(-hw + r, hh);
  s.quadraticCurveTo(-hw, hh, -hw, hh - r);
  s.lineTo(-hw, -hh + r);
  s.quadraticCurveTo(-hw, -hh, -hw + r, -hh);
  return s;
}

export const LandingStage3D: React.FC<LandingStage3DProps> = ({ preset, onChangePreset }) => {
  const hostRef = useRef<HTMLDivElement>(null);
  const [webglFallback, setWebglFallback] = useState(false);

  const stateRef = useRef({
    preset,
    userYaw: 0,
    userPitch: 0,
    dragging: false
  });
  stateRef.current.preset = preset;

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: true,
        alpha: true,
        powerPreference: 'high-performance'
      });
    } catch {
      setWebglFallback(true);
      return;
    }

    const initialW = Math.max(300, host.clientWidth || 680);
    const initialH = Math.max(280, host.clientHeight || 520);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(initialW, initialH, false);
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.05;
    renderer.domElement.className = 'landing-stage-canvas';
    renderer.domElement.style.width = '100%';
    renderer.domElement.style.height = '100%';
    renderer.domElement.style.display = 'block';
    host.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    const pmrem = new THREE.PMREMGenerator(renderer);
    const roomEnv = new RoomEnvironment();
    const envTarget = pmrem.fromScene(roomEnv, 0.04);
    scene.environment = envTarget.texture;
    scene.environmentIntensity = 0.78;
    roomEnv.dispose();
    pmrem.dispose();

    const camera = new THREE.PerspectiveCamera(34, initialW / initialH, 0.1, 80);
    camera.position.set(...PRESET_CONFIG[stateRef.current.preset].cam);

    const keyLight = new THREE.DirectionalLight('#FFFFFF', 2.0);
    keyLight.position.set(5, 8, 6);
    scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight('#DBEAFE', 1.2);
    rimLight.position.set(-5, 4, -4);
    scene.add(rimLight);

    const fillLight = new THREE.HemisphereLight('#FFFDF8', '#CBD5E1', 0.65);
    scene.add(fillLight);

    const shadowTex = createShadowTexture();
    const shadowPlane = new THREE.Mesh(
      new THREE.PlaneGeometry(7.0, 5.4),
      new THREE.MeshBasicMaterial({ map: shadowTex, transparent: true, opacity: 0.72, depthWrite: false })
    );
    shadowPlane.rotation.x = -Math.PI / 2;
    shadowPlane.position.set(0, -0.46, 0);
    scene.add(shadowPlane);

    const rigGroup = new THREE.Group();
    rigGroup.rotation.order = 'YXZ';
    scene.add(rigGroup);

    // ==================== BASE LAYER: CNC TABLET CHASSIS ====================
    const bodyShape = makeRoundedRectShape(4.4, 3.05, 0.24);
    const bodyGeo = new THREE.ExtrudeGeometry(bodyShape, {
      depth: 0.11,
      bevelEnabled: true,
      bevelThickness: 0.018,
      bevelSize: 0.018,
      bevelSegments: 4
    });
    bodyGeo.center();
    const bodyMat = new THREE.MeshStandardMaterial({
      color: '#D8DEE9',
      metalness: 0.84,
      roughness: 0.22
    });
    const bodyMesh = new THREE.Mesh(bodyGeo, bodyMat);
    bodyMesh.rotation.x = Math.PI / 2;
    rigGroup.add(bodyMesh);

    const bezelShape = makeRoundedRectShape(4.24, 2.89, 0.18);
    const bezelGeo = new THREE.ExtrudeGeometry(bezelShape, { depth: 0.018, bevelEnabled: false });
    bezelGeo.center();
    const bezelMat = new THREE.MeshPhysicalMaterial({
      color: '#111827',
      metalness: 0.15,
      roughness: 0.12,
      clearcoat: 0.9,
      clearcoatRoughness: 0.1
    });
    const bezelMesh = new THREE.Mesh(bezelGeo, bezelMat);
    bezelMesh.rotation.x = Math.PI / 2;
    bezelMesh.position.y = 0.072;
    rigGroup.add(bezelMesh);

    const screenTex = createScreenTexture();
    const screenGeo = new THREE.PlaneGeometry(3.96, 2.66);
    const screenMat = new THREE.MeshStandardMaterial({
      map: screenTex,
      roughness: 0.34,
      metalness: 0.02
    });
    const screenMesh = new THREE.Mesh(screenGeo, screenMat);
    screenMesh.rotation.x = -Math.PI / 2;
    screenMesh.position.y = 0.084;
    rigGroup.add(screenMesh);

    const disposables: Array<{ dispose: () => void }> = [
      shadowTex,
      bodyGeo,
      bodyMat,
      bezelGeo,
      bezelMat,
      screenTex,
      screenGeo,
      screenMat
    ];

    // ==================== LAYER 1: 2 CLEAN MINDMAP NODES + 1 ULTRAMARINE SPLINE ====================
    const layer1Group = new THREE.Group();
    rigGroup.add(layer1Group);

    const nodes: Array<{ pos: [number, number, number]; size: [number, number]; title: string; sub: string }> = [
      { pos: [-0.92, 0.03, 0.12], size: [1.34, 0.52], title: '核心定理体系', sub: '导图 · 纸页 · 双向链接' },
      { pos: [0.84, 0.03, -0.46], size: [1.32, 0.5], title: '空间几何推演', sub: '参数化调节与平面展开' }
    ];

    nodes.forEach((n) => {
      const tex = createNodeCardTexture(n.title, n.sub);
      const geo = new THREE.BoxGeometry(n.size[0], 0.028, n.size[1]);
      const mat = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.28, metalness: 0.05 });
      const mesh = new THREE.Mesh(geo, mat);
      mesh.position.set(...n.pos);
      layer1Group.add(mesh);
      disposables.push(tex, geo, mat);
    });

    const branchCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-0.25, 0.04, 0.12),
      new THREE.Vector3(0.12, 0.13, 0.04),
      new THREE.Vector3(0.28, 0.11, -0.34),
      new THREE.Vector3(0.46, 0.05, -0.46)
    ]);
    const branchGeo = new THREE.TubeGeometry(branchCurve, 36, 0.015, 8, false);
    const branchMat = new THREE.MeshStandardMaterial({ color: '#2563EB', roughness: 0.28, metalness: 0.18 });
    layer1Group.add(new THREE.Mesh(branchGeo, branchMat));
    disposables.push(branchGeo, branchMat);

    // ==================== LAYER 2: INK CURVE & SCULPTED 3D STYLUS ====================
    const layer2Group = new THREE.Group();
    rigGroup.add(layer2Group);

    const inkCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-1.32, 0.02, 0.26),
      new THREE.Vector3(-0.92, 0.04, -0.14),
      new THREE.Vector3(-0.44, 0.03, 0.18),
      new THREE.Vector3(0.02, 0.05, -0.12),
      new THREE.Vector3(0.46, 0.03, 0.22)
    ]);
    const inkGeo = new THREE.TubeGeometry(inkCurve, 64, 0.021, 10, false);
    const inkMat = new THREE.MeshStandardMaterial({ color: '#1E293B', roughness: 0.28, metalness: 0.1 });
    layer2Group.add(new THREE.Mesh(inkGeo, inkMat));
    disposables.push(inkGeo, inkMat);

    const stylusGroup = new THREE.Group();
    const nibGeo = new THREE.ConeGeometry(0.042, 0.22, 24);
    const nibMat = new THREE.MeshStandardMaterial({ color: '#E2E8F0', metalness: 0.92, roughness: 0.16 });
    const nibMesh = new THREE.Mesh(nibGeo, nibMat);
    nibMesh.rotation.x = Math.PI;
    nibMesh.position.y = 0.11;
    stylusGroup.add(nibMesh);

    const collarGeo = new THREE.CylinderGeometry(0.048, 0.043, 0.09, 24);
    const collarMat = new THREE.MeshStandardMaterial({ color: '#2563EB', roughness: 0.25, metalness: 0.25 });
    const collarMesh = new THREE.Mesh(collarGeo, collarMat);
    collarMesh.position.y = 0.26;
    stylusGroup.add(collarMesh);

    const brassGeo = new THREE.TorusGeometry(0.049, 0.009, 12, 32);
    const brassMat = new THREE.MeshStandardMaterial({ color: '#C8A35A', metalness: 0.94, roughness: 0.18 });
    const brassMesh = new THREE.Mesh(brassGeo, brassMat);
    brassMesh.rotation.x = Math.PI / 2;
    brassMesh.position.y = 0.31;
    stylusGroup.add(brassMesh);

    const barrelGeo = new THREE.CylinderGeometry(0.056, 0.049, 1.16, 28);
    const barrelMat = new THREE.MeshPhysicalMaterial({
      color: '#1A1D24',
      roughness: 0.24,
      metalness: 0.12,
      clearcoat: 0.65
    });
    const barrelMesh = new THREE.Mesh(barrelGeo, barrelMat);
    barrelMesh.position.y = 0.9;
    stylusGroup.add(barrelMesh);

    const capGeo = new THREE.CylinderGeometry(0.045, 0.056, 0.16, 24);
    const capMesh = new THREE.Mesh(capGeo, nibMat);
    capMesh.position.y = 1.56;
    stylusGroup.add(capMesh);

    stylusGroup.rotation.set(0.32, 0.2, -0.52);
    stylusGroup.position.set(0.08, 0.12, 0.12);
    layer2Group.add(stylusGroup);
    disposables.push(nibGeo, nibMat, collarGeo, collarMat, brassGeo, brassMat, barrelGeo, barrelMat, capGeo);

    // ==================== LAYER 3: MONOCHROME ORIGAMI CUBE + FORMULA PLAQUE ====================
    const layer3Group = new THREE.Group();
    rigGroup.add(layer3Group);

    const plaqueTex = createFormulaPlaqueTexture();
    const plaqueGeo = new THREE.BoxGeometry(1.58, 0.026, 0.56);
    const plaqueMat = new THREE.MeshPhysicalMaterial({
      map: plaqueTex,
      roughness: 0.18,
      metalness: 0.05,
      clearcoat: 0.75,
      transparent: true,
      opacity: 0.96
    });
    const plaqueMesh = new THREE.Mesh(plaqueGeo, plaqueMat);
    plaqueMesh.position.set(-0.92, 0.04, 0.04);
    plaqueMesh.rotation.y = 0.06;
    layer3Group.add(plaqueMesh);
    disposables.push(plaqueTex, plaqueGeo, plaqueMat);

    // Unified porcelain + cobalt-blue hinged 6-face origami cube
    const cubeRig = new THREE.Group();
    cubeRig.position.set(0.84, 0.05, -0.02);
    cubeRig.rotation.y = 0.22;
    layer3Group.add(cubeRig);

    const S = 0.68;
    const panelGeo = new THREE.BoxGeometry(S, 0.016, S);
    const panelEdgesGeo = new THREE.EdgesGeometry(panelGeo);
    const edgeLineMat = new THREE.LineBasicMaterial({ color: '#2563EB', transparent: true, opacity: 0.45 });
    disposables.push(panelGeo, panelEdgesGeo, edgeLineMat);

    const makeFaceLeaf = (hex: string, cx: number, cz: number) => {
      const mat = new THREE.MeshStandardMaterial({
        color: hex,
        roughness: 0.3,
        metalness: 0.06,
        transparent: true,
        opacity: 0.9
      });
      disposables.push(mat);
      const leaf = new THREE.Mesh(panelGeo, mat);
      leaf.position.set(cx, 0, cz);
      leaf.add(new THREE.LineSegments(panelEdgesGeo, edgeLineMat));
      return leaf;
    };

    cubeRig.add(makeFaceLeaf('#F8FAFC', 0, 0));

    const frontPivot = new THREE.Group();
    frontPivot.position.set(0, 0, S / 2);
    frontPivot.add(makeFaceLeaf('#DBEAFE', 0, S / 2));
    cubeRig.add(frontPivot);

    const backPivot = new THREE.Group();
    backPivot.position.set(0, 0, -S / 2);
    backPivot.add(makeFaceLeaf('#E0E7FF', 0, -S / 2));
    cubeRig.add(backPivot);

    const rightPivot = new THREE.Group();
    rightPivot.position.set(S / 2, 0, 0);
    rightPivot.add(makeFaceLeaf('#93C5FD', S / 2, 0));
    cubeRig.add(rightPivot);

    const leftPivot = new THREE.Group();
    leftPivot.position.set(-S / 2, 0, 0);
    leftPivot.add(makeFaceLeaf('#BFDBFE', -S / 2, 0));
    cubeRig.add(leftPivot);

    const topPivot = new THREE.Group();
    topPivot.position.set(0, 0, -S);
    topPivot.add(makeFaceLeaf('#EFF6FF', 0, -S / 2));
    backPivot.add(topPivot);

    // ==================== INTERACTION & ANIMATION LOOP ====================
    const reducedMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
    let isVisible = true;
    const initCfg = PRESET_CONFIG[stateRef.current.preset];
    let curExplode = initCfg.explode;
    let curUnfold = initCfg.unfold;
    let curCam = new THREE.Vector3(...initCfg.cam);
    let curLook = new THREE.Vector3(...initCfg.look);
    let curYaw = initCfg.yaw;
    let curPitch = initCfg.pitch;

    const dragState = { active: false, lastX: 0, lastY: 0 };
    const canvas = renderer.domElement;

    const onPointerDown = (e: PointerEvent) => {
      canvas.setPointerCapture(e.pointerId);
      dragState.active = true;
      stateRef.current.dragging = true;
      dragState.lastX = e.clientX;
      dragState.lastY = e.clientY;
    };
    const onPointerMove = (e: PointerEvent) => {
      if (!dragState.active) return;
      const dx = e.clientX - dragState.lastX;
      const dy = e.clientY - dragState.lastY;
      dragState.lastX = e.clientX;
      dragState.lastY = e.clientY;
      stateRef.current.userYaw = Math.max(-1.1, Math.min(1.1, stateRef.current.userYaw + dx * 0.007));
      stateRef.current.userPitch = Math.max(-0.45, Math.min(0.5, stateRef.current.userPitch + dy * 0.006));
    };
    const onPointerUp = (e: PointerEvent) => {
      dragState.active = false;
      stateRef.current.dragging = false;
      try {
        canvas.releasePointerCapture(e.pointerId);
      } catch {
        // Ignore if released
      }
    };
    const onDoubleClick = () => {
      stateRef.current.userYaw = 0;
      stateRef.current.userPitch = 0;
    };

    canvas.addEventListener('pointerdown', onPointerDown);
    canvas.addEventListener('pointermove', onPointerMove);
    canvas.addEventListener('pointerup', onPointerUp);
    canvas.addEventListener('pointercancel', onPointerUp);
    canvas.addEventListener('dblclick', onDoubleClick);

    const ro = new ResizeObserver(() => {
      if (!host) return;
      const w = Math.max(280, host.clientWidth);
      const h = Math.max(260, host.clientHeight);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h, false);
    });
    ro.observe(host);

    const io = new IntersectionObserver(
      (entries) => {
        isVisible = entries[0]?.isIntersecting ?? true;
      },
      { threshold: 0.05 }
    );
    io.observe(host);

    let rafId = 0;
    let lastTime = performance.now();
    let elapsed = 0;

    const tick = (now: number) => {
      rafId = requestAnimationFrame(tick);
      if (!isVisible || document.visibilityState === 'hidden') {
        lastTime = now;
        return;
      }

      const dt = Math.min(0.05, Math.max(0.001, (now - lastTime) / 1000));
      lastTime = now;
      if (!reducedMotion) elapsed += dt;

      const alpha = 1 - Math.exp(-9.5 * dt);
      const cfg = PRESET_CONFIG[stateRef.current.preset];

      curExplode += (cfg.explode - curExplode) * alpha;
      curUnfold += (cfg.unfold - curUnfold) * alpha;
      curCam.lerp(new THREE.Vector3(...cfg.cam), alpha);
      curLook.lerp(new THREE.Vector3(...cfg.look), alpha);

      const idleSway = reducedMotion || stateRef.current.dragging ? 0 : Math.sin(elapsed * 0.5) * 0.045;
      const idleFloat = reducedMotion ? 0 : Math.sin(elapsed * 1.05) * 0.022;

      curYaw += (cfg.yaw + stateRef.current.userYaw + idleSway - curYaw) * alpha;
      curPitch += (cfg.pitch + stateRef.current.userPitch - curPitch) * alpha;

      rigGroup.rotation.y = curYaw;
      rigGroup.rotation.x = curPitch;
      rigGroup.position.y = idleFloat;

      layer1Group.position.y = 0.1 + curExplode * 0.52;
      layer2Group.position.y = 0.15 + curExplode * 1.04;
      layer3Group.position.y = 0.22 + curExplode * 1.56;

      if (!reducedMotion) {
        const pt = inkCurve.getPointAt((elapsed * 0.15) % 1);
        stylusGroup.position.set(pt.x, pt.y + 0.05 + Math.sin(elapsed * 2.1) * 0.018, pt.z);
      }

      const foldRad = (Math.PI / 2) * (1 - curUnfold);
      frontPivot.rotation.x = -foldRad;
      backPivot.rotation.x = foldRad;
      rightPivot.rotation.z = foldRad;
      leftPivot.rotation.z = -foldRad;
      topPivot.rotation.x = foldRad;

      camera.position.copy(curCam);
      camera.lookAt(curLook);
      renderer.render(scene, camera);
    };
    rafId = requestAnimationFrame(tick);

    return () => {
      cancelAnimationFrame(rafId);
      io.disconnect();
      ro.disconnect();
      canvas.removeEventListener('pointerdown', onPointerDown);
      canvas.removeEventListener('pointermove', onPointerMove);
      canvas.removeEventListener('pointerup', onPointerUp);
      canvas.removeEventListener('pointercancel', onPointerUp);
      canvas.removeEventListener('dblclick', onDoubleClick);
      envTarget.dispose();
      disposables.forEach((d) => d.dispose());
      renderer.dispose();
      if (canvas.parentElement === host) {
        host.removeChild(canvas);
      }
    };
  }, []);

  return (
    <div className="landing-stage-frameless">
      <div
        ref={hostRef}
        className="landing-stage-viewport"
        role="img"
        aria-label="墨图 3D 悬浮平板与空间图层"
      >
        {webglFallback && (
          <div className="landing-stage-fallback">
            <svg viewBox="0 0 380 260" width="100%" height="100%">
              <rect x="44" y="156" width="292" height="62" rx="16" fill="#E2E8F0" stroke="#94A3B8" />
              <rect
                x="62"
                y={preset === 'compact' ? 140 : 108}
                width="256"
                height="50"
                rx="12"
                fill="#FFFFFF"
                stroke="#2563EB"
                strokeWidth="1.8"
              />
              {preset === 'unfold' ? (
                <g fill="#DBEAFE" stroke="#2563EB" strokeWidth="1.5">
                  <rect x="124" y="76" width="32" height="32" rx="2" />
                  <rect x="156" y="76" width="32" height="32" rx="2" />
                  <rect x="188" y="76" width="32" height="32" rx="2" />
                  <rect x="220" y="76" width="32" height="32" rx="2" />
                  <rect x="156" y="44" width="32" height="32" rx="2" />
                  <rect x="156" y="108" width="32" height="32" rx="2" />
                </g>
              ) : <rect
                x="84"
                y={preset === 'compact' ? 124 : 62}
                width="212"
                height="44"
                rx="12"
                fill="#EFF6FF"
                stroke="#93C5FD"
                strokeWidth="1.8"
              />}
            </svg>
          </div>
        )}
      </div>

      <div className="landing-pill-switch" role="group" aria-label="3D 形态切换">
        {(
          [
            ['compact', '合拢'],
            ['exploded', '分层'],
            ['unfold', '展开']
          ] as Array<[StagePreset, string]>
        ).map(([id, label]) => (
          <button
            key={id}
            type="button"
            className={`landing-pill-btn ${preset === id ? 'active' : ''}`}
            onClick={() => onChangePreset(id)}
          >
            {label}
          </button>
        ))}
      </div>
    </div>
  );
};

export default LandingStage3D;
