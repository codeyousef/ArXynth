import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import {
  deleteWatchById,
  listWatches,
  updateWatchActive,
} from "@/lib/server/firestoreRepo";

export const dynamic = "force-dynamic";

const PatchWatchSchema = z.object({
  active: z.boolean(),
});

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const body = await req.json();
    const parsed = PatchWatchSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Expected { active: boolean } payload." },
        { status: 400 }
      );
    }

    const updated = await updateWatchActive(id, parsed.data.active);
    if (!updated) {
      return NextResponse.json({ error: "Watch not found." }, { status: 404 });
    }
    const watches = await listWatches(40);
    return NextResponse.json({ watch: updated, watches });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

export async function DELETE(
  _req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const deleted = await deleteWatchById(id);
    if (!deleted) {
      return NextResponse.json({ error: "Watch not found." }, { status: 404 });
    }
    const watches = await listWatches(40);
    return NextResponse.json({ deleted: true, id, watches });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
