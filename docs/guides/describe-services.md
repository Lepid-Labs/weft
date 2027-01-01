# Describe services and draw their diagrams

For a project made of several services. You state in each service's document what it offers and what it calls, and weft
draws a diagram of each service and a map of all of them. `weft check` then reports a call to something that does not
exist.

## Describe a service

Write one [Markdoc document](markdoc-documents.md) per service. The `id` in its front matter is the service's ID.

```markdown
---
id: orders
format: markdoc
---
# Orders

{% service /%}

{% outside #shopper name="Shopper" /%}
{% outside #database name="Database" store=true /%}

## Order store {% #store %}
{% part /%}

Saves each order before anything else happens.

## Order status {% #status %}
{% offer part="store" /%}

Answers where an order is.

## Place an order {% #place %}
{% call from="shopper" to="store" flows=["place-order"] /%}

## Ask for a payment {% #ask-payment %}
{% call from="store" to="payments/charge" state="planned" /%}

Sent once per order.
```

`part`, `offer` and `call` take their ID and their name from the heading above them, one to a heading.

| Tag | States | Attributes |
|-----|--------|------------|
| `service` | That this document describes a service. The diagram is drawn where the tag stands | `state` |
| `part` | A part inside the service | none |
| `offer` | Something others can call | `part`, the part that answers |
| `call` | That one thing calls another | `to`; `from`, if not the service as a whole; `state`; `flows` |
| `outside` | Something without a document of its own, such as a person or a database | `#id`, `name`, `store=true` for a database, `state` |

`state` is `running` (the default), `built` for what exists but is not in use, or `planned`. The diagram draws the last
two with dashes and dots.

What a call's `to` can name:

| Written as | Means |
|------------|-------|
| `store` | A part of this service, or something `outside` declared here |
| `payments` | Another service |
| `payments/charge` | What another service offers, by its heading's ID |

State a call in the document of the service that makes it. If the caller is `outside`, state it in the document of the
service that is called.

In weft, a click on a box opens that service's document, and a click on an arrow opens the flows that show the call, or
the section that states it if there are none.

## Show request flows

Write a flow as a Mermaid sequence diagram in a document of its own, with an `id` in its front matter. Use the services'
IDs as the participants.

````markdown
---
id: place-order
---
# Place an order

```mermaid
sequenceDiagram
  shopper->>orders: order
  orders->>payments: charge
  payments-->>orders: receipt
```
````

A call names it in `flows`. The name is looked up beside the service's own document. Write `payments/refund` for a flow
that is kept beside another service's document.

Every solid arrow between two described services must be a call that one of their documents states. Dashed arrows are
answers, and are not checked.

## Show the map

Put `{% service-map /%}` in any Markdoc document. It draws every service in the graph, and what is outside them. Calls
between the same two services share an arrow. Databases are left out, since each service's own diagram shows its own.

To draw services from several repositories, [map them](multiple-repositories.md) in the config of the repository that
holds the map.

## Keep a diagram that GitHub shows

GitHub shows tags as text. To show a diagram there too, put a comment in any document:

```markdown
<!-- weft:service-diagram orders -->
<!-- weft:service-map -->
```

Then run `weft diagrams`. It writes a Mermaid diagram under each comment, and replaces it the next time.
`weft check` warns when one is out of date.

## Check the calls

`weft check` reports these, each with the document and the line:

| Rule | Reports |
|------|---------|
| `call-service-unknown` | A call to a service that no document describes |
| `call-offer-missing` | A call to something the service does not offer |
| `call-flow-missing` | A flow that no document has as its `id` |
| `flow-call-unstated` | A sequence diagram showing a call that no document states |
| `service-duplicate` | Two documents describing the same service |
| `diagram-stale` | A saved diagram that weft would now draw differently |

Run it where all the services are in one graph. A repository checked by itself cannot see the others, so there turn
`call-service-unknown` off with the [`rules`](validation.md#severities) config block.

To see who depends on something you are editing, compare with a branch:

```sh
weft check --since main
```

It warns (`offer-changed`) about each offer whose section was edited since that branch, and names the services that call
it. The comparison reads git history, so it needs a clone that has the branch.
