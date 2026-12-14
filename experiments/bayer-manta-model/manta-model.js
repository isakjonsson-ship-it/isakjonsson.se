/* Skinned Sketchfab manta, lit and dithered like experiments/bayer-manta-ray.
   The beauty pass is luminance only. A fullscreen pass thresholds it with the
   same 8x8 Bayer matrix, one cell per framebuffer pixel, two CSS pixels per cell.
   The source clip is a feeding take, so the mouth and cephalic lobes are held
   rolled shut and the wings play a calm procedural stroke. Camera is fixed. */
import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";

const CLIP_NAME = "manta_ray_armature|ArmatureAction";
const PAPER = new THREE.Vector3(0x17 / 255, 0x18 / 255, 0x1a / 255);
const INK = new THREE.Vector3(0xef / 255, 0xe9 / 255, 0xdc / 255);

/* Same key as the raymarcher: above, behind, a little to one side.
   +Z is the head, +Y is up. */
const KEY = new THREE.Vector3(-0.24, 0.5, -0.82).normalize();
const AZIMUTH = -0.95;
const ELEVATION = 0.82;
const FOV = 34;
/* Fit is already the glide's own bounds. Stay just inside that box so the
   head and body fill the frame and a wing tip does not leave it. */
function distScale(aspect) {
  return aspect < 1 ? 0.6 : 0.68;
}

/* Same rate as the raymarcher (period ~9.8 s). Local X lifts both wings
   together. Amplitude stays well short of a vertical wing: the whole wing
   rises and falls about 30 degrees, stronger toward the tip. */
const RATE = 0.64;
const CYCLE = (Math.PI * 2) / RATE;
const STROKE = 0.46;
const JAW_CLOSE = -0.62;
const SPAN_LAG = 1.15;
const CHORD_LAG = 0.72;
const FLAP_AXIS = new THREE.Vector3(1, 0, 0);
/* Root passing through a slight downsweep, tips still catching up. */
const STILL_UNIT = 0.62;

const VERT = `
#include <common>
#include <skinning_pars_vertex>
varying vec3 vViewNormal;
varying vec3 vWorldNormal;
varying vec3 vViewPos;
void main() {
  #include <beginnormal_vertex>
  #include <skinbase_vertex>
  #include <skinnormal_vertex>
  #include <defaultnormal_vertex>
  vViewNormal = transformedNormal;
  vWorldNormal = normalize(mat3(modelMatrix) * objectNormal);

  #include <begin_vertex>
  #include <skinning_vertex>
  #include <project_vertex>
  vViewPos = mvPosition.xyz;
}
`;

const FRAG = `
precision highp float;
varying vec3 vViewNormal;
varying vec3 vWorldNormal;
varying vec3 vViewPos;
uniform vec3 uKey;
void main() {
  vec3 n = normalize(vViewNormal);
  vec3 nW = normalize(vWorldNormal);
  float ndv = clamp(dot(n, normalize(-vViewPos)), 0.0, 1.0);
  float rim = pow(1.0 - ndv, 2.25);
  float dif = pow(clamp(dot(nW, uKey), 0.0, 1.0), 0.8);
  vec3 shaft = normalize(vec3(-0.1, 0.58, -0.72));
  float graze = pow(clamp(dot(n, shaft), 0.0, 1.0), 2.6);
  float L = clamp(0.17 + 0.28 * dif + 0.60 * rim + 0.12 * graze, 0.0, 1.0);
  // G is the coverage mask. The render-target alpha is not reliable here.
  gl_FragColor = vec4(L, 1.0, 0.0, 1.0);
}
`;

const POST_VERT = `
void main() {
  gl_Position = vec4(position.xy, 0.0, 1.0);
}
`;

const POST_FRAG = `
precision highp float;
uniform sampler2D uBeauty;
uniform vec2 uRes;
uniform vec3 uPaper;
uniform vec3 uInk;
uniform vec2 uClear;

float b2(vec2 a) { a = floor(a); return fract(a.x * 0.5 + a.y * a.y * 0.75); }
float b4(vec2 a) { return b2(0.5 * a) * 0.25 + b2(a); }
float b8(vec2 a) { return b4(0.5 * a) * 0.25 + b2(a); }

void main() {
  vec2 sp = gl_FragCoord.xy / uRes;
  vec4 src = texture2D(uBeauty, sp);
  // Same bottom haze as the raymarcher, frozen (no weather, no time).
  float Lbg = 0.016 + 0.07 * (1.0 - sp.y)
            + 0.028 * sin(sp.x * 8.0 + 0.405 + sin(sp.y * 6.0 - 0.297) * 1.6);
  float L = mix(Lbg, src.r, src.g);

  float clearMask = (1.0 - smoothstep(uClear.x, uClear.x + 0.15, sp.x))
                  * (1.0 - smoothstep(uClear.y, uClear.y + 0.12, sp.y));
  L *= 1.0 - clearMask;

  float on = step(b8(gl_FragCoord.xy) + 0.001, clamp(L, 0.0, 1.0));
  gl_FragColor = vec4(mix(uPaper, uInk, on), 1.0);
}
`;

function pixelBlock() {
  const dpr = Math.min(Math.max(window.devicePixelRatio || 1, 1), 2.5);
  return Math.max(2, 1 / dpr);
}

function poseQuery() {
  const raw = new URLSearchParams(location.search).get("t");
  if (raw === null || raw === "") return null;
  const n = Number(raw);
  if (!Number.isFinite(n)) return null;
  return Math.min(1, Math.max(0, n));
}

function boneChain(bones, prefix) {
  const root = bones.find((b) => b.name.startsWith(prefix) && !(b.parent && b.parent.name && b.parent.name.startsWith(prefix)));
  const out = [];
  let bone = root;
  while (bone && bone.name.startsWith(prefix)) {
    if (!bone.name.includes("_end")) out.push(bone);
    bone = bone.children.find((c) => c.name && c.name.startsWith(prefix));
  }
  return out;
}

/* The clip never holds a closed mouth and rolled lobes through a wing beat,
   so the feed is parked and the wings are driven here. Cephalic quaternions
   are the curled-in pose from the start of the clip. Jaw and shape keys stay
   on the bind pose, which is the closed mouth. */
function buildGlide(mesh, gltf) {
  const bones = mesh.skeleton.bones;
  const bind = new Map(bones.map((b) => [b, b.quaternion.clone()]));
  const mixer = new THREE.AnimationMixer(gltf.scene);
  const clip = THREE.AnimationClip.findByName(gltf.animations, CLIP_NAME) || gltf.animations[0];
  const action = mixer.clipAction(clip);
  action.play();
  mixer.setTime(0);
  const rolled = [];
  for (let i = 0; i < bones.length; i++) {
    if (bones[i].name.startsWith("cephalic")) rolled.push([bones[i], bones[i].quaternion.clone()]);
  }
  for (let i = 0; i < bones.length; i++) bones[i].quaternion.copy(bind.get(bones[i]));
  for (let i = 0; i < rolled.length; i++) rolled[i][0].quaternion.copy(rolled[i][1]);
  const jaw = bones.find((b) => b.name === "jaw001_070");
  if (jaw) {
    const shut = new THREE.Quaternion().setFromAxisAngle(FLAP_AXIS, JAW_CLOSE);
    jaw.quaternion.copy(bind.get(jaw)).multiply(shut);
  }
  if (mesh.morphTargetInfluences) {
    for (let i = 0; i < mesh.morphTargetInfluences.length; i++) mesh.morphTargetInfluences[i] = 0;
  }
  mesh.geometry.morphAttributes = {};

  const wings = [
    { bones: boneChain(bones, "pectoralL"), chord: 0 },
    { bones: boneChain(bones, "pectoralR"), chord: 0 },
    { bones: boneChain(bones, "pectoral_bottomL"), chord: 1 },
    { bones: boneChain(bones, "pectoral_bottomR"), chord: 1 },
  ];
  const flap = new THREE.Quaternion();

  function pose(time) {
    for (let w = 0; w < wings.length; w++) {
      const chain = wings[w].bones;
      const chord = wings[w].chord;
      const last = Math.max(chain.length - 1, 1);
      for (let i = 0; i < chain.length; i++) {
        const u = i / last;
        const phase = time * RATE - u * SPAN_LAG - chord * CHORD_LAG;
        const ang = Math.sin(phase) * STROKE * u * u;
        flap.setFromAxisAngle(FLAP_AXIS, ang);
        chain[i].quaternion.copy(bind.get(chain[i])).multiply(flap);
      }
    }
  }

  return { pose };
}

function unionBounds(root, mesh, pose) {
  const box = new THREE.Box3();
  const v = new THREE.Vector3();
  const pos = mesh.geometry.getAttribute("position");
  for (let s = 0; s < 8; s++) {
    pose((s / 8) * CYCLE);
    root.updateMatrixWorld(true);
    for (let i = 0; i < pos.count; i++) {
      mesh.getVertexPosition(i, v);
      v.applyMatrix4(mesh.matrixWorld);
      box.expandByPoint(v);
    }
  }
  return box;
}

function frameCamera(camera, box, aspect, bottomReserve) {
  const center = box.getCenter(new THREE.Vector3());
  const dir = new THREE.Vector3(
    Math.sin(AZIMUTH) * Math.cos(ELEVATION),
    Math.sin(ELEVATION),
    Math.cos(AZIMUTH) * Math.cos(ELEVATION)
  ).normalize();
  const up = new THREE.Vector3(0, 1, 0);
  const right = new THREE.Vector3().crossVectors(up, dir);
  if (right.lengthSq() < 1e-8) right.set(1, 0, 0);
  right.normalize();
  const camUp = new THREE.Vector3().crossVectors(dir, right).normalize();

  const corners = [];
  const min = box.min;
  const max = box.max;
  for (let x = 0; x < 2; x++) {
    for (let y = 0; y < 2; y++) {
      for (let z = 0; z < 2; z++) {
        corners.push(new THREE.Vector3(
          x ? max.x : min.x,
          y ? max.y : min.y,
          z ? max.z : min.z
        ));
      }
    }
  }

  const fov = THREE.MathUtils.degToRad(FOV);
  const margin = aspect < 1 ? 0.06 : 0.08;
  const vFrac = Math.max(0.52, 1 - bottomReserve);
  const halfY = Math.tan(fov * 0.5) * (1 - margin) * vFrac;
  const halfX = Math.tan(fov * 0.5) * aspect * (1 - margin);
  let dist = 0.5;
  for (let i = 0; i < corners.length; i++) {
    const p = corners[i].clone().sub(center);
    const z = p.dot(dir);
    const x = p.dot(right);
    const y = p.dot(camUp);
    // Camera sits at target + dir * D, so a point with +z (toward the camera) needs more distance.
    const need = Math.max(Math.abs(x) / halfX, Math.abs(y) / halfY) + z;
    if (need > dist) dist = need;
  }
  dist *= distScale(aspect);

  const target = center.clone();
  if (bottomReserve > 0) {
    const visibleH = 2 * dist * Math.tan(fov * 0.5);
    const shift = visibleH * bottomReserve * 0.5;
    target.addScaledVector(camUp, -shift);
  }

  camera.fov = FOV;
  camera.aspect = aspect;
  camera.position.copy(target).addScaledVector(dir, dist);
  camera.near = Math.max(0.05, dist / 80);
  camera.far = dist + box.getSize(new THREE.Vector3()).length() * 4;
  camera.lookAt(target);
  camera.updateProjectionMatrix();
}

async function main() {
  const stage = document.getElementById("stage");
  const canvas = document.getElementById("gl");
  const heading = document.getElementById("heading");
  const status = document.getElementById("status");

  let renderer;
  try {
    renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: false,
      alpha: false,
      powerPreference: "high-performance",
    });
  } catch (err) {
    status.textContent = "WebGL stöds inte i den här webbläsaren.";
    return;
  }
  renderer.setPixelRatio(1);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.NoToneMapping;
  renderer.setClearColor(0x000000, 0);

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(FOV, 1, 0.1, 100);

  const beauty = new THREE.WebGLRenderTarget(2, 2, {
    minFilter: THREE.NearestFilter,
    magFilter: THREE.NearestFilter,
    depthBuffer: true,
  });
  beauty.texture.colorSpace = THREE.LinearSRGBColorSpace;

  const shade = new THREE.ShaderMaterial({
    uniforms: { uKey: { value: KEY } },
    vertexShader: VERT,
    fragmentShader: FRAG,
    side: THREE.DoubleSide,
  });

  const postUniforms = {
    uBeauty: { value: beauty.texture },
    uRes: { value: new THREE.Vector2(2, 2) },
    uPaper: { value: PAPER },
    uInk: { value: INK },
    uClear: { value: new THREE.Vector2(-1, -1) },
  };
  const postMat = new THREE.ShaderMaterial({
    uniforms: postUniforms,
    vertexShader: POST_VERT,
    fragmentShader: POST_FRAG,
    depthTest: false,
    depthWrite: false,
  });
  const postScene = new THREE.Scene();
  postScene.add(new THREE.Mesh(new THREE.PlaneGeometry(2, 2), postMat));
  const postCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);

  let gltf;
  try {
    gltf = await new GLTFLoader().loadAsync(new URL("./manta-ray-feeding.glb", import.meta.url).href);
  } catch (err) {
    status.textContent = "Modellen kunde inte laddas.";
    return;
  }

  let mesh = null;
  gltf.scene.traverse((obj) => {
    if (obj.isSkinnedMesh && mesh === null) mesh = obj;
  });
  if (!mesh) {
    status.textContent = "Modellen saknar ett skinnat mesh.";
    return;
  }

  const previous = mesh.material;
  mesh.material = shade;
  mesh.frustumCulled = false;
  if (previous) {
    const maps = ["map", "normalMap", "roughnessMap", "metalnessMap", "aoMap", "emissiveMap"];
    for (let i = 0; i < maps.length; i++) {
      if (previous[maps[i]]) previous[maps[i]].dispose();
    }
    previous.dispose();
  }
  scene.add(gltf.scene);

  const glide = buildGlide(mesh, gltf);
  const bounds = unionBounds(gltf.scene, mesh, glide.pose);

  const reduced = window.matchMedia ? window.matchMedia("(prefers-reduced-motion: reduce)") : null;
  const queryPose = poseQuery();
  const reducedOn = !!(reduced && reduced.matches);
  const holdStill = queryPose !== null || reducedOn;
  let wingTime = 0;
  if (queryPose !== null) wingTime = queryPose * CYCLE;
  else if (reducedOn) wingTime = STILL_UNIT * CYCLE;

  function seek(unit) {
    wingTime = Math.min(1, Math.max(0, unit)) * CYCLE;
    glide.pose(wingTime);
  }

  glide.pose(wingTime);

  let clearTo = new THREE.Vector2(-1, -1);
  function measureClear() {
    const s = stage.getBoundingClientRect();
    if (!s.width || !s.height) {
      clearTo.set(-1, -1);
      return;
    }
    const h = heading.getBoundingClientRect();
    clearTo.set((h.right - s.left + 16) / s.width, (s.bottom - h.top + 16) / s.height);
  }

  function bottomReserve() {
    const s = stage.getBoundingClientRect();
    if (!s.width || !s.height) return 0;
    if (s.width / s.height >= 1) return 0;
    const h = heading.getBoundingClientRect();
    return Math.min(0.42, Math.max(0, (s.bottom - h.top + 18) / s.height));
  }

  let bw = 0;
  let bh = 0;
  function resize() {
    const block = pixelBlock();
    const w = Math.max(1, Math.floor(stage.clientWidth / block));
    const h = Math.max(1, Math.floor(stage.clientHeight / block));
    const aspect = w / Math.max(h, 1);
    frameCamera(camera, bounds, aspect, bottomReserve());
    if (w === bw && h === bh) return false;
    bw = w;
    bh = h;
    renderer.setSize(w, h, false);
    canvas.style.width = (w * block) + "px";
    canvas.style.height = (h * block) + "px";
    beauty.setSize(w, h);
    postUniforms.uRes.value.set(w, h);
    return true;
  }

  function render() {
    glide.pose(wingTime);
    postUniforms.uClear.value.copy(clearTo);
    renderer.setRenderTarget(beauty);
    renderer.clear();
    renderer.render(scene, camera);
    renderer.setRenderTarget(null);
    renderer.render(postScene, postCam);
  }

  let raf = 0;
  let lastTick = 0;
  function stop() {
    cancelAnimationFrame(raf);
    raf = 0;
  }
  function tick(now) {
    const dt = lastTick ? Math.min(0.05, (now - lastTick) / 1000) : 0;
    lastTick = now;
    wingTime += dt;
    render();
    raf = requestAnimationFrame(tick);
  }
  function start() {
    stop();
    lastTick = 0;
    if (holdStill || document.visibilityState === "hidden") {
      if (holdStill) render();
      return;
    }
    raf = requestAnimationFrame(tick);
  }

  window.__mantaSeek = (unit) => {
    seek(unit);
    measureClear();
    resize();
    render();
  };

  document.addEventListener("visibilitychange", () => {
    if (holdStill) return;
    if (document.visibilityState === "hidden") stop();
    else start();
  });

  new ResizeObserver(() => {
    measureClear();
    const changed = resize();
    if (changed || !raf) render();
  }).observe(stage);

  if (document.fonts && document.fonts.ready) {
    document.fonts.ready.then(() => {
      measureClear();
      resize();
      render();
    });
  }

  status.hidden = true;
  stage.dataset.ready = "1";
  measureClear();
  resize();
  render();
  start();
}

main();
