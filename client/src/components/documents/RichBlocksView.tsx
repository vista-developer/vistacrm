import { Fragment } from "react";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  splitLines,
  tokenizeLine,
  type InlineToken,
} from "@/lib/document-blocks";
import type { TemplateBlock } from "@/types";

function Tokens({ tokens }: { tokens: InlineToken[] }) {
  return (
    <>
      {tokens.map((token, i) => {
        switch (token.kind) {
          case "text":
            return <Fragment key={i}>{token.text}</Fragment>;
          case "bold":
            return (
              <strong key={i} className="font-semibold">
                <Tokens tokens={token.children} />
              </strong>
            );
          case "mark":
            return (
              <span key={i} className="font-semibold text-primary">
                <Tokens tokens={token.children} />
              </span>
            );
          case "placeholder":
            return (
              <span
                key={i}
                className="rounded-full bg-muted px-1.5 py-0.5 text-xs text-muted-foreground"
              >
                {`{${token.name}}`}
              </span>
            );
        }
      })}
    </>
  );
}

/** Marked text as React elements (never HTML); line breaks are kept. */
export function MarkedText({ text }: { text: string }) {
  const lines = splitLines(text);
  return (
    <>
      {lines.map((line, i) => (
        <Fragment key={i}>
          {i > 0 ? <br /> : null}
          <Tokens tokens={tokenizeLine(line)} />
        </Fragment>
      ))}
    </>
  );
}

/**
 * Read-only view of document blocks: the same content `RichBlocksEditor` edits. Marks become
 * elements (bold, a highlight in the primary colour, placeholders as typed in a muted pill);
 * `dangerouslySetInnerHTML` is never used.
 */
export function RichBlocksView({ blocks }: { blocks: TemplateBlock[] }) {
  if (blocks.length === 0) return null;
  return (
    <div className="grid min-w-0 gap-3 text-sm break-words">
      {blocks.map((block, i) => {
        switch (block.type) {
          case "heading":
            return block.level === 3 ? (
              <h5 key={i} className="font-medium">
                <MarkedText text={block.text} />
              </h5>
            ) : (
              <h4
                key={i}
                className={block.level === 1 ? "text-base font-semibold" : "font-semibold"}
              >
                <MarkedText text={block.text} />
              </h4>
            );
          case "paragraph":
            return (
              <p key={i}>
                <MarkedText text={block.text} />
              </p>
            );
          case "bullets":
            return (
              <ul key={i} className="grid list-disc gap-1 ps-5">
                {block.items.map((item, n) => (
                  <li key={n}>
                    <MarkedText text={item} />
                  </li>
                ))}
              </ul>
            );
          case "numbered":
            return (
              <ol
                key={i}
                start={block.start}
                className="grid list-decimal gap-1 ps-5"
              >
                {block.items.map((item, n) => (
                  <li key={n}>
                    <MarkedText text={item} />
                  </li>
                ))}
              </ol>
            );
          case "labelled":
            return (
              <dl key={i} className="grid gap-2">
                {block.items.map((item, n) => (
                  <div key={n} className="grid gap-0.5">
                    <dt className="font-semibold text-primary">{item.label}</dt>
                    {item.text ? (
                      <dd>
                        <MarkedText text={item.text} />
                      </dd>
                    ) : null}
                  </div>
                ))}
              </dl>
            );
          case "table":
            return (
              <div key={i} className="overflow-x-auto">
                <Table>
                  <TableHeader>
                    <TableRow className="hover:bg-transparent">
                      {block.numbered ? (
                        <TableHead className="w-10 text-xs">#</TableHead>
                      ) : null}
                      {block.columns.map((column, c) => (
                        <TableHead key={c} className="text-xs">
                          {column}
                        </TableHead>
                      ))}
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {block.rows.map((row, r) => (
                      <TableRow key={r} className="align-top">
                        {block.numbered ? (
                          <TableCell className="tabular-nums">{r + 1}</TableCell>
                        ) : null}
                        {row.map((cell, c) => (
                          <TableCell key={c} className="whitespace-normal">
                            <MarkedText text={cell} />
                          </TableCell>
                        ))}
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
            );
          case "pageBreak":
            return (
              <p
                key={i}
                className="border-t border-dashed pt-1 text-xs text-muted-foreground"
              >
                Page break
              </p>
            );
        }
      })}
    </div>
  );
}
