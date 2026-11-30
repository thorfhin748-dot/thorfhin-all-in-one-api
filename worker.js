const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, x-api-key"
};

export default {
  async fetch(request, env) {
    if (request.method === "OPTIONS") {
      return new Response(null, { status: 204, headers: CORS });
    }
    if (request.method !== "POST") {
      return new Response("POST only", { status: 405, headers: CORS });
    }

    
    try {
      const body = await request.json();
      const action = body.action || "chat";

      // 1. Speech / Read Aloud (TTS) via Workers AI binding `env.AI`
      if (action === "speak") {
        if (!env.AI) return jsonErr("Bind Workers AI as `AI` in Worker Settings.", 500);
        const audioOut = await env.AI.run("@cf/deepgram/aura-1", {
          text: String(body.text || "").slice(0, 1200)
        });
        const buf = audioOut instanceof ArrayBuffer ? audioOut : await new Response(audioOut).arrayBuffer();
        return new Response(buf, {
          headers: { ...CORS, "Content-Type": "audio/mpeg" }
        });
      }

      // 2. Image Generation (uses your existing image worker or Workers AI fallback)
      if (action === "image") {
        const res = await fetch("https://thorfhin-image-api.thorfhin748.workers.dev/", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "x-api-key": env.IMAGE_API_KEY || "thorfhin-img-94821"
          },
          body: JSON.stringify({ prompt: body.prompt || "" })
        });
        const imgBuf = await res.arrayBuffer();
        return new Response(imgBuf, {
          status: res.status,
          headers: { ...CORS, "Content-Type": res.headers.get("Content-Type") || "image/png" }
        });
      }

      // 3. Chat + Picture Analysis (Vision) via Gemini API using secret `env.GEMINI_API_KEY`
      if (!env.GEMINI_API_KEY) {
        return jsonErr("Add secret `GEMINI_API_KEY` in Worker Settings -> Variables.", 500);
      }
      const model = body.model || "gemini-3.5-flash-lite";
      const geminiRes = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(env.GEMINI_API_KEY)}`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ contents: body.history || [] })
        }
      );
      const data = await geminiRes.json();
      return new Response(JSON.stringify(data), {
        status: geminiRes.status,
        headers: { ...CORS, "Content-Type": "application/json" }
      });
    } catch (err) {
      return jsonErr(err.message || "Worker error", 500);
    }
  }
};

function jsonErr(message, status = 400) {
  return new Response(JSON.stringify({ error: { message } }), {
    status,
    headers: { ...CORS, "Content-Type": "application/json" }
  });
}
