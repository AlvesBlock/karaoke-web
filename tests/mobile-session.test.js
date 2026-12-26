import { randomUUID, randomBytes } from "node:crypto";
import { describe, it, expect } from "vitest";
import {
  createMobileHandler,
  fairQueue,
  summarize,
} from "../server/mobile-session.mjs";
import { MemoryStore } from "./fixtures/memory-store.js";
const song = { id: "fakeVideo01", title: "Faixa fictícia" },
  second = { id: "fakeVideo02", title: "Segunda faixa fictícia" };
const rating = { pitch: 5, lyrics: 4, energy: 3, interpretation: 4, rhythm: 5 };
const token = () => randomBytes(32).toString("hex");
function fixture() {
  let now = 100000;
  const store = new MemoryStore(),
    roomId = randomUUID(),
    host = token(),
    a = token(),
    b = token(),
    c = token();
  const handler = createMobileHandler({
    store,
    clock: () => now,
    pause: async () => {},
  });
  async function call(who, action, params = {}) {
    const response = await handler(
      new Request("https://example.test/.netlify/functions/mobile-session", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          authorization: "Bearer " + who,
        },
        body: JSON.stringify({ roomId, action, ...params }),
      }),
    );
    return { status: response.status, body: await response.json() };
  }
  async function create() {
    return call(host, "create", {
      name: "Sala mobile",
      hostName: "Anfitrião",
      catalog: [song, second],
    });
  }
  async function join(who, name) {
    const j = await call(who, "join", { name });
    return j.body.me.id;
  }
  async function approve(who, name) {
    const id = await join(who, name);
    await call(host, "approve", { memberId: id, decision: "approved" });
    return id;
  }
  async function choose(who, songId = song.id, requestId = randomUUID()) {
    return call(who, "choose", { songId, requestId });
  }
  return {
    host,
    a,
    b,
    c,
    create,
    call,
    join,
    approve,
    choose,
    advance: (ms) => (now += ms),
  };
}
describe("sessão mobile", () => {
  it("aprovação obrigatória, papéis e isolamento dos dados", async () => {
    const f = fixture();
    expect((await f.create()).status).toBe(201);
    const id = await f.join(f.a, "Cantora");
    const pending = (await f.call(f.a, "get")).body;
    expect(pending.me.status).toBe("pending");
    expect(pending.catalog).toEqual([]);
    expect((await f.choose(f.a)).status).toBe(403);
    expect(
      (await f.call(f.a, "approve", { memberId: id, decision: "approved" }))
        .status,
    ).toBe(403);
    expect(
      (await f.call(f.host, "approve", { memberId: id, decision: "approved" }))
        .status,
    ).toBe(200);
    expect((await f.call(f.a, "get")).body.catalog).toHaveLength(2);
    expect((await f.call(f.a, "close")).status).toBe(403);
    expect(JSON.stringify((await f.call(f.a, "get")).body)).not.toMatch(
      /hostHash|token|memberHash/,
    );
  });
  it("alternância automática, idempotência e controle manual do anfitrião", async () => {
    const f = fixture();
    await f.create();
    const a = await f.approve(f.a, "A"),
      b = await f.approve(f.b, "B"),
      c = await f.approve(f.c, "C");
    const id = randomUUID();
    await f.choose(f.a, song.id, id);
    await f.choose(f.a, song.id, id);
    await f.choose(f.a, second.id);
    await f.choose(f.b, song.id);
    await f.choose(f.b, second.id);
    await f.choose(f.c);
    let q = (await f.call(f.host, "get")).body.queue;
    expect(q.map((x) => x.memberId)).toEqual([a, b, c, a, b]);
    expect(
      (await f.call(f.b, "reorder", { ids: q.map((x) => x.id).reverse() }))
        .status,
    ).toBe(403);
    const ids = q.map((x) => x.id).reverse();
    let r = await f.call(f.host, "reorder", { ids });
    expect(r.body.order).toBe("manual");
    expect(r.body.queue.map((x) => x.id)).toEqual(ids);
    r = await f.call(f.host, "fair");
    expect(r.body.order).toBe("fair");
    q = r.body.queue;
    const started = await f.call(f.host, "start", { entryId: q[0].id });
    expect(started.body.active.memberId).toBe(q[0].memberId);
    expect(started.body.queue[0].memberId).not.toBe(
      started.body.active.memberId,
    );
  });
  it("cinco critérios, autoavaliação proibida, reação idempotente e nota final persistida", async () => {
    const f = fixture();
    await f.create();
    const a = await f.approve(f.a, "A");
    await f.approve(f.b, "B");
    await f.approve(f.c, "C");
    const entry = (await f.choose(f.a)).body.queue[0];
    const entryId = entry.id;
    await f.call(f.host, "start", { entryId });
    expect((await f.call(f.a, "vote", { entryId, rating })).status).toBe(403);
    expect(
      (await f.call(f.b, "vote", { entryId, rating: { ...rating, rhythm: 0 } }))
        .status,
    ).toBe(400);
    await Promise.all([
      f.call(f.b, "vote", { entryId, rating }),
      f.call(f.c, "vote", { entryId, rating }),
    ]);
    expect((await f.call(f.b, "vote", { entryId, rating })).status).toBe(200);
    expect(
      (await f.call(f.b, "vote", { entryId, rating: { ...rating, pitch: 1 } }))
        .status,
    ).toBe(409);
    const reactionId = randomUUID();
    await f.call(f.b, "react", { entryId, kind: "fire", reactionId });
    await f.call(f.b, "react", { entryId, kind: "fire", reactionId });
    let r = await f.call(f.host, "get");
    expect(r.body.active).toMatchObject({
      voteCount: 2,
      reactionCount: 1,
      liveScore: 85.6,
      byCriteria: {
        pitch: 100,
        lyrics: 80,
        energy: 60,
        interpretation: 80,
        rhythm: 100,
      },
    });
    expect(
      (await f.call(f.b, "clock", { entryId, position: 10, playing: true }))
        .status,
    ).toBe(403);
    await f.call(f.host, "ready", { entryId, ready: true });
    await f.call(f.a, "ready", { entryId, ready: true });
    await f.call(f.a, "transport", { entryId, seq: 0, command: "play" });
    f.advance(3000);
    expect(
      (
        await f.call(f.host, "clock", {
          entryId,
          seq: 1,
          position: 10,
          playing: true,
        })
      ).body.active.clock.position,
    ).toBe(10);
    expect((await f.call(f.host, "end", { entryId })).body.active.phase).toBe(
      "judging",
    );
    f.advance(10001);
    r = await f.call(f.b, "get");
    expect(r.body.active).toBeNull();
    expect(r.body.results[0]).toMatchObject({
      memberId: a,
      score: 85.6,
      source: "criteria",
    });
    expect(r.body.ranking[0]).toMatchObject({ rank: 1, score: 85.6 });
    expect((await f.call(f.host, "get")).body.results).toHaveLength(1);
  });
  it("sincroniza pelo anfitrião, valida prontidão, rejeita terceiros e comandos antigos", async () => {
    const f = fixture();
    await f.create();
    await f.approve(f.a, "Cantor");
    await f.approve(f.b, "Público");
    const entryId = (await f.choose(f.a)).body.queue[0].id;
    const cmd = (who, seq, command) =>
      f.call(who, "transport", { entryId, seq, command });
    const clock = (seq, position, playing) =>
      f.call(f.host, "clock", { entryId, seq, position, playing });
    await f.call(f.host, "start", { entryId });
    expect((await cmd(f.a, 0, "play")).status).toBe(409);
    expect((await f.call(f.b, "ready", { entryId, ready: true })).status).toBe(
      403,
    );
    expect((await cmd(f.b, 0, "play")).status).toBe(403);
    await f.call(f.a, "ready", { entryId, ready: true });
    await f.call(f.host, "ready", { entryId, ready: true });
    let r = await cmd(f.a, 0, "play");
    expect(r.body.active.transport).toMatchObject({
      mode: "countdown",
      executeAt: 103000,
      seq: 1,
    });
    expect((await clock(1, 0, true)).body.active.clock.playing).toBe(false);
    f.advance(3000);
    expect((await clock(1, 0, false)).body.active.transport.mode).toBe(
      "countdown",
    );
    expect((await clock(1, 2, true)).body.active.transport.mode).toBe(
      "playing",
    );
    expect((await cmd(f.a, 1, "pause")).body.active.clock.playing).toBe(false);
    expect((await clock(1, 3, true)).body.active.clock.playing).toBe(false);
    expect((await cmd(f.a, 1, "play")).status).toBe(409);
    r = await cmd(f.host, 2, "restart");
    expect(r.body.active.clock.position).toBe(0);
    f.advance(3000);
    expect((await clock(3, 0, true)).body.active.clock.playing).toBe(true);
    r = await f.call(f.a, "ready", { entryId, ready: false });
    expect(r.body.active.transport).toMatchObject({
      mode: "paused",
      singerReady: false,
      seq: 4,
    });
    expect((await f.call(f.b, "end", { entryId })).status).toBe(403);
    expect((await f.call(f.a, "end", { entryId })).body.active.phase).toBe(
      "judging",
    );
  });
  it("anfitrião cantando usa um único player", async () => {
    const f = fixture();
    await f.create();
    const entryId = (await f.choose(f.host)).body.queue[0].id;
    await f.call(f.host, "start", { entryId });
    const r = await f.call(f.host, "ready", { entryId, ready: true });
    expect(r.body.active.transport).toMatchObject({
      hostReady: true,
      singerReady: true,
    });
    expect(
      (await f.call(f.host, "transport", { entryId, seq: 0, command: "play" }))
        .status,
    ).toBe(200);
  });
  it("reação como fallback, participação transparente e empate", async () => {
    expect(summarize({ votes: {}, reactions: [] })).toMatchObject({
      score: 75,
      source: "participation",
      liveScore: null,
    });
    expect(
      summarize({
        votes: {},
        reactions: [
          { memberId: "a", kind: "fire" },
          { memberId: "a", kind: "fire" },
          { memberId: "b", kind: "like" },
        ],
      }),
    ).toMatchObject({ score: 87.5, source: "reactions" });
    const f = fixture();
    await f.create();
    await f.approve(f.a, "A");
    await f.approve(f.b, "B");
    await f.choose(f.a);
    await f.choose(f.b);
    for (let i = 0; i < 2; i++) {
      const next = (await f.call(f.host, "get")).body.queue[0].id;
      await f.call(f.host, "start", { entryId: next });
      await f.call(f.host, "end", { entryId: next });
      await f.call(f.host, "finish", { entryId: next });
    }
    const s = (await f.call(f.a, "get")).body;
    expect(s.ranking.map((x) => x.rank)).toEqual([1, 1]);
    expect(s.results.every((x) => x.score === 75)).toBe(true);
    await f.call(f.host, "close");
    expect((await f.choose(f.a)).status).toBe(409);
    f.advance(13 * 3600000);
    expect((await f.call(f.a, "get")).status).toBe(410);
  });
});
