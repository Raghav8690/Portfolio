import * as THREE from 'three';
import { Water } from 'three/examples/jsm/objects/Water.js';
import { Sky } from 'three/examples/jsm/objects/Sky.js';
import { gsap } from 'gsap';
import portfolio from './data/portfolio.json';
import './styles.css';

/* ------------------------------------------------------------------ */
/* Fallbacks first: reduced motion or no WebGL -> plain list page     */
/* ------------------------------------------------------------------ */
const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
if (reducedMotion) {
  window.location.replace('/list.html');
  throw new Error('Reduced motion: showing list page');
}

function webglAvailable(): boolean {
  try {
    const canvas = document.createElement('canvas');
    return !!(window.WebGLRenderingContext &&
      (canvas.getContext('webgl2') || canvas.getContext('webgl')));
  } catch {
    return false;
  }
}
if (!webglAvailable()) {
  window.location.replace('/list.html');
  throw new Error('WebGL unavailable: showing list page');
}

/* ------------------------------------------------------------------ */
/* Types & data                                                        */
/* ------------------------------------------------------------------ */
interface IslandDef {
  id: string;
  title: string;
  category: string;
  summary: string;
  description: string;
  features: string[];
  stack: string[];
  context?: string;
  links: { label: string; url: string }[];
  island: { tree: 'palm' | 'pine' | 'oak'; accent: string };
}
const projects = portfolio.projects as unknown as IslandDef[];

/* Info islands are composed from the same resume data sections the list page
   renders — About, Experience, Certifications — so content never drifts. */
type ResumeSection = {
  basics: IslandDef['links'] extends never ? never : {
    name: string; role: string; location: string; email: string; summary: string;
    links: IslandDef['links'];
  };
  quick_stats: string[];
  experience: { title: string; company: string; location: string; period: string; tech: string[]; highlights: string[] }[];
  skills: { group: string; items: string[] }[];
  education: { degree: string; institution: string; period: string; meta: string }[];
  certifications: { title: string }[];
};
const resume = portfolio as unknown as ResumeSection;

const infoIslands: IslandDef[] = [
  {
    id: 'about',
    title: `About ${resume.basics.name.split(' ')[0]}`,
    category: `Personal · ${resume.basics.location}`,
    summary: resume.basics.summary,
    description: resume.basics.summary,
    features: [
      ...resume.quick_stats.map((s) => `⚓ ${s}`),
      ...resume.education.map((e) => `🎓 ${e.degree} — ${e.institution} (${e.period}) · ${e.meta}`),
      `✉️ ${resume.basics.email}`,
    ],
    stack: resume.skills.map((g) => g.group),
    links: resume.basics.links,
    island: { tree: 'palm', accent: '#eab308' },
  },
  {
    id: 'experience',
    title: 'Experience',
    category: 'Industry Experience · Internships',
    summary: 'Three AI/ML internships across computer vision, data pipelines and semantic search.',
    description:
      'Industry experience shipping ML systems — CV prototypes deployed on real devices, data pipelines that cut manual work by 60%, and Elasticsearch semantic search hosted on AWS.',
    features: resume.experience.flatMap((e) => [
      `${e.company} — ${e.title} (${e.period})`,
      ...e.highlights.map((h) => `↳ ${h}`),
    ]),
    stack: [...new Set(resume.experience.flatMap((e) => e.tech))],
    links: portfolio.basics.links as IslandDef['links'],
    island: { tree: 'pine', accent: '#fb7185' },
  },
  {
    id: 'certifications',
    title: 'Certifications',
    category: 'Certifications & Achievements',
    summary: 'Certifications and competitive achievements.',
    description: 'Certificates, workshops and a Datathon podium finish.',
    features: [
      ...resume.certifications.map((c) => `🏅 ${c.title}`),
      ...resume.skills.map((g) => `Skills — ${g.group}: ${g.items.slice(0, 5).join(', ')}${g.items.length > 5 ? '…' : ''}`),
    ],
    stack: [],
    links: portfolio.basics.links as IslandDef['links'],
    island: { tree: 'oak', accent: '#facc15' },
  },
];

const projectsAndInfo: IslandDef[] = [...projects, ...infoIslands];

const WORLD_R = 118;
const ISLAND_COLLISION_R = 9.5;
const ISLAND_TRIGGER_R = 15;

/* Deterministic ring layout so islands never overlap each other. */
const islandDefs = projectsAndInfo.map((p, i) => {
  const angle = (i / projectsAndInfo.length) * Math.PI * 2 + 0.35;
  const radius = 60 + (i % 2) * 20 + (i % 3) * 8;
  return {
    project: p,
    x: Math.cos(angle) * radius,
    z: Math.sin(angle) * radius,
  };
});

/* Treasure island: hidden in the middle of the chart until the sailor has
   explored a few islands, then it unlocks with its contact card. */
const contactDef: IslandDef = {
  id: 'contact',
  title: 'Contact Me',
  category: 'Treasure Island · Say hello',
  summary: `You found it — the treasure island. I'm ${resume.basics.name}, an AI/ML engineer from ${resume.basics.location} who builds vision, NLP and agentic systems. Fastest way to reach me is email; my code lives on GitHub and my problem-solving on LeetCode.`,
  description: `You found it — the treasure island. I'm ${resume.basics.name}, an AI/ML engineer from ${resume.basics.location} who builds vision, NLP and agentic systems. Fastest way to reach me is email; my code lives on GitHub and my problem-solving on LeetCode.`,
  features: [
    `Email: ${resume.basics.email}`,
    `Location: ${resume.basics.location}`,
    `Open to AI/ML roles, internships and collaborations`,
  ],
  stack: [],
  links: [
    { label: 'Email Me', url: `mailto:${resume.basics.email}` },
    ...resume.basics.links.filter((l) => l.label !== 'Email'),
  ],
  island: { tree: 'palm', accent: '#facc15' },
};
projectsAndInfo.push(contactDef);
const CONTACT_IDX = projectsAndInfo.length - 1;
const TOTAL_EXPLORABLE = islandDefs.length;
const CONTACT_POS = { x: 0, z: -34 };
const CONTACT_UNLOCK_AT = 4;

/* Exploration progress, persisted across visits */
const explored = new Set<string>();
try {
  for (const id of JSON.parse(localStorage.getItem('exploredIslands') || '[]') as string[]) explored.add(id);
} catch { /* first visit or storage unavailable */ }
let contactUnlocked = explored.size >= CONTACT_UNLOCK_AT;
let contactWarned = false;

/* Seeded random so every island looks the same on every load. */
function mulberry32(seed: number) {
  return () => {
    seed |= 0; seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/* ------------------------------------------------------------------ */
/* Renderer / scene / camera                                           */
/* ------------------------------------------------------------------ */
const canvas = document.getElementById('scene') as HTMLCanvasElement;
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 0.85;

const scene = new THREE.Scene();
scene.fog = new THREE.Fog(0xf0b183, 95, 360); // warm peach haze at sunset

const camera = new THREE.PerspectiveCamera(
  55, window.innerWidth / window.innerHeight, 0.1, 12000,
);

/* Sunset sun: just above the horizon, ahead-left of the starting view so the
   opening shot looks straight down a glitter path toward the setting sun. */
const sun = new THREE.Vector3();
const phi = THREE.MathUtils.degToRad(90 - 5);
const theta = THREE.MathUtils.degToRad(200);
sun.setFromSphericalCoords(1, phi, theta);

const hemi = new THREE.HemisphereLight(0xffc98a, 0x2e4a66, 0.5);
scene.add(hemi);
const sunLight = new THREE.DirectionalLight(0xffa04d, 2.4);
sunLight.position.copy(sun).multiplyScalar(200);
scene.add(sunLight);

/* Sky — low sun gives the Sky shader its orange horizon / pink upper sky */
const sky = new Sky();
sky.scale.setScalar(4500);
const skyU = sky.material.uniforms as Record<string, { value: unknown }>;
skyU['turbidity'].value = 8;
skyU['rayleigh'].value = 2.2;
skyU['mieCoefficient'].value = 0.01;
skyU['mieDirectionalG'].value = 0.9;
skyU['sunPosition'].value = sun;
scene.add(sky);

/* Ocean (three.js Water example; normals texture ships in public/) */
const waterNormals = new THREE.TextureLoader().load(
  '/textures/waternormals.jpg',
  () => hideLoading(),
  undefined,
  () => hideLoading(),
);
waterNormals.wrapS = waterNormals.wrapT = THREE.RepeatWrapping;

const water = new Water(new THREE.PlaneGeometry(1200, 1200), {
  textureWidth: 512,
  textureHeight: 512,
  waterNormals,
  sunDirection: sun.clone(),
  sunColor: 0xffa04d,
  waterColor: 0x00506e,
  distortionScale: 1.9,
  fog: true,
});
water.rotation.x = -Math.PI / 2;
scene.add(water);

/* Visible sun: layered glow sprites sitting on the horizon in the sun's
   direction (the Sky shader's own disc is subtle at this exposure). */
function makeGlowTexture(): THREE.Texture {
  const c = document.createElement('canvas');
  c.width = c.height = 256;
  const ctx = c.getContext('2d')!;
  const g = ctx.createRadialGradient(128, 128, 0, 128, 128, 128);
  g.addColorStop(0, 'rgba(255,255,255,1)');
  g.addColorStop(0.25, 'rgba(255,244,214,0.85)');
  g.addColorStop(0.55, 'rgba(255,196,110,0.35)');
  g.addColorStop(1, 'rgba(255,160,60,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 256, 256);
  return new THREE.CanvasTexture(c);
}
const glowTex = makeGlowTexture();
function addSunSprite(scale: number, color: number, opacity: number) {
  const sprite = new THREE.Sprite(new THREE.SpriteMaterial({
    map: glowTex, color, transparent: true, opacity,
    blending: THREE.AdditiveBlending, depthWrite: false, fog: false,
  }));
  sprite.position.copy(sun).multiplyScalar(2600);
  sprite.scale.setScalar(scale);
  (sprite.material as THREE.SpriteMaterial).userData.baseOp = opacity;
  scene.add(sprite);
  return sprite;
}
const sunSprites = [
  addSunSprite(1100, 0xff8c3b, 0.42), // wide warm halo
  addSunSprite(480, 0xffa64d, 0.65),  // inner glow
  addSunSprite(180, 0xffcf87, 0.95),  // bright core
];

/* Day/night: blend the whole scene between the sunset look (above) and a
   lantern-lit night (sun below the horizon, moonlight, stars). Lantern
   glow materials register themselves in lanternGlowMats as they are built. */
const lanternGlowMats: THREE.SpriteMaterial[] = [];
const cloudMats: THREE.SpriteMaterial[] = [];
const sunsetDir = sun.clone();
const moonDir = new THREE.Vector3().setFromSphericalCoords(
  1, THREE.MathUtils.degToRad(90 - 38), THREE.MathUtils.degToRad(60),
);
const lightDir = sunsetDir.clone();
const NC = {
  fogDay: new THREE.Color(0xf0b183), fogNight: new THREE.Color(0x14263f),
  lightDay: new THREE.Color(0xffa04d), lightNight: new THREE.Color(0xbcd3ff),
  waterDay: new THREE.Color(0xffa04d), waterNight: new THREE.Color(0xafc4e8),
  hemiDay: new THREE.Color(0xffc98a), hemiNight: new THREE.Color(0x35507a),
  groundDay: new THREE.Color(0x2e4a66), groundNight: new THREE.Color(0x101826),
  cloudDay: new THREE.Color(0xffab7d), cloudNight: new THREE.Color(0x5a6f96),
};
const moonSprites: THREE.Sprite[] = [];
for (const [scale, color, opacity] of [[520, 0x8fb4e8, 0.3], [175, 0xeaf2ff, 0.95]] as const) {
  const moon = new THREE.Sprite(new THREE.SpriteMaterial({
    map: glowTex, color, transparent: true, opacity: 0,
    blending: THREE.AdditiveBlending, depthWrite: false, fog: false,
  }));
  moon.position.copy(moonDir).multiplyScalar(2600);
  moon.scale.setScalar(scale);
  moon.material.userData.baseOp = opacity;
  scene.add(moon);
  moonSprites.push(moon);
}
const starMat = new THREE.PointsMaterial({
  color: 0xffffff, size: 1.8, sizeAttenuation: false,
  transparent: true, opacity: 0, depthWrite: false, fog: false,
});
{
  const starPos = new Float32Array(700 * 3);
  const v = new THREE.Vector3();
  for (let i = 0; i < 700; i++) {
    do {
      v.set(Math.random() * 2 - 1, Math.random(), Math.random() * 2 - 1).normalize();
    } while (v.y < 0.08);
    v.multiplyScalar(3900);
    starPos.set([v.x, v.y, v.z], i * 3);
  }
  const starGeo = new THREE.BufferGeometry();
  starGeo.setAttribute('position', new THREE.BufferAttribute(starPos, 3));
  const stars = new THREE.Points(starGeo, starMat);
  stars.frustumCulled = false;
  scene.add(stars);
}
function applyNightBlend(v: number) {
  const skyPhi = THREE.MathUtils.degToRad(THREE.MathUtils.lerp(85, 100, v));
  sun.setFromSphericalCoords(1, skyPhi, THREE.MathUtils.degToRad(200));
  skyU['sunPosition'].value = sun;
  skyU['turbidity'].value = THREE.MathUtils.lerp(8, 2, v);
  skyU['rayleigh'].value = THREE.MathUtils.lerp(2.2, 0.6, v);
  skyU['mieCoefficient'].value = THREE.MathUtils.lerp(0.01, 0.002, v);
  lightDir.lerpVectors(sunsetDir, moonDir, v).normalize();
  sunLight.position.copy(lightDir).multiplyScalar(200);
  sunLight.intensity = THREE.MathUtils.lerp(2.4, 0.75, v);
  sunLight.color.lerpColors(NC.lightDay, NC.lightNight, v);
  hemi.intensity = THREE.MathUtils.lerp(0.5, 0.16, v);
  hemi.color.lerpColors(NC.hemiDay, NC.hemiNight, v);
  hemi.groundColor.lerpColors(NC.groundDay, NC.groundNight, v);
  const fog = scene.fog as THREE.Fog;
  fog.color.lerpColors(NC.fogDay, NC.fogNight, v);
  fog.near = THREE.MathUtils.lerp(95, 60, v);
  fog.far = THREE.MathUtils.lerp(360, 300, v);
  renderer.toneMappingExposure = THREE.MathUtils.lerp(0.85, 0.72, v);
  const wu = (water.material as THREE.ShaderMaterial).uniforms;
  (wu['sunColor'].value as THREE.Color).lerpColors(NC.waterDay, NC.waterNight, v);
  (wu['sunDirection'].value as THREE.Vector3).copy(lightDir);
  for (const s of sunSprites) {
    const m = s.material as THREE.SpriteMaterial;
    m.opacity = (m.userData.baseOp as number) * (1 - v);
  }
  for (const s of moonSprites) {
    const m = s.material as THREE.SpriteMaterial;
    m.opacity = (m.userData.baseOp as number) * v;
  }
  for (const m of cloudMats) {
    m.opacity = (m.userData.baseOp as number) * (1 - v * 0.75);
    m.color.lerpColors(NC.cloudDay, NC.cloudNight, v);
  }
  starMat.opacity = v * 0.9;
  for (const m of lanternGlowMats) m.opacity = v * 0.85;
}
applyNightBlend(0);

/* A few high cloud streaks catching the sunset colours */
const cloudDefs: Array<[number, number, number, number, number]> = [
  // azimuth°, elevation, distance, width, opacity
  [205, 320, 2400, 1700, 0.16], [160, 420, 2600, 1400, 0.12], [245, 260, 2200, 1200, 0.14],
  [120, 520, 2800, 1900, 0.1], [285, 380, 2500, 1500, 0.12], [30, 450, 2600, 1600, 0.08],
  [330, 300, 2300, 1300, 0.1],
];
for (const [azimuth, elevation, dist, width, opacity] of cloudDefs) {
  const az = THREE.MathUtils.degToRad(azimuth);
  const cloud = new THREE.Sprite(new THREE.SpriteMaterial({
    map: glowTex, color: 0xffab7d, transparent: true, opacity,
    blending: THREE.AdditiveBlending, depthWrite: false, fog: false,
  }));
  cloud.position.set(Math.sin(az) * dist, elevation, Math.cos(az) * dist);
  cloud.scale.set(width, width * 0.16, 1);
  (cloud.material as THREE.SpriteMaterial).userData.baseOp = opacity;
  cloudMats.push(cloud.material as THREE.SpriteMaterial);
  scene.add(cloud);
}

/* ------------------------------------------------------------------ */
/* Procedural low-poly speedboat                                       */
/* (Kenney's site blocks direct downloads, so models are built in     */
/* code — same flat-shaded look, zero asset weight or licence risk.)  */
/* Bow points along +Z. A student rides at the helm: seated driver,   */
/* hands on the wheel, backpack on the rear bench.                     */
/* ------------------------------------------------------------------ */
const mat = (color: number, flat = true, roughness = 0.85) =>
  new THREE.MeshStandardMaterial({ color, roughness, metalness: 0.02, flatShading: flat });

/* Speedboat hull outline (top view, +Y shape axis = bow direction):
   long pointed bow, wide squared stern — extruded into a low hull. */
function hullGeometry(depth: number, bevel = 0.2): THREE.ExtrudeGeometry {
  const s = new THREE.Shape();
  s.moveTo(0, 3.15);
  s.quadraticCurveTo(0.95, 2.0, 1.32, 0.6);
  s.quadraticCurveTo(1.42, -0.6, 1.3, -1.9);
  s.lineTo(1.24, -2.45);
  s.quadraticCurveTo(0, -2.62, -1.24, -2.45);
  s.lineTo(-1.3, -1.9);
  s.quadraticCurveTo(-1.42, -0.6, -1.32, 0.6);
  s.quadraticCurveTo(-0.95, 2.0, 0, 3.15);
  const geo = new THREE.ExtrudeGeometry(s, {
    depth, bevelEnabled: true, bevelThickness: bevel, bevelSize: bevel, bevelSegments: 1, steps: 1,
  });
  geo.rotateX(Math.PI / 2); // shape +Y -> boat +Z (bow forward), extrusion -> downward
  return geo;
}

/* Cylinder spanning two local points — for the rider's arms and legs. */
function limb(from: THREE.Vector3, to: THREE.Vector3, radius: number, material: THREE.Material): THREE.Mesh {
  const dir = new THREE.Vector3().subVectors(to, from);
  const len = dir.length();
  const mesh = new THREE.Mesh(new THREE.CylinderGeometry(radius * 0.85, radius, len, 6), material);
  mesh.position.copy(from).addScaledVector(dir, 0.5);
  mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize());
  return mesh;
}

function buildBoat(): THREE.Group {
  const boat = new THREE.Group();
  const hullMat = mat(0xf8fafc, true, 0.35);   // white gelcoat hull
  const stripeMat = mat(0x0e7490, true, 0.4);  // teal hull stripe
  const bottomMat = mat(0x1e3a5f, true, 0.5);  // dark below the waterline
  const deckMat = mat(0xe2e8f0, true, 0.5);
  const darkMat = mat(0x1f2937, true, 0.6);
  const cushionMat = mat(0x0f766e, true, 0.8);
  const chromeMat = mat(0xcbd5e1, false, 0.25);
  const glassMat = new THREE.MeshStandardMaterial({
    color: 0x7dd3fc, transparent: true, opacity: 0.45, roughness: 0.1, metalness: 0.1, side: THREE.DoubleSide,
  });

  // Hull layers: white topsides, teal stripe, dark bottom, pale foredeck
  const hull = new THREE.Mesh(hullGeometry(0.8, 0.22), hullMat);
  hull.position.y = 1.3;
  boat.add(hull);
  const stripe = new THREE.Mesh(hullGeometry(0.28, 0.1), stripeMat);
  stripe.scale.set(1.04, 1, 1.02);
  stripe.position.y = 0.95;
  boat.add(stripe);
  const bottom = new THREE.Mesh(hullGeometry(0.3, 0.1), bottomMat);
  bottom.scale.set(0.98, 1, 0.99);
  bottom.position.y = 0.45;
  boat.add(bottom);
  const deck = new THREE.Mesh(hullGeometry(0.14, 0.08), deckMat);
  deck.scale.set(0.92, 1, 0.96);
  deck.position.y = 1.42;
  boat.add(deck);

  // Bow cleat + navigation lights (red port / green starboard)
  const cleat = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.12, 0.14), chromeMat);
  cleat.position.set(0, 1.62, 2.35);
  boat.add(cleat);
  for (const [sx, color] of [[1, 0xef4444], [-1, 0x22c55e]] as const) {
    const lamp = new THREE.Mesh(
      new THREE.SphereGeometry(0.11, 8, 8),
      new THREE.MeshStandardMaterial({ color, emissive: color, emissiveIntensity: 1.4 }),
    );
    lamp.position.set(sx * 0.98, 1.55, 2.0);
    boat.add(lamp);
  }

  // Cockpit tub + floor
  const tub = new THREE.Mesh(new THREE.BoxGeometry(1.9, 0.5, 2.6), darkMat);
  tub.position.set(0, 1.42, -1.0);
  boat.add(tub);
  const floor = new THREE.Mesh(new THREE.BoxGeometry(1.7, 0.1, 2.4), mat(0x334155));
  floor.position.set(0, 1.66, -1.0);
  boat.add(floor);

  // Rear bench seat + backrest
  const bench = new THREE.Mesh(new THREE.BoxGeometry(1.7, 0.24, 0.6), cushionMat);
  bench.position.set(0, 1.88, -1.95);
  boat.add(bench);
  const benchBack = new THREE.Mesh(new THREE.BoxGeometry(1.7, 0.7, 0.18), cushionMat);
  benchBack.position.set(0, 2.28, -2.28);
  benchBack.rotation.x = 0.14;
  boat.add(benchBack);

  // Two front bucket seats (driver sits on the left one)
  for (const sx of [-0.42, 0.42]) {
    const seat = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.24, 0.62), cushionMat);
    seat.position.set(sx, 1.82, -1.05);
    boat.add(seat);
    const back = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.72, 0.16), cushionMat);
    back.position.set(sx, 2.22, -1.42);
    back.rotation.x = 0.16;
    boat.add(back);
  }

  // Console + dash + tilted windshield
  const console_ = new THREE.Mesh(new THREE.CylinderGeometry(0.62, 0.85, 1.0, 4), hullMat);
  console_.rotation.y = Math.PI / 4;
  console_.scale.set(1.45, 1, 0.95);
  console_.position.set(0, 2.1, -0.08);
  boat.add(console_);
  const dash = new THREE.Mesh(new THREE.BoxGeometry(1.3, 0.12, 0.45), darkMat);
  dash.position.set(0, 2.62, -0.18);
  dash.rotation.x = 0.35;
  boat.add(dash);
  const windshield = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.68, 0.05), glassMat);
  windshield.position.set(0, 2.95, 0.02);
  windshield.rotation.x = -0.42;
  boat.add(windshield);
  const shieldFrame = new THREE.Mesh(new THREE.BoxGeometry(1.56, 0.08, 0.07), darkMat);
  shieldFrame.position.set(0, 2.66, -0.1);
  shieldFrame.rotation.x = -0.42;
  boat.add(shieldFrame);

  // Steering wheel: tilted group, inner part spins as the rider steers
  const wheelTilt = new THREE.Group();
  wheelTilt.position.set(-0.42, 2.42, -0.52);
  wheelTilt.rotation.x = 0.55;
  const wheelSpin = new THREE.Group();
  const rim = new THREE.Mesh(new THREE.TorusGeometry(0.3, 0.045, 8, 20), darkMat);
  wheelSpin.add(rim);
  for (let i = 0; i < 3; i++) {
    const spoke = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.56, 0.04), chromeMat);
    spoke.rotation.z = (i / 3) * Math.PI * 2;
    wheelSpin.add(spoke);
  }
  const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.09, 0.12, 8), darkMat);
  hub.rotation.x = Math.PI / 2;
  wheelSpin.add(hub);
  wheelTilt.add(wheelSpin);
  boat.add(wheelTilt);
  const column = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.55, 6), darkMat);
  column.position.set(-0.42, 2.22, -0.42);
  column.rotation.x = 0.9;
  boat.add(column);
  // Throttle lever beside the driver
  const throttle = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.3, 0.08), darkMat);
  throttle.position.set(0.02, 2.1, -0.75);
  throttle.rotation.x = -0.5;
  boat.add(throttle);

  /* The student rider — seated at the helm, hands on the wheel.
     Rider origin is at the hips so `upper` can lean/hunch from there. */
  const rider = new THREE.Group();
  rider.position.set(-0.42, 1.95, -1.08);
  const skinMat = mat(0xe8b48c, false, 0.7);
  const jacketMat = mat(0x0891b2, true, 0.9);
  const vestMat = mat(0xf97316, true, 0.8);   // orange life vest
  const jeansMat = mat(0x1e3a8a, true, 0.95);

  // Legs (static, seated): thigh forward, shin down to the floor, shoes
  for (const sx of [-1, 1]) {
    const hip = new THREE.Vector3(sx * 0.17, 0.02, 0.02);
    const knee = new THREE.Vector3(sx * 0.21, -0.04, 0.55);
    const foot = new THREE.Vector3(sx * 0.21, -0.3, 0.58);
    rider.add(limb(hip, knee, 0.11, jeansMat));
    rider.add(limb(knee, foot, 0.09, jeansMat));
    const shoe = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.1, 0.34), mat(0xf8fafc));
    shoe.position.copy(foot).add(new THREE.Vector3(0, -0.03, 0.08));
    rider.add(shoe);
  }

  // Upper body pivot: torso in jacket + life vest, head, arms to the wheel
  const upper = new THREE.Group();
  upper.rotation.x = 0.14; // slight forward hunch
  const torso = new THREE.Mesh(new THREE.CylinderGeometry(0.27, 0.34, 0.78, 8), jacketMat);
  torso.position.y = 0.44;
  upper.add(torso);
  const vest = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.58, 0.2), vestMat);
  vest.position.set(0, 0.46, 0.17);
  upper.add(vest);
  const vestBack = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.58, 0.1), vestMat);
  vestBack.position.set(0, 0.46, -0.24);
  upper.add(vestBack);
  for (const sx of [-1, 1]) {
    const strap = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.6, 0.03), darkMat);
    strap.position.set(sx * 0.16, 0.46, 0.28);
    upper.add(strap);
  }
  // Head: skin sphere, dark hair shell over the top/back, sunglasses
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.26, 10, 10), skinMat);
  head.position.set(0, 0.98, 0.06);
  upper.add(head);
  const hair = new THREE.Mesh(new THREE.SphereGeometry(0.275, 10, 10), mat(0x2b1d12, false, 0.95));
  hair.scale.set(1, 0.92, 1);
  hair.position.set(0, 1.05, -0.04);
  upper.add(hair);
  const shades = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.1, 0.06), mat(0x0b1220, false, 0.3));
  shades.position.set(0, 1.0, 0.28);
  upper.add(shades);
  // Arms: shoulder -> elbow -> hand gripping the wheel rim
  for (const sx of [-1, 1]) {
    const shoulder = new THREE.Vector3(sx * 0.34, 0.74, 0.04);
    const elbow = new THREE.Vector3(sx * 0.46, 0.38, 0.3);
    const handPos = new THREE.Vector3(sx * 0.24, 0.5, 0.56);
    upper.add(limb(shoulder, elbow, 0.1, jacketMat));
    upper.add(limb(elbow, handPos, 0.085, jacketMat));
    const hand = new THREE.Mesh(new THREE.SphereGeometry(0.09, 8, 8), skinMat);
    hand.position.copy(handPos);
    upper.add(hand);
  }
  rider.add(upper);
  boat.add(rider);

  // Student's backpack left on the rear bench
  const pack = new THREE.Group();
  pack.position.set(0.48, 2.0, -2.0);
  pack.rotation.y = -0.4;
  const packBody = new THREE.Mesh(new THREE.BoxGeometry(0.52, 0.68, 0.3), mat(0xdc2626, true, 0.9));
  pack.add(packBody);
  const packFlap = new THREE.Mesh(new THREE.BoxGeometry(0.54, 0.3, 0.32), mat(0x991b1b, true, 0.9));
  packFlap.position.y = 0.16;
  pack.add(packFlap);
  const packPocket = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.34, 0.08), mat(0xf59e0b, true, 0.9));
  packPocket.position.set(0, -0.08, 0.18);
  pack.add(packPocket);
  boat.add(pack);

  // Outboard motor: cowling, shaft into the water, spinning propeller
  const motor = new THREE.Group();
  const cowl = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.85, 0.95), mat(0x111827, true, 0.35));
  cowl.position.set(0, 1.6, -2.88);
  motor.add(cowl);
  const cowlStripe = new THREE.Mesh(new THREE.BoxGeometry(0.66, 0.18, 0.6), stripeMat);
  cowlStripe.position.set(0, 1.82, -2.95);
  motor.add(cowlStripe);
  const shaft = new THREE.Mesh(new THREE.BoxGeometry(0.18, 1.15, 0.32), darkMat);
  shaft.position.set(0, 0.78, -2.92);
  motor.add(shaft);
  const fin = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.4, 0.7), darkMat);
  fin.position.set(0, 0.32, -2.95);
  motor.add(fin);
  const prop = new THREE.Group();
  prop.position.set(0, 0.42, -3.18);
  const propHub = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.09, 0.22, 8), chromeMat);
  propHub.rotation.x = Math.PI / 2;
  prop.add(propHub);
  for (let i = 0; i < 3; i++) {
    const bladePivot = new THREE.Group();
    const blade = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.52, 0.04), chromeMat);
    blade.position.y = 0.32;
    blade.rotation.y = 0.5;
    bladePivot.add(blade);
    bladePivot.rotation.z = (i / 3) * Math.PI * 2;
    prop.add(bladePivot);
  }
  motor.add(prop);
  boat.add(motor);

  // Stern lantern — glows softly at night (registered with the scene lanterns)
  const lanternPost = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.8, 5), darkMat);
  lanternPost.position.set(0, 2.0, -2.35);
  boat.add(lanternPost);
  const lanternBall = new THREE.Mesh(
    new THREE.SphereGeometry(0.17, 8, 8),
    new THREE.MeshStandardMaterial({ color: 0xfde68a, emissive: 0xf59e0b, emissiveIntensity: 1.4 }),
  );
  lanternBall.position.set(0, 2.45, -2.35);
  boat.add(lanternBall);
  const lanternGlow = new THREE.Sprite(new THREE.SpriteMaterial({
    map: glowTex, color: 0xffb45e, transparent: true, opacity: 0,
    blending: THREE.AdditiveBlending, depthWrite: false,
  }));
  lanternGlow.position.copy(lanternBall.position);
  lanternGlow.scale.setScalar(3.2);
  boat.add(lanternGlow);
  lanternGlowMats.push(lanternGlow.material as THREE.SpriteMaterial);

  boat.scale.setScalar(1.12);
  boat.userData = { rider, upper, wheelSpin, prop };
  return boat;
}
const boat = buildBoat();
scene.add(boat);

/* ------------------------------------------------------------------ */
/* Water effects behind the moving boat                                */
/*  - a fading foam ribbon trails the stern and widens with age        */
/*  - a churn patch boils right behind the outboard motor              */
/*  - spray particles fly off the bow and stern at speed               */
/* ------------------------------------------------------------------ */
function makeFoamTexture(radialMask: boolean): THREE.Texture {
  const c = document.createElement('canvas');
  c.width = c.height = 256;
  const ctx = c.getContext('2d')!;
  // Dense small blobs so overlapping draws build up a near-opaque foam alpha
  for (let i = 0; i < 2400; i++) {
    const x = Math.random() * 256;
    const y = Math.random() * 256;
    const r = 1 + Math.random() * 6;
    ctx.fillStyle = `rgba(255,255,255,${0.15 + Math.random() * 0.45})`;
    ctx.beginPath();
    ctx.ellipse(x, y, r, r * (0.4 + Math.random() * 0.6), Math.random() * Math.PI, 0, Math.PI * 2);
    ctx.fill();
  }
  // Elongated streaks along the sheet's length (the wake's flow direction)
  for (let i = 0; i < 420; i++) {
    const x = Math.random() * 256;
    const y = Math.random() * 256;
    ctx.fillStyle = `rgba(255,255,255,${0.1 + Math.random() * 0.3})`;
    ctx.beginPath();
    ctx.ellipse(x, y, 1.5 + Math.random() * 2.5, 8 + Math.random() * 20, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  if (radialMask) {
    // Fade the churn sheet out toward its edges (not used for the tiled wake)
    ctx.globalCompositeOperation = 'destination-in';
    const g = ctx.createRadialGradient(128, 128, 20, 128, 128, 128);
    g.addColorStop(0, 'rgba(255,255,255,1)');
    g.addColorStop(0.65, 'rgba(255,255,255,0.8)');
    g.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 256, 256);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  return tex;
}
const foamTex = makeFoamTexture(true);      // churn patch behind the motor
const wakeTex = makeFoamTexture(false);     // tiling foam for the wake ribbon

/* Foam ribbon / wake trail */
const WAKE_MAX = 72;
interface WakePoint { x: number; z: number; heading: number; born: number; strength: number }
const wakePoints: WakePoint[] = [];
const wakeGeo = new THREE.BufferGeometry();
const wakePosAttr = new THREE.BufferAttribute(new Float32Array(WAKE_MAX * 2 * 3), 3);
const wakeUvAttr = new THREE.BufferAttribute(new Float32Array(WAKE_MAX * 2 * 2), 2);
const wakeAlphaAttr = new THREE.BufferAttribute(new Float32Array(WAKE_MAX * 2), 1);
wakeGeo.setAttribute('position', wakePosAttr);
wakeGeo.setAttribute('uv', wakeUvAttr);
wakeGeo.setAttribute('aAlpha', wakeAlphaAttr);
{
  const idx: number[] = [];
  for (let i = 0; i < WAKE_MAX - 1; i++) {
    const a = i * 2;
    idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
  }
  wakeGeo.setIndex(idx);
}
/* Wake shader shared by the stern ribbon and the diverging V-arms.
   Two scrolling noise samples break the foam into patchy wash (a real wake
   is mostly clear water with foam only in the turbulent centre), and faint
   transverse bands drift astern like the waves a hull leaves behind. */
const wakeMaterials: THREE.ShaderMaterial[] = [];
function makeWakeMaterial(): THREE.ShaderMaterial {
  const m = new THREE.ShaderMaterial({
    uniforms: {
      uMap: { value: wakeTex },
      uTime: { value: 0 },
      uStrength: { value: 1 },
      uFadeLen: { value: 0 }, // >0: fade out along uv.y over this length (the V-arms)
    },
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide, // ribbon winding flips with travel direction; never cull it
    vertexShader: `
      attribute float aAlpha;
      varying vec2 vUv;
      varying float vAlpha;
      void main() {
        vUv = uv;
        vAlpha = aAlpha;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }`,
    fragmentShader: `
      uniform sampler2D uMap;
      uniform float uTime;
      uniform float uStrength;
      uniform float uFadeLen;
      varying vec2 vUv;
      varying float vAlpha;
      void main() {
        float n1 = texture2D(uMap, vec2(vUv.x, vUv.y * 0.35 - uTime * 0.05)).a;
        float n2 = texture2D(uMap, vec2(vUv.x * 2.7 + 0.37, vUv.y * 0.9 - uTime * 0.11)).a;
        float foam = smoothstep(0.1, 0.5, n1 * 0.75 + n2 * 0.45);
        float edge = pow(sin(clamp(vUv.x, 0.0, 1.0) * 3.14159), 1.4);
        float bands = 0.86 + 0.14 * sin(vUv.y * 20.0 - uTime * 6.0);
        float lenFade = uFadeLen > 0.5 ? pow(clamp(1.0 - vUv.y / uFadeLen, 0.0, 1.0), 1.5) : 1.0;
        float a = foam * vAlpha * uStrength * (0.12 + 0.88 * edge) * bands * lenFade;
        if (a < 0.012) discard;
        gl_FragColor = vec4(vec3(0.93, 0.98, 1.0), a);
      }`,
  });
  wakeMaterials.push(m);
  return m;
}
const wakeMesh = new THREE.Mesh(wakeGeo, makeWakeMaterial());
wakeMesh.frustumCulled = false;
wakeMesh.renderOrder = 2;
scene.add(wakeMesh);
const lastWakePos = new THREE.Vector3(Infinity, 0, Infinity);

/* Churn patch boiling behind the motor, aligned to the boat's heading */
const churnGroup = new THREE.Group();
const churn = new THREE.Mesh(
  new THREE.PlaneGeometry(2.6, 4.6),
  new THREE.MeshBasicMaterial({ map: foamTex, transparent: true, opacity: 0, depthWrite: false }),
);
churn.rotation.x = -Math.PI / 2;
churn.position.z = -1.4;
churn.renderOrder = 2;
churnGroup.add(churn);
scene.add(churnGroup);

/* Diverging V-wake arms: foam lines leaving the stern at the Kelvin angle,
   fading with distance — the most recognisable part of a real boat wake. */
function makeWakeArm(side: number): THREE.Mesh {
  const SEG = 16;
  const positions = new Float32Array((SEG + 1) * 2 * 3);
  const uvs = new Float32Array((SEG + 1) * 2 * 2);
  const alphas = new Float32Array((SEG + 1) * 2).fill(1);
  const idx: number[] = [];
  for (let i = 0; i <= SEG; i++) {
    const f = i / SEG;
    const cx = side * (0.55 + f * 4.4);
    const cz = -f * 12.5;
    const w = 0.5 + f * 1.5;
    positions.set([cx - w / 2, 0, cz, cx + w / 2, 0, cz], i * 6);
    uvs.set([0, f * 10, 1, f * 10], i * 4);
    if (i < SEG) {
      const a = i * 2;
      idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  geo.setAttribute('aAlpha', new THREE.BufferAttribute(alphas, 1));
  geo.setIndex(idx);
  const arm = new THREE.Mesh(geo, makeWakeMaterial());
  (arm.material as THREE.ShaderMaterial).uniforms['uFadeLen'].value = 10;
  arm.frustumCulled = false;
  arm.renderOrder = 2;
  return arm;
}
const wakeArmL = makeWakeArm(-1);
const wakeArmR = makeWakeArm(1);
churnGroup.add(wakeArmL, wakeArmR);

/* Bow foam patch where the hull parts the water */
const bowFoam = new THREE.Mesh(
  new THREE.PlaneGeometry(3.4, 2.4),
  new THREE.MeshBasicMaterial({ map: foamTex, transparent: true, opacity: 0, depthWrite: false }),
);
bowFoam.rotation.x = -Math.PI / 2;
bowFoam.position.z = 5.1;
bowFoam.renderOrder = 2;
churnGroup.add(bowFoam);

/* Spray particles (bow + stern rooster tail) */
const SPRAY_MAX = 240;
const sprayGeo = new THREE.BufferGeometry();
const sprayPosAttr = new THREE.BufferAttribute(new Float32Array(SPRAY_MAX * 3), 3);
const sprayAlphaAttr = new THREE.BufferAttribute(new Float32Array(SPRAY_MAX), 1);
const spraySizeAttr = new THREE.BufferAttribute(new Float32Array(SPRAY_MAX), 1);
sprayGeo.setAttribute('position', sprayPosAttr);
sprayGeo.setAttribute('aAlpha', sprayAlphaAttr);
sprayGeo.setAttribute('aSize', spraySizeAttr);
const spray = new THREE.Points(sprayGeo, new THREE.ShaderMaterial({
  transparent: true,
  depthWrite: false,
  vertexShader: `
    attribute float aAlpha;
    attribute float aSize;
    varying float vAlpha;
    void main() {
      vAlpha = aAlpha;
      vec4 mv = modelViewMatrix * vec4(position, 1.0);
      gl_PointSize = aSize * (140.0 / max(1.0, -mv.z));
      gl_Position = projectionMatrix * mv;
    }`,
  fragmentShader: `
    varying float vAlpha;
    void main() {
      float d = length(gl_PointCoord - 0.5);
      float a = smoothstep(0.5, 0.08, d) * vAlpha;
      if (a < 0.01) discard;
      gl_FragColor = vec4(0.97, 0.99, 1.0, a);
    }`,
}));
spray.frustumCulled = false;
spray.renderOrder = 3;
scene.add(spray);
interface SprayParticle { life: number; maxLife: number; vx: number; vy: number; vz: number; size: number }
const sprayParticles: SprayParticle[] = Array.from({ length: SPRAY_MAX }, () => ({
  life: 0, maxLife: 1, vx: 0, vy: 0, vz: 0, size: 1,
}));
let sprayCursor = 0;
let sprayAcc = 0;

function updateWaterEffects(t: number, dt: number) {
  const speedNorm = THREE.MathUtils.clamp(Math.abs(speed) / MAX_SPEED, 0, 1);
  const fx = Math.sin(heading);
  const fz = Math.cos(heading);
  const rx = Math.cos(heading);  // right-hand side of the boat
  const rz = -Math.sin(heading);

  /* --- wake ribbon --- */
  if (speed > 3) {
    const sx = boatPos.x - fx * 3.1;
    const sz = boatPos.z - fz * 3.1;
    if (Math.hypot(sx - lastWakePos.x, sz - lastWakePos.z) > 0.9) {
      wakePoints.push({ x: sx, z: sz, heading, born: t, strength: THREE.MathUtils.clamp(speed / 20, 0, 1) });
      lastWakePos.set(sx, 0, sz);
    }
  }
  while (wakePoints.length && (t - wakePoints[0].born > 4 || wakePoints.length > WAKE_MAX)) {
    wakePoints.shift();
  }
  const n = wakePoints.length;
  for (let i = 0; i < n; i++) {
    const p = wakePoints[i];
    const age = t - p.born;
    const width = Math.min(1.1 + age * 1.0, 6.0) * (0.55 + 0.5 * p.strength);
    const alpha = p.strength * THREE.MathUtils.clamp(1 - age / 4, 0, 1) * 0.7;
    const prx = Math.cos(p.heading);
    const prz = -Math.sin(p.heading);
    for (let side = 0; side < 2; side++) {
      const sgn = side === 0 ? -1 : 1;
      const vx = p.x + prx * sgn * width * 0.5;
      const vz = p.z + prz * sgn * width * 0.5;
      wakePosAttr.setXYZ(i * 2 + side, vx, waveHeight(vx, vz, t) + 0.16, vz);
      wakeUvAttr.setXY(i * 2 + side, side, i * 0.35);
      wakeAlphaAttr.setX(i * 2 + side, alpha);
    }
  }
  wakeGeo.setDrawRange(0, n > 1 ? (n - 1) * 6 : 0);
  wakePosAttr.needsUpdate = true;
  wakeUvAttr.needsUpdate = true;
  wakeAlphaAttr.needsUpdate = true;
  wakeMesh.visible = n > 1;

  /* --- churn patch behind the motor --- */
  churnGroup.position.set(boatPos.x - fx * 2.6, 0, boatPos.z - fz * 2.6);
  churnGroup.rotation.y = heading;
  const churnY = waveHeight(boatPos.x, boatPos.z, t) + 0.15;
  churn.position.y = churnY;
  const churnScale = 0.5 + speedNorm * 0.7;
  churn.scale.set(churnScale, churnScale, 1);
  (churn.material as THREE.MeshBasicMaterial).opacity =
    speed > 1 ? speedNorm * (0.62 + Math.sin(t * 13) * 0.1) : 0;
  foamTex.offset.set(0, (t * 0.04) % 1); // slow flow so the churn boils astern

  /* --- V-arms + bow foam ride with the boat, fading in with speed --- */
  for (const m of wakeMaterials) m.uniforms['uTime'].value = t;
  const armStrength = speedNorm * 0.72;
  (wakeArmL.material as THREE.ShaderMaterial).uniforms['uStrength'].value = armStrength;
  (wakeArmR.material as THREE.ShaderMaterial).uniforms['uStrength'].value = armStrength;
  wakeArmL.position.y = churnY - 0.02;
  wakeArmR.position.y = churnY - 0.02;
  wakeArmL.visible = wakeArmR.visible = speed > 2;
  bowFoam.position.y = churnY + 0.02;
  (bowFoam.material as THREE.MeshBasicMaterial).opacity = speedNorm * 0.38;
  bowFoam.visible = speed > 2;

  /* --- spray --- */
  if (speed > 4) {
    sprayAcc += dt * speedNorm * 95;
    while (sprayAcc >= 1) {
      sprayAcc -= 1;
      const side = Math.random() < 0.5 ? -1 : 1;
      const atBow = Math.random() < 0.45;
      const localX = side * (atBow ? 1.0 : 0.75);
      const localZ = atBow ? 2.1 : -2.9;
      const px = boatPos.x + rx * localX + fx * localZ;
      const pz = boatPos.z + rz * localX + fz * localZ;
      const idx = sprayCursor;
      const p = sprayParticles[idx];
      sprayCursor = (sprayCursor + 1) % SPRAY_MAX;
      p.maxLife = p.life = 0.3 + Math.random() * 0.35;
      p.size = 0.35 + Math.random() * 0.7;
      p.vx = rx * side * (1 + Math.random() * 2.5) + (atBow ? fx : 0) * (1 + Math.random() * 2);
      p.vz = rz * side * (1 + Math.random() * 2.5) + (atBow ? fz : 0) * (1 + Math.random() * 2);
      p.vy = 1.2 + Math.random() * 2.0 + speedNorm * 1.2;
      sprayPosAttr.setXYZ(idx, px, 0.35, pz);
    }
  }
  for (let i = 0; i < SPRAY_MAX; i++) {
    const p = sprayParticles[i];
    if (p.life <= 0) {
      sprayAlphaAttr.setX(i, 0);
      continue;
    }
    p.life -= dt;
    p.vy -= 9.5 * dt;
    const px = sprayPosAttr.getX(i) + p.vx * dt;
    const py = sprayPosAttr.getY(i) + p.vy * dt;
    const pz = sprayPosAttr.getZ(i) + p.vz * dt;
    if (py < 0.06 || p.life <= 0) {
      p.life = 0;
      sprayAlphaAttr.setX(i, 0);
      sprayPosAttr.setY(i, -5);
      continue;
    }
    sprayPosAttr.setXYZ(i, px, py, pz);
    sprayAlphaAttr.setX(i, (p.life / p.maxLife) * 0.55);
    spraySizeAttr.setX(i, p.size * (1 + (1 - p.life / p.maxLife) * 0.8));
  }
  sprayPosAttr.needsUpdate = true;
  sprayAlphaAttr.needsUpdate = true;
  spraySizeAttr.needsUpdate = true;
}
/* Click-to-move target marker */
const marker = new THREE.Mesh(
  new THREE.RingGeometry(0.9, 1.25, 32),
  new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.9, side: THREE.DoubleSide }),
);
marker.rotation.x = -Math.PI / 2;
marker.position.y = 0.35;
marker.visible = false;
scene.add(marker);

/* ------------------------------------------------------------------ */
/* Wildlife: a dolphin pod that breaches beside the boat, and fish    */
/* that jump near the boat and island shores. Splash rings mark every */
/* entry and exit. Bow points along +Z for both models.               */
/* ------------------------------------------------------------------ */
interface Splash { mesh: THREE.Mesh; life: number; maxLife: number; base: number }
const splashGeo = new THREE.RingGeometry(0.72, 1, 20);
splashGeo.rotateX(-Math.PI / 2);
const splashes: Splash[] = Array.from({ length: 16 }, () => {
  const mesh = new THREE.Mesh(
    splashGeo,
    new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0, depthWrite: false }),
  );
  mesh.visible = false;
  mesh.renderOrder = 3;
  scene.add(mesh);
  return { mesh, life: 0, maxLife: 1, base: 1 };
});
let splashCursor = 0;
function spawnSplash(x: number, z: number, scale: number) {
  const s = splashes[splashCursor];
  splashCursor = (splashCursor + 1) % splashes.length;
  s.life = s.maxLife = 0.65;
  s.base = scale;
  s.mesh.visible = true;
  s.mesh.position.set(x, 0.18, z);
  s.mesh.scale.setScalar(scale);
}

function buildDolphin(): THREE.Group {
  const d = new THREE.Group();
  const greyMat = new THREE.MeshStandardMaterial({ color: 0x7fa3c4, roughness: 0.45, metalness: 0.05, flatShading: true });
  const paleMat = new THREE.MeshStandardMaterial({ color: 0x7d9bb8, roughness: 0.5, flatShading: true });

  // Body: stretched sphere, vertex colours fading to a pale belly underneath
  const bodyGeo = new THREE.SphereGeometry(0.5, 14, 10);
  {
    const p = bodyGeo.attributes.position;
    const cols = new Float32Array(p.count * 3);
    const top = new THREE.Color(0x7fa3c4);
    const belly = new THREE.Color(0xe8f1f6);
    const col = new THREE.Color();
    for (let i = 0; i < p.count; i++) {
      const ny = p.getY(i) / 0.5; // -1 (belly) … 1 (back)
      col.copy(belly).lerp(top, THREE.MathUtils.smoothstep(ny, -0.35, 0.45));
      cols[i * 3] = col.r;
      cols[i * 3 + 1] = col.g;
      cols[i * 3 + 2] = col.b;
    }
    bodyGeo.setAttribute('color', new THREE.BufferAttribute(cols, 3));
  }
  bodyGeo.scale(0.8, 0.85, 2.7);
  const body = new THREE.Mesh(
    bodyGeo,
    new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.45, metalness: 0.05, flatShading: true }),
  );
  d.add(body);

  // Snout (beak) pointing forward
  const snout = new THREE.Mesh(new THREE.ConeGeometry(0.16, 0.75, 8), paleMat);
  snout.rotation.x = Math.PI / 2;
  snout.position.set(0, -0.03, 1.45);
  d.add(snout);

  // Dorsal fin, swept back
  const dorsal = new THREE.Mesh(new THREE.ConeGeometry(0.3, 0.65, 4), greyMat);
  dorsal.scale.set(0.28, 1, 0.85);
  dorsal.position.set(0, 0.55, -0.25);
  dorsal.rotation.x = -0.35;
  d.add(dorsal);

  // Pectoral fins
  for (const side of [-1, 1]) {
    const fin = new THREE.Mesh(new THREE.ConeGeometry(0.16, 0.7, 4), greyMat);
    fin.scale.set(1, 1, 0.35);
    fin.position.set(side * 0.45, -0.2, 0.75);
    fin.rotation.set(0.4, side * 0.5, side * -2.1);
    d.add(fin);
  }

  // Tail stock + horizontal fluke on a wagging pivot
  const tail = new THREE.Group();
  tail.position.set(0, 0.02, -1.25);
  const stock = new THREE.Mesh(new THREE.ConeGeometry(0.2, 0.85, 8), greyMat);
  stock.rotation.x = -Math.PI / 2;
  stock.position.z = -0.35;
  tail.add(stock);
  for (const side of [-1, 1]) {
    const fluke = new THREE.Mesh(new THREE.ConeGeometry(0.22, 0.9, 4), greyMat);
    fluke.scale.set(1, 1, 0.3);
    fluke.position.set(side * 0.42, 0, -0.78);
    fluke.rotation.set(0, side * -0.45, side * (Math.PI / 2));
    tail.add(fluke);
  }
  d.add(tail);
  d.userData.tail = tail;

  // Eyes
  for (const side of [-1, 1]) {
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.05, 6, 6), mat(0x0b1220, false, 0.4));
    eye.position.set(side * 0.3, 0.08, 1.12);
    d.add(eye);
  }
  d.scale.setScalar(1.35);
  return d;
}

function buildFish(color: number): THREE.Group {
  const fish = new THREE.Group();
  const fishMat = new THREE.MeshStandardMaterial({ color, roughness: 0.35, metalness: 0.35, flatShading: true });
  const bodyGeo = new THREE.SphereGeometry(0.3, 10, 8);
  bodyGeo.scale(0.55, 0.8, 1.9);
  fish.add(new THREE.Mesh(bodyGeo, fishMat));
  const tail = new THREE.Group();
  tail.position.set(0, 0, -0.5);
  const fin = new THREE.Mesh(new THREE.ConeGeometry(0.24, 0.45, 4), fishMat);
  fin.scale.set(0.25, 1, 1);
  fin.rotation.x = -Math.PI / 2;
  fin.position.z = -0.2;
  tail.add(fin);
  fish.add(tail);
  fish.userData.tail = tail;
  const dorsalFin = new THREE.Mesh(new THREE.ConeGeometry(0.14, 0.3, 4), fishMat);
  dorsalFin.scale.set(0.3, 1, 0.8);
  dorsalFin.position.set(0, 0.26, -0.05);
  fish.add(dorsalFin);
  return fish;
}

interface DolphinState {
  group: THREE.Group; tail: THREE.Group;
  phase: number; cycle: number; breachDur: number;
  side: number; height: number; leapSpeed: number; prevLt: number;
}
const dolphins: DolphinState[] = [];
for (let i = 0; i < 4; i++) {
  const group = buildDolphin();
  group.visible = false;
  scene.add(group);
  dolphins.push({
    group,
    tail: group.userData.tail as THREE.Group,
    phase: i * 1.85,
    cycle: 6.5 + (i % 3) * 0.9,
    breachDur: 1.15 + (i % 2) * 0.2,
    side: (i % 2 === 0 ? 1 : -1) * (5.5 + Math.floor(i / 2) * 2.6),
    height: 1.9 + (i % 3) * 0.35,
    leapSpeed: 9 + (i % 3) * 1.5,
    prevLt: 0,
  });
}

interface FishState {
  group: THREE.Group; tail: THREE.Group;
  active: boolean; leapStart: number; dur: number; height: number;
  nextLeap: number; fromX: number; fromZ: number; toX: number; toZ: number;
}
const fishColors = [0xb8c9d4, 0x9fb6c9, 0xf59e0b, 0x7dd3fc];
const fishes: FishState[] = [];
for (let i = 0; i < 12; i++) {
  const group = buildFish(fishColors[i % fishColors.length]);
  group.visible = false;
  scene.add(group);
  fishes.push({
    group,
    tail: group.userData.tail as THREE.Group,
    active: false, leapStart: 0, dur: 0.8, height: 0.8,
    nextLeap: 2 + i * 1.6, fromX: 0, fromZ: 0, toX: 0, toZ: 0,
  });
}

function updateWildlife(t: number, dt: number) {
  const fx = Math.sin(heading);
  const fz = Math.cos(heading);
  const rx = Math.cos(heading);
  const rz = -Math.sin(heading);

  /* --- dolphin pod: mostly underwater, breaching in arcs beside the boat --- */
  for (const d of dolphins) {
    const lt = (t + d.phase) % d.cycle;
    const breachStart = d.cycle - d.breachDur;
    if (lt >= breachStart) {
      const p = (lt - breachStart) / d.breachDur;
      const along = 7 + p * d.leapSpeed * d.breachDur;
      const lateral = d.side * (1 - p * 0.25);
      const px = boatPos.x + fx * along + rx * lateral;
      const pz = boatPos.z + fz * along + rz * lateral;
      const y = Math.sin(p * Math.PI) * d.height - 0.4;
      d.group.position.set(px, y, pz);
      d.group.rotation.set(-Math.cos(p * Math.PI) * 0.62, heading, Math.sin(p * Math.PI) * 0.12 * Math.sign(d.side));
      d.group.visible = y > -0.55;
      d.tail.rotation.y = Math.sin(t * 13 + d.phase * 4) * 0.35;
      if (d.prevLt < breachStart) spawnSplash(px, pz, 1.2); // launch splash
    } else {
      d.group.visible = false;
      const px = boatPos.x + fx * 7 + rx * d.side;
      const pz = boatPos.z + fz * 7 + rz * d.side;
      d.group.position.set(px, -1.3, pz);
      if (d.prevLt >= breachStart) spawnSplash(px, pz, 1.35); // re-entry splash
    }
    d.prevLt = lt;
  }

  /* --- fish: short leaps near the boat or island shores --- */
  for (let i = 0; i < fishes.length; i++) {
    const f = fishes[i];
    if (!f.active) {
      if (t < f.nextLeap) continue;
      // Pick a leap spot: near the boat, or off a random island's beach
      let ax: number, az: number;
      if (Math.random() < 0.55) {
        const a = Math.random() * Math.PI * 2;
        const r = 9 + Math.random() * 12;
        ax = boatPos.x + Math.cos(a) * r;
        az = boatPos.z + Math.sin(a) * r;
      } else {
        const isl = islandDefs[Math.floor(Math.random() * islandDefs.length)];
        const a = Math.random() * Math.PI * 2;
        const r = 10.5 + Math.random() * 2;
        ax = isl.x + Math.cos(a) * r;
        az = isl.z + Math.sin(a) * r;
      }
      const dir = Math.random() * Math.PI * 2;
      const dist = 3 + Math.random() * 2.5;
      f.fromX = ax; f.fromZ = az;
      f.toX = ax + Math.sin(dir) * dist;
      f.toZ = az + Math.cos(dir) * dist;
      f.active = true;
      f.leapStart = t;
      f.dur = 0.65 + Math.random() * 0.3;
      f.height = 0.7 + Math.random() * 0.55;
      f.group.visible = true;
      spawnSplash(ax, az, 0.45);
    }
    const p = (t - f.leapStart) / f.dur;
    if (p >= 1) {
      f.active = false;
      f.group.visible = false;
      f.nextLeap = t + 4 + Math.random() * 6;
      spawnSplash(f.toX, f.toZ, 0.55);
      continue;
    }
    const x = f.fromX + (f.toX - f.fromX) * p;
    const z = f.fromZ + (f.toZ - f.fromZ) * p;
    const y = Math.sin(p * Math.PI) * f.height - 0.18;
    f.group.position.set(x, y, z);
    f.group.rotation.set(
      -Math.cos(p * Math.PI) * 0.9,
      Math.atan2(f.toX - f.fromX, f.toZ - f.fromZ),
      0,
    );
    f.tail.rotation.y = Math.sin(t * 18 + i * 1.7) * 0.5;
  }

  /* --- splash rings expand and fade --- */
  for (const s of splashes) {
    if (s.life <= 0) continue;
    s.life -= dt;
    if (s.life <= 0) {
      s.mesh.visible = false;
      continue;
    }
    const f = 1 - s.life / s.maxLife;
    s.mesh.scale.setScalar(s.base * (1 + f * 1.7));
    s.mesh.position.y = waveHeight(s.mesh.position.x, s.mesh.position.z, t) + 0.14;
    (s.mesh.material as THREE.MeshBasicMaterial).opacity = (1 - f) * 0.45;
  }
}

/* ------------------------------------------------------------------ */
/* Islands                                                             */
/* ------------------------------------------------------------------ */
interface Island {
  def: (typeof islandDefs)[number];
  group: THREE.Group;
  anchor: THREE.Vector3;
  ring: THREE.Mesh;
  beacon: THREE.Mesh;
  shore: THREE.Mesh;
  labelEl: HTMLButtonElement;
}

/* Irregularising displacement: deterministic per-position noise so shared
   vertices stay welded (no torn seams), giving rocks/canopies a hand-made feel. */
function roughenGeometry(geo: THREE.BufferGeometry, amount: number, seed: number): THREE.BufferGeometry {
  const pos = geo.attributes.position;
  const v = new THREE.Vector3();
  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i);
    const n = Math.sin(v.x * 9.1 + seed) * Math.sin(v.y * 7.3 + seed * 1.7) * Math.sin(v.z * 8.2 + seed * 2.3);
    v.multiplyScalar(1 + n * amount);
    pos.setXYZ(i, v.x, v.y, v.z);
  }
  geo.computeVertexNormals();
  return geo;
}

/* Island terrain: a noise-displaced dome with a beach apron falling below the
   waterline. Vertex colours blend wet sand → sand → grass (patchy light/deep),
   with rock showing on steep slopes. Returns heightAt() so props sit on land. */
function buildIslandTerrain(rand: () => number): { mesh: THREE.Mesh; heightAt: (x: number, z: number) => number } {
  const p1 = rand() * 20;
  const p2 = rand() * 20;
  const p3 = rand() * 20;
  const heightAt = (x: number, z: number): number => {
    const r = Math.hypot(x, z) / 8.8;
    const dome = 3.1 * Math.pow(Math.max(0, 1 - r), 0.62);
    const underwater = r > 1 ? -(r - 1) * 7 : 0;
    const amp = THREE.MathUtils.clamp(1 - r, 0, 1);
    const broad = Math.sin(x * 0.55 + p1) * Math.cos(z * 0.5 + p2) * 0.5;
    const detail = Math.sin(x * 1.7 + p3) * Math.cos(z * 1.5 + p1) * 0.16;
    return dome + underwater + (broad + detail) * amp - 0.25;
  };

  const geo = new THREE.PlaneGeometry(19, 19, 44, 44);
  geo.rotateX(-Math.PI / 2);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    pos.setY(i, heightAt(pos.getX(i), pos.getZ(i)));
  }
  geo.computeVertexNormals();

  const cWet = new THREE.Color(0xbd9a5f);
  const cSand = new THREE.Color(0xeccf8e);
  const cGrassL = new THREE.Color(0x7fb54d);
  const cGrassD = new THREE.Color(0x4c7d2e);
  const cRock = new THREE.Color(0x8d8271);
  const colors = new Float32Array(pos.count * 3);
  const normal = geo.attributes.normal;
  const col = new THREE.Color();
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const z = pos.getZ(i);
    const h = pos.getY(i);
    const slope = 1 - normal.getY(i);
    const patch = 0.5 + 0.5 * Math.sin(x * 0.8 + p2) * Math.cos(z * 0.7 + p3);
    if (h < 0.22) {
      col.copy(cWet).lerp(cSand, THREE.MathUtils.smoothstep(h, -0.6, 0.22));
    } else {
      col.copy(cSand).lerp(cGrassL, THREE.MathUtils.smoothstep(h, 0.45, 1.3));
      col.lerp(cGrassD, patch * THREE.MathUtils.smoothstep(h, 0.9, 2.2) * 0.8);
    }
    if (h > 0.5) {
      col.lerp(cRock, THREE.MathUtils.smoothstep(slope, 0.32, 0.62) * 0.8);
    }
    col.multiplyScalar(0.94 + patch * 0.1);
    colors[i * 3] = col.r;
    colors[i * 3 + 1] = col.g;
    colors[i * 3 + 2] = col.b;
  }
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  const mesh = new THREE.Mesh(
    geo,
    new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95, metalness: 0 }),
  );
  return { mesh, heightAt };
}

function buildBush(rand: () => number): THREE.Group {
  const bush = new THREE.Group();
  const greens = [0x4c7d2e, 0x5da244, 0x3d6b28];
  const blobs = 2 + Math.floor(rand() * 2);
  for (let i = 0; i < blobs; i++) {
    const geo = roughenGeometry(new THREE.IcosahedronGeometry(0.45 + rand() * 0.3, 1), 0.28, rand() * 20);
    const m = new THREE.Mesh(
      geo,
      new THREE.MeshStandardMaterial({ color: greens[Math.floor(rand() * greens.length)], roughness: 0.95, flatShading: false }),
    );
    m.position.set((rand() - 0.5) * 0.6, 0.25 + rand() * 0.2, (rand() - 0.5) * 0.6);
    m.scale.y = 0.65;
    bush.add(m);
  }
  return bush;
}

function buildTree(kind: string, rand: () => number): THREE.Group {
  const tree = new THREE.Group();
  const trunkMat = mat(0x6d4c2f);
  if (kind === 'pine') {
    const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.25, 1.6, 6), trunkMat);
    trunk.position.y = 0.8;
    tree.add(trunk);
    const greens = [0x2f6b2f, 0x3d7f35, 0x4c8f3a, 0x5da244];
    for (let i = 0; i < 4; i++) {
      const geo = roughenGeometry(new THREE.ConeGeometry(1.5 - i * 0.3, 1.5, 10), 0.05, rand() * 20);
      const cone = new THREE.Mesh(
        geo,
        new THREE.MeshStandardMaterial({ color: greens[i % greens.length], roughness: 0.95, flatShading: true }),
      );
      cone.position.y = 1.75 + i * 0.92;
      cone.scale.y = 0.9;
      tree.add(cone);
    }
  } else if (kind === 'palm') {
    const leanX = (rand() - 0.5) * 1.3;
    const leanZ = (rand() - 0.5) * 1.3;
    const pos = new THREE.Vector3(leanX * 1.4, 3.4, leanZ * 1.4); // crown anchor
    const curve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0, -0.1, 0),
      new THREE.Vector3(leanX * 0.3, 1.2, leanZ * 0.3),
      new THREE.Vector3(leanX * 0.85, 2.4, leanZ * 0.85),
      pos.clone(),
    ]);
    const trunk = new THREE.Mesh(new THREE.TubeGeometry(curve, 10, 0.17, 6), trunkMat);
    tree.add(trunk);
    const flare = new THREE.Mesh(new THREE.CylinderGeometry(0.17, 0.3, 0.7, 6), trunkMat);
    flare.position.y = 0.3;
    tree.add(flare);
    const frondGreens = [0x5da244, 0x6da34a, 0x4c8f3a];
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2 + rand() * 0.5;
      const geo = roughenGeometry(new THREE.ConeGeometry(0.26, 2.7, 5), 0.04, rand() * 20);
      const frond = new THREE.Mesh(
        geo,
        new THREE.MeshStandardMaterial({ color: frondGreens[Math.floor(rand() * frondGreens.length)], roughness: 0.95, flatShading: true }),
      );
      frond.position.copy(pos).add(new THREE.Vector3(Math.cos(a) * 0.95, 0.3, Math.sin(a) * 0.95));
      frond.rotation.set(Math.sin(a) * 1.25, 0, -Math.cos(a) * 1.25);
      frond.scale.set(1, 1, 0.3);
      tree.add(frond);
    }
    for (let i = 0; i < 3; i++) {
      const nut = new THREE.Mesh(new THREE.SphereGeometry(0.15, 7, 7), mat(0x7c5a2e));
      nut.position.copy(pos).add(new THREE.Vector3((rand() - 0.5) * 0.4, -0.15, (rand() - 0.5) * 0.4));
      tree.add(nut);
    }
    tree.userData.top = pos.y + 0.4;
  } else {
    const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.3, 1.7, 6), trunkMat);
    trunk.position.y = 0.85;
    tree.add(trunk);
    const greens = [0x5da244, 0x4c7d2e, 0x6da34a];
    const blobs: Array<[number, number, number, number]> = [
      [0, 2.6, 0, 1.3], [0.95, 2.1, 0.35, 0.9], [-0.85, 2.2, -0.3, 0.95],
    ];
    blobs.forEach(([bx, by, bz, br], i) => {
      const geo = roughenGeometry(new THREE.IcosahedronGeometry(br, 1), 0.2, rand() * 20);
      const crown = new THREE.Mesh(
        geo,
        new THREE.MeshStandardMaterial({ color: greens[i % greens.length], roughness: 0.95, flatShading: false }),
      );
      crown.position.set(bx, by, bz);
      crown.scale.y = 0.82;
      tree.add(crown);
    });
  }
  const s = 0.85 + rand() * 0.5;
  tree.scale.setScalar(s);
  tree.rotation.y = rand() * Math.PI * 2;
  return tree;
}

/* Island personalities: each project island gets a landmark that hints at
   what the project does. Fallback kinds (lighthouse/hut/stones/crystal)
   come from buildProp below. */
function buildLensLighthouse(accent: string): THREE.Group {
  const g = new THREE.Group();
  const accentHex = new THREE.Color(accent).getHex();
  const tower = new THREE.Mesh(new THREE.CylinderGeometry(0.85, 1.2, 3.6, 12), mat(0xf8fafc));
  tower.position.y = 1.8;
  g.add(tower);
  for (const [y, r] of [[1.1, 1.08], [2.3, 0.97]] as const) {
    const band = new THREE.Mesh(new THREE.CylinderGeometry(r, r + 0.06, 0.55, 12), mat(accentHex));
    band.position.y = y;
    g.add(band);
  }
  const gallery = new THREE.Mesh(new THREE.CylinderGeometry(1.18, 1.18, 0.22, 12), mat(0x1f2937));
  gallery.position.y = 3.7;
  g.add(gallery);
  // Camera-lens housing on the seaward side of the lamp room
  const housing = new THREE.Mesh(new THREE.CylinderGeometry(0.7, 0.7, 0.55, 14), mat(0x111827, true, 0.35));
  housing.rotation.x = Math.PI / 2;
  housing.position.set(0, 4.35, 0.55);
  g.add(housing);
  const lens = new THREE.Mesh(
    new THREE.CircleGeometry(0.56, 20),
    new THREE.MeshStandardMaterial({ color: 0x67e8f9, emissive: 0x22d3ee, emissiveIntensity: 1.1, roughness: 0.15 }),
  );
  lens.position.set(0, 4.35, 0.84);
  g.add(lens);
  const rim = new THREE.Mesh(new THREE.TorusGeometry(0.6, 0.09, 8, 20), mat(0x334155, false, 0.3));
  rim.position.set(0, 4.35, 0.84);
  g.add(rim);
  const cap = new THREE.Mesh(new THREE.ConeGeometry(1.05, 0.85, 12), mat(0xdc2626));
  cap.position.y = 5.05;
  g.add(cap);
  const door = new THREE.Mesh(new THREE.BoxGeometry(0.55, 1.0, 0.08), mat(0x334155));
  door.position.set(0, 0.55, 1.16);
  g.add(door);
  return g;
}

function buildCourthouse(): THREE.Group {
  const g = new THREE.Group();
  const stoneMat = mat(0xe7e5e4, true, 0.7);
  const marbleMat = mat(0xf8fafc, true, 0.45);
  // Steps
  [[4.6, 0.14], [4.0, 0.42], [3.4, 0.7]].forEach(([w, y], i) => {
    const step = new THREE.Mesh(new THREE.BoxGeometry(w, 0.28, 2.7), stoneMat);
    step.position.set(0, y, 0.4 - i * 0.1);
    g.add(step);
  });
  // Podium + back wall + door
  const podium = new THREE.Mesh(new THREE.BoxGeometry(3.6, 0.9, 1.9), stoneMat);
  podium.position.set(0, 1.3, -0.35);
  g.add(podium);
  const backWall = new THREE.Mesh(new THREE.BoxGeometry(3.4, 2.0, 0.3), mat(0x7c4a2d));
  backWall.position.set(0, 2.6, -1.15);
  g.add(backWall);
  const door = new THREE.Mesh(new THREE.BoxGeometry(0.9, 1.6, 0.1), mat(0x451a03));
  door.position.set(0, 2.3, -0.95);
  g.add(door);
  // Columns
  for (const sx of [-1.35, -0.45, 0.45, 1.35]) {
    const col = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.19, 2.0, 10), marbleMat);
    col.position.set(sx, 2.55, 0.55);
    g.add(col);
    const capital = new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.16, 0.44), marbleMat);
    capital.position.set(sx, 3.55, 0.55);
    g.add(capital);
  }
  // Entablature + triangular pediment
  const ent = new THREE.Mesh(new THREE.BoxGeometry(3.9, 0.45, 2.1), marbleMat);
  ent.position.set(0, 3.7, -0.1);
  g.add(ent);
  const tri = new THREE.Shape();
  tri.moveTo(-2.0, 0);
  tri.lineTo(2.0, 0);
  tri.lineTo(0, 1.0);
  tri.closePath();
  const pediment = new THREE.Mesh(
    new THREE.ExtrudeGeometry(tri, { depth: 1.9, bevelEnabled: false }),
    stoneMat,
  );
  pediment.position.set(0, 3.92, -1.05);
  g.add(pediment);
  // Scales of justice on top
  const goldMat = mat(0xf59e0b, false, 0.35);
  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 1.1, 6), goldMat);
  pole.position.set(0, 5.35, 0);
  g.add(pole);
  const beam = new THREE.Mesh(new THREE.BoxGeometry(1.7, 0.08, 0.08), goldMat);
  beam.position.set(0, 5.85, 0);
  g.add(beam);
  for (const sx of [-0.8, 0.8]) {
    const chain = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.4, 4), goldMat);
    chain.position.set(sx, 5.62, 0);
    g.add(chain);
    const pan = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.12, 0.16, 10), goldMat);
    pan.position.set(sx, 5.38, 0);
    g.add(pan);
  }
  return g;
}

function buildFactory(): THREE.Group {
  const g = new THREE.Group();
  const hall = new THREE.Mesh(new THREE.BoxGeometry(3.4, 1.7, 2.4), mat(0x64748b, true, 0.7));
  hall.position.y = 0.85;
  g.add(hall);
  // Sawtooth roof ridges
  for (let i = 0; i < 3; i++) {
    const ridge = new THREE.Mesh(new THREE.BoxGeometry(3.55, 0.16, 0.8), mat(0x475569, true, 0.6));
    ridge.position.set(0, 1.95, -0.8 + i * 0.8);
    ridge.rotation.x = -0.55;
    g.add(ridge);
  }
  // Chimney with drifting smoke puffs
  const chimney = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.44, 2.7, 10), mat(0xb45309));
  chimney.position.set(1.35, 2.3, -0.7);
  g.add(chimney);
  const chimneyBand = new THREE.Mesh(new THREE.CylinderGeometry(0.38, 0.38, 0.4, 10), mat(0xf8fafc));
  chimneyBand.position.set(1.35, 3.35, -0.7);
  g.add(chimneyBand);
  const smokeMat = new THREE.MeshStandardMaterial({ color: 0xd6d3d1, transparent: true, opacity: 0.55, roughness: 1 });
  [[1.5, 3.9, -0.8, 0.5], [1.8, 4.5, -1.0, 0.75], [2.2, 5.2, -1.3, 1.0]].forEach(([x, y, z, r]) => {
    const puff = new THREE.Mesh(new THREE.IcosahedronGeometry(r, 1), smokeMat);
    puff.position.set(x, y, z);
    puff.scale.y = 0.7;
    g.add(puff);
  });
  // Glowing factory windows + door
  const winMat = new THREE.MeshStandardMaterial({ color: 0xfde68a, emissive: 0xf59e0b, emissiveIntensity: 0.9 });
  for (const sx of [-1.1, -0.35, 0.4, 1.15]) {
    const win = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.45, 0.06), winMat);
    win.position.set(sx, 1.15, 1.22);
    g.add(win);
  }
  const door = new THREE.Mesh(new THREE.BoxGeometry(0.8, 1.1, 0.08), mat(0x1e293b));
  door.position.set(0, 0.6, 1.22);
  g.add(door);
  // Crates stacked by the door
  const crateMat = mat(0xb07a3f);
  const crate1 = new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.7, 0.7), crateMat);
  crate1.position.set(-2.0, 0.35, 0.9);
  crate1.rotation.y = 0.4;
  g.add(crate1);
  const crate2 = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.55, 0.55), crateMat);
  crate2.position.set(-1.95, 0.97, 0.85);
  crate2.rotation.y = 0.9;
  g.add(crate2);
  return g;
}

function buildArcade(): THREE.Group {
  const g = new THREE.Group();
  const base = new THREE.Mesh(new THREE.CylinderGeometry(1.55, 1.8, 0.55, 14), mat(0x4f46e5));
  base.position.y = 0.28;
  g.add(base);
  const deck = new THREE.Mesh(new THREE.BoxGeometry(2.3, 0.45, 1.5), mat(0x312e81, true, 0.5));
  deck.position.y = 0.78;
  g.add(deck);
  // Upright screen with a glowing display
  const screenFrame = new THREE.Mesh(new THREE.BoxGeometry(1.7, 1.25, 0.16), mat(0x111827, true, 0.4));
  screenFrame.position.set(0, 1.75, -0.55);
  screenFrame.rotation.x = -0.18;
  g.add(screenFrame);
  const display = new THREE.Mesh(
    new THREE.BoxGeometry(1.45, 1.0, 0.06),
    new THREE.MeshStandardMaterial({ color: 0x67e8f9, emissive: 0x22d3ee, emissiveIntensity: 0.8 }),
  );
  display.position.set(0, 1.78, -0.45);
  display.rotation.x = -0.18;
  g.add(display);
  // Joystick with a red ball top
  const stick = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.07, 0.55, 6), mat(0x334155, false, 0.3));
  stick.position.set(-0.65, 1.25, 0.25);
  stick.rotation.x = 0.25;
  g.add(stick);
  const ball = new THREE.Mesh(new THREE.SphereGeometry(0.17, 9, 9), mat(0xdc2626, false, 0.3));
  ball.position.set(-0.65, 1.55, 0.32);
  g.add(ball);
  // Colourful arcade buttons
  const buttonColors = [0xef4444, 0xf59e0b, 0x22c55e, 0x38bdf8];
  buttonColors.forEach((c, i) => {
    const b = new THREE.Mesh(
      new THREE.CylinderGeometry(0.14, 0.16, 0.12, 10),
      new THREE.MeshStandardMaterial({ color: c, emissive: c, emissiveIntensity: 0.35, roughness: 0.4 }),
    );
    b.position.set(0.25 + i * 0.38, 1.05, 0.3);
    g.add(b);
  });
  return g;
}

function buildStockTower(accent: string): THREE.Group {
  const g = new THREE.Group();
  const board = new THREE.Mesh(new THREE.BoxGeometry(2.7, 1.9, 0.16), mat(0x0f172a, true, 0.4));
  board.position.y = 2.0;
  board.rotation.x = -0.12;
  g.add(board);
  for (const sx of [-1.0, 1.0]) {
    const leg = new THREE.Mesh(new THREE.BoxGeometry(0.18, 1.2, 0.18), mat(0x334155));
    leg.position.set(sx, 0.6, -0.15);
    g.add(leg);
  }
  // Axis lines + rising chart points with an arrowhead
  const axisMat = mat(0x94a3b8, false, 0.5);
  const axisV = new THREE.Mesh(new THREE.BoxGeometry(0.05, 1.5, 0.04), axisMat);
  axisV.position.set(-1.05, 1.95, 0.1);
  g.add(axisV);
  const axisH = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.05, 0.04), axisMat);
  axisH.position.set(0, 1.25, 0.1);
  g.add(axisH);
  const goldMat = new THREE.MeshStandardMaterial({ color: 0xfbbf24, emissive: 0xf59e0b, emissiveIntensity: 0.4, roughness: 0.35 });
  const pts: Array<[number, number]> = [[-0.85, 1.45], [-0.35, 1.7], [0.15, 1.6], [0.6, 2.1], [1.05, 2.45]];
  pts.forEach(([x, y], i) => {
    const dot = new THREE.Mesh(new THREE.SphereGeometry(0.1, 8, 8), goldMat);
    dot.position.set(x, y, 0.14);
    g.add(dot);
    if (i < pts.length - 1) {
      const [nx, ny] = pts[i + 1];
      const segLen = Math.hypot(nx - x, ny - y);
      const seg = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, segLen, 6), goldMat);
      seg.position.set((x + nx) / 2, (y + ny) / 2, 0.14);
      seg.rotation.z = Math.atan2(ny - y, nx - x) - Math.PI / 2;
      g.add(seg);
    }
  });
  const arrow = new THREE.Mesh(new THREE.ConeGeometry(0.2, 0.45, 8), goldMat);
  arrow.position.set(1.25, 2.62, 0.14);
  arrow.rotation.z = -0.7;
  g.add(arrow);
  void accent;
  return g;
}

function buildLibrary(): THREE.Group {
  const g = new THREE.Group();
  // Open book monument: two page slabs leaning from a centre spine
  const pageMat = mat(0xfdf6e3, true, 0.8);
  for (const side of [-1, 1]) {
    const page = new THREE.Mesh(new THREE.BoxGeometry(1.5, 2.1, 0.16), pageMat);
    page.position.set(side * 0.72, 1.35, 0);
    page.rotation.z = side * -0.28;
    page.rotation.y = side * 0.35;
    g.add(page);
  }
  const spine = new THREE.Mesh(new THREE.BoxGeometry(0.18, 2.2, 0.3), mat(0x92400e));
  spine.position.set(0, 1.3, 0.1);
  g.add(spine);
  const plinth = new THREE.Mesh(new THREE.CylinderGeometry(1.5, 1.7, 0.5, 10), mat(0x78716c));
  plinth.position.y = 0.25;
  g.add(plinth);
  // Magnifying glass leaning on the book
  const mag = new THREE.Group();
  const ring = new THREE.Mesh(new THREE.TorusGeometry(0.5, 0.08, 8, 18), mat(0xb45309, false, 0.35));
  mag.add(ring);
  const glass = new THREE.Mesh(
    new THREE.CircleGeometry(0.46, 18),
    new THREE.MeshStandardMaterial({ color: 0xbae6fd, transparent: true, opacity: 0.45, roughness: 0.1 }),
  );
  mag.add(glass);
  const handle = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.07, 0.8, 6), mat(0x92400e));
  handle.position.set(0.42, -0.62, 0);
  handle.rotation.z = 0.7;
  mag.add(handle);
  mag.position.set(1.5, 1.5, 0.7);
  mag.rotation.set(-0.2, 0.5, 0.3);
  g.add(mag);
  // Stack of books at the base
  const bookColors = [0xdc2626, 0x2563eb, 0x16a34a];
  bookColors.forEach((c, i) => {
    const book = new THREE.Mesh(new THREE.BoxGeometry(0.9 - i * 0.1, 0.22, 0.65), mat(c));
    book.position.set(-1.5, 0.12 + i * 0.23, 0.6);
    book.rotation.y = (i - 1) * 0.25;
    g.add(book);
  });
  return g;
}

function buildScanner(accent: string): THREE.Group {
  const g = new THREE.Group();
  const accentHex = new THREE.Color(accent).getHex();
  for (const sx of [-1.3, 1.3]) {
    const pillar = new THREE.Mesh(new THREE.BoxGeometry(0.45, 3.0, 0.45), mat(0x334155, true, 0.5));
    pillar.position.set(sx, 1.5, 0);
    g.add(pillar);
    const tip = new THREE.Mesh(new THREE.SphereGeometry(0.2, 8, 8),
      new THREE.MeshStandardMaterial({ color: accentHex, emissive: accentHex, emissiveIntensity: 0.8 }));
    tip.position.set(sx, 3.15, 0);
    g.add(tip);
  }
  const ring = new THREE.Mesh(new THREE.TorusGeometry(1.05, 0.11, 8, 24),
    new THREE.MeshStandardMaterial({ color: accentHex, emissive: accentHex, emissiveIntensity: 0.7, roughness: 0.4 }));
  ring.position.y = 2.5;
  g.add(ring);
  const orb = new THREE.Mesh(new THREE.SphereGeometry(0.42, 12, 12),
    new THREE.MeshStandardMaterial({ color: accentHex, emissive: accentHex, emissiveIntensity: 0.55, roughness: 0.3 }));
  orb.position.y = 2.5;
  g.add(orb);
  const base = new THREE.Mesh(new THREE.CylinderGeometry(1.7, 1.9, 0.4, 12), mat(0x475569));
  base.position.y = 0.2;
  g.add(base);
  return g;
}

function buildChatTower(accent: string): THREE.Group {
  const g = new THREE.Group();
  const accentHex = new THREE.Color(accent).getHex();
  const slabs: Array<[number, number, number]> = [[2.4, 0.55, 0x334155], [1.8, 1.15, 0x475569], [1.25, 1.75, 0x64748b]];
  slabs.forEach(([w, y, c], i) => {
    const slab = new THREE.Mesh(new THREE.BoxGeometry(w, 0.55, w * 0.7), mat(c, true, 0.55));
    slab.position.y = y;
    slab.rotation.y = i * 0.3;
    g.add(slab);
    const dotColor = [0x22d3ee, 0x4ade80, 0xf472b6][i];
    const dot = new THREE.Mesh(new THREE.SphereGeometry(0.11, 8, 8),
      new THREE.MeshStandardMaterial({ color: dotColor, emissive: dotColor, emissiveIntensity: 1.2 }));
    dot.position.set(-w / 2 + 0.3, y, w * 0.35);
    g.add(dot);
  });
  const antenna = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 1.0, 6), mat(0x94a3b8, false, 0.3));
  antenna.position.y = 2.5;
  g.add(antenna);
  const beacon = new THREE.Mesh(new THREE.SphereGeometry(0.16, 8, 8),
    new THREE.MeshStandardMaterial({ color: accentHex, emissive: accentHex, emissiveIntensity: 1.2 }));
  beacon.position.y = 3.05;
  g.add(beacon);
  // Speech bubble floating by the tower
  const bubble = new THREE.Group();
  const body = new THREE.Mesh(new THREE.SphereGeometry(0.55, 10, 8), mat(0xf8fafc, true, 0.5));
  body.scale.set(1.25, 0.85, 0.5);
  bubble.add(body);
  const tail = new THREE.Mesh(new THREE.ConeGeometry(0.18, 0.4, 4), mat(0xf8fafc));
  tail.position.set(-0.3, -0.55, 0);
  tail.rotation.x = Math.PI;
  bubble.add(tail);
  bubble.position.set(1.7, 2.3, 0.4);
  g.add(bubble);
  return g;
}

function buildIslandProp(project: IslandDef, idx: number): THREE.Group {
  switch (project.id) {
    case 'locallens': {
      const g = buildLensLighthouse(project.island.accent);
      g.rotation.y = -Math.PI / 2 + 0.35; // lens faces the approaching sailor
      return g;
    }
    case 'legalshield': return buildCourthouse();
    case 'smart-detection': return buildFactory();
    case 'gamehub': return buildArcade();
    case 'smartstocktrend': return buildStockTower(project.island.accent);
    case 'research-agent': return buildLibrary();
    case 'nirikshak': return buildScanner(project.island.accent);
    case 'langgraph-chatbot': return buildChatTower(project.island.accent);
    default: return buildProp(idx % 4, project.island.accent);
  }
}

function buildProp(kind: number, accent: string): THREE.Group {
  const g = new THREE.Group();
  if (kind === 0) { // lighthouse / tower
    const tower = new THREE.Mesh(new THREE.CylinderGeometry(0.8, 1.05, 3.4, 8), mat(0xf8fafc));
    tower.position.y = 1.7;
    g.add(tower);
    const band = new THREE.Mesh(new THREE.CylinderGeometry(0.88, 0.95, 0.8, 8), mat(new THREE.Color(accent).getHex()));
    band.position.y = 2.1;
    g.add(band);
    const lamp = new THREE.Mesh(new THREE.CylinderGeometry(0.62, 0.62, 0.7, 8),
      new THREE.MeshStandardMaterial({ color: 0xfde68a, emissive: 0xfbbf24, emissiveIntensity: 1.2 }));
    lamp.position.y = 3.75;
    g.add(lamp);
    const cap = new THREE.Mesh(new THREE.ConeGeometry(0.95, 0.9, 8), mat(0xdc2626));
    cap.position.y = 4.55;
    g.add(cap);
  } else if (kind === 1) { // hut
    const walls = new THREE.Mesh(new THREE.BoxGeometry(2.0, 1.4, 1.7), mat(0xfde68a));
    walls.position.y = 0.7;
    g.add(walls);
    const roof = new THREE.Mesh(new THREE.ConeGeometry(1.9, 1.1, 4), mat(0xb45309));
    roof.rotation.y = Math.PI / 4;
    roof.scale.set(1, 1, 0.85);
    roof.position.y = 1.95;
    g.add(roof);
  } else if (kind === 2) { // standing stones / monument
    for (let i = 0; i < 3; i++) {
      const stone = new THREE.Mesh(new THREE.BoxGeometry(0.7, 2.2 - i * 0.4, 0.5), mat(0x94a3b8));
      stone.position.set(-1.1 + i * 1.1, 1.0 - i * 0.2, 0);
      stone.rotation.z = (i - 1) * 0.12;
      g.add(stone);
    }
  } else { // crystal
    const crystal = new THREE.Mesh(new THREE.OctahedronGeometry(1.3, 0),
      new THREE.MeshStandardMaterial({ color: new THREE.Color(accent).getHex(), roughness: 0.25, metalness: 0.1, flatShading: true, emissive: new THREE.Color(accent).getHex(), emissiveIntensity: 0.25 }));
    crystal.position.y = 1.6;
    crystal.scale.y = 1.7;
    g.add(crystal);
  }
  return g;
}

const labelsRoot = document.getElementById('labels')!;
const islands: Island[] = islandDefs.map((def, idx) => {
  const rand = mulberry32(1234 + idx * 977);
  const group = new THREE.Group();
  group.position.set(def.x, 0, def.z);
  const accent = new THREE.Color(def.project.island.accent);

  /* Terrain dome with beach apron — trees/props/rocks sit on its surface */
  const { mesh: terrain, heightAt } = buildIslandTerrain(rand);
  group.add(terrain);

  /* Foam shoreline where the land meets the water (irregular edge, pulsing) */
  const shoreGeo = new THREE.RingGeometry(7.9, 9.6, 64, 1);
  shoreGeo.rotateX(-Math.PI / 2);
  {
    const sp = shoreGeo.attributes.position;
    for (let i = 0; i < sp.count; i++) {
      const x = sp.getX(i);
      const z = sp.getZ(i);
      const a = Math.atan2(z, x);
      const s = 1 + 0.055 * Math.sin(a * 7 + idx * 1.7) + 0.03 * Math.sin(a * 13 + idx);
      sp.setX(i, x * s);
      sp.setZ(i, z * s);
    }
  }
  const shoreTex = foamTex.clone();
  shoreTex.needsUpdate = true;
  shoreTex.repeat.set(10, 10);
  const shore = new THREE.Mesh(
    shoreGeo,
    new THREE.MeshBasicMaterial({ map: shoreTex, transparent: true, opacity: 0.4, depthWrite: false }),
  );
  shore.position.y = 0.1;
  shore.renderOrder = 1;
  group.add(shore);

  const treeCount = 5 + Math.floor(rand() * 3);
  for (let i = 0; i < treeCount; i++) {
    const a = rand() * Math.PI * 2;
    const r = 1.6 + rand() * 3.3;
    const tree = buildTree(def.project.island.tree, rand);
    const tx = Math.cos(a) * r;
    const tz = Math.sin(a) * r;
    tree.position.set(tx, heightAt(tx, tz) - 0.05, tz);
    group.add(tree);
  }

  /* Bushes + tiny wildflowers scattered on the grass */
  for (let i = 0; i < 7; i++) {
    const a = rand() * Math.PI * 2;
    const r = 1 + rand() * 5.2;
    const bx = Math.cos(a) * r;
    const bz = Math.sin(a) * r;
    const bush = buildBush(rand);
    bush.position.set(bx, heightAt(bx, bz) - 0.08, bz);
    bush.rotation.y = rand() * Math.PI * 2;
    bush.scale.setScalar(0.8 + rand() * 0.7);
    group.add(bush);
  }
  const flowerGeo = new THREE.SphereGeometry(0.11, 6, 6);
  const flowerColors = [0xfbbf24, 0xf472b6, 0xffffff, 0xfb7185];
  for (let i = 0; i < 10; i++) {
    const a = rand() * Math.PI * 2;
    const r = 1.2 + rand() * 4.6;
    const fx = Math.cos(a) * r;
    const fz = Math.sin(a) * r;
    const flower = new THREE.Mesh(
      flowerGeo,
      mat(flowerColors[Math.floor(rand() * flowerColors.length)], false, 0.6),
    );
    flower.position.set(fx, heightAt(fx, fz) + 0.16, fz);
    group.add(flower);
  }

  /* Weathered rocks around the shoreline, half-submerged */
  const rockGreys = [0x8a94a6, 0x7d8595, 0x97a0ae];
  for (let i = 0; i < 6; i++) {
    const a = rand() * Math.PI * 2;
    const r = 6.4 + rand() * 2.4;
    const rx = Math.cos(a) * r;
    const rz = Math.sin(a) * r;
    const rockGeo = roughenGeometry(
      new THREE.IcosahedronGeometry(0.6 + rand() * 0.8, 1), 0.3, rand() * 20,
    );
    const rock = new THREE.Mesh(
      rockGeo,
      new THREE.MeshStandardMaterial({ color: rockGreys[Math.floor(rand() * rockGreys.length)], roughness: 0.95, flatShading: true }),
    );
    rock.position.set(rx, heightAt(rx, rz) + 0.1, rz);
    rock.scale.set(1, 0.55 + rand() * 0.3, 1);
    rock.rotation.set(rand() * 3, rand() * 3, rand() * 3);
    group.add(rock);
  }

  const prop = buildIslandProp(def.project, idx);
  prop.position.set(1.5, heightAt(1.5, -0.8) - 0.03, -0.8);
  group.add(prop);

  /* Lanterns: posts with warm glass by day, glowing halos at night */
  for (const [lx, lz] of [[3.4, 2.6], [-3.8, -3.2]] as const) {
    const ly = heightAt(lx, lz);
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.09, 1.7, 6), mat(0x3f2d1d));
    post.position.set(lx, ly + 0.85, lz);
    group.add(post);
    const lampBall = new THREE.Mesh(
      new THREE.SphereGeometry(0.16, 8, 8),
      new THREE.MeshStandardMaterial({ color: 0xfde68a, emissive: 0xf59e0b, emissiveIntensity: 0.7 }),
    );
    lampBall.position.set(lx, ly + 1.78, lz);
    group.add(lampBall);
    const glow = new THREE.Sprite(new THREE.SpriteMaterial({
      map: glowTex, color: 0xffb45e, transparent: true, opacity: 0,
      blending: THREE.AdditiveBlending, depthWrite: false,
    }));
    glow.position.set(lx, ly + 1.78, lz);
    glow.scale.setScalar(4.2);
    group.add(glow);
    lanternGlowMats.push(glow.material as THREE.SpriteMaterial);
  }

  /* Trigger-zone ring + navigation beacon */
  const ring = new THREE.Mesh(
    new THREE.RingGeometry(ISLAND_TRIGGER_R - 0.7, ISLAND_TRIGGER_R, 48),
    new THREE.MeshBasicMaterial({ color: accent, transparent: true, opacity: 0.55, side: THREE.DoubleSide }),
  );
  ring.rotation.x = -Math.PI / 2;
  ring.position.y = 0.3;
  group.add(ring);

  const beacon = new THREE.Mesh(
    new THREE.CylinderGeometry(0.32, 0.32, 22, 8, 1, true),
    new THREE.MeshBasicMaterial({ color: accent, transparent: true, opacity: 0.16, side: THREE.DoubleSide, depthWrite: false }),
  );
  beacon.position.y = 11;
  group.add(beacon);

  scene.add(group);

  const labelEl = document.createElement('button');
  labelEl.className = 'island-label';
  labelEl.type = 'button';
  labelEl.textContent = def.project.title;
  labelEl.style.setProperty('--island-accent', def.project.island.accent);
  labelEl.setAttribute('aria-label', `Sail to ${def.project.title}`);
  labelEl.addEventListener('click', () => sailToIsland(idx));
  labelsRoot.appendChild(labelEl);

  return {
    def, group, ring, beacon, shore, labelEl,
    anchor: new THREE.Vector3(def.x, 8.5, def.z),
  };
});

/* Treasure island (Contact Me) — sits in the middle of the chart, locked
   until the sailor has explored CONTACT_UNLOCK_AT islands. */
{
  const rand = mulberry32(777);
  const group = new THREE.Group();
  group.position.set(CONTACT_POS.x, 0, CONTACT_POS.z);
  const accent = new THREE.Color(contactDef.island.accent);

  const { mesh: terrain, heightAt } = buildIslandTerrain(rand);
  group.add(terrain);

  const shoreGeo = new THREE.RingGeometry(7.9, 9.6, 64, 1);
  shoreGeo.rotateX(-Math.PI / 2);
  {
    const sp = shoreGeo.attributes.position;
    for (let i = 0; i < sp.count; i++) {
      const x = sp.getX(i);
      const z = sp.getZ(i);
      const a = Math.atan2(z, x);
      const s = 1 + 0.055 * Math.sin(a * 7 + 3) + 0.03 * Math.sin(a * 13);
      sp.setX(i, x * s);
      sp.setZ(i, z * s);
    }
  }
  const shoreTex = foamTex.clone();
  shoreTex.needsUpdate = true;
  shoreTex.repeat.set(10, 10);
  const shore = new THREE.Mesh(
    shoreGeo,
    new THREE.MeshBasicMaterial({ map: shoreTex, transparent: true, opacity: 0.4, depthWrite: false }),
  );
  shore.position.y = 0.1;
  shore.renderOrder = 1;
  group.add(shore);

  for (let i = 0; i < 3; i++) {
    const a = rand() * Math.PI * 2;
    const r = 3 + rand() * 1.8;
    const tx = Math.cos(a) * r;
    const tz = Math.sin(a) * r;
    const tree = buildTree('palm', rand);
    tree.position.set(tx, heightAt(tx, tz) - 0.05, tz);
    group.add(tree);
  }

  /* Treasure chest spilling gold */
  const chest = new THREE.Group();
  const chestY = heightAt(1.0, -0.6);
  chest.position.set(1.0, chestY + 0.35, -0.6);
  chest.rotation.y = 0.6;
  const chestBase = new THREE.Mesh(new THREE.BoxGeometry(1.7, 0.85, 1.05), mat(0x7c4a21, true, 0.8));
  chest.add(chestBase);
  const chestLid = new THREE.Mesh(new THREE.CylinderGeometry(0.53, 0.53, 1.7, 12, 1, false, 0, Math.PI), mat(0x8b5e34, true, 0.8));
  chestLid.rotation.z = Math.PI / 2;
  chestLid.rotation.y = Math.PI / 2;
  chestLid.position.y = 0.43;
  chest.add(chestLid);
  for (const bx of [-0.55, 0, 0.55]) {
    const band = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.95, 1.1), mat(0xf59e0b, false, 0.35));
    band.position.set(bx, 0.05, 0);
    chest.add(band);
  }
  const lock = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.34, 0.1), mat(0xfacc15, false, 0.25));
  lock.position.set(0, 0.35, 0.56);
  chest.add(lock);
  const coinMat = new THREE.MeshStandardMaterial({ color: 0xfbbf24, emissive: 0xf59e0b, emissiveIntensity: 0.35, roughness: 0.3, metalness: 0.6 });
  for (let i = 0; i < 7; i++) {
    const coin = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.14, 0.05, 10), coinMat);
    coin.position.set((rand() - 0.5) * 1.6, -0.48, 0.6 + rand() * 0.5);
    coin.rotation.set(rand() * 0.6, rand() * 3, rand() * 0.6);
    chest.add(coin);
  }
  const gemColors = [0xef4444, 0x22c55e, 0x38bdf8];
  gemColors.forEach((c, i) => {
    const gem = new THREE.Mesh(new THREE.OctahedronGeometry(0.16, 0),
      new THREE.MeshStandardMaterial({ color: c, emissive: c, emissiveIntensity: 0.6, roughness: 0.2 }));
    gem.position.set(-0.4 + i * 0.4, -0.38, 0.75);
    chest.add(gem);
  });
  group.add(chest);

  /* Lanterns, like the other islands */
  for (const [lx, lz] of [[-3.2, 2.8], [3.9, -3.4]] as const) {
    const ly = heightAt(lx, lz);
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.09, 1.7, 6), mat(0x3f2d1d));
    post.position.set(lx, ly + 0.85, lz);
    group.add(post);
    const lampBall = new THREE.Mesh(
      new THREE.SphereGeometry(0.16, 8, 8),
      new THREE.MeshStandardMaterial({ color: 0xfde68a, emissive: 0xf59e0b, emissiveIntensity: 0.7 }),
    );
    lampBall.position.set(lx, ly + 1.78, lz);
    group.add(lampBall);
    const glow = new THREE.Sprite(new THREE.SpriteMaterial({
      map: glowTex, color: 0xffb45e, transparent: true, opacity: 0,
      blending: THREE.AdditiveBlending, depthWrite: false,
    }));
    glow.position.set(lx, ly + 1.78, lz);
    glow.scale.setScalar(4.2);
    group.add(glow);
    lanternGlowMats.push(glow.material as THREE.SpriteMaterial);
  }

  const ring = new THREE.Mesh(
    new THREE.RingGeometry(ISLAND_TRIGGER_R - 0.7, ISLAND_TRIGGER_R, 48),
    new THREE.MeshBasicMaterial({ color: accent, transparent: true, opacity: 0.55, side: THREE.DoubleSide }),
  );
  ring.rotation.x = -Math.PI / 2;
  ring.position.y = 0.3;
  group.add(ring);

  const beacon = new THREE.Mesh(
    new THREE.CylinderGeometry(0.32, 0.32, 22, 8, 1, true),
    new THREE.MeshBasicMaterial({ color: accent, transparent: true, opacity: 0.16, side: THREE.DoubleSide, depthWrite: false }),
  );
  beacon.position.y = 11;
  group.add(beacon);

  scene.add(group);

  const labelEl = document.createElement('button');
  labelEl.className = 'island-label' + (contactUnlocked ? '' : ' locked');
  labelEl.type = 'button';
  labelEl.textContent = contactUnlocked ? contactDef.title : 'Contact Me — locked';
  labelEl.style.setProperty('--island-accent', contactDef.island.accent);
  labelEl.setAttribute('aria-label', `Sail to ${contactDef.title}`);
  labelEl.addEventListener('click', () => sailToIsland(CONTACT_IDX));
  labelsRoot.appendChild(labelEl);

  islands.push({
    def: { project: contactDef, x: CONTACT_POS.x, z: CONTACT_POS.z },
    group, ring, beacon, shore, labelEl,
    anchor: new THREE.Vector3(CONTACT_POS.x, 8.5, CONTACT_POS.z),
  });
}

/* ------------------------------------------------------------------ */
/* DOM: card, toast, sail-to menu                                      */
/* ------------------------------------------------------------------ */
const card = document.getElementById('card') as HTMLElement;
const cardTitle = document.getElementById('cardTitle')!;
const cardCategory = document.getElementById('cardCategory')!;
const cardSummary = document.getElementById('cardSummary')!;
const cardFeatures = document.getElementById('cardFeatures')!;
const cardContext = document.getElementById('cardContext')!;
const cardStack = document.getElementById('cardStack')!;
const cardStackTitle = document.getElementById('cardStackTitle')!;
const cardBadge = document.getElementById('cardBadge')!;
const cardLinks = document.getElementById('cardLinks')!;
const cardGroups = document.getElementById('cardGroups')!;
const cardFeaturesTitle = document.getElementById('cardFeaturesTitle')!;
const toast = document.getElementById('toast')!;
const sailTo = document.getElementById('sailTo') as HTMLSelectElement;
const progressText = document.getElementById('progressText')!;
const progressFill = document.getElementById('progressFill')!;
const welcomeEl = document.getElementById('welcome')!;
const dayNightToggle = document.getElementById('dayNightToggle') as HTMLButtonElement;

/* Profile header: tap the RR logo to hide/show it (starts hidden on mobile,
   where the full header would block the view) */
const identityCard = document.getElementById('identityCard')!;
const identityToggle = document.getElementById('identityToggle')!;
function setIdentityCollapsed(collapsed: boolean) {
  identityCard.classList.toggle('collapsed', collapsed);
  identityToggle.setAttribute('aria-expanded', String(!collapsed));
}
identityToggle.addEventListener('click', () => {
  setIdentityCollapsed(!identityCard.classList.contains('collapsed'));
});
if (window.matchMedia('(max-width: 640px)').matches) setIdentityCollapsed(true);

/* Docking bell — a tiny WebAudio chime struck on sail/click actions.
   The context is created lazily on the first user gesture; nothing autoplays. */
let audioCtx: AudioContext | null = null;
let userGestureSeen = false;
window.addEventListener('pointerdown', () => { userGestureSeen = true; }, { passive: true });
window.addEventListener('keydown', () => { userGestureSeen = true; });
function playBell(freq = 1568, vol = 1, onlyIfRunning = false) {
  try {
    // No gesture yet (e.g. arriving via a #share-link): stay silent rather
    // than creating a suspended context that warns on every sail call.
    if (!userGestureSeen && !onlyIfRunning) return;
    if (!audioCtx) {
      if (onlyIfRunning) return;
      audioCtx = new AudioContext();
    }
    if (audioCtx.state === 'suspended') {
      if (onlyIfRunning || !userGestureSeen) return;
      void audioCtx.resume();
    }
    const t0 = audioCtx.currentTime;
    for (const [mult, gain] of [[1, 0.16], [2.76, 0.06], [5.4, 0.025]] as const) {
      const osc = audioCtx.createOscillator();
      const g = audioCtx.createGain();
      osc.type = 'sine';
      osc.frequency.value = freq * mult;
      g.gain.setValueAtTime(gain * vol, t0);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.9);
      osc.connect(g).connect(audioCtx.destination);
      osc.start(t0);
      osc.stop(t0 + 0.95);
    }
  } catch { /* audio unavailable — sailing on in silence */ }
}

/* Progress tracker HUD + treasure-island unlock */
function updateProgressHud() {
  progressText.textContent = `🧭 ${explored.size}/${TOTAL_EXPLORABLE} islands explored`;
  progressFill.style.width = `${(explored.size / TOTAL_EXPLORABLE) * 100}%`;
}
function markVisited(idx: number) {
  if (idx === CONTACT_IDX) return;
  const id = projectsAndInfo[idx].id;
  if (explored.has(id)) return;
  explored.add(id);
  try { localStorage.setItem('exploredIslands', JSON.stringify([...explored])); } catch { /* private mode */ }
  updateProgressHud();
  if (!contactUnlocked && explored.size >= CONTACT_UNLOCK_AT) {
    contactUnlocked = true;
    const isl = islands[CONTACT_IDX];
    isl.labelEl.classList.remove('locked');
    isl.labelEl.textContent = contactDef.title;
    showToast('🏝️ Treasure island unlocked! Sail to Contact Me in the middle of the chart.', 6000);
    playBell(1568, 1, true);
    window.setTimeout(() => playBell(2093, 0.8, true), 200);
  }
}
updateProgressHud();

projectsAndInfo.forEach((p, i) => {
  const opt = document.createElement('option');
  opt.value = String(i);
  opt.textContent = p.title;
  sailTo.appendChild(opt);
});

let toastTimer = 0;
function showToast(msg: string, ms = 4200) {
  toast.textContent = msg;
  toast.classList.add('show');
  window.clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => toast.classList.remove('show'), ms);
}

/* Grouped sections for the info islands, so a whole career fits the card
   company-by-company (Experience), stat-by-stat (About) instead of one
   long flat list. */
function buildInfoGroups(id: string): string {
  if (id === 'experience') {
    return resume.experience.map((e) => `
      <div class="exp-block">
        <div class="exp-head">
          <span class="exp-company">${e.company}</span>
          <span class="exp-period">${e.period}</span>
        </div>
        <p class="exp-role">${e.title} · ${e.location}</p>
        <ul class="exp-points">${e.highlights.map((h) => `<li>${h}</li>`).join('')}</ul>
        <p class="tags exp-tags">${e.tech.map((t) => `<span>${t}</span>`).join('')}</p>
      </div>`).join('');
  }
  if (id === 'about') {
    return `
      <div class="about-photo-wrap"><img class="about-photo" src="/rahul-photo.jpg" alt="Portrait of ${resume.basics.name}" loading="lazy" /></div>
      <p class="card-group-title">At a glance</p>
      <div class="stat-chips">${resume.quick_stats.map((s) => `<span>${s}</span>`).join('')}</div>
      <p class="card-group-title">Education</p>
      ${resume.education.map((e) => `
        <div class="edu-block">
          <strong>${e.degree}</strong>
          <span>${e.institution} · ${e.period}</span>
          <small>${e.meta}</small>
        </div>`).join('')}
      <p class="card-group-title">Reach me</p>
      <div class="edu-block"><span>✉️ ${resume.basics.email} · 📍 ${resume.basics.location}</span></div>`;
  }
  if (id === 'certifications') {
    return `
      <p class="card-group-title">Certificates &amp; achievements</p>
      <ul class="simple-list">${resume.certifications.map((c) => `<li>🏅 ${c.title}</li>`).join('')}</ul>
      ${resume.skills.map((g) => `
        <p class="card-group-title">${g.group}</p>
        <p class="tags">${g.items.map((i) => `<span>${i}</span>`).join('')}</p>`).join('')}`;
  }
  if (id === 'contact') {
    return `
      <p class="card-group-title">Say hello</p>
      <ul class="simple-list">
        <li>✉️ ${resume.basics.email}</li>
        <li>📍 ${resume.basics.location}</li>
        <li>🎓 ${resume.education[0]?.degree ?? ''}</li>
        <li>🧭 ${explored.size}/${TOTAL_EXPLORABLE} islands explored — thanks for sailing the whole way here</li>
      </ul>`;
  }
  return '';
}

let openIsland = -1;
let bottleCardOpen = false;
/* Island the user manually closed — don't reopen until the boat leaves its zone. */
let dismissedIsland = -1;
function openCard(idx: number) {
  if (idx === openIsland && !bottleCardOpen) return;
  bottleCardOpen = false;
  openIsland = idx;
  const p = projectsAndInfo[idx];
  card.style.setProperty('--island-accent', p.island.accent);
  cardBadge.textContent = p.title.trim().charAt(0).toUpperCase();
  cardCategory.textContent = p.category;
  cardTitle.textContent = p.title;
  cardSummary.textContent = p.description || p.summary;
  // Info islands render grouped sections; project islands keep the highlights list
  const grouped = ['about', 'experience', 'certifications', 'contact'].includes(p.id);
  if (grouped) {
    cardGroups.innerHTML = buildInfoGroups(p.id);
    cardGroups.hidden = false;
    cardFeatures.hidden = true;
    cardFeaturesTitle.hidden = true;
  } else {
    cardGroups.hidden = true;
    cardGroups.innerHTML = '';
    cardFeatures.hidden = false;
    cardFeaturesTitle.hidden = false;
    // Strip leading emoji/decoration — the card supplies its own accent bullets
    cardFeatures.innerHTML = p.features
      .map((f) => `<li>${f.replace(/^[^\p{L}\p{N}]+/u, '').trim() || f}</li>`).join('');
  }
  cardContext.textContent = (p as { context?: string }).context ?? '';
  cardContext.hidden = !(p as { context?: string }).context;
  cardStack.innerHTML = p.stack.map((t) => `<span>${t}</span>`).join('');
  const hideStack = p.stack.length === 0 || p.id === 'experience';
  cardStackTitle.hidden = hideStack;
  cardStack.hidden = hideStack;
  cardLinks.innerHTML = p.links
    .map((l) => `<a href="${l.url}" target="_blank" rel="noopener">${l.label} ↗</a>`).join('');
  cardLinks.hidden = p.links.length === 0;
  card.hidden = false;
  gsap.fromTo(card,
    { y: 26, scale: 0.98, opacity: 0 },
    { y: 0, scale: 1, opacity: 1, duration: 0.5, ease: 'power3.out', overwrite: true });
  document.getElementById('cardClose')!.focus({ preventScroll: true });
  // Shareable URL + docking bell + progress, all on arrival
  history.replaceState(null, '', `#${p.id}`);
  markVisited(idx);
  playBell(1175, 0.6, true);
}

function closeCard() {
  if (bottleCardOpen) {
    bottleCardOpen = false;
  } else {
    if (openIsland < 0) return;
    dismissedIsland = openIsland;
    openIsland = -1;
  }
  if (location.hash) history.replaceState(null, '', location.pathname + location.search);
  gsap.to(card, {
    y: 18, scale: 0.98, opacity: 0, duration: 0.28, ease: 'power1.in', overwrite: true,
    onComplete: () => { card.hidden = true; },
  });
}
document.getElementById('cardClose')!.addEventListener('click', closeCard);
window.addEventListener('keydown', (e) => { if (e.key === 'Escape') closeCard(); });

/* Day/night toggle — tweens the whole scene blend, lanterns wake up at night */
const nightState = { v: 0 };
let isNight = false;
dayNightToggle.addEventListener('click', () => {
  isNight = !isNight;
  dayNightToggle.textContent = isNight ? '☀️ Sunset' : '🌙 Night';
  playBell(isNight ? 880 : 1175, 0.8);
  gsap.to(nightState, {
    v: isNight ? 1 : 0, duration: 1.6, ease: 'power2.inOut', overwrite: true,
    onUpdate: () => applyNightBlend(nightState.v),
  });
});

/* Welcome moment + share links (#locallens etc. sail you straight there) */
function islandIndexFromHash(): number {
  const slug = decodeURIComponent(location.hash.slice(1)).toLowerCase();
  if (!slug) return -1;
  return projectsAndInfo.findIndex((p) => p.id.toLowerCase() === slug);
}
let welcomeUp = true;
const initialHashIdx = islandIndexFromHash();
if (initialHashIdx >= 0) {
  welcomeUp = false;
  welcomeEl.hidden = true;
}
document.getElementById('setSailBtn')!.addEventListener('click', () => {
  playBell(1318);
  welcomeUp = false;
  gsap.to(welcomeEl, {
    opacity: 0, duration: 0.6, ease: 'power2.out', overwrite: true,
    onComplete: () => { welcomeEl.hidden = true; },
  });
  // Camera ease-in, then a guided sail to the first island
  gsap.fromTo(camState, { dist: 58 }, { dist: 24, duration: 2.2, ease: 'power2.out', overwrite: true });
  sailToIsland(0);
});
window.addEventListener('hashchange', () => {
  const idx = islandIndexFromHash();
  if (idx >= 0) sailToIsland(idx);
});
if (initialHashIdx >= 0) {
  window.setTimeout(() => sailToIsland(initialHashIdx), 400);
}

/* Easter egg: a message in a bottle, bobbing somewhere in the chart.
   Sailing into it opens the card with a fun fact, then it washes up anew. */
const BOTTLE_FACTS = [
  'Rahul\'s CGPI is 9.17 — yes, he actually tracks it like a stock price.',
  'Three AI/ML internships before graduating: on-device computer vision, a data pipeline that cut manual work by 60%, and semantic search on AWS.',
  'Secret: the entire ocean — boat, islands, dolphins, this bottle — is procedural three.js. No model files at all.',
  'His CV work counts people with face embeddings, then uses temporal rules so nobody gets counted twice for loitering.',
  'Mumbai-based. Chai-fuelled. Probably tuning a model right now.',
];
const bottleGroup = new THREE.Group();
{
  const glassMat = new THREE.MeshStandardMaterial({ color: 0x2e7d5b, transparent: true, opacity: 0.85, roughness: 0.15, metalness: 0.1 });
  const bottleBody = new THREE.Mesh(new THREE.CylinderGeometry(0.34, 0.36, 1.15, 10), glassMat);
  bottleGroup.add(bottleBody);
  const shoulder = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.32, 0.4, 10), glassMat);
  shoulder.position.y = 0.75;
  bottleGroup.add(shoulder);
  const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.11, 0.45, 8), glassMat);
  neck.position.y = 1.1;
  bottleGroup.add(neck);
  const cork = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.12, 0.28, 8), mat(0xd9a45c));
  cork.position.y = 1.4;
  bottleGroup.add(cork);
  const paper = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.2, 0.7, 8), mat(0xfdf6e3));
  paper.position.y = -0.05;
  bottleGroup.add(paper);
  bottleGroup.scale.setScalar(1.4);
  scene.add(bottleGroup);
}
const bottlePos = new THREE.Vector3();
let bottleCount = 0;
let bottleCooldownUntil = 0;
function placeBottle(first = false) {
  for (let attempt = 0; attempt < 24; attempt++) {
    const a = first ? 0.3 : Math.random() * Math.PI * 2;
    const r = first ? 24 : 22 + Math.random() * 32;
    const x = Math.cos(a) * r;
    const z = Math.sin(a) * r;
    if (islandDefs.every((d) => Math.hypot(x - d.x, z - d.z) > 16)) {
      bottlePos.set(x, 0, z);
      return;
    }
  }
  bottlePos.set(24, 0, 8);
}
placeBottle(true);
function openBottleCard() {
  bottleCardOpen = true;
  openIsland = -1;
  const fact = BOTTLE_FACTS[bottleCount % BOTTLE_FACTS.length];
  bottleCount++;
  card.style.setProperty('--island-accent', '#2e7d5b');
  cardBadge.textContent = '✦';
  cardCategory.textContent = 'Message in a bottle';
  cardTitle.textContent = 'You found a bottle!';
  cardSummary.textContent = fact;
  cardGroups.hidden = true;
  cardGroups.innerHTML = '';
  cardFeatures.hidden = true;
  cardFeaturesTitle.hidden = true;
  cardContext.hidden = true;
  cardStack.hidden = true;
  cardStackTitle.hidden = true;
  cardLinks.innerHTML =
    '<a href="#about">More about me ↗</a>' +
    resume.basics.links.map((l) => `<a href="${l.url}" target="_blank" rel="noopener">${l.label} ↗</a>`).join('');
  cardLinks.hidden = false;
  card.hidden = false;
  gsap.fromTo(card,
    { y: 26, scale: 0.98, opacity: 0 },
    { y: 0, scale: 1, opacity: 1, duration: 0.5, ease: 'power3.out', overwrite: true });
  document.getElementById('cardClose')!.focus({ preventScroll: true });
  playBell(1760, 0.9, true);
  showToast('🍾 Message in a bottle! It\'ll wash up somewhere new…', 5000);
}
function updateBottle(t: number) {
  bottleGroup.position.set(
    bottlePos.x,
    waveHeight(bottlePos.x, bottlePos.z, t) + 0.25,
    bottlePos.z,
  );
  bottleGroup.rotation.set(Math.sin(t * 0.9) * 0.22, t * 0.15, 0.35 + Math.cos(t * 0.7) * 0.18);
  if (t < bottleCooldownUntil || welcomeUp) return;
  if (Math.hypot(boatPos.x - bottlePos.x, boatPos.z - bottlePos.z) < 5.5) {
    bottleCooldownUntil = t + 25;
    openBottleCard();
    placeBottle();
  }
}

/* Touch joystick (mobile): drag the knob — left/right steers, up throttles,
   down brakes/reverses. Tap-to-sail on the water still works as before. */
const joystickEl = document.getElementById('joystick')!;
const joyKnobEl = document.getElementById('joyKnob')!;
const joyVec = { x: 0, y: 0 };
let joyPointerId: number | null = null;
function setJoystickFromEvent(e: PointerEvent) {
  const rect = joystickEl.getBoundingClientRect();
  const cx = rect.left + rect.width / 2;
  const cy = rect.top + rect.height / 2;
  let dx = (e.clientX - cx) / (rect.width / 2);
  let dy = (e.clientY - cy) / (rect.height / 2);
  const len = Math.hypot(dx, dy);
  if (len > 1) { dx /= len; dy /= len; }
  joyVec.x = dx;
  joyVec.y = dy;
  joyKnobEl.style.transform = `translate(${dx * 32}px, ${dy * 32}px)`;
}
joystickEl.addEventListener('pointerdown', (e) => {
  if (joyPointerId !== null) return;
  joyPointerId = e.pointerId;
  joystickEl.setPointerCapture(e.pointerId);
  setJoystickFromEvent(e);
  e.preventDefault();
  e.stopPropagation();
});
joystickEl.addEventListener('pointermove', (e) => {
  if (e.pointerId === joyPointerId) setJoystickFromEvent(e);
});
function releaseJoystick(e: PointerEvent) {
  if (e.pointerId !== joyPointerId) return;
  joyPointerId = null;
  joyVec.x = 0;
  joyVec.y = 0;
  joyKnobEl.style.transform = '';
}
joystickEl.addEventListener('pointerup', releaseJoystick);
joystickEl.addEventListener('pointercancel', releaseJoystick);

/* ------------------------------------------------------------------ */
/* Boat movement                                                       */
/* ------------------------------------------------------------------ */
const boatPos = new THREE.Vector3(0, 0, 18);
const velocity = new THREE.Vector3();
let heading = Math.PI; // facing -Z (toward island ring centre)
let sailTarget: THREE.Vector3 | null = null;
/* Vehicle-style drive state: signed forward speed (+ ahead, − reverse).
   ←/→ (A/D) only change heading; ↑ (W) throttles, ↓ (S) brakes/reverses. */
let speed = 0;
const MAX_SPEED = 24;
const REVERSE_MAX = 7;
let steerVis = 0; // smoothed steering input, drives the wheel + rider lean
let prevHeading = heading;
let turnRateSmooth = 0;
function wrapAngle(a: number): number {
  return Math.atan2(Math.sin(a), Math.cos(a));
}

function setSailTarget(x: number, z: number) {
  const len = Math.hypot(x, z);
  const scale = len > WORLD_R ? WORLD_R / len : 1;
  sailTarget = new THREE.Vector3(x * scale, 0, z * scale);
  marker.position.set(sailTarget.x, 0.35, sailTarget.z);
  marker.visible = true;
  gsap.fromTo(marker.scale, { x: 0.4, y: 0.4, z: 0.4 }, { x: 1.6, y: 1.6, z: 1.6, duration: 0.45, ease: 'power2.out' });
  playBell(1568, 0.7);
}

function sailToIsland(idx: number) {
  if (idx === CONTACT_IDX && !contactUnlocked) {
    const left = CONTACT_UNLOCK_AT - explored.size;
    showToast(`🔒 The treasure island is locked — explore ${left} more island${left === 1 ? '' : 's'} to unlock Contact Me.`);
    sailTo.value = '';
    return;
  }
  const isl = islands[idx];
  setSailTarget(isl.def.x, isl.def.z);
  showToast(`Sailing to ${isl.def.project.title}…`);
  sailTo.value = '';
}
sailTo.addEventListener('change', () => {
  if (sailTo.value !== '') sailToIsland(Number(sailTo.value));
});

/* Pointer: tap/click water to sail; drag to orbit camera. */
const raycaster = new THREE.Raycaster();
const waterPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
let pointerDown: { x: number; y: number; t: number } | null = null;
let dragging = false;

canvas.addEventListener('pointerdown', (e) => {
  pointerDown = { x: e.clientX, y: e.clientY, t: performance.now() };
  dragging = false;
  canvas.setPointerCapture(e.pointerId);
});
canvas.addEventListener('pointermove', (e) => {
  if (!pointerDown) return;
  const dx = e.clientX - pointerDown.x;
  const dy = e.clientY - pointerDown.y;
  if (!dragging && Math.hypot(dx, dy) > 7) dragging = true;
  if (dragging) {
    camYaw -= e.movementX * 0.005;
    camFreeUntil = performance.now() + 1800; // hold this view briefly, then chase resumes
    camPitch = THREE.MathUtils.clamp(camPitch + e.movementY * 0.003, 0.14, 1.15);
    pointerDown.x = e.clientX;
    pointerDown.y = e.clientY;
  }
});
canvas.addEventListener('pointerup', (e) => {
  const wasDrag = dragging;
  pointerDown = null;
  dragging = false;
  if (wasDrag || performance.now() - (e.timeStamp || 0) > 2000) return;
  const ndc = new THREE.Vector2(
    (e.clientX / window.innerWidth) * 2 - 1,
    -(e.clientY / window.innerHeight) * 2 + 1,
  );
  raycaster.setFromCamera(ndc, camera);
  const hit = new THREE.Vector3();
  if (raycaster.ray.intersectPlane(waterPlane, hit)) {
    setSailTarget(hit.x, hit.z);
  }
});
canvas.addEventListener('wheel', (e) => {
  e.preventDefault();
  camDist = THREE.MathUtils.clamp(camDist + e.deltaY * 0.03, 10, 48);
}, { passive: false });

/* Keyboard driving: W/↑ throttle, S/↓ brake+reverse, A/D & ←/→ steer only. */
const keys = new Set<string>();
window.addEventListener('keydown', (e) => {
  const k = e.key.toLowerCase();
  if (['w', 'a', 's', 'd', 'arrowup', 'arrowdown', 'arrowleft', 'arrowright'].includes(k)) {
    keys.add(k);
    if ((e.target as HTMLElement)?.tagName !== 'SELECT') e.preventDefault();
  }
});
window.addEventListener('keyup', (e) => keys.delete(e.key.toLowerCase()));
window.addEventListener('blur', () => keys.clear());

function waveHeight(x: number, z: number, t: number): number {
  return (
    Math.sin(x * 0.16 + t * 1.25) * 0.13 +
    Math.cos(z * 0.13 + t * 0.9) * 0.13 +
    Math.sin((x + z) * 0.07 + t * 0.55) * 0.1
  );
}

/* ------------------------------------------------------------------ */
/* Camera follow                                                       */
/* ------------------------------------------------------------------ */
let camYaw = Math.PI; // starts behind the boat (camYaw == heading); chases heading as it changes
let camFreeUntil = 0; // while now < this, the user is free-looking — don't auto-chase yet
let camPitch = 0.34; // lower, cinematic angle — boat sits low-center, horizon/sky visible
let camDist = 24;
const camTarget = new THREE.Vector3().copy(boatPos);

/* Test/debug hook: live boat position (also handy in devtools). */
(window as unknown as { __boat?: THREE.Vector3 }).__boat = boatPos;

/* ------------------------------------------------------------------ */
/* Minimap / chart                                                     */
/* ------------------------------------------------------------------ */
const minimapCanvas = document.getElementById('minimap') as HTMLCanvasElement | null;
const minimapCtx = minimapCanvas?.getContext('2d') ?? null;
const MAP_WORLD_R = 125; // world units mapped to the chart edge

function worldToMap(wx: number, wz: number, size: number): [number, number] {
  const s = size / 2 / MAP_WORLD_R;
  return [size / 2 + wx * s, size / 2 + wz * s];
}

function drawMinimap(t: number) {
  if (!minimapCanvas || !minimapCtx) return;
  const S = minimapCanvas.width;
  const ctx = minimapCtx;
  const grad = ctx.createLinearGradient(0, 0, 0, S);
  grad.addColorStop(0, '#155e86');
  grad.addColorStop(1, '#0b3550');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, S, S);

  /* range rings + north marker */
  ctx.strokeStyle = 'rgba(255,255,255,0.22)';
  ctx.lineWidth = 2;
  for (const rr of [0.4, 0.75, 1.0]) {
    ctx.beginPath();
    ctx.arc(S / 2, S / 2, (S / 2) * rr * 0.96, 0, Math.PI * 2);
    ctx.stroke();
  }
  ctx.fillStyle = 'rgba(255,255,255,0.9)';
  ctx.font = 'bold 20px Inter, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('N', S / 2, 26);

  const scale = S / 2 / MAP_WORLD_R;

  /* islands */
  islands.forEach((isl, i) => {
    const [x, y] = worldToMap(isl.def.x, isl.def.z, S);
    const accent = isl.def.project.island.accent;
    if (i === openIsland) {
      ctx.strokeStyle = accent;
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(x, y, ISLAND_TRIGGER_R * scale + Math.sin(t * 5) * 3, 0, Math.PI * 2);
      ctx.stroke();
    }
    const locked = i === CONTACT_IDX && !contactUnlocked;
    ctx.fillStyle = locked ? '#475569' : accent;
    ctx.beginPath();
    ctx.arc(x, y, ISLAND_COLLISION_R * scale * 0.8, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = locked ? 'rgba(255,255,255,0.4)' : 'rgba(255,255,255,0.85)';
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.fillStyle = '#0b1220';
    ctx.font = 'bold 15px Inter, sans-serif';
    ctx.fillText(locked ? '?' : isl.def.project.title.charAt(0), x, y + 5);
  });

  /* boat heading triangle */
  const [bx, by] = worldToMap(boatPos.x, boatPos.z, S);
  const fx = Math.sin(heading);
  const fz = Math.cos(heading); // map y grows with world z
  const px = -fz;
  const py = fx;
  ctx.fillStyle = '#ffffff';
  ctx.strokeStyle = '#0b1220';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(bx + fx * 13, by + fz * 13);
  ctx.lineTo(bx + px * 8 - fx * 8, by + py * 8 - fz * 8);
  ctx.lineTo(bx - px * 8 - fx * 8, by - py * 8 - fz * 8);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
}

minimapCanvas?.addEventListener('click', (e) => {
  const rect = minimapCanvas.getBoundingClientRect();
  const S = minimapCanvas.width;
  const scale = S / 2 / MAP_WORLD_R;
  const mx = ((e.clientX - rect.left) / rect.width) * S;
  const my = ((e.clientY - rect.top) / rect.height) * S;
  setSailTarget((mx - S / 2) / scale, (my - S / 2) / scale);
  showToast('Sailing to chart position…', 2000);
});

/* ------------------------------------------------------------------ */
/* Loading overlay                                                     */
/* ------------------------------------------------------------------ */
let loadingHidden = false;
function hideLoading() {
  if (loadingHidden) return;
  loadingHidden = true;
  const el = document.getElementById('loading');
  if (el) gsap.to(el, { opacity: 0, duration: 0.7, delay: 0.25, onComplete: () => el.remove() });
  gsap.fromTo(camState, { dist: 58 }, { dist: 24, duration: 2.2, ease: 'power2.out' });
  window.setTimeout(() => showToast('Hold W/↑ to throttle, A/D or ←/→ to steer — or click the water / chart to sail to 8 project islands + About, Experience & Certifications 🚤', 6500), 900);
}
const camState = { dist: camDist };
window.setTimeout(hideLoading, 3500); // never trap the user on the loader

/* ------------------------------------------------------------------ */
/* Main loop                                                           */
/* ------------------------------------------------------------------ */
const clock = new THREE.Clock();
const tmpV = new THREE.Vector3();
const tmpV2 = new THREE.Vector3();

function animate() {
  requestAnimationFrame(animate);
  const dt = Math.min(clock.getDelta(), 0.08);
  const t = clock.elapsedTime;

  /* --- driving: ←/→ (A/D) only steer, ↑ (W) throttles, ↓ (S) brakes/reverses.
     The touch joystick feeds the same inputs (stick left/right steers,
     stick up throttles, stick down brakes/reverses), fully analog. --- */
  const leftKey = keys.has('a') || keys.has('arrowleft');
  const rightKey = keys.has('d') || keys.has('arrowright');
  const fwdKey = keys.has('w') || keys.has('arrowup');
  const backKey = keys.has('s') || keys.has('arrowdown');
  const joyManual = Math.hypot(joyVec.x, joyVec.y) > 0.35 && !welcomeUp;
  const hasKeys = (leftKey || rightKey || fwdKey || backKey || joyManual) && !welcomeUp;
  const steerInput = THREE.MathUtils.clamp(
    (leftKey ? 1 : 0) - (rightKey ? 1 : 0) - joyVec.x, -1, 1,
  ); // +1 = turning to port (left)
  const throttleInput = THREE.MathUtils.clamp(
    (fwdKey ? 1 : 0) - (backKey ? 1 : 0) - joyVec.y, -1, 1,
  ); // +1 = full ahead, −1 = full astern

  if (hasKeys) {
    sailTarget = null;
    marker.visible = false;
    // Steering changes heading only — never strafes sideways. Full lock when
    // underway, a gentle pivot when nearly stopped, flipped in reverse (car-like).
    const authority = Math.abs(speed) > 0.5 ? 1 : 0.35;
    const steerDir = speed < -0.3 ? -steerInput : steerInput;
    heading = wrapAngle(heading + steerDir * 1.9 * authority * dt);
    // Throttle / brake / reverse (analog caps for the joystick);
    // releasing the controls lets drag coast to a stop.
    if (throttleInput > 0.25) {
      const cap = MAX_SPEED * throttleInput;
      speed = Math.min(speed + (speed < 0 ? 34 : 15) * throttleInput * dt, cap);
    } else if (throttleInput < -0.25) {
      const cap = -REVERSE_MAX * Math.abs(throttleInput);
      speed = Math.max(speed - 20 * Math.abs(throttleInput) * dt, cap);
    } else {
      speed -= speed * Math.min(1, dt * 1.2);
      if (Math.abs(speed) < 0.05) speed = 0;
    }
  } else if (sailTarget && !welcomeUp) {
    // Autopilot: turn (rate-limited) toward the target and motor there,
    // easing off as it approaches so it arrives gently.
    const to = tmpV2.subVectors(sailTarget, boatPos); to.y = 0;
    const dist = to.length();
    if (dist < 1.4) {
      sailTarget = null;
      marker.visible = false;
    } else {
      const diff = wrapAngle(Math.atan2(to.x, to.z) - heading);
      const maxTurn = 1.5 * dt;
      heading = wrapAngle(heading + THREE.MathUtils.clamp(diff, -maxTurn, maxTurn));
      const targetSpeed = Math.max(3, MAX_SPEED * 0.85) * Math.min(1, Math.max(dist / 16, 0.18));
      speed += THREE.MathUtils.clamp(targetSpeed - speed, -18 * dt, 12 * dt);
    }
  } else {
    // No input: coast down to a stop
    speed -= speed * Math.min(1, dt * 1.2);
    if (Math.abs(speed) < 0.05) speed = 0;
  }

  // Smoothed steering + turn rate, for the wheel, rider lean and hull banking
  steerVis += (steerInput - steerVis) * Math.min(1, dt * 8);
  const instantTurn = dt > 0 ? wrapAngle(heading - prevHeading) / dt : 0;
  turnRateSmooth += (instantTurn - turnRateSmooth) * Math.min(1, dt * 5);
  prevHeading = heading;

  velocity.set(Math.sin(heading) * speed, 0, Math.cos(heading) * speed);
  boatPos.addScaledVector(velocity, dt);

  /* World bounds */
  const r = Math.hypot(boatPos.x, boatPos.z);
  if (r > WORLD_R) { boatPos.multiplyScalar(WORLD_R / r); }

  /* Island collisions + proximity cards */
  let nearestIdx = -1;
  let nearestDist = Infinity;
  for (let i = 0; i < islands.length; i++) {
    const isl = islands[i];
    const dx = boatPos.x - isl.def.x;
    const dz = boatPos.z - isl.def.z;
    const d = Math.hypot(dx, dz);
    if (d < nearestDist) { nearestDist = d; nearestIdx = i; }
    if (d < ISLAND_COLLISION_R && d > 0.001) {
      boatPos.x = isl.def.x + (dx / d) * ISLAND_COLLISION_R;
      boatPos.z = isl.def.z + (dz / d) * ISLAND_COLLISION_R;
      const inward = velocity.clone().set(dx / d, 0, dz / d);
      const radial = velocity.dot(new THREE.Vector3(dx / d, 0, dz / d));
      if (radial < 0) velocity.sub(inward.multiplyScalar(radial));
    }
  }
  // Re-derive forward speed after any collision push-out above
  speed = velocity.x * Math.sin(heading) + velocity.z * Math.cos(heading);
  if (nearestIdx >= 0 && nearestDist < ISLAND_TRIGGER_R) {
    if (nearestIdx === CONTACT_IDX && !contactUnlocked) {
      if (!contactWarned) {
        contactWarned = true;
        const left = CONTACT_UNLOCK_AT - explored.size;
        showToast(`🔒 Locked treasure island — visit ${left} more island${left === 1 ? '' : 's'} to unlock Contact Me.`);
      }
    } else if (nearestIdx !== dismissedIsland && openIsland !== nearestIdx) {
      // Only dock (and cancel the sail) on the transition into a new island;
      // while already docked here, a sail elsewhere must be allowed to leave.
      openCard(nearestIdx);
      sailTarget = null;
      marker.visible = false;
    }
  } else if (nearestDist > ISLAND_TRIGGER_R + 5) {
    if (dismissedIsland === nearestIdx) dismissedIsland = -1;
    if (nearestIdx === CONTACT_IDX) contactWarned = false;
    closeCard();
  }

  /* Heading + bobbing: heading is driven by steering above; here the hull
     banks into turns, lifts as it planes at speed, and rides the waves. */
  const speedNorm = THREE.MathUtils.clamp(Math.abs(speed) / MAX_SPEED, 0, 1);
  const hF = waveHeight(boatPos.x, boatPos.z, t);
  const hAhead = waveHeight(boatPos.x + Math.sin(heading) * 2, boatPos.z + Math.cos(heading) * 2, t);
  const hSide = waveHeight(boatPos.x + Math.cos(heading) * 2, boatPos.z - Math.sin(heading) * 2, t);
  const bank = THREE.MathUtils.clamp(-turnRateSmooth * speedNorm * 0.2, -0.28, 0.28);
  const planingPitch = -speedNorm * 0.06; // negative x-rotation lifts the bow
  boat.position.set(boatPos.x, hF + 0.15 + speedNorm * 0.22, boatPos.z);
  boat.rotation.set(
    THREE.MathUtils.clamp((hF - hAhead) * 0.35, -0.2, 0.2) + planingPitch,
    heading,
    THREE.MathUtils.clamp((hF - hSide) * 0.35, -0.22, 0.22) + bank,
  );

  /* Rider + controls follow the driving: wheel spins, student leans into
     the turn and hunches with speed, propeller tracks the throttle. */
  const boatParts = boat.userData as {
    upper: THREE.Group; wheelSpin: THREE.Group; prop: THREE.Group;
  };
  boatParts.prop.rotation.z -= speed * dt * 5;
  boatParts.wheelSpin.rotation.z = -steerVis * 1.6;
  boatParts.upper.rotation.x = 0.14 + speedNorm * 0.12;
  boatParts.upper.rotation.z = -steerVis * 0.16 * (0.3 + speedNorm * 0.7);

  /* Wake ribbon, stern churn and bow/stern spray */
  updateWaterEffects(t, dt);

  /* Dolphins breaching beside the boat + jumping fish */
  updateWildlife(t, dt);

  /* Message-in-a-bottle bobbing (and the odd discovery) */
  updateBottle(t);

  /* Water + ambience */
  (water.material as THREE.ShaderMaterial).uniforms['time'].value += dt * 0.55;
  if (marker.visible) {
    const s = 1.45 + Math.sin(t * 4) * 0.2;
    marker.scale.set(s, s, s);
    marker.position.y = 0.35 + waveHeight(marker.position.x, marker.position.z, t);
  }
  islands.forEach((isl, i) => {
    (isl.ring.material as THREE.MeshBasicMaterial).opacity =
      i === nearestIdx && nearestDist < ISLAND_TRIGGER_R + 6 ? 0.95 : 0.45 + Math.sin(t * 1.6 + i) * 0.12;
    isl.beacon.rotation.y = t * 0.4 + i;
    // Foam shoreline breathes with the swell against the beach
    isl.shore.position.y = 0.1 + waveHeight(isl.def.x, isl.def.z, t) * 0.45;
    (isl.shore.material as THREE.MeshBasicMaterial).opacity = 0.34 + Math.sin(t * 1.4 + i * 1.7) * 0.12;
    const shorePulse = 1 + Math.sin(t * 0.9 + i) * 0.015;
    isl.shore.scale.set(shorePulse, 1, shorePulse);
    isl.labelEl.classList.toggle('near', i === nearestIdx && nearestDist < ISLAND_TRIGGER_R + 6);
  });

  /* Camera: chase view that swings behind the boat as its direction changes.
     Dragging to look breaks the chase briefly; it eases back in afterwards. */
  const dist = dragging || pointerDown ? camDist : camState.dist;
  if (!dragging && !pointerDown && performance.now() > camFreeUntil && Math.abs(speed) > 0.8) {
    const diff = wrapAngle(heading - camYaw); // camera behind boat <=> camYaw == heading
    camYaw += diff * (1 - Math.exp(-dt * 2.6));
  }
  // Subtle speed sensation: field of view widens a touch as the boat planes
  const targetFov = 55 + speedNorm * 7;
  if (Math.abs(camera.fov - targetFov) > 0.05) {
    camera.fov += (targetFov - camera.fov) * Math.min(1, dt * 3);
    camera.updateProjectionMatrix();
  }
  camTarget.lerp(tmpV2.set(boatPos.x, 2, boatPos.z), 1 - Math.exp(-dt * 4));
  camera.position.set(
    camTarget.x - Math.sin(camYaw) * Math.cos(camPitch) * dist,
    camTarget.y + Math.sin(camPitch) * dist,
    camTarget.z - Math.cos(camYaw) * Math.cos(camPitch) * dist,
  );
  camera.lookAt(camTarget);

  /* Island labels */
  islands.forEach((isl) => {
    tmpV.copy(isl.anchor).project(camera);
    if (tmpV.z > 1 || tmpV.z < -1) { isl.labelEl.style.display = 'none'; return; }
    const x = (tmpV.x * 0.5 + 0.5) * window.innerWidth;
    const y = (-tmpV.y * 0.5 + 0.5) * window.innerHeight;
    if (x < -80 || x > window.innerWidth + 80 || y < 84 || y > window.innerHeight + 40) {
      isl.labelEl.style.display = 'none';
      return;
    }
    isl.labelEl.style.display = '';
    isl.labelEl.style.left = `${x}px`;
    isl.labelEl.style.top = `${y}px`;
  });

  if ((frameCounter++ & 1) === 0) drawMinimap(t);

  renderer.render(scene, camera);
}
let frameCounter = 0;
animate();

window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
});
