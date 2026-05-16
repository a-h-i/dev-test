import Pusher from "pusher";

let _server: Pusher | null = null;

export const pusherServer: Pusher = new Proxy({} as Pusher, {
  get(_t, prop) {
    if (!_server) {
      const { PUSHER_APP_ID, PUSHER_KEY, PUSHER_SECRET, PUSHER_CLUSTER } = process.env;
      if (!PUSHER_APP_ID || !PUSHER_KEY || !PUSHER_SECRET || !PUSHER_CLUSTER) {
        throw new Error("Pusher server env vars are not all set");
      }
      _server = new Pusher({
        appId:   PUSHER_APP_ID,
        key:     PUSHER_KEY,
        secret:  PUSHER_SECRET,
        cluster: PUSHER_CLUSTER,
        useTLS:  true,
      });
    }
    return Reflect.get(_server, prop);
  },
});