import './style.css';
import * as THREE from 'three';
import { DEFAULT_TERRAIN, createHeightSampler, createHeightfieldGeometry } from './noise.js';
import {
  terrainVertexShader, terrainFragmentShader,
  skyVertexShader, skyFragmentShader,
  waterVertexShader, waterFragmentShader,
} from './shaders.js';
import { FlyController } from './controls.js';

const $ = (selector) => document.querySelector(selector);
const $$ = (selector) => [...document.querySelectorAll(selector)];
const clamp = THREE.MathUtils.clamp;
const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

const viewport = $('#viewport');
const loading = $('#loading');
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(55, innerWidth / innerHeight, 0.2, 1400);
const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(devicePixelRatio, 1.75));
renderer.setSize(innerWidth, innerHeight);
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.0;
viewport.prepend(renderer.domElement);
renderer.domElement.setAttribute('aria-label', '程序化地形三维视图，可拖动环视');
renderer.domElement.setAttribute('role', 'img');

const sharedUniforms = {
  uSunDirection: { value: new THREE.Vector3(0.4, 0.8, 0.2).normalize() },
  uSunColor: { value: new THREE.Color('#fff0d6') },
  uFogColor: { value: new THREE.Color('#b8c8c3') },
  uFogNear: { value: 95 },
  uFogFar: { value: 420 },
};
const terrainUniforms = {
  ...sharedUniforms,
  uAmbientColor: { value: new THREE.Color('#536963') },
  uSeaLevel: { value: DEFAULT_TERRAIN.seaLevel },
  uSnowLine: { value: DEFAULT_TERRAIN.snowLine },
};
const terrainMaterial = new THREE.ShaderMaterial({
  uniforms: terrainUniforms,
  vertexShader: terrainVertexShader,
  fragmentShader: terrainFragmentShader,
});
const skyMaterial = new THREE.ShaderMaterial({
  uniforms: {
    uSunDirection: sharedUniforms.uSunDirection,
    uHorizonColor: sharedUniforms.uFogColor,
    uZenithColor: { value: new THREE.Color('#668fa5') },
    uDayFactor: { value: 1 },
  },
  vertexShader: skyVertexShader,
  fragmentShader: skyFragmentShader,
  side: THREE.BackSide,
  depthWrite: false,
});
const sky = new THREE.Mesh(new THREE.SphereGeometry(850, 40, 24), skyMaterial);
sky.renderOrder = -1;
scene.add(sky);

const waterMaterial = new THREE.ShaderMaterial({
  uniforms: {
    ...sharedUniforms,
    uZenithColor: skyMaterial.uniforms.uZenithColor,
    uDayFactor: skyMaterial.uniforms.uDayFactor,
    uTime: { value: 0 },
    uWaveStrength: { value: 0.8 },
  },
  vertexShader: waterVertexShader,
  fragmentShader: waterFragmentShader,
  transparent: true,
  depthWrite: false,
  side: THREE.DoubleSide,
});
const water = new THREE.Mesh(new THREE.PlaneGeometry(1100, 1100, 128, 128).rotateX(-Math.PI / 2), waterMaterial);
water.renderOrder = 2;
scene.add(water);

let terrain = null;
let sampler = createHeightSampler(DEFAULT_TERRAIN);
let terrainStats = { triangles: 0, minimum: 0, maximum: 0, vertices: 0 };
let dayTime = 9.5;
let dayCycle = !reducedMotion;
let waterTime = 0;
let animationPaused = false;
let toastTimer = 0;

const controls = new FlyController(camera, renderer.domElement, sampler.heightAt, (locked) => {
  $('#lock-button').innerHTML = locked ? '退出漫游 <span>Esc</span>' : '进入漫游 <span>F</span>';
  $('#lock-hint').textContent = locked ? 'WASD 移动 · Q / E 升降 · Shift 加速 · Esc 释放鼠标' : '拖动画面环视 · 点击“进入漫游”锁定鼠标';
  $('#lock-hint').classList.toggle('locked', locked);
});

function toast(message) {
  const element = $('#toast');
  element.textContent = message;
  element.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => element.classList.remove('show'), 2200);
}

function readTerrainParams() {
  return {
    seed: clamp(Math.floor(Number($('#seed').value) || 0), 0, 4294967295),
    resolution: Number($('#resolution').value),
    worldSize: DEFAULT_TERRAIN.worldSize,
    amplitude: Number($('#amplitude').value),
    noiseScale: Number($('#noise-scale').value),
    octaves: Number($('#octaves').value),
    persistence: DEFAULT_TERRAIN.persistence,
    seaLevel: Number($('#sea-level').value),
    snowLine: Number($('#snow-line').value),
  };
}

function setPreset(name, notify = true) {
  const presets = {
    overview: { position: [112, 78, 145], target: [0, 12, 0] },
    valley: { position: [46, sampler.heightAt(46, 84) + 8, 84], target: [0, 12, 0] },
    coast: { position: [-132, sampler.heightAt(-132, 90) + 18, 90], target: [-48, 1, 0] },
  };
  const preset = presets[name] || presets.overview;
  controls.setPose(preset.position, preset.target);
  $$('[data-preset]').forEach((button) => button.classList.toggle('active', button.dataset.preset === name));
  if (notify) toast(`已切换至${$(`[data-preset="${name}"]`).textContent}`);
}

function regenerate(notify = true) {
  $('#regenerate').disabled = true;
  const params = readTerrainParams();
  sampler = createHeightSampler(params);
  const result = createHeightfieldGeometry(THREE, sampler);
  if (terrain) {
    scene.remove(terrain);
    terrain.geometry.dispose();
  }
  terrain = new THREE.Mesh(result.geometry, terrainMaterial);
  terrain.name = 'Seeded fractal heightfield';
  scene.add(terrain);
  terrainStats = result;
  controls.setHeightSampler(sampler.heightAt);
  terrainUniforms.uSeaLevel.value = params.seaLevel;
  terrainUniforms.uSnowLine.value = params.snowLine;
  water.position.y = params.seaLevel;
  $('#seed').value = params.seed;
  $('#seed-status').textContent = `SEED ${params.seed}`;
  $('#triangle-count').textContent = result.triangles.toLocaleString('zh-CN');
  $('#regenerate').disabled = false;
  renderer.render(scene, camera);
  if (notify) toast(`种子 ${params.seed} · ${result.vertices.toLocaleString('zh-CN')} 个顶点已生成`);
}

const daySky = new THREE.Color('#9db7b6');
const nightSky = new THREE.Color('#101c2a');
const dawnSky = new THREE.Color('#c99064');
const dayZenith = new THREE.Color('#426e8c');
const nightZenith = new THREE.Color('#07111f');
const warmSun = new THREE.Color('#ffd09a');
const noonSun = new THREE.Color('#fff3df');
const moonLight = new THREE.Color('#7e9fc9');

function smoothstep(minimum, maximum, value) {
  const x = clamp((value - minimum) / (maximum - minimum), 0, 1);
  return x * x * (3 - 2 * x);
}

function updateEnvironment() {
  const angle = ((dayTime - 6) / 12) * Math.PI;
  const elevation = Math.sin(angle);
  const direction = new THREE.Vector3(Math.cos(angle), elevation, -0.38).normalize();
  const dayFactor = smoothstep(-0.12, 0.22, elevation);
  const goldenHour = 1 - smoothstep(0.05, 0.65, Math.abs(elevation));
  const fogColor = nightSky.clone().lerp(daySky, dayFactor).lerp(dawnSky, goldenHour * dayFactor * 0.34);
  sharedUniforms.uFogColor.value.copy(fogColor);
  skyMaterial.uniforms.uZenithColor.value.copy(nightZenith).lerp(dayZenith, dayFactor);
  skyMaterial.uniforms.uDayFactor.value = dayFactor;
  sharedUniforms.uFogNear.value = 110;
  sharedUniforms.uFogFar.value = Number($('#fog-density').value);
  renderer.setClearColor(fogColor);

  if (elevation > -0.06) {
    sharedUniforms.uSunDirection.value.copy(direction);
    sharedUniforms.uSunColor.value.copy(warmSun).lerp(noonSun, smoothstep(0.05, 0.75, elevation)).multiplyScalar(0.25 + dayFactor * 0.75);
  } else {
    sharedUniforms.uSunDirection.value.copy(direction).negate();
    sharedUniforms.uSunColor.value.copy(moonLight).multiplyScalar(0.18);
  }
  terrainUniforms.uAmbientColor.value.set('#8fa59d').multiplyScalar(0.12 + dayFactor * 0.58);
}

function updateOutputs() {
  $('#resolution-output').value = `${$('#resolution').value} × ${$('#resolution').value}`;
  $('#amplitude-output').value = `${$('#amplitude').value} m`;
  $('#noise-scale-output').value = $('#noise-scale').value;
  $('#octaves-output').value = `${$('#octaves').value} octaves`;
  $('#snow-line-output').value = `${$('#snow-line').value} m`;
  $('#sea-level-output').value = `${$('#sea-level').value} m`;
  $('#wave-strength-output').value = Number($('#wave-strength').value).toFixed(1);
  $('#fog-density-output').value = `${$('#fog-density').value} m`;
  $('#fly-speed-output').value = `${$('#fly-speed').value} m/s`;
  $('#day-time-output').value = `${dayTime.toFixed(1)} h`;
  const hours = Math.floor(dayTime) % 24;
  const minutes = Math.floor((dayTime - Math.floor(dayTime)) * 60);
  $('#time-display').textContent = `${String(hours).padStart(2, '0')}:${String(minutes).padStart(2, '0')}`;
}

function setDayTime(value) {
  dayTime = ((Number(value) % 24) + 24) % 24;
  $('#day-time').value = dayTime;
  updateOutputs();
  updateEnvironment();
}

function bindUI() {
  $$('input, select').forEach((input) => input.addEventListener('input', updateOutputs));
  ['amplitude', 'noise-scale', 'octaves'].forEach((id) => {
    $(`#${id}`).addEventListener('change', () => regenerate(false));
  });
  $('#resolution').addEventListener('change', () => regenerate());
  $('#regenerate').addEventListener('click', () => regenerate());
  $('#random-seed').addEventListener('click', () => {
    const values = new Uint32Array(1);
    crypto.getRandomValues(values);
    $('#seed').value = values[0];
    regenerate();
  });
  $('#snow-line').addEventListener('input', () => { terrainUniforms.uSnowLine.value = Number($('#snow-line').value); });
  $('#sea-level').addEventListener('input', () => {
    const value = Number($('#sea-level').value);
    terrainUniforms.uSeaLevel.value = value;
    water.position.y = value;
  });
  $('#wave-strength').addEventListener('input', () => { waterMaterial.uniforms.uWaveStrength.value = Number($('#wave-strength').value); });
  $('#water-enabled').addEventListener('change', (event) => { water.visible = event.target.checked; });
  $('#wireframe').addEventListener('change', (event) => {
    terrainMaterial.wireframe = event.target.checked;
    water.visible = $('#water-enabled').checked && !event.target.checked;
    toast(event.target.checked ? '线框模式：显示高度场三角形拓扑' : '已恢复高度与坡度着色');
  });
  $('#day-time').addEventListener('input', (event) => setDayTime(event.target.value));
  $('#day-cycle').checked = dayCycle;
  $('#day-cycle').addEventListener('change', (event) => { dayCycle = event.target.checked; });
  $('#fog-density').addEventListener('input', updateEnvironment);
  $('#fly-speed').addEventListener('input', () => { controls.speed = Number($('#fly-speed').value); });
  $('#lock-button').addEventListener('click', () => controls.requestLock());
  $('#reset-view').addEventListener('click', () => {
    controls.speed = 22;
    $('#fly-speed').value = 22;
    updateOutputs();
    setPreset('overview');
  });
  $$('[data-preset]').forEach((button) => button.addEventListener('click', () => setPreset(button.dataset.preset)));
  $('#restore-defaults').addEventListener('click', () => {
    const values = {
      seed: DEFAULT_TERRAIN.seed, resolution: DEFAULT_TERRAIN.resolution, amplitude: DEFAULT_TERRAIN.amplitude,
      'noise-scale': DEFAULT_TERRAIN.noiseScale, octaves: DEFAULT_TERRAIN.octaves,
      'snow-line': DEFAULT_TERRAIN.snowLine, 'sea-level': DEFAULT_TERRAIN.seaLevel,
      'wave-strength': 0.8, 'fog-density': 420, 'fly-speed': 22,
    };
    Object.entries(values).forEach(([id, value]) => { $(`#${id}`).value = value; });
    $('#wireframe').checked = false;
    $('#water-enabled').checked = true;
    terrainMaterial.wireframe = false;
    water.visible = true;
    waterMaterial.uniforms.uWaveStrength.value = 0.8;
    controls.speed = 22;
    setDayTime(9.5);
    regenerate(false);
    setPreset('overview', false);
    updateOutputs();
    toast('已恢复默认地形与环境');
  });

  $$('[data-tab]').forEach((button) => button.addEventListener('click', () => {
    $$('[data-tab]').forEach((tab) => {
      const active = tab === button;
      tab.classList.toggle('active', active);
      tab.setAttribute('aria-selected', String(active));
    });
    $$('.tab-panel').forEach((panel) => {
      const active = panel.id === `panel-${button.dataset.tab}`;
      panel.hidden = !active;
      panel.classList.toggle('active', active);
    });
  }));

  const help = $('#help-dialog');
  $('#help-button').addEventListener('click', () => help.showModal());
  $('#help-close').addEventListener('click', () => help.close());
  help.addEventListener('click', (event) => {
    const rect = help.getBoundingClientRect();
    if (event.clientX < rect.left || event.clientX > rect.right || event.clientY < rect.top || event.clientY > rect.bottom) help.close();
  });
  $('#capture-button').addEventListener('click', () => {
    renderer.render(scene, camera);
    renderer.domElement.toBlob((blob) => {
      if (!blob) return toast('画面保存失败，请重试');
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = `terra-${readTerrainParams().seed}.png`;
      link.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      toast('当前画面已保存为 PNG');
    }, 'image/png');
  });

  const panel = $('#control-panel');
  function setPanel(open) {
    panel.classList.toggle('open', open);
    $('#panel-toggle').setAttribute('aria-expanded', String(open));
  }
  $('#panel-toggle').addEventListener('click', () => setPanel(!panel.classList.contains('open')));
  $('#panel-close').addEventListener('click', () => setPanel(false));

  window.addEventListener('keydown', (event) => {
    if (event.target instanceof HTMLInputElement || event.target instanceof HTMLSelectElement || help.open) return;
    if (event.code === 'KeyF') controls.requestLock();
    if (event.code === 'KeyR') setPreset('overview');
    if (event.code === 'Digit1') { $('#wireframe').checked = false; terrainMaterial.wireframe = false; water.visible = $('#water-enabled').checked; }
    if (event.code === 'Digit2') { $('#wireframe').checked = true; terrainMaterial.wireframe = true; water.visible = false; }
    if (event.code === 'Digit3') { $('#water-enabled').checked = !water.visible; water.visible = $('#water-enabled').checked; }
  });

  $$('[data-key]').forEach((button) => {
    button.addEventListener('pointerdown', (event) => {
      event.preventDefault();
      button.setPointerCapture(event.pointerId);
      controls.setMovement(button.dataset.key, true);
    });
    ['pointerup', 'pointercancel', 'lostpointercapture'].forEach((type) => button.addEventListener(type, () => controls.setMovement(button.dataset.key, false)));
  });
}

window.addEventListener('resize', () => {
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(innerWidth, innerHeight);
});

bindUI();
regenerate(false);
setPreset('overview', false);
setDayTime(dayTime);
updateOutputs();

let previousTime = performance.now();
let fpsStart = previousTime;
let frames = 0;
let telemetryStart = previousTime;

function renderFrame(now) {
  const delta = Math.min((now - previousTime) / 1000, 0.05);
  previousTime = now;
  if (!animationPaused) {
    if (!reducedMotion) waterTime += delta;
    if (dayCycle) {
      dayTime = (dayTime + delta * 0.08) % 24;
      if (now - telemetryStart > 120) {
        $('#day-time').value = dayTime;
        updateOutputs();
      }
    }
  }
  controls.update(delta);
  updateEnvironment();
  waterMaterial.uniforms.uTime.value = waterTime;
  sky.position.copy(camera.position);
  renderer.render(scene, camera);
  frames += 1;
  if (now - fpsStart >= 700) {
    $('#fps').textContent = Math.round(frames * 1000 / (now - fpsStart));
    frames = 0;
    fpsStart = now;
  }
  if (now - telemetryStart >= 120) {
    $('#coord-x').textContent = camera.position.x.toFixed(1);
    $('#coord-y').textContent = camera.position.y.toFixed(1);
    $('#coord-z').textContent = camera.position.z.toFixed(1);
    telemetryStart = now;
  }
}
renderer.setAnimationLoop(renderFrame);
renderer.render(scene, camera);
loading.classList.add('done');
setTimeout(() => { loading.hidden = true; }, 300);
window.__SCENE_READY__ = true;

// A small, documented inspection surface for automated checks and viva demonstrations.
window.__TERRA__ = {
  regenerate,
  setDayTime,
  setPreset,
  sampleHeight: (x, z) => sampler.heightAt(x, z),
  getStats: () => ({ triangles: terrainStats.triangles, vertices: terrainStats.vertices, minimum: terrainStats.minimum, maximum: terrainStats.maximum, seed: sampler.params.seed, dayTime, camera: camera.position.toArray(), wireframe: terrainMaterial.wireframe, waterVisible: water.visible }),
};
window.__seek = (time) => {
  animationPaused = true;
  waterTime = Math.max(0, Number(time) || 0);
  waterMaterial.uniforms.uTime.value = waterTime;
  renderer.render(scene, camera);
};
window.__play = () => { animationPaused = false; previousTime = performance.now(); };
