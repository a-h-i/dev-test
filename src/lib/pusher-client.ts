"use client";
import Pusher from "pusher-js";

let _client: Pusher | null = null;

export function getPusherClient(): Pusher {
  if (_client) return _client;
  const key     = process.env.NEXT_PUBLIC_PUSHER_KEY;
  const cluster = process.env.NEXT_PUBLIC_PUSHER_CLUSTER;
  if (!key || !cluster) throw new Error("NEXT_PUBLIC_PUSHER_* env vars are not set");
  _client = new Pusher(key, {
    cluster,
    forceTLS:     true,
    authEndpoint: "/api/pusher/auth",
  });
  return _client;
}
