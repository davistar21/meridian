"use client";

import type { IncidentSummary } from "@meridian/core";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import { Banner, StatusBadge } from "@/components/meridian";
import { Skeleton } from "@/components/ui/skeleton";
import { api } from "@/lib/api/endpoints";
import { fill } from "@/lib/incidents/format";
import { getMessages } from "@/messages";
import { groupByPlace, project, type PlaceGroup, type Severity } from "./groups";

const m = getMessages();
const t = m.map;

const COLOURS: Record<Severity, string> = {
  duress: "#a3123a",
  review: "#173ca6",
  reviewed: "#9aa3b2",
};

type Load = { kind: "loading" } | { kind: "error" } | { kind: "ready"; items: IncidentSummary[] };

/** Situation-room overview: incident columns per place, with the same data as a list. */
export function MapView() {
  const [load, setLoad] = useState<Load>({ kind: "loading" });

  useEffect(() => {
    let current = true;
    api.incidents.list({ limit: 100 }).then(
      (res) => current && setLoad({ kind: "ready", items: res.data.items }),
      () => current && setLoad({ kind: "error" }),
    );
    return () => {
      current = false;
    };
  }, []);

  const groups = useMemo(() => (load.kind === "ready" ? groupByPlace(load.items) : []), [load]);
  const wardOnly = load.kind === "ready" && load.items.some((i) => i.location.precision === "ward");

  if (load.kind === "error") return <Banner tone="error">{t.loadFailed}</Banner>;
  if (load.kind === "loading") return <Skeleton className="h-[480px] w-full rounded-xl" />;
  if (groups.length === 0) return <p className="text-ink-2">{t.empty}</p>;

  return (
    <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_20rem]">
      <div className="flex flex-col gap-2">
        <Scene groups={groups} />
        <ul className="flex flex-wrap gap-4 text-sm" aria-label="Legend">
          {(Object.keys(COLOURS) as Severity[]).map((s) => (
            <li key={s} className="flex items-center gap-2">
              <span
                aria-hidden="true"
                className="inline-block size-3 rounded-sm"
                style={{ background: COLOURS[s] }}
              />
              {t.legend[s]}
            </li>
          ))}
        </ul>
        {wardOnly && <p className="text-xs text-ink-2">{t.wardOnly}</p>}
      </div>
      <section aria-labelledby="map-places">
        <h2 id="map-places" className="font-serif text-xl font-semibold">
          {t.places}
        </h2>
        <ol className="mt-2 flex flex-col gap-2" data-testid="map-places">
          {groups.map((g) => (
            <li key={g.key} className="rounded-xl border border-line bg-surface p-3">
              <div className="flex items-start justify-between gap-2">
                <span className="font-semibold">{g.name ?? t.unnamed}</span>
                {g.severity === "duress" ? (
                  <StatusBadge kind="duress" />
                ) : (
                  <span
                    aria-hidden="true"
                    className="mt-1.5 inline-block size-3 shrink-0 rounded-sm"
                    style={{ background: COLOURS[g.severity] }}
                  />
                )}
              </div>
              <p className="text-xs text-ink-2">
                {fill(t.placeSummary, { incidents: g.incidents.length, witnesses: g.witnesses })}
              </p>
              <ul className="mt-1 text-sm">
                {g.incidents.map((i) => (
                  <li key={i.id}>
                    <Link
                      href={`/dashboard/incidents/${i.id}`}
                      className="text-primary-700 underline-offset-4 hover:underline"
                    >
                      {m.incidentTypes[i.type]}
                    </Link>
                  </li>
                ))}
              </ul>
            </li>
          ))}
        </ol>
      </section>
    </div>
  );
}

/**
 * The WebGL view. Decorative for screen readers: the list beside it has the
 * same places and links. three.js needs no eval and no remote tiles, so it
 * runs under our CSP.
 */
function Scene({ groups }: { groups: PlaceGroup[] }) {
  const host = useRef<HTMLDivElement>(null);
  const [hover, setHover] = useState<{ x: number; y: number; g: PlaceGroup } | null>(null);
  const [failed, setFailed] = useState(false);
  const router = useRouter();

  useEffect(() => {
    const el = host.current;
    if (!el) return;
    let disposed = false;
    let cleanup = () => {};

    void (async () => {
      const THREE = await import("three");
      const { OrbitControls } = await import("three/examples/jsm/controls/OrbitControls.js");
      if (disposed) return;

      let renderer: InstanceType<typeof THREE.WebGLRenderer>;
      try {
        renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
      } catch {
        setFailed(true);
        return;
      }
      const width = () => el.clientWidth;
      const height = () => el.clientHeight;
      renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
      renderer.setSize(width(), height());
      el.appendChild(renderer.domElement);

      const scene = new THREE.Scene();
      const camera = new THREE.PerspectiveCamera(45, width() / height(), 0.1, 1000);
      camera.position.set(70, 90, 110);
      const controls = new OrbitControls(camera, renderer.domElement);
      controls.enableDamping = true;
      controls.maxPolarAngle = Math.PI / 2.1;
      controls.minDistance = 30;
      controls.maxDistance = 400;

      scene.add(new THREE.AmbientLight(0xffffff, 0.75));
      const sun = new THREE.DirectionalLight(0xffffff, 0.9);
      sun.position.set(60, 120, 40);
      scene.add(sun);

      const ground = new THREE.Mesh(
        new THREE.PlaneGeometry(160, 160),
        new THREE.MeshBasicMaterial({ color: 0xf6f7f9 }),
      );
      ground.rotation.x = -Math.PI / 2;
      scene.add(ground);
      const grid = new THREE.GridHelper(160, 16, 0xdde1e8, 0xdde1e8);
      grid.position.y = 0.02;
      scene.add(grid);

      const positions = project(groups);
      const bars: InstanceType<typeof THREE.Mesh>[] = [];
      const maxW = Math.max(...groups.map((g) => g.witnesses), 1);
      for (const g of groups) {
        const p = positions.get(g.key);
        if (!p) continue;
        const h = 4 + (g.witnesses / maxW) * 36;
        const bar = new THREE.Mesh(
          new THREE.BoxGeometry(3.2, h, 3.2),
          new THREE.MeshLambertMaterial({ color: COLOURS[g.severity] }),
        );
        bar.position.set(p.x, h / 2, p.z);
        bar.userData = { key: g.key };
        scene.add(bar);
        bars.push(bar);
      }

      const ray = new THREE.Raycaster();
      const pointer = new THREE.Vector2();
      const pick = (e: PointerEvent) => {
        const r = renderer.domElement.getBoundingClientRect();
        pointer.set(
          ((e.clientX - r.left) / r.width) * 2 - 1,
          -((e.clientY - r.top) / r.height) * 2 + 1,
        );
        ray.setFromCamera(pointer, camera);
        const hit = ray.intersectObjects(bars)[0];
        const key = hit?.object.userData.key as string | undefined;
        return {
          g: groups.find((x) => x.key === key),
          x: e.clientX - r.left,
          y: e.clientY - r.top,
        };
      };
      const onMove = (e: PointerEvent) => {
        const { g, x, y } = pick(e);
        setHover(g ? { g, x, y } : null);
        renderer.domElement.style.cursor = g ? "pointer" : "grab";
      };
      const onClick = (e: PointerEvent) => {
        const first = pick(e).g?.incidents[0];
        if (first) router.push(`/dashboard/incidents/${first.id}`);
      };
      renderer.domElement.addEventListener("pointermove", onMove);
      renderer.domElement.addEventListener("click", onClick);

      const resize = new ResizeObserver(() => {
        camera.aspect = width() / height();
        camera.updateProjectionMatrix();
        renderer.setSize(width(), height());
      });
      resize.observe(el);

      let frame = 0;
      const tick = () => {
        controls.update();
        renderer.render(scene, camera);
        frame = requestAnimationFrame(tick);
      };
      tick();

      cleanup = () => {
        cancelAnimationFrame(frame);
        resize.disconnect();
        renderer.domElement.removeEventListener("pointermove", onMove);
        renderer.domElement.removeEventListener("click", onClick);
        controls.dispose();
        scene.traverse((o) => {
          if (o instanceof THREE.Mesh) {
            o.geometry.dispose();
            (o.material as InstanceType<typeof THREE.Material>).dispose();
          }
        });
        renderer.dispose();
        renderer.domElement.remove();
      };
    })();

    return () => {
      disposed = true;
      cleanup();
    };
  }, [groups, router]);

  if (failed) return <Banner tone="info">{t.noWebgl}</Banner>;
  return (
    <div
      ref={host}
      aria-hidden="true"
      data-testid="map-canvas"
      className="relative h-[480px] w-full overflow-hidden rounded-xl border border-line bg-surface"
    >
      {hover && (
        <div
          className="pointer-events-none absolute z-10 rounded-lg bg-ink px-2 py-1 text-xs text-white"
          style={{ left: hover.x + 12, top: hover.y + 12 }}
        >
          {hover.g.name ?? t.unnamed} ·{" "}
          {fill(t.placeSummary, {
            incidents: hover.g.incidents.length,
            witnesses: hover.g.witnesses,
          })}
        </div>
      )}
    </div>
  );
}
