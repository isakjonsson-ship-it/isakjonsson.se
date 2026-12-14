/* Skinned Sketchfab manta, lit and dithered like experiments/bayer-manta-ray.
   The beauty pass is luminance only. A fullscreen pass thresholds it with the
   same 8x8 Bayer matrix, one cell per framebuffer pixel, two CSS pixels per cell.
   Camera is fixed. Only the clip moves. */
import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";

const CLIP_NAME = "manta_ray_armature|ArmatureAction";
const PAPER = new THREE.Vector3(0x17 / 255, 0x18 / 255, 0x1a / 255);
const INK = new THREE.Vector3(0xef / 255, 0xe9 / 255, 0xdc / 255);

/* Sketchfab wrapped the armature in a 0.01 unit node and a scale-100 node.
   Those cancel for the mesh, but the shape-key deltas were left in the
   scale-100 space. 0.01 puts them back next to the vertices. */
const MORPH_SCALE = 0.01;

/* Same key as the raymarcher: above, behind, a little to one side.
   +Z is the head, +Y is up. Elevation is a little steeper than the
   raymarcher's 0.78 so the dorsal surface still reads when a wing drops. */
const KEY = new THREE.Vector3(-0.24, 0.5, -0.82).normalize();
const AZIMUTH = -0.95;
const ELEVATION = 0.86;
const FOV = 38;
/* The posed bounds are a loose box around a flat animal. Pull in so the
   ray fills the frame the way the raymarcher does, without clipping the
   union of the flap. */
function distScale(aspect) {
  return aspect < 1 ? 0.64 : 0.84;
}
/* Wings nearest level, partway into the feed. Used for reduced motion. */
const STILL_POSE = 6;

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

/* Shape-key deltas are applied on the CPU. The glTF stores them for a
   sampler2DArray path that this page does not use, so the skinned shader
   only sees the baked position and normal of the current frame. */
function scaleMorphPositions(geometry) {
  const attrs = geometry.morphAttributes.position || [];
  for (let k = 0; k < attrs.length; k++) {
    const arr = attrs[k].array;
    for (let i = 0; i < arr.length; i++) arr[i] *= MORPH_SCALE;
  }
}

function takeMorphs(geometry) {
  const srcPos = geometry.morphAttributes.position || [];
  const srcNrm = geometry.morphAttributes.normal || [];
  const positions = srcPos.map((attr) => Float32Array.from(attr.array));
  const normals = srcNrm.map((attr) => Float32Array.from(attr.array));
  const basePos = Float32Array.from(geometry.attributes.position.array);
  const baseNrm = Float32Array.from(geometry.attributes.normal.array);
  geometry.morphAttributes = {};
  geometry.morphTargetsRelative = false;
  geometry.attributes.position.setUsage(THREE.DynamicDrawUsage);
  geometry.attributes.normal.setUsage(THREE.DynamicDrawUsage);
  return { positions, normals, basePos, baseNrm };
}

function applyMorphs(mesh, morph) {
  const pos = mesh.geometry.attributes.position.array;
  const nrm = mesh.geometry.attributes.normal.array;
  pos.set(morph.basePos);
  nrm.set(morph.baseNrm);
  const weights = mesh.morphTargetInfluences;
  if (weights) {
    for (let k = 0; k < morph.positions.length; k++) {
      const w = weights[k];
      if (!w) continue;
      const mp = morph.positions[k];
      const mn = morph.normals[k];
      for (let i = 0; i < pos.length; i++) pos[i] += mp[i] * w;
      if (mn) for (let i = 0; i < nrm.length; i++) nrm[i] += mn[i] * w;
    }
  }
  mesh.geometry.attributes.position.needsUpdate = true;
  mesh.geometry.attributes.normal.needsUpdate = true;
}

function unionBounds(root, mesh, mixer, times) {
  const box = new THREE.Box3();
  const v = new THREE.Vector3();
  const pos = mesh.geometry.getAttribute("position");
  for (let s = 0; s < times.length; s++) {
    mixer.setTime(times[s]);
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

  scaleMorphPositions(mesh.geometry);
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

  const clip = THREE.AnimationClip.findByName(gltf.animations, CLIP_NAME) || gltf.animations[0];
  const mixer = new THREE.AnimationMixer(gltf.scene);
  const action = mixer.clipAction(clip);
  action.setLoop(THREE.LoopRepeat, Infinity);
  action.play();

  const samples = [];
  for (let i = 0; i < 8; i++) samples.push((clip.duration * i) / 8);
  const bounds = unionBounds(gltf.scene, mesh, mixer, samples);
  const morph = takeMorphs(mesh.geometry);

  const reduced = window.matchMedia ? window.matchMedia("(prefers-reduced-motion: reduce)") : null;
  const queryPose = poseQuery();
  const holdStill = queryPose !== null || (reduced && reduced.matches);
  const stillTime = queryPose !== null ? queryPose * clip.duration : STILL_POSE;

  function seek(time) {
    action.paused = false;
    mixer.setTime(time);
    action.paused = true;
    applyMorphs(mesh, morph);
  }

  if (holdStill) seek(stillTime);
  else {
    action.paused = false;
    mixer.setTime(0);
  }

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
    applyMorphs(mesh, morph);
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
    mixer.update(dt);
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
    const u = Math.min(1, Math.max(0, unit));
    seek(u * clip.duration);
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
