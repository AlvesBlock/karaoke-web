import { getStore, getDeployStore } from "@netlify/blobs";
import { createRemoteStageHandler } from "../../server/remote-stage.mjs";
export default async function remoteStage(request, context) {
  try {
    const production =
      (context?.deploy?.context ?? process.env.CONTEXT) === "production";
    const options = { name: "karaoke-remote-stage-v1", consistency: "strong" };
    const store = production ? getStore(options) : getDeployStore(options);
    return await createRemoteStageHandler({ store })(request);
  } catch {
    return new Response(
      JSON.stringify({ error: "Armazenamento da TV indisponível." }),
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
