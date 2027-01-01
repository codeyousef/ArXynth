"use client";

import { useState } from "react";
import type { ComboRecord, WatchRecord } from "@/lib/types";
import { safeParseJson } from "@/lib/http";
import ComboCard from "./ComboCard";
import NoveltyDrawer from "./NoveltyDrawer";

export function ComboPermalinkClient({
  combo,
  ideaPrompt,
}: {
  combo: ComboRecord;
  ideaPrompt?: string;
}) {
  const [noveltyOpen, setNoveltyOpen] = useState(false);
  const [isWatched, setIsWatched] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  const handleSaveWatch = async (target: ComboRecord) => {
    try {
      const res = await fetch("/api/watches", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ideaId: target.ideaId,
          domain: target.domain,
          label: target.title.slice(0, 180),
          queries: [
            target.paperATitle.slice(0, 90),
            target.paperBTitle.slice(0, 90),
          ],
          comboIds: [target.id],
          fingerprints: [
            {
              comboId: target.id,
              comboTitle: target.title,
              paperAId: target.paperAId,
              paperBId: target.paperBId,
              mechanismTerms: [target.paperATitle.slice(0, 100)],
              limitationTerms: [target.paperBTitle.slice(0, 100)],
              hypothesisSummary: target.hypothesis.slice(0, 750),
            },
          ],
        }),
      });
      const data = await safeParseJson<{ watch?: WatchRecord; error?: string }>(res);
      if (!res.ok || !data.watch) {
        throw new Error(data.error || "Could not save watch.");
      }
      setIsWatched(true);
      setNotice(`Saved "${data.watch.label}" to Firestore Watch list.`);
    } catch (err) {
      setNotice(err instanceof Error ? err.message : String(err));
    }
  };

  return (
    <div className="space-y-4">
      {notice && (
        <div className="rounded-md border border-[#1E3A5F] bg-[#0C172B] px-4 py-3 text-xs text-blue-100">
          {notice}
        </div>
      )}
      <ComboCard
        combo={combo}
        rankIndex={0}
        ideaPrompt={ideaPrompt || combo.title}
        isWatched={isWatched}
        onInspectNovelty={() => setNoveltyOpen(true)}
        onSaveWatch={handleSaveWatch}
      />
      <NoveltyDrawer
        combo={noveltyOpen ? combo : null}
        onClose={() => setNoveltyOpen(false)}
      />
    </div>
  );
}
