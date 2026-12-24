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
 * Procedural 3D titanium hierarchy sculpture representing
 * Contributors -> Project Head -> Admin Point Award flow.
 */
export function WorkflowOrbit3D() {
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
    renderer.toneMappingExposure = 1.22;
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
    scene.fog = new THREE.FogExp2(0x080809, 0.048);

    const pmrem = new THREE.PMREMGenerator(renderer);
    const envTarget = pmrem.fromScene(new RoomEnvironment(), 0.04);
    scene.environment = envTarget.texture;
    pmrem.dispose();

    const camera = new THREE.PerspectiveCamera(36, width / height, 0.1, 80);
    camera.position.set(0, 4.3, 13.4);
    camera.lookAt(0, -0.05, 0);

    // 3-point monochrome studio rig
    const keyLight = new THREE.DirectionalLight(0xffffff, 3.0);
    keyLight.position.set(6, 9, 8);
    scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight(0xe4e4e7, 2.5);
    rimLight.position.set(-7, 5, -7);
    scene.add(rimLight);

    const hemi = new THREE.HemisphereLight(0xd4d4d8, 0x09090b, 0.9);
    scene.add(hemi);

    const root = new THREE.Group();
    scene.add(root);

    const geometries: THREE.BufferGeometry[] = [];
    const materials: THREE.Material[] = [];

    const chromeMat = new THREE.MeshPhysicalMaterial({
      color: 0xffffff,
      metalness: 0.94,
      roughness: 0.18,
      clearcoat: 0.65,
      clearcoatRoughness: 0.18,
    });
    const obsidianMat = new THREE.MeshStandardMaterial({
      color: 0x1c1c22,
      metalness: 0.85,
      roughness: 0.34,
    });
    const brushedMat = new THREE.MeshStandardMaterial({
      color: 0xb8b8c2,
      metalness: 0.9,
      roughness: 0.3,
    });
    const splineMat = new THREE.MeshStandardMaterial({
      color: 0xf4f4f5,
      metalness: 0.6,
      roughness: 0.25,
      transparent: true,
      opacity: 0.62,
    });
    const ringLineMat = new THREE.LineBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.38,
    });
    materials.push(chromeMat, obsidianMat, brushedMat, splineMat, ringLineMat);

    // Helper: extruded beveled triangular prism chevron (echoing Garuda V-mark)
    const createChevronShape = (size: number) => {
      const s = new THREE.Shape();
      s.moveTo(0, size * 0.65);
      s.lineTo(size * 0.95, -size * 0.5);
      s.lineTo(size * 0.55, -size * 0.5);
      s.lineTo(0, size * 0.12);
      s.lineTo(-size * 0.55, -size * 0.5);
      s.lineTo(-size * 0.95, -size * 0.5);
      s.closePath();
      return s;
    };

    // Tier 3 (Apex): Admin Core Crown
    const apexGroup = new THREE.Group();
    apexGroup.position.set(0, 1.9, 0);
    const coreCrownGeo = new THREE.ExtrudeGeometry(createChevronShape(0.75), {
      depth: 0.28,
      bevelEnabled: true,
      bevelSize: 0.04,
      bevelThickness: 0.04,
      bevelSegments: 2,
    });
    coreCrownGeo.center();
    geometries.push(coreCrownGeo);
    const coreCrown = new THREE.Mesh(coreCrownGeo, chromeMat);
    apexGroup.add(coreCrown);

    const haloGeo = new THREE.TorusGeometry(1.15, 0.032, 16, isSoftwareGl ? 48 : 80);
    geometries.push(haloGeo);
    const haloRing = new THREE.Mesh(haloGeo, brushedMat);
    haloRing.rotation.x = Math.PI / 2;
    apexGroup.add(haloRing);
    root.add(apexGroup);

    // Tier 2 (Middle): Project Head Gyroscopic Ring + 3 Lead Facets
    const headRingGroup = new THREE.Group();
    headRingGroup.position.set(0, 0.05, 0);
    const midRingGeo = new THREE.TorusGeometry(2.35, 0.048, 18, isSoftwareGl ? 56 : 96);
    geometries.push(midRingGeo);
    const midRing = new THREE.Mesh(midRingGeo, chromeMat);
    midRing.rotation.x = Math.PI / 2;
    headRingGroup.add(midRing);

    const headNodeGeo = new THREE.OctahedronGeometry(0.32, 0);
    geometries.push(headNodeGeo);
    const headNodes: THREE.Vector3[] = [];
    for (let i = 0; i < 3; i++) {
      const ang = (i / 3) * Math.PI * 2 + Math.PI / 6;
      const pos = new THREE.Vector3(Math.cos(ang) * 2.35, 0, Math.sin(ang) * 2.35);
      headNodes.push(pos);
      const node = new THREE.Mesh(headNodeGeo, brushedMat);
      node.position.copy(pos);
      headRingGroup.add(node);

      // Signal arc from Project Head node up to Admin apex
      const curve = new THREE.CatmullRomCurve3([
        pos.clone(),
        new THREE.Vector3(pos.x * 0.55, 1.05, pos.z * 0.55),
        new THREE.Vector3(0, 1.85, 0),
      ]);
      const tubeGeo = new THREE.TubeGeometry(curve, 24, 0.022, 8, false);
      geometries.push(tubeGeo);
      headRingGroup.add(new THREE.Mesh(tubeGeo, splineMat));
    }
    root.add(headRingGroup);

    // Tier 1 (Base): Contributor Squad Lattice + 9 Orbital Nodes
    const squadGroup = new THREE.Group();
    squadGroup.position.set(0, -1.75, 0);
    const outerRingGeo = new THREE.TorusGeometry(3.85, 0.032, 14, isSoftwareGl ? 64 : 108);
    geometries.push(outerRingGeo);
    const outerRing = new THREE.Mesh(outerRingGeo, obsidianMat);
    outerRing.rotation.x = Math.PI / 2;
    squadGroup.add(outerRing);

    const outerWireGeo = new THREE.EdgesGeometry(
      new THREE.CylinderGeometry(3.85, 3.85, 0.01, isSoftwareGl ? 24 : 36, 1, true),
    );
    geometries.push(outerWireGeo);
    squadGroup.add(new THREE.LineSegments(outerWireGeo, ringLineMat));

    const memberGeo = new THREE.BoxGeometry(0.32, 0.32, 0.32);
    geometries.push(memberGeo);
    const memberInst = new THREE.InstancedMesh(memberGeo, obsidianMat, 9);
    const dummy = new THREE.Object3D();
    for (let i = 0; i < 9; i++) {
      const ang = (i / 9) * Math.PI * 2;
      const mx = Math.cos(ang) * 3.85;
      const mz = Math.sin(ang) * 3.85;
      dummy.position.set(mx, 0, mz);
      dummy.rotation.set(0.5, ang, 0.35);
      dummy.scale.setScalar(1);
      dummy.updateMatrix();
      memberInst.setMatrixAt(i, dummy.matrix);

      // Route each contributor cleanly to their assigned Project Head node
      const targetHead = headNodes[i % headNodes.length];
      const curve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(mx, 0, mz),
        new THREE.Vector3((mx + targetHead.x) * 0.52, 0.95, (mz + targetHead.z) * 0.52),
        new THREE.Vector3(targetHead.x, 1.8, targetHead.z),
      ]);
      const tGeo = new THREE.TubeGeometry(curve, 18, 0.014, 6, false);
      geometries.push(tGeo);
      squadGroup.add(new THREE.Mesh(tGeo, splineMat));
    }
    memberInst.instanceMatrix.needsUpdate = true;
    memberInst.computeBoundingSphere();
    squadGroup.add(memberInst);
    root.add(squadGroup);

    // Subtle floating outer gimbal arc
    const gimbalGeo = new THREE.TorusGeometry(4.45, 0.016, 12, isSoftwareGl ? 64 : 108);
    geometries.push(gimbalGeo);
    const gimbal = new THREE.Mesh(gimbalGeo, brushedMat);
    gimbal.rotation.set(Math.PI / 2.6, 0.25, 0);
    root.add(gimbal);

    const pointerTarget = { x: 0, y: 0 };
    const pointerCurr = { x: 0, y: 0 };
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

    const scheduler = createAfterDrawScheduler(renderer.getContext());
    let rafId = 0;
    let disposed = false;
    let elapsed = 0;
    let lastTime = performance.now();

    const tick = () => {
      if (disposed) return;
      const now = performance.now();
      const dt = Math.min(0.05, Math.max(0.001, (now - lastTime) / 1000));
      lastTime = now;
      elapsed += dt;

      pointerCurr.x = THREE.MathUtils.damp(pointerCurr.x, pointerTarget.x, 3.2, dt);
      pointerCurr.y = THREE.MathUtils.damp(pointerCurr.y, pointerTarget.y, 3.2, dt);

      root.rotation.y = elapsed * 0.18 + pointerCurr.x * 0.45;
      root.rotation.x = THREE.MathUtils.damp(root.rotation.x, 0.16 - pointerCurr.y * 0.22, 3.0, dt);

      apexGroup.position.y = 1.9 + Math.sin(elapsed * 1.1) * 0.1;
      coreCrown.rotation.y = -elapsed * 0.5;
      haloRing.rotation.z = elapsed * 0.35;
      gimbal.rotation.y = elapsed * 0.12;
      gimbal.rotation.z = Math.sin(elapsed * 0.25) * 0.18;

      renderer.render(scene, camera);
      if (isSoftwareGl) scheduler.schedule(tick);
      else rafId = window.requestAnimationFrame(tick);
    };

    renderer.render(scene, camera);
    if (isSoftwareGl) scheduler.schedule(tick);
    else rafId = window.requestAnimationFrame(tick);

    return () => {
      disposed = true;
      scheduler.cancel();
      if (rafId) window.cancelAnimationFrame(rafId);
      resizeObserver.disconnect();
      container.removeEventListener('pointermove', onPointerMove);
      container.removeEventListener('pointerleave', onPointerLeave);
      geometries.forEach((g) => g.dispose());
      materials.forEach((m) => m.dispose());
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
        <svg viewBox="0 0 320 260" className="w-3/4 opacity-50" fill="none">
          <ellipse cx="160" cy="190" rx="120" ry="26" stroke="#52525B" strokeWidth="1" />
          <ellipse cx="160" cy="126" rx="76" ry="18" stroke="#A1A1AA" strokeWidth="1.2" />
          <ellipse cx="160" cy="64" rx="34" ry="10" stroke="#FAFAFA" strokeWidth="1.5" />
          <path d="M160 64 L96 126 L56 190 M160 64 L224 126 L264 190" stroke="#D4D4D8" strokeWidth="1" />
        </svg>
      </div>
    );
  }

  return <div ref={mountRef} className="w-full h-full" data-testid="workflow-orbit-3d" />;
}
