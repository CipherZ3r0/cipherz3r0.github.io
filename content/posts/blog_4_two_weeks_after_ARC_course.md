---
title: 'Slowly getting back into the rhythm (week 4 & 5)'
date: 2026-12-29
description: "Getting back into DSA, building a HTTP server in C++, learning more about systems and networking, contributing to Open Library, and getting my hands dirty with some product work."
tags:
- weekly-update
- development
- learning
- product building
---

It's been a couple of weeks since my last update, and things have finally started falling back into place.

In my [last post](https://cipherz3r0.github.io/posts/transitioning-back-from-mountains-to-work-is-hitting-me-hard/), I talked about how getting back to work after spending 15 days in the mountains was harder than I expected. And well, it took some time, but I think I've finally got my rhythm back.

Not that everything is perfectly organised now. There's still a fair amount of figuring things out, procrastinating a little, breaking things, and then spending hours trying to understand why they broke.

You know, the usual.

Anyway, here's what I've been up to.

## Back to DSA (again!)

I started picking up DSA again.

I've had a somewhat on-and-off relationship with it. Sometimes I'm consistent, sometimes other things take over, and suddenly it's been weeks since I last solved a problem.

So, I'm trying to get back into it without making a huge deal out of it. Just solving problems, revisiting concepts, and getting comfortable with thinking through problems again.

Nothing particularly exciting here, but something I wanted to get back to.

## Building a HTTP server from scratch in C++

One of the bigger things I've been working on is building a HTTP server from scratch using C++20.

And when I say from scratch, I mean actually getting into the socket programming side of things rather than relying on an existing framework to handle everything.

I started with a simple single-threaded server on Linux using IPv4 TCP sockets. Worked through the socket lifecycle, got it listening for incoming connections, and started figuring out how HTTP requests and responses actually move between a client and a server.

Then came request parsing, headers, routing, and handling request bodies.

One interesting challenge was handling request bodies using `Content-Length`. Since TCP doesn't guarantee that an entire request arrives in a single `recv()` call, I had to figure out how to collect the incoming bytes correctly across multiple reads.

I tested payloads of up to 5 KB while using a 1 KB buffer. Also implemented GET and POST routes, response headers, partial-send handling, and a few basic HTTP status codes.

It was a good reminder that there's quite a bit happening underneath what looks like a simple HTTP request.

And I'm not stopping at the single-threaded version. I'm currently extending it towards a multithreaded architecture with a worker pool so that the server can handle multiple clients concurrently.

**A little peek at the project:**

[HTTP Server - GitHub](https://github.com/CipherZ3r0/Http_server)

## Going a little deeper into systems and networking

Probably my favourite part of working on the HTTP server has been everything I've ended up learning along the way.

I've been spending time understanding concepts around networking and operating systems, including:

- Processes and threads, and how they differ.
- Inter-process communication (IPC).
- Threading and concurrent execution.
- TCP sockets and how connections are established and managed.
- How HTTP requests and responses are represented as bytes.
- How data travels through sockets and why a single `recv()` doesn't necessarily give you an entire message.

I used to interact with APIs and HTTP requests all the time, but building something that handles those requests at a lower level gives you a completely different perspective.

It's one thing to know how to send a request. It's another to understand what happens to those bytes along the way.

Still have a lot to learn here, but that's kind of the fun part.

## Open Library contribution

I've also been spending some time contributing to [Open Library](https://openlibrary.org/).

One of the things I worked on was migrating parts of the codebase from `requests` to `httpx2`.

It involved updating integrations while preserving existing behaviour, including timeouts, redirects, request parameters, and error handling.

Also spent some time updating and improving tests around the changes.

Working in a fairly large existing codebase is always a different experience from building something yourself. You have to understand why things were implemented a certain way before deciding how to change them.

And that's something I'm slowly getting better at.

## A little product work

Outside of development, I've also been involved in some product-related work.

We've been working on **Decoro**, and I've recently started doing some cold calls as part of our efforts to get the product in front of potential customers.

Definitely a different kind of work compared to sitting in front of a code editor.

It's interesting having to switch between technical conversations, understanding what potential customers actually need, and figuring out how to communicate the value of something we're building.

Not every call goes as expected, obviously. But it's a learning experience, and I think getting comfortable with this side of building products is just as important as the development itself.

You can check out what we're building here: [Decoro](https://decoro-client.vercel.app/).

## What's next?

For now, I want to keep the momentum going.

I'd like to finish extending the HTTP server with its multithreaded worker-pool architecture, stay consistent with DSA, and continue contributing to Open Library.

There's also product work happening in the background, so I'm sure there'll be plenty to juggle.

Nothing too dramatic this time. Just a couple of weeks of learning, building, contributing, and slowly getting back to doing things consistently.

See you in the next update! 👋