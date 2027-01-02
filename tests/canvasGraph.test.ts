import test from "node:test";
import assert from "node:assert/strict";
import {
  buildResearchCanvasGraph,
  computeActiveCircuit,
  computePinchTransform,
  computeStageFromProgressMessage,
  summarizeWireTag,
} from "../lib/canvasGraph";
import { PRESETS } from "../lib/demoData";

test("buildResearchCanvasGraph builds valid 5-stage graph with extracted quotes and bridge connection details across all 8 presets", () => {
  for (const preset of PRESETS) {
    const graph = buildResearchCanvasGraph(preset.result);
    assert.ok(graph.nodes.length >= 6, `Preset ${preset.key} should produce >= 6 nodes`);
    assert.ok(graph.edges.length >= 5, `Preset ${preset.key} should produce >= 5 edges`);

    const nodeIds = new Set(graph.nodes.map((n) => n.id));
    for (const edge of graph.edges) {
      assert.ok(nodeIds.has(edge.sourceId), `Edge source ${edge.sourceId} missing`);
      assert.ok(nodeIds.has(edge.targetId), `Edge target ${edge.targetId} missing`);
      assert.ok(edge.label && edge.label.length > 0, `Edge ${edge.id} should carry a semantic label`);
    }

    const stagesPresent = new Set(graph.nodes.map((n) => n.stage));
    assert.equal(stagesPresent.has(0), true);
    assert.equal(stagesPresent.has(1), true);
    assert.equal(stagesPresent.has(2), true);
    assert.equal(stagesPresent.has(3), true);
    assert.equal(stagesPresent.has(4), true);

    const paperNodes = graph.nodes.filter((n) => n.kind === "paper");
    assert.ok(
      paperNodes.some((p) => Boolean(p.detailText && p.detailLabel)),
      `Preset ${preset.key} paper nodes should expose extracted mechanism/limitation snippet`
    );

    const bridgeNodes = graph.nodes.filter((n) => n.kind === "bridge");
    assert.ok(
      bridgeNodes.every((b) => Boolean(b.detailText && b.detailLabel)),
      `Preset ${preset.key} bridge nodes should expose how papers connect`
    );

    const leadNodes = graph.nodes.filter((n) => n.kind === "lead");
    assert.equal(
      leadNodes.length,
      preset.result.shippedCombos.length,
      `Preset ${preset.key} lead nodes should match shippedCombos`
    );

    const killedNodes = graph.nodes.filter((n) => n.kind === "killed");
    assert.equal(
      killedNodes.length,
      Math.min(3, preset.result.killedCombos.length),
      `Preset ${preset.key} killed nodes should match visible killedCombos`
    );
  }
});

test("Hero LLM preset surfaces Cross-Domain Jump edges, wire tags, and both paper published dates", () => {
  const llmPreset = PRESETS[0];
  const graph = buildResearchCanvasGraph(llmPreset.result);
  const crossDomainBridges = graph.nodes.filter(
    (n) => n.kind === "bridge" && n.isCrossDomain
  );
  assert.ok(crossDomainBridges.length >= 1);
  assert.equal(crossDomainBridges[0].detailLabel, "HOW IT CONNECTS");

  const pagedPaper = graph.paperLookup["arxiv_2309_06180"];
  const streamPaper = graph.paperLookup["arxiv_2309_17453"];
  assert.equal(pagedPaper?.publishedDate, "2023-09-12");
  assert.equal(streamPaper?.publishedDate, "2023-09-29");

  assert.ok(
    summarizeWireTag("Mech", "PagedAttention partitions KV caches into fixed-size blocks", "Method").startsWith(
      "Mech:"
    )
  );
});

test("computeActiveCircuit keeps nodes and connectors completely dormant when idle and lights up only active circuits", () => {
  const graph = buildResearchCanvasGraph(PRESETS[0].result);

  // 1. Dormant resting state: zero active nodes or connectors
  const dormant = computeActiveCircuit({
    nodes: graph.nodes,
    edges: graph.edges,
    isRunning: false,
    liveStage: 0,
    isReplaying: false,
    replayStage: 4,
    focusNodeId: null,
  });
  assert.equal(dormant.mode, "dormant");
  assert.equal(dormant.activeNodeIds.size, 0);
  assert.equal(dormant.activeEdgeIds.size, 0);
  assert.equal(dormant.firingEdgeIds.size, 0);

  // 2. Replay stage 2: only stages 0..2 active, future stages 3..4 dormant
  const replayMid = computeActiveCircuit({
    nodes: graph.nodes,
    edges: graph.edges,
    isRunning: false,
    liveStage: 0,
    isReplaying: true,
    replayStage: 2,
    focusNodeId: null,
  });
  assert.equal(replayMid.mode, "replay");
  for (const n of graph.nodes) {
    if (n.stage <= 2) assert.equal(replayMid.activeNodeIds.has(n.id), true);
    else assert.equal(replayMid.activeNodeIds.has(n.id), false);
  }
  for (const e of graph.edges) {
    assert.equal(replayMid.firingEdgeIds.has(e.id), e.stage === 2);
  }

  // 3. Focus on shipped lead: lights up ONLY that lead's causal chain, keeping unrelated killed node dormant
  const leadNode = graph.nodes.find((n) => n.kind === "lead")!;
  const killedNode = graph.nodes.find((n) => n.kind === "killed")!;
  const focused = computeActiveCircuit({
    nodes: graph.nodes,
    edges: graph.edges,
    isRunning: false,
    liveStage: 0,
    isReplaying: false,
    replayStage: 4,
    focusNodeId: leadNode.id,
  });
  assert.equal(focused.mode, "focus");
  assert.equal(focused.activeNodeIds.has(leadNode.id), true);
  assert.equal(focused.activeNodeIds.has("node_idea_root"), true);
  assert.equal(focused.activeNodeIds.has(killedNode.id), false);
  assert.ok(focused.firingEdgeIds.size >= 4);
});

test("computeStageFromProgressMessage maps all 5 streaming pipeline steps accurately", () => {
  assert.equal(computeStageFromProgressMessage(null), 0);
  assert.equal(computeStageFromProgressMessage("Step 1/5: Expanding LLMs queries..."), 0);
  assert.equal(computeStageFromProgressMessage("Step 2/5: Retrieving LLMs papers across arXiv..."), 1);
  assert.equal(computeStageFromProgressMessage("Step 3/5: Deduplicated 65 papers — extracting facets..."), 2);
  assert.equal(computeStageFromProgressMessage("Step 4/5: Embedding 20 papers & scoring Goldilocks..."), 3);
  assert.equal(computeStageFromProgressMessage("Step 5/5: Synthesizing top 3 Goldilocks pair(s)..."), 4);
});

test("computePinchTransform scales around two-finger midpoint and clamps within bounds", () => {
  const zoomedIn = computePinchTransform({
    initialDistance: 100,
    currentDistance: 150,
    initialMidpoint: { x: 200, y: 200 },
    currentMidpoint: { x: 200, y: 200 },
    initialScale: 0.8,
    initialPan: { x: 40, y: 40 },
    minScale: 0.3,
    maxScale: 1.8,
  });
  assert.equal(zoomedIn.scale, 1.2);
  // World anchor was (200 - 40)/0.8 = 200 -> new pan = 200 - 200 * 1.2 = -40
  assert.deepEqual(zoomedIn.pan, { x: -40, y: -40 });

  const clampedOut = computePinchTransform({
    initialDistance: 200,
    currentDistance: 20,
    initialMidpoint: { x: 100, y: 100 },
    currentMidpoint: { x: 100, y: 100 },
    initialScale: 0.8,
    initialPan: { x: 0, y: 0 },
    minScale: 0.3,
    maxScale: 1.8,
  });
  assert.equal(clampedOut.scale, 0.3);
});
