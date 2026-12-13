export interface SourceRevision {
  /** 原文のリポジトリ（owner/repo） */
  repo: string;
  sha: string;
}

const REVISION =
  /<!--\s*翻訳元リビジョン:\s*https:\/\/github\.com\/([\w.-]+\/[\w.-]+)\/tree\/([0-9a-f]{7,40})\s*-->/;

/** 訳文に書かれた「翻訳元リビジョン」コメントを読む */
export function parseSourceRevision(text: string): SourceRevision | null {
  const match = REVISION.exec(text);
  return match ? { repo: match[1], sha: match[2] } : null;
}
