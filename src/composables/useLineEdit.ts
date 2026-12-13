import { splitIndent } from "@/logic/diff/skeleton";
import { useDictionary } from "@/stores/dictionary";
import { useWorkspace } from "@/stores/workspace";

interface Caret {
  node: Node;
  offset: number;
}

function caretAt(x: number, y: number): Caret | null {
  if ("caretPositionFromPoint" in document) {
    const position = document.caretPositionFromPoint(x, y);
    return position
      ? { node: position.offsetNode, offset: position.offset }
      : null;
  }
  // 古い WebKit 向け
  const legacy = document as Document & {
    caretRangeFromPoint?: (x: number, y: number) => Range | null;
  };
  const range = legacy.caretRangeFromPoint?.(x, y);
  return range
    ? { node: range.startContainer, offset: range.startOffset }
    : null;
}

export function autosize(el: HTMLTextAreaElement): void {
  el.style.height = "auto";
  el.style.height = `${el.scrollHeight}px`;
}

/**
 * 触れた位置のまわりの本文。タグに挟まれた範囲を、span の切れ目をまたいでつなぐ。
 * before は、触れた span より前にある文字数。
 */
function textRun(node: Node): { text: string; before: number } {
  const own = node.parentElement;
  const plain = (el: Element | null): el is Element =>
    el !== null && !el.classList.contains("tag");
  let text = node.textContent ?? "";
  let before = 0;
  for (
    let el = own?.previousElementSibling ?? null;
    plain(el);
    el = el.previousElementSibling
  ) {
    text = (el.textContent ?? "") + text;
    before += el.textContent?.length ?? 0;
  }
  for (
    let el = own?.nextElementSibling ?? null;
    plain(el);
    el = el.nextElementSibling
  ) {
    text += el.textContent ?? "";
  }
  return { text, before };
}

/** 訳文の行の書き換えと、原文の単語を押して辞書を引く操作。一覧と 1 行表示で共通 */
// oxlint-disable-next-line typescript/explicit-module-boundary-types, typescript/explicit-function-return-type -- 戻り値の型は実装から導く
export function useLineEdit() {
  const workspace = useWorkspace();
  const dictionary = useDictionary();

  const original = (line: number): string => workspace.file?.target[line] ?? "";

  return {
    /** 下書きがあればそれを、なければ元の訳文を返す */
    shown: (line: number): string =>
      workspace.draft?.edits[line] ?? original(line),

    isEdited: (line: number | null): boolean =>
      line !== null && line in (workspace.draft?.edits ?? {}),

    /** 字下げは保ったまま、本文だけを書き換える。改行は入れさせない（行の対応が崩れる） */
    applyInput(el: HTMLTextAreaElement, line: number): void {
      const body = el.value.replace(/[\r\n]+/g, " ");
      if (body !== el.value) {
        el.value = body;
      }
      autosize(el);
      workspace.setEdit(line, splitIndent(original(line)).indent + body);
    },

    revert(line: number): void {
      workspace.setEdit(line, original(line));
    },

    /** 原文の単語に触れたら、その単語と熟語を引く。タグの中の語（要素名や属性）は引かない */
    lookupAtPoint(event: MouseEvent): void {
      if (!window.getSelection()?.isCollapsed) {
        return;
      }
      const caret = caretAt(event.clientX, event.clientY);
      if (
        caret?.node.nodeType === Node.TEXT_NODE &&
        !caret.node.parentElement?.classList.contains("tag")
      ) {
        const run = textRun(caret.node);
        dictionary.lookupAt(run.text, run.before + caret.offset);
      }
    },
  };
}
