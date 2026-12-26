import { createHash } from "node:crypto";

export const LIMITS = {
  guests: 50,
  requests: 150,
  perGuest: 5,
  catalog: 500,
  queue: 200,
  hours: 12,
};
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const tokenPattern = /^[0-9a-f]{64}$/i;
const videoPattern = /^[\w-]{11}$/;
const entryPattern = /^[\w-]{1,100}$/;
const REACTION_POINTS = { like: 75, happy: 82, clap: 90, heart: 95, fire: 100 };
const REACTION_LIMIT = 6;
const statuses = new Set(["waiting", "performing", "finished", "skipped"]);
const hash = (token) => createHash("sha256").update(token).digest("hex");
const clean = (v, max) => (typeof v === "string" ? v.trim().slice(0, max) : "");
class RoomError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}
const fail = (status, message) => {
  throw new RoomError(status, message);
};
const json = (body, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: {
      "content-type": "application/json; charset=utf-8",
      "cache-control": "no-store",
      "x-content-type-options": "nosniff",
    },
  });
function normalizeCatalog(source) {
  if (!Array.isArray(source) || source.length > LIMITS.catalog)
    fail(400, "Repertório inválido.");
  const songs = new Map();
  for (const s of source) {
    if (
      typeof s?.id !== "string" ||
      !videoPattern.test(s.id) ||
      !clean(s.title, 180)
    )
      fail(400, "Música inválida.");
    songs.set(s.id, { id: s.id, title: clean(s.title, 180) });
  }
  return [...songs.values()];
}
function normalizeQueue(source) {
  if (!Array.isArray(source) || source.length > LIMITS.queue)
    fail(400, "Fila inválida ou limite de 200 itens atingido.");
  const ids = new Set();
  let active = 0;
  return source.map((e) => {
    const singer = clean(e?.singer, 80);
    if (
      typeof e?.id !== "string" ||
      !entryPattern.test(e.id) ||
      ids.has(e.id) ||
      !singer ||
      !statuses.has(e.status)
    )
      fail(400, "Apresentação inválida.");
    ids.add(e.id);
    if (e.status === "performing" && ++active > 1)
      fail(400, "Somente uma apresentação pode estar ativa.");
    return { id: e.id, singer, title: clean(e.title, 180), status: e.status };
  });
}
function resultOf(ballot) {
  const votes = Object.values(ballot.votes);
  return {
    count: votes.length,
    score: votes.length
      ? Math.round(
          (votes.reduce((sum, v) => sum + v, 0) * 200) / votes.length,
        ) / 10
      : null,
  };
}
function reactionResult(ballot, role, actor) {
  const entries = ballot.reactions ?? [];
  const byGuest = new Map();
  for (const r of entries) {
    const values = byGuest.get(r.guest) ?? [];
    values.push(REACTION_POINTS[r.kind]);
    byGuest.set(r.guest, values);
  }
  const scores = [...byGuest.values()].map(
    (a) => a.reduce((sum, v) => sum + v, 0) / a.length,
  );
  return {
    count: entries.length,
    participants: scores.length,
    score:
      ballot.status === "closed" && scores.length
        ? Math.round(
            (scores.reduce((sum, v) => sum + v, 0) / scores.length) * 10,
          ) / 10
        : null,
    recent:
      role === "host"
        ? entries.slice(-12).map(({ id, kind }) => ({ id, kind }))
        : [],
    remaining:
      role === "guest"
        ? Math.max(0, REACTION_LIMIT - (byGuest.get(actor)?.length ?? 0))
        : 0,
  };
}
function view(room, role, actor) {
  const ballot = room.ballot;
  const requests = room.requests
    .filter((r) => role === "host" || r.guest === actor)
    .map(({ guest, ...r }) => r);
  const mine = role === "guest" ? room.guests[actor] : null;
  return {
    id: room.id,
    name: room.name,
    revision: room.revision,
    expiresAt: room.expiresAt,
    closed: room.closed,
    role,
    guestName: mine?.name ?? null,
    guestCount: Object.keys(room.guests).length,
    catalog: room.catalog,
    queue: room.queue,
    requests,
    ballot: ballot
      ? {
          id: ballot.id,
          entryId: ballot.entryId,
          singer: ballot.singer,
          title: ballot.title,
          status: ballot.status,
          count: resultOf(ballot).count,
          score: ballot.status === "closed" ? resultOf(ballot).score : null,
          reactions: reactionResult(ballot, role, actor),
          canReact:
            role === "guest" &&
            !room.closed &&
            ballot.status === "open" &&
            !room.requests.some(
              (r) => r.id === ballot.entryId && r.guest === actor,
            ) &&
            (ballot.reactions ?? []).filter((r) => r.guest === actor).length <
              REACTION_LIMIT,
          myRating: role === "guest" ? (ballot.votes[actor] ?? null) : null,
          canVote:
            role === "guest" &&
            !room.closed &&
            ballot.status === "open" &&
            !Object.hasOwn(ballot.votes, actor) &&
            !room.requests.some(
              (r) => r.id === ballot.entryId && r.guest === actor,
            ),
        }
      : null,
  };
}
function checkRoom(room, now) {
  if (!room) fail(404, "Sala não encontrada. Confirme o link com o anfitrião.");
  if (now >= room.expiresAt) fail(410, "Esta sala expirou.");
}
function requireHost(role) {
  if (role !== "host") fail(403, "Ação exclusiva do anfitrião.");
}
function requireGuest(role) {
  if (role !== "guest") fail(403, "Ação exclusiva do participante.");
}
function openRoom(room) {
  if (room.closed) fail(409, "A sala foi encerrada.");
}
function apply(room, body, actor, now) {
  const role =
    room.hostHash === actor
      ? "host"
      : Object.hasOwn(room.guests, actor)
        ? "guest"
        : null;
  const action = body.action;
  if (action === "join") {
    openRoom(room);
    if (role === "host") fail(409, "Este acesso é do anfitrião.");
    if (role === "guest") return { role, changed: false };
    const name = clean(body.name, 80);
    if (!name) fail(400, "Informe seu nome.");
    if (Object.keys(room.guests).length >= LIMITS.guests)
      fail(409, "Sala lotada (50 participantes).");
    room.guests[actor] = { name };
    return { role: "guest", changed: true };
  }
  if (!role) fail(401, "Acesso inválido. Entre na sala novamente.");
  if (action === "get") return { role, changed: false };
  if (action === "closeRoom") {
    requireHost(role);
    if (room.closed) return { role, changed: false };
    room.closed = true;
    if (room.ballot?.status === "open") room.ballot.status = "cancelled";
    return { role, changed: true };
  }
  openRoom(room);
  if (action === "request" || action === "requestLink") {
    requireGuest(role);
    if (!uuid.test(body.requestId ?? "")) fail(400, "Pedido inválido.");
    const existing = room.requests.find((r) => r.id === body.requestId);
    if (existing) {
      if (existing.guest === actor && existing.song.id === body.songId)
        return { role, changed: false };
      fail(409, "Identificador de pedido já utilizado.");
    }
    const suggested = action === "requestLink";
    if (
      suggested &&
      (typeof body.songId !== "string" ||
        !videoPattern.test(body.songId) ||
        !clean(body.title, 180) ||
        body.authorized !== true)
    )
      fail(
        400,
        "Informe um vídeo válido, título e confirmação de autorização.",
      );
    const song =
      room.catalog.find((s) => s.id === body.songId) ??
      (suggested ? { id: body.songId, title: clean(body.title, 180) } : null);
    if (!song) fail(400, "Música não disponível no repertório da sala.");
    const mine = room.requests.filter((r) => r.guest === actor);
    if (
      mine.length >= LIMITS.perGuest ||
      room.requests.length >= LIMITS.requests
    )
      fail(409, "Limite de pedidos atingido.");
    if (mine.some((r) => r.song.id === song.id && r.status === "pending"))
      fail(409, "Você já solicitou esta música.");
    room.requests.push({
      id: body.requestId,
      guest: actor,
      singer: room.guests[actor].name,
      song,
      ...(suggested ? { suggested: true } : {}),
      status: "pending",
    });
  } else if (action === "decide") {
    requireHost(role);
    if (!["approved", "rejected"].includes(body.decision))
      fail(400, "Decisão inválida.");
    const request = room.requests.find((r) => r.id === body.requestId);
    if (!request) fail(404, "Pedido não encontrado.");
    if (request.status === body.decision) return { role, changed: false };
    if (request.status !== "pending") fail(409, "O pedido já foi decidido.");
    request.status = body.decision;
  } else if (action === "sync") {
    requireHost(role);
    const queue = normalizeQueue(body.queue);
    const catalog =
      body.catalog === undefined
        ? room.catalog
        : normalizeCatalog(body.catalog);
    const active = queue.find((e) => e.status === "performing");
    const cancel =
      room.ballot?.status === "open" && room.ballot.entryId !== active?.id;
    if (
      !cancel &&
      JSON.stringify(queue) === JSON.stringify(room.queue) &&
      JSON.stringify(catalog) === JSON.stringify(room.catalog)
    )
      return { role, changed: false };
    room.queue = queue;
    room.catalog = catalog;
    if (cancel) room.ballot.status = "cancelled";
  } else if (action === "openVote") {
    requireHost(role);
    const current = room.queue.find(
      (e) => e.id === body.entryId && e.status === "performing",
    );
    if (!current || !current.title)
      fail(409, "Prepare uma apresentação antes de abrir a votação.");
    if (!uuid.test(body.ballotId ?? "")) fail(400, "Votação inválida.");
    if (
      room.ballot?.id === body.ballotId &&
      room.ballot.entryId === current.id
    ) {
      if (room.ballot.status === "open") return { role, changed: false };
      fail(409, "Esta votação já foi encerrada.");
    }
    if (room.ballot?.status === "open")
      fail(409, "Encerre a votação anterior.");
    if (room.ballot?.entryId === current.id && room.ballot.status === "closed")
      fail(409, "Esta apresentação já foi avaliada.");
    room.ballot = {
      id: body.ballotId,
      entryId: current.id,
      singer: current.singer,
      title: current.title,
      status: "open",
      votes: {},
      reactions: [],
    };
  } else if (action === "closeVote") {
    requireHost(role);
    if (!room.ballot || room.ballot.id !== body.ballotId)
      fail(404, "Votação não encontrada.");
    if (room.ballot.status === "closed") return { role, changed: false };
    if (room.ballot.status !== "open")
      fail(409, "Esta votação não está aberta.");
    room.ballot.status = "closed";
  } else if (action === "react") {
    requireGuest(role);
    const ballot = room.ballot;
    if (!ballot || ballot.id !== body.ballotId)
      fail(404, "Votação não encontrada.");
    if (
      !uuid.test(body.reactionId ?? "") ||
      typeof body.kind !== "string" ||
      !Object.hasOwn(REACTION_POINTS, body.kind)
    )
      fail(400, "Reação inválida.");
    if (room.requests.some((r) => r.id === ballot.entryId && r.guest === actor))
      fail(403, "Você não pode reagir à própria apresentação.");
    ballot.reactions ??= [];
    const existing = ballot.reactions.find((r) => r.id === body.reactionId);
    if (existing) {
      if (existing.guest === actor && existing.kind === body.kind)
        return { role, changed: false };
      fail(409, "Identificador de reação já utilizado.");
    }
    if (ballot.status !== "open") fail(409, "As interações foram encerradas.");
    const mine = ballot.reactions.filter((r) => r.guest === actor);
    if (mine.length >= REACTION_LIMIT)
      fail(409, "Limite de 6 reações por apresentação.");
    if (mine.length && now - mine[mine.length - 1].at < 2000)
      fail(429, "Aguarde dois segundos entre reações.");
    ballot.reactions.push({
      id: body.reactionId,
      kind: body.kind,
      guest: actor,
      at: now,
    });
  } else if (action === "vote") {
    requireGuest(role);
    if (!room.ballot || room.ballot.id !== body.ballotId)
      fail(404, "Votação não encontrada.");
    if (
      room.requests.some(
        (r) => r.id === room.ballot.entryId && r.guest === actor,
      )
    )
      fail(403, "Você não pode votar na sua própria apresentação.");
    if (!Number.isInteger(body.rating) || body.rating < 1 || body.rating > 5)
      fail(400, "Escolha entre 1 e 5 estrelas.");
    if (Object.hasOwn(room.ballot.votes, actor)) {
      if (room.ballot.votes[actor] === body.rating)
        return { role, changed: false };
      fail(409, "Seu voto já foi registrado.");
    }
    if (room.ballot.status !== "open") fail(409, "A votação não está aberta.");
    room.ballot.votes[actor] = body.rating;
  } else fail(400, "Ação inválida.");
  return { role, changed: true };
}
export function createRoomHandler({
  store,
  clock = () => Date.now(),
  pause = (ms) => new Promise((r) => setTimeout(r, ms)),
}) {
  return async (request) => {
    try {
      if (request.method !== "POST") fail(405, "Método não permitido.");
      const origin = request.headers.get("origin");
      if (origin && origin !== new URL(request.url).origin)
        fail(403, "Origem inválida.");
      if (
        !(request.headers.get("content-type") ?? "").includes(
          "application/json",
        )
      )
        fail(415, "Formato inválido.");
      if (Number(request.headers.get("content-length") ?? 0) > 200000)
        fail(413, "Solicitação muito grande.");
      const raw = await request.text();
      if (raw.length > 200000) fail(413, "Solicitação muito grande.");
      let body;
      try {
        body = JSON.parse(raw);
      } catch {
        fail(400, "JSON inválido.");
      }
      if (!body || typeof body !== "object" || !uuid.test(body.roomId ?? ""))
        fail(400, "Sala inválida.");
      const token = (request.headers.get("authorization") ?? "").replace(
        /^Bearer /,
        "",
      );
      if (!tokenPattern.test(token)) fail(401, "Credencial inválida.");
      const actor = hash(token);
      const key = "room-" + body.roomId.toLowerCase();
      const now = clock();
      if (body.action === "create") {
        const name = clean(body.name, 80);
        if (!name) fail(400, "Informe o nome da sala.");
        const catalog = normalizeCatalog(body.catalog);
        const queue = normalizeQueue(body.queue ?? []);
        const room = {
          id: body.roomId.toLowerCase(),
          name,
          revision: 1,
          hostHash: actor,
          expiresAt: now + LIMITS.hours * 3600000,
          closed: false,
          guests: {},
          catalog,
          queue,
          requests: [],
          ballot: null,
        };
        const created = await store.setJSON(key, room, { onlyIfNew: true });
        if (created.modified) return json(view(room, "host", actor), 201);
        const old = await store.getWithMetadata(key, {
          type: "json",
          consistency: "strong",
        });
        checkRoom(old?.data, now);
        if (old.data.hostHash !== actor)
          fail(409, "Identificador da sala já utilizado.");
        return json(view(old.data, "host", actor));
      }
      for (let attempt = 0; attempt < 8; attempt++) {
        const current = await store.getWithMetadata(key, {
          type: "json",
          consistency: "strong",
        });
        checkRoom(current?.data, now);
        const room = structuredClone(current.data);
        const { role, changed } = apply(room, body, actor, now);
        if (!changed) return json(view(room, role, actor));
        room.revision++;
        const result = await store.setJSON(key, room, {
          onlyIfMatch: current.etag,
        });
        if (result.modified) return json(view(room, role, actor));
        await pause(10 + attempt * 15);
      }
      fail(409, "A sala recebeu várias atualizações. Tente novamente.");
    } catch (error) {
      if (error instanceof RoomError)
        return json({ error: error.message }, error.status);
      return json(
        {
          error:
            "Serviço de salas temporariamente indisponível. Tente novamente.",
        },
        503,
      );
    }
  };
}
