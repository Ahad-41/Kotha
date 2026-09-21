import { Fragment } from "react";

const BOLD_PATTERN = /\*\*(.+?)\*\*/g;

/** AI replies (assistant page, `@ai` chat messages) come back as plain text
 * with light markdown emphasis. Rather than pull in a full markdown
 * renderer (not in docs/02-DESIGN.md §11.1's tech list), this only handles
 * the one construct those replies actually use: **bold**. */
export function FormattedText({ text }: { text: string }) {
  const parts = text.split(BOLD_PATTERN);
  return (
    <>
      {parts.map((part, i) =>
        i % 2 === 1 ? (
          <strong key={i} className="font-semibold">
            {part}
          </strong>
        ) : (
          <Fragment key={i}>{part}</Fragment>
        ),
      )}
    </>
  );
}
