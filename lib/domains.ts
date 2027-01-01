export type AiDomainId =
  | "llms"
  | "genai"
  | "3d"
  | "video"
  | "music_audio"
  | "image"
  | "agents"
  | "multimodal"
  | "speech"
  | "robotics"
  | "ai_systems"
  | "training_evals";

export interface DomainConfig {
  id: AiDomainId;
  label: string;
  shortLabel: string;
  description: string;
  arxivCategories: string[];
  semanticScholarFields: string[];
  openAlexConcepts: string[];
  queryTemplates: string[];
  crossDomainBridgeQueries: string[];
  goldilocksMin: number;
  goldilocksMax: number;
  disjointnessSignals: string[];
  benchmarks: string[];
  metrics: string[];
  defaultCompute: string;
  detectionKeywords: RegExp[];
}

export const AI_DOMAINS: Record<AiDomainId, DomainConfig> = {
  llms: {
    id: "llms",
    label: "LLMs",
    shortLabel: "LLMs",
    description: "Long-context reasoning, attention efficiency, decoding, and alignment.",
    arxivCategories: ["cs.CL", "cs.LG", "cs.AI"],
    semanticScholarFields: ["Computer Science"],
    openAlexConcepts: ["Large language model", "Natural language processing"],
    queryTemplates: [
      "long context attention",
      "kv cache compression",
      "speculative decoding llm",
      "efficient reasoning transformer",
    ],
    crossDomainBridgeQueries: ["state space sequence modeling", "paged memory scheduling"],
    goldilocksMin: 0.34,
    goldilocksMax: 0.74,
    disjointnessSignals: ["sparse attention", "test-time compute", "state-space models", "quantization"],
    benchmarks: ["RULER", "Needle-in-a-Haystack", "LongBench", "GSM8K", "MATH", "MMLU"],
    metrics: ["perplexity", "accuracy", "TTFT", "tokens/s", "KV VRAM", "pass@1"],
    defaultCompute: "1x A100 <= 1 day",
    detectionKeywords: [
      /\b(llm|llms|language model|long-context|long context|kv cache|attention sink|reasoning|token|prompting|decoding|chain-of-thought)\b/i,
    ],
  },
  agents: {
    id: "agents",
    label: "Agents",
    shortLabel: "Agents",
    description: "Tool use, external memory hierarchies, planning, and multi-step execution.",
    arxivCategories: ["cs.AI", "cs.CL", "cs.MA", "cs.LG"],
    semanticScholarFields: ["Computer Science"],
    openAlexConcepts: ["Intelligent agent", "Autonomous agent"],
    queryTemplates: [
      "llm agent memory",
      "tool use agent",
      "external memory retrieval",
      "autonomous planning llm",
    ],
    crossDomainBridgeQueries: ["virtual memory paging llm", "episodic retrieval database"],
    goldilocksMin: 0.33,
    goldilocksMax: 0.74,
    disjointnessSignals: ["OS memory management", "tool verification", "symbolic planning", "RAG indexing"],
    benchmarks: ["SWE-bench", "GAIA", "ToolBench", "WebArena", "OSWorld", "ALFWorld"],
    metrics: ["task success rate", "tool call accuracy", "step count", "token cost", "latency"],
    defaultCompute: "1x A100 / API budget <= 1 day",
    detectionKeywords: [
      /\b(agent|agents|tool use|tool-use|external memory|outside context window|multi-step|planning|webarena|swe-bench|mcp|autonomous)\b/i,
    ],
  },
  video: {
    id: "video",
    label: "Video Generation",
    shortLabel: "Video",
    description: "Text-to-video diffusion, temporal consistency, motion modules, and world models.",
    arxivCategories: ["cs.CV", "cs.GR", "cs.MM"],
    semanticScholarFields: ["Computer Science"],
    openAlexConcepts: ["Video generation", "Computer vision"],
    queryTemplates: [
      "text to video",
      "video temporal consistency",
      "video diffusion distillation",
      "motion module video",
    ],
    crossDomainBridgeQueries: ["hierarchical temporal structure music", "optical flow latent cache"],
    goldilocksMin: 0.35,
    goldilocksMax: 0.75,
    disjointnessSignals: ["temporal attention", "3D VAE", "video distillation", "world models"],
    benchmarks: ["VBench", "UCF-101", "MSR-VTT", "WebVid", "EvalCrafter"],
    metrics: ["FVD", "VBench score", "temporal consistency", "CLIP-T", "seconds/clip"],
    defaultCompute: "1x A100 <= 1 day",
    detectionKeywords: [
      /\b(video|text-to-video|t2v|temporal consistency|frame interpolation|motion module|world model|fvd|vbench|sora)\b/i,
    ],
  },
  music_audio: {
    id: "music_audio",
    label: "Music & Audio",
    shortLabel: "Music/Audio",
    description: "Controllable music synthesis, discrete audio codecs, and editable song structure.",
    arxivCategories: ["cs.SD", "eess.AS", "cs.MM", "cs.LG"],
    semanticScholarFields: ["Computer Science", "Engineering"],
    openAlexConcepts: ["Music generation", "Audio signal processing"],
    queryTemplates: [
      "controllable music generation",
      "neural audio codec",
      "music structure editing",
      "symbolic audio diffusion",
    ],
    crossDomainBridgeQueries: ["discrete token delay pattern", "beat-aligned temporal conditioning"],
    goldilocksMin: 0.32,
    goldilocksMax: 0.74,
    disjointnessSignals: ["neural audio codecs", "symbolic MIDI planning", "flow matching audio", "stem separation"],
    benchmarks: ["MusicCaps", "AudioCaps", "SongDescriber", "MTG-Jamendo"],
    metrics: ["FAD", "KL divergence", "CLAP score", "beat alignment", "RTF"],
    defaultCompute: "1x A100 <= 1 day",
    detectionKeywords: [
      /\b(music|audio|song|melody|chord|stem|midi|beat|codec|musicgen|audiolm|sound synthesis|fad|clap)\b/i,
    ],
  },
  "3d": {
    id: "3d",
    label: "3D Generation",
    shortLabel: "3D",
    description: "Fast text/image-to-3D, Gaussian splatting, editable meshes, and PBR materials.",
    arxivCategories: ["cs.CV", "cs.GR", "cs.LG"],
    semanticScholarFields: ["Computer Science"],
    openAlexConcepts: ["3D reconstruction", "Computer graphics"],
    queryTemplates: [
      "text to 3d",
      "3d gaussian splatting",
      "mesh generation 3d",
      "pbr texture 3d",
    ],
    crossDomainBridgeQueries: ["multi-view video diffusion prior", "step-level latent reward pruning"],
    goldilocksMin: 0.35,
    goldilocksMax: 0.75,
    disjointnessSignals: ["3DGS", "mesh tokenization", "SDS distillation", "relighting PBR"],
    benchmarks: ["T3Bench", "Objaverse", "Google Scanned Objects", "GPTEval3D"],
    metrics: ["CLIP-R", "Chamfer distance", "F-Score", "PSNR", "seconds/asset"],
    defaultCompute: "1x A100 <= 1 day",
    detectionKeywords: [
      /\b(3d|text-to-3d|image-to-3d|gaussian splat|3dgs|mesh|quad|nerf|pbr|albedo|roughness|objaverse|t3bench|sdf|voxel)\b/i,
    ],
  },
  image: {
    id: "image",
    label: "Image Generation",
    shortLabel: "Image",
    description: "Editable image synthesis, exact typography rendering, and rectified flow control.",
    arxivCategories: ["cs.CV", "cs.GR"],
    semanticScholarFields: ["Computer Science"],
    openAlexConcepts: ["Image synthesis", "Diffusion model"],
    queryTemplates: [
      "visual text rendering",
      "editable image diffusion",
      "rectified flow image",
      "glyph layout diffusion",
    ],
    crossDomainBridgeQueries: ["character-level OCR tokenizer", "attention mask spatial editing"],
    goldilocksMin: 0.35,
    goldilocksMax: 0.75,
    disjointnessSignals: ["glyph conditioning", "rectified flow", "region inversion", "OCR rewards"],
    benchmarks: ["GenEval", "DPG-Bench", "AnyText-Benchmark", "MARIO-Eval", "T2I-CompBench"],
    metrics: ["OCR accuracy", "NED", "FID", "GenEval", "CLIP score"],
    defaultCompute: "1x A100 <= 1 day",
    detectionKeywords: [
      /\b(image generation|text-to-image|t2i|text rendering|typography|glyph|inpainting|image editing|controlnet|rectified flow|flux|sd3)\b/i,
    ],
  },
  speech: {
    id: "speech",
    label: "Speech & Voice",
    shortLabel: "Speech",
    description: "Low-latency expressive zero-shot TTS, streaming voice cloning, and on-device speech.",
    arxivCategories: ["eess.AS", "cs.SD", "cs.CL"],
    semanticScholarFields: ["Computer Science", "Engineering"],
    openAlexConcepts: ["Speech synthesis", "Voice cloning"],
    queryTemplates: [
      "streaming voice cloning",
      "low latency tts",
      "expressive speech synthesis",
      "on device speech",
    ],
    crossDomainBridgeQueries: ["residual vector quantization streaming", "4-bit weight quantization edge"],
    goldilocksMin: 0.33,
    goldilocksMax: 0.75,
    disjointnessSignals: ["neural codec TTS", "flow matching speech", "prosody disentanglement", "edge vocoders"],
    benchmarks: ["LibriSpeech", "Seed-TTS-Eval", "VCTK", "Expresso"],
    metrics: ["WER", "SIM-o", "UTMOS", "first-packet latency ms", "RTF"],
    defaultCompute: "1x A100 / Apple Silicon <= 1 day",
    detectionKeywords: [
      /\b(speech|voice|voice cloning|tts|text-to-speech|prosody|vocoder|speaker similarity|asr|whisper|expressive voice|on-device speech)\b/i,
    ],
  },
  ai_systems: {
    id: "ai_systems",
    label: "AI Systems & Inference",
    shortLabel: "AI Systems",
    description: "Consumer-GPU inference acceleration, quantization, kernels, and memory scheduling.",
    arxivCategories: ["cs.DC", "cs.LG", "cs.PF", "cs.AR"],
    semanticScholarFields: ["Computer Science"],
    openAlexConcepts: ["GPU acceleration", "Quantization"],
    queryTemplates: [
      "llm inference quantization",
      "consumer gpu inference",
      "kernel fusion attention",
      "speculative serving memory",
    ],
    crossDomainBridgeQueries: ["activation-aware weight quantization", "paged kv cache scheduling"],
    goldilocksMin: 0.36,
    goldilocksMax: 0.76,
    disjointnessSignals: ["weight quantization", "CUDA kernels", "KV offloading", "speculative verification"],
    benchmarks: ["WikiText-2", "ShareGPT serving trace", "MMLU", "GSM8K", "Throughput bench"],
    metrics: ["tokens/s", "TTFT", "VRAM GB", "perplexity delta", "p99 latency"],
    defaultCompute: "1x RTX 4090 / A100 <= 1 day",
    detectionKeywords: [
      /\b(inference|consumer gpu|rtx 4090|quantization|awq|qlora|fp4|int4|vllm|pagedattention|flashattention|kernel|throughput|serving|latency|memory bandwidth|systems)\b/i,
    ],
  },
  genai: {
    id: "genai",
    label: "Generative AI (Core)",
    shortLabel: "GenAI",
    description: "Diffusion, flow matching, distillation, and cross-modal generative theory.",
    arxivCategories: ["cs.LG", "cs.CV", "stat.ML"],
    semanticScholarFields: ["Computer Science"],
    openAlexConcepts: ["Generative model", "Diffusion process"],
    queryTemplates: [
      "flow matching distillation",
      "consistency model sampling",
      "guidance free diffusion",
      "generative latent compression",
    ],
    crossDomainBridgeQueries: ["reward-guided sampling", "discrete diffusion bridge"],
    goldilocksMin: 0.35,
    goldilocksMax: 0.75,
    disjointnessSignals: ["flow matching", "consistency distillation", "discrete diffusion", "energy models"],
    benchmarks: ["ImageNet-256", "CIFAR-10", "GenEval", "VBench"],
    metrics: ["FID", "NFE steps", "IS", "wall-clock latency"],
    defaultCompute: "1x A100 <= 1 day",
    detectionKeywords: [
      /\b(genai|generative ai|diffusion|flow matching|consistency model|score distillation|rectified flow|autoregressive generation)\b/i,
    ],
  },
  multimodal: {
    id: "multimodal",
    label: "Multimodal AI",
    shortLabel: "Multimodal",
    description: "Unified vision-language-audio models, token merging, and cross-modal grounding.",
    arxivCategories: ["cs.CV", "cs.CL", "cs.MM"],
    semanticScholarFields: ["Computer Science"],
    openAlexConcepts: ["Multimodal learning", "Vision-language model"],
    queryTemplates: [
      "multimodal token compression",
      "vision language grounding",
      "any to any multimodal",
      "cross modal alignment",
    ],
    crossDomainBridgeQueries: ["audio visual token fusion", "kv cache visual pruning"],
    goldilocksMin: 0.34,
    goldilocksMax: 0.75,
    disjointnessSignals: ["visual token pruning", "unified tokenizer", "hallucination mitigation", "VLM grounding"],
    benchmarks: ["MMMU", "MathVista", "POPE", "Video-MME", "DocVQA"],
    metrics: ["accuracy", "F1", "hallucination rate", "visual tokens/image"],
    defaultCompute: "1x A100 <= 1 day",
    detectionKeywords: [
      /\b(multimodal|vlm|vision-language|vision language|audio-visual|omni|cross-modal|mmmu|visual token)\b/i,
    ],
  },
  robotics: {
    id: "robotics",
    label: "Robotics AI",
    shortLabel: "Robotics",
    description: "Vision-language-action policies, tactile manipulation, and sim-to-real transfer.",
    arxivCategories: ["cs.RO", "cs.LG", "cs.CV"],
    semanticScholarFields: ["Computer Science", "Engineering"],
    openAlexConcepts: ["Robotics", "Imitation learning"],
    queryTemplates: [
      "vision language action",
      "diffusion policy manipulation",
      "sim to real robotics",
      "tactile robot control",
    ],
    crossDomainBridgeQueries: ["video world model planning", "3d gaussian scene representation"],
    goldilocksMin: 0.33,
    goldilocksMax: 0.74,
    disjointnessSignals: ["diffusion policy", "VLA models", "sim-to-real", "world-model MPC"],
    benchmarks: ["LIBERO", "CALVIN", "RLBench", "SimplerEnv", "Meta-World"],
    metrics: ["success rate", "control Hz", "sample efficiency", "sim-to-real gap"],
    defaultCompute: "1x A100 <= 1 day",
    detectionKeywords: [
      /\b(robot|robotics|manipulation|vla|vision-language-action|sim-to-real|embodied|locomotion|diffusion policy|libero|calvin)\b/i,
    ],
  },
  training_evals: {
    id: "training_evals",
    label: "Training & Evals",
    shortLabel: "Training/Evals",
    description: "Synthetic data curation, preference optimization, verifier scaling, and reliable evals.",
    arxivCategories: ["cs.LG", "cs.CL", "cs.AI"],
    semanticScholarFields: ["Computer Science"],
    openAlexConcepts: ["Machine learning", "Evaluation"],
    queryTemplates: [
      "preference optimization dpo",
      "synthetic data curriculum",
      "process reward verifier",
      "contamination resistant evaluation",
    ],
    crossDomainBridgeQueries: ["active data pruning", "verifier-guided distillation"],
    goldilocksMin: 0.35,
    goldilocksMax: 0.75,
    disjointnessSignals: ["RLVR / DPO", "data pruning", "benchmark contamination", "LLM-as-a-judge calibration"],
    benchmarks: ["MT-Bench", "RewardBench", "MATH-500", "LiveCodeBench", "IFEval"],
    metrics: ["win rate", "ECE calibration", "sample efficiency", "GPU-hours"],
    defaultCompute: "1x A100 <= 1 day",
    detectionKeywords: [
      /\b(training|eval|evals|evaluation|benchmark|dpo|rlhf|rlvr|synthetic data|data curation|reward model|verifier|finetuning|post-training)\b/i,
    ],
  },
};

export const DOMAIN_LIST: DomainConfig[] = Object.values(AI_DOMAINS);

export function getDomainConfig(domainId?: string | null): DomainConfig {
  if (domainId && domainId in AI_DOMAINS) {
    return AI_DOMAINS[domainId as AiDomainId];
  }
  return AI_DOMAINS.llms;
}

/**
 * Deterministically auto-detects the primary AI domain from a free-text research idea.
 * Returns the matched domain ID and a confidence level; user can always override in the UI.
 */
export function detectDomainFromPrompt(prompt: string): {
  domain: AiDomainId;
  confidence: "high" | "medium" | "low";
  matchedTerms: string[];
} {
  const text = (prompt || "").trim();
  if (!text) {
    return { domain: "llms", confidence: "low", matchedTerms: [] };
  }

  // Priority-scored domain detection across all 12 AI domains
  const scores: Array<{ id: AiDomainId; score: number; matches: string[] }> = [];

  for (const cfg of DOMAIN_LIST) {
    let score = 0;
    const matches: string[] = [];
    for (const rx of cfg.detectionKeywords) {
      const globalRx = new RegExp(rx.source, "gi");
      const found = text.match(globalRx);
      if (found) {
        score += found.length * 2;
        matches.push(...found.map((m) => m.toLowerCase()));
      }
    }
    // Slight specificity boost for narrower target domains over umbrella "genai"
    if (score > 0 && cfg.id !== "genai") {
      score += 0.5;
    }
    scores.push({ id: cfg.id, score, matches: Array.from(new Set(matches)) });
  }

  scores.sort((a, b) => b.score - a.score);
  const top = scores[0];
  if (!top || top.score === 0) {
    return { domain: "llms", confidence: "low", matchedTerms: [] };
  }

  return {
    domain: top.id,
    confidence: top.score >= 4 ? "high" : "medium",
    matchedTerms: top.matches.slice(0, 5),
  };
}

/**
 * Infers a paper's primary domain from its title, abstract, and arXiv categories
 * so pairing can explicitly detect and highlight cross-domain combinations.
 */
export function inferPaperDomain(paper: {
  title: string;
  abstract: string;
  categories?: string[];
  domain?: AiDomainId;
}): AiDomainId {
  if (paper.domain && paper.domain in AI_DOMAINS) return paper.domain;

  const detected = detectDomainFromPrompt(`${paper.title} ${paper.abstract.slice(0, 600)}`);
  if (detected.confidence === "high" || detected.confidence === "medium") {
    return detected.domain;
  }

  const cats = (paper.categories ?? []).map((c) => c.toLowerCase());
  if (cats.some((c) => c.startsWith("cs.ro"))) return "robotics";
  if (cats.some((c) => c.startsWith("cs.sd") || c.startsWith("eess.as"))) return "speech";
  if (cats.some((c) => c.startsWith("cs.dc") || c.startsWith("cs.pf") || c.startsWith("cs.ar"))) {
    return "ai_systems";
  }
  if (cats.some((c) => c.startsWith("cs.gr"))) return "3d";
  if (cats.some((c) => c.startsWith("cs.cv"))) return "image";
  if (cats.some((c) => c.startsWith("cs.cl"))) return "llms";
  return "genai";
}
