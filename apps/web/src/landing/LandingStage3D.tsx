import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { Box, Layers, PenTool, RotateCw, Sparkles } from 'lucide-react';

export type StagePreset = 'overview' | 'exploded' | 'unfold' | 'ink';

export interface LandingStage3DProps {
  preset: StagePreset;
  explode: number; // 0..1
  unfold: number; // 0..1
  onChangePreset: (preset: StagePreset) => void;
  onChangeExplode: (value: number) => void;
  onChangeUnfold: (value: number) => void;
}

const PRESET_VIEWS: Record<
  StagePreset,
  { cam: [number, number, number]; look: [number, number, number]; yaw: number; pitch: number }
> = {
  overview: { cam: [2.85, 3.05, 5.25], look: [0, 0.45, 0], yaw: -0.14, pitch: 0.04 },
  exploded: { cam: [4.25, 2.75, 5.5], look: [0, 0.82, 0], yaw: -0.24, pitch: -0.02 },
  unfold: { cam: [2.45, 3.7, 4.1], look: [0.46, 0.98, -0.05], yaw: -0.06, pitch: 0.08 },
  ink: { cam: [-2.45, 2.35, 3.85], look: [-0.28, 0.65, 0.08], yaw: 0.24, pitch: 0.05 }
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

  // Warm porcelain paper base
  ctx.fillStyle = '#FAF9F5';
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  // Subtle top tab bar inside tablet OS
  ctx.fillStyle = '#F2F4F8';
  ctx.fillRect(0, 0, canvas.width, 54);
  ctx.strokeStyle = 'rgba(15, 23, 42, 0.08)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(0, 54);
  ctx.lineTo(canvas.width, 54);
  ctx.stroke();

  // Tab pills
  const tabs = ['书案', '微积分 · 拉格朗日推导', '用户体验脑暴', '立体几何展开'];
  let tx = 26;
  tabs.forEach((label, idx) => {
    const bw = label.length * 14 + 34;
    ctx.fillStyle = idx === 1 ? '#FFFFFF' : 'rgba(15, 23, 42, 0.04)';
    drawRoundedRect(ctx, tx, 11, bw, 32, 9);
    ctx.fill();
    if (idx === 1) {
      ctx.strokeStyle = 'rgba(37, 99, 235, 0.25)';
      ctx.stroke();
    }
    ctx.fillStyle = idx === 1 ? '#111827' : '#64748B';
    ctx.font = '600 15px "HarmonyOS Sans SC", "PingFang SC", system-ui, sans-serif';
    ctx.fillText(label, tx + 16, 32);
    tx += bw + 10;
  });

  // Architectural dot grid on porcelain canvas
  ctx.fillStyle = '#CFD6E3';
  for (let gx = 42; gx < canvas.width - 30; gx += 34) {
    for (let gy = 86; gy < canvas.height - 30; gy += 34) {
      ctx.beginPath();
      ctx.arc(gx, gy, 1.8, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // Subtle paper margin guideline & doc block header on left
  ctx.strokeStyle = 'rgba(37, 99, 235, 0.14)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(86, 84);
  ctx.lineTo(86, canvas.height - 40);
  ctx.stroke();

  ctx.fillStyle = '#1E293B';
  ctx.font = '700 28px "HarmonyOS Sans SC", "PingFang SC", system-ui, sans-serif';
  ctx.fillText('拉格朗日中值定理 · 空间推演', 112, 134);

  ctx.fillStyle = '#64748B';
  ctx.font = '400 17px "HarmonyOS Sans SC", "PingFang SC", system-ui, sans-serif';
  ctx.fillText('导图节点、压感手写批注与可展开立体几何在同一坐标系下联动同步', 112, 168);

  // Soft bottom PenCase silhouette hint on tablet screen
  ctx.fillStyle = 'rgba(255, 255, 255, 0.92)';
  drawRoundedRect(ctx, 272, 636, 480, 54, 27);
  ctx.fill();
  ctx.strokeStyle = 'rgba(15, 23, 42, 0.10)';
  ctx.stroke();

  const colors = ['#1E293B', '#2563EB', '#0F766E', '#D97706', '#DC2626'];
  colors.forEach((hex, idx) => {
    ctx.fillStyle = hex;
    ctx.beginPath();
    ctx.arc(348 + idx * 52, 663, idx === 1 ? 11 : 9, 0, Math.PI * 2);
    ctx.fill();
  });

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}

function createNodeCardTexture(title: string, subtitle: string, accentHex: string): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 196;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#FFFFFF';
  drawRoundedRect(ctx, 6, 6, 500, 184, 34);
  ctx.fill();

  ctx.strokeStyle = accentHex;
  ctx.lineWidth = 6;
  drawRoundedRect(ctx, 6, 6, 500, 184, 34);
  ctx.stroke();

  // Accent dot
  ctx.fillStyle = accentHex;
  ctx.beginPath();
  ctx.arc(44, 62, 11, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = '#111827';
  ctx.font = '700 34px "HarmonyOS Sans SC", "PingFang SC", system-ui, sans-serif';
  ctx.fillText(title, 70, 74);

  ctx.fillStyle = '#475569';
  ctx.font = '500 24px "HarmonyOS Sans SC", "PingFang SC", system-ui, sans-serif';
  ctx.fillText(subtitle, 36, 134);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

function createFormulaPlaqueTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 640;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = 'rgba(255, 255, 255, 0.94)';
  drawRoundedRect(ctx, 6, 6, 628, 244, 32);
  ctx.fill();

  ctx.strokeStyle = 'rgba(37, 99, 235, 0.42)';
  ctx.lineWidth = 4;
  drawRoundedRect(ctx, 6, 6, 628, 244, 32);
  ctx.stroke();

  // Top badge
  ctx.fillStyle = 'rgba(37, 99, 235, 0.1)';
  drawRoundedRect(ctx, 28, 24, 214, 36, 18);
  ctx.fill();
  ctx.fillStyle = '#2563EB';
  ctx.font = '700 18px "HarmonyOS Sans SC", "PingFang SC", system-ui, sans-serif';
  ctx.fillText('Pix2Text 离线公式', 48, 48);

  // Formula text rendered crisply
  ctx.fillStyle = '#0F172A';
  ctx.font = 'italic 700 44px Georgia, "Times New Roman", serif';
  ctx.fillText("f'(ξ) = [f(b) − f(a)] / (b − a)", 32, 136);

  ctx.fillStyle = '#0F766E';
  ctx.font = '600 24px Georgia, "Times New Roman", serif';
  ctx.fillText('V = ⅓ S·h    ·    ∫ e^(−x²) dx = √π', 32, 200);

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
  const grad = ctx.createRadialGradient(256, 256, 20, 256, 256, 246);
  grad.addColorStop(0, 'rgba(15, 23, 42, 0.28)');
  grad.addColorStop(0.55, 'rgba(15, 23, 42, 0.09)');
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

export const LandingStage3D: React.FC<LandingStage3DProps> = ({
  preset,
  explode,
  unfold,
  onChangePreset,
  onChangeExplode,
  onChangeUnfold
}) => {
  const hostRef = useRef<HTMLDivElement>(null);
  const [webglFallback, setWebglFallback] = useState(false);

  const targetStateRef = useRef({
    preset,
    explode,
    unfold,
    userYaw: 0,
    userPitch: 0,
    dragging: false
  });
  targetStateRef.current.preset = preset;
  targetStateRef.current.explode = explode;
  targetStateRef.current.unfold = unfold;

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

    const initialW = Math.max(320, host.clientWidth || 680);
    const initialH = Math.max(320, host.clientHeight || 540);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(initialW, initialH);
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.06;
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

    const camera = new THREE.PerspectiveCamera(35, initialW / initialH, 0.1, 80);
    camera.position.set(...PRESET_VIEWS.overview.cam);

    // Studio light rig
    const keyLight = new THREE.DirectionalLight('#FFFFFF', 2.0);
    keyLight.position.set(5, 8, 6);
    scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight('#DBEAFE', 1.25);
    rimLight.position.set(-5, 4, -4);
    scene.add(rimLight);

    const warmFill = new THREE.HemisphereLight('#FFFDF8', '#CBD5E1', 0.65);
    scene.add(warmFill);

    // Ground soft contact shadow beneath floating tablet
    const shadowTex = createShadowTexture();
    const shadowPlane = new THREE.Mesh(
      new THREE.PlaneGeometry(7.2, 5.6),
      new THREE.MeshBasicMaterial({ map: shadowTex, transparent: true, opacity: 0.72, depthWrite: false })
    );
    shadowPlane.rotation.x = -Math.PI / 2;
    shadowPlane.position.set(0, -0.46, 0);
    scene.add(shadowPlane);

    // Master tilted rig group (rotates smoothly with pointer drag)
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

    // Exploded corner datum guide hairlines
    const cornerOffsets: Array<[number, number]> = [
      [-1.92, -1.28],
      [1.92, -1.28],
      [1.92, 1.28],
      [-1.92, 1.28]
    ];
    const guideLineMat = new THREE.LineBasicMaterial({
      color: '#2563EB',
      transparent: true,
      opacity: 0.22
    });
    const guideGeos: THREE.BufferGeometry[] = [];
    cornerOffsets.forEach(([cx, cz]) => {
      const geo = new THREE.BufferGeometry().setFromPoints([
        new THREE.Vector3(cx, 0.09, cz),
        new THREE.Vector3(cx, 1.85, cz)
      ]);
      guideGeos.push(geo);
      rigGroup.add(new THREE.Line(geo, guideLineMat));
    });

    // ==================== LAYER 1: MINDMAP NODES & 3D BEZIER SPLINES ====================
    const layer1Group = new THREE.Group();
    rigGroup.add(layer1Group);

    const nodeConfigs: Array<{
      pos: [number, number, number];
      size: [number, number];
      title: string;
      sub: string;
      color: string;
    }> = [
      { pos: [-1.06, 0.03, -0.04], size: [1.18, 0.48], title: '微积分核心体系', sub: '导图 · 公式 · 立体几何', color: '#2563EB' },
      { pos: [0.68, 0.03, -0.68], size: [1.14, 0.45], title: '拉格朗日中值定理', sub: 'f(b)−f(a) = f′(ξ)(b−a)', color: '#0F766E' },
      { pos: [0.76, 0.03, 0.66], size: [1.14, 0.45], title: '参数化立体几何', sub: '长宽高调节 · 一键展开', color: '#7C3AED' },
      { pos: [-0.42, 0.03, 0.84], size: [1.06, 0.42], title: '手写数学识别', sub: 'Pix2Text ONNX 离线', color: '#D97706' }
    ];

    const disposables: Array<{ dispose: () => void }> = [
      shadowTex,
      bodyGeo,
      bodyMat,
      bezelGeo,
      bezelMat,
      screenTex,
      screenGeo,
      screenMat,
      guideLineMat,
      ...guideGeos
    ];

    nodeConfigs.forEach((nc) => {
      const tex = createNodeCardTexture(nc.title, nc.sub, nc.color);
      const geo = new THREE.BoxGeometry(nc.size[0], 0.028, nc.size[1]);
      const mat = new THREE.MeshStandardMaterial({
        map: tex,
        roughness: 0.28,
        metalness: 0.06
      });
      const mesh = new THREE.Mesh(geo, mat);
      mesh.position.set(...nc.pos);
      layer1Group.add(mesh);
      disposables.push(tex, geo, mat);
    });

    const branchCurves: Array<{ curve: THREE.CatmullRomCurve3; color: string; offset: number; bead: THREE.Mesh }> = [];
    const rootPos = new THREE.Vector3(-0.48, 0.04, -0.04);
    const targets: Array<[THREE.Vector3, string, number]> = [
      [new THREE.Vector3(0.14, 0.05, -0.68), '#0F766E', 0.0],
      [new THREE.Vector3(0.22, 0.05, 0.64), '#7C3AED', 0.34],
      [new THREE.Vector3(-0.46, 0.05, 0.62), '#D97706', 0.68]
    ];
    const beadGeo = new THREE.SphereGeometry(0.032, 16, 16);
    disposables.push(beadGeo);

    targets.forEach(([endPt, hex, offset]) => {
      const mid1 = new THREE.Vector3(rootPos.x + (endPt.x - rootPos.x) * 0.42, 0.14, rootPos.z);
      const mid2 = new THREE.Vector3(rootPos.x + (endPt.x - rootPos.x) * 0.62, 0.11, endPt.z);
      const curve = new THREE.CatmullRomCurve3([rootPos.clone(), mid1, mid2, endPt]);
      const tubeGeo = new THREE.TubeGeometry(curve, 36, 0.013, 8, false);
      const tubeMat = new THREE.MeshStandardMaterial({ color: hex, roughness: 0.3, metalness: 0.2 });
      layer1Group.add(new THREE.Mesh(tubeGeo, tubeMat));

      const beadMat = new THREE.MeshStandardMaterial({
        color: '#FFFFFF',
        emissive: hex,
        emissiveIntensity: 0.9,
        roughness: 0.15
      });
      const bead = new THREE.Mesh(beadGeo, beadMat);
      layer1Group.add(bead);
      branchCurves.push({ curve, color: hex, offset, bead });
      disposables.push(tubeGeo, tubeMat, beadMat);
    });

    // ==================== LAYER 2: INK RIBBONS & SCULPTED 3D STYLUS ====================
    const layer2Group = new THREE.Group();
    rigGroup.add(layer2Group);

    // Calligraphic ink wave + amber highlighter stroke
    const inkCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-1.45, 0.02, 0.18),
      new THREE.Vector3(-1.02, 0.04, -0.22),
      new THREE.Vector3(-0.54, 0.03, 0.12),
      new THREE.Vector3(-0.08, 0.05, -0.18),
      new THREE.Vector3(0.42, 0.03, 0.24)
    ]);
    const inkTubeGeo = new THREE.TubeGeometry(inkCurve, 64, 0.02, 10, false);
    const inkTubeMat = new THREE.MeshStandardMaterial({ color: '#1E293B', roughness: 0.28, metalness: 0.1 });
    layer2Group.add(new THREE.Mesh(inkTubeGeo, inkTubeMat));

    const hlCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-1.28, 0.015, -0.52),
      new THREE.Vector3(-0.76, 0.02, -0.55),
      new THREE.Vector3(-0.24, 0.02, -0.49)
    ]);
    const hlGeo = new THREE.TubeGeometry(hlCurve, 32, 0.048, 8, false);
    const hlMat = new THREE.MeshStandardMaterial({
      color: '#F59E0B',
      transparent: true,
      opacity: 0.56,
      roughness: 0.4
    });
    const hlMesh = new THREE.Mesh(hlGeo, hlMat);
    hlMesh.scale.set(1, 0.28, 1);
    layer2Group.add(hlMesh);
    disposables.push(inkTubeGeo, inkTubeMat, hlGeo, hlMat);

    // Sculpted MoTu Fountain Stylus
    const stylusGroup = new THREE.Group();
    const nibGeo = new THREE.ConeGeometry(0.042, 0.22, 24);
    const nibMat = new THREE.MeshStandardMaterial({ color: '#E2E8F0', metalness: 0.92, roughness: 0.16 });
    const nibMesh = new THREE.Mesh(nibGeo, nibMat);
    nibMesh.rotation.x = Math.PI;
    nibMesh.position.y = 0.11;
    stylusGroup.add(nibMesh);

    const inkDropGeo = new THREE.SphereGeometry(0.016, 16, 16);
    const inkDropMat = new THREE.MeshStandardMaterial({
      color: '#2563EB',
      emissive: '#2563EB',
      emissiveIntensity: 0.65
    });
    const inkDropMesh = new THREE.Mesh(inkDropGeo, inkDropMat);
    inkDropMesh.position.y = 0.015;
    stylusGroup.add(inkDropMesh);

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

    const barrelGeo = new THREE.CylinderGeometry(0.056, 0.049, 1.18, 28);
    const barrelMat = new THREE.MeshPhysicalMaterial({
      color: '#1A1D24',
      roughness: 0.24,
      metalness: 0.12,
      clearcoat: 0.65
    });
    const barrelMesh = new THREE.Mesh(barrelGeo, barrelMat);
    barrelMesh.position.y = 0.91;
    stylusGroup.add(barrelMesh);

    const capGeo = new THREE.CylinderGeometry(0.045, 0.056, 0.16, 24);
    const capMesh = new THREE.Mesh(capGeo, nibMat);
    capMesh.position.y = 1.58;
    stylusGroup.add(capMesh);

    stylusGroup.rotation.set(0.32, 0.2, -0.52);
    stylusGroup.position.set(0.18, 0.12, 0.16);
    layer2Group.add(stylusGroup);
    disposables.push(nibGeo, nibMat, inkDropGeo, inkDropMat, collarGeo, collarMat, brassGeo, brassMat, barrelGeo, barrelMat, capGeo);

    // ==================== LAYER 3: REAL HINGED 6-FACE ORIGAMI CUBE + FORMULA PLAQUE ====================
    const layer3Group = new THREE.Group();
    rigGroup.add(layer3Group);

    const plaqueTex = createFormulaPlaqueTexture();
    const plaqueGeo = new THREE.BoxGeometry(1.62, 0.026, 0.66);
    const plaqueMat = new THREE.MeshPhysicalMaterial({
      map: plaqueTex,
      roughness: 0.18,
      metalness: 0.05,
      clearcoat: 0.75,
      transparent: true,
      opacity: 0.96
    });
    const plaqueMesh = new THREE.Mesh(plaqueGeo, plaqueMat);
    plaqueMesh.position.set(-0.92, 0.04, 0.08);
    plaqueMesh.rotation.y = 0.08;
    layer3Group.add(plaqueMesh);
    disposables.push(plaqueTex, plaqueGeo, plaqueMat);

    // True 6-face hinged origami cube
    const cubeRig = new THREE.Group();
    cubeRig.position.set(0.86, 0.05, -0.05);
    cubeRig.rotation.y = 0.24;
    layer3Group.add(cubeRig);

    const S = 0.68;
    const panelGeo = new THREE.BoxGeometry(S, 0.016, S);
    const panelEdgesGeo = new THREE.EdgesGeometry(panelGeo);
    const edgeLineMat = new THREE.LineBasicMaterial({ color: '#1E3A8A', transparent: true, opacity: 0.55 });
    disposables.push(panelGeo, panelEdgesGeo, edgeLineMat);

    const makeFaceLeaf = (hex: string, cx: number, cz: number) => {
      const mat = new THREE.MeshStandardMaterial({
        color: hex,
        roughness: 0.34,
        metalness: 0.08,
        transparent: true,
        opacity: 0.92
      });
      disposables.push(mat);
      const leaf = new THREE.Mesh(panelGeo, mat);
      leaf.position.set(cx, 0, cz);
      leaf.add(new THREE.LineSegments(panelEdgesGeo, edgeLineMat));
      return leaf;
    };

    cubeRig.add(makeFaceLeaf('#E2E8F0', 0, 0));

    const frontPivot = new THREE.Group();
    frontPivot.position.set(0, 0, S / 2);
    frontPivot.add(makeFaceLeaf('#93C5FD', 0, S / 2));
    cubeRig.add(frontPivot);

    const backPivot = new THREE.Group();
    backPivot.position.set(0, 0, -S / 2);
    backPivot.add(makeFaceLeaf('#C4B5FD', 0, -S / 2));
    cubeRig.add(backPivot);

    const rightPivot = new THREE.Group();
    rightPivot.position.set(S / 2, 0, 0);
    rightPivot.add(makeFaceLeaf('#6EE7B7', S / 2, 0));
    cubeRig.add(rightPivot);

    const leftPivot = new THREE.Group();
    leftPivot.position.set(-S / 2, 0, 0);
    leftPivot.add(makeFaceLeaf('#FCD34D', -S / 2, 0));
    cubeRig.add(leftPivot);

    const topPivot = new THREE.Group();
    topPivot.position.set(0, 0, -S);
    topPivot.add(makeFaceLeaf('#FDA4AF', 0, -S / 2));
    backPivot.add(topPivot);

    // ==================== INTERACTION & ANIMATION LOOP ====================
    const reducedMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
    let isVisible = true;
    let curExplode = targetStateRef.current.explode;
    let curUnfold = targetStateRef.current.unfold;
    let curCam = new THREE.Vector3(...PRESET_VIEWS.overview.cam);
    let curLook = new THREE.Vector3(...PRESET_VIEWS.overview.look);
    let curYaw = PRESET_VIEWS.overview.yaw;
    let curPitch = PRESET_VIEWS.overview.pitch;

    const dragState = { active: false, lastX: 0, lastY: 0 };
    const canvas = renderer.domElement;

    const onPointerDown = (e: PointerEvent) => {
      canvas.setPointerCapture(e.pointerId);
      dragState.active = true;
      targetStateRef.current.dragging = true;
      dragState.lastX = e.clientX;
      dragState.lastY = e.clientY;
    };
    const onPointerMove = (e: PointerEvent) => {
      if (!dragState.active) return;
      const dx = e.clientX - dragState.lastX;
      const dy = e.clientY - dragState.lastY;
      dragState.lastX = e.clientX;
      dragState.lastY = e.clientY;
      targetStateRef.current.userYaw = Math.max(-1.15, Math.min(1.15, targetStateRef.current.userYaw + dx * 0.0075));
      targetStateRef.current.userPitch = Math.max(-0.48, Math.min(0.55, targetStateRef.current.userPitch + dy * 0.0065));
    };
    const onPointerUp = (e: PointerEvent) => {
      dragState.active = false;
      targetStateRef.current.dragging = false;
      try {
        canvas.releasePointerCapture(e.pointerId);
      } catch {
        // Ignore if already released
      }
    };
    const onDoubleClick = () => {
      targetStateRef.current.userYaw = 0;
      targetStateRef.current.userPitch = 0;
    };

    canvas.addEventListener('pointerdown', onPointerDown);
    canvas.addEventListener('pointermove', onPointerMove);
    canvas.addEventListener('pointerup', onPointerUp);
    canvas.addEventListener('pointercancel', onPointerUp);
    canvas.addEventListener('dblclick', onDoubleClick);

    const ro = new ResizeObserver(() => {
      if (!host) return;
      const w = Math.max(300, host.clientWidth);
      const h = Math.max(300, host.clientHeight);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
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
      if (!reducedMotion) {
        elapsed += dt;
      }

      const alpha = 1 - Math.exp(-9.5 * dt);
      const st = targetStateRef.current;
      const pv = PRESET_VIEWS[st.preset];

      curExplode += (st.explode - curExplode) * alpha;
      curUnfold += (st.unfold - curUnfold) * alpha;

      const targetCam = new THREE.Vector3(...pv.cam);
      const targetLook = new THREE.Vector3(...pv.look);
      curCam.lerp(targetCam, alpha);
      curLook.lerp(targetLook, alpha);

      const idleSwayYaw = reducedMotion || st.dragging ? 0 : Math.sin(elapsed * 0.55) * 0.055;
      const idleFloat = reducedMotion ? 0 : Math.sin(elapsed * 1.1) * 0.025;

      curYaw += (pv.yaw + st.userYaw + idleSwayYaw - curYaw) * alpha;
      curPitch += (pv.pitch + st.userPitch - curPitch) * alpha;

      rigGroup.rotation.y = curYaw;
      rigGroup.rotation.x = curPitch;
      rigGroup.position.y = idleFloat;

      // Explode layers smoothly along vertical assembly axis
      layer1Group.position.y = 0.11 + curExplode * 0.54;
      layer2Group.position.y = 0.16 + curExplode * 1.08;
      layer3Group.position.y = 0.24 + curExplode * 1.62;
      guideLineMat.opacity = 0.06 + curExplode * 0.28;

      // Stylus hovering dynamically along ink path
      if (!reducedMotion) {
        const pt = inkCurve.getPointAt((elapsed * 0.16) % 1);
        stylusGroup.position.set(pt.x, pt.y + 0.05 + Math.sin(elapsed * 2.2) * 0.02, pt.z);
      }

      // Data pulses gliding along Bezier branches
      branchCurves.forEach(({ curve, offset, bead }) => {
        const t = reducedMotion ? 0.5 : (elapsed * 0.28 + offset) % 1;
        bead.position.copy(curve.getPointAt(t));
      });

      // Real hinged origami cube fold/unfold angle (0 rad flat <-> PI/2 folded)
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
    <div className="landing-stage-shell">
      <div
        ref={hostRef}
        className="landing-stage-viewport"
        role="img"
        aria-label="墨图 3D 悬浮平板与四层结构可交互舞台，支持拖拽旋转"
      >
        {webglFallback && (
          <div className="landing-stage-fallback">
            <svg viewBox="0 0 420 300" width="100%" height="100%">
              <rect x="48" y="185" width="324" height="72" rx="18" fill="#E2E8F0" stroke="#94A3B8" />
              <rect
                x="62"
                y={162 - explode * 36}
                width="296"
                height="60"
                rx="14"
                fill="#FFFFFF"
                stroke="#2563EB"
                strokeWidth="2"
              />
              <rect
                x="76"
                y={136 - explode * 72}
                width="268"
                height="52"
                rx="14"
                fill="rgba(255,255,255,0.9)"
                stroke="#0F766E"
                strokeWidth="2"
              />
              <rect
                x="92"
                y={108 - explode * 108}
                width="236"
                height="46"
                rx="12"
                fill="#EFF6FF"
                stroke="#7C3AED"
                strokeWidth="2"
              />
            </svg>
          </div>
        )}
        <div className="landing-stage-drag-hint">拖拽旋转视角 · 双击复位</div>
      </div>

      {/* Frosted Studio Control Bar */}
      <div className="landing-stage-hud">
        <div className="landing-hud-presets" role="group" aria-label="3D 舞台视角预设">
          {(
            [
              ['overview', '全景总览', <Sparkles key="o" size={14} />],
              ['exploded', '爆炸分层', <Layers key="e" size={14} />],
              ['unfold', '几何展开', <Box key="u" size={14} />],
              ['ink', '笔锋特写', <PenTool key="i" size={14} />]
            ] as Array<[StagePreset, string, React.ReactNode]>
          ).map(([id, label, icon]) => (
            <button
              key={id}
              type="button"
              className={`landing-hud-preset ${preset === id ? 'active' : ''}`}
              onClick={() => onChangePreset(id)}
            >
              {icon}
              <span>{label}</span>
            </button>
          ))}
        </div>

        <div className="landing-hud-sliders">
          <label className="landing-hud-slider">
            <span>层间拆解</span>
            <input
              type="range"
              min={0}
              max={100}
              value={Math.round(explode * 100)}
              onChange={(e) => onChangeExplode(Number(e.target.value) / 100)}
            />
            <strong className="landing-hud-num">{Math.round(explode * 100)}%</strong>
          </label>
          <label className="landing-hud-slider">
            <span>折纸展开</span>
            <input
              type="range"
              min={0}
              max={100}
              value={Math.round(unfold * 100)}
              onChange={(e) => onChangeUnfold(Number(e.target.value) / 100)}
            />
            <strong className="landing-hud-num">{Math.round(unfold * 100)}%</strong>
          </label>
          <button
            type="button"
            className="landing-hud-reset"
            onClick={() => onChangePreset('overview')}
            title="重置默认角度与层级"
          >
            <RotateCw size={14} />
          </button>
        </div>
      </div>
    </div>
  );
};

export default LandingStage3D;
