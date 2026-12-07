## Card
Diagram on #30302E: UI to Orchestrator to Payment and Inventory, with the Orchestrator to UI "rejected: out of stock" path. The Orchestrator box and the refund arrow in #D97757, the rest in #FAF9F5.

## Launch thread
If your services each own a database, placing one order is a distributed transaction, and something has to undo step 1 and 2 when step 3 fails. I used to think our orchestrator was an extra network hop. It is the thing that owns that undo.

[image: card]
---
In a monolith the database rolls everything back. With database-per-service, Order, Payment and Inventory each have their own, so if payment succeeds and the inventory reservation fails you have a half-finished order and real money stuck in the middle.
---
A saga handles it with compensating transactions. Choreography has services react to each other's events, and orchestration has one component send commands. Past about 3 or 4 services, choreography gets hard to debug (my rule of thumb, not a measured threshold).
---
With choreography the failed order's five steps still exist, scattered across the event handlers of three services. With an orchestrator they read top to bottom: charge, reserve, failed, refund, reject.
---
Rule: when an operation needs a compensating step across more than one service, give it an orchestrator, and keep it to sequencing and compensation only.

## Link reply
The restaurant-kitchen comparison, the five-line failed-order trace and where orchestration is the wrong call: <BLOG_URL>

## Long post (for when X Premium is active)
Our UI called an orchestrator, and the orchestrator called the real service. I spent a while thinking that extra hop was waste. I was wrong.

Once each service owns its database, placing an order is a distributed transaction. In a monolith the database rolls back for you. Across Order, Payment and Inventory, nothing does, so if payment succeeds and the inventory reservation fails, something has to undo the charge.

That is the saga pattern: a chain of local transactions plus compensating transactions. There are two ways to wire it:
→ Choreography: services react to each other's events, with no controller. Debugging means stitching logs from several services.
→ Orchestration: one component sends each command, waits for the reply and runs the rollbacks in order.

If the UI called each service itself, the UI would have to run the saga. That is a distributed orchestrator inside your frontend.

Where I would stop trusting this: the orchestrator can become a single point of failure, so use a durable workflow engine such as AWS Step Functions or Temporal instead of rolling your own. Two or three services with no compensation logic do not need it, and a single database transaction is still the cheapest saga there is. This is not a benchmark of the two styles on one workflow.

## X Article
Title: Why Microservices Need an Orchestrator
Host post: If your services each own a database, you already run distributed transactions, whether or not anything owns the rollback.
This is why I stopped calling the orchestrator hop waste.

## Follow-ups
1. (+7 days) "Isn't the orchestrator a single point of failure?" AWS says so in its own saga orchestration guidance. It has to persist state, survive a restart mid-saga and scale with your traffic, which is why teams reach for Step Functions or Temporal instead of building their own.
2. (+14 days) "Orchestrators collect business logic." They do. Keep yours to sequencing and compensation, because the moment pricing rules and validation creep in you have rebuilt the monolith with extra network calls.

## Substack Note
Early on in my year of shipping microservices, one thing bugged me: our UI called an orchestrator, and the orchestrator called the real service. I assumed the extra hop was waste. One less network call, lower latency, simpler everything.

I was wrong. Once each service owns its database, placing an order is a distributed transaction, and if step three fails something has to undo steps one and two. The orchestrator is that owner. Without it the UI ends up running the saga, or the undo logic gets scattered across three services' event handlers.

The post has the choreography versus orchestration comparison, a five-line failed-order trace and the limits of my argument: <BLOG_URL>
