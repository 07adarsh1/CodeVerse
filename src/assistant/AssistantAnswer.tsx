import { Fragment, useEffect, useState } from "react";
import { citation, normalizeCitations, type Ref } from "./assistant-context";

function Code({ lang, body }: { lang: string; body: string }) {
  const [html, show] = useState("");
  useEffect(() => {
    let active = true;
    if (lang && body.length < 20000)
      void import("highlight.js/lib/common")
        .then(({ default: hl }) => {
          if (active && hl.getLanguage(lang))
            show(hl.highlight(body, { language: lang }).value);
        })
        .catch(() => {});
    return () => {
      active = false;
    };
  }, [lang, body]);
  return (
    <pre>
      {html ? (
        <code dangerouslySetInnerHTML={{ __html: html }} />
      ) : (
        <code>{body}</code>
      )}
    </pre>
  );
}
type Props = {
  text: string;
  refs: Ref[];
  open: (ref: Ref, line: number) => void;
};
// Deliberately limited Markdown. No URLs, embedded HTML, images or model tools.
export function Answer({ text, refs, open }: Props) {
  function inline(line: string) {
    return normalizeCitations(line)
      .split(
        /(\[S\d{1,2}(?::L\d{1,6}(?:[-\u2010-\u2014]L?\d{1,6})?)?\]|\*\*[^*]+\*\*|`[^`]+`)/g,
      )
      .map((part, i) => {
        const hit = citation(part, refs);
        if (hit)
          return (
            <button
              key={i}
              className="aiRef"
              title={hit.ref.path}
              onClick={() => open(hit.ref, hit.line)}
            >
              {part}
            </button>
          );
        if (part.startsWith("**") && part.endsWith("**"))
          return <strong key={i}>{part.slice(2, -2)}</strong>;
        if (part.startsWith("`") && part.endsWith("`"))
          return <code key={i}>{part.slice(1, -1)}</code>;
        return part;
      });
  }
  return (
    <div className="aiMarkdown">
      {text.split("```").map((block, i) => {
        if (i % 2) {
          const pos = block.indexOf("\n");
          return (
            <Code
              key={i}
              lang={pos < 0 ? "" : block.slice(0, pos).trim()}
              body={block.slice(pos + 1)}
            />
          );
        }
        return (
          <Fragment key={i}>
            {block.split("\n").map((line, j) => {
              if (/^#{1,6} /.test(line))
                return <h4 key={j}>{inline(line.replace(/^#+ /, ""))}</h4>;
              if (/^[-*] /.test(line))
                return <div key={j}>• {inline(line.slice(2))}</div>;
              return line ? <p key={j}>{inline(line)}</p> : null;
            })}
          </Fragment>
        );
      })}
    </div>
  );
}
