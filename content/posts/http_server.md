---
title: 'Creating a Simple HTTP Server in C++ From Scratch'
date: 2026-12-31
description: "A beginner-friendly walkthrough of building an HTTP server in C++20, starting with sockets and TCP and working all the way up to parsing HTTP requests and sending responses."
tags:
- cpp
- networking
- http
- learning
---

## Create a Simple HTTP Server in C++ From Scratch

I've been spending some time learning how things work behind the scenes instead of just using libraries that do everything for me.

One thing I wanted to understand better was how a web server actually works.

We write an API, run a backend application, send a request from a browser, and somehow get a response back. Frameworks like FastAPI, Express, and Django make the whole process look almost trivial—like waving a magic wand and hoping `localhost` cooperates.

But what actually happens underneath? (Spoiler: it's not magic, it's mostly the operating system doing a lot of unpaid labor.)

How does a server know that someone is trying to connect to it? How does it receive a request? How does it know where the request ends? And how does it send a response back?

I decided to build a small HTTP server in C++ to understand these things myself.

No web framework, no networking library, and no HTTP parsing library. Just C++ and Linux socket programming.

This is a walkthrough of what I built and, more importantly, how each part works. I'll start with the basic concepts and work towards the complete server, so you don't need prior experience with socket programming to follow along.

**The project:** [Http_server on GitHub](https://github.com/CipherZ3r0/Http_server)

> **Note:** I'll keep updating the repo as I learn and experiment more, so you may see some changes there compared to what's shown in this post. for the current version you can check out commit - e5c0f31


## 1. First, what are we actually building?

Before writing code, let's understand what our server is supposed to do.

Imagine opening your browser and entering:

`http://127.0.0.1:3000/`

Your browser needs to communicate with a program running on your computer. That program receives the request, figures out what the browser is asking for, and sends something back.

Our server will do exactly that.

Here's what we're going to support:

| Method | Endpoint | Expected response |
|---|---|---|
| GET | `/` | Welcome to the server |
| GET | `/api/version` | Server version |
| POST | `/api/echo` | Returns the request body |
| GET | Any unknown path | 404 Not Found |
| Unsupported method | Any path | 405 Method Not Allowed |

We'll also handle a few other things:

- Read HTTP request lines and headers.
- Receive request bodies using `Content-Length`.
- Handle requests arriving in multiple chunks.
- Validate basic request information.
- Construct and send proper HTTP responses.
- Handle cases where `send()` sends fewer bytes than requested.

We're not building a production-ready web server. The goal is to understand the fundamentals.

Our implementation uses Linux, IPv4, TCP, and C++20. It accepts and handles one client connection at a time.

## 2. Understanding the basics before touching sockets

There are a few terms we should understand first. They might sound intimidating, but the ideas are fairly simple.

### 2.1 What is a client and what is a server?

A client is something that requests a service.

A server is a program that waits for requests and responds to them.

For example:

- Your browser is a client.
- `curl` is a client.
- Our C++ application is a server.

When you visit a website, your browser sends a request to a server. The server processes that request and sends a response.

That's the basic client-server model.

### 2.2 What is an IP address?

An IP address identifies a network interface that a device can communicate with.

For example:

`127.0.0.1`

This is the loopback address, commonly called localhost. It refers to your own machine.

For this project, we'll use `127.0.0.1`, meaning our server will only be accessible locally.

### 2.3 What is a port?

An IP address identifies the network destination, but a computer can run multiple network applications simultaneously.

How does the operating system know which application should receive incoming traffic?

That's where ports come in.

Think of an IP address as the address of an apartment building and a port as a particular apartment number inside it. Without ports, the OS would just stand in the lobby holding a packet, yelling "WHO ORDERED THIS?!" at every running program.

For example:

- `127.0.0.1:3000`
- `127.0.0.1:8080`
- `127.0.0.1:5000`

These are different endpoints on the same machine.

Our server will listen on port `3000`.

### 2.4 What is a socket?

A socket is an endpoint that programs use to communicate over a network.

On Linux, we create and interact with sockets through system calls—which is basically your program politely asking the OS kernel, "Hey, can I borrow a network pipe?"

One important thing to understand is that Linux represents many operating system resources using **file descriptors**.

A file descriptor is simply an integer that identifies an open resource in the kernel's per-process file descriptor table. To your program, it's just an `int`. To the OS, it's a pointer to all the internal kernel state, buffers, and network plumbing for that connection.

For example, when you open a file, Linux gives your program a file descriptor. When you create a socket, Linux also gives your program a file descriptor.

That's why you'll see variables such as:

```cpp
int server_fd;
int client_fd;
```

The `_fd` suffix stands for file descriptor.

These integers identify our sockets. They are not the actual network connections themselves; they're handles that let us operate on tho
---se sockets.

### 2.5 What is TCP?

TCP stands for Transmission Control Protocol.

It's a transport protocol that allows two applications to exchange data reliably over a network.

For our purposes, there is one particularly important property:

**TCP provides a continuous stream of bytes, not separate messages.**

Think of TCP like a very reliable friend who promises to deliver every word of your letter, but might hand it to you ripped into random confetti pieces—in the exact right order, though! The OS kernel's TCP/IP stack handles all the messy details behind the scenes: sequence numbers, acknowledgments (ACKs), retransmissions if packets get lost, and congestion control. Your C++ program doesn't have to worry about dropped Wi-Fi packets; the kernel smooths that out and hands you a clean stream of bytes.

This is worth remembering because it affects almost everything we'll build.

Suppose a client sends:

```text
Hello World
```

You might expect the server to receive all 11 bytes in one operation.

But TCP doesn't guarantee that.

The server might receive:

```text
Hello
```

and then:

```text
 World
```

Or it might receive all 11 bytes together.

TCP handles the delivery and ordering of bytes, but it doesn't understand where your application-level messages begin or end.

We'll come back to this when we start reading HTTP requests.

### 2.6 Where does HTTP fit into all this?

HTTP is an application-layer protocol.

It defines the structure and meaning of requests and responses exchanged between clients and servers.

TCP handles the delivery of bytes.

HTTP tells us what those bytes represent.

Our server will use TCP sockets to receive data and then interpret that data as HTTP.

Keep this distinction in mind:

- **Socket programming** gives us a way to communicate.
- **TCP** transports bytes between endpoints.
- **HTTP** defines how those bytes represent requests and responses.

Now we're ready to start building.


## 3. Understanding the server's lifecycle

Before implementing anything, let's look at the complete journey of a request.

Our server will follow this sequence:

1. Create a socket.
2. Assign an IP address and port to it.
3. Start listening for incoming connections.
4. Accept a client connection.
5. Receive the HTTP request.
6. Parse the request.
7. Decide what response to return.
8. Send the response.
9. Close the client connection.

In programming terms, this looks something like:

```text
             CLIENT
                |
                | TCP connection
                v
        +----------------+
        |  Server Socket |
        +----------------+
                |
             accept()
                |
                v
        +----------------+
        |  Client Socket |
        +----------------+
                |
              recv()
                |
                v
        +----------------+
        | Parse HTTP     |
        | Request        |
        +----------------+
                |
                v
        +----------------+
        | Route Request  |
        +----------------+
                |
                v
        +----------------+
        | Build Response |
        +----------------+
                |
              send()
                |
                v
        +----------------+
        | Close Client   |
        +----------------+
```

Let's understand every step.

## 4. Creating our first socket

The first thing we need is a socket.

Linux provides the `socket()` system call for this.

Its general form is:

```cpp
socket(domain, type, protocol);
```

For our server:

```cpp
int server_fd = socket(AF_INET, SOCK_STREAM, IPPROTO_TCP);
```

Let's break down those arguments.

**`AF_INET`**

This tells Linux that we want an IPv4 socket.

IPv4 addresses look like:

`127.0.0.1`

There are other address families, such as `AF_INET6` for IPv6 and `AF_UNIX` for local inter-process communication.

**`SOCK_STREAM`**

This tells Linux that we want a stream-oriented socket.

For this project, that means TCP.

There is also `SOCK_DGRAM`, which is commonly used with UDP.

**`IPPROTO_TCP`**

This explicitly selects TCP as the transport protocol.

The `socket()` call returns a file descriptor if successful. Otherwise, it returns `-1` (which is Linux's way of saying "nope").

Behind the scenes, the kernel allocates a socket structure, sets up its send/receive buffers, and hooks it up to the network stack.

```cpp
if (server_fd < 0) {
    perror("socket");
    return -1;
}
```

`perror()` prints an error message based on the most recent system error.

At this point, we have a socket, but it isn't listening on any particular IP address or port yet.

We need to configure it.

## 5. Understanding `sockaddr_in`

Linux needs to know which address our server should use.

For IPv4 sockets, we use the `sockaddr_in` structure.

```cpp
sockaddr_in server_address{};
```

This structure contains the information needed to describe an IPv4 socket address.

The three fields we'll use are:

```cpp
server_address.sin_family = AF_INET;
server_address.sin_port = htons(3000);
server_address.sin_addr;
```

Let's understand them.

**`sin_family`**

Specifies the address family. We're using IPv4, so we assign `AF_INET`.

**`sin_port`**

Specifies the port on which the server should listen.

Notice that we're using `htons()`.

Why?

### 5.1 What are `htons()` and network byte order?

Computers represent numbers using bytes. However, different computer architectures can store multi-byte numbers in different byte orders (the classic big-endian vs. little-endian holy war).

Network protocols use a standard representation called network byte order, which is big-endian. So if your x86/ARM machine is little-endian and you don't convert your port number, port `3000` turns into `47115` on the wire, and you'll spend an hour wondering why `curl` is getting "Connection refused."

`htons()` means:

**Host TO Network Short**

It converts a 16-bit number from the computer's native byte order to network byte order.

Since a port number is 16 bits, we use `htons()`.

There are also:

- `htonl()` — Host To Network Long.
- `ntohs()` — Network To Host Short.
- `ntohl()` — Network To Host Long.

For example:

```cpp
server_address.sin_port = htons(3000);
```

When reading a port number from a network address back into a normal integer, we use `ntohs()`.

This is why our code later uses:

```cpp
ntohs(client_address.sin_port);
```

### 5.2 Converting an IP address with `inet_pton()`

Our IP address is currently a human-readable string:

```cpp
"127.0.0.1"
```

But the socket structure expects the address in its binary network representation.

Linux provides `inet_pton()` for this.

```cpp
inet_pton(
    AF_INET,
    "127.0.0.1",
    &server_address.sin_addr
);
```

Its arguments are:

1. The address family.
2. The IP address as a string.
3. A pointer to the destination address structure.

It returns:

- `1` when conversion succeeds.
- `0` when the address is invalid.
- `-1` when an error occurs.

That's all we need to configure the server's address.

## 6. Binding the socket to an address

We've created a socket and configured its IP address and port.

Now we need to associate that address with the socket.

This is what `bind()` does.

```cpp
int bind_result = bind(
    server_fd,
    reinterpret_cast<const sockaddr*>(&server_address),
    sizeof(server_address)
);
```

Let's look at the arguments.

**`server_fd`**

The socket we created earlier.

**`reinterpret_cast<const sockaddr*>(&server_address)`**

You might notice something unusual here.

We have a `sockaddr_in` structure, but `bind()` expects a pointer to `sockaddr`.

Why?

The socket API uses a general address structure called `sockaddr` so that different address families can share common system calls.

`sockaddr_in` contains the IPv4-specific information. We pass its address through the expected general pointer type.

**`sizeof(server_address)`**

The size of the address structure.

If `bind()` succeeds, our socket is now associated with:

`127.0.0.1:3000`

If another application is already using an incompatible binding, this operation may fail.

We should always check the result:

```cpp
if (bind_result == -1) {
    perror("bind");
    close(server_fd);
    return -1;
}
```

Notice the `close()` call.

Since socket file descriptors are operating system resources, we should release them when we no longer need them. Think of it like returning a shopping cart—the OS won't arrest you if you forget once, but do it enough times and your program runs out of file descriptors and crashes.

## 7. Making the socket listen

Binding associates the socket with an address.

But that doesn't mean it will accept incoming connections yet.

For that, we use `listen()`.

```cpp
int listen_result = listen(server_fd, 10);
```

The second argument is called the backlog.

It controls the requested limit for pending connections waiting to be accepted. It is not the number of clients our application can process simultaneously.

Why do we need this?

Imagine that multiple clients try connecting around the same time.

The operating system's network stack actually handles the TCP three-way handshake (`SYN`, `SYN-ACK`, `ACK`) for you in the kernel! It manages connection requests using internal queues (a SYN queue for half-open connections and an accept queue for completed ones) and keeps pending connections waiting there. Our application retrieves them one by one by calling `accept()`.

We can now check for errors:

```cpp
if (listen_result == -1) {
    perror("listen");
    close(server_fd);
    return -1;
}
```

At this point, our socket is listening.

But we still haven't accepted a client or received any HTTP data.

That's next.


## 8. Accepting an incoming connection

Linux provides the `accept()` system call.

```cpp
sockaddr_in client_address{};
socklen_t client_address_length = sizeof(client_address);

int client_fd = accept(
    server_fd,
    reinterpret_cast<sockaddr*>(&client_address),
    &client_address_length
);
```

Something important happens here.

We pass our listening socket, `server_fd`, to `accept()`.

When a client connects, `accept()` creates a **new socket** for communication with that client and returns its file descriptor.

This gives us two different sockets:

**Server socket (`server_fd`)**

Used to listen for incoming connections and accept clients.

**Client socket (`client_fd`)**

Used to communicate with one accepted client.

The listening socket remains open. We don't use it to receive the client's HTTP request.

This distinction is extremely important.

If `accept()` succeeds, we now have a client socket that we can use with `recv()` and `send()`.

### 8.1 Does `accept()` wait?

Yes.

By default, our socket is blocking.

That means when we call:

```cpp
int client_fd = accept(server_fd, ...);
```

the program waits until a connection is available.

And it doesn't just sit there burning 100% CPU in a frantic `while` loop asking "are we there yet?" The OS kernel puts your process to sleep in the scheduler and wakes it up only when a client completes the TCP handshake. Zero wasted CPU cycles.

This is perfectly fine for our first server.

We'll use this blocking behavior throughout the project to keep things easier to understand.

### 8.2 Getting the client's IP address

Remember the `client_address` structure?

`accept()` can fill it with information about the connected client.

We can convert its IP address into a readable string using `inet_ntop()`.

```cpp
char client_ip[INET_ADDRSTRLEN]{};

inet_ntop(
    AF_INET,
    &client_address.sin_addr,
    client_ip,
    sizeof(client_ip)
);
```

We can also retrieve the client's port:

```cpp
ntohs(client_address.sin_port);
```

This is useful for logging incoming connections—and for feeling like a movie hacker watching IPs scroll by in your terminal.


## 9. What exactly does an HTTP request look like?

Before receiving and parsing requests, let's understand what we're actually receiving.

When a browser or `curl` sends an HTTP request, it sends bytes that follow HTTP's message format.

For example:

```http
GET /api/version HTTP/1.1
Host: localhost:3000
User-Agent: curl/8.0
Accept: */*
```

The actual request uses carriage return and line feed characters (`\r\n`) to separate lines—a charming relic from the days of physical typewriters that the internet collectively decided to keep forever.

A request has a few important parts.

**Request line**

```http
GET /api/version HTTP/1.1
```

It contains three pieces of information:

- Method: `GET`
- Request target: `/api/version`
- HTTP version: `HTTP/1.1`

**Headers**

```http
Host: localhost:3000
User-Agent: curl/8.0
Accept: */*
```

Headers provide additional information about the request.

For example, `Content-Type` tells the server what kind of data is being sent, while `Content-Length` describes the size of the request body.

**Empty line**

After the last header, HTTP uses an empty line to indicate that the headers have ended.

This is represented by:

```text
\r\n\r\n
```

That sequence is particularly important in our implementation.

**Request body**

Some HTTP requests also contain a body.

For example, a POST request might look like:

```http
POST /api/echo HTTP/1.1
Host: localhost:3000
Content-Length: 12
Content-Type: text/plain

Hello World!
```

The body is:

```text
Hello World!
```

Notice that GET requests don't need to contain a body, while POST requests commonly do.

For our server, we'll use `Content-Length` to determine how many body bytes to receive.

## 10. Receiving HTTP data with `recv()`

Now we finally get to the interesting part.

We have a client socket. The client has connected and sent an HTTP request.

How do we read it?

Linux provides the `recv()` system call. Under the hood, when packets arrive at your network card (NIC), the OS kernel processes the IP and TCP headers, verifies checksums, and places the payload bytes into a kernel-space **socket receive buffer**. Calling `recv()` copies those bytes from kernel space into your program's user-space `buffer`.

```cpp
char buffer[1024];

ssize_t received = recv(
    client_fd,
    buffer,
    sizeof(buffer),
    0
);
```

Let's break this down.

**`client_fd`**

The socket from which we want to receive data.

**`buffer`**

The memory where received bytes should be stored.

**`sizeof(buffer)`**

The maximum number of bytes we want to receive in this call. Here, that's 1024 bytes.

**`0`**

The flags argument. We're not using any special flags.

The return value is important:

- A positive number means that many bytes were received.
- `0` means the peer has closed its sending side of the connection.
- `-1` means an error occurred.

Now, remember what we discussed about TCP?

It sends a stream of bytes, not complete HTTP messages.

That means we cannot assume a single `recv()` call will give us the complete request.

Let's look at a practical example.

Suppose our client sends an HTTP request containing 1500 bytes.

Our buffer can hold only 1024 bytes.

The first call to `recv()` might return 1024 bytes.

The next call might return the remaining 476 bytes.

That's why we need a loop.

### 10.1 Accumulating received data

Here's the basic idea used by our `receive_headers()` function:

```cpp
char buffer[BUFFER_SIZE];

while (true) {

    ssize_t received = recv(
        client_fd,
        buffer,
        sizeof(buffer),
        0
    );

    if (received <= 0) {
        return false;
    }

    data.append(
        buffer,
        static_cast<std::size_t>(received)
    );

    if (data.find("\r\n\r\n") != std::string::npos) {
        return true;
    }
}
```

There are two important things happening here.

First, we're appending the received bytes to a `std::string`.

Second, we're checking whether the HTTP header terminator has arrived.

Why use:

```cpp
data.append(buffer, received);
```

instead of:

```cpp
data += buffer;
```

Because `recv()` gives us a number of bytes, not necessarily a null-terminated C string.

A character buffer doesn't automatically receive a `'\0'` at the end.

Appending exactly the number of received bytes ensures that we only use valid data.

### 10.2 When do we stop receiving headers?

Remember this sequence?

```text
\r\n\r\n
```

It marks the end of HTTP headers.

Once our accumulated data contains this sequence, we know the complete header section has arrived.

We can now move on to parsing it.

One more interesting detail:

The final `recv()` call might contain both the headers and some or even all of the request body.

That's completely possible because TCP doesn't preserve HTTP boundaries.

We must keep those extra bytes instead of throwing them away.

Our implementation does exactly that by keeping everything in the same `data` string.


## 11. Parsing the HTTP request line

We've received the request headers.

Now we need to extract the method, path, and HTTP version.

Consider:

```http
GET /api/version HTTP/1.1
```

We want:

```text
method  = GET
path    = /api/version
version = HTTP/1.1
```

We can do this with `std::istringstream`.

```cpp
std::string method;
std::string path;
std::string version;

std::size_t line_end = data.find("\r\n");

std::string request_line = data.substr(0, line_end);

std::istringstream stream(request_line);

if (!(stream >> method >> path >> version)) {
    return false;
}
```

Let's understand this.

First, we find the first `\r\n`, which marks the end of the request line.

Then we extract everything before it.

Next, we create an input string stream.

The extraction operator (`>>`) reads the values separated by whitespace.

So:

```cpp
stream >> method >> path >> version;
```

extracts the three fields.

We also check that the line doesn't contain unexpected additional tokens.

```cpp
std::string extra;

if (stream >> extra) {
    return false;
}
```

This is a basic request-line validation step.

We now have the information needed to understand what the client is asking for.

## 12. Parsing HTTP headers

The request line tells us what the client wants.

Headers give us additional information.

For example:

```http
Host: localhost:3000
Content-Length: 12
Content-Type: text/plain
```

We need a way to store these headers so that we can easily access them later.

For this, I used:

```cpp
using HttpHeaders =
    std::unordered_map<std::string, std::string>;
```

An `unordered_map` stores key-value pairs.

For our example, it will conceptually look like:

```text
host           -> localhost:3000
content-length -> 12
content-type   -> text/plain
```

Why an `unordered_map`?

Because we want to look up headers by their name without searching through a list every time.

### 12.1 Extracting the header section

First, we find:

- The end of the request line.
- The end of the complete header section.

Then we extract everything between them.

```cpp
std::size_t line_end = data.find("\r\n");
std::size_t header_end = data.find("\r\n\r\n");

std::size_t header_start = line_end + 2;

std::string header_data =
    data.substr(
        header_start,
        header_end - header_start
    );
```

Why `line_end + 2`?

Because `\r\n` consists of two characters.

We want to start immediately after the request line.

### 12.2 Reading individual headers

We can use `std::getline()` to process the extracted header section line by line.

```cpp
std::istringstream stream(header_data);

std::string header;

while (std::getline(stream, header)) {

    if (!header.empty() && header.back() == '\r') {
        header.pop_back();
    }

    // Process the header
}
```

Notice that `std::getline()` removes the newline character, but it leaves the carriage return behind—like a guest who leaves their shoes at the door.

That's why we remove it manually.

Next, we need to separate the header name and value.

For example:

```text
Content-Length: 12
```

The colon separates the two.

```cpp
std::size_t colon_position = header.find(':');

std::string key =
    header.substr(0, colon_position);

std::string value =
    header.substr(colon_position + 1);
```

We also remove leading whitespace from the value.

### 12.3 Why lowercase header names?

Here's something interesting about HTTP:

Header names are case-insensitive.

These are all equivalent:

```text
Content-Length: 12
content-length: 12
CONTENT-LENGTH: 12
```

(Yes, even `cOnTeNt-LeNgTh: 12` if your client is feeling chaotic.)

But our `unordered_map` treats strings with different casing as different keys.

To avoid that, we normalize header names to lowercase before storing them.

```cpp
std::transform(
    key.begin(),
    key.end(),
    key.begin(),
    [](unsigned char c) {
        return static_cast<char>(std::tolower(c));
    }
);
```

Now we can always look for:

```cpp
headers.find("content-length");
```

regardless of how the client capitalized the original header.

We have successfully converted raw header text into something our application can work with.


## 13. Understanding `Content-Length` and receiving the request body

This was one of the more interesting parts of building the server.

We can now receive and parse headers.

But how do we know how much of the request body we need to read?

Consider this request:

```http
POST /api/echo HTTP/1.1
Host: localhost:3000
Content-Length: 12
Content-Type: text/plain

Hello World!
```

The `Content-Length` header tells us that the body contains 12 bytes.

This is important because, remember, TCP doesn't tell us where our application-level message ends.

We have to figure that out ourselves.

### 13.1 Reading Content-Length

After parsing the headers, we can search our map:

```cpp
auto content_length_it =
    headers.find("content-length");
```

An important detail about `unordered_map`:

When a key exists, `find()` returns an iterator pointing to that key-value pair.

When it doesn't exist, it returns:

```cpp
headers.end()
```

We use this to check whether the header was provided.

Since our server supports POST requests with a body, we reject POST requests that don't include `Content-Length`.

### 13.2 Converting Content-Length into a number

The header value is a string.

For example:

```text
"12"
```

But we need a number so that we can count how many bytes to receive.

We use:

```cpp
std::stoull()
```

This converts a string into an unsigned long long integer.

Our implementation also checks that the entire string was successfully parsed, rejects negative values, and handles conversion errors.

Why do we need these checks?

Because we shouldn't blindly trust data received from a client—even on `localhost`, someone (probably you, testing with `curl` at 2 AM) will eventually send garbage.

A malformed value such as:

```text
Content-Length: abc
```

should not be treated as a valid request.

We also enforce a maximum request body size of 1 MiB:

```cpp
inline constexpr std::size_t MAX_REQUEST_BODY_SIZE =
    1024 * 1024;
```

This prevents our simple server from accepting arbitrarily large request bodies—because nobody wants their weekend C++ project to get OOM-killed by someone uploading a 4K movie to `/api/echo`.

### 13.3 What if the body arrived with the headers?

Remember when I mentioned that one `recv()` call might contain both headers and body bytes?

Let's say we received this entire section in one call:

```text
POST /api/echo HTTP/1.1\r\n
Host: localhost:3000\r\n
Content-Length: 12\r\n
\r\n
Hello World!
```

We've already received the body.

There is no reason to call `recv()` again for those 12 bytes.

So, first, we need to calculate how many body bytes we already have.

```cpp
std::size_t header_end = data.find("\r\n\r\n");

std::size_t body_start = header_end + 4;

std::size_t body_received =
    data.size() - body_start;
```

Why `+ 4`?

Because `\r\n\r\n` contains four characters.

Everything after those four characters belongs to the body.

Now we can calculate the remaining bytes:

```cpp
std::size_t remaining_bytes =
    content_length - body_received;
```

If `remaining_bytes` is zero, we already have the entire body.

Otherwise, we need to receive the remaining bytes.

### 13.4 Receiving the remaining body

Here's the important part:

```cpp
while (remaining_bytes > 0) {

    std::size_t bytes_to_receive =
        std::min(remaining_bytes, sizeof(buffer));

    ssize_t received = recv(
        client_fd,
        buffer,
        bytes_to_receive,
        0
    );

    if (received <= 0) {
        return false;
    }

    remaining_bytes -=
        static_cast<std::size_t>(received);

    data.append(
        buffer,
        static_cast<std::size_t>(received)
    );
}
```

Let's walk through an example.

Suppose:

```text
Content-Length = 2500 bytes
Buffer size    = 1024 bytes
Already received = 500 bytes
```

We still need:

```text
2500 - 500 = 2000 bytes
```

Our receive loop will request the remaining bytes in chunks:

| Iteration | Bytes requested | Remaining afterward |
|---|---:|---:|
| 1 | 1024 | 976 |
| 2 | 976 | 0 |

The actual number returned by `recv()` can still be smaller than requested. That's why we subtract the number actually received, not the requested number.

Once all the bytes have arrived, we extract the body:

```cpp
body = data.substr(body_start, content_length);
```

And that's it.

We have successfully received the entire request body, even when it arrives across multiple `recv()` calls.


## 14. Deciding what response to send: routing

So far, we've handled networking and HTTP parsing.

We now have:

```text
method
path
version
headers
request_body
```

The next step is deciding what to do with the request.

This is called routing.

Our server has a simple routing function.

The logic is straightforward:

```cpp
if (method == "GET") {

    if (path == "/api/version") {
        status = "200 OK";
        response_body = "Version: 3.5.2 Stable";

    } else if (path == "/") {
        status = "200 OK";
        response_body = "Welcome to the server";

    } else {
        status = "404 Not Found";
        response_body = "404 Not Found";
    }

} else if (method == "POST") {

    if (path == "/api/echo") {
        status = "200 OK";
        response_body = request_body;

    } else {
        status = "404 Not Found";
        response_body = "404 Not Found";
    }

} else {
    status = "405 Method Not Allowed";
    response_body = "Method not supported";
}
```

Let's understand the status codes we're using.

**200 OK**

The request was successfully handled.

**400 Bad Request**

The request was malformed or contained invalid information.

For example, an invalid request line or an invalid `Content-Length`.

**404 Not Found**

The requested endpoint doesn't exist.

**405 Method Not Allowed**

The server doesn't support the requested HTTP method.

**413 Content Too Large**

The request body exceeds our configured 1 MiB limit.

**505 HTTP Version Not Supported**

The request uses an HTTP version our server doesn't support.

Our server currently accepts HTTP/1.0 and HTTP/1.1.

These status codes tell the client what happened while processing its request.


## 15. Building an HTTP response

We've processed the request.

Now we need to send something back to the client.

But we can't simply send:

```text
Welcome to the server
```

We need to construct a valid HTTP response.

An example response looks like this:

```http
HTTP/1.1 200 OK
Content-Type: text/plain
Content-Length: 22
Connection: close

Welcome to the server
```

A response contains:

1. The HTTP status line.
2. Response headers.
3. An empty line.
4. The response body.

Our implementation constructs it like this:

```cpp
std::string response =
    "HTTP/1.1 " + status + "\r\n"
    "Content-Type: text/plain\r\n"
    "Content-Length: " + std::to_string(body.size()) + "\r\n"
    "Connection: close\r\n\r\n" +
    body;
```

Let's break it down.

**Status line**

```cpp
"HTTP/1.1 " + status + "\r\n"
```

For example:

```text
HTTP/1.1 200 OK
```

**Content-Type**

```text
Content-Type: text/plain
```

This tells the client that the response body is plain text.

**Content-Length**

```cpp
std::to_string(body.size())
```

This tells the client how many bytes are in the response body.

This is important because the client also needs to know where the response ends.

**Connection**

```text
Connection: close
```

We tell the client that we'll close the connection after sending the response.

This matches our simple server's current connection-handling model.

**Empty line and body**

Finally:

```cpp
"\r\n\r\n" + body
```

The empty line marks the end of the headers, and everything after it is the response body.

We now have a complete HTTP response stored in a `std::string`.

But there's still one important thing to handle.


## 16. Sending the response with `send()`

Linux provides the `send()` system call to transmit data through a socket.

A simple call looks like:

```cpp
send(client_fd, response.data(), response.size(), 0);
```

However, there's a problem.

**`send()` is not guaranteed to send every byte in one call.**

It might send fewer bytes than requested.

For example, suppose our response is 2000 bytes long.

We call `send()` with 2000 bytes, but it only sends 1000.

We still need to send the remaining 1000 bytes.

This is why we use a loop.

```cpp
std::size_t sent_bytes = 0;

while (sent_bytes < response.size()) {

    ssize_t send_result = send(
        client_fd,
        response.data() + sent_bytes,
        response.size() - sent_bytes,
        0
    );

    if (send_result <= 0) {
        return false;
    }

    sent_bytes +=
        static_cast<std::size_t>(send_result);
}
```

Let's understand what's happening.

Initially:

```text
sent_bytes = 0
```

The first call attempts to send the complete response.

If it sends 1000 bytes:

```text
sent_bytes = 1000
```

The next call starts from:

```cpp
response.data() + sent_bytes
```

This moves the pointer forward by the number of bytes already sent.

And the size argument becomes:

```cpp
response.size() - sent_bytes
```

So we're only sending the bytes that remain.

We continue until:

```cpp
sent_bytes == response.size()
```

At that point, the complete response has been sent.

This is a small detail, but it's an important part of writing correct socket code.


## 17. Putting everything together

We've covered the individual pieces.

Let's look at how they fit together.

The project is organized into a few different files:

```text
Http_server/
│
├── CMakeLists.txt
│
├── include/
│   └── http_server/
│       ├── config.hpp
│       ├── server.hpp
│       │
│       ├── http/
│       │   ├── request.hpp
│       │   └── response.hpp
│       │
│       └── net/
│           └── socket.hpp
│
└── src/
    ├── main.cpp
    ├── server.cpp
    │
    ├── http/
    │   ├── request.cpp
    │   └── response.cpp
    │
    └── net/
        └── socket.cpp
```

I separated the networking, HTTP handling, and server logic so that each part has a clear responsibility.

Here's what each file does.

| File | Responsibility |
|---|---|
| `main.cpp` | Creates the listening socket and accepts clients |
| `socket.cpp` | Handles socket creation, binding, listening, and accepting |
| `request.cpp` | Receives and parses HTTP requests |
| `response.cpp` | Builds and sends HTTP responses |
| `server.cpp` | Validates requests and handles routing |
| `config.hpp` | Stores server configuration |

The `.hpp` files contain declarations, while the `.cpp` files contain their implementations.

For example, `request.hpp` declares functions such as:

```cpp
bool receive_headers(int client_fd, std::string& data);

bool parse_request_line(
    const std::string& data,
    std::string& method,
    std::string& path,
    std::string& version
);
```

The actual implementations live in `request.cpp`.

This allows us to separate what a component exposes from how it implements that functionality.

### 17.1 The entry point

Our `main.cpp` is where everything starts.

The important part looks like this:

```cpp
int server_fd =
    http_server::net::create_server_socket(
        "127.0.0.1",
        http_server::config::SERVER_PORT,
        http_server::config::LISTEN_BACKLOG
    );

if (server_fd == -1) {
    return 1;
}

while (true) {

    int client_fd =
        http_server::net::accept_client(server_fd);

    if (client_fd == -1) {
        continue;
    }

    http_server::server::handle_client(client_fd);
}
```

The first function creates our listening socket.

Then we enter an infinite loop.

Every time a client connects, we accept it and pass its socket to `handle_client()`.

That function takes care of the complete client request lifecycle.

Once the client is handled, the loop goes back to accepting the next connection.

There is something worth noticing here.

Our server is currently **sequential**.

It handles one client completely before accepting and processing the next one.

This means a slow client can block the server from handling other clients.

That's intentional for this version. I wanted to understand the fundamentals before introducing concurrency.

### 17.2 What happens inside `handle_client()`?

The function coordinates everything we have built.

Its flow is approximately:

```text
handle_client(client_fd)
        |
        v
Receive HTTP headers
        |
        v
Parse request line
        |
        v
Validate method and HTTP version
        |
        v
Parse headers
        |
        v
Read and validate Content-Length
        |
        v
Receive request body
        |
        v
Route the request
        |
        v
Build HTTP response
        |
        v
Send HTTP response
        |
        v
Close client socket
```

If something is invalid along the way, the server sends an appropriate error response where possible and closes the connection.

This is essentially the complete lifecycle of one HTTP request in our implementation.


## 18. Setting up CMake

We have the code, but how do we compile all these files together?

That's where CMake comes in.

CMake is a build-system generator. We describe our project and its source files in `CMakeLists.txt`, and CMake generates the build configuration needed by the underlying build tool.

Here's our configuration:

```cmake
cmake_minimum_required(VERSION 3.20)

project(http_server LANGUAGES CXX)

set(CMAKE_CXX_STANDARD 20)
set(CMAKE_CXX_STANDARD_REQUIRED ON)
set(CMAKE_CXX_EXTENSIONS OFF)

add_executable(http_server
    src/main.cpp
    src/server.cpp
    src/net/socket.cpp
    src/http/request.cpp
    src/http/response.cpp
)

target_include_directories(http_server PRIVATE
    ${PROJECT_SOURCE_DIR}/include
)
```

A few things are worth understanding.

**`cmake_minimum_required()`**

Specifies the minimum CMake version required by our project.

**`project()`**

Defines the project name and language.

**`CMAKE_CXX_STANDARD`**

We set it to C++20 because that's the language standard we're using.

**`add_executable()`**

Tells CMake to build an executable named `http_server` from the listed source files.

**`target_include_directories()`**

Tells the compiler where to look for our header files.

Our headers are inside the `include` directory.

### 18.1 Building the project

From the root of the repository, run:

```bash
cmake -S . -B build
```

What does this do?

- `-S .` tells CMake that the current directory contains the source project.
- `-B build` tells it to generate the build configuration inside the `build` directory.

Next:

```bash
cmake --build build
```

This compiles the project and creates the executable.

We can now run it:

```bash
./build/http_server
```

You should see the server start listening on:

```text
127.0.0.1:3000
```

Our server is running!


## 19. Testing the server

Now comes the fun part.

We need a way to send HTTP requests to our server.

We can use `curl` or `netcat`.

I'll use `curl` for most examples because it makes testing HTTP endpoints easier.

Keep the server running in one terminal and open another terminal for these commands.

### 19.1 Testing the root endpoint

```bash
curl -i http://127.0.0.1:3000/
```

Expected response:

```http
HTTP/1.1 200 OK
Content-Type: text/plain
Content-Length: 22
Connection: close

Welcome to the server
```

The `-i` option tells curl to include the response headers in its output.

### 19.2 Testing the version endpoint

```bash
curl -i http://127.0.0.1:3000/api/version
```

Expected body:

```text
Version: 3.5.2 Stable
```

### 19.3 Testing POST requests

Now let's test the endpoint that receives a request body.

```bash
curl -i -X POST \
    http://127.0.0.1:3000/api/echo \
    -H "Content-Type: text/plain" \
    --data "Hello from curl"
```

Expected body:

```text
Hello from curl
```

Our server reads the request body and sends the same data back.

This is useful because it tests the entire body-receiving flow, including `Content-Length`.

### 19.4 Testing a non-existent endpoint

```bash
curl -i http://127.0.0.1:3000/something
```

Expected status:

```text
404 Not Found
```

### 19.5 Testing an unsupported method

```bash
curl -i -X PUT http://127.0.0.1:3000/
```

Expected status:

```text
405 Method Not Allowed
```

We can also test requests manually using `netcat`.

For example:

```bash
printf 'GET /api/version HTTP/1.1\r\nHost: localhost:3000\r\n\r\n' \
    | nc 127.0.0.1 3000
```

This is especially useful when you want to see the raw HTTP request and response instead of having a tool handle most of the details for you.


## 20. What this server doesn't do yet

It's important to understand the limitations of what we've built.

This is a learning project, not a production HTTP server.

A few things are missing:

**Concurrency**

Our server processes one client at a time. It doesn't use threads, non-blocking sockets, or an event loop.

**Persistent connections**

We send `Connection: close` and close the client socket after responding. We don't support multiple HTTP requests over the same connection.

**Chunked transfer encoding**

Our request-body handling relies on `Content-Length`. We don't implement HTTP chunked transfer encoding.

**Timeouts and robust connection handling**

Blocking socket operations can wait indefinitely when a client is slow or stops sending data. A production server needs more comprehensive timeout and error-handling strategies.

**Security and full HTTP compliance**

Our parser implements a small subset of HTTP. It doesn't handle every valid HTTP message format or all the security considerations needed for a public-facing server.

These are some of the things that could be improved as the project grows.

## 21. What I learned from building this

The most interesting part of this project wasn't getting a response from `curl`.

It was understanding all the things that happen before that response exists.

I now have a much better understanding of:

- How Linux sockets work.
- The difference between listening sockets and client sockets.
- How `socket()`, `bind()`, `listen()`, and `accept()` fit together.
- Why TCP delivers a byte stream instead of complete messages.
- How HTTP request lines and headers are structured.
- Why `Content-Length` matters.
- How to handle incoming data across multiple `recv()` calls.
- Why `send()` also needs to be handled carefully.
- How a basic HTTP server processes a request from beginning to end.

And perhaps the biggest takeaway: a web server isn't magic. Frameworks abstract away a lot of the networking and protocol-handling work, but understanding what's underneath makes those abstractions much easier to reason about.

There is still a lot to learn and improve. This is just a starting point.


## 22. Explore the code

The complete implementation is available here:

**[CipherZ3r0/Http_server - GitHub](https://github.com/CipherZ3r0/Http_server)**

You can clone it, build it, run it, and experiment with the different parts.

If you're following along as a beginner, I'd suggest changing one thing at a time. Try adding another route, changing a response, sending a larger POST body, or deliberately sending malformed requests.

Understanding what happens when things go wrong is just as useful as seeing the happy path work.

That's how you get comfortable with systems programming: build something small, understand every part of it, and then make it a little more capable.