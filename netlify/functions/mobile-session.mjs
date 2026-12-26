import { getStore, getDeployStore } from "@netlify/blobs";
import { createMobileHandler } from "../../server/mobile-session.mjs";
export default async function mobile(request, context) {
  try {
    const options = { name: "karaoke-mobile-v1", consistency: "strong" };
    const production =
      (context?.deploy?.context ?? process.env.CONTEXT) === "production";
    return await createMobileHandler({
      store: production ? getStore(options) : getDeployStore(options),
    })(request);
  } catch {
    return Response.json(
      { error: "Armazenamento mobile indisponível." },
      { status: 503, headers: { "cache-control": "no-store" } },
    );
  }
}
