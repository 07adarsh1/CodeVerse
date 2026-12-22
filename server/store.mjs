import {
  randomUUID,
  randomBytes,
  createHash,
  createCipheriv,
  createDecipheriv,
} from "node:crypto";
import { RequestError } from "../ai-evidence.mjs";
export const digest = (value) =>
  createHash("sha256").update(value).digest("base64url");
export const random = () => randomBytes(32).toString("base64url");

export function database(env) {
  // Keep each provider's endpoint and credential together.
  const managed = env.KV_REST_API_URL || env.KV_REST_API_TOKEN;
  const url = new URL(
    managed ? env.KV_REST_API_URL : env.UPSTASH_REDIS_REST_URL,
  );
  const token = managed ? env.KV_REST_API_TOKEN : env.UPSTASH_REDIS_REST_TOKEN;
  if (
    url.protocol !== "https:" ||
    !url.hostname.endsWith(".upstash.io") ||
    !token
  )
    throw Error();
  return async (...args) => {
    const r = await fetch(url.origin, {
      method: "POST",
      redirect: "error",
      headers: {
        authorization: "Bearer " + token,
        "content-type": "application/json",
      },
      body: JSON.stringify(args),
      signal: AbortSignal.timeout(5000),
    });
    if (!r.ok) throw Error();
    const { result, error } = await r.json();
    if (error || result === undefined) throw Error();
    return result;
  };
}

// Redis holds ciphertext only. Bind each value to its opaque record identifier.
export function vault(db, hex) {
  if (!/^[a-f0-9]{64}$/i.test(hex)) throw Error();
  const key = Buffer.from(hex, "hex");
  return {
    async put(id, value, ttl) {
      const nonce = randomBytes(12);
      const cipher = createCipheriv("aes-256-gcm", key, nonce);
      cipher.setAAD(Buffer.from(id));
      const bytes = Buffer.concat([
        nonce,
        cipher.update(JSON.stringify(value)),
        cipher.final(),
        cipher.getAuthTag(),
      ]);
      if ((await db("SET", id, bytes.toString("base64"), "EX", ttl)) !== "OK")
        throw Error();
    },
    async read(id, once = false) {
      const value = await db(once ? "GETDEL" : "GET", id);
      if (!value) return null;
      const bytes = Buffer.from(value, "base64");
      const cipher = createDecipheriv(
        "aes-256-gcm",
        key,
        bytes.subarray(0, 12),
      );
      cipher.setAAD(Buffer.from(id));
      cipher.setAuthTag(bytes.subarray(-16));
      return JSON.parse(
        Buffer.concat([
          cipher.update(bytes.subarray(12, -16)),
          cipher.final(),
        ]).toString(),
      );
    },
  };
}

export async function throttle(db, id, max) {
  const key = "cv:minute:" + id + ":" + Math.floor(Date.now() / 60000);
  const count = await db(
    "EVAL",
    "local n=redis.call('INCR',KEYS[1]); redis.call('EXPIRE',KEYS[1],120); return n",
    1,
    key,
  );
  if (!Number.isInteger(count) || count > max)
    throw new RequestError(429, "Too many requests. Retry in one minute.", 60);
}

// One atomic reservation for all instances. Expiring leases recover crashed streams.
const reserve = `
local wait=redis.call('TTL',KEYS[4])
if wait>0 then return -wait end
for i=1,3 do
 if tonumber(redis.call('GET',KEYS[i]) or 0)+tonumber(ARGV[i])>tonumber(ARGV[i+3]) then return 0 end
end
for i=1,3 do
 redis.call('INCRBY',KEYS[i],ARGV[i])
 redis.call('EXPIRE',KEYS[i],172800)
end
return 1`;
const acquire = `
redis.call('ZREMRANGEBYSCORE',KEYS[1],'-inf',ARGV[1])
if redis.call('ZCARD',KEYS[1])>=tonumber(ARGV[2]) then return 0 end
redis.call('ZADD',KEYS[1],tonumber(ARGV[1])+90000,ARGV[3])
redis.call('EXPIRE',KEYS[1],100)
return 1`;
export function sharedLimits(db, config, id) {
  const day = Math.floor(Date.now() / 86400000);
  const prefix = "cv:{ai}:" + day + ":";
  const keys = [
    prefix + id,
    prefix + "requests",
    prefix + "tokens",
    "cv:{ai}:wait",
  ];
  return {
    async remaining() {
      const [user, total] = await db("MGET", ...keys.slice(0, 2));
      return Math.max(
        0,
        Math.min(config.daily - Number(user), config.global - Number(total)),
      );
    },
    async acquire() {
      const lease = randomUUID(),
        key = "cv:{ai}:active";
      if (
        (await db(
          "EVAL",
          acquire,
          1,
          key,
          Date.now(),
          config.concurrent,
          lease,
        )) !== 1
      )
        throw new RequestError(429, "Assistant busy.", 5);
      return () => db("ZREM", key, lease).catch(() => {});
    },
    async reserve(_, input) {
      const ok = await db(
        "EVAL",
        reserve,
        4,
        ...keys,
        1,
        1,
        input + config.output,
        config.daily,
        config.global,
        config.tokens,
      );
      if (ok !== 1)
        throw new RequestError(
          429,
          ok < 0 ? "Groq quota exhausted." : "Daily AI budget exhausted.",
          ok < 0
            ? -ok
            : Math.max(
                1,
                Math.ceil(((day + 1) * 86400000 - Date.now()) / 1000),
              ),
        );
    },
    cooldown: (seconds) => db("SET", keys[3], 1, "EX", seconds),
  };
}
