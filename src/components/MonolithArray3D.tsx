import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';

function detectSoftwareGl(renderer: THREE.WebGLRenderer): boolean {
  try {
    const gl = renderer.getContext();
    const debugInfo = gl.getExtension('WEBGL_debug_renderer_info');
    if (!debugInfo) return false;
    const str = String(gl.getParameter(debugInfo.UNMASKED_RENDERER_WEBGL) || '');
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(str);
  } catch {
    return false;
  }
}

function createAfterDrawScheduler(gl: WebGLRenderingContext | WebGL2RenderingContext) {
  const isWebGL2 = typeof WebGL2RenderingContext !== 'undefined' && gl instanceof WebGL2RenderingContext;
  let cancelled = false;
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
          timerId = window.setTimeout(fn, 90);
          return;
        }
        const status = gl.clientWaitSync(sync, 0, 0);
        if (status === gl.ALREADY_SIGNALED || status === gl.CONDITION_SATISFIED || status === gl.WAIT_FAILED) {
          gl.deleteSync(sync);
          timerId = window.setTimeout(fn, 85);
        } else {
          timerId = window.setTimeout(poll, 16);
        }
      };
      timerId = window.setTimeout(poll, 16);
    } else {
      timerId = window.setTimeout(fn, 90);
    }
  };

  return {
    schedule,
    cancel: () => {
      cancelled = true;
      if (timerId) window.clearTimeout(timerId);
    },
  };
}

/**
 * Procedural 3D instanced titanium monolith ribbon wave representing modular engineering velocity.
 */
export function MonolithArray3D() {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const [fallback, setFallback] = useState(false);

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
      setFallback(true);
      return;
    }

    const isSoftwareGl = detectSoftwareGl(renderer);
    renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2));
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.25;
    renderer.setClearColor(0x000000, 0);
    renderer.domElement.style.width = '100%';
    renderer.domElement.style.height = '100%';
    renderer.domElement.style.display = 'block';
    renderer.domElement.setAttribute('aria-hidden', 'true');
    container.appendChild(renderer.domElement);

    const width = Math.max(1, container.clientWidth);
    const height = Math.max(1, container.clientHeight);
    renderer.setSize(width, height, false);

    const scene = new THREE.Scene();
    scene.fog = new THREE.FogExp2(0x080809, 0.055);

    const pmrem = new THREE.PMREMGenerator(renderer);
    const envTarget = pmrem.fromScene(new RoomEnvironment(), 0.04);
    scene.environment = envTarget.texture;
    pmrem.dispose();

    const camera = new THREE.PerspectiveCamera(35, width / height, 0.1, 80);
    camera.position.set(6.4, 5.2, 8.8);
    camera.lookAt(0, 0.1, 0);

    const key = new THREE.DirectionalLight(0xffffff, 3.2);
    key.position.set(7, 10, 6);
    scene.add(key);

    const rim = new THREE.DirectionalLight(0xf4f4f5, 2.6);
    rim.position.set(-8, 6, -7);
    scene.add(rim);

    const hemi = new THREE.HemisphereLight(0xb8b8c0, 0x09090b, 0.9);
    scene.add(hemi);

    const gridX = isSoftwareGl ? 11 : 15;
    const gridZ = isSoftwareGl ? 7 : 9;
    const total = gridX * gridZ;

    // Chamfered architectural blade monolith
    const bladeShape = new THREE.Shape();
    bladeShape.moveTo(-0.18, -0.09);
    bladeShape.lineTo(0.18, -0.09);
    bladeShape.lineTo(0.14, 0.09);
    bladeShape.lineTo(-0.14, 0.09);
    bladeShape.closePath();

    const bladeGeo = new THREE.ExtrudeGeometry(bladeShape, {
      depth: 1.0,
      bevelEnabled: true,
      bevelSize: 0.02,
      bevelThickness: 0.02,
      bevelSegments: 1,
    });
    bladeGeo.rotateX(-Math.PI / 2);

    const bladeMat = new THREE.MeshPhysicalMaterial({
      color: 0xffffff,
      metalness: 0.92,
      roughness: 0.22,
      clearcoat: 0.5,
      clearcoatRoughness: 0.2,
    });

    const inst = new THREE.InstancedMesh(bladeGeo, bladeMat, total);
    inst.frustumCulled = false;

    const baseColor = new THREE.Color();
    for (let i = 0; i < total; i++) {
      const ix = i % gridX;
      const iz = Math.floor(i / gridX);
      const t = (ix / (gridX - 1)) * 0.65 + (iz / (gridZ - 1)) * 0.35;
      const lum = THREE.MathUtils.lerp(0.16, 0.92, t);
      baseColor.setRGB(lum, lum, lum * 1.01);
      inst.setColorAt(i, baseColor);
    }
    if (inst.instanceColor) inst.instanceColor.needsUpdate = true;

    const arrayGroup = new THREE.Group();
    arrayGroup.add(inst);
    scene.add(arrayGroup);

    // Subtle elevated datum frame
    const datumGeo = new THREE.EdgesGeometry(new THREE.BoxGeometry(gridX * 0.58, 0.02, gridZ * 0.58));
    const datumMat = new THREE.LineBasicMaterial({ color: 0x3f3f46, transparent: true, opacity: 0.55 });
    const datum = new THREE.LineSegments(datumGeo, datumMat);
    datum.position.y = -0.05;
    arrayGroup.add(datum);

    const dummy = new THREE.Object3D();
    const pointerTarget = { x: 0, y: 0 };
    const pointerCurr = { x: 0, y: 0 };

    const updateInstances = (t: number, px: number, py: number) => {
      let idx = 0;
      const spacingX = 0.54;
      const spacingZ = 0.54;
      const halfX = ((gridX - 1) * spacingX) / 2;
      const halfZ = ((gridZ - 1) * spacingZ) / 2;

      for (let z = 0; z < gridZ; z++) {
        for (let x = 0; x < gridX; x++) {
          const wx = x * spacingX - halfX;
          const wz = z * spacingZ - halfZ;
          const dist = Math.hypot(wx - px * 2.5, wz + py * 1.8);
          const wave =
            Math.sin(wx * 0.72 - t * 1.45) * 0.55 +
            Math.cos(wz * 0.95 + t * 1.05) * 0.35 +
            Math.exp(-dist * dist * 0.38) * 1.1;
          const h = Math.max(0.22, 1.15 + wave);
          dummy.position.set(wx, 0, wz);
          dummy.scale.set(1, h, 1);
          dummy.rotation.y = Math.sin(t * 0.35 + wx * 0.25) * 0.08;
          dummy.updateMatrix();
          inst.setMatrixAt(idx++, dummy.matrix);
        }
      }
      inst.instanceMatrix.needsUpdate = true;
    };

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
    container.addEventListener('pointermove', onPointerMove, { passive: true });
    container.addEventListener('pointerleave', onPointerLeave, { passive: true });

    const resizeObserver = new ResizeObserver(() => {
      const w = Math.max(1, container.clientWidth);
      const h = Math.max(1, container.clientHeight);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h, false);
    });
    resizeObserver.observe(container);

    updateInstances(0.4, 0, 0);
    renderer.render(scene, camera);

    const scheduler = createAfterDrawScheduler(renderer.getContext());
    let rafId = 0;
    let disposed = false;
    let elapsed = 0.4;
    let lastTime = performance.now();

    const tick = () => {
      if (disposed) return;
      const now = performance.now();
      const dt = Math.min(0.05, Math.max(0.001, (now - lastTime) / 1000));
      lastTime = now;
      elapsed += dt;

      pointerCurr.x = THREE.MathUtils.damp(pointerCurr.x, pointerTarget.x, 3.0, dt);
      pointerCurr.y = THREE.MathUtils.damp(pointerCurr.y, pointerTarget.y, 3.0, dt);

      updateInstances(elapsed, pointerCurr.x, pointerCurr.y);
      arrayGroup.rotation.y = THREE.MathUtils.damp(
        arrayGroup.rotation.y,
        pointerCurr.x * 0.16 + Math.sin(elapsed * 0.18) * 0.08,
        2.6,
        dt,
      );

      renderer.render(scene, camera);
      if (isSoftwareGl) scheduler.schedule(tick);
      else rafId = window.requestAnimationFrame(tick);
    };

    if (isSoftwareGl) scheduler.schedule(tick);
    else rafId = window.requestAnimationFrame(tick);

    return () => {
      disposed = true;
      scheduler.cancel();
      if (rafId) window.cancelAnimationFrame(rafId);
      resizeObserver.disconnect();
      container.removeEventListener('pointermove', onPointerMove);
      container.removeEventListener('pointerleave', onPointerLeave);
      bladeGeo.dispose();
      bladeMat.dispose();
      datumGeo.dispose();
      datumMat.dispose();
      envTarget.dispose();
      renderer.dispose();
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
    };
  }, []);

  if (fallback) {
    return (
      <div className="w-full h-full flex items-center justify-center">
        <svg viewBox="0 0 320 180" className="w-3/4 opacity-45" fill="none">
          {[40, 80, 120, 160, 200, 240, 280].map((x, i) => (
            <rect
              key={x}
              x={x - 10}
              y={140 - (30 + (i % 4) * 20)}
              width="20"
              height={30 + (i % 4) * 20}
              stroke="#A1A1AA"
              strokeWidth="1"
            />
          ))}
        </svg>
      </div>
    );
  }

  return <div ref={mountRef} className="w-full h-full" data-testid="monolith-array-3d" />;
}
