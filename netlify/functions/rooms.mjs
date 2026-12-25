import { getStore, getDeployStore } from "@netlify/blobs";
import { createRoomHandler } from "../../server/room-service.mjs";
export default async function rooms(request, context) {
  try {
    const production =
      (context?.deploy?.context ?? process.env.CONTEXT) === "production";
    const options = { name: "karaoke-rooms-v1", consistency: "strong" };
    // Preview rooms must never mutate production rooms.
    const store = production ? getStore(options) : getDeployStore(options);
    return await createRoomHandler({ store })(request);
  } catch {
    return new Response(
      JSON.stringify({ error: "Armazenamento da sala indisponível." }),
      {
        status: 503,
        headers: {
          "content-type": "application/json",
          "cache-control": "no-store",
        },
      },
    );
  }
}
