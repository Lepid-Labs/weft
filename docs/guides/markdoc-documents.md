# Write documents in Markdoc

[Markdoc](https://markdoc.dev) is Markdown plus tags that carry data. Use it for a document whose sections need names
that survive a reworded heading, or that [describes a service](describe-services.md). Every other document can stay plain Markdown.

## Opt in

Add `format: markdoc` to the document's front matter. The file keeps its `.md` ending:

```markdown
---
format: markdoc
---
# Orders

## Ask for a payment {% #ask-payment %}

Sent once per order.
```

On GitHub the document shows as Markdown, with its tags visible as text.

## Name a section

Write the ID after the heading: `## Ask for a payment {% #ask-payment %}`. Link to it like any other anchor, as in
`orders.md#ask-payment`. The heading's words can then change freely.

An ID starts with a lower-case letter and holds lower-case letters, digits, `-` and `_`.

| Case | What happens |
|------|--------------|
| A heading without an ID | It gets its anchor from its words, as in Markdown |
| A link by the heading's words, after the section got an ID | It keeps working, and `weft check` suggests the ID |
| A heading reworded while a link uses the old words | `weft check` fails, and names the section's ID |
| The same ID twice, or an ID equal to another heading's anchor | `weft check` fails, with the lines |

Two limits remain. GitHub does not know these IDs, so there a link opens the right document but not the section. And a
link still holds the file's path, so moving a file breaks it until the link is updated.

## What differs from Markdown

- Raw HTML shows as text. HTML comments are left out.
- Task lists (`- [ ]`) and bare URLs are not turned into checkboxes and links.
- Code blocks are shown as written, including any `{% %}` in them.
- A host's [remark plugins](reading.md) do not apply. Rehype plugins do.
- An unknown tag, a tag that is never closed, or a wrong attribute is an error in `weft check`, with its line.
