import { useEffect, useRef, useState } from "react";
import type * as T from "three";

/**
 * Sign-in centrepiece: a glass staircase rising to a glowing gold step, with a
 * spinning coin above it. three.js is loaded on demand so it never blocks the
 * sign-in button; if WebGL isn't available we fall back to a CSS staircase.
 */
export function RiseScene() {
  const host = useRef<HTMLDivElement>(null);
  const [fallback, setFallback] = useState(false);

  useEffect(() => {
    const el = host.current;
    if (!el) return;
    let disposed = false;
    let cleanup = () => {};

    (async () => {
      try {
        const THREE = await import("three");
        const { RoundedBoxGeometry } =
          await import("three/examples/jsm/geometries/RoundedBoxGeometry.js");
        if (disposed) return;

        const renderer = new THREE.WebGLRenderer({
          antialias: true,
          alpha: true,
          powerPreference: "low-power",
        });
        renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
        renderer.outputColorSpace = THREE.SRGBColorSpace;
        el.appendChild(renderer.domElement);

        const scene = new THREE.Scene();
        const camera = new THREE.PerspectiveCamera(32, 1, 0.1, 100);
        camera.position.set(-7.5, 6.2, 11);
        camera.lookAt(0.6, 1.3, 0);

        scene.add(new THREE.AmbientLight(0xcfe4ff, 1.5));
        const key = new THREE.DirectionalLight(0xffffff, 2.4);
        key.position.set(-4, 9, 6);
        scene.add(key);
        const rim = new THREE.PointLight(0x19b5e8, 40, 30);
        rim.position.set(6, 2, -4);
        scene.add(rim);
        const goldLight = new THREE.PointLight(0xffd65a, 30, 12);
        scene.add(goldLight);

        const group = new THREE.Group();
        scene.add(group);

        const glass = new THREE.MeshPhysicalMaterial({
          color: 0xffffff,
          transparent: true,
          opacity: 0.3,
          roughness: 0.12,
          metalness: 0,
          clearcoat: 1,
          clearcoatRoughness: 0.1,
          side: THREE.DoubleSide,
          depthWrite: false,
        });
        const edge = new THREE.LineBasicMaterial({
          color: 0xffffff,
          transparent: true,
          opacity: 0.6,
        });
        const gold = new THREE.MeshStandardMaterial({
          color: 0xf5b301,
          emissive: 0xffb700,
          emissiveIntensity: 0.45,
          roughness: 0.25,
          metalness: 0.75,
        });

        const steps: { mesh: T.Object3D; baseY: number; phase: number }[] = [];
        const COUNT = 5;
        for (let i = 0; i < COUNT; i++) {
          const h = 0.55 + i * 0.62;
          const geo = new RoundedBoxGeometry(1.5, h, 2.6, 4, 0.12);
          const isGold = i === COUNT - 1;
          const mesh = new THREE.Mesh(geo, isGold ? gold : glass);
          const holder = new THREE.Group();
          holder.add(mesh);
          if (!isGold) holder.add(new THREE.LineSegments(new THREE.EdgesGeometry(geo, 30), edge));
          holder.position.set((i - (COUNT - 1) / 2) * 1.62, h / 2, 0);
          group.add(holder);
          steps.push({ mesh: holder, baseY: h / 2, phase: i * 0.7 });
        }
        const top = steps[COUNT - 1]!.mesh.position;
        const topH = 0.55 + (COUNT - 1) * 0.62;
        goldLight.position.set(top.x, topH + 1.2, 1.2);

        // The coin: what everyone is climbing towards.
        const coin = new THREE.Mesh(new THREE.CylinderGeometry(0.62, 0.62, 0.12, 48), gold);
        coin.rotation.x = Math.PI / 2;
        const coinHolder = new THREE.Group();
        coinHolder.add(coin);
        const ring = new THREE.Mesh(
          new THREE.TorusGeometry(0.95, 0.025, 8, 64),
          new THREE.MeshBasicMaterial({ color: 0xffe27a, transparent: true, opacity: 0.7 }),
        );
        coinHolder.add(ring);
        coinHolder.position.set(top.x, topH + 1.35, 0);
        group.add(coinHolder);

        // Soft sparks drifting upward.
        const N = 70;
        const pos = new Float32Array(N * 3);
        const speed = new Float32Array(N);
        for (let i = 0; i < N; i++) {
          pos[i * 3] = (Math.random() - 0.5) * 11;
          pos[i * 3 + 1] = Math.random() * 7;
          pos[i * 3 + 2] = (Math.random() - 0.5) * 5;
          speed[i] = 0.15 + Math.random() * 0.35;
        }
        const sparkGeo = new THREE.BufferGeometry();
        sparkGeo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
        const sparks = new THREE.Points(
          sparkGeo,
          new THREE.PointsMaterial({
            color: 0xffffff,
            size: 0.06,
            transparent: true,
            opacity: 0.75,
            depthWrite: false,
          }),
        );
        group.add(sparks);

        const resize = () => {
          const w = el.clientWidth || 1;
          const h = el.clientHeight || 1;
          renderer.setSize(w, h, false);
          camera.aspect = w / h;
          // Keep the whole staircase in frame on narrow (phone) stages.
          camera.fov = w / h < 1.5 ? 40 : 32;
          camera.updateProjectionMatrix();
        };
        const ro = new ResizeObserver(resize);
        ro.observe(el);
        resize();

        const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
        let tx = 0;
        let ty = 0;
        const onMove = (e: PointerEvent) => {
          tx = (e.clientX / window.innerWidth - 0.5) * 2;
          ty = (e.clientY / window.innerHeight - 0.5) * 2;
        };
        if (!still) window.addEventListener("pointermove", onMove, { passive: true });

        const clock = new THREE.Clock();
        let raf = 0;
        let visible = true;
        const io = new IntersectionObserver(([e]) => (visible = e?.isIntersecting ?? true));
        io.observe(el);

        const frame = () => {
          raf = requestAnimationFrame(frame);
          if (!visible || document.hidden) return;
          const t = clock.getElapsedTime();
          const dt = Math.min(clock.getDelta(), 0.05);
          // Steps rise into place on load, then breathe.
          steps.forEach((s, i) => {
            const intro = Math.min(1, Math.max(0, (t - i * 0.14) / 0.7));
            const ease = 1 - Math.pow(1 - intro, 3);
            s.mesh.scale.y = Math.max(0.001, ease);
            s.mesh.position.y = s.baseY * ease + Math.sin(t * 1.1 + s.phase) * 0.06;
          });
          coinHolder.position.y = topH + 1.35 + Math.sin(t * 1.4) * 0.14;
          coin.rotation.z = t * 1.2;
          ring.rotation.x = Math.PI / 2 + Math.sin(t * 0.8) * 0.5;
          ring.rotation.y = t * 0.6;
          const p = sparkGeo.getAttribute("position") as T.BufferAttribute;
          for (let i = 0; i < N; i++) {
            let y = p.getY(i) + speed[i]! * dt * 2.2;
            if (y > 7) y = 0;
            p.setY(i, y);
          }
          p.needsUpdate = true;
          group.rotation.y += (tx * 0.22 - group.rotation.y) * 0.05;
          group.rotation.x += (ty * 0.08 - group.rotation.x) * 0.05;
          renderer.render(scene, camera);
        };
        if (still) {
          steps.forEach((s) => (s.mesh.position.y = s.baseY));
          renderer.render(scene, camera);
        } else {
          frame();
        }

        cleanup = () => {
          cancelAnimationFrame(raf);
          ro.disconnect();
          io.disconnect();
          window.removeEventListener("pointermove", onMove);
          scene.traverse((o) => {
            const m = o as T.Mesh;
            m.geometry?.dispose?.();
          });
          glass.dispose();
          gold.dispose();
          edge.dispose();
          renderer.dispose();
          renderer.domElement.remove();
        };
      } catch {
        if (!disposed) setFallback(true);
      }
    })();

    return () => {
      disposed = true;
      cleanup();
    };
  }, []);

  if (fallback) {
    return (
      <div className="plates" aria-hidden="true">
        <div>
          {[0, 1, 2, 3, 4].map((i) => (
            <div
              key={i}
              className={i === 4 ? "plate gold" : "plate"}
              style={{
                ["--z" as string]: `${10 + i * 50}px`,
                left: i * 112,
                animationDelay: `${-1.2 * i}s`,
              }}
            />
          ))}
        </div>
      </div>
    );
  }
  return <div ref={host} className="stage" aria-hidden="true" />;
}
