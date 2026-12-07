## Card
Hero "$5.90 per million" in #D97757 next to "$5,900 per billion" in #FAF9F5 on #30302E, with the small caption "one event, 12 Lambda consumers, AWS list prices". Reuse public/images/blog/event-bill-per-million.svg if it fits.

## Launch thread
If you are about to go event-driven on AWS, multiply before you build. One event fanned out to 12 small Lambda consumers costs about $5.90 per million events, which is about $5,900 at a billion a month, before payload size or retries.

[image: card]
---
The model, on public US East list prices: EventBridge publish $1.00, Lambda requests $2.40 for 12 million, Lambda compute $2.50 at 128 MB and 100 ms per call. Total $5.90 per million events. The 128 MB and 100 ms are my assumptions.
---
Fan-out is the multiplier. More than 80% of the 12-consumer cost is the consumers, so every new subscriber on a busy event adds its own request line and compute line, forever.
---
Payload size matters too. EventBridge counts each 64 KB chunk as one event, so a 256 KB payload bills as four and the 12-consumer cost goes from $5.90 to $8.90 per million. Send an ID and what changed, and let the consumer fetch the rest.
---
Rule: events per month, times consumers per event, times 64 KB chunks per payload. At a few million events the total is lunch money, so optimise for clarity. At a billion, run that multiplication on the whiteboard.

## Link reply
The cost table at three volumes, the retry-loop warning and the best objection to doing this at all: <BLOG_URL>

## Long post (for when X Premium is active)
Three whiteboard decisions set an event-driven bill on AWS: fan-out, payload size and retry behaviour.

I built a small cost model from public US East list prices, checked on 9 October 2026, free tier ignored. A consumer is a Lambda at 128 MB and 100 ms per invocation, which is my assumption. One event sent to 12 of them costs, per million events:
→ EventBridge publish: $1.00
→ Lambda requests: $2.40
→ Lambda compute: $2.50
→ Total: $5.90

At three volumes, for 12 consumers: $5.90 at 1 million events a month, $590 at 100 million and $5,900 at 1 billion. A 256 KB payload bills as four events and lifts the billion-event figure to $8,900.

More than 80% of the cost is consumers, not the broker. Keep events skinny, send an ID, and be picky about who listens.

This is a model, not a bill. It leaves out logs, data transfer, the database reads a claim-check pattern adds, and whatever your consumers call downstream. Kafka also changes the math, since a cluster is priced by brokers and storage rather than per event.

## X Article
Title: Read the Event-Driven Bill First
Host post: If you are choosing between REST calls and events on AWS, price the fan-out before you build it.
One event to 12 Lambda consumers is about $5,900 per billion events. Here is the model and the three decisions that move it.

## Follow-ups
1. (+7 days) "At my scale this does not matter." Correct. Under a few million events a month the whole event bill is lunch money and your time is the expensive part, so optimise for clarity. The multiplication matters once volume or fan-out gets large.
2. (+14 days) The best objection to costing this first comes from Martin Fowler: the real price of events is losing sight of the flow, since no single place in the code shows what happens after "Order Placed". I did not put a number on that cost.

## Substack Note
Pretty architecture and cheap architecture are two different things. I kept watching teams go event-driven for good reasons and then get surprised by a bill nobody had modelled, so I built the model from public AWS prices.

One event sent to 12 small Lambda consumers costs about $5.90 per million events. At a billion events that is about $5,900, before a large payload or a retry loop gets involved. More than 80% of it is the consumers, not the broker.

The post has the table at three volumes, the 64 KB payload rule and where the model stops being useful: <BLOG_URL>
