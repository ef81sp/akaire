// 本物のタグ（<a href="…">）と、コード例として書かれたタグ（&lt;a role=&quot;menuitem&quot;&gt;）
// 閉じていないタグが並ぶ行でも時間が行の長さに比例するよう、タグの中に次の開始を含めない
export const TAGS = /<[/!a-zA-Z][^<>]*>|&lt;[/!a-zA-Z](?:(?!&lt;).)*?&gt;/g;

/**
 * タグを同じ長さの空白に置き換える。位置をずらさずに、タグの中を探さないようにする。
 * コード例のタグの中身（要素名、属性名、属性値）は訳す対象ではないので、同じく除く
 */
export const blankTags = (text: string): string =>
  text.replace(TAGS, (tag) => " ".repeat(tag.length));
