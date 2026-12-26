import { createHash, randomUUID } from "node:crypto";

export const CRITERIA = [
  "pitch",
  "lyrics",
  "energy",
  "interpretation",
  "rhythm",
];
const POINTS = { like: 75, happy: 82, clap: 90, heart: 95, fire: 100 };
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const VID = /^[\w-]{11}$/;
const clean = (v, n) => (typeof v === "string" ? v.trim().slice(0, n) : "");
const hash = (t) => createHash("sha256").update(t).digest("hex");
const json = (body, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: {
      "content-type": "application/json; charset=utf-8",
      "cache-control": "no-store",
      "x-content-type-options": "nosniff",
    },
  });
class SessionError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}
function fail(status, message) {
  throw new SessionError(status, message);
}
const assert = (value, status, message) => {
  if (!value) fail(status, message);
};
function catalogFrom(raw) {
  assert(Array.isArray(raw) && raw.length <= 500, 400, "Repertório inválido.");
  const map = new Map();
  for (const s of raw) {
    assert(
      typeof s?.id === "string" && VID.test(s.id) && clean(s.title, 180),
      400,
      "Música inválida.",
    );
    map.set(s.id, { id: s.id, title: clean(s.title, 180) });
  }
  return [...map.values()];
}
// Round-robin over singers, preserving each singer's request order.
// Start immediately after the singer who is active or most recently performed.
export function fairQueue(queue, lastSinger) {
  const groups = new Map();
  for (const item of queue) {
    if (!groups.has(item.memberId)) groups.set(item.memberId, []);
    groups.get(item.memberId).push(item);
  }
  const ids = [...groups.keys()];
  const ordered = ids.includes(lastSinger)
    ? [...ids.filter((id) => id !== lastSinger), lastSinger]
    : ids;
  const out = [];
  while (ordered.some((id) => groups.get(id).length)) {
    for (const id of ordered) {
      const item = groups.get(id).shift();
      if (item) out.push(item);
    }
  }
  // A single remaining singer is allowed to sing consecutive songs.
  return out;
}
function rearrange(room) {
  if (room.order === "fair")
    room.queue = fairQueue(
      room.queue,
      room.active?.memberId ?? room.results.at(-1)?.memberId,
    );
}
const mean = (x) => (x.length ? x.reduce((a, b) => a + b, 0) / x.length : 0);
const round = (x) => Math.round(x * 10) / 10;
export function summarize(performance) {
  const votes = Object.values(performance.votes),
    reactions = performance.reactions;
  const byCriteria = Object.fromEntries(
    CRITERIA.map((k) => [
      k,
      votes.length ? round(20 * mean(votes.map((v) => v[k]))) : null,
    ]),
  );
  const voteScore = votes.length
    ? mean(CRITERIA.map((k) => byCriteria[k]))
    : null;
  const perActor = new Map();
  for (const r of reactions) {
    if (!perActor.has(r.memberId)) perActor.set(r.memberId, []);
    perActor.get(r.memberId).push(POINTS[r.kind]);
  }
  const reactionScore = perActor.size
    ? mean([...perActor.values()].map(mean))
    : null;
  const score =
    voteScore !== null
      ? round(
          reactionScore !== null
            ? voteScore * 0.9 + reactionScore * 0.1
            : voteScore,
        )
      : reactionScore !== null
        ? round(reactionScore)
        : 75;
  return {
    score,
    source: votes.length
      ? "criteria"
      : reactions.length
        ? "reactions"
        : "participation",
    voteCount: votes.length,
    reactionCount: reactions.length,
    byCriteria,
    liveScore: votes.length || reactions.length ? score : null,
  };
}
function finalize(room, now) {
  const a = room.active;
  if (!a) return;
  const { votes, reactions, clock, ...item } = a;
  const result = {
    id: item.id,
    memberId: item.memberId,
    singer: item.singer,
    song: item.song,
    ...summarize(a),
    finishedAt: now,
  };
  room.results.push(result);
  room.active = null;
  rearrange(room);
  return result;
}
function ranked(results) {
  const map = new Map();
  for (const r of results) {
    const old = map.get(r.memberId);
    if (!old || old.score < r.score) map.set(r.memberId, r);
  }
  const sorted = [...map.values()].sort(
    (a, b) => b.score - a.score || a.finishedAt - b.finishedAt,
  );
  return sorted.map((r, i) => ({
    memberId: r.memberId,
    singer: r.singer,
    score: r.score,
    source: r.source,
    rank: sorted.findIndex((x) => x.score === r.score) + 1,
    performances: results.filter((x) => x.memberId === r.memberId).length,
  }));
}
function identify(room, actor) {
  if (room.hostHash === actor)
    return { id: "host", name: room.hostName, status: "approved", host: true };
  return room.members[actor] ?? null;
}
function view(room, actor, now) {
  const me = identify(room, actor);
  assert(me, 401, "Entre na sessão primeiro.");
  const base = {
    id: room.id,
    name: room.name,
    revision: room.revision,
    closed: room.closed,
    expiresAt: room.expiresAt,
    serverNow: now,
    me: { ...me, host: me.id === "host" },
  };
  if (me.status !== "approved")
    return {
      ...base,
      catalog: [],
      queue: [],
      members: [],
      active: null,
      results: [],
      ranking: [],
      order: room.order,
    };
  const a = room.active;
  return {
    ...base,
    order: room.order,
    catalog: room.catalog,
    queue: room.queue,
    members: [
      { id: "host", name: room.hostName, status: "approved" },
      ...Object.values(room.members).filter(
        (m) => me.id === "host" || m.status === "approved",
      ),
    ],
    active: a
      ? {
          id: a.id,
          memberId: a.memberId,
          singer: a.singer,
          song: a.song,
          phase: a.phase,
          endAt: a.endAt,
          clock: a.clock,
          transport: a.transport,
          ...summarize(a),
          myVote: a.votes[me.id] ?? null,
          remainingReactions: Math.max(
            0,
            6 - a.reactions.filter((r) => r.memberId === me.id).length,
          ),
          recent: a.reactions.slice(-12).map(({ id, kind }) => ({ id, kind })),
        }
      : null,
    results: room.results,
    ranking: ranked(room.results),
  };
}
const newTransport = () => ({
  seq: 0,
  mode: "preparing",
  hostReady: false,
  singerReady: false,
  executeAt: null,
  command: null,
});
function apply(room, body, actor, now) {
  let changed = false;
  if (room.active?.phase === "judging" && room.active.endAt <= now) {
    finalize(room, now);
    changed = true;
  }
  if (room.active && !room.active.transport) {
    room.active.transport = newTransport();
    room.active.clock = { ...room.active.clock, playing: false, at: now };
    changed = true;
  }
  const action = body.action;
  let me = identify(room, actor);
  if (action === "join") {
    assert(!room.closed, 409, "Sessão encerrada.");
    if (me) return changed;
    assert(
      Object.keys(room.members).length < 50,
      409,
      "Limite de participantes atingido.",
    );
    const name = clean(body.name, 80);
    assert(name, 400, "Informe seu nome.");
    room.members[actor] = { id: randomUUID(), name, status: "pending" };
    return true;
  }
  assert(me, 401, "Entre na sessão primeiro.");
  if (action === "get") return changed;
  assert(!room.closed, 409, "Sessão encerrada.");
  assert(me.status === "approved", 403, "Aguarde a aprovação do anfitrião.");
  const host = () =>
    assert(me.id === "host", 403, "Ação exclusiva do anfitrião.");
  const active = () => {
    assert(
      room.active && room.active.id === body.entryId,
      409,
      "A apresentação mudou.",
    );
    return room.active;
  };
  switch (action) {
    case "approve": {
      host();
      const m = Object.values(room.members).find((x) => x.id === body.memberId);
      assert(m?.status === "pending", 409, "Solicitação não pendente.");
      assert(
        ["approved", "rejected"].includes(body.decision),
        400,
        "Decisão inválida.",
      );
      m.status = body.decision;
      return true;
    }
    case "catalog": {
      host();
      const next = catalogFrom(body.catalog);
      if (JSON.stringify(next) === JSON.stringify(room.catalog)) return changed;
      room.catalog = next;
      return true;
    }
    case "choose": {
      assert(UUID.test(body.requestId ?? ""), 400, "Pedido inválido.");
      const existing = [
        ...room.queue,
        ...room.results,
        ...(room.active ? [room.active] : []),
      ].find((e) => e.id === body.requestId);
      if (existing) {
        assert(
          existing.memberId === me.id && existing.song.id === body.songId,
          409,
          "Identificador duplicado.",
        );
        return changed;
      }
      const song = room.catalog.find((s) => s.id === body.songId);
      assert(song, 400, "Música não disponível na sessão.");
      assert(
        room.queue.filter((e) => e.memberId === me.id).length < 10,
        409,
        "Limite de dez músicas pendentes por cantor.",
      );
      assert(
        room.queue.length + room.results.length + (room.active ? 1 : 0) < 200,
        409,
        "Limite de apresentações da sessão atingido.",
      );
      room.queue.push({
        id: body.requestId,
        memberId: me.id,
        singer: me.name,
        song,
      });
      rearrange(room);
      return true;
    }
    case "remove": {
      const item = room.queue.find((x) => x.id === body.entryId);
      assert(item, 404, "Música não está na fila.");
      assert(
        me.id === "host" || item.memberId === me.id,
        403,
        "Ação não autorizada.",
      );
      room.queue = room.queue.filter((x) => x.id !== item.id);
      rearrange(room);
      return true;
    }
    case "reorder": {
      host();
      assert(
        Array.isArray(body.ids) &&
          body.ids.length === room.queue.length &&
          new Set(body.ids).size === room.queue.length &&
          body.ids.every((id) => room.queue.some((x) => x.id === id)),
        409,
        "Fila alterada. Atualize e tente novamente.",
      );
      room.queue = body.ids.map((id) => room.queue.find((x) => x.id === id));
      room.order = "manual";
      return true;
    }
    case "fair": {
      host();
      room.order = "fair";
      rearrange(room);
      return true;
    }
    case "start": {
      host();
      if (room.active?.id === body.entryId) return changed;
      assert(!room.active, 409, "Conclua a apresentação atual.");
      assert(room.queue[0]?.id === body.entryId, 409, "A fila foi alterada.");
      const item = room.queue.shift();
      room.active = {
        ...item,
        phase: "singing",
        endAt: null,
        clock: { position: 0, playing: false, at: now },
        transport: newTransport(),
        votes: {},
        reactions: [],
      };
      rearrange(room);
      return true;
    }
    case "ready":
    case "transport": {
      const a = active(),
        t = a.transport;
      assert(a.phase === "singing", 409, "Apresentação encerrada.");
      assert(
        me.id === "host" || me.id === a.memberId,
        403,
        "Controle exclusivo do anfitrião e do cantor.",
      );
      if (action === "ready") {
        assert(typeof body.ready === "boolean", 400, "Prontidão inválida.");
        const role = me.id === "host" ? "hostReady" : "singerReady";
        if (t[role] === body.ready) return changed;
        t[role] = body.ready;
        if (a.memberId === "host") t.singerReady = t.hostReady;
        if (!body.ready) {
          t.seq++;
          t.mode = "paused";
          t.command = "pause";
          t.executeAt = null;
          a.clock = { ...a.clock, playing: false, at: now };
        }
        return true;
      }
      assert(
        body.seq === t.seq,
        409,
        "Comando desatualizado. Tente novamente.",
      );
      const cmd = body.command;
      assert(
        ["play", "pause", "restart"].includes(cmd),
        400,
        "Comando inválido.",
      );
      if (cmd === "pause") {
        if (!["countdown", "playing"].includes(t.mode)) return changed;
        a.clock = { ...a.clock, playing: false, at: now };
        t.mode = "paused";
        t.executeAt = null;
      } else {
        assert(
          t.hostReady && t.singerReady,
          409,
          "Aguarde os dois celulares ficarem prontos.",
        );
        assert(
          cmd === "restart" || ["preparing", "paused"].includes(t.mode),
          409,
          "Reprodução já solicitada.",
        );
        if (cmd === "restart") a.clock.position = 0;
        a.clock = { ...a.clock, playing: false, at: now };
        t.mode = "countdown";
        t.executeAt = now + 3000;
      }
      t.command = cmd;
      t.seq++;
      return true;
    }
    case "clock": {
      host();
      const a = active();
      assert(a.phase === "singing", 409, "Apresentação encerrada.");
      assert(
        typeof body.position === "number" &&
          Number.isFinite(body.position) &&
          body.position >= 0 &&
          body.position <= 86400 &&
          typeof body.playing === "boolean",
        400,
        "Relógio inválido.",
      );
      const t = a.transport;
      // Old clients and delayed reports cannot override a newer command.
      if (body.seq !== t.seq) return changed;
      if (t.mode === "countdown") {
        if (now < t.executeAt || !body.playing) return changed;
        t.mode = "playing";
      } else if (t.mode !== "playing") return changed;
      if (!body.playing) {
        t.mode = "paused";
        t.command = "pause";
        t.executeAt = null;
        t.seq++;
      }
      a.clock = { position: body.position, playing: body.playing, at: now };
      return true;
    }
    case "vote": {
      const a = active();
      assert(
        a.memberId !== me.id,
        403,
        "Não é possível votar na própria apresentação.",
      );
      const v = body.rating;
      assert(
        v &&
          typeof v === "object" &&
          Object.keys(v).length === CRITERIA.length &&
          CRITERIA.every(
            (k) => Number.isInteger(v[k]) && v[k] >= 1 && v[k] <= 5,
          ),
        400,
        "Avalie os cinco critérios de 1 a 5.",
      );
      if (a.votes[me.id]) {
        assert(
          CRITERIA.every((k) => a.votes[me.id][k] === v[k]),
          409,
          "Você já avaliou esta apresentação.",
        );
        return changed;
      }
      a.votes[me.id] = Object.fromEntries(CRITERIA.map((k) => [k, v[k]]));
      return true;
    }
    case "react": {
      const a = active();
      assert(
        a.memberId !== me.id,
        403,
        "Não é possível reagir à própria apresentação.",
      );
      assert(
        UUID.test(body.reactionId ?? "") && Object.hasOwn(POINTS, body.kind),
        400,
        "Reação inválida.",
      );
      const duplicate = a.reactions.find((r) => r.id === body.reactionId);
      if (duplicate) {
        assert(
          duplicate.memberId === me.id && duplicate.kind === body.kind,
          409,
          "Reação duplicada.",
        );
        return changed;
      }
      assert(
        a.reactions.filter((r) => r.memberId === me.id).length < 6,
        409,
        "Limite de reações atingido.",
      );
      a.reactions.push({
        id: body.reactionId,
        memberId: me.id,
        kind: body.kind,
      });
      return true;
    }
    case "end": {
      const a = active();
      assert(
        me.id === "host" || me.id === a.memberId,
        403,
        "Ação exclusiva do anfitrião e do cantor.",
      );
      if (a.phase === "judging") return changed;
      a.phase = "judging";
      a.endAt = now + 10000;
      a.clock = { ...a.clock, playing: false, at: now };
      return true;
    }
    case "finish": {
      host();
      if (room.results.some((r) => r.id === body.entryId)) return changed;
      const a = active();
      assert(a.phase === "judging", 409, "Encerre a música antes de apurar.");
      finalize(room, now);
      return true;
    }
    case "skip": {
      host();
      active();
      room.active = null;
      rearrange(room);
      return true;
    }
    case "close": {
      host();
      assert(
        !room.active,
        409,
        "Encerre a apresentação antes de fechar a sala.",
      );
      room.closed = true;
      return true;
    }
    default:
      fail(400, "Ação inválida.");
  }
}
export function createMobileHandler({
  store,
  clock = () => Date.now(),
  pause = (ms) => new Promise((r) => setTimeout(r, ms)),
}) {
  return async (request) => {
    try {
      assert(request.method === "POST", 405, "Método não permitido.");
      const origin = request.headers.get("origin");
      assert(
        !origin || origin === new URL(request.url).origin,
        403,
        "Origem inválida.",
      );
      assert(
        (request.headers.get("content-type") ?? "").includes(
          "application/json",
        ),
        415,
        "Formato inválido.",
      );
      assert(
        Number(request.headers.get("content-length") ?? 0) <= 200000,
        413,
        "Solicitação muito grande.",
      );
      const raw = await request.text();
      assert(raw.length <= 200000, 413, "Solicitação muito grande.");
      let body;
      try {
        body = JSON.parse(raw);
      } catch {
        fail(400, "JSON inválido.");
      }
      assert(
        body && typeof body.roomId === "string" && UUID.test(body.roomId),
        400,
        "Sessão inválida.",
      );
      const token = (request.headers.get("authorization") ?? "").replace(
        /^Bearer /,
        "",
      );
      assert(/^[0-9a-f]{64}$/i.test(token), 401, "Credencial inválida.");
      const actor = hash(token),
        id = body.roomId.toLowerCase(),
        key = "mobile-" + id,
        now = clock();
      if (body.action === "create") {
        const name = clean(body.name, 80),
          hostName = clean(body.hostName, 80);
        assert(
          name && hostName,
          400,
          "Informe o nome da sessão e do anfitrião.",
        );
        const room = {
          id,
          name,
          hostName,
          hostHash: actor,
          revision: 1,
          expiresAt: now + 12 * 3600000,
          closed: false,
          members: {},
          catalog: catalogFrom(body.catalog),
          queue: [],
          active: null,
          results: [],
          order: "fair",
        };
        if ((await store.setJSON(key, room, { onlyIfNew: true })).modified)
          return json(view(room, actor, now), 201);
        const old = await store.getWithMetadata(key, { type: "json" });
        assert(old?.data.hostHash === actor, 409, "Identificador em uso.");
        assert(old.data.expiresAt > now, 410, "Sessão expirada.");
        return json(view(old.data, actor, now));
      }
      for (let i = 0; i < 8; i++) {
        const saved = await store.getWithMetadata(key, {
          type: "json",
          consistency: "strong",
        });
        assert(saved?.data, 404, "Sessão não encontrada.");
        assert(saved.data.expiresAt > now, 410, "Sessão expirada.");
        const room = structuredClone(saved.data),
          changed = apply(room, body, actor, now);
        if (!changed) return json(view(room, actor, now));
        room.revision++;
        if (
          (await store.setJSON(key, room, { onlyIfMatch: saved.etag })).modified
        )
          return json(view(room, actor, now));
        await pause(10 + i * 15);
      }
      fail(409, "Atualizações simultâneas. Tente novamente.");
    } catch (e) {
      return e instanceof SessionError
        ? json({ error: e.message }, e.status)
        : json({ error: "Serviço mobile temporariamente indisponível." }, 503);
    }
  };
}
