import { createHash } from "node:crypto";

export const LEASE = 12000;
export const PAIR_TTL = 10 * 60_000;
export const SESSION_TTL = 12 * 60 * 60_000;
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const token = /^[0-9a-f]{64}$/;
const idPattern = /^[\w-]{1,100}$/;
const video = /^[\w-]{11}$/;
const hash = (s) => createHash("sha256").update(s).digest("hex");
const clean = (v, n) => (typeof v === "string" ? v.trim().slice(0, n) : "");
const number = (v, min, max) =>
  typeof v === "number" && Number.isFinite(v)
    ? Math.min(max, Math.max(min, v))
    : min;
const list = (v) => (Array.isArray(v) ? v : []);
const json = (body, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: {
      "content-type": "application/json; charset=utf-8",
      "cache-control": "no-store",
      "x-content-type-options": "nosniff",
    },
  });
class BadRequest extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}
function fail(status, message) {
  throw new BadRequest(status, message);
}
function entry(e) {
  if (
    !e ||
    !idPattern.test(e.id ?? "") ||
    typeof e.id !== "string" ||
    !clean(e.singer, 80) ||
    (e.videoId !== null &&
      (typeof e.videoId !== "string" || !video.test(e.videoId)))
  )
    fail(400, "Apresentação inválida.");
  return {
    id: e.id,
    singer: clean(e.singer, 80),
    title: clean(e.title, 180),
    videoId: e.videoId,
  };
}
function projection(s, origin) {
  if (
    !s ||
    !s.identity ||
    !["violet", "ocean", "gold"].includes(s.identity.theme)
  )
    fail(400, "Estado do palco inválido.");
  let invite = "";
  if (s.invite) {
    try {
      const u = new URL(s.invite);
      const room = u.searchParams.get("sala");
      if (u.origin === origin && uuid.test(room ?? ""))
        invite = origin + "/?sala=" + room;
    } catch {}
  }
  const p = s.podium,
    b = s.ballot;
  return {
    identity: {
      name: clean(s.identity.name, 64) || "Karaoke Star",
      theme: s.identity.theme,
    },
    round: clean(s.round, 100),
    active: s.active ? entry(s.active) : null,
    next: list(s.next).slice(0, 3).map(entry),
    invite,
    competition: clean(s.competition, 200),
    ballot: b
      ? {
          count: Math.floor(number(b.count, 0, 10000)),
          status: ["open", "closed", "cancelled"].includes(b.status)
            ? b.status
            : "closed",
          score: b.score === null ? null : number(b.score, 0, 100),
          reactions: Math.floor(number(b.reactions, 0, 300)),
          recent: list(b.recent)
            .filter(
              (r) =>
                r &&
                uuid.test(r.id ?? "") &&
                ["like", "happy", "clap", "heart", "fire"].includes(r.kind),
            )
            .slice(-12)
            .map((r) => ({ id: r.id, kind: r.kind })),
        }
      : null,
    celebration:
      s.celebration && idPattern.test(s.celebration.id ?? "")
        ? {
            id: clean(s.celebration.id, 100),
            singer: clean(s.celebration.singer, 80),
            score:
              s.celebration.score === null
                ? null
                : number(s.celebration.score, 0, 100),
            source: [
              "manual",
              "audience",
              "technical",
              "hybrid",
              "interactive",
              "participation",
            ].includes(s.celebration.source)
              ? s.celebration.source
              : null,
            position:
              s.celebration.position === null
                ? null
                : Math.floor(number(s.celebration.position, 1, 200)),
            ranking: list(s.celebration.ranking)
              .slice(0, 3)
              .map((v) => ({
                singer: clean(v?.singer, 80),
                score: number(v?.score, 0, 100),
                position: Math.floor(number(v?.position, 1, 200)),
                ...(v?.source === "participation" ? { source: "participation" } : {}),
              })),
            components: list(s.celebration.components)
              .slice(0, 3)
              .map((v) => ({
                label: clean(v?.label, 40),
                score: number(v?.score, 0, 100),
              })),
          }
        : null,
    podium: p
      ? {
          round: clean(p.round, 100),
          title: clean(p.title, 100),
          detail: clean(p.detail, 200),
          partial: p.partial === true,
          standings: list(p.standings)
            .slice(0, 100)
            .map((v) => ({
              id: clean(v?.id, 100),
              singer: clean(v?.singer, 80),
              score: number(v?.score, 0, 100),
              position: Math.floor(number(v?.position, 1, 1000)),
              source: [
                "manual",
                "audience",
                "technical",
                "hybrid",
                "interactive",
                "participation",
              ].includes(v?.source)
                ? v.source
                : "manual",
              votes: Math.floor(number(v?.votes, 0, 10000)),
              awards: list(v?.awards)
                .filter((a) =>
                  ["Nota máxima", "Estrela 90+", "Afinação 95+"].includes(a),
                )
                .slice(0, 3),
            })),
        }
      : null,
  };
}
function telemetry(p) {
  return p
    ? {
        ready: p.ready === true,
        playing: p.playing === true,
        elapsed: number(p.elapsed, 0, 86400),
        duration: number(p.duration, 0, 86400),
        error: clean(p.error, 250),
      }
    : null;
}
function live(at, now) {
  return at !== null && now - at < LEASE;
}
function disarm(record) {
  record.commands = [];
  record.player = null;
  record.playerTiming = null;
  record.ended = null;
}
function timing(record, now) {
  const t = record.playerTiming;
  if (!t || now < t.at || now - t.at > 2400) return null;
  return {
    sampleId: t.at,
    ageMs: now - t.at + t.sampleAgeMs,
    screenRttMs: t.screenRttMs,
    ack: t.ack,
  };
}
function view(record, role, now) {
  const connected =
    !!record.hostHash && live(record.hostAt, now) && live(record.screenAt, now);
  return {
    paired: !!record.hostHash,
    connected,
    expiresAt: record.expiresAt,
    ...(role === "screen"
      ? {
          snapshot: connected ? record.snapshot : null,
          commands: connected ? record.commands : [],
        }
      : {
          player: connected ? record.player : null,
          timing: connected ? timing(record, now) : null,
          ended: connected ? record.ended : null,
          accepted: record.accepted,
        }),
  };
}
export function createRemoteStageHandler({ store, clock = Date.now }) {
  return async function handle(request) {
    try {
      if (request.method !== "POST")
        return json({ error: "Método não permitido." }, 405);
      const raw = await request.text();
      if (raw.length > 65536) fail(413, "Estado excede o limite.");
      let b;
      try {
        b = JSON.parse(raw);
      } catch {
        fail(400, "JSON inválido.");
      }
      const credential = request.headers
        .get("authorization")
        ?.replace(/^Bearer /, "");
      if (!uuid.test(b?.id ?? "") || !token.test(credential ?? ""))
        fail(400, "Convite ou credencial inválida.");
      const actor = hash(credential),
        key = "tv-" + b.id,
        now = clock();
      if (b.action === "create") {
        if (!token.test(b.pair ?? "") || b.pair === credential)
          fail(400, "Convite inválido.");
        const r = {
          screenHash: actor,
          pairHash: hash(b.pair),
          hostHash: null,
          expiresAt: now + PAIR_TTL,
          screenAt: now,
          hostAt: null,
          snapshot: null,
          commands: [],
          accepted: 0,
          player: null,
          playerTiming: null,
          ended: null,
          closed: false,
        };
        if (!(await store.setJSON(key, r, { onlyIfNew: true })).modified) {
          const existing = await store.getWithMetadata(key, { type: "json" });
          if (
            existing?.data?.screenHash !== actor ||
            existing.data.closed ||
            existing.data.expiresAt <= now
          )
            fail(409, "Convite indisponível.");
          return json(view(existing.data, "screen", now));
        }
        return json(view(r, "screen", now), 201);
      }
      for (let attempt = 0; attempt < 8; attempt++) {
        const item = await store.getWithMetadata(key, { type: "json" });
        if (!item?.data) fail(404, "TV não encontrada. Gere um novo QR Code.");
        const r = item.data;
        if (r.closed || r.expiresAt <= now)
          fail(410, "Pareamento encerrado ou expirado.");
        const role =
          r.screenHash === actor
            ? "screen"
            : r.hostHash === actor
              ? "host"
              : null;
        const wasConnected =
          !!r.hostHash && live(r.hostAt, now) && live(r.screenAt, now);
        if (!wasConnected) disarm(r);
        let responseRole = role;
        if (b.action === "claim") {
          if (role === "screen")
            fail(403, "O telão não pode se tornar anfitrião.");
          if (role !== "host") {
            if (
              r.hostHash ||
              !token.test(b.pair ?? "") ||
              hash(b.pair) !== r.pairHash
            )
              fail(403, "QR Code inválido ou já utilizado.");
            r.hostHash = actor;
            r.pairHash = null;
            r.expiresAt = now + SESSION_TTL;
          }
          r.hostAt = now;
          responseRole = "host";
        } else {
          if (!role) fail(403, "Acesso ao telão não autorizado.");
          if (b.action === "close") {
            r.closed = true;
            r.snapshot = null;
            r.pairHash = null;
            disarm(r);
          } else if (b.action === "hostSync" && role === "host") {
            r.hostAt = now;
            if (b.reset === true) disarm(r);
            const s = projection(b.snapshot, new URL(request.url).origin);
            if (
              r.snapshot?.active?.id !== s.active?.id ||
              r.snapshot?.active?.videoId !== s.active?.videoId
            )
              disarm(r);
            r.snapshot = s;
            if (!Array.isArray(b.commands) || b.commands.length > 32)
              fail(400, "Comandos inválidos.");
            for (const c of b.commands) {
              if (
                !Number.isSafeInteger(c?.seq) ||
                c.seq < 1 ||
                !["play", "pause", "stop", "restart", "volume"].includes(
                  c.action,
                ) ||
                typeof c.entryId !== "string"
              )
                fail(400, "Comando inválido.");
              if (c.seq <= r.accepted) continue;
              r.accepted = c.seq;
              if (
                !wasConnected ||
                b.reset === true ||
                c.entryId !== s.active?.id
              )
                continue;
              r.commands.push({
                seq: c.seq,
                action: c.action,
                entryId: c.entryId,
                ...(c.action === "volume"
                  ? { value: number(c.value, 0, 100) }
                  : {}),
              });
            }
            if (r.commands.length > 64)
              fail(409, "Telão não está respondendo aos comandos.");
          } else if (b.action === "screenSync" && role === "screen") {
            r.screenAt = now;
            if (b.reset === true) disarm(r);
            if (Number.isSafeInteger(b.ack))
              r.commands = r.commands.filter((c) => c.seq > b.ack);
            if (
              wasConnected &&
              b.reset !== true &&
              b.entryId &&
              b.entryId === r.snapshot?.active?.id
            ) {
              r.player = telemetry(b.player);
              const age = b.sampleAgeMs,
                rtt = b.screenRttMs;
              r.playerTiming =
                r.player?.ready &&
                typeof age === "number" &&
                Number.isFinite(age) &&
                age >= 0 &&
                age <= 350 &&
                typeof rtt === "number" &&
                Number.isFinite(rtt) &&
                rtt >= 0 &&
                rtt <= 350 &&
                Number.isSafeInteger(b.ack) &&
                b.ack >= 0 &&
                b.ack <= r.accepted
                  ? { at: now, sampleAgeMs: age, screenRttMs: rtt, ack: b.ack }
                  : null;
              if (b.ended === true) r.ended = b.entryId;
              else if (r.player?.playing) r.ended = null;
            }
          } else fail(403, "Ação não autorizada para este dispositivo.");
        }
        if ((await store.setJSON(key, r, { onlyIfMatch: item.etag })).modified)
          return json(
            b.action === "close"
              ? { closed: true }
              : view(r, responseRole, now),
          );
      }
      return json({ error: "Sincronização ocupada. Tente novamente." }, 503);
    } catch (e) {
      return e instanceof BadRequest
        ? json({ error: e.message }, e.status)
        : json({ error: "Sincronização da TV indisponível." }, 503);
    }
  };
}
