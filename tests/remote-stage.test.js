import { describe, it, expect } from "vitest";
import {
  createRemoteStageHandler,
  LEASE,
  PAIR_TTL,
  SESSION_TTL,
} from "../server/remote-stage.mjs";
import { MemoryStore } from "./fixtures/memory-store.js";

const id = "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa",
  screen = "1".repeat(64),
  pair = "2".repeat(64),
  host = "3".repeat(64),
  stranger = "4".repeat(64);
const active = {
  id: "entry-a",
  singer: "Cantor",
  title: "Faixa fictícia",
  videoId: "fakeVideo01",
};
const snapshot = {
  identity: { name: "Evento", theme: "gold" },
  round: "Rodada",
  active,
  next: [],
  invite: "https://karaoke.test/?sala=" + id,
  ballot: null,
  podium: null,
};
function fixture() {
  const store = new MemoryStore();
  let now = 100000;
  const handle = createRemoteStageHandler({ store, clock: () => now });
  async function send(action, credential, extra = {}) {
    const r = await handle(
      new Request("https://karaoke.test/.netlify/functions/remote-stage", {
        method: "POST",
        headers: { authorization: "Bearer " + credential },
        body: JSON.stringify({ id, action, ...extra }),
      }),
    );
    return { status: r.status, body: await r.json() };
  }
  async function connect() {
    await send("create", screen, { pair });
    await send("claim", host, { pair });
  }
  const sync = (commands = [], s = snapshot, extra = {}) =>
    send("hostSync", host, { snapshot: s, commands, ...extra });
  return {
    store,
    send,
    connect,
    sync,
    advance: (ms) => {
      now += ms;
    },
  };
}
describe("pareamento remoto", () => {
  it("usa convite único, credenciais separadas e nenhuma credencial na resposta", async () => {
    const f = fixture();
    const created = await f.send("create", screen, { pair });
    expect(created.status).toBe(201);
    expect(created.body.paired).toBe(false);
    expect(JSON.stringify(created.body)).not.toContain(pair);
    expect(
      (await f.send("claim", stranger, { pair: "5".repeat(64) })).status,
    ).toBe(403);
    expect((await f.send("claim", screen, { pair })).status).toBe(403);
    const claim = await f.send("claim", host, { pair });
    expect(claim.body.connected).toBe(true);
    expect((await f.send("claim", host, { pair })).status).toBe(200);
    expect((await f.send("claim", stranger, { pair })).status).toBe(403);
    expect(
      (await f.send("hostSync", screen, { snapshot, commands: [] })).status,
    ).toBe(403);
    expect((await f.send("screenSync", host)).status).toBe(403);
    expect((await f.send("screenSync", stranger)).status).toBe(403);
    const stored = JSON.stringify([...f.store.records.values()]);
    expect(stored).not.toContain(screen);
    expect(stored).not.toContain(host);
    expect(stored).not.toContain(pair);
  });
  it("sincroniza projeção, comandos idempotentes, telemetria e finalização", async () => {
    const f = fixture();
    await f.connect();
    const c = { seq: 1, entryId: active.id, action: "play" };
    expect((await f.sync([c], { ...snapshot, ignored: host })).status).toBe(
      200,
    );
    await f.sync([c]);
    let r = await f.send("screenSync", screen);
    expect(r.body.snapshot).toEqual(
      expect.objectContaining({ active, invite: snapshot.invite }),
    );
    expect(r.body.snapshot.ignored).toBeUndefined();
    expect(r.body.commands).toEqual([c]);
    const player = {
      ready: true,
      playing: true,
      elapsed: 12,
      duration: 180,
      error: "",
      sampledAt: 1234,
    };
    await f.send("screenSync", screen, {
      ack: 1,
      entryId: active.id,
      player,
      ended: true,
    });
    r = await f.sync();
    expect(r.body.player).toEqual({
      ready: true,
      playing: true,
      elapsed: 12,
      duration: 180,
      error: "",
    });
    expect(r.body.ended).toBe(active.id);
    expect((await f.send("screenSync", screen)).body.commands).toEqual([]);
    await f.sync([], {
      ...snapshot,
      active: { ...active, id: "entry-b" },
      invite: "https://evil.test/?sala=" + id,
    });
    await f.send("screenSync", screen, {
      entryId: active.id,
      player,
      ended: true,
    });
    r = await f.sync([], {
      ...snapshot,
      active: { ...active, id: "entry-b" },
      invite: "",
    });
    expect(r.body.player).toBeNull();
    expect(r.body.ended).toBeNull();
    expect((await f.send("screenSync", screen)).body.snapshot.invite).toBe("");
  });
  it("expira, interrompe a sessão e não entrega comandos antigos após perda de conexão", async () => {
    const f = fixture();
    await f.connect();
    await f.sync([{ seq: 1, action: "play", entryId: active.id }]);
    f.advance(LEASE + 1);
    let r = await f.send("screenSync", screen);
    expect(r.body.connected).toBe(false);
    expect(r.body.snapshot).toBeNull();
    expect(r.body.commands).toEqual([]);
    await f.sync();
    r = await f.send("screenSync", screen);
    expect(r.body.connected).toBe(true);
    expect(r.body.commands).toEqual([]);
    await f.sync([{ seq: 2, action: "play", entryId: active.id }]);
    r = await f.send("screenSync", screen, { reset: true });
    expect(r.body.commands).toEqual([]);
    expect((await f.send("close", host)).body.closed).toBe(true);
    expect((await f.send("screenSync", screen)).status).toBe(410);
    const g = fixture();
    await g.send("create", screen, { pair });
    g.advance(PAIR_TTL + 1);
    expect((await g.send("claim", host, { pair })).status).toBe(410);
    const h = fixture();
    await h.connect();
    h.advance(SESSION_TTL + 1);
    expect((await h.sync()).status).toBe(410);
  });
  it("valida entradas, preserva updates concorrentes e rejeita comandos não reconhecidos", async () => {
    const f = fixture();
    await f.connect();
    await f.sync();
    expect(
      (await f.sync([{ seq: 1, entryId: active.id, action: "inject" }])).status,
    ).toBe(400);
    expect(
      (await f.sync([], { ...snapshot, active: { ...active, videoId: "bad" } }))
        .status,
    ).toBe(400);
    const c = { seq: 1, action: "volume", value: 50, entryId: active.id };
    const replies = await Promise.all([
      f.sync([c]),
      f.send("screenSync", screen, {
        entryId: active.id,
        player: { ready: true },
      }),
    ]);
    expect(replies.every((r) => r.status === 200)).toBe(true);
    expect((await f.sync()).body.player.ready).toBe(true);
    expect((await f.send("screenSync", screen)).body.commands).toEqual([c]);
  });
});

it("retorna somente idade limitada da telemetria, RTT e ack, sem relógio do dispositivo", async () => {
  const f = fixture();
  await f.connect();
  await f.sync();
  f.advance(1000);
  const player = {
    ready: true,
    playing: true,
    elapsed: 12,
    duration: 180,
    error: "",
    sampledAt: 123456789,
  };
  await f.send("screenSync", screen, {
    entryId: active.id,
    player,
    ack: 0,
    sampleAgeMs: 40,
    screenRttMs: 100,
  });
  f.advance(100);
  const r = await f.sync();
  expect(r.body.timing).toEqual({
    sampleId: 101000,
    ageMs: 140,
    screenRttMs: 100,
    ack: 0,
  });
  expect(r.body.player.sampledAt).toBeUndefined();
  f.advance(2500);
  expect((await f.sync()).body.timing).toBeNull();
});
