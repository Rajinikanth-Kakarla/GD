import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';

function detectSoftwareGl(renderer: THREE.WebGLRenderer): boolean {
  try {
    const gl = renderer.getContext();
    const debugInfo = gl.getExtension('WEBGL_debug_renderer_info');
    if (!debugInfo) return false;
    const rendererStr = String(gl.getParameter(debugInfo.UNMASKED_RENDERER_WEBGL) || '');
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(rendererStr);
  } catch {
    return false;
  }
}

function createAfterDrawScheduler(gl: WebGLRenderingContext | WebGL2RenderingContext) {
  const isWebGL2 = typeof WebGL2RenderingContext !== 'undefined' && gl instanceof WebGL2RenderingContext;
  let cancelled = false;
  let rafId = 0;
  let timerId = 0;

  const schedule = (fn: () => void) => {
    if (cancelled) return;
    if (isWebGL2 && typeof gl.fenceSync === 'function') {
      const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      gl.flush();
      const poll = () => {
        if (cancelled) {
          if (sync) gl.deleteSync(sync);
          return;
        }
        if (!sync) {
          timerId = window.setTimeout(fn, 80);
          return;
        }
        const status = gl.clientWaitSync(sync, 0, 0);
        if (status === gl.ALREADY_SIGNALED || status === gl.CONDITION_SATISFIED || status === gl.WAIT_FAILED) {
          gl.deleteSync(sync);
          timerId = window.setTimeout(fn, 60);
        } else {
          timerId = window.setTimeout(poll, 16);
        }
      };
      timerId = window.setTimeout(poll, 16);
    } else {
      rafId = window.requestAnimationFrame(fn);
    }
  };

  const cancel = () => {
    cancelled = true;
    if (rafId) window.cancelAnimationFrame(rafId);
    if (timerId) window.clearTimeout(timerId);
  };

  return { schedule, cancel };
}

/**
 * Evaluates the sculpted aerodynamic Garuda wing-ridge manifold height & sweep.
 * u in [-1, 1] runs wingtip-to-wingtip; v in [-1, 1] runs trailing-to-leading edge.
 */
function sampleWingPoint(
  u: number,
  v: number,
  t: number,
  px: number,
  py: number,
  out: THREE.Vector3,
): number {
  const au = Math.abs(u);
  const halfSpan = 8.4;

  // Swept chevron planform matching the Garuda geometric V-wing mark
  const sweepZ = au * au * 2.65 + au * 1.15;
  const chordScale = THREE.MathUtils.lerp(2.75, 0.72, Math.pow(au, 1.35));
  const x = u * halfSpan;
  const z = v * chordScale + sweepZ - 1.55;

  // Gull-wing dihedral arch with crisp central V-notch crease & drooping wingtips
  const dihedral = Math.pow(au, 0.88) * 1.95 - Math.pow(au, 3.2) * 2.15;
  const notch = Math.exp(-au * au * 26.0) * -0.58;

  // Sculpted airfoil ridge camber along chord (v)
  const camber = Math.exp(-Math.pow(v + 0.12, 2) * 3.4) * (0.92 - au * 0.42);
  const leadingCrease = Math.exp(-Math.pow(v - 0.62, 2) * 14.0) * (0.34 - au * 0.12);

  // Traveling harmonic aero-waves radiating outward from the central V-notch
  const wave1 = Math.sin(au * 6.4 - t * 1.15 + v * 1.4) * 0.18 * (0.35 + au * 0.65);
  const wave2 = Math.cos(u * 3.8 + t * 0.72 - v * 2.9) * 0.085;
  const featherRipple = Math.sin(au * 18.0 - v * 3.5 + t * 0.5) * 0.03 * Math.exp(-Math.pow(v + 0.4, 2) * 2.8);

  // Smooth interactive pointer wake localized in manifold space
  const dx = x - px * 6.4;
  const dz = z - (-py * 2.8);
  const distSq = dx * dx + dz * dz;
  const wake = Math.exp(-distSq * 0.22) * (0.42 + 0.14 * Math.sin(Math.sqrt(distSq) * 3.4 - t * 3.2));

  const y = dihedral + notch + camber + leadingCrease + wave1 + wave2 + featherRipple + wake;
  out.set(x, y, z);

  // Return normalized ridge intensity [0,1] for metallic luminance shading
  const ridgeHighlight =
    Math.exp(-Math.pow(v - 0.55, 2) * 10.0) * 0.55 +
    Math.exp(-au * au * 14.0) * 0.35 +
    Math.max(0, wake * 0.85);
  return Math.min(1, Math.max(0, ridgeHighlight));
}

export function HeroScene3D() {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const [fallbackActive, setFallbackActive] = useState(false);

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: true,
        alpha: true,
        powerPreference: 'high-performance',
      });
    } catch {
      setFallbackActive(true);
      return;
    }

    const isSoftwareGl = detectSoftwareGl(renderer);
    if (isSoftwareGl) {
      renderer.setPixelRatio(1);
    } else {
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    }

    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.18;
    renderer.setClearColor(0x080809, 0);
    renderer.domElement.style.display = 'block';
    renderer.domElement.style.width = '100%';
    renderer.domElement.style.height = '100%';
    renderer.domElement.setAttribute('aria-hidden', 'true');
    container.appendChild(renderer.domElement);

    const width = Math.max(1, container.clientWidth);
    const height = Math.max(1, container.clientHeight);
    renderer.setSize(width, height, false);

    const scene = new THREE.Scene();
    scene.fog = new THREE.FogExp2(0x080809, 0.052);

    // Metallic studio reflections for monochrome titanium finish
    const pmrem = new THREE.PMREMGenerator(renderer);
    const envTarget = pmrem.fromScene(new RoomEnvironment(), 0.04);
    scene.environment = envTarget.texture;
    pmrem.dispose();

    const aspect = width / height;
    const camera = new THREE.PerspectiveCamera(40, aspect, 0.1, 100);
    const getCameraBase = (a: number) =>
      a < 0.85
        ? { y: 4.5, z: 19.5, lookY: -0.65 }
        : a < 1.2
          ? { y: 4.3, z: 14.5, lookY: -0.55 }
          : { y: 4.1, z: 11.2, lookY: -0.55 };

    let camBase = getCameraBase(aspect);
    camera.position.set(0, camBase.y, camBase.z);
    camera.lookAt(0, camBase.lookY, 0);

    // High-contrast monochrome studio lighting rig
    const keyLight = new THREE.DirectionalLight(0xffffff, 3.1);
    keyLight.position.set(6, 10, 7);
    scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight(0xf4f4f5, 2.8);
    rimLight.position.set(-8, 6, -9);
    scene.add(rimLight);

    const fillLight = new THREE.HemisphereLight(0xb4b4bc, 0x09090b, 0.95);
    scene.add(fillLight);

    const wingGroup = new THREE.Group();
    wingGroup.rotation.x = 0.16;
    wingGroup.position.set(0, -1.75, 0);
    scene.add(wingGroup);

    // Geometry resolution scaled appropriately for software WebGL vs GPU
    const segU = isSoftwareGl ? 68 : 108;
    const segV = isSoftwareGl ? 32 : 52;
    const vertCount = (segU + 1) * (segV + 1);

    const skinPositions = new Float32Array(vertCount * 3);
    const skinColors = new Float32Array(vertCount * 3);
    const skinIndices: number[] = [];

    for (let j = 0; j < segV; j++) {
      for (let i = 0; i < segU; i++) {
        const a = j * (segU + 1) + i;
        const b = a + 1;
        const c = a + (segU + 1);
        const d = c + 1;
        skinIndices.push(a, c, b, b, c, d);
      }
    }

    const skinGeo = new THREE.BufferGeometry();
    const skinPosAttr = new THREE.BufferAttribute(skinPositions, 3);
    skinPosAttr.setUsage(THREE.DynamicDrawUsage);
    const skinColorAttr = new THREE.BufferAttribute(skinColors, 3);
    skinColorAttr.setUsage(THREE.DynamicDrawUsage);
    skinGeo.setAttribute('position', skinPosAttr);
    skinGeo.setAttribute('color', skinColorAttr);
    skinGeo.setIndex(skinIndices);

    const skinMat = new THREE.MeshPhysicalMaterial({
      color: 0xffffff,
      vertexColors: true,
      metalness: 0.88,
      roughness: 0.28,
      clearcoat: 0.55,
      clearcoatRoughness: 0.24,
      side: THREE.DoubleSide,
    });

    const skinMesh = new THREE.Mesh(skinGeo, skinMat);
    wingGroup.add(skinMesh);

    // Precision elevated CAD iso-contour wireframe lattice (spanwise + chordwise splines)
    const spanLines = isSoftwareGl ? 9 : 13;
    const chordLines = isSoftwareGl ? 17 : 25;
    const contourSegCount = spanLines * segU + chordLines * segV;
    const contourPositions = new Float32Array(contourSegCount * 2 * 3);
    const contourGeo = new THREE.BufferGeometry();
    const contourPosAttr = new THREE.BufferAttribute(contourPositions, 3);
    contourPosAttr.setUsage(THREE.DynamicDrawUsage);
    contourGeo.setAttribute('position', contourPosAttr);

    const contourMat = new THREE.LineBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.44,
      depthWrite: false,
    });
    const contourLines = new THREE.LineSegments(contourGeo, contourMat);
    wingGroup.add(contourLines);

    // Crisp leading-edge razor ridge line glowing bright pure white
    const leadingEdgePositions = new Float32Array((segU + 1) * 3);
    const leadingEdgeGeo = new THREE.BufferGeometry();
    const leadingEdgeAttr = new THREE.BufferAttribute(leadingEdgePositions, 3);
    leadingEdgeAttr.setUsage(THREE.DynamicDrawUsage);
    leadingEdgeGeo.setAttribute('position', leadingEdgeAttr);
    const leadingEdgeMat = new THREE.LineBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.9,
    });
    const leadingEdgeLine = new THREE.Line(leadingEdgeGeo, leadingEdgeMat);
    wingGroup.add(leadingEdgeLine);

    // Secondary sculpted dorsal rib blades beneath the primary wing manifold
    const ribBladeGroup = new THREE.Group();
    const ribMat = new THREE.MeshStandardMaterial({
      color: 0x202026,
      metalness: 0.92,
      roughness: 0.25,
      side: THREE.DoubleSide,
    });
    const ribGeometries: THREE.BufferGeometry[] = [];
    const ribOffsets = [-0.72, -0.54, -0.36, -0.18, 0, 0.18, 0.36, 0.54, 0.72];
    const tmpP0 = new THREE.Vector3();
    const tmpP1 = new THREE.Vector3();

    ribOffsets.forEach((uVal, idx) => {
      const au = Math.abs(uVal);
      const bladeShape = new THREE.Shape();
      const length = THREE.MathUtils.lerp(4.4, 1.5, au);
      const depth = THREE.MathUtils.lerp(0.95, 0.34, au);
      bladeShape.moveTo(0, 0.08);
      bladeShape.quadraticCurveTo(length * 0.42, -depth * 0.95, length, -0.05);
      bladeShape.lineTo(length * 0.85, 0.16);
      bladeShape.quadraticCurveTo(length * 0.35, 0.04, 0, 0.08);

      const extrudeGeo = new THREE.ExtrudeGeometry(bladeShape, {
        depth: 0.05,
        bevelEnabled: true,
        bevelThickness: 0.015,
        bevelSize: 0.012,
        bevelSegments: 2,
      });
      extrudeGeo.rotateY(Math.PI / 2);
      ribGeometries.push(extrudeGeo);

      const blade = new THREE.Mesh(extrudeGeo, ribMat);
      sampleWingPoint(uVal, 0.65, 0, 0, 0, tmpP0);
      blade.position.set(tmpP0.x, tmpP0.y - 0.14, tmpP0.z - 0.2);
      blade.rotation.y = uVal * -0.26;
      blade.rotation.z = uVal * 0.08;
      blade.name = `rib-${idx}`;
      ribBladeGroup.add(blade);
    });
    wingGroup.add(ribBladeGroup);

    // Airflow micro-particles streaming along the swept wingspan
    const particleCount = isSoftwareGl ? 300 : 620;
    const particlePositions = new Float32Array(particleCount * 3);
    const particleSeeds = new Float32Array(particleCount * 3); // u, v, speed
    for (let i = 0; i < particleCount; i++) {
      particleSeeds[i * 3] = (Math.random() - 0.5) * 2.05;
      particleSeeds[i * 3 + 1] = Math.random() * 2.0 - 1.0;
      particleSeeds[i * 3 + 2] = 0.35 + Math.random() * 0.85;
    }
    const particleGeo = new THREE.BufferGeometry();
    const particlePosAttr = new THREE.BufferAttribute(particlePositions, 3);
    particlePosAttr.setUsage(THREE.DynamicDrawUsage);
    particleGeo.setAttribute('position', particlePosAttr);

    const particleMat = new THREE.ShaderMaterial({
      uniforms: {
        uPixelRatio: { value: Math.min(window.devicePixelRatio || 1, isSoftwareGl ? 1 : 2) },
      },
      vertexShader: `
        uniform float uPixelRatio;
        varying float vAlpha;
        void main() {
          vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
          float dist = max(1.5, -mvPosition.z);
          gl_PointSize = clamp(24.0 * uPixelRatio / dist, 1.2, 4.2);
          vAlpha = smoothstep(22.0, 6.0, dist) * 0.65;
          gl_Position = projectionMatrix * mvPosition;
        }
      `,
      fragmentShader: `
        varying float vAlpha;
        void main() {
          float d = distance(gl_PointCoord, vec2(0.5));
          if (d > 0.5) discard;
          float soft = smoothstep(0.5, 0.05, d);
          gl_FragColor = vec4(vec3(0.95), soft * vAlpha);
        }
      `,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    const particles = new THREE.Points(particleGeo, particleMat);
    wingGroup.add(particles);

    // Pre-allocated state for zero-GC animation loop
    const pointerTarget = { x: 0, y: 0 };
    const pointerCurrent = { x: 0, y: 0 };
    const tmpSample = new THREE.Vector3();
    let elapsed = 0;
    let lastTime = performance.now();
    let disposed = false;

    const updateManifold = (t: number, px: number, py: number) => {
      // 1. Update primary sculpted surface vertices & metallic luminance colors
      let ptr = 0;
      for (let j = 0; j <= segV; j++) {
        const v = (j / segV) * 2 - 1;
        for (let i = 0; i <= segU; i++) {
          const u = (i / segU) * 2 - 1;
          const ridge = sampleWingPoint(u, v, t, px, py, tmpSample);
          skinPositions[ptr] = tmpSample.x;
          skinPositions[ptr + 1] = tmpSample.y;
          skinPositions[ptr + 2] = tmpSample.z;

          // Deep obsidian core fading into cool silver-white highlights along crest & tips
          const lum = 0.065 + ridge * 0.34 + (Math.abs(u) > 0.85 ? 0.09 : 0);
          skinColors[ptr] = lum;
          skinColors[ptr + 1] = lum;
          skinColors[ptr + 2] = lum * 1.02;
          ptr += 3;
        }
      }
      skinPosAttr.needsUpdate = true;
      skinColorAttr.needsUpdate = true;
      skinGeo.computeVertexNormals();

      // 2. Update elevated CAD wireframe contour lattice
      let cPtr = 0;
      const offsetY = 0.045;
      for (let s = 0; s < spanLines; s++) {
        const v = (s / (spanLines - 1)) * 2 - 1;
        for (let i = 0; i < segU; i++) {
          const u0 = (i / segU) * 2 - 1;
          const u1 = ((i + 1) / segU) * 2 - 1;
          sampleWingPoint(u0, v, t, px, py, tmpP0);
          sampleWingPoint(u1, v, t, px, py, tmpP1);
          contourPositions[cPtr++] = tmpP0.x;
          contourPositions[cPtr++] = tmpP0.y + offsetY;
          contourPositions[cPtr++] = tmpP0.z;
          contourPositions[cPtr++] = tmpP1.x;
          contourPositions[cPtr++] = tmpP1.y + offsetY;
          contourPositions[cPtr++] = tmpP1.z;
        }
      }
      for (let c = 0; c < chordLines; c++) {
        const u = (c / (chordLines - 1)) * 2 - 1;
        for (let j = 0; j < segV; j++) {
          const v0 = (j / segV) * 2 - 1;
          const v1 = ((j + 1) / segV) * 2 - 1;
          sampleWingPoint(u, v0, t, px, py, tmpP0);
          sampleWingPoint(u, v1, t, px, py, tmpP1);
          contourPositions[cPtr++] = tmpP0.x;
          contourPositions[cPtr++] = tmpP0.y + offsetY;
          contourPositions[cPtr++] = tmpP0.z;
          contourPositions[cPtr++] = tmpP1.x;
          contourPositions[cPtr++] = tmpP1.y + offsetY;
          contourPositions[cPtr++] = tmpP1.z;
        }
      }
      contourPosAttr.needsUpdate = true;

      // 3. Update razor-bright leading V-wing crest
      let lPtr = 0;
      for (let i = 0; i <= segU; i++) {
        const u = (i / segU) * 2 - 1;
        sampleWingPoint(u, 0.72, t, px, py, tmpSample);
        leadingEdgePositions[lPtr++] = tmpSample.x;
        leadingEdgePositions[lPtr++] = tmpSample.y + 0.08;
        leadingEdgePositions[lPtr++] = tmpSample.z;
      }
      leadingEdgeAttr.needsUpdate = true;

      // 4. Update streaming airflow particles floating above the wing surface
      let pPtr = 0;
      for (let i = 0; i < particleCount; i++) {
        const u = particleSeeds[i * 3];
        const vBase = particleSeeds[i * 3 + 1];
        const spd = particleSeeds[i * 3 + 2];
        const vDrift = ((vBase + 1.0 + t * 0.16 * spd) % 2.0) - 1.0;
        sampleWingPoint(u, vDrift, t, px, py, tmpSample);
        particlePositions[pPtr++] = tmpSample.x;
        particlePositions[pPtr++] = tmpSample.y + 0.28 + Math.sin(t * 0.9 + i) * 0.35;
        particlePositions[pPtr++] = tmpSample.z;
      }
      particlePosAttr.needsUpdate = true;
    };

    // Initial sculpted frame immediately visible
    updateManifold(0.3, 0, 0);
    renderer.render(scene, camera);

    const onPointerMove = (e: PointerEvent) => {
      const rect = container.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return;
      pointerTarget.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      pointerTarget.y = -(((e.clientY - rect.top) / rect.height) * 2 - 1);
    };

    const onPointerLeave = () => {
      pointerTarget.x = 0;
      pointerTarget.y = 0;
    };

    const parent = container.parentElement || container;
    parent.addEventListener('pointermove', onPointerMove, { passive: true });
    parent.addEventListener('pointerleave', onPointerLeave, { passive: true });

    const onResize = () => {
      if (disposed || !container) return;
      const w = Math.max(1, container.clientWidth);
      const h = Math.max(1, container.clientHeight);
      const nextAspect = w / h;
      camBase = getCameraBase(nextAspect);
      camera.aspect = nextAspect;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h, false);
    };

    const resizeObserver = new ResizeObserver(onResize);
    resizeObserver.observe(container);

    const scheduler = createAfterDrawScheduler(renderer.getContext());
    let rafId = 0;

    const renderTick = () => {
      if (disposed) return;
      const now = performance.now();
      const dt = Math.min(0.05, Math.max(0.001, (now - lastTime) / 1000));
      lastTime = now;
      elapsed += dt;

      pointerCurrent.x = THREE.MathUtils.damp(pointerCurrent.x, pointerTarget.x, 3.6, dt);
      pointerCurrent.y = THREE.MathUtils.damp(pointerCurrent.y, pointerTarget.y, 3.6, dt);

      updateManifold(elapsed, pointerCurrent.x, pointerCurrent.y);

      // Gentle autonomous breathing + smooth interactive tilt
      wingGroup.rotation.y = THREE.MathUtils.damp(
        wingGroup.rotation.y,
        pointerCurrent.x * 0.24 + Math.sin(elapsed * 0.28) * 0.06,
        3.2,
        dt,
      );
      wingGroup.rotation.x = THREE.MathUtils.damp(
        wingGroup.rotation.x,
        0.16 - pointerCurrent.y * 0.14 + Math.cos(elapsed * 0.24) * 0.025,
        3.2,
        dt,
      );
      wingGroup.rotation.z = THREE.MathUtils.damp(
        wingGroup.rotation.z,
        -pointerCurrent.x * 0.055,
        3.0,
        dt,
      );

      camera.position.x = THREE.MathUtils.damp(camera.position.x, pointerCurrent.x * 0.9, 2.5, dt);
      camera.position.y = THREE.MathUtils.damp(
        camera.position.y,
        camBase.y + pointerCurrent.y * 0.45,
        2.5,
        dt,
      );
      camera.position.z = THREE.MathUtils.damp(camera.position.z, camBase.z, 2.5, dt);
      camera.lookAt(0, camBase.lookY, 0);

      renderer.render(scene, camera);

      if (isSoftwareGl) {
        scheduler.schedule(renderTick);
      } else {
        rafId = window.requestAnimationFrame(renderTick);
      }
    };

    if (isSoftwareGl) {
      scheduler.schedule(renderTick);
    } else {
      rafId = window.requestAnimationFrame(renderTick);
    }

    return () => {
      disposed = true;
      scheduler.cancel();
      if (rafId) window.cancelAnimationFrame(rafId);
      resizeObserver.disconnect();
      parent.removeEventListener('pointermove', onPointerMove);
      parent.removeEventListener('pointerleave', onPointerLeave);

      skinGeo.dispose();
      skinMat.dispose();
      contourGeo.dispose();
      contourMat.dispose();
      leadingEdgeGeo.dispose();
      leadingEdgeMat.dispose();
      ribGeometries.forEach((g) => g.dispose());
      ribMat.dispose();
      particleGeo.dispose();
      particleMat.dispose();
      envTarget.dispose();
      renderer.dispose();

      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
    };
  }, []);

  if (fallbackActive) {
    return (
      <div
        aria-hidden="true"
        className="w-full h-full flex items-center justify-center bg-[#080809]"
      >
        <svg viewBox="0 0 800 220" className="w-4/5 max-w-3xl opacity-45" fill="none">
          <path d="M40 165 L90 70 L400 130 L710 70 L760 165" stroke="#FAFAFA" strokeWidth="1.5" />
          <path d="M100 175 L150 95 L400 148 L650 95 L700 175" stroke="#71717A" strokeWidth="1" />
        </svg>
      </div>
    );
  }

  return <div ref={mountRef} className="w-full h-full" />;
}
