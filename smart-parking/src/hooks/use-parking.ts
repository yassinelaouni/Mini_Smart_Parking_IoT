import Constants from "expo-constants";
import { useCallback, useEffect, useState } from "react";
import { Platform } from "react-native";

export type Spot = {
  id: string;
  etat: "LIBRE" | "OCCUPEE" | "HORS_LIGNE";
  state: string;
  distance: number | null;
  maj: string | null;
};
export type ParkingState = {
  type: "snapshot";
  mode: "simulation" | "materiel";
  mqtt: boolean;
  spots: Spot[];
  summary: {
    total: number;
    libres: number;
    occupees: number;
    horsLigne: number;
    full: boolean;
    available: boolean;
  };
  access: {
    online: boolean;
    barrier: "OPEN" | "CLOSED" | "INCONNUE";
    lastSeen: string | null;
  };
  pending: { id: string; action: string }[];
};
export function defaultServerUrl() {
  if (process.env.EXPO_PUBLIC_API_URL) return process.env.EXPO_PUBLIC_API_URL;
  if (Platform.OS === "web" && typeof window !== "undefined")
    return `http://${window.location.hostname}:3000`;
  const hostUri = Constants.expoConfig?.hostUri;
  if (hostUri) {
    try {
      return `http://${new URL(`http://${hostUri}`).hostname}:3000`;
    } catch {
      /* use editable fallback */
    }
  }
  return "http://localhost:3000";
}
async function request(url: string, key: string, path: string, body?: object) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 5000);
  try {
    const response = await fetch(url + path, {
      method: body ? "POST" : "GET",
      signal: controller.signal,
      headers: { "Content-Type": "application/json", "x-api-key": key },
      body: body ? JSON.stringify(body) : undefined,
    });
    const data = await response.json();
    if (!response.ok)
      throw new Error(data.error || `Erreur HTTP ${response.status}`);
    return data;
  } finally {
    clearTimeout(timer);
  }
}
export function useParking(url: string, key: string) {
  const [state, setState] = useState<ParkingState | null>(null);
  const [connection, setConnection] = useState<
    "connecting" | "live" | "offline"
  >("connecting");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    let active = true;
    let socket: WebSocket | null = null;
    let retry: ReturnType<typeof setTimeout> | undefined;
    const reset = setTimeout(() => {
      if (active) {
        setState(null);
        setConnection("connecting");
        setError("");
      }
    }, 0);

    function connect() {
      if (!active) return;
      try {
        socket = new WebSocket(
          `${url.replace(/^http/, "ws")}/ws?token=${encodeURIComponent(key)}`,
        );
        socket.onopen = () => {
          if (active) setConnection("live");
        };
        socket.onmessage = (event) => {
          if (!active) return;
          try {
            const data = JSON.parse(event.data);
            if (data.type === "snapshot") {
              setState(data);
              setConnection("live");
              setError("");
            }
          } catch {
            /* malformed snapshots are ignored */
          }
        };
        socket.onerror = () => socket?.close();
        socket.onclose = () => {
          if (active) {
            setConnection("offline");
            setError("Connexion WebSocket interrompue");
            retry = setTimeout(connect, 2000);
          }
        };
      } catch {
        if (active) {
          setConnection("offline");
          setError("Serveur inaccessible");
          retry = setTimeout(connect, 2000);
        }
      }
    }

    connect();
    return () => {
      active = false;
      clearTimeout(reset);
      clearTimeout(retry);
      socket?.close();
    };
  }, [url, key]);
  const send = useCallback(
    async (path: string, body: object) => {
      setBusy(true);
      setError("");
      try {
        await request(url, key, path, body);
      } catch (err) {
        setError(err instanceof Error ? err.message : "Commande impossible");
      } finally {
        setBusy(false);
      }
    },
    [url, key],
  );
  return { state, connection, error, busy, send };
}
