import { useEffect, useRef } from 'react';
import * as THREE from 'three';
import type { PhoneCardPose, TarotDrawCard } from '../../utils/tarotDraw';

const CARD_WIDTH = 0.9;
const CARD_HEIGHT = 1.34;
const CARD_DEPTH = 0.055;
const DPR_CAP = 1.4;
const TEXTURE_WIDTH = 512;
const TEXTURE_HEIGHT = 768;

const LIVE_CARD_GRADE_DEFAULTS = Object.freeze({
  hapaAmount: 0.88,
  goldWarmth: 0.72,
  tealShadow: 0.58,
  inkLines: 0.55,
  goldEdges: 0.32,
  geometry: 0.22,
  grain: 0.28,
  skinProtect: 0.55,
  contrast: 0.38,
  bloomFake: 0.22,
  vignette: 0.42,
});

export interface TarotDraw3DStats {
  cards: number;
  textures: number;
  triangles: number;
  calls: number;
  selectedCardId: string;
}

interface TarotDraw3DManagerProps {
  cards: TarotDrawCard[];
  selectedCardId: string;
  webcamStream: MediaStream | null;
  phoneStream: MediaStream | null;
  phonePose: PhoneCardPose;
  micLevel: number;
  gradeEnabled: boolean;
  onSelectCard: (cardId: string) => void;
  onStats: (stats: TarotDraw3DStats) => void;
}

interface ManagedCardObject {
  group: THREE.Group;
  body: THREE.Mesh<THREE.BoxGeometry, THREE.MeshStandardMaterial>;
  face: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial | THREE.ShaderMaterial>;
  baseFaceMaterial: THREE.MeshBasicMaterial;
  edge: THREE.LineSegments<THREE.EdgesGeometry, THREE.LineBasicMaterial>;
  texture: THREE.Texture | null;
  textureKey: string;
  video: HTMLVideoElement | null;
  videoTexture: THREE.VideoTexture | null;
  gradeMaterial: THREE.ShaderMaterial | null;
  videoKind: 'webcam' | 'phone' | null;
}

interface ThreeSceneState {
  renderer: THREE.WebGLRenderer;
  scene: THREE.Scene;
  camera: THREE.PerspectiveCamera;
  world: THREE.Group;
  raycaster: THREE.Raycaster;
  pointer: THREE.Vector2;
  objects: Map<string, ManagedCardObject>;
  board: THREE.Group;
  raf: number;
  disposed: boolean;
}

type TarotDraw3DData = {
  cards: TarotDrawCard[];
  selectedCardId: string;
  webcamStream: MediaStream | null;
  phoneStream: MediaStream | null;
  phonePose: PhoneCardPose;
  micLevel: number;
  gradeEnabled: boolean;
};

export function TarotDraw3DManager({
  cards,
  selectedCardId,
  webcamStream,
  phoneStream,
  phonePose,
  micLevel,
  gradeEnabled,
  onSelectCard,
  onStats,
}: TarotDraw3DManagerProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const sceneRef = useRef<ThreeSceneState | null>(null);
  const dataRef = useRef<TarotDraw3DData>({ cards, selectedCardId, webcamStream, phoneStream, phonePose, micLevel, gradeEnabled });
  const onSelectCardRef = useRef(onSelectCard);
  const onStatsRef = useRef(onStats);

  useEffect(() => {
    dataRef.current = { cards, selectedCardId, webcamStream, phoneStream, phonePose, micLevel, gradeEnabled };
    syncCards(sceneRef.current, dataRef.current);
  }, [cards, gradeEnabled, micLevel, phonePose, phoneStream, selectedCardId, webcamStream]);

  useEffect(() => {
    onSelectCardRef.current = onSelectCard;
  }, [onSelectCard]);

  useEffect(() => {
    onStatsRef.current = onStats;
  }, [onStats]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return undefined;

    const renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: false,
      alpha: true,
      powerPreference: 'high-performance',
      preserveDrawingBuffer: false,
    });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, DPR_CAP));
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.shadowMap.enabled = false;

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x020916);
    scene.fog = new THREE.FogExp2(0x06182a, 0.035);

    const camera = new THREE.PerspectiveCamera(42, 1, 0.05, 80);
    camera.position.set(0, 1.55, 5.1);
    camera.lookAt(0, 0.42, 0);

    const world = new THREE.Group();
    world.name = 'HapaDevProtoTarotDrawWorld';
    scene.add(world);
    scene.add(new THREE.AmbientLight(0x7dbdff, 1.05));
    const keyLight = new THREE.DirectionalLight(0xffffff, 1.2);
    keyLight.position.set(2.8, 4.6, 3.2);
    scene.add(keyLight);
    const rimLight = new THREE.PointLight(0xff6df2, 8.5, 12);
    rimLight.position.set(-3.4, 1.6, 2.7);
    scene.add(rimLight);

    const board = createBoard();
    world.add(board);

    const state: ThreeSceneState = {
      renderer,
      scene,
      camera,
      world,
      raycaster: new THREE.Raycaster(),
      pointer: new THREE.Vector2(),
      objects: new Map(),
      board,
      raf: 0,
      disposed: false,
    };
    sceneRef.current = state;

    const resize = () => {
      const rect = canvas.getBoundingClientRect();
      const width = Math.max(1, Math.floor(rect.width));
      const height = Math.max(1, Math.floor(rect.height));
      renderer.setSize(width, height, false);
      camera.aspect = width / height;
      camera.updateProjectionMatrix();
    };

    const onPointerDown = (event: PointerEvent) => {
      const rect = canvas.getBoundingClientRect();
      if (!rect.width || !rect.height) return;
      state.pointer.x = ((event.clientX - rect.left) / rect.width) * 2 - 1;
      state.pointer.y = -(((event.clientY - rect.top) / rect.height) * 2 - 1);
      state.raycaster.setFromCamera(state.pointer, state.camera);
      const targets: THREE.Object3D[] = [];
      state.objects.forEach((object) => {
        targets.push(object.face, object.body);
      });
      const hit = state.raycaster.intersectObjects(targets, false)[0];
      const cardId = hit?.object?.userData?.cardId;
      if (typeof cardId === 'string' && cardId) onSelectCardRef.current(cardId);
    };

    resize();
    syncCards(state, dataRef.current);
    window.addEventListener('resize', resize);
    canvas.addEventListener('pointerdown', onPointerDown);

    let lastStatsAt = 0;
    const animate = (now: number) => {
      if (state.disposed) return;
      updateScene(state, dataRef.current, now / 1000);
      renderer.render(scene, camera);
      if (now - lastStatsAt > 500) {
        lastStatsAt = now;
        onStatsRef.current({
          cards: state.objects.size,
          textures: renderer.info.memory.textures,
          triangles: renderer.info.render.triangles,
          calls: renderer.info.render.calls,
          selectedCardId: dataRef.current.selectedCardId,
        });
      }
      state.raf = window.requestAnimationFrame(animate);
    };
    state.raf = window.requestAnimationFrame(animate);

    return () => {
      state.disposed = true;
      window.cancelAnimationFrame(state.raf);
      window.removeEventListener('resize', resize);
      canvas.removeEventListener('pointerdown', onPointerDown);
      state.objects.forEach(disposeManagedCard);
      state.objects.clear();
      disposeObjectTree(state.board);
      renderer.dispose();
      if (sceneRef.current === state) sceneRef.current = null;
    };
  }, []);

  return (
    <canvas
      ref={canvasRef}
      className="tarot-draw-3d-canvas"
      data-tarot-draw-canvas="true"
      aria-label="Hapa Tarot Draw 3D card management space"
    />
  );
}

function createBoard() {
  const group = new THREE.Group();
  group.name = 'TarotDrawTable';
  const table = new THREE.Mesh(
    new THREE.PlaneGeometry(7.2, 4.2),
    new THREE.MeshBasicMaterial({
      color: 0x06111f,
      transparent: true,
      opacity: 0.82,
      side: THREE.DoubleSide,
    }),
  );
  table.rotation.x = -Math.PI / 2;
  table.position.y = -0.68;
  group.add(table);

  const grid = new THREE.GridHelper(7.2, 16, 0x2dccff, 0x233854);
  grid.position.y = -0.675;
  const gridMaterial = grid.material as THREE.Material | THREE.Material[];
  if (Array.isArray(gridMaterial)) {
    gridMaterial.forEach((material) => {
      material.transparent = true;
      material.opacity = 0.22;
    });
  } else {
    gridMaterial.transparent = true;
    gridMaterial.opacity = 0.22;
  }
  group.add(grid);
  return group;
}

function syncCards(state: ThreeSceneState | null, data: TarotDraw3DData) {
  if (!state) return;
  const seen = new Set<string>();
  for (const card of data.cards) {
    seen.add(card.id);
    const object = ensureManagedCard(state, card);
    updateManagedCard(object, card, data);
  }
  for (const [id, object] of state.objects) {
    if (seen.has(id)) continue;
    disposeManagedCard(object);
    state.objects.delete(id);
  }
}

function ensureManagedCard(state: ThreeSceneState, card: TarotDrawCard): ManagedCardObject {
  const existing = state.objects.get(card.id);
  if (existing) return existing;

  const group = new THREE.Group();
  group.name = `TarotDrawCard:${card.title}`;

  const body = new THREE.Mesh(
    new THREE.BoxGeometry(CARD_WIDTH, CARD_HEIGHT, CARD_DEPTH),
    new THREE.MeshStandardMaterial({
      color: 0x0c1726,
      emissive: 0x041425,
      roughness: 0.62,
      metalness: 0.18,
    }),
  );
  const baseFaceMaterial = new THREE.MeshBasicMaterial({
    color: 0xffffff,
    transparent: true,
    toneMapped: false,
  });
  const face = new THREE.Mesh(
    new THREE.PlaneGeometry(CARD_WIDTH * 0.92, CARD_HEIGHT * 0.92),
    baseFaceMaterial,
  );
  face.position.z = CARD_DEPTH / 2 + 0.004;
  const edge = new THREE.LineSegments(
    new THREE.EdgesGeometry(new THREE.BoxGeometry(CARD_WIDTH * 1.02, CARD_HEIGHT * 1.02, CARD_DEPTH * 1.12)),
    new THREE.LineBasicMaterial({
      color: 0x2dccff,
      transparent: true,
      opacity: 0.72,
    }),
  );
  body.userData.cardId = card.id;
  face.userData.cardId = card.id;
  edge.userData.cardId = card.id;
  group.add(body, face, edge);
  state.world.add(group);

  const object: ManagedCardObject = {
    group,
    body,
    face,
    baseFaceMaterial,
    edge,
    texture: null,
    textureKey: '',
    video: null,
    videoTexture: null,
    gradeMaterial: null,
    videoKind: null,
  };
  state.objects.set(card.id, object);
  return object;
}

function updateManagedCard(object: ManagedCardObject, card: TarotDrawCard, data: TarotDraw3DData) {
  const selected = card.id === data.selectedCardId;
  object.group.position.set(card.x, card.y, card.z);
  object.group.rotation.set(card.pitch, card.yaw, card.roll, 'YXZ');
  const scale = selected ? 1.08 : card.zone === 'deck' ? 0.86 : 1;
  object.group.scale.setScalar(scale);
  object.body.material.emissive.set(selected ? card.secondary : '#041425');
  object.body.material.color.set(card.kind === 'phone' ? '#10251f' : card.kind === 'webcam' ? '#102335' : '#0c1726');
  object.edge.material.color.set(selected ? card.secondary : card.accent);
  object.edge.material.opacity = selected ? 0.95 : 0.62;

  if (card.kind === 'webcam' && data.webcamStream) {
    ensureVideoTexture(object, data.webcamStream, data.gradeEnabled, 'webcam');
    return;
  }

  if (card.kind === 'phone' && data.phoneStream) {
    ensureVideoTexture(object, data.phoneStream, data.gradeEnabled, 'phone');
    return;
  }

  releaseVideoTexture(object);
  const textureKey = card.kind === 'phone'
    ? `phone:${JSON.stringify(data.phonePose)}:${card.status}:${data.gradeEnabled}`
    : `${card.id}:${card.title}:${card.subtitle}:${card.status}:${selected}:${data.gradeEnabled}:${data.micLevel.toFixed(2)}`;
  if (object.textureKey !== textureKey) {
    object.texture?.dispose();
    object.texture = card.kind === 'phone'
      ? createPhoneTexture(card, data.phonePose, data.gradeEnabled)
      : createCardTexture(card, selected, data.micLevel, data.gradeEnabled);
    object.textureKey = textureKey;
    applyBaseFaceMaterial(object);
    object.baseFaceMaterial.map = object.texture;
    object.baseFaceMaterial.color.set('#ffffff');
    object.baseFaceMaterial.needsUpdate = true;
  }
}

function ensureVideoTexture(object: ManagedCardObject, stream: MediaStream, gradeEnabled: boolean, kind: 'webcam' | 'phone') {
  if (!object.video || object.video.srcObject !== stream) {
    releaseVideoTexture(object);
    object.texture?.dispose();
    object.texture = null;
    object.textureKey = '';
    const video = document.createElement('video');
    video.srcObject = stream;
    video.muted = true;
    video.playsInline = true;
    video.autoplay = true;
    video.play().catch(() => undefined);
    const texture = new THREE.VideoTexture(video);
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.minFilter = THREE.LinearFilter;
    texture.magFilter = THREE.LinearFilter;
    texture.generateMipmaps = false;
    object.video = video;
    object.videoTexture = texture;
    object.videoKind = kind;
    object.baseFaceMaterial.map = texture;
    object.baseFaceMaterial.needsUpdate = true;
  }
  object.videoKind = kind;
  if (gradeEnabled && object.videoTexture) {
    ensureLiveCardGradeMaterial(object, kind);
  } else {
    disposeLiveCardGradeMaterial(object);
    applyBaseFaceMaterial(object);
    object.baseFaceMaterial.color.set('#ffffff');
    object.baseFaceMaterial.needsUpdate = true;
  }
}

function applyBaseFaceMaterial(object: ManagedCardObject) {
  if (object.face.material !== object.baseFaceMaterial) {
    object.face.material = object.baseFaceMaterial;
  }
}

function ensureLiveCardGradeMaterial(object: ManagedCardObject, kind: 'webcam' | 'phone') {
  if (!object.videoTexture) return false;
  if (!object.gradeMaterial) {
    object.gradeMaterial = createLiveCardHapaGradeMaterial(object.videoTexture, kind === 'webcam');
  }
  object.gradeMaterial.uniforms.inputImage.value = object.videoTexture;
  object.gradeMaterial.uniforms.uMirrorInput.value = kind === 'webcam' ? 1 : 0;
  updateLiveCardGradeMaterialUniforms(object.gradeMaterial, object.videoTexture, object.video, 0);
  if (object.face.material !== object.gradeMaterial) object.face.material = object.gradeMaterial;
  return true;
}

function disposeLiveCardGradeMaterial(object: ManagedCardObject) {
  if (!object.gradeMaterial) return false;
  applyBaseFaceMaterial(object);
  object.gradeMaterial.dispose();
  object.gradeMaterial = null;
  return true;
}

function createLiveCardHapaGradeMaterial(videoTexture: THREE.VideoTexture, mirrorInput: boolean) {
  const material = new THREE.ShaderMaterial({
    uniforms: {
      inputImage: { value: videoTexture },
      uTime: { value: 0 },
      uRenderSize: { value: new THREE.Vector2(1280, 720) },
      uMirrorInput: { value: mirrorInput ? 1 : 0 },
      hapaAmount: { value: LIVE_CARD_GRADE_DEFAULTS.hapaAmount },
      goldWarmth: { value: LIVE_CARD_GRADE_DEFAULTS.goldWarmth },
      tealShadow: { value: LIVE_CARD_GRADE_DEFAULTS.tealShadow },
      inkLines: { value: LIVE_CARD_GRADE_DEFAULTS.inkLines },
      goldEdges: { value: LIVE_CARD_GRADE_DEFAULTS.goldEdges },
      hapaGeometry: { value: LIVE_CARD_GRADE_DEFAULTS.geometry },
      grain: { value: LIVE_CARD_GRADE_DEFAULTS.grain },
      skinProtect: { value: LIVE_CARD_GRADE_DEFAULTS.skinProtect },
      contrast: { value: LIVE_CARD_GRADE_DEFAULTS.contrast },
      bloomFake: { value: LIVE_CARD_GRADE_DEFAULTS.bloomFake },
      vignette: { value: LIVE_CARD_GRADE_DEFAULTS.vignette },
    },
    vertexShader: `
      varying vec2 vUv;

      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      precision mediump float;

      uniform sampler2D inputImage;
      uniform float uTime;
      uniform vec2 uRenderSize;
      uniform int uMirrorInput;
      uniform float hapaAmount;
      uniform float goldWarmth;
      uniform float tealShadow;
      uniform float inkLines;
      uniform float goldEdges;
      uniform float hapaGeometry;
      uniform float grain;
      uniform float skinProtect;
      uniform float contrast;
      uniform float bloomFake;
      uniform float vignette;

      varying vec2 vUv;

      float sat(float x) { return clamp(x, 0.0, 1.0); }
      vec3 sat3(vec3 x) { return clamp(x, 0.0, 1.0); }

      vec4 readInput(vec2 uv) {
        vec2 sampleUv = clamp(uv, vec2(0.0), vec2(1.0));
        if (uMirrorInput == 1) sampleUv.x = 1.0 - sampleUv.x;
        return texture2D(inputImage, sampleUv);
      }

      float luma(vec3 c) {
        return dot(c, vec3(0.2126, 0.7152, 0.0722));
      }

      float hash12(vec2 p) {
        vec3 p3 = fract(vec3(p.xyx) * 0.1031);
        p3 += dot(p3, p3.yzx + 33.33);
        return fract((p3.x + p3.y) * p3.z);
      }

      float ring(vec2 p, float r, float w) {
        return smoothstep(w, 0.0, abs(length(p) - r));
      }

      float lineGrid(vec2 p, float angle, float width) {
        vec2 d = vec2(cos(angle), sin(angle));
        float distToLine = abs(dot(p, vec2(-d.y, d.x)));
        return smoothstep(width, 0.0, distToLine);
      }

      float skinMask(vec3 c) {
        float y = luma(c);
        float maxc = max(max(c.r, c.g), c.b);
        float minc = min(min(c.r, c.g), c.b);
        float s = (maxc - minc) / max(maxc, 0.001);
        float warm = smoothstep(-0.05, 0.22, c.r - c.g) * smoothstep(0.02, 0.28, c.r - c.b);
        float mid = smoothstep(0.10, 0.35, y) * (1.0 - smoothstep(0.93, 1.0, y));
        float chroma = smoothstep(0.06, 0.35, s);
        return sat(warm * mid * chroma);
      }

      vec3 contrastCurve(vec3 c, float amount) {
        c = mix(c, smoothstep(vec3(0.0), vec3(1.0), c), amount);
        return sat3((c - 0.5) * (1.0 + amount * 0.55) + 0.5);
      }

      vec3 hapaPalette(vec3 c) {
        float y = luma(c);
        vec3 ink = vec3(0.014, 0.020, 0.030);
        vec3 midnight = vec3(0.020, 0.055, 0.090);
        vec3 teal = vec3(0.030, 0.190, 0.210);
        vec3 umber = vec3(0.320, 0.210, 0.130);
        vec3 parchment = vec3(0.740, 0.640, 0.480);
        vec3 antique = vec3(0.940, 0.660, 0.250);
        vec3 bone = vec3(0.980, 0.900, 0.720);

        vec3 pal = mix(ink, midnight, smoothstep(0.02, 0.20, y));
        pal = mix(pal, teal, smoothstep(0.09, 0.38, y) * tealShadow);
        pal = mix(pal, umber, smoothstep(0.24, 0.56, y) * (0.35 + 0.35 * goldWarmth));
        pal = mix(pal, parchment, smoothstep(0.40, 0.76, y) * 0.72);
        pal = mix(pal, antique, smoothstep(0.62, 0.94, y) * goldWarmth);
        pal = mix(pal, bone, smoothstep(0.82, 1.00, y) * 0.65);

        float detail = y * 0.55 + 0.25;
        return sat3(pal * detail + c * 0.33);
      }

      float sobelEdge(vec2 uv) {
        vec2 px = 1.0 / max(uRenderSize, vec2(1.0));

        float tl = luma(readInput(uv + px * vec2(-1.0,  1.0)).rgb);
        float t = luma(readInput(uv + px * vec2( 0.0,  1.0)).rgb);
        float tr = luma(readInput(uv + px * vec2( 1.0,  1.0)).rgb);
        float l = luma(readInput(uv + px * vec2(-1.0,  0.0)).rgb);
        float r = luma(readInput(uv + px * vec2( 1.0,  0.0)).rgb);
        float bl = luma(readInput(uv + px * vec2(-1.0, -1.0)).rgb);
        float b = luma(readInput(uv + px * vec2( 0.0, -1.0)).rgb);
        float br = luma(readInput(uv + px * vec2( 1.0, -1.0)).rgb);

        float gx = -tl - 2.0 * l - bl + tr + 2.0 * r + br;
        float gy = -bl - 2.0 * b - br + tl + 2.0 * t + tr;
        float g = sqrt(gx * gx + gy * gy);
        return smoothstep(0.10, 0.36, g);
      }

      float celestialOverlay(vec2 uv) {
        vec2 aspect = vec2(uRenderSize.x / max(1.0, uRenderSize.y), 1.0);
        vec2 p = (uv - 0.5) * aspect;
        float d = length(p);
        float a = atan(p.y, p.x);

        float rings = 0.0;
        rings += ring(p, 0.18, 0.0025);
        rings += ring(p, 0.31, 0.0020);
        rings += ring(p, 0.47, 0.0018);

        float rays = pow(abs(cos(a * 8.0)), 42.0) * smoothstep(0.06, 0.18, d) * (1.0 - smoothstep(0.48, 0.72, d));
        float cross = lineGrid(p, 0.0, 0.0014) + lineGrid(p, 1.5708, 0.0014) + lineGrid(p, 0.7854, 0.0011) * 0.55 + lineGrid(p, -0.7854, 0.0011) * 0.55;
        cross *= (1.0 - smoothstep(0.45, 0.80, d));

        vec2 cell = floor((uv + vec2(uTime * 0.008, -uTime * 0.005)) * 80.0);
        float star = step(0.992, hash12(cell));
        float sparkle = star * pow(hash12(cell + 19.17), 3.0);

        return sat((rings + rays * 0.65 + cross * 0.20) * hapaGeometry + sparkle * hapaGeometry * 0.55);
      }

      void main() {
        vec2 uv = vUv;
        vec4 src4 = readInput(uv);
        vec3 src = sat3(src4.rgb);

        vec3 c = src;
        c = pow(c, vec3(0.92));
        c = contrastCurve(c, contrast);

        float y = luma(c);
        float sm = skinMask(c) * skinProtect;
        vec3 stylized = hapaPalette(c);

        vec3 skinTone = c * vec3(1.10, 1.00, 0.88) + vec3(0.030, 0.014, 0.000);
        stylized = mix(stylized, sat3(skinTone), sm * 0.72);

        float hot = smoothstep(0.66, 1.0, y);
        stylized += vec3(1.00, 0.62, 0.20) * hot * bloomFake * goldWarmth;

        float e = sobelEdge(uv) * inkLines;
        vec3 ink = vec3(0.018, 0.012, 0.010);
        vec3 gold = vec3(1.00, 0.62, 0.20);
        stylized = mix(stylized, ink, e * (0.42 + 0.30 * (1.0 - y)));
        stylized += gold * e * goldEdges * smoothstep(0.18, 0.72, y);

        float geo = celestialOverlay(uv);
        stylized += vec3(1.00, 0.68, 0.24) * geo * 0.50;
        stylized += vec3(0.08, 0.45, 0.55) * geo * 0.12;

        float n1 = hash12(uv * uRenderSize + uTime * 12.0);
        float n2 = hash12(floor(uv * uRenderSize * 0.33));
        float paper = (n1 - 0.5) * 0.075 + (n2 - 0.5) * 0.045;
        stylized += paper * grain;

        vec2 aspect = vec2(uRenderSize.x / max(1.0, uRenderSize.y), 1.0);
        vec2 p = (uv - 0.5) * aspect;
        float vig = smoothstep(0.92, 0.22, length(p));
        vec3 edgeTone = vec3(0.010, 0.017, 0.028);
        stylized = mix(edgeTone, stylized, mix(1.0, vig, vignette));

        vec3 outColor = sat3(mix(src, sat3(stylized), hapaAmount));
        gl_FragColor = vec4(outColor, src4.a);
      }
    `,
    transparent: false,
    depthWrite: true,
    depthTest: true,
    side: THREE.DoubleSide,
    toneMapped: false,
  });
  material.userData.hapaCameraCardShader = true;
  return material;
}

function updateLiveCardGradeMaterialUniforms(
  material: THREE.ShaderMaterial,
  videoTexture: THREE.VideoTexture | null,
  video: HTMLVideoElement | null,
  elapsed = 0,
) {
  if (videoTexture && material.uniforms.inputImage.value !== videoTexture) {
    material.uniforms.inputImage.value = videoTexture;
  }
  material.uniforms.uTime.value = elapsed;
  const width = Math.max(1, Math.floor(video?.videoWidth || 1280));
  const height = Math.max(1, Math.floor(video?.videoHeight || 720));
  const renderSize = material.uniforms.uRenderSize.value as THREE.Vector2;
  if (renderSize.x !== width || renderSize.y !== height) renderSize.set(width, height);
}

function updateScene(state: ThreeSceneState, data: TarotDraw3DData, elapsed: number) {
  state.board.rotation.z = Math.sin(elapsed * 0.13) * 0.004;
  for (const card of data.cards) {
    const object = state.objects.get(card.id);
    if (!object) continue;
    if (object.gradeMaterial) updateLiveCardGradeMaterialUniforms(object.gradeMaterial, object.videoTexture, object.video, elapsed);
    const selected = card.id === data.selectedCardId;
    const lift = selected ? Math.sin(elapsed * 2.1) * 0.018 : card.kind !== 'tarot' ? Math.sin(elapsed * 1.4 + card.x) * 0.012 : 0;
    object.group.position.y = card.y + lift;
  }
}

function createCardTexture(card: TarotDrawCard, selected: boolean, micLevel: number, gradeEnabled: boolean) {
  const canvas = document.createElement('canvas');
  canvas.width = TEXTURE_WIDTH;
  canvas.height = TEXTURE_HEIGHT;
  const ctx = canvas.getContext('2d');
  if (!ctx) return new THREE.CanvasTexture(canvas);

  const grad = ctx.createLinearGradient(0, 0, TEXTURE_WIDTH, TEXTURE_HEIGHT);
  grad.addColorStop(0, '#07111f');
  grad.addColorStop(0.45, gradeEnabled ? '#0f2940' : '#101927');
  grad.addColorStop(1, '#030712');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, TEXTURE_WIDTH, TEXTURE_HEIGHT);
  ctx.strokeStyle = selected ? card.secondary : card.accent;
  ctx.lineWidth = selected ? 14 : 9;
  roundedRect(ctx, 26, 26, 460, 716, 34);
  ctx.stroke();

  const mediaY = 58;
  const mediaH = 520;
  ctx.fillStyle = hexToRgba(card.accent, gradeEnabled ? 0.19 : 0.12);
  roundedRect(ctx, 52, mediaY, 408, mediaH, 24);
  ctx.fill();
  ctx.strokeStyle = hexToRgba(card.secondary, 0.28);
  ctx.lineWidth = 3;
  roundedRect(ctx, 66, mediaY + 14, 380, mediaH - 28, 18);
  ctx.stroke();

  const cx = TEXTURE_WIDTH / 2;
  const cy = mediaY + mediaH * 0.47;
  const glow = ctx.createRadialGradient(cx, cy, 18, cx, cy, 230);
  glow.addColorStop(0, hexToRgba(card.secondary, 0.38));
  glow.addColorStop(0.42, hexToRgba(card.accent, 0.2));
  glow.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = glow;
  ctx.fillRect(52, mediaY, 408, mediaH);
  ctx.strokeStyle = hexToRgba(card.accent, 0.52);
  ctx.lineWidth = 4;
  for (let i = 0; i < 4; i += 1) {
    ctx.beginPath();
    ctx.ellipse(cx, cy, 66 + i * 38, 38 + i * 24, i * 0.32, 0, Math.PI * 2);
    ctx.stroke();
  }
  ctx.fillStyle = hexToRgba(card.secondary, 0.62);
  ctx.font = '900 92px ui-monospace, SFMono-Regular, Menlo, monospace';
  ctx.textAlign = 'center';
  ctx.fillText(card.kind === 'webcam' ? 'CAM' : card.kind === 'phone' ? 'PHONE' : 'HAPA', cx, cy + 28);
  ctx.textAlign = 'left';

  if (card.kind === 'webcam') drawWaveform(ctx, micLevel, card.accent);
  drawCardLowerThird(ctx, card, {
    kicker: `${card.kind.toUpperCase()} / ${card.zone.toUpperCase()}`,
    detail: card.status.toUpperCase(),
  });
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

function createPhoneTexture(card: TarotDrawCard, pose: PhoneCardPose, gradeEnabled: boolean) {
  const canvas = document.createElement('canvas');
  canvas.width = TEXTURE_WIDTH;
  canvas.height = TEXTURE_HEIGHT;
  const ctx = canvas.getContext('2d');
  if (!ctx) return new THREE.CanvasTexture(canvas);
  ctx.fillStyle = gradeEnabled ? '#061b1b' : '#07111f';
  ctx.fillRect(0, 0, TEXTURE_WIDTH, TEXTURE_HEIGHT);
  ctx.strokeStyle = card.accent;
  ctx.lineWidth = 10;
  roundedRect(ctx, 48, 40, 416, 688, 52);
  ctx.stroke();
  ctx.fillStyle = 'rgba(69, 242, 200, 0.11)';
  roundedRect(ctx, 76, 92, 360, 484, 34);
  ctx.fill();
  ctx.strokeStyle = hexToRgba(card.accent, 0.35);
  ctx.lineWidth = 2;
  for (let i = 0; i < 9; i += 1) {
    const y = 128 + i * 45;
    ctx.beginPath();
    ctx.moveTo(96, y);
    ctx.lineTo(416, y + Math.sin(i * 0.7) * 12);
    ctx.stroke();
  }
  ctx.fillStyle = hexToRgba(card.accent, 0.72);
  ctx.font = '900 72px ui-monospace, SFMono-Regular, Menlo, monospace';
  ctx.textAlign = 'center';
  ctx.fillText('PHONE', 256, 212);
  ctx.font = '800 22px ui-monospace, SFMono-Regular, Menlo, monospace';
  ctx.fillStyle = '#a9d9ff';
  ctx.fillText(`X ${pose.x.toFixed(2)}  Y ${pose.y.toFixed(2)}  Z ${pose.z.toFixed(2)}`, 256, 292);
  ctx.fillText(`YAW ${pose.yaw.toFixed(2)}  PITCH ${pose.pitch.toFixed(2)}`, 256, 330);
  ctx.fillStyle = pose.laserTagged ? card.secondary : '#79f58f';
  ctx.fillText(pose.laserTagged ? 'LASER TAG ARMED' : 'LASER IDLE', 256, 408);
  ctx.fillStyle = pose.tractorActive ? card.secondary : '#79f58f';
  ctx.fillText(pose.tractorActive ? 'TRACTOR ACTIVE' : 'TRACTOR IDLE', 256, 448);
  ctx.textAlign = 'left';
  drawCardLowerThird(ctx, card, {
    kicker: `PHONE / ${pose.cameraFacing.toUpperCase()}`,
    detail: card.status === 'live' ? 'LOCAL CONTROLLER' : card.status.toUpperCase(),
  });
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

function drawCardLowerThird(ctx: CanvasRenderingContext2D, card: TarotDrawCard, options: { kicker: string; detail: string }) {
  const x = 62;
  const y = 604;
  const width = 388;
  const height = 108;
  const statusColor = card.status === 'live' ? '#79f58f' : card.status === 'blocked' ? '#ff746d' : '#f6c96d';
  ctx.fillStyle = 'rgba(2, 8, 20, 0.82)';
  roundedRect(ctx, x, y, width, height, 18);
  ctx.fill();
  ctx.strokeStyle = hexToRgba(card.accent, 0.62);
  ctx.lineWidth = 2;
  roundedRect(ctx, x + 2, y + 2, width - 4, height - 4, 16);
  ctx.stroke();

  ctx.fillStyle = hexToRgba(card.accent, 0.96);
  drawFittedTextLine(ctx, options.kicker, x + 20, y + 27, width - 40, 16, 11, '800');
  ctx.fillStyle = '#ecfbff';
  drawFittedTextLine(ctx, card.title.toUpperCase(), x + 20, y + 62, width - 40, 29, 16, '900');
  ctx.fillStyle = '#a9d9ff';
  drawFittedTextLine(ctx, card.subtitle, x + 20, y + 84, width - 40, 16, 10, '650');
  ctx.fillStyle = statusColor;
  drawFittedTextLine(ctx, options.detail, x + 20, y + 103, width - 40, 13, 9, '850');
}

function drawWaveform(ctx: CanvasRenderingContext2D, micLevel: number, accent: string) {
  const y = 462;
  const level = Math.max(0, Math.min(1, micLevel));
  ctx.strokeStyle = hexToRgba(accent, 0.95);
  ctx.lineWidth = 6;
  ctx.beginPath();
  for (let i = 0; i < 42; i += 1) {
    const x = 72 + i * 9;
    const amp = 10 + Math.sin(i * 0.7) * 6 + level * 52;
    const nextY = y + Math.sin(i * 0.92) * amp;
    if (i === 0) ctx.moveTo(x, nextY);
    else ctx.lineTo(x, nextY);
  }
  ctx.stroke();
}

function drawFittedTextLine(
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  maxWidth: number,
  maxSize: number,
  minSize: number,
  weight: string,
) {
  const family = 'ui-monospace, SFMono-Regular, Menlo, monospace';
  const value = String(text || '').trim();
  let size = maxSize;
  while (size > minSize) {
    ctx.font = `${weight} ${size}px ${family}`;
    if (ctx.measureText(value).width <= maxWidth) break;
    size -= 1;
  }
  ctx.font = `${weight} ${size}px ${family}`;
  if (ctx.measureText(value).width <= maxWidth) {
    ctx.fillText(value, x, y);
    return;
  }
  let clipped = value;
  while (clipped.length > 1 && ctx.measureText(`${clipped}...`).width > maxWidth) {
    clipped = clipped.slice(0, -1);
  }
  ctx.fillText(`${clipped}...`, x, y);
}

function roundedRect(ctx: CanvasRenderingContext2D, x: number, y: number, width: number, height: number, radius: number) {
  const r = Math.min(radius, width / 2, height / 2);
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + width, y, x + width, y + height, r);
  ctx.arcTo(x + width, y + height, x, y + height, r);
  ctx.arcTo(x, y + height, x, y, r);
  ctx.arcTo(x, y, x + width, y, r);
  ctx.closePath();
}

function hexToRgba(hex: string, alpha: number) {
  const normalized = String(hex || '#ffffff').replace('#', '');
  if (!/^[0-9a-f]{6}$/i.test(normalized)) return `rgba(255,255,255,${alpha})`;
  const r = Number.parseInt(normalized.slice(0, 2), 16);
  const g = Number.parseInt(normalized.slice(2, 4), 16);
  const b = Number.parseInt(normalized.slice(4, 6), 16);
  return `rgba(${r},${g},${b},${alpha})`;
}

function releaseVideoTexture(object: ManagedCardObject) {
  disposeLiveCardGradeMaterial(object);
  if (object.video) {
    object.video.pause();
    object.video.srcObject = null;
    object.video.removeAttribute('src');
    object.video.load();
  }
  object.videoTexture?.dispose();
  object.video = null;
  object.videoTexture = null;
  object.videoKind = null;
  object.baseFaceMaterial.map = object.texture;
  object.baseFaceMaterial.color.set('#ffffff');
  object.baseFaceMaterial.needsUpdate = true;
  applyBaseFaceMaterial(object);
}

function disposeManagedCard(object: ManagedCardObject) {
  releaseVideoTexture(object);
  object.texture?.dispose();
  disposeObjectTree(object.group);
}

function disposeObjectTree(root: THREE.Object3D) {
  root.traverse((child) => {
    const mesh = child as THREE.Mesh;
    mesh.geometry?.dispose?.();
    const material = mesh.material;
    if (Array.isArray(material)) {
      material.forEach((item) => item.dispose?.());
    } else {
      material?.dispose?.();
    }
  });
  root.parent?.remove(root);
}
