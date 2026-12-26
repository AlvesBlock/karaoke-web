import { randomUUID, randomBytes } from "node:crypto";
import { describe, expect, it } from "vitest";
import { createRoomHandler } from "../server/room-service.mjs";
import { MemoryStore } from "./fixtures/memory-store.js";
const song = { id: "fakeVideo01", title: "Faixa fictícia" };
const token = () => randomBytes(32).toString("hex");
function fixture() {
  const store = new MemoryStore();
  let now = 1000;
  const handler = createRoomHandler({
    store,
    clock: () => now,
    pause: async () => {},
  });
  const roomId = randomUUID(),
    host = token(),
    a = token(),
    b = token(),
    c = token();
  const call = async (who, action, params = {}, headers = {}) => {
    const response = await handler(
      new Request("https://karaoke.test/.netlify/functions/rooms", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          authorization: "Bearer " + who,
          ...headers,
        },
        body: JSON.stringify({ roomId, action, ...params }),
      }),
    );
    return { status: response.status, body: await response.json() };
  };
  const create = () =>
    call(host, "create", { name: "Sala teste", catalog: [song] });
  return {
    store,
    host,
    a,
    b,
    c,
    call,
    create,
    advance: (ms = 13 * 3600000) => (now += ms),
  };
}
describe("salas e pedidos", () => {
  it("cria uma sala recuperável, autoriza papéis e protege credenciais e pedidos de terceiros", async () => {
    const f = fixture();
    expect((await f.create()).status).toBe(201);
    expect((await f.create()).status).toBe(200);
    expect((await f.call(f.a, "get")).status).toBe(401);
    expect(
      (await f.call(f.a, "create", { name: "Outra", catalog: [] })).status,
    ).toBe(409);
    const a = await f.call(f.a, "join", { name: "Cantor A" });
    expect(a.body).toMatchObject({
      role: "guest",
      guestName: "Cantor A",
      guestCount: 1,
    });
    expect(JSON.stringify(a.body)).not.toMatch(/hostHash|guests|votes/);
    expect((await f.call(f.a, "sync", { queue: [] })).status).toBe(403);
    await f.call(f.b, "join", { name: "Convidado B" });
    const id = randomUUID();
    expect(
      (await f.call(f.a, "request", { requestId: id, songId: "unknown0000" }))
        .status,
    ).toBe(400);
    expect(
      (await f.call(f.a, "request", { requestId: id, songId: song.id })).body
        .requests,
    ).toHaveLength(1);
    expect(
      (await f.call(f.a, "request", { requestId: id, songId: song.id })).body
        .requests,
    ).toHaveLength(1);
    expect((await f.call(f.b, "get")).body.requests).toEqual([]);
    expect((await f.call(f.host, "get")).body.requests[0]).toMatchObject({
      id,
      status: "pending",
      singer: "Cantor A",
    });
    expect(
      (await f.call(f.a, "decide", { requestId: id, decision: "approved" }))
        .status,
    ).toBe(403);
    expect(
      (await f.call(f.host, "decide", { requestId: id, decision: "approved" }))
        .body.requests[0].status,
    ).toBe("approved");
    expect(
      (await f.call(f.host, "decide", { requestId: id, decision: "rejected" }))
        .status,
    ).toBe(409);
  });
  it("aceita sugestões autorizadas somente como pedidos moderados", async () => {
    const f = fixture();
    await f.create();
    await f.call(f.a, "join", { name: "A" });
    const params = {
      requestId: randomUUID(),
      songId: "fakeVideo14",
      title: "Faixa sugerida",
      authorized: true,
    };
    expect(
      (await f.call(f.a, "requestLink", { ...params, authorized: false }))
        .status,
    ).toBe(400);
    expect((await f.call(f.a, "requestLink", params)).status).toBe(200);
    expect(
      (await f.call(f.a, "requestLink", params)).body.requests,
    ).toHaveLength(1);
    const room = (await f.call(f.host, "get")).body;
    expect(room.requests[0]).toMatchObject({
      suggested: true,
      status: "pending",
      song: { id: "fakeVideo14", title: "Faixa sugerida" },
    });
    expect(room.catalog).toEqual([song]);
    expect(
      (
        await f.call(f.host, "decide", {
          requestId: params.requestId,
          decision: "approved",
        })
      ).body.requests[0].status,
    ).toBe("approved");
  });
  it("não perde inscrições simultâneas, rejeita origem externa e encerra/expira o acesso", async () => {
    const f = fixture();
    await f.create();
    const results = await Promise.all([
      f.call(f.a, "join", { name: "A" }),
      f.call(f.b, "join", { name: "B" }),
      f.call(f.c, "join", { name: "C" }),
    ]);
    expect(results.every((r) => r.status === 200)).toBe(true);
    expect((await f.call(f.host, "get")).body.guestCount).toBe(3);
    expect(
      (await f.call(f.host, "get", {}, { origin: "https://external.test" }))
        .status,
    ).toBe(403);
    expect((await f.call(f.a, "closeRoom")).status).toBe(403);
    expect((await f.call(f.host, "closeRoom")).body.closed).toBe(true);
    expect(
      (
        await f.call(f.a, "request", {
          requestId: randomUUID(),
          songId: song.id,
        })
      ).status,
    ).toBe(409);
    f.advance();
    expect((await f.call(f.host, "get")).status).toBe(410);
  });
});
describe("votos do público", () => {
  async function prepare() {
    const f = fixture();
    await f.create();
    for (const [t, n] of [
      [f.a, "Cantor"],
      [f.b, "B"],
      [f.c, "C"],
    ])
      await f.call(t, "join", { name: n });
    const entryId = randomUUID(),
      ballotId = randomUUID();
    await f.call(f.a, "request", { requestId: entryId, songId: song.id });
    await f.call(f.host, "decide", {
      requestId: entryId,
      decision: "approved",
    });
    await f.call(f.host, "sync", {
      queue: [
        {
          id: entryId,
          singer: "Cantor",
          title: song.title,
          status: "performing",
        },
      ],
    });
    expect(
      (await f.call(f.host, "openVote", { entryId, ballotId })).status,
    ).toBe(200);
    return { ...f, entryId, ballotId };
  }
  it("salva votos simultâneos, não divulga nota parcial nem permite votar em si ou alterar voto", async () => {
    const f = await prepare(),
      id = f.ballotId;
    expect((await f.call(f.a, "get")).body.ballot.canVote).toBe(false);
    expect(
      (await f.call(f.a, "vote", { ballotId: id, rating: 5 })).status,
    ).toBe(403);
    expect(
      (await f.call(f.b, "vote", { ballotId: id, rating: 6 })).status,
    ).toBe(400);
    const rs = await Promise.all([
      f.call(f.b, "vote", { ballotId: id, rating: 5 }),
      f.call(f.c, "vote", { ballotId: id, rating: 4 }),
    ]);
    expect(rs.every((r) => r.status === 200)).toBe(true);
    expect(
      (await f.call(f.b, "vote", { ballotId: id, rating: 5 })).body.ballot
        .count,
    ).toBe(2);
    expect(
      (await f.call(f.b, "vote", { ballotId: id, rating: 3 })).status,
    ).toBe(409);
    expect((await f.call(f.host, "get")).body.ballot).toMatchObject({
      count: 2,
      score: null,
      myRating: null,
    });
    expect((await f.call(f.b, "get")).body.ballot.myRating).toBe(5);
    expect(
      (await f.call(f.host, "closeVote", { ballotId: id })).body.ballot,
    ).toMatchObject({ count: 2, score: 90, status: "closed" });
    expect(
      (
        await f.call(f.host, "openVote", {
          entryId: f.entryId,
          ballotId: randomUUID(),
        })
      ).status,
    ).toBe(409);
  });
  it("sem votos não inventa nota e cancela votação ao mudar apresentação", async () => {
    const f = await prepare();
    expect(
      (await f.call(f.host, "closeVote", { ballotId: f.ballotId })).body.ballot
        .score,
    ).toBeNull();
    const g = await prepare();
    expect(
      (await g.call(g.host, "sync", { queue: [] })).body.ballot.status,
    ).toBe("cancelled");
    expect(
      (await g.call(g.b, "vote", { ballotId: g.ballotId, rating: 5 })).status,
    ).toBe(409);
  });
});

it("reações autenticadas, idempotência, limite, apuração por convidado e fechamento", async () => {
  const f = fixture();
  await f.create();
  await f.call(f.a, "join", { name: "A" });
  await f.call(f.b, "join", { name: "B" });
  const entryId = randomUUID(),
    ballotId = randomUUID();
  await f.call(f.host, "sync", {
    queue: [
      {
        id: entryId,
        singer: "Cantor",
        title: song.title,
        status: "performing",
      },
    ],
  });
  await f.call(f.host, "openVote", { entryId, ballotId });
  const reactionId = randomUUID();
  const payload = { ballotId, reactionId, kind: "like" };
  expect((await f.call(f.host, "react", payload)).status).toBe(403);
  expect((await f.call(f.a, "react", payload)).status).toBe(200);
  expect(
    (await f.call(f.a, "react", payload)).body.ballot.reactions.count,
  ).toBe(1);
  expect(
    (await f.call(f.a, "react", { ...payload, reactionId: randomUUID() }))
      .status,
  ).toBe(429);
  expect(
    (
      await f.call(f.b, "react", {
        ballotId,
        reactionId: randomUUID(),
        kind: "fire",
      })
    ).status,
  ).toBe(200);
  for (let i = 0; i < 5; i++) {
    f.advance(2000);
    expect(
      (
        await f.call(f.a, "react", {
          ballotId,
          reactionId: randomUUID(),
          kind: "like",
        })
      ).status,
    ).toBe(200);
  }
  f.advance(2000);
  expect(
    (
      await f.call(f.a, "react", {
        ballotId,
        reactionId: randomUUID(),
        kind: "fire",
      })
    ).status,
  ).toBe(409);
  const closed = await f.call(f.host, "closeVote", { ballotId });
  expect(closed.body.ballot.reactions).toMatchObject({
    count: 7,
    participants: 2,
    score: 87.5,
  });
  expect(JSON.stringify(closed.body.ballot.reactions)).not.toContain("guest");
  expect(
    (
      await f.call(f.b, "react", {
        ballotId,
        reactionId: randomUUID(),
        kind: "heart",
      })
    ).status,
  ).toBe(409);
});
