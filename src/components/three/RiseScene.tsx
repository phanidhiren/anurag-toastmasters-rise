import { useEffect, useRef, useState } from "react";
import type * as T from "three";

/**
 * Sign-in centrepiece: an iridescent glass staircase rising to a gold step, a beam of
 * light, and the club coin spinning above it. Clicking the hero sends out a burst of gold. three.js is loaded on demand so it never blocks the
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
        const fx = await import("./fx3d");
        if (disposed) return;

        const renderer = new THREE.WebGLRenderer({
          antialias: true,
          alpha: true,
          powerPreference: "low-power",
        });
        renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
        renderer.outputColorSpace = THREE.SRGBColorSpace;
        renderer.toneMapping = THREE.ACESFilmicToneMapping;
        renderer.toneMappingExposure = 1.15;
        el.appendChild(renderer.domElement);

        const scene = new THREE.Scene();
        const env = await fx.studioEnvironment(THREE, renderer);
        if (disposed) {
          renderer.dispose();
          return;
        }
        scene.environment = env;

        const camera = new THREE.PerspectiveCamera(32, 1, 0.1, 100);
        const camTo = new THREE.Vector3(-7.5, 6.2, 11);
        const camFrom = new THREE.Vector3(-10.5, 3.2, 15);
        const look = new THREE.Vector3(0.6, 1.4, 0);
        camera.position.copy(camFrom);
        camera.lookAt(look);

        scene.add(new THREE.AmbientLight(0xcfe4ff, 0.9));
        const key = new THREE.DirectionalLight(0xffffff, 2.2);
        key.position.set(-4, 9, 6);
        scene.add(key);
        const rim = new THREE.PointLight(0x19b5e8, 45, 30);
        rim.position.set(6, 2, -4);
        scene.add(rim);
        const goldLight = new THREE.PointLight(0xffd65a, 36, 12);
        scene.add(goldLight);
        // A cyan light that sweeps along the steps so the glass catches glints.
        const sweep = new THREE.PointLight(0x9fe8ff, 26, 7);
        scene.add(sweep);

        const group = new THREE.Group();
        scene.add(group);

        const glass = new THREE.MeshPhysicalMaterial({
          color: 0xeaf4ff,
          transparent: true,
          opacity: 0.34,
          roughness: 0.06,
          metalness: 0.1,
          clearcoat: 1,
          clearcoatRoughness: 0.05,
          iridescence: 0.7,
          iridescenceIOR: 1.35,
          envMapIntensity: 1.6,
          side: THREE.DoubleSide,
          depthWrite: false,
        });
        const edge = new THREE.LineBasicMaterial({
          color: 0xd8f3ff,
          transparent: true,
          opacity: 0.75,
        });
        const gold = new THREE.MeshStandardMaterial({
          color: 0xf5b301,
          emissive: 0xffa600,
          emissiveIntensity: 0.22,
          roughness: 0.2,
          metalness: 1,
          envMapIntensity: 1.4,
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

        // Soft cyan pool of light under the staircase.
        const floorTex = fx.glowTexture(THREE, "rgba(120,220,255,0.9)", "rgba(25,181,232,0)");
        const floor = new THREE.Mesh(
          new THREE.PlaneGeometry(13, 7),
          new THREE.MeshBasicMaterial({
            map: floorTex,
            transparent: true,
            opacity: 0.45,
            blending: THREE.AdditiveBlending,
            depthWrite: false,
          }),
        );
        floor.rotation.x = -Math.PI / 2;
        floor.position.y = 0.01;
        group.add(floor);

        // A beam of light rising from the gold step.
        const beam = new THREE.Mesh(
          new THREE.CylinderGeometry(0.95, 0.72, 5.5, 32, 1, true),
          new THREE.MeshBasicMaterial({
            map: fx.beamTexture(THREE),
            transparent: true,
            opacity: 0.5,
            blending: THREE.AdditiveBlending,
            depthWrite: false,
            side: THREE.DoubleSide,
          }),
        );
        beam.position.set(top.x, topH + 2.75, 0);
        group.add(beam);

        // The coin: what everyone is climbing towards, with the club emblem on both faces.
        const face = new THREE.MeshStandardMaterial({
          map: fx.coinFaceTexture(THREE),
          roughness: 0.3,
          metalness: 0.85,
          envMapIntensity: 1.3,
          emissive: 0xffb700,
          emissiveIntensity: 0.12,
        });
        const coin = new THREE.Mesh(new THREE.CylinderGeometry(0.66, 0.66, 0.14, 64), [
          gold,
          face,
          face,
        ]);
        coin.rotation.x = Math.PI / 2;
        const coinSpin = new THREE.Group();
        coinSpin.add(coin);
        const coinHolder = new THREE.Group();
        coinHolder.add(coinSpin);
        const halo = new THREE.Sprite(
          new THREE.SpriteMaterial({
            map: fx.glowTexture(THREE),
            blending: THREE.AdditiveBlending,
            depthWrite: false,
            transparent: true,
            opacity: 0.85,
          }),
        );
        halo.scale.set(3.6, 3.6, 1);
        coinHolder.add(halo);
        const ringMat = new THREE.MeshBasicMaterial({
          color: 0xffe27a,
          transparent: true,
          opacity: 0.7,
        });
        const ring = new THREE.Mesh(new THREE.TorusGeometry(1.0, 0.022, 8, 96), ringMat);
        const ring2 = new THREE.Mesh(new THREE.TorusGeometry(1.25, 0.012, 8, 96), ringMat);
        coinHolder.add(ring, ring2);
        // Three little moons orbiting the coin.
        const moons: T.Mesh[] = [];
        for (let i = 0; i < 3; i++) {
          const m = new THREE.Mesh(new THREE.SphereGeometry(0.07, 16, 16), gold);
          coinHolder.add(m);
          moons.push(m);
        }
        coinHolder.position.set(top.x, topH + 1.4, 0);
        group.add(coinHolder);

        // Sparks drifting upward, gold and white.
        const dot = fx.dotTexture(THREE);
        const N = 110;
        const pos = new Float32Array(N * 3);
        const col = new Float32Array(N * 3);
        const speed = new Float32Array(N);
        const goldC = new THREE.Color(0xffd65a);
        const whiteC = new THREE.Color(0xffffff);
        const cyanC = new THREE.Color(0x9fe8ff);
        for (let i = 0; i < N; i++) {
          pos[i * 3] = (Math.random() - 0.5) * 12;
          pos[i * 3 + 1] = Math.random() * 7.5;
          pos[i * 3 + 2] = (Math.random() - 0.5) * 6;
          speed[i] = 0.15 + Math.random() * 0.4;
          const c = [goldC, whiteC, cyanC][i % 3]!;
          col.set([c.r, c.g, c.b], i * 3);
        }
        const sparkGeo = new THREE.BufferGeometry();
        sparkGeo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
        sparkGeo.setAttribute("color", new THREE.BufferAttribute(col, 3));
        const sparkMat = new THREE.PointsMaterial({
          size: 0.16,
          map: dot,
          vertexColors: true,
          transparent: true,
          opacity: 0.9,
          depthWrite: false,
          blending: THREE.AdditiveBlending,
        });
        group.add(new THREE.Points(sparkGeo, sparkMat));

        // A burst of gold from the coin when someone clicks the hero.
        const B = 90;
        const bPos = new Float32Array(B * 3);
        const bVel = new Float32Array(B * 3);
        let burstT = -10;
        const burstGeo = new THREE.BufferGeometry();
        burstGeo.setAttribute("position", new THREE.BufferAttribute(bPos, 3));
        const burstMat = new THREE.PointsMaterial({
          size: 0.2,
          map: dot,
          color: 0xffd65a,
          transparent: true,
          opacity: 0,
          depthWrite: false,
          blending: THREE.AdditiveBlending,
        });
        group.add(new THREE.Points(burstGeo, burstMat));
        let spinBoost = 0;
        const burst = (t: number) => {
          const o = coinHolder.position;
          for (let i = 0; i < B; i++) {
            bPos.set([o.x, o.y, o.z], i * 3);
            const a = Math.random() * Math.PI * 2;
            const u = Math.random() * 2 - 1;
            const r = Math.sqrt(1 - u * u);
            const sp = 2 + Math.random() * 3.5;
            bVel.set([Math.cos(a) * r * sp, Math.abs(u) * sp + 1.5, Math.sin(a) * r * sp], i * 3);
          }
          burstT = t;
          spinBoost = 14;
        };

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

        const still = fx.prefersStill();
        let tx = 0;
        let ty = 0;
        const onMove = (e: PointerEvent) => {
          tx = (e.clientX / window.innerWidth - 0.5) * 2;
          ty = (e.clientY / window.innerHeight - 0.5) * 2;
        };
        const clock = new THREE.Clock();
        const onDown = (e: PointerEvent) => {
          const t = e.target as HTMLElement | null;
          if (t?.closest(".hero") && !t.closest("a,button,input")) burst(clock.getElapsedTime());
        };
        if (!still) {
          window.addEventListener("pointermove", onMove, { passive: true });
          window.addEventListener("pointerdown", onDown, { passive: true });
        }

        let raf = 0;
        let visible = true;
        const io = new IntersectionObserver(([e]) => (visible = e?.isIntersecting ?? true));
        io.observe(el);
        let last = 0;

        const frame = () => {
          raf = requestAnimationFrame(frame);
          if (!visible || document.hidden) return;
          const t = clock.getElapsedTime();
          const dt = Math.min(t - last, 0.05);
          last = t;
          // Camera glides in on load.
          const ci = Math.min(1, t / 1.8);
          const ce = 1 - Math.pow(1 - ci, 3);
          camera.position.lerpVectors(camFrom, camTo, ce);
          camera.lookAt(look);
          // Steps rise into place, then breathe.
          steps.forEach((s, i) => {
            const intro = Math.min(1, Math.max(0, (t - 0.2 - i * 0.14) / 0.7));
            const ease = 1 - Math.pow(1 - intro, 3);
            s.mesh.scale.y = Math.max(0.001, ease);
            s.mesh.position.y = s.baseY * ease + Math.sin(t * 1.1 + s.phase) * 0.06;
          });
          const appear = Math.min(1, Math.max(0, (t - 1) / 0.6));
          coinHolder.scale.setScalar(Math.max(0.001, appear));
          beam.scale.set(1, Math.max(0.001, appear), 1);
          (beam.material as T.MeshBasicMaterial).opacity = 0.32 + Math.sin(t * 2) * 0.1;
          coinHolder.position.y = topH + 1.4 + Math.sin(t * 1.4) * 0.14;
          spinBoost *= 0.96;
          coinSpin.rotation.y += dt * (1.3 + spinBoost);
          coin.rotation.z = -tx * 0.25;
          halo.material.opacity = 0.65 + Math.sin(t * 2.2) * 0.2;
          ring.rotation.x = Math.PI / 2 + Math.sin(t * 0.8) * 0.5;
          ring.rotation.y = t * 0.6;
          ring2.rotation.x = Math.PI / 2 - Math.sin(t * 0.6) * 0.6;
          ring2.rotation.z = -t * 0.4;
          moons.forEach((m, i) => {
            const a = t * (1.2 + i * 0.35) + (i * Math.PI * 2) / 3;
            m.position.set(Math.cos(a) * 1.15, Math.sin(a * 1.3) * 0.35, Math.sin(a) * 1.15);
          });
          sweep.position.set(Math.sin(t * 0.55) * 4.6, 2.4, 2.2);
          floor.material.opacity = 0.38 + Math.sin(t * 0.9) * 0.08;
          const p = sparkGeo.getAttribute("position") as T.BufferAttribute;
          for (let i = 0; i < N; i++) {
            let y = p.getY(i) + speed[i]! * dt * 2.2;
            if (y > 7.5) y = 0;
            p.setY(i, y);
            p.setX(i, p.getX(i) + Math.sin(t + i) * dt * 0.08);
          }
          p.needsUpdate = true;
          const age = t - burstT;
          if (age < 2.2) {
            for (let i = 0; i < B; i++) {
              bVel[i * 3 + 1]! -= 4.5 * dt;
              bPos[i * 3]! += bVel[i * 3]! * dt;
              bPos[i * 3 + 1]! += bVel[i * 3 + 1]! * dt;
              bPos[i * 3 + 2]! += bVel[i * 3 + 2]! * dt;
            }
            burstGeo.getAttribute("position").needsUpdate = true;
            burstMat.opacity = Math.max(0, 1 - age / 2.2);
          } else burstMat.opacity = 0;
          group.rotation.y += (tx * 0.22 - group.rotation.y) * 0.05;
          group.rotation.x += (ty * 0.08 - group.rotation.x) * 0.05;
          renderer.render(scene, camera);
        };
        if (still) {
          camera.position.copy(camTo);
          camera.lookAt(look);
          steps.forEach((s) => (s.mesh.position.y = s.baseY));
          coinSpin.rotation.y = 0.5;
          renderer.render(scene, camera);
        } else {
          // A celebratory burst once the coin has appeared.
          window.setTimeout(() => !disposed && burst(clock.getElapsedTime()), 1700);
          frame();
        }

        cleanup = () => {
          cancelAnimationFrame(raf);
          ro.disconnect();
          io.disconnect();
          window.removeEventListener("pointermove", onMove);
          window.removeEventListener("pointerdown", onDown);
          scene.traverse((o) => {
            const m = o as T.Mesh;
            m.geometry?.dispose?.();
            const mats = Array.isArray(m.material) ? m.material : m.material ? [m.material] : [];
            for (const mat of mats) {
              (mat as T.MeshBasicMaterial).map?.dispose();
              mat.dispose();
            }
          });
          env.dispose();
          dot.dispose();
          renderer.dispose();
          renderer.domElement.remove();
        };
      } catch (err) {
        console.warn("[RiseScene]", err);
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
