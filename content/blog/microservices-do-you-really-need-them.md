---
title: 'Do You Need Microservices?'
socialTitle: 'Splitting one operation across services turns it into a distributed transaction'
publishedAt: '2026-06-17'
summary: >-
  Split a monolith and every multi-step operation becomes a distributed
  transaction. Here's why I'd hand that job to an orchestrator.
tags:
  - microservices
  - architecture
  - saga
  - distributed-systems
updated: '2026-11-28'
crosspost_issue: 'https://github.com/0xadityaa/Portfolio/issues/90'
devto_url: 'https://dev.to/0xadityaa/microservices-do-you-really-need-them-4gfd'
---

Feels like every team runs [microservices](https://martinfowler.com/articles/microservices.html) now. Split the monolith, they said. It'll scale better, they said. And honestly, they're not wrong. Still, chopping your app into a pile of independent services is the easy part. Keeping those services in sync when something blows up halfway through? That's the actual job.

I've spent the past year as an associate engineer shipping and scaling production microservices, working closely with solution architects and principal engineers. Early on, one thing really bugged me. Our UI called an orchestrator, and the orchestrator called the real service. Why add the extra hop? Just call the service directly. One less network call, lower latency, simpler everything... right?

Boy, was I wrong.

So, do you really need microservices? **Only if you're ready to own distributed transactions, because that's what you sign up for the second each service gets its own database.** Once you cross that line, I'm firmly in the orchestrated saga camp, where one component owns the workflow instead of a bunch of services reacting blindly to each other's events.

## The short version

When your data lives across several independent services, a boring multi-step operation like placing an order turns into a distributed transaction. If step three fails, something has to cleanly undo steps one and two. The [saga pattern](https://microservices.io/patterns/data/saga.html) handles that, and it comes in two flavours, decentralised event-driven choreography and centralised command-driven orchestration. Orchestration takes more setup upfront and is almost always the right call once a system grows.

## What even is a distributed transaction?

In a monolith, if something breaks mid-operation, the database rolls everything back for you. ACID has your back and life is good.

With microservices, that safety net vanishes. `Order Service`, `Payment Service`, and `Inventory Service` each own their own database under the [database-per-service](https://microservices.io/patterns/data/database-per-service.html) rule, so no single transaction covers all three. If the payment succeeds and the inventory reservation fails, congrats, you now have a half-finished order in production and real money stuck in the middle.

That's the distributed transaction problem, and it's the very first wall teams hit when they go all in on microservices.

## Enter the saga

A [saga](https://learn.microsoft.com/en-us/azure/architecture/patterns/saga) is a chain of local transactions. Each service does its piece, and if a step fails, you run **compensating transactions** to undo the steps that already succeeded. Think of it as an undo plan baked straight into your architecture.

There are two ways to wire one up.

## Choreography vs orchestration

Picture a restaurant kitchen.

**Choreography** is a kitchen with no head chef. Every station listens for the previous one to yell that they're done, then jumps in. Grill hears "prep done!" and fires the steak. Fry hears "steak done!" and drops the fries. It works smoothly right up until somebody misses a shout, or two stations react to the same shout, and suddenly nobody knows what state the order is in.

**Orchestration** is a kitchen with a head chef holding the ticket. They tell grill to fire, wait for the nod, then tell fry to drop. When something goes sideways, they know exactly what happened and who has to undo what.

### Choreography

Services publish events and other services listen and react, with no central controller and everything decoupled.

**The good part** is that services genuinely don't know about each other. On a whiteboard it looks like pure, textbook microservices.

**The bad part** shows up as soon as a workflow grows past 3 or 4 services (my rule of thumb, not a measured threshold). Debugging turns into guesswork because there's no single place to check where a transaction stands. You end up stitching logs together from six services and praying the timestamps line up. Cyclic dependencies sneak in too, because services start listening to each other's failure events just to compensate for them.

### Orchestration

One central **orchestrator** runs the whole workflow, sending each service an explicit command, waiting for a reply, and deciding what happens next.

- **Command-driven.** The orchestrator tells `Payment Service` to charge and gets back "success". It tells `Inventory Service` to reserve and gets back "failed". It tells `Payment Service` to refund. Done.
- **Full visibility.** At any moment you can ask the orchestrator which step a transaction is on and exactly why it stopped.
- **One home for compensation.** When something fails, the orchestrator already knows what succeeded and fires the rollbacks in order without guessing.

Written out, that failed order reads like a five-line script from top to bottom, which is the whole point.

```text
UI            -> Orchestrator : placeOrder(order-42)
Orchestrator  -> Payment      : charge(order-42)        <- ok
Orchestrator  -> Inventory    : reserve(order-42)       <- FAILED: out of stock
Orchestrator  -> Payment      : refund(order-42)        <- ok   (compensation)
Orchestrator  -> UI           : order-42 rejected: out of stock
```

With choreography those exact same five steps still exist. They're just scattered across the event handlers of three separate services, and no single file shows them in order.

## Back to my "why the extra hop?" question

Here's why calling the service directly would have been so much worse.

When our UI calls the orchestrator, the orchestrator isn't a dumb middleman forwarding traffic. It's coordinating a multi-step transaction that might touch 3 or 4 services. If the UI called each service itself, the UI would have to run the saga, deciding what to call next, catching partial failures, and firing compensation calls. You'd be building a distributed orchestrator inside your frontend. Please don't.

Route through the orchestrator and the UI stays simple and focused. The orchestrator stays focused on sequencing. Each service stays focused on its own domain. Everybody has one job. That "extra network call" isn't overhead; it's the architecture doing its job.

## Why orchestration wins as you grow

**Visibility.** You get one place to check the state of any business transaction, which is priceless when you're on call at 2am.

**Simpler services.** A service runs commands and reports back without needing to know the wider business flow. That belongs to the orchestrator.

**No cyclic dependencies.** Choreography breeds coupling in disguise when services start reacting to each other's failure events. With orchestration, the arrows only point one way.

**Easier testing.** Mock the service replies and you can test the entire workflow in isolation instead of spinning up the whole event mesh.

## Where I'd stop trusting this post

**The orchestrator can become a single point of failure and a bottleneck.** AWS flags this directly in its own [guidance on saga orchestration](https://docs.aws.amazon.com/prescriptive-guidance/latest/cloud-design-patterns/saga-orchestration.html), and it's a completely fair hit. Every workflow now leans on one component, so it has to persist state, survive a restart mid-saga, and scale with all your traffic. That's why teams reach for a durable workflow engine like [AWS Step Functions](https://aws.amazon.com/step-functions/) or [Temporal](https://docs.temporal.io/) instead of rolling their own, which brings operational weight choreography avoids.

**Simple flows don't need it.** If you only have two or three services and zero compensation logic, [choreography](https://docs.aws.amazon.com/prescriptive-guidance/latest/cloud-design-patterns/saga-choreography.html) is less to build and less to run.

**Orchestrators love to accumulate business logic.** Keep yours strictly to sequencing and compensation. The moment pricing rules and validation creep inside, you've rebuilt the monolith with extra network calls.

**You might not need the split at all.** Martin Fowler's [MonolithFirst](https://martinfowler.com/bliki/MonolithFirst.html) points out that most successful microservice systems started out as a monolith that grew too big. A single database transaction is still the cheapest saga in existence.

**This isn't a benchmark.** Everything here comes from working inside an orchestrated system and reading the patterns, not from running both styles side by side on the same workflow.

## The takeaway

Choreography is an easy place to start. Orchestration is where a microservices setup that ships and scales usually ends up.

Plenty of teams pick choreography first because it feels clean and decoupled. For tiny flows, it is. Eventually complexity catches up, and you spend more time tracing scattered event chains than building features. An orchestrator makes your business logic explicit, visible, and testable. That isn't overhead; it's just being kind to future you.

Whenever a business operation needs a compensating step across more than one service, I give it an orchestrator. Future you, and whoever holds the pager, will be glad you did.
