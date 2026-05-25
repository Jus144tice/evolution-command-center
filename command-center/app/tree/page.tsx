"use client";

import FamilyTree from "@/components/FamilyTree";

export default function TreePage() {
  return (
    <div className="flex h-full flex-col gap-3">
      <div>
        <h1 className="text-xl font-semibold">Family Tree</h1>
        <p className="text-sm text-neutral-500">
          Live lineage. Scroll to zoom, drag to pan, click a node for details, use ± to collapse.
        </p>
      </div>
      <div className="min-h-0 flex-1">
        <FamilyTree />
      </div>
    </div>
  );
}
