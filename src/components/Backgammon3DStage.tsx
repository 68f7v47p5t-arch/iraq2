import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import type { BackgammonState, BgColor } from '../lib/onlineApi';

interface Backgammon3DStageProps {
  state: BackgammonState;
  myColor: BgColor;
  isMyTurn: boolean;
  disabled?: boolean;
  onMove: (from: number | 'bar', to: number | 'off') => void;
}

const POINT_W = 1.02;
const HALF_BAR_W = 0.56;
const POINT_LEN = 4.25;
const BOARD_HALF_Z = 5.15;
const CHECKER_R = 0.43;
const CHECKER_H = 0.19;
const TRAY_X = 7.45;

// Exact XZ center of point index (0..23) on the board (facing from White's side at +Z)
function getPointBaseXZ(idx: number): { x: number; z: number; dirZ: number } {
  if (idx >= 0 && idx <= 5) {
    // Top-right quadrant (Black's home): 0 at far right, 5 near bar
    const col = 5 - idx;
    return { x: HALF_BAR_W + (col + 0.5) * POINT_W, z: -BOARD_HALF_Z + 0.42, dirZ: 1 };
  }
  if (idx >= 6 && idx <= 11) {
    // Top-left quadrant: 6 near bar, 11 at far left
    const col = idx - 6;
    return { x: -HALF_BAR_W - (col + 0.5) * POINT_W, z: -BOARD_HALF_Z + 0.42, dirZ: 1 };
  }
  if (idx >= 12 && idx <= 17) {
    // Bottom-left quadrant: 12 at far left, 17 near bar
    const col = 17 - idx;
    return { x: -HALF_BAR_W - (col + 0.5) * POINT_W, z: BOARD_HALF_Z - 0.42, dirZ: -1 };
  }
  // 18..23 Bottom-right quadrant (White's home): 18 near bar, 23 at far right
  const col = idx - 18;
  return { x: HALF_BAR_W + (col + 0.5) * POINT_W, z: BOARD_HALF_Z - 0.42, dirZ: -1 };
}

function createWoodTexture(maxAniso: number, baseHex: string, streakHex: string): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = baseHex;
  ctx.fillRect(0, 0, 512, 512);

  let seed = 42;
  const rand = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };

  for (let i = 0; i < 160; i++) {
    const y = rand() * 512;
    const h = 1 + rand() * 4;
    ctx.fillStyle = streakHex;
    ctx.globalAlpha = 0.08 + rand() * 0.16;
    ctx.beginPath();
    ctx.moveTo(0, y);
    for (let x = 0; x <= 512; x += 64) {
      ctx.lineTo(x, y + Math.sin(x * 0.02 + i) * 3.5);
    }
    ctx.lineTo(512, y + h);
    ctx.lineTo(0, y + h);
    ctx.closePath();
    ctx.fill();
  }
  ctx.globalAlpha = 1;

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAniso;
  return tex;
}

function createFeltTexture(maxAniso: number): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#0e473c';
  ctx.fillRect(0, 0, 512, 512);

  let seed = 109;
  const rand = () => {
    seed = (seed * 48271) % 2147483647;
    return (seed - 1) / 2147483646;
  };

  for (let i = 0; i < 7000; i++) {
    const x = rand() * 512;
    const y = rand() * 512;
    ctx.fillStyle = rand() > 0.5 ? 'rgba(255,255,255,0.03)' : 'rgba(0,0,0,0.05)';
    ctx.fillRect(x, y, 2, 2);
  }

  // Subtle vignette gradient
  const grad = ctx.createRadialGradient(256, 256, 60, 256, 256, 360);
  grad.addColorStop(0, 'rgba(30, 120, 100, 0.16)');
  grad.addColorStop(1, 'rgba(2, 18, 16, 0.42)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 512, 512);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAniso;
  return tex;
}

function createDieFaceTexture(value: number, maxAniso: number): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#faf5ea';
  ctx.fillRect(0, 0, 256, 256);

  // Subtle beveled border
  ctx.strokeStyle = 'rgba(130, 110, 80, 0.25)';
  ctx.lineWidth = 10;
  ctx.strokeRect(5, 5, 246, 246);

  const pipCoords: Record<number, [number, number][]> = {
    1: [[128, 128]],
    2: [[72, 72], [184, 184]],
    3: [[72, 72], [128, 128], [184, 184]],
    4: [[72, 72], [184, 72], [72, 184], [184, 184]],
    5: [[72, 72], [184, 72], [128, 128], [72, 184], [184, 184]],
    6: [[72, 64], [184, 64], [72, 128], [184, 128], [72, 192], [184, 192]],
  };

  for (const [px, py] of pipCoords[value] || []) {
    ctx.beginPath();
    ctx.arc(px, py, 24, 0, Math.PI * 2);
    ctx.fillStyle = value === 1 ? '#b91c1c' : '#1e232a';
    ctx.fill();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAniso;
  return tex;
}

// Compute quaternion-friendly Euler so the specified face (1..6) faces +Y
// BoxGeometry face material order: [+X (3), -X (4), +Y (1), -Y (6), +Z (2), -Z (5)]
function getDieEulerForValue(value: number): THREE.Euler {
  switch (value) {
    case 1:
      return new THREE.Euler(0, 0, 0);
    case 6:
      return new THREE.Euler(Math.PI, 0, 0);
    case 2:
      return new THREE.Euler(-Math.PI / 2, 0, 0);
    case 5:
      return new THREE.Euler(Math.PI / 2, 0, 0);
    case 3:
      return new THREE.Euler(0, 0, Math.PI / 2);
    case 4:
      return new THREE.Euler(0, 0, -Math.PI / 2);
    default:
      return new THREE.Euler(0, 0, 0);
  }
}

export function Backgammon3DStage({
  state,
  myColor,
  isMyTurn,
  disabled = false,
  onMove,
}: Backgammon3DStageProps) {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const [selectedFrom, setSelectedFrom] = useState<number | 'bar' | null>(null);
  const [contextLost, setContextLost] = useState(false);

  // Latest props in refs so the Three.js loop & raycaster never re-mount the WebGL context
  const stateRef = useRef(state);
  stateRef.current = state;
  const myColorRef = useRef(myColor);
  myColorRef.current = myColor;
  const isMyTurnRef = useRef(isMyTurn);
  isMyTurnRef.current = isMyTurn;
  const disabledRef = useRef(disabled);
  disabledRef.current = disabled;
  const selectedRef = useRef<number | 'bar' | null>(selectedFrom);
  selectedRef.current = selectedFrom;
  const onMoveRef = useRef(onMove);
  onMoveRef.current = onMove;

  const lastRollIdRef = useRef(state.rollId);
  const rollAnimRef = useRef(0);
  const rebuildPiecesRef = useRef<(() => void) | null>(null);

  // Reset selection cleanly when turn changes, dice empty, or selected point no longer has valid moves
  useEffect(() => {
    if (!isMyTurn || state.needsRoll || state.validMoves.length === 0) {
      setSelectedFrom(null);
      return;
    }
    if (
      selectedFrom !== null &&
      !state.validMoves.some((mv) => mv.from === selectedFrom)
    ) {
      setSelectedFrom(null);
    }
  }, [isMyTurn, state.needsRoll, state.validMoves, selectedFrom]);

  // Trigger dice roll tumble animation when rollId advances
  useEffect(() => {
    if (state.rollId !== lastRollIdRef.current) {
      lastRollIdRef.current = state.rollId;
      rollAnimRef.current = 1.0;
    }
  }, [state.rollId]);

  // Trigger board pieces & highlights update whenever game state or selection changes
  useEffect(() => {
    rebuildPiecesRef.current?.();
  }, [state, selectedFrom, isMyTurn, myColor]);

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const isSoftwareGl = (() => {
      const gl = document.createElement('canvas').getContext('webgl2');
      if (!gl) return true;
      const ext = gl.getExtension('WEBGL_debug_renderer_info');
      const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
      const gpu = String(gl.getParameter(param));
      gl.getExtension('WEBGL_lose_context')?.loseContext();
      return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
    })();

    const width = Math.max(1, container.clientWidth);
    const height = Math.max(1, container.clientHeight);

    const renderer = new THREE.WebGLRenderer({
      antialias: !isSoftwareGl,
      powerPreference: 'high-performance',
    });
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.08;
    renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2));
    renderer.setSize(width, height);
    renderer.shadowMap.enabled = !isSoftwareGl;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    container.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x0b1a2e);

    const pmrem = new THREE.PMREMGenerator(renderer);
    scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    pmrem.dispose();

    const camera = new THREE.PerspectiveCamera(42, width / height, 0.5, 90);
    const signZ = myColorRef.current === 'black' ? -1 : 1;
    camera.position.set(0.35, 13.6, 10.6 * signZ);
    camera.lookAt(0.35, 0, 0.1 * signZ);

    const maxAniso = renderer.capabilities.getMaxAnisotropy();

    // Three-point warm/cool studio lighting rig
    const hemi = new THREE.HemisphereLight(0xdce8f8, 0x3b2618, 0.92);
    scene.add(hemi);

    const key = new THREE.DirectionalLight(0xffe8c6, 2.1);
    key.position.set(8, 18, 9);
    key.castShadow = !isSoftwareGl;
    key.shadow.mapSize.width = 1024;
    key.shadow.mapSize.height = 1024;
    const sd = 12;
    key.shadow.camera.left = -sd;
    key.shadow.camera.right = sd;
    key.shadow.camera.top = sd;
    key.shadow.camera.bottom = -sd;
    key.shadow.bias = -0.0005;
    key.shadow.normalBias = 0.025;
    scene.add(key);

    const rim = new THREE.DirectionalLight(0x7ab8ff, 0.65);
    rim.position.set(-10, 10, -10);
    scene.add(rim);

    // Procedural PBR textures
    const walnutTex = createWoodTexture(maxAniso, '#4b2d1b', '#2b170c');
    const lightWoodTex = createWoodTexture(maxAniso, '#e5cfb0', '#c7a982');
    const darkPointTex = createWoodTexture(maxAniso, '#732920', '#4a1712');
    const feltTex = createFeltTexture(maxAniso);

    const walnutMat = new THREE.MeshStandardMaterial({
      map: walnutTex,
      roughness: 0.42,
      metalness: 0.08,
    });
    const brassMat = new THREE.MeshStandardMaterial({
      color: 0xd9a441,
      roughness: 0.24,
      metalness: 0.92,
    });
    const feltMat = new THREE.MeshStandardMaterial({
      map: feltTex,
      roughness: 0.95,
      metalness: 0.02,
    });
    const lightPointMat = new THREE.MeshStandardMaterial({
      map: lightWoodTex,
      roughness: 0.62,
      metalness: 0.04,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    });
    const darkPointMat = new THREE.MeshStandardMaterial({
      map: darkPointTex,
      roughness: 0.62,
      metalness: 0.04,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    });

    // --- Composite Walnut Hinged Backgammon Case ---
    const boardGroup = new THREE.Group();
    scene.add(boardGroup);

    // Main recessed felt bed
    const bed = new THREE.Mesh(new THREE.BoxGeometry(13.6, 0.36, 10.6), feltMat);
    bed.position.set(0, -0.18, 0);
    bed.receiveShadow = true;
    boardGroup.add(bed);

    // Outer walnut cabinet frame (4 rails + bear-off tray floor/divider)
    const backWall = new THREE.Mesh(new THREE.BoxGeometry(16.2, 0.92, 0.56), walnutMat);
    backWall.position.set(0.65, 0.14, -5.52);
    backWall.castShadow = true;
    backWall.receiveShadow = true;
    boardGroup.add(backWall);

    const frontWall = new THREE.Mesh(new THREE.BoxGeometry(16.2, 0.92, 0.56), walnutMat);
    frontWall.position.set(0.65, 0.14, 5.52);
    frontWall.castShadow = true;
    frontWall.receiveShadow = true;
    boardGroup.add(frontWall);

    const leftWall = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.92, 11.6), walnutMat);
    leftWall.position.set(-7.17, 0.14, 0);
    leftWall.castShadow = true;
    leftWall.receiveShadow = true;
    boardGroup.add(leftWall);

    const rightInnerWall = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.88, 10.6), walnutMat);
    rightInnerWall.position.set(6.88, 0.12, 0);
    rightInnerWall.castShadow = true;
    boardGroup.add(rightInnerWall);

    const rightOuterWall = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.92, 11.6), walnutMat);
    rightOuterWall.position.set(8.48, 0.14, 0);
    rightOuterWall.castShadow = true;
    boardGroup.add(rightOuterWall);

    // Bear-off tray floor & center divider
    const trayBed = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.36, 10.6), feltMat);
    trayBed.position.set(TRAY_X + 0.14, -0.18, 0);
    trayBed.receiveShadow = true;
    boardGroup.add(trayBed);

    const trayMid = new THREE.Mesh(new THREE.BoxGeometry(1.3, 0.55, 0.32), walnutMat);
    trayMid.position.set(TRAY_X + 0.14, 0.08, 0);
    boardGroup.add(trayMid);

    // Center raised bar (where hit checkers rest)
    const centerBar = new THREE.Mesh(new THREE.BoxGeometry(HALF_BAR_W * 1.92, 0.72, 10.55), walnutMat);
    centerBar.position.set(0, 0.08, 0);
    centerBar.castShadow = true;
    centerBar.receiveShadow = true;
    boardGroup.add(centerBar);

    // Brushed brass hinges & corner clasps (studio realism accents)
    for (const z of [-2.8, 2.8]) {
      const hinge = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.14, 0.75, 12), brassMat);
      hinge.rotation.x = Math.PI / 2;
      hinge.position.set(0, 0.45, z);
      boardGroup.add(hinge);
    }
    for (const z of [-2.4, 2.4]) {
      const clasp = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.28, 0.72), brassMat);
      clasp.position.set(-7.48, 0.14, z);
      boardGroup.add(clasp);
    }

    // 24 Inlaid Triangular Points (both sides wound CCW with upward +Y normals)
    for (let i = 0; i < 24; i++) {
      const { x, z, dirZ } = getPointBaseXZ(i);
      const triShape = new THREE.Shape();
      if (dirZ > 0) {
        triShape.moveTo(POINT_W * 0.46, 0);
        triShape.lineTo(-POINT_W * 0.46, 0);
        triShape.lineTo(0, -POINT_LEN);
      } else {
        triShape.moveTo(-POINT_W * 0.46, 0);
        triShape.lineTo(POINT_W * 0.46, 0);
        triShape.lineTo(0, POINT_LEN);
      }
      triShape.closePath();

      const triGeo = new THREE.ShapeGeometry(triShape);
      triGeo.rotateX(-Math.PI / 2);
      const tri = new THREE.Mesh(triGeo, i % 2 === 0 ? darkPointMat : lightPointMat);
      tri.position.set(x, 0.014, z + (dirZ > 0 ? -0.35 : 0.35));
      tri.receiveShadow = true;
      boardGroup.add(tri);
    }

    // Soft dark tabletop plane beneath the case
    const tablePlane = new THREE.Mesh(
      new THREE.PlaneGeometry(60, 60),
      new THREE.MeshStandardMaterial({ color: 0x0b1727, roughness: 0.9, metalness: 0.05 })
    );
    tablePlane.rotation.x = -Math.PI / 2;
    tablePlane.position.y = -0.38;
    tablePlane.receiveShadow = true;
    scene.add(tablePlane);

    // --- Shared Checker Materials & Composite Geometry ---
    const whiteCheckerMat = new THREE.MeshPhysicalMaterial({
      color: 0xf4eee0,
      roughness: 0.2,
      metalness: 0.06,
      clearcoat: 0.85,
      clearcoatRoughness: 0.14,
    });
    const blackCheckerMat = new THREE.MeshPhysicalMaterial({
      color: 0x1c2129,
      roughness: 0.26,
      metalness: 0.18,
      clearcoat: 0.8,
      clearcoatRoughness: 0.18,
    });
    const whiteRimMat = new THREE.MeshStandardMaterial({
      color: 0xd9c7a6,
      roughness: 0.35,
      metalness: 0.2,
    });
    const blackRimMat = new THREE.MeshStandardMaterial({
      color: 0x475569,
      roughness: 0.35,
      metalness: 0.45,
    });

    const discGeo = new THREE.CylinderGeometry(CHECKER_R, CHECKER_R, CHECKER_H, 24);
    const rimTorusGeo = new THREE.TorusGeometry(CHECKER_R * 0.78, 0.032, 8, 22);
    rimTorusGeo.rotateX(Math.PI / 2);

    const makeChecker = (color: BgColor): THREE.Group => {
      const g = new THREE.Group();
      const disc = new THREE.Mesh(discGeo, color === 'white' ? whiteCheckerMat : blackCheckerMat);
      disc.position.y = CHECKER_H / 2;
      disc.castShadow = true;
      disc.receiveShadow = true;
      g.add(disc);
      const lip = new THREE.Mesh(rimTorusGeo, color === 'white' ? whiteRimMat : blackRimMat);
      lip.position.y = CHECKER_H + 0.004;
      g.add(lip);
      return g;
    };

    // --- Twin 3D Dice with Procedural Pip Faces ---
    const dieTexs = [1, 2, 3, 4, 5, 6].map((v) => createDieFaceTexture(v, maxAniso));
    // BoxGeometry material order: +X, -X, +Y, -Y, +Z, -Z -> 3, 4, 1, 6, 2, 5
    const dieMaterials = [
      dieTexs[2],
      dieTexs[3],
      dieTexs[0],
      dieTexs[5],
      dieTexs[1],
      dieTexs[4],
    ].map(
      (map) =>
        new THREE.MeshPhysicalMaterial({
          map,
          roughness: 0.24,
          metalness: 0.05,
          clearcoat: 0.7,
          clearcoatRoughness: 0.16,
        })
    );
    const dieGeo = new THREE.BoxGeometry(0.76, 0.76, 0.76);
    const die1 = new THREE.Mesh(dieGeo, dieMaterials);
    const die2 = new THREE.Mesh(dieGeo, dieMaterials);
    die1.castShadow = true;
    die2.castShadow = true;
    die1.position.set(2.4, 0.38, 0);
    die2.position.set(3.65, 0.38, 0.35);
    scene.add(die1, die2);

    // Dynamic groups for checkers, highlights, and click hitboxes
    const piecesGroup = new THREE.Group();
    const highlightsGroup = new THREE.Group();
    const hitboxesGroup = new THREE.Group();
    scene.add(piecesGroup, highlightsGroup, hitboxesGroup);

    const originRingGeo = new THREE.RingGeometry(0.45, 0.56, 24);
    originRingGeo.rotateX(-Math.PI / 2);
    const targetRingGeo = new THREE.RingGeometry(0.36, 0.54, 24);
    targetRingGeo.rotateX(-Math.PI / 2);

    const originRingMat = new THREE.MeshBasicMaterial({
      color: 0x38bdf8,
      transparent: true,
      opacity: 0.85,
      side: THREE.DoubleSide,
    });
    const selectedRingMat = new THREE.MeshBasicMaterial({
      color: 0xfbbf24,
      transparent: true,
      opacity: 0.96,
      side: THREE.DoubleSide,
    });
    const targetRingMat = new THREE.MeshBasicMaterial({
      color: 0x34d399,
      transparent: true,
      opacity: 0.95,
      side: THREE.DoubleSide,
    });

    const hitMat = new THREE.MeshBasicMaterial({ visible: false });
    const pointHitGeo = new THREE.BoxGeometry(POINT_W * 0.96, 1.4, POINT_LEN + 0.5);
    const barHitGeo = new THREE.BoxGeometry(HALF_BAR_W * 1.9, 1.4, 4.2);
    const trayHitGeo = new THREE.BoxGeometry(1.5, 1.4, 4.8);

    // Build clickable hitboxes for all 24 points + bar + bear-off tray
    const clickableMeshes: THREE.Mesh[] = [];
    for (let i = 0; i < 24; i++) {
      const { x, z, dirZ } = getPointBaseXZ(i);
      const hb = new THREE.Mesh(pointHitGeo, hitMat);
      hb.position.set(x, 0.4, z + dirZ * (POINT_LEN * 0.48));
      hb.userData = { slot: i };
      hitboxesGroup.add(hb);
      clickableMeshes.push(hb);
    }
    const barHitW = new THREE.Mesh(barHitGeo, hitMat);
    barHitW.position.set(0, 0.5, 2.0);
    barHitW.userData = { slot: 'bar' };
    hitboxesGroup.add(barHitW);
    clickableMeshes.push(barHitW);

    const barHitB = new THREE.Mesh(barHitGeo, hitMat);
    barHitB.position.set(0, 0.5, -2.0);
    barHitB.userData = { slot: 'bar' };
    hitboxesGroup.add(barHitB);
    clickableMeshes.push(barHitB);

    const offHitW = new THREE.Mesh(trayHitGeo, hitMat);
    offHitW.position.set(TRAY_X + 0.14, 0.4, 2.65);
    offHitW.userData = { slot: 'off' };
    hitboxesGroup.add(offHitW);
    clickableMeshes.push(offHitW);

    const offHitB = new THREE.Mesh(trayHitGeo, hitMat);
    offHitB.position.set(TRAY_X + 0.14, 0.4, -2.65);
    offHitB.userData = { slot: 'off' };
    hitboxesGroup.add(offHitB);
    clickableMeshes.push(offHitB);

    const clearGroup = (g: THREE.Group) => {
      while (g.children.length > 0) {
        g.remove(g.children[0]);
      }
    };

    const rebuildBoardVisuals = () => {
      clearGroup(piecesGroup);
      clearGroup(highlightsGroup);

      const s = stateRef.current;
      const sel = selectedRef.current;
      const activeTurn = isMyTurnRef.current && !s.needsRoll && !disabledRef.current;

      const validOrigins = new Set<number | 'bar'>();
      const validTargets = new Set<number | 'off'>();
      if (activeTurn) {
        for (const mv of s.validMoves) {
          validOrigins.add(mv.from);
          if (sel !== null && mv.from === sel) {
            validTargets.add(mv.to);
          }
        }
      }

      // Draw checkers on all 24 points
      for (let i = 0; i < 24; i++) {
        const raw = s.points[i];
        const count = Math.abs(raw);
        if (count === 0) continue;
        const color: BgColor = raw > 0 ? 'white' : 'black';
        const { x, z, dirZ } = getPointBaseXZ(i);

        for (let k = 0; k < count; k++) {
          const checker = makeChecker(color);
          const layer = Math.floor(k / 5);
          const slot = k % 5;
          const pz = z + dirZ * (0.28 + slot * 0.78);
          let py = 0.02 + layer * (CHECKER_H + 0.02);
          // Slightly lift top checker of selected origin point
          if (sel === i && k === count - 1) {
            py += 0.36;
          }
          checker.position.set(x, py, pz);
          piecesGroup.add(checker);
        }

        // Highlight selectable origin points
        if (validOrigins.has(i)) {
          const ring = new THREE.Mesh(
            originRingGeo,
            sel === i ? selectedRingMat : originRingMat
          );
          const topIdx = Math.min(count - 1, 4);
          const rz = z + dirZ * (0.28 + topIdx * 0.78);
          ring.position.set(x, 0.045, rz);
          highlightsGroup.add(ring);
        }
      }

      // Draw bar checkers
      for (let k = 0; k < s.bar.white; k++) {
        const ch = makeChecker('white');
        const lift = sel === 'bar' && myColorRef.current === 'white' && k === s.bar.white - 1 ? 0.35 : 0;
        ch.position.set(0, 0.45 + lift + Math.floor(k / 3) * (CHECKER_H + 0.02), 0.9 + (k % 3) * 0.9);
        piecesGroup.add(ch);
      }
      for (let k = 0; k < s.bar.black; k++) {
        const ch = makeChecker('black');
        const lift = sel === 'bar' && myColorRef.current === 'black' && k === s.bar.black - 1 ? 0.35 : 0;
        ch.position.set(0, 0.45 + lift + Math.floor(k / 3) * (CHECKER_H + 0.02), -0.9 - (k % 3) * 0.9);
        piecesGroup.add(ch);
      }
      if (validOrigins.has('bar')) {
        const ring = new THREE.Mesh(
          originRingGeo,
          sel === 'bar' ? selectedRingMat : originRingMat
        );
        ring.position.set(0, 0.48, myColorRef.current === 'white' ? 1.5 : -1.5);
        highlightsGroup.add(ring);
      }

      // Draw borne-off checkers in side tray
      for (let k = 0; k < s.borneOff.white; k++) {
        const ch = makeChecker('white');
        ch.rotation.x = Math.PI / 2;
        ch.position.set(TRAY_X + 0.14, 0.44, 0.55 + k * 0.25);
        piecesGroup.add(ch);
      }
      for (let k = 0; k < s.borneOff.black; k++) {
        const ch = makeChecker('black');
        ch.rotation.x = Math.PI / 2;
        ch.position.set(TRAY_X + 0.14, 0.44, -0.55 - k * 0.25);
        piecesGroup.add(ch);
      }

      // Draw legal target rings
      for (const target of validTargets) {
        const ring = new THREE.Mesh(targetRingGeo, targetRingMat);
        if (target === 'off') {
          ring.position.set(TRAY_X + 0.14, 0.08, myColorRef.current === 'white' ? 2.6 : -2.6);
          ring.scale.set(1.2, 1, 2.2);
        } else {
          const { x, z, dirZ } = getPointBaseXZ(target);
          const count = Math.abs(s.points[target]);
          const nextSlot = Math.min(count, 4);
          ring.position.set(x, 0.055, z + dirZ * (0.28 + nextSlot * 0.78));
        }
        highlightsGroup.add(ring);
      }

      // Update dice visibility & resting orientation
      const showDice = Boolean(s.dice);
      die1.visible = showDice;
      die2.visible = showDice;
    };

    rebuildPiecesRef.current = rebuildBoardVisuals;
    rebuildBoardVisuals();

    // Pointer raycasting for crisp click/tap interaction
    const raycaster = new THREE.Raycaster();
    const pointer = new THREE.Vector2();

    const onPointerDown = (ev: PointerEvent) => {
      if (!isMyTurnRef.current || disabledRef.current) return;
      const s = stateRef.current;
      if (s.needsRoll || s.validMoves.length === 0) return;

      const rect = renderer.domElement.getBoundingClientRect();
      pointer.x = ((ev.clientX - rect.left) / rect.width) * 2 - 1;
      pointer.y = -((ev.clientY - rect.top) / rect.height) * 2 + 1;
      raycaster.setFromCamera(pointer, camera);

      const hits = raycaster.intersectObjects(clickableMeshes, false);
      if (hits.length === 0) {
        setSelectedFrom(null);
        return;
      }
      const slot = hits[0].object.userData.slot as number | 'bar' | 'off';
      const curSel = selectedRef.current;

      // If a checker is selected and player clicked a valid destination, execute the move!
      if (
        curSel !== null &&
        slot !== 'bar' &&
        s.validMoves.some((mv) => mv.from === curSel && mv.to === slot)
      ) {
        onMoveRef.current(curSel, slot);
        setSelectedFrom(null);
        return;
      }

      // Otherwise if player clicked a valid origin checker, select/toggle it
      if (slot !== 'off' && s.validMoves.some((mv) => mv.from === slot)) {
        setSelectedFrom(curSel === slot ? null : slot);
        return;
      }

      setSelectedFrom(null);
    };

    renderer.domElement.addEventListener('pointerdown', onPointerDown);

    const onResize = () => {
      const w = Math.max(1, container.clientWidth);
      const h = Math.max(1, container.clientHeight);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    };
    window.addEventListener('resize', onResize);

    const onContextLost = (e: Event) => {
      e.preventDefault();
      setContextLost(true);
    };
    const onContextRestored = () => setContextLost(false);
    renderer.domElement.addEventListener('webglcontextlost', onContextLost);
    renderer.domElement.addEventListener('webglcontextrestored', onContextRestored);

    let frameId = 0;
    let disposed = false;
    let prevTime = performance.now();
    const targetQ1 = new THREE.Quaternion();
    const targetQ2 = new THREE.Quaternion();
    const tumbleEuler = new THREE.Euler();

    function afterDraw(cb: () => void) {
      const gl = renderer.getContext() as WebGL2RenderingContext;
      const sync = gl.fenceSync?.(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      if (!sync) {
        frameId = window.setTimeout(cb, 80);
        return;
      }
      gl.flush();
      const poll = () => {
        if (disposed) {
          gl.deleteSync(sync);
          return;
        }
        const status = gl.getSyncParameter(sync, gl.SYNC_STATUS);
        if (status === gl.UNSIGNALED) {
          frameId = window.setTimeout(poll, 5);
        } else {
          gl.deleteSync(sync);
          frameId = window.setTimeout(cb, 80);
        }
      };
      frameId = window.setTimeout(poll, 5);
    }

    const tick = () => {
      if (disposed) return;
      const now = performance.now();
      const dt = Math.min((now - prevTime) / 1000, 0.05);
      prevTime = now;

      // Smooth camera side transition based on player color (White vs Black)
      const targetSignZ = myColorRef.current === 'black' ? -1 : 1;
      camera.position.z = THREE.MathUtils.damp(camera.position.z, 10.6 * targetSignZ, 5, dt);
      camera.lookAt(0.35, 0, 0.1 * targetSignZ);

      // Dice tumble & settle animation
      const s = stateRef.current;
      if (s.dice) {
        targetQ1.setFromEuler(getDieEulerForValue(s.dice[0]));
        targetQ2.setFromEuler(getDieEulerForValue(s.dice[1]));

        const diceXBase = myColorRef.current === 'white' ? 2.6 : -2.6;
        if (rollAnimRef.current > 0.01) {
          rollAnimRef.current = Math.max(0, rollAnimRef.current - dt * 1.9);
          const t = rollAnimRef.current;
          const arcY = Math.sin(t * Math.PI) * 2.2;
          die1.position.set(diceXBase - 0.55 - t * 2.1, 0.38 + arcY, -0.2 + t * 0.6);
          die2.position.set(diceXBase + 0.65 - t * 1.8, 0.38 + arcY * 0.85, 0.35 - t * 0.5);
          tumbleEuler.set(t * 14, t * 10, t * 12);
          die1.rotation.copy(tumbleEuler);
          tumbleEuler.set(t * 12, t * 16, t * 9);
          die2.rotation.copy(tumbleEuler);
        } else {
          die1.position.x = THREE.MathUtils.damp(die1.position.x, diceXBase - 0.58, 10, dt);
          die1.position.y = THREE.MathUtils.damp(die1.position.y, 0.38, 10, dt);
          die1.position.z = THREE.MathUtils.damp(die1.position.z, -0.22, 10, dt);
          die2.position.x = THREE.MathUtils.damp(die2.position.x, diceXBase + 0.68, 10, dt);
          die2.position.y = THREE.MathUtils.damp(die2.position.y, 0.38, 10, dt);
          die2.position.z = THREE.MathUtils.damp(die2.position.z, 0.28, 10, dt);
          die1.quaternion.slerp(targetQ1, 1 - Math.exp(-12 * dt));
          die2.quaternion.slerp(targetQ2, 1 - Math.exp(-12 * dt));
        }
      }

      renderer.render(scene, camera);
      if (isSoftwareGl) afterDraw(tick);
      else frameId = requestAnimationFrame(tick);
    };
    tick();

    return () => {
      disposed = true;
      cancelAnimationFrame(frameId);
      clearTimeout(frameId);
      window.removeEventListener('resize', onResize);
      renderer.domElement.removeEventListener('pointerdown', onPointerDown);
      renderer.domElement.removeEventListener('webglcontextlost', onContextLost);
      renderer.domElement.removeEventListener('webglcontextrestored', onContextRestored);
      walnutTex.dispose();
      lightWoodTex.dispose();
      darkPointTex.dispose();
      feltTex.dispose();
      dieTexs.forEach((t) => t.dispose());
      discGeo.dispose();
      rimTorusGeo.dispose();
      dieGeo.dispose();
      originRingGeo.dispose();
      targetRingGeo.dispose();
      pointHitGeo.dispose();
      barHitGeo.dispose();
      trayHitGeo.dispose();
      renderer.dispose();
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
    };
  }, []);

  if (contextLost) {
    return (
      <div className="w-full h-[360px] sm:h-[460px] rounded-2xl bg-[#0b1a2e] border border-white/10 flex items-center justify-center text-sm text-slate-300 font-bold">
        تم إيقاف عرض الطاولة مؤقتاً — جارٍ الاستعادة...
      </div>
    );
  }

  return (
    <div className="relative w-full h-[340px] sm:h-[460px] rounded-2xl overflow-hidden bg-[#0b1a2e] border border-white/15 shadow-2xl">
      <div ref={mountRef} className="w-full h-full cursor-pointer touch-none" />
      <div className="pointer-events-none absolute bottom-2.5 inset-x-3 flex items-center justify-between text-[11px] font-bold text-slate-200/90">
        <span>
          {isMyTurn
            ? state.needsRoll
              ? 'اضغط زر «ارمِ النرد»'
              : selectedFrom !== null
                ? 'اضغط الحلقة الخضراء لتحريك الحجر'
                : 'اضغط على أحد أحجارك المحددة بالأزرق'
            : 'شاهد حركة الخصم مباشرة على الطاولة'}
        </span>
        <span className="font-mono text-amber-300/90 tabular-nums" dir="ltr">
          {myColor === 'white' ? 'أبيض (White)' : 'أسود (Black)'}
        </span>
      </div>
    </div>
  );
}
