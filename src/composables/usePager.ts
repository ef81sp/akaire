import { computed, type ComputedRef } from "vue";

import { useWorkspace } from "@/stores/workspace";

export interface Pager {
  /** ページにする行（rows の添字）。原文と同じ行（タグだけの行など）は飛ばす */
  pages: ComputedRef<number[]>;
  /** いまのページ（pages の添字）。注目行がページでなければ、その次のページ */
  page: ComputedRef<number>;
  go: (delta: number) => void;
  jump: (at: number) => void;
}

/** 1 行ずつ進むための位置。1 行表示、一覧、下の操作の帯で共有する */
export function usePager(): Pager {
  const workspace = useWorkspace();

  const pages = computed(() =>
    (workspace.file?.rows ?? []).flatMap((row, index) =>
      row.kind === "same" ? [] : [index],
    ),
  );

  const page = computed(() => {
    const cursor = workspace.cursor ?? 0;
    const at = pages.value.findIndex((index) => index >= cursor);
    return at === -1 ? pages.value.length - 1 : at;
  });

  function go(delta: number): void {
    // 画面はいつも page のページを表示しているので、そこから数える
    const next = page.value + delta;
    if (next >= 0 && next < pages.value.length) {
      workspace.cursor = pages.value[next];
    }
  }

  function jump(at: number): void {
    workspace.cursor = pages.value[at] ?? workspace.cursor;
  }

  return { pages, page, go, jump };
}
