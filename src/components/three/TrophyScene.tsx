import { useEffect, useRef } from "react";
import type * as T from "three";

/**
 * Home hero centrepiece: a gold Radiant Toastmaster trophy on a navy plinth, slowly turning,
 * tilting toward the pointer, with a halo and rising sparks. Clicking it sends out a burst.
 * three.js loads on demand; if WebGL isn't available nothing is drawn.
 */
export function TrophyScene({ leading = false }: { leading?: boolean }) {
  const host = useRef<HTMLDivElement>(null);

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
        renderer.toneMappingExposure = 1.2;
        el.appendChild(renderer.domElement);

        const scene = new THREE.Scene();
        const env = await fx.studioEnvironment(THREE, renderer);
        if (disposed) {
          renderer.dispose();
          return;
        }
        scene.environment = env;

        const camera = new THREE.PerspectiveCamera(30, 1, 0.1, 50);
        camera.position.set(0, 1.9, 9.6);
        camera.lookAt(0, 1.55, 0);

        scene.add(new THREE.AmbientLight(0xdfeaff, 0.8));
        const key = new THREE.DirectionalLight(0xffffff, 2.4);
        key.position.set(-3, 6, 5);
        scene.add(key);
        const rim = new THREE.PointLight(0x19b5e8, 30, 14);
        rim.position.set(3, 2, -2.5);
        scene.add(rim);
        const warm = new THREE.PointLight(0xffd27a, 18, 10);
        warm.position.set(0, 3.4, 2);
        scene.add(warm);

        const gold = new THREE.MeshStandardMaterial({
          color: 0xf5b301,
          emissive: 0xff9d00,
          emissiveIntensity: 0.12,
          roughness: 0.18,
          metalness: 1,
          envMapIntensity: 1.5,
        });
        const navy = new THREE.MeshPhysicalMaterial({
          color: 0x061d52,
          roughness: 0.35,
          metalness: 0,
          envMapIntensity: 0.6,
          clearcoat: 1,
          clearcoatRoughness: 0.1,
        });

        const trophy = new THREE.Group();
        scene.add(trophy);

        // Plinth with a gold band.
        const plinth = new THREE.Mesh(new RoundedBoxGeometry(1.7, 0.5, 1.7, 4, 0.08), navy);
        plinth.position.y = 0.25;
        const plinth2 = new THREE.Mesh(new RoundedBoxGeometry(1.3, 0.3, 1.3, 4, 0.06), navy);
        plinth2.position.y = 0.65;
        const band = new THREE.Mesh(new RoundedBoxGeometry(1.74, 0.08, 1.74, 2, 0.03), gold);
        band.position.y = 0.4;
        trophy.add(plinth, plinth2, band);

        // Cup, stem and foot, turned on a lathe.
        const profile = [
          [0.0, 0.8],
          [0.42, 0.8],
          [0.42, 0.88],
          [0.16, 0.95],
          [0.1, 1.15],
          [0.1, 1.35],
          [0.2, 1.45],
          [0.56, 1.75],
          [0.68, 2.2],
          [0.72, 2.62],
          [0.78, 2.66],
          [0.66, 2.66],
          [0.6, 2.25],
          [0.48, 1.85],
          [0.0, 1.62],
        ].map(([x, y]) => new THREE.Vector2(x, y));
        const cup = new THREE.Mesh(new THREE.LatheGeometry(profile, 72), gold);
        trophy.add(cup);
        for (const side of [-1, 1]) {
          const handle = new THREE.Mesh(
            new THREE.TorusGeometry(0.32, 0.055, 16, 48, Math.PI * 1.15),
            gold,
          );
          handle.position.set(side * 0.78, 2.18, 0);
          handle.rotation.z = side === 1 ? -Math.PI * 0.55 : Math.PI * 1.55;
          if (side === -1) handle.rotation.y = Math.PI;
          trophy.add(handle);
        }
        // A star on top.
        const starShape = new THREE.Shape();
        for (let i = 0; i < 10; i++) {
          const a = Math.PI / 2 + (i * Math.PI) / 5;
          const r = i % 2 ? 0.13 : 0.3;
          const fn = i === 0 ? "moveTo" : "lineTo";
          starShape[fn](Math.cos(a) * r, Math.sin(a) * r);
        }
        const star = new THREE.Mesh(
          new THREE.ExtrudeGeometry(starShape, {
            depth: 0.08,
            bevelEnabled: true,
            bevelSize: 0.025,
            bevelThickness: 0.025,
            bevelSegments: 2,
          }),
          gold,
        );
        star.position.set(0, 3.08, -0.04);
        trophy.add(star);

        const halo = new THREE.Sprite(
          new THREE.SpriteMaterial({
            map: fx.glowTexture(THREE),
            blending: THREE.AdditiveBlending,
            depthWrite: false,
            transparent: true,
            opacity: leading ? 0.95 : 0.7,
          }),
        );
        halo.scale.set(4.2, 4.2, 1);
        halo.position.set(0, 2.2, -0.6);
        scene.add(halo);

        // Orbit ring of light around the cup.
        const ring = new THREE.Mesh(
          new THREE.TorusGeometry(1.25, 0.012, 8, 120),
          new THREE.MeshBasicMaterial({ color: 0xffe27a, transparent: true, opacity: 0.6 }),
        );
        ring.position.y = 2.0;
        scene.add(ring);

        // Rising sparks.
        const dot = fx.dotTexture(THREE);
        const N = 60;
        const pos = new Float32Array(N * 3);
        const speed = new Float32Array(N);
        for (let i = 0; i < N; i++) {
          const a = Math.random() * Math.PI * 2;
          const r = 0.6 + Math.random() * 1.6;
          pos.set([Math.cos(a) * r, Math.random() * 4, Math.sin(a) * r], i * 3);
          speed[i] = 0.2 + Math.random() * 0.5;
        }
        const sparkGeo = new THREE.BufferGeometry();
        sparkGeo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
        const sparkMat = new THREE.PointsMaterial({
          size: 0.12,
          map: dot,
          color: 0xffe08a,
          transparent: true,
          opacity: 0.9,
          depthWrite: false,
          blending: THREE.AdditiveBlending,
        });
        scene.add(new THREE.Points(sparkGeo, sparkMat));

        // Burst on click.
        const B = 70;
        const bPos = new Float32Array(B * 3);
        const bVel = new Float32Array(B * 3);
        let burstT = -10;
        let spin = 0;
        const burstGeo = new THREE.BufferGeometry();
        burstGeo.setAttribute("position", new THREE.BufferAttribute(bPos, 3));
        const burstMat = new THREE.PointsMaterial({
          size: 0.16,
          map: dot,
          color: 0xffd65a,
          transparent: true,
          opacity: 0,
          depthWrite: false,
          blending: THREE.AdditiveBlending,
        });
        scene.add(new THREE.Points(burstGeo, burstMat));

        const resize = () => {
          const w = el.clientWidth || 1;
          const h = el.clientHeight || 1;
          renderer.setSize(w, h, false);
          camera.aspect = w / h;
          // Narrow stages: step back so the handles stay in frame.
          const z = camera.aspect < 0.9 ? Math.min(13, (9.6 * 0.9) / camera.aspect) : 9.6;
          camera.position.set(0, 1.9, z);
          camera.lookAt(0, 1.55, 0);
          camera.updateProjectionMatrix();
        };
        const ro = new ResizeObserver(resize);
        ro.observe(el);
        resize();

        const still = fx.prefersStill();
        const clock = new THREE.Clock();
        let tx = 0;
        let ty = 0;
        const onMove = (e: PointerEvent) => {
          const r = el.getBoundingClientRect();
          tx = Math.max(-1, Math.min(1, ((e.clientX - r.left) / r.width - 0.5) * 2));
          ty = Math.max(-1, Math.min(1, ((e.clientY - r.top) / r.height - 0.5) * 2));
        };
        const onClick = () => {
          for (let i = 0; i < B; i++) {
            bPos.set([0, 2.3, 0], i * 3);
            const a = Math.random() * Math.PI * 2;
            const sp = 1.6 + Math.random() * 2.6;
            bVel.set([Math.cos(a) * sp, 1.5 + Math.random() * 2.5, Math.sin(a) * sp], i * 3);
          }
          burstT = clock.getElapsedTime();
          spin = 9;
        };
        if (!still) {
          window.addEventListener("pointermove", onMove, { passive: true });
          el.addEventListener("pointerdown", onClick);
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
          const intro = Math.min(1, t / 1.2);
          const ease = 1 - Math.pow(1 - intro, 3);
          trophy.scale.setScalar(0.6 + 0.4 * ease);
          trophy.position.y = -1.2 * (1 - ease) + Math.sin(t * 1.3) * 0.05;
          spin *= 0.95;
          trophy.rotation.y += dt * (0.45 + spin + tx * 0.5);
          trophy.rotation.x += (ty * 0.12 - trophy.rotation.x) * 0.06;
          trophy.rotation.z += (-tx * 0.08 - trophy.rotation.z) * 0.06;
          star.rotation.y = t * 1.6;
          halo.material.opacity = (leading ? 0.85 : 0.6) + Math.sin(t * 2) * 0.15;
          ring.rotation.x = Math.PI / 2 + Math.sin(t * 0.7) * 0.35;
          ring.rotation.z = t * 0.5;
          const p = sparkGeo.getAttribute("position") as T.BufferAttribute;
          for (let i = 0; i < N; i++) {
            let y = p.getY(i) + speed[i]! * dt;
            if (y > 4) y = 0;
            p.setY(i, y);
          }
          p.needsUpdate = true;
          const age = t - burstT;
          if (age < 1.8) {
            for (let i = 0; i < B; i++) {
              bVel[i * 3 + 1]! -= 4 * dt;
              bPos[i * 3]! += bVel[i * 3]! * dt;
              bPos[i * 3 + 1]! += bVel[i * 3 + 1]! * dt;
              bPos[i * 3 + 2]! += bVel[i * 3 + 2]! * dt;
            }
            burstGeo.getAttribute("position").needsUpdate = true;
            burstMat.opacity = Math.max(0, 1 - age / 1.8);
          } else burstMat.opacity = 0;
          renderer.render(scene, camera);
        };
        if (still) {
          trophy.rotation.y = -0.4;
          renderer.render(scene, camera);
        } else frame();

        cleanup = () => {
          cancelAnimationFrame(raf);
          ro.disconnect();
          io.disconnect();
          window.removeEventListener("pointermove", onMove);
          el.removeEventListener("pointerdown", onClick);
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
        console.warn("[TrophyScene]", err);
      }
    })();

    return () => {
      disposed = true;
      cleanup();
    };
  }, [leading]);

  return <div ref={host} className="trophy3d" title="Radiant Toastmaster of the Month" />;
}
