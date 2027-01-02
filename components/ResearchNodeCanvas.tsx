"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { motion } from "motion/react";
import {
  Sparkles,
  Database,
  FileText,
  GitMerge,
  Zap,
  ShieldAlert,
  Play,
  Maximize2,
  ZoomIn,
  ZoomOut,
  Eye,
  EyeOff,
  AlertTriangle,
  Crosshair,
  Activity,
} from "lucide-react";
import {
  buildResearchCanvasGraph,
  computeActiveCircuit,
  computePinchTransform,
  computeStageFromProgressMessage,
  type CanvasEdge,
  type CanvasNode,
  type CanvasTone,
} from "@/lib/canvasGraph";
import type { IdeaRunResult } from "@/lib/types";

interface ResearchNodeCanvasProps {
  run: IdeaRunResult;
  isRunning: boolean;
  progressMessage: string | null;
  selectedNodeId: string | null;
  replayToken: number;
  onSelectNode: (node: CanvasNode | null) => void;
  onTriggerReplay: () => void;
}

interface Point {
  x: number;
  y: number;
}

interface EdgeGeometry {
  edge: CanvasEdge;
  sx: number;
  sy: number;
  c1x: number;
  c1y: number;
  c2x: number;
  c2y: number;
  tx: number;
  ty: number;
  pathD: string;
  midX: number;
  midY: number;
}

interface Particle {
  edgeId: string;
  t: number;
  speed: number;
  size: number;
  tone: CanvasTone;
  isCrossDomain: boolean;
  isKilled: boolean;
}

interface Shockwave {
  x: number;
  y: number;
  radius: number;
  maxRadius: number;
  alpha: number;
  color: string;
}

const TONE_HEX: Record<CanvasTone, string> = {
  cyan: "#22D3EE",
  violet: "#A78BFA",
  crimson: "#F43F5E",
  slate: "#64748B",
};

const STAGE_HEADERS: Array<{ stage: 0 | 1 | 2 | 3 | 4; x: number; label: string }> = [
  { stage: 0, x: 70, label: "01 IDEA" },
  { stage: 1, x: 375, label: "02 RETRIEVAL" },
  { stage: 2, x: 685, label: "03 EXTRACTED EVIDENCE" },
  { stage: 3, x: 1150, label: "04 CONNECTION BRIDGE" },
  { stage: 4, x: 1590, label: "05 SHIPPED & KILLED" },
];

function evalCubicBezier(
  t: number,
  p0: number,
  p1: number,
  p2: number,
  p3: number
): number {
  const mt = 1 - t;
  return (
    mt * mt * mt * p0 +
    3 * mt * mt * t * p1 +
    3 * mt * t * t * p2 +
    t * t * t * p3
  );
}

function getNodeIcon(kind: CanvasNode["kind"]) {
  switch (kind) {
    case "idea":
      return Sparkles;
    case "source":
      return Database;
    case "paper":
      return FileText;
    case "bridge":
      return GitMerge;
    case "lead":
      return Zap;
    case "killed":
      return ShieldAlert;
  }
}

export default function ResearchNodeCanvas({
  run,
  isRunning,
  progressMessage,
  selectedNodeId,
  replayToken,
  onSelectNode,
  onTriggerReplay,
}: ResearchNodeCanvasProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const bgCanvasRef = useRef<HTMLCanvasElement | null>(null);

  const graph = useMemo(() => buildResearchCanvasGraph(run), [run]);

  const [showKilled, setShowKilled] = useState(true);
  const [hoveredNodeId, setHoveredNodeId] = useState<string | null>(null);
  const [prefersReducedMotion, setPrefersReducedMotion] = useState(false);

  // Camera transform: screenX = worldX * scale + pan.x (nodes are fixed; canvas pans & pinch-zooms)
  const [scale, setScale] = useState(0.72);
  const [pan, setPan] = useState<Point>({ x: 32, y: 76 });
  const [isPanning, setIsPanning] = useState(false);

  // Stage-by-stage activation choreography state (only active during replay wave!)
  const [isReplaying, setIsReplaying] = useState(false);
  const [replayStage, setReplayStage] = useState<0 | 1 | 2 | 3 | 4>(0);
  const [pulseWaveStage, setPulseWaveStage] = useState<number>(-1);

  const liveStage = useMemo(
    () => (isRunning ? computeStageFromProgressMessage(progressMessage) : 0),
    [isRunning, progressMessage]
  );

  // Detect prefers-reduced-motion
  useEffect(() => {
    if (typeof window === "undefined") return;
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    const update = () => setPrefersReducedMotion(mq.matches);
    const raf = requestAnimationFrame(update);
    mq.addEventListener("change", update);
    return () => {
      cancelAnimationFrame(raf);
      mq.removeEventListener("change", update);
    };
  }, []);

  // Fit graph nicely inside viewport with clearance for top floating prompt bar & bottom HUD
  const fitToViewport = useCallback(() => {
    const el = containerRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;

    const topPad = rect.width < 768 ? 114 : 108;
    const bottomPad = rect.width < 768 ? 132 : 92;
    const sidePad = rect.width < 768 ? 18 : 38;

    const availW = Math.max(260, rect.width - sidePad * 2);
    const availH = Math.max(260, rect.height - topPad - bottomPad);

    const contentMinX = 48;
    const contentMaxX = 1910;
    const contentW = contentMaxX - contentMinX;
    const contentH = graph.height;

    const rawScale = Math.min(availW / contentW, availH / contentH);
    const clampedScale = Math.max(0.38, Math.min(0.98, rawScale));

    const panX = Math.round(
      sidePad + (availW - contentW * clampedScale) / 2 - contentMinX * clampedScale
    );
    const panY = Math.round(topPad + (availH - contentH * clampedScale) / 2);

    setScale(Number(clampedScale.toFixed(3)));
    setPan({ x: panX, y: panY });
  }, [graph.height]);

  useEffect(() => {
    fitToViewport();
    const el = containerRef.current;
    if (!el || typeof ResizeObserver === "undefined") {
      window.addEventListener("resize", fitToViewport);
      return () => window.removeEventListener("resize", fitToViewport);
    }
    const ro = new ResizeObserver(() => fitToViewport());
    ro.observe(el);
    return () => ro.disconnect();
  }, [fitToViewport, run.ideaId]);

  // Stage-by-stage activation choreography wave (0 -> 1 -> 2 -> 3 -> 4 -> settle to dormant)
  useEffect(() => {
    if (isRunning || prefersReducedMotion) return;

    const timers: ReturnType<typeof setTimeout>[] = [];
    timers.push(
      setTimeout(() => {
        setIsReplaying(true);
        setReplayStage(0);
        setPulseWaveStage(0);
      }, 0)
    );

    const delays = [520, 1120, 1740, 2380];
    delays.forEach((ms, idx) => {
      const nextStage = (idx + 1) as 1 | 2 | 3 | 4;
      timers.push(
        setTimeout(() => {
          setReplayStage(nextStage);
          setPulseWaveStage(nextStage);
        }, ms)
      );
    });

    // Settle cleanly back to dormant standby once the wave finishes
    timers.push(
      setTimeout(() => {
        setPulseWaveStage(-1);
        setIsReplaying(false);
      }, 3350)
    );

    return () => {
      timers.forEach((t) => clearTimeout(t));
    };
  }, [replayToken, run.ideaId, run.createdAt, isRunning, prefersReducedMotion]);

  // Filter visible nodes & edges based on showKilled toggle
  const killedComboIds = useMemo(() => {
    const s = new Set<string>();
    for (const c of run.killedCombos) s.add(c.id);
    return s;
  }, [run.killedCombos]);

  const visibleNodes = useMemo(() => {
    if (showKilled) return graph.nodes;
    return graph.nodes.filter((n) => {
      if (n.kind === "killed") return false;
      if (n.kind === "bridge" && n.comboId && killedComboIds.has(n.comboId)) return false;
      return true;
    });
  }, [graph.nodes, showKilled, killedComboIds]);

  const visibleNodeIdSet = useMemo(
    () => new Set(visibleNodes.map((n) => n.id)),
    [visibleNodes]
  );

  const visibleEdges = useMemo(() => {
    return graph.edges.filter(
      (e) =>
        visibleNodeIdSet.has(e.sourceId) &&
        visibleNodeIdSet.has(e.targetId) &&
        (showKilled || !e.isKilledPath)
    );
  }, [graph.edges, visibleNodeIdSet, showKilled]);

  // Fixed node positions (nodes are intentionally non-movable)
  const nodePositionMap = useMemo(() => {
    const map = new Map<string, { x: number; y: number; w: number; h: number }>();
    for (const n of visibleNodes) {
      map.set(n.id, {
        x: n.x,
        y: n.y,
        w: n.width,
        h: n.height,
      });
    }
    return map;
  }, [visibleNodes]);

  // Compute Bezier geometries for all visible edges
  const edgeGeometries = useMemo<EdgeGeometry[]>(() => {
    const out: EdgeGeometry[] = [];
    for (const edge of visibleEdges) {
      const src = nodePositionMap.get(edge.sourceId);
      const dst = nodePositionMap.get(edge.targetId);
      if (!src || !dst) continue;

      const sx = src.x + src.w;
      const sy = src.y + src.h / 2;
      const tx = dst.x;
      const ty = dst.y + dst.h / 2;
      const dx = Math.max(68, Math.abs(tx - sx) * 0.48);
      const c1x = sx + dx;
      const c1y = sy;
      const c2x = tx - dx;
      const c2y = ty;

      const pathD = `M ${sx} ${sy} C ${c1x} ${c1y}, ${c2x} ${c2y}, ${tx} ${ty}`;
      const midX = evalCubicBezier(0.5, sx, c1x, c2x, tx);
      const midY = evalCubicBezier(0.5, sy, c1y, c2y, ty);

      out.push({ edge, sx, sy, c1x, c1y, c2x, c2y, tx, ty, pathD, midX, midY });
    }
    return out;
  }, [visibleEdges, nodePositionMap]);

  // Active-only circuit state machine: ONLY active stages or hovered/selected circuits light up!
  const focusNodeId = hoveredNodeId || selectedNodeId;
  const circuit = useMemo(
    () =>
      computeActiveCircuit({
        nodes: visibleNodes,
        edges: visibleEdges,
        isRunning,
        liveStage,
        isReplaying: isReplaying && !focusNodeId,
        replayStage,
        focusNodeId,
        progressMessage,
      }),
    [
      visibleNodes,
      visibleEdges,
      isRunning,
      liveStage,
      isReplaying,
      replayStage,
      focusNodeId,
      progressMessage,
    ]
  );

  // Refs synced to animation loop so 60fps <canvas> never re-initializes
  const animStateRef = useRef({
    edgeGeometries,
    visibleNodes,
    nodePositionMap,
    pan,
    scale,
    isRunning,
    circuit,
    prefersReducedMotion,
  });

  useEffect(() => {
    animStateRef.current = {
      edgeGeometries,
      visibleNodes,
      nodePositionMap,
      pan,
      scale,
      isRunning,
      circuit,
      prefersReducedMotion,
    };
  }, [
    edgeGeometries,
    visibleNodes,
    nodePositionMap,
    pan,
    scale,
    isRunning,
    circuit,
    prefersReducedMotion,
  ]);

  const shockwavesRef = useRef<Shockwave[]>([]);
  const particlesRef = useRef<Particle[]>([]);

  // Spawn shockwave rings on newly activated stage nodes during replay / live runs
  useEffect(() => {
    if (prefersReducedMotion || pulseWaveStage < 0) return;
    const { visibleNodes: vNodes, nodePositionMap: posMap } = animStateRef.current;
    for (const n of vNodes) {
      if (n.stage === pulseWaveStage) {
        const pos = posMap.get(n.id);
        if (!pos) continue;
        shockwavesRef.current.push({
          x: pos.x + pos.w / 2,
          y: pos.y + pos.h / 2,
          radius: 18,
          maxRadius: Math.max(pos.w, pos.h) * 0.68,
          alpha: 0.72,
          color: TONE_HEX[n.tone],
        });
      }
    }
    // Inject synchronized pulse wave along edges entering this stage
    const { edgeGeometries: geos } = animStateRef.current;
    for (const g of geos) {
      if (g.edge.stage === pulseWaveStage) {
        particlesRef.current.push({
          edgeId: g.edge.id,
          t: 0.01,
          speed: g.edge.isCrossDomain ? 0.018 : 0.015,
          size: g.edge.isCrossDomain ? 5.0 : 4.1,
          tone: g.edge.tone,
          isCrossDomain: Boolean(g.edge.isCrossDomain),
          isKilled: Boolean(g.edge.isKilledPath),
        });
      }
    }
  }, [pulseWaveStage, prefersReducedMotion]);

  // Spawn a crisp pulse burst when focusing a node
  useEffect(() => {
    if (prefersReducedMotion || !focusNodeId) return;
    const { visibleNodes: vNodes, nodePositionMap: posMap } = animStateRef.current;
    const target = vNodes.find((n) => n.id === focusNodeId);
    const pos = target ? posMap.get(target.id) : null;
    if (target && pos) {
      shockwavesRef.current.push({
        x: pos.x + pos.w / 2,
        y: pos.y + pos.h / 2,
        radius: 16,
        maxRadius: Math.max(pos.w, pos.h) * 0.64,
        alpha: 0.62,
        color: TONE_HEX[target.tone],
      });
    }
  }, [focusNodeId, prefersReducedMotion]);

  // Seed particles for edges (drawn ONLY when edge is in circuit.firingEdgeIds!)
  useEffect(() => {
    const seeded: Particle[] = [];
    edgeGeometries.forEach((g, idx) => {
      const count = g.edge.isKilledPath ? 1 : g.edge.isCrossDomain ? 3 : 2;
      for (let i = 0; i < count; i++) {
        seeded.push({
          edgeId: g.edge.id,
          t: (i / count + ((idx * 0.17) % 1)) % 1,
          speed: g.edge.isKilledPath
            ? 0.0055
            : g.edge.isCrossDomain
              ? 0.0095
              : 0.0072,
          size: g.edge.isKilledPath ? 2.6 : g.edge.isCrossDomain ? 4.4 : 3.4,
          tone: g.edge.tone,
          isCrossDomain: Boolean(g.edge.isCrossDomain),
          isKilled: Boolean(g.edge.isKilledPath),
        });
      }
    });
    particlesRef.current = seeded;
  }, [edgeGeometries]);

  // 60fps HTML5 2D canvas animation loop (obsidian grid + active-only comet pulses + shockwaves)
  useEffect(() => {
    const canvas = bgCanvasRef.current;
    const container = containerRef.current;
    if (!canvas || !container) return;

    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    let rafId = 0;

    const syncSize = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const rect = container.getBoundingClientRect();
      const targetW = Math.max(1, Math.floor(rect.width * dpr));
      const targetH = Math.max(1, Math.floor(rect.height * dpr));
      if (canvas.width !== targetW || canvas.height !== targetH) {
        canvas.width = targetW;
        canvas.height = targetH;
      }
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      return { w: rect.width, h: rect.height };
    };

    const render = () => {
      const { w, h } = syncSize();
      const st = animStateRef.current;
      const isAnyActive = st.circuit.mode !== "dormant";

      ctx.clearRect(0, 0, w, h);

      // 1. Subtle deep obsidian atmospheric wash (dims down when circuit is dormant)
      const washScale = isAnyActive ? 1.0 : 0.35;

      const gLeft = ctx.createRadialGradient(w * 0.16, h * 0.48, 20, w * 0.16, h * 0.48, w * 0.42);
      gLeft.addColorStop(0, `rgba(34, 211, 238, ${0.06 * washScale})`);
      gLeft.addColorStop(1, "rgba(5, 7, 14, 0)");
      ctx.fillStyle = gLeft;
      ctx.fillRect(0, 0, w, h);

      const gMid = ctx.createRadialGradient(w * 0.54, h * 0.5, 20, w * 0.54, h * 0.5, w * 0.36);
      gMid.addColorStop(0, `rgba(167, 139, 250, ${0.055 * washScale})`);
      gMid.addColorStop(1, "rgba(5, 7, 14, 0)");
      ctx.fillStyle = gMid;
      ctx.fillRect(0, 0, w, h);

      const gRight = ctx.createRadialGradient(w * 0.86, h * 0.46, 20, w * 0.86, h * 0.46, w * 0.36);
      gRight.addColorStop(0, `rgba(244, 63, 94, ${0.058 * washScale})`);
      gRight.addColorStop(1, "rgba(5, 7, 14, 0)");
      ctx.fillStyle = gRight;
      ctx.fillRect(0, 0, w, h);

      // 2. Calibrated infinite coordinate dot grid synced with pan & zoom
      const spacing = Math.max(24, 44 * st.scale);
      const offsetX = ((st.pan.x % spacing) + spacing) % spacing;
      const offsetY = ((st.pan.y % spacing) + spacing) % spacing;
      ctx.fillStyle = "rgba(148, 163, 184, 0.11)";
      for (let gx = offsetX; gx < w; gx += spacing) {
        for (let gy = offsetY; gy < h; gy += spacing) {
          ctx.fillRect(gx - 0.75, gy - 0.75, 1.5, 1.5);
        }
      }

      if (!st.prefersReducedMotion) {
        ctx.save();
        ctx.translate(st.pan.x, st.pan.y);
        ctx.scale(st.scale, st.scale);

        const geoMap = new Map<string, EdgeGeometry>();
        for (const g of st.edgeGeometries) {
          geoMap.set(g.edge.id, g);
        }

        // Draw & update traveling signal pulses ONLY on currently firing edges!
        const speedMultiplier = st.isRunning ? 1.8 : 1.0;
        const particles = particlesRef.current;

        for (let i = particles.length - 1; i >= 0; i--) {
          const p = particles[i];
          if (!st.circuit.firingEdgeIds.has(p.edgeId)) continue;

          const geo = geoMap.get(p.edgeId);
          if (!geo) continue;

          p.t += p.speed * speedMultiplier;
          if (p.t > 1) {
            if (particles.length > st.edgeGeometries.length * 3 + 8) {
              particles.splice(i, 1);
              continue;
            }
            p.t = p.t - 1;
          }

          const alphaBase = p.isKilled ? 0.62 : p.isCrossDomain ? 1.0 : 0.92;
          const colorHex = TONE_HEX[p.tone];

          // Luminous comet tail
          const tailSteps = p.isCrossDomain ? 7 : 5;
          for (let s = tailSteps; s >= 1; s--) {
            const tt = Math.max(0, p.t - s * 0.015);
            const tx = evalCubicBezier(tt, geo.sx, geo.c1x, geo.c2x, geo.tx);
            const ty = evalCubicBezier(tt, geo.sy, geo.c1y, geo.c2y, geo.ty);
            const frac = 1 - s / (tailSteps + 1);
            ctx.beginPath();
            ctx.arc(tx, ty, Math.max(1, p.size * frac * 0.85), 0, Math.PI * 2);
            ctx.fillStyle = colorHex;
            ctx.globalAlpha = alphaBase * frac * 0.44;
            ctx.fill();
          }

          // Head halo + white-hot core
          const hx = evalCubicBezier(p.t, geo.sx, geo.c1x, geo.c2x, geo.tx);
          const hy = evalCubicBezier(p.t, geo.sy, geo.c1y, geo.c2y, geo.ty);

          const halo = ctx.createRadialGradient(hx, hy, 0.5, hx, hy, p.size * 3.8);
          halo.addColorStop(0, colorHex);
          halo.addColorStop(1, "rgba(5, 7, 14, 0)");
          ctx.beginPath();
          ctx.arc(hx, hy, p.size * 3.8, 0, Math.PI * 2);
          ctx.fillStyle = halo;
          ctx.globalAlpha = alphaBase * 0.78;
          ctx.fill();

          ctx.beginPath();
          ctx.arc(hx, hy, p.size * 0.68, 0, Math.PI * 2);
          ctx.fillStyle = "#FFFFFF";
          ctx.globalAlpha = alphaBase;
          ctx.fill();
        }

        // Expanding shockwaves on activated nodes
        const waves = shockwavesRef.current;
        for (let i = waves.length - 1; i >= 0; i--) {
          const wave = waves[i];
          wave.radius += 3.6;
          wave.alpha *= 0.945;
          if (wave.radius >= wave.maxRadius || wave.alpha < 0.02) {
            waves.splice(i, 1);
            continue;
          }
          ctx.beginPath();
          ctx.arc(wave.x, wave.y, wave.radius, 0, Math.PI * 2);
          ctx.strokeStyle = wave.color;
          ctx.lineWidth = 1.8;
          ctx.globalAlpha = wave.alpha;
          ctx.stroke();
        }

        ctx.globalAlpha = 1;
        ctx.restore();
      }

      rafId = requestAnimationFrame(render);
    };

    rafId = requestAnimationFrame(render);
    return () => cancelAnimationFrame(rafId);
  }, []);

  // Multi-touch pinch-to-zoom + single-pointer pan (nodes are locked and never movable)
  const activePointersRef = useRef<Map<number, Point>>(new Map());
  const gestureRef = useRef<{
    mode: "none" | "pan" | "pinch";
    startedOnNode: boolean;
    moved: boolean;
    startClient: Point;
    startPan: Point;
    pinchInitialDistance: number;
    pinchInitialMidpoint: Point;
    pinchInitialScale: number;
    pinchInitialPan: Point;
  }>({
    mode: "none",
    startedOnNode: false,
    moved: false,
    startClient: { x: 0, y: 0 },
    startPan: { x: 0, y: 0 },
    pinchInitialDistance: 1,
    pinchInitialMidpoint: { x: 0, y: 0 },
    pinchInitialScale: 1,
    pinchInitialPan: { x: 0, y: 0 },
  });

  const getLocalPoint = (clientX: number, clientY: number): Point => {
    const rect = containerRef.current?.getBoundingClientRect();
    return {
      x: clientX - (rect?.left ?? 0),
      y: clientY - (rect?.top ?? 0),
    };
  };

  const beginPinchFromPointers = (
    p1: Point,
    p2: Point,
    currScale: number,
    currPan: Point
  ) => {
    const l1 = getLocalPoint(p1.x, p1.y);
    const l2 = getLocalPoint(p2.x, p2.y);
    gestureRef.current.mode = "pinch";
    gestureRef.current.moved = true;
    gestureRef.current.pinchInitialDistance = Math.max(
      1,
      Math.hypot(l2.x - l1.x, l2.y - l1.y)
    );
    gestureRef.current.pinchInitialMidpoint = {
      x: (l1.x + l2.x) / 2,
      y: (l1.y + l2.y) / 2,
    };
    gestureRef.current.pinchInitialScale = currScale;
    gestureRef.current.pinchInitialPan = { ...currPan };
    setIsPanning(true);
  };

  const handleCanvasPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.pointerType === "mouse" && e.button !== 0) return;
    const target = e.target as HTMLElement;
    if (target.closest("[data-canvas-ui='true']")) {
      return;
    }

    const startedOnNode = Boolean(target.closest("[data-canvas-node='true']"));
    activePointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });

    const pointers = Array.from(activePointersRef.current.values());
    if (pointers.length >= 2) {
      beginPinchFromPointers(
        pointers[0],
        pointers[1],
        animStateRef.current.scale,
        animStateRef.current.pan
      );
      try {
        e.currentTarget.setPointerCapture(e.pointerId);
      } catch {
        // Ignore capture errors on synthetic touch events
      }
      return;
    }

    gestureRef.current = {
      mode: "pan",
      startedOnNode,
      moved: false,
      startClient: { x: e.clientX, y: e.clientY },
      startPan: { ...animStateRef.current.pan },
      pinchInitialDistance: 1,
      pinchInitialMidpoint: { x: 0, y: 0 },
      pinchInitialScale: animStateRef.current.scale,
      pinchInitialPan: { ...animStateRef.current.pan },
    };

    if (!startedOnNode) {
      setIsPanning(true);
      try {
        e.currentTarget.setPointerCapture(e.pointerId);
      } catch {
        // Ignore capture errors
      }
    }
  };

  const handleGlobalPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!activePointersRef.current.has(e.pointerId)) return;
    activePointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });

    const g = gestureRef.current;
    const pointers = Array.from(activePointersRef.current.values());

    if (pointers.length >= 2) {
      if (g.mode !== "pinch") {
        beginPinchFromPointers(
          pointers[0],
          pointers[1],
          animStateRef.current.scale,
          animStateRef.current.pan
        );
        return;
      }
      const l1 = getLocalPoint(pointers[0].x, pointers[0].y);
      const l2 = getLocalPoint(pointers[1].x, pointers[1].y);
      const currentDistance = Math.max(1, Math.hypot(l2.x - l1.x, l2.y - l1.y));
      const currentMidpoint = {
        x: (l1.x + l2.x) / 2,
        y: (l1.y + l2.y) / 2,
      };
      const next = computePinchTransform({
        initialDistance: g.pinchInitialDistance,
        currentDistance,
        initialMidpoint: g.pinchInitialMidpoint,
        currentMidpoint,
        initialScale: g.pinchInitialScale,
        initialPan: g.pinchInitialPan,
        minScale: 0.3,
        maxScale: 1.8,
      });
      setScale(next.scale);
      setPan(next.pan);
      return;
    }

    if (g.mode === "pan") {
      const dx = e.clientX - g.startClient.x;
      const dy = e.clientY - g.startClient.y;
      if (!g.moved && Math.hypot(dx, dy) > 6) {
        g.moved = true;
        setIsPanning(true);
        try {
          if (!e.currentTarget.hasPointerCapture(e.pointerId)) {
            e.currentTarget.setPointerCapture(e.pointerId);
          }
        } catch {
          // Ignore capture errors
        }
      }
      if (g.moved) {
        setPan({
          x: Math.round(g.startPan.x + dx),
          y: Math.round(g.startPan.y + dy),
        });
      }
    }
  };

  const handleGlobalPointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!activePointersRef.current.has(e.pointerId)) return;
    activePointersRef.current.delete(e.pointerId);

    try {
      if (e.currentTarget.hasPointerCapture(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId);
      }
    } catch {
      // Ignore capture errors
    }

    const remaining = Array.from(activePointersRef.current.values());
    if (remaining.length >= 2) {
      beginPinchFromPointers(
        remaining[0],
        remaining[1],
        animStateRef.current.scale,
        animStateRef.current.pan
      );
      return;
    }

    if (remaining.length === 1) {
      // Rebase smoothly from pinch back to 1-finger pan without jumping
      gestureRef.current.mode = "pan";
      gestureRef.current.moved = true;
      gestureRef.current.startClient = { ...remaining[0] };
      gestureRef.current.startPan = { ...animStateRef.current.pan };
      return;
    }

    const g = gestureRef.current;
    if (g.mode === "pan" && !g.moved && !g.startedOnNode) {
      onSelectNode(null);
    }
    gestureRef.current.mode = "none";
    setIsPanning(false);
  };

  const handleNodeClick = (node: CanvasNode) => {
    if (gestureRef.current.moved) return;
    onSelectNode(node);
  };

  // Non-passive wheel listener for smooth mouse-wheel and desktop trackpad pinch-zoom
  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const onWheel = (e: WheelEvent) => {
      const target = e.target as HTMLElement | null;
      if (target?.closest("[data-canvas-ui='true']")) return;
      e.preventDefault();

      const rect = container.getBoundingClientRect();
      const mouseX = e.clientX - rect.left;
      const mouseY = e.clientY - rect.top;

      const currScale = animStateRef.current.scale;
      const currPan = animStateRef.current.pan;
      const zoomFactor = e.ctrlKey
        ? Math.exp(-e.deltaY * 0.01)
        : e.deltaY < 0
          ? 1.09
          : 0.92;
      const nextScale = Number(
        Math.max(0.3, Math.min(1.8, currScale * zoomFactor)).toFixed(3)
      );
      if (nextScale === currScale) return;

      const worldX = (mouseX - currPan.x) / currScale;
      const worldY = (mouseY - currPan.y) / currScale;
      setScale(nextScale);
      setPan({
        x: Math.round(mouseX - worldX * nextScale),
        y: Math.round(mouseY - worldY * nextScale),
      });
    };

    const preventSafariGesture = (e: Event) => {
      e.preventDefault();
    };

    container.addEventListener("wheel", onWheel, { passive: false });
    container.addEventListener("gesturestart", preventSafariGesture, { passive: false });
    container.addEventListener("gesturechange", preventSafariGesture, { passive: false });
    return () => {
      container.removeEventListener("wheel", onWheel);
      container.removeEventListener("gesturestart", preventSafariGesture);
      container.removeEventListener("gesturechange", preventSafariGesture);
    };
  }, []);

  const zoomByStep = (factor: number) => {
    const container = containerRef.current;
    if (!container) return;
    const rect = container.getBoundingClientRect();
    const cx = rect.width / 2;
    const cy = rect.height / 2;
    const nextScale = Number(Math.max(0.3, Math.min(1.8, scale * factor)).toFixed(3));
    const worldX = (cx - pan.x) / scale;
    const worldY = (cy - pan.y) / scale;
    setScale(nextScale);
    setPan({
      x: Math.round(cx - worldX * nextScale),
      y: Math.round(cy - worldY * nextScale),
    });
  };

  const outcomeNodes = useMemo(
    () => visibleNodes.filter((n) => n.kind === "lead" || n.kind === "killed"),
    [visibleNodes]
  );

  // Track which stage columns currently contain at least one active node
  const activeStageSet = useMemo(() => {
    const s = new Set<number>();
    for (const n of visibleNodes) {
      if (circuit.activeNodeIds.has(n.id)) s.add(n.stage);
    }
    return s;
  }, [visibleNodes, circuit.activeNodeIds]);

  const killedCount = run.killedCombos.length;

  return (
    <div
      ref={containerRef}
      onPointerDown={handleCanvasPointerDown}
      onPointerMove={handleGlobalPointerMove}
      onPointerUp={handleGlobalPointerUp}
      onPointerCancel={handleGlobalPointerUp}
      data-circuit-mode={circuit.mode}
      className={`absolute inset-0 h-full w-full overflow-hidden bg-[#05070E] select-none touch-none ${
        isPanning ? "cursor-grabbing" : "cursor-grab"
      }`}
      aria-label="ArXynth interactive 2D research pipeline node canvas"
    >
      {/* HTML5 2D Canvas: Obsidian nebula wash + calibrated grid + active-only comet pulses + shockwaves */}
      <canvas
        ref={bgCanvasRef}
        className="pointer-events-none absolute inset-0 h-full w-full"
        aria-hidden="true"
      />

      {/* World Transform Layer: SVG Bezier Connections + Active Wire Callouts + Interactive Node Cards */}
      <div
        className="absolute left-0 top-0 origin-top-left will-change-transform"
        style={{
          transform: `translate3d(${pan.x}px, ${pan.y}px, 0) scale(${scale})`,
          width: graph.width,
          height: graph.height,
        }}
      >
        {/* Stage Column Headers — light up ONLY when that stage has active nodes */}
        {STAGE_HEADERS.map((col) => {
          const isStageLit = activeStageSet.has(col.stage);
          return (
            <div
              key={col.label}
              style={{ left: col.x, top: 14 }}
              className={`pointer-events-none absolute font-mono text-[11px] uppercase tracking-[0.14em] transition-colors duration-300 ${
                isStageLit ? "text-cyan-200" : "text-slate-600"
              }`}
            >
              {col.label}
            </div>
          );
        })}

        {/* SVG Bezier Connections — Dormant hairline obsidian unless ACTIVE */}
        <svg
          width={graph.width}
          height={graph.height}
          viewBox={`0 0 ${graph.width} ${graph.height}`}
          className="pointer-events-none absolute inset-0 overflow-visible"
          aria-hidden="true"
        >
          <defs>
            <filter id="arxynth-edge-glow" x="-25%" y="-25%" width="150%" height="150%">
              <feGaussianBlur stdDeviation="3.8" result="blur" />
              <feMerge>
                <feMergeNode in="blur" />
                <feMergeNode in="SourceGraphic" />
              </feMerge>
            </filter>
          </defs>

          {edgeGeometries.map((g) => {
            const isEdgeActive = circuit.activeEdgeIds.has(g.edge.id);
            const isEdgeFiring = circuit.firingEdgeIds.has(g.edge.id);
            const activeHex = TONE_HEX[g.edge.tone];
            const strokeColor = isEdgeActive ? activeHex : "#26324A";

            return (
              <g
                key={g.edge.id}
                data-edge-active={isEdgeActive ? "true" : "false"}
              >
                {/* Luminous outer glow ONLY when edge is active */}
                {isEdgeActive && !g.edge.isKilledPath && (
                  <path
                    d={g.pathD}
                    fill="none"
                    stroke={activeHex}
                    strokeWidth={g.edge.isCrossDomain ? 7 : 4.5}
                    strokeOpacity={isEdgeFiring ? 0.3 : 0.16}
                    filter="url(#arxynth-edge-glow)"
                  />
                )}

                {/* Crisp core Bezier wire */}
                <path
                  d={g.pathD}
                  fill="none"
                  stroke={strokeColor}
                  strokeWidth={
                    !isEdgeActive
                      ? 1.25
                      : g.edge.isCrossDomain
                        ? 2.5
                        : g.edge.isKilledPath
                          ? 1.6
                          : 2.0
                  }
                  strokeDasharray={g.edge.isKilledPath ? "6 6" : undefined}
                  strokeOpacity={
                    !isEdgeActive
                      ? 0.4
                      : g.edge.isKilledPath
                        ? 0.72
                        : isEdgeFiring
                          ? 0.96
                          : 0.65
                  }
                />
              </g>
            );
          })}
        </svg>

        {/* Active Inline Wire Callouts ("WHAT" is flowing on each active connector) */}
        {edgeGeometries.map((g) => {
          const isEdgeActive = circuit.activeEdgeIds.has(g.edge.id);
          if (!isEdgeActive || !g.edge.label) return null;

          const toneChip =
            g.edge.tone === "cyan"
              ? "border-cyan-400/55 text-cyan-200 shadow-[0_0_16px_rgba(34,211,238,0.22)]"
              : g.edge.tone === "violet"
                ? "border-violet-400/55 text-violet-200 shadow-[0_0_16px_rgba(167,139,250,0.22)]"
                : g.edge.tone === "crimson"
                  ? "border-rose-400/60 text-rose-200 shadow-[0_0_16px_rgba(244,63,94,0.24)]"
                  : "border-slate-600/70 text-slate-300";

          return (
            <div
              key={`label_${g.edge.id}`}
              data-edge-label="true"
              style={{
                left: g.midX,
                top: g.midY,
              }}
              className={`pointer-events-none absolute -translate-x-1/2 -translate-y-1/2 z-20 whitespace-nowrap rounded-md border bg-[#060B16]/94 px-2 py-0.5 font-mono text-[10px] tracking-tight ${toneChip}`}
            >
              {g.edge.label}
            </div>
          );
        })}

        {/* Interactive Node Cards — Dormant dark obsidian unless ACTIVE */}
        {visibleNodes.map((node) => {
          const pos = nodePositionMap.get(node.id) ?? {
            x: node.x,
            y: node.y,
            w: node.width,
            h: node.height,
          };
          const Icon = getNodeIcon(node.kind);
          const isNodeActive = circuit.activeNodeIds.has(node.id);
          const isNodeFiring = circuit.firingNodeIds.has(node.id);
          const isSelected = selectedNodeId === node.id;

          // Strictly unlit dormant obsidian styling vs glowing luminous active styling
          const activeBorder =
            node.kind === "killed"
              ? isSelected
                ? "border-rose-400 border-dashed"
                : "border-rose-500/70 border-dashed"
              : node.tone === "cyan"
                ? isSelected
                  ? "border-cyan-300"
                  : "border-cyan-400/75"
                : node.tone === "violet"
                  ? isSelected
                    ? "border-violet-300"
                    : "border-violet-400/75"
                  : node.tone === "crimson"
                    ? isSelected
                      ? "border-rose-300"
                      : "border-rose-400/80"
                    : "border-slate-500";

          const dormantBorder =
            node.kind === "killed"
              ? "border-[#251A24] border-dashed hover:border-rose-500/50"
              : "border-[#1A2338] hover:border-slate-500";

          const activeGlow =
            !isNodeActive
              ? ""
              : node.kind === "killed"
                ? "shadow-[0_0_26px_rgba(244,63,94,0.2)]"
                : node.tone === "cyan"
                  ? "shadow-[0_0_32px_rgba(34,211,238,0.24)]"
                  : node.tone === "violet"
                    ? "shadow-[0_0_32px_rgba(167,139,250,0.24)]"
                    : node.tone === "crimson"
                      ? "shadow-[0_0_38px_rgba(244,63,94,0.3)]"
                      : "";

          const iconColor = !isNodeActive
            ? "text-slate-600"
            : node.tone === "cyan"
              ? "text-cyan-300"
              : node.tone === "violet"
                ? "text-violet-300"
                : node.tone === "crimson"
                  ? "text-rose-400"
                  : "text-slate-400";

          const detailAccent = !isNodeActive
            ? "border-[#161E31] bg-[#060913]/85 text-slate-500"
            : node.tone === "cyan"
              ? "border-cyan-500/35 bg-cyan-950/25 text-cyan-100"
              : node.tone === "violet"
                ? "border-violet-500/35 bg-violet-950/25 text-violet-100"
                : node.tone === "crimson"
                  ? "border-rose-500/35 bg-rose-950/25 text-rose-100"
                  : "border-slate-700 bg-[#070B16] text-slate-300";

          const detailHeadingColor = !isNodeActive
            ? "text-slate-600"
            : node.tone === "cyan"
              ? "text-cyan-300"
              : node.tone === "violet"
                ? "text-violet-300"
                : node.tone === "crimson"
                  ? "text-rose-300"
                  : "text-slate-400";

          const bgSurface = !isNodeActive
            ? node.kind === "killed"
              ? "bg-[#0B0810]/85"
              : "bg-[#080C17]/86"
            : node.kind === "killed"
              ? "bg-[#170A12]/95"
              : "bg-[#0C1324]/96";

          const portColor = isNodeActive ? TONE_HEX[node.tone] : "#1E293B";

          return (
            <motion.button
              key={node.id}
              type="button"
              data-canvas-node="true"
              data-node-kind={node.kind}
              data-node-id={node.id}
              data-node-active={isNodeActive ? "true" : "false"}
              onClick={() => handleNodeClick(node)}
              onMouseEnter={() => setHoveredNodeId(node.id)}
              onMouseLeave={() =>
                setHoveredNodeId((prev) => (prev === node.id ? null : prev))
              }
              initial={false}
              animate={{
                opacity: isNodeActive
                  ? node.kind === "killed"
                    ? 0.92
                    : 1
                  : circuit.mode === "dormant"
                    ? node.kind === "killed"
                      ? 0.62
                      : 0.78
                    : 0.28,
                scale: isSelected ? 1.025 : isNodeFiring ? 1.015 : 1,
              }}
              transition={{ duration: 0.2 }}
              style={{
                left: pos.x,
                top: pos.y,
                width: pos.w,
                height: pos.h,
              }}
              className={`group absolute rounded-xl border text-left px-3.5 py-2.5 flex flex-col justify-between backdrop-blur-md transition-colors cursor-pointer z-10 ${bgSurface} ${
                isNodeActive ? activeBorder : dormantBorder
              } ${activeGlow} ${isSelected ? "ring-2 ring-white/25 z-20" : ""}`}
            >
              {/* Connection Port Anchors — light up ONLY when active */}
              {node.stage > 0 && (
                <span
                  aria-hidden="true"
                  className="pointer-events-none absolute -left-[5px] top-1/2 -translate-y-1/2 h-2.5 w-2.5 rounded-full border border-[#05070E] transition-colors duration-200"
                  style={{ backgroundColor: portColor }}
                />
              )}
              {node.stage < 4 && (
                <span
                  aria-hidden="true"
                  className="pointer-events-none absolute -right-[5px] top-1/2 -translate-y-1/2 h-2.5 w-2.5 rounded-full border border-[#05070E] transition-colors duration-200"
                  style={{ backgroundColor: portColor }}
                />
              )}

              {/* Header Line */}
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-1.5 min-w-0">
                  <Icon className={`h-3.5 w-3.5 shrink-0 transition-colors ${iconColor}`} />
                  <span
                    className={`font-mono text-[10px] uppercase tracking-wider truncate transition-colors ${
                      isNodeActive ? "text-slate-300" : "text-slate-500"
                    }`}
                  >
                    {node.meta}
                  </span>
                </div>

                {typeof node.score === "number" && (
                  <span
                    className={`font-mono text-xs font-bold tabular-nums shrink-0 transition-colors ${
                      !isNodeActive
                        ? "text-slate-500"
                        : node.kind === "killed"
                          ? "text-rose-400"
                          : "text-white"
                    }`}
                  >
                    {node.score}/100
                  </span>
                )}
              </div>

              {/* Primary Node Title */}
              <div
                className={`font-display text-[12.5px] font-semibold leading-snug line-clamp-1 transition-colors ${
                  isNodeActive ? "text-white" : "text-slate-300"
                }`}
              >
                {node.title}
              </div>

              {/* In-Node Extracted Evidence / Connection Logic Block */}
              {node.detailText && (
                <div
                  className={`rounded-md border px-2 py-1 text-[10.5px] leading-snug transition-colors ${detailAccent}`}
                >
                  {node.detailLabel && (
                    <span
                      className={`font-mono text-[9px] uppercase tracking-wider mr-1.5 ${detailHeadingColor}`}
                    >
                      {node.detailLabel}:
                    </span>
                  )}
                  <span className="line-clamp-2 inline">{node.detailText}</span>
                </div>
              )}

              {/* Subtitle / Metric Line */}
              <div
                className={`font-mono text-[10px] truncate transition-colors ${
                  isNodeActive ? "text-slate-300" : "text-slate-500"
                }`}
              >
                {node.subtitle}
              </div>
            </motion.button>
          );
        })}
      </div>

      {/* Active Signal Readout Strip (shows WHAT is extracting / HOW it connects right now) */}
      <div
        data-canvas-ui="true"
        className="pointer-events-none hidden md:flex absolute bottom-16 left-14 right-14 z-20 justify-start"
      >
        <div
          className={`pointer-events-auto max-w-2xl rounded-lg border px-3 py-1.5 backdrop-blur-md text-[11px] font-mono flex items-center gap-2 transition-colors ${
            circuit.mode === "dormant"
              ? "border-[#1A2338] bg-[#080C17]/88 text-slate-400"
              : "border-cyan-500/35 bg-[#091224]/92 text-slate-200"
          }`}
        >
          {isRunning ? (
            <Crosshair className="h-3.5 w-3.5 text-cyan-300 animate-spin shrink-0" />
          ) : (
            <Activity
              className={`h-3.5 w-3.5 shrink-0 ${
                circuit.mode === "dormant" ? "text-slate-600" : "text-cyan-300"
              }`}
            />
          )}
          <span className="truncate">{circuit.statusSummary}</span>
        </div>
      </div>

      {/* Fallback Notice if active */}
      {!isRunning && run.funnel.fallbackNotice && (
        <div
          data-canvas-ui="true"
          className="pointer-events-auto hidden xl:flex absolute bottom-16 right-4 z-20 max-w-sm rounded-lg border border-amber-500/40 bg-[#171107]/92 px-3 py-1.5 backdrop-blur-md text-[11px] font-mono text-amber-100 items-center gap-2"
        >
          <AlertTriangle className="h-3.5 w-3.5 text-amber-300 shrink-0" />
          <span className="truncate">{run.funnel.fallbackNotice}</span>
        </div>
      )}

      {/* Mobile Quick-Select Outcome Strip */}
      {outcomeNodes.length > 0 && (
        <div
          data-canvas-ui="true"
          className="md:hidden absolute bottom-16 left-3 right-3 z-20 flex items-center gap-2 overflow-x-auto pb-1"
        >
          {outcomeNodes.map((n) => (
            <button
              key={n.id}
              type="button"
              onClick={() => onSelectNode(n)}
              className={`shrink-0 rounded-lg border px-2.5 py-1.5 text-left text-[11px] font-mono backdrop-blur-md ${
                n.kind === "killed"
                  ? "border-rose-500/45 bg-[#150A10]/90 text-rose-200"
                  : "border-cyan-400/45 bg-[#0A101E]/92 text-slate-100"
              }`}
            >
              <span className="font-semibold">
                {n.kind === "killed" ? "Killed" : "Lead"} {n.score}/100
              </span>
              <span className="ml-1.5 text-slate-400">
                {n.title.slice(0, 22)}…
              </span>
            </button>
          ))}
        </div>
      )}

      {/* Bottom-Left Floating Canvas Controls HUD */}
      <div
        data-canvas-ui="true"
        className="absolute bottom-3.5 left-3.5 sm:left-14 z-20 flex flex-nowrap items-center gap-1.5 max-w-[calc(100vw-28px)] overflow-x-auto rounded-xl border border-[#1E2942] bg-[#090E1B]/90 px-2 py-1.5 backdrop-blur-md"
      >
        <button
          type="button"
          onClick={onTriggerReplay}
          disabled={isRunning}
          className="inline-flex items-center gap-1.5 rounded-lg bg-[#111B33] hover:bg-[#19284A] disabled:opacity-50 px-2.5 py-1.5 text-xs font-medium text-cyan-200 transition-colors cursor-pointer shrink-0"
          title="Replay stage-by-stage 2D signal activation animation"
        >
          <Play className="h-3.5 w-3.5" />
          <span>Replay Activation</span>
        </button>

        <span className="h-4 w-px bg-[#1E2942] shrink-0" aria-hidden="true" />

        <button
          type="button"
          onClick={() => zoomByStep(0.86)}
          className="rounded-lg p-1.5 text-slate-300 hover:bg-[#111B33] hover:text-white transition-colors cursor-pointer shrink-0"
          aria-label="Zoom out"
          title="Zoom out"
        >
          <ZoomOut className="h-3.5 w-3.5" />
        </button>

        <span className="font-mono text-[11px] tabular-nums text-slate-300 min-w-[38px] text-center shrink-0">
          {Math.round(scale * 100)}%
        </span>

        <button
          type="button"
          onClick={() => zoomByStep(1.16)}
          className="rounded-lg p-1.5 text-slate-300 hover:bg-[#111B33] hover:text-white transition-colors cursor-pointer shrink-0"
          aria-label="Zoom in"
          title="Zoom in"
        >
          <ZoomIn className="h-3.5 w-3.5" />
        </button>

        <button
          type="button"
          onClick={fitToViewport}
          className="inline-flex items-center gap-1 rounded-lg px-2 py-1.5 text-xs text-slate-300 hover:bg-[#111B33] hover:text-white transition-colors cursor-pointer shrink-0"
          title="Fit graph to screen"
        >
          <Maximize2 className="h-3.5 w-3.5" />
          <span className="hidden sm:inline">Fit</span>
        </button>

        <span className="h-4 w-px bg-[#1E2942] shrink-0" aria-hidden="true" />

        <button
          type="button"
          onClick={() => setShowKilled((v) => !v)}
          className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-mono transition-colors cursor-pointer shrink-0 ${
            showKilled
              ? "bg-rose-950/55 text-rose-200 border border-rose-500/35"
              : "text-slate-400 hover:bg-[#111B33] hover:text-slate-200"
          }`}
          title="Toggle dimmed killed candidate nodes on the canvas"
        >
          {showKilled ? <Eye className="h-3.5 w-3.5" /> : <EyeOff className="h-3.5 w-3.5" />}
          <span>Killed ({killedCount})</span>
        </button>
      </div>

      {/* Bottom-Right Quiet Attribution & Judge Links */}
      <div
        data-canvas-ui="true"
        className="hidden lg:flex absolute bottom-3.5 right-4 z-20 items-center gap-2.5 rounded-xl border border-[#1E2942]/80 bg-[#090E1B]/85 px-3 py-1.5 backdrop-blur-md text-[11px] text-slate-400"
      >
        <span>ArXynth (not affiliated with arXiv)</span>
        <span aria-hidden="true">·</span>
        <Link href="/about" className="hover:text-white transition-colors">
          About
        </Link>
        <span aria-hidden="true">·</span>
        <Link href="/logs" className="hover:text-white transition-colors">
          Logs
        </Link>
        <span aria-hidden="true">·</span>
        <a href="/api/health" className="font-mono hover:text-white transition-colors">
          /api/health
        </a>
      </div>
    </div>
  );
}
