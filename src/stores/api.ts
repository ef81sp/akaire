import { defineStore } from "pinia";
import { computed, ref } from "vue";

import { createGitHub, type RateLimit } from "@/logic/github/client";
import { kvGet, kvSet } from "@/logic/kv";

import { useSettings } from "./settings";

export const useApi = defineStore("api", () => {
  const { settings } = useSettings();
  const rate = ref<RateLimit | null>(null);

  const github = computed(() =>
    createGitHub({
      token: settings.token || undefined,
      onRateLimit: (r) => {
        rate.value = r;
      },
    }),
  );

  /** sha を指定した取得は内容が変わらないので、端末に置いて取り直さない */
  async function rawAtSha(
    repo: string,
    sha: string,
    path: string,
  ): Promise<string | null> {
    const key = `raw:${repo}@${sha}:${path}`;
    const cached = await kvGet(key);
    if (cached !== undefined) {
      return cached;
    }
    const text = await github.value.getRaw(repo, sha, path);
    if (text !== null) {
      await kvSet(key, text);
    }
    return text;
  }

  return { github, rate, rawAtSha };
});
