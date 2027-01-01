# 0028 Let a document opt in to Markdoc

Status: accepted

## Context

Two things cannot be said in Markdown. A section has no name but its heading, so rewording the heading breaks every
link to it. And prose cannot state a fact, such as that one service calls another, in a form a tool can check or draw.
[0016](0016-standard-markdown-links.md) ruled out a syntax of Weft's own, because documents are also read on GitHub.

## Options

- **Sidecar files**: already there for links, but a fact then sits in another file than the text that explains it, and
  the two drift.
- **Markdown directives**: the smallest change to the renderer. Weft would have to define and check every attribute
  itself, and the syntax collides with ordinary text holding a colon.
- **MDX**: documents contain code that runs, which is unsafe for text from many authors, and much ordinary Markdown
  does not parse.
- **AsciiDoc, MyST, Quarto**: each brings its own renderer or asks for documents to be rewritten.
- **Markdoc**: Markdown plus tags that carry typed attributes, checked against a schema and reported with a line. A
  JavaScript library that runs in Node and in the browser.

## Decision

**A document opts in to Markdoc with `format: markdoc` in its front matter.** The file keeps its `.md` ending, and
every other document stays as it is.

- A heading can carry a section ID, `## Refunds {% #refunds %}`, which becomes its anchor.
- This amends 0016 for these documents only. Links are still standard Markdown links, and a heading without an ID
  still gets GitHub's slug.
- Raw HTML in such a document is text, as Markdoc has it, and a host's remark plugins do not apply, since there is no
  Markdown tree for them to work on. Rehype plugins do, and the sanitizer runs last as always.

## Consequences

- `@markdoc/markdoc` is a dependency of core. A browser loads it only for a page that needs it: as a lazy chunk in the
  UI, and from a pinned CDN address in the embed, like mermaid ([0014](0014-mermaid-rendering.md)). If it cannot be
  loaded, the document still shows, with its tags as text.
- GitHub shows the tags as text too, and does not know the IDs, so there a link opens the right document but not the
  section.
- A link by a heading's words keeps working after the section gets an ID, so adding IDs breaks nothing. `weft check`
  suggests the ID instead.
- Headings and links are indexed with the Markdown parser, which reads them the same way, so only the check and the
  page need the library. A test holds the two parsers to the same anchors over this repository's own documents.
