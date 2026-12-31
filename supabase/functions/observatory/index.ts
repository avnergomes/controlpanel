import { createHandler } from "./handler.js";

const url = Deno.env.get("SUPABASE_URL")!;
const secretKeys = JSON.parse(Deno.env.get("SUPABASE_SECRET_KEYS") || "{}");
const key: string = secretKeys.default || Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;

async function rpc(name: string, args: unknown) {
  const response = await fetch(`${url}/rest/v1/rpc/${name}`, {
    method: "POST",
    headers: {
      apikey: key,
      "Content-Type": "application/json",
      // As chaves novas (sb_secret_) não são JWT e só valem no cabeçalho apikey.
      ...(key.startsWith("sb_") ? {} : { Authorization: `Bearer ${key}` }),
    },
    body: JSON.stringify(args),
  });
  if (!response.ok) throw new Error(`${name}: ${response.status} ${await response.text()}`);
  return response.json();
}

Deno.serve(createHandler(rpc));
