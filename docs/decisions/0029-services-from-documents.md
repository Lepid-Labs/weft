# 0029 Draw services from what their documents state

Status: accepted

## Context

A set of services is usually explained with diagrams: one of the whole, and one of each service. Drawn by hand, they
repeat what the text says, in every repository that mentions a service, and nothing notices when one of them is
wrong. [0003](0003-no-graph-overview.md) ruled out drawing the graph of documents. What services call is another
graph, and a diagram is how people read it.

## Options

- **Hand-written diagrams, checked against each other**: a check can compare two diagrams but cannot say which is
  right.
- **A service file** beside the documents, such as YAML: easy to check, but a fact then sits apart from the text that
  explains it, and the two drift.
- **Reading the code**: says what is called but not why, needs a reader for each language, and knows nothing of what
  is planned. It can be added later as a check on the documents.
- **Tags in each service's own document**: the fact stands under the heading that explains it, in the repository of
  the service it is about.

## Decision

**A service's document states its parts, what it offers and what it calls, as Markdoc tags
([0028](0028-markdoc-documents.md)). Weft draws the diagrams from them and checks them against each other.**

- Each call is stated once, by the service that makes it. A call from something without a document, such as a person,
  is stated by the service that is called.
- The map of all services is drawn from the graph and stored nowhere. A diagram that must also show on GitHub can be
  saved in a document with `weft diagrams`, and `weft check` says when it is out of date.
- Request flows stay hand-written sequence diagrams. Their order and conditions are not in the tags, and a drawing
  that tried to infer them would be wrong. The check compares them with the stated calls.

0003 stands: documents and links are still shown as lists.

## Consequences

- A check across services needs all their documents in one graph, so it runs where the repositories are mapped
  ([0020](0020-multi-repo-roots-by-identity.md)). A repository checked alone reports calls to the others as unknown,
  unless it turns `call-service-unknown` down.
- Renaming something a service offers fails the check until its callers' documents follow.
- The diagrams are as true as the documents. Weft compares documents with each other, not with the code.
- Mermaid lays the diagrams out, so a large map is only as tidy as Mermaid makes it.
