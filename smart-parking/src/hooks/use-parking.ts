import Constants from "expo-constants";
import { useEffect, useState } from "react";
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
  commandPending: boolean;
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

export function useParking(url: string) {
  const [state, setState] = useState<ParkingState | null>(null);
  const [connection, setConnection] = useState<
    "connecting" | "live" | "offline"
  >("connecting");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  // 1. Le Fog envoie tout le parking à chaque mise à jour.
  useEffect(() => {
    const address = url.replace(/^http/, "ws") + "/ws";
    let socket: WebSocket;
    let retry: ReturnType<typeof setTimeout>;
    let stopped = false;

    function reconnect() {
      if (stopped) return;
      setConnection("offline");
      setState(null);
      retry = setTimeout(connect, 2000);
    }

    function connect() {
      try {
        socket = new WebSocket(address);
      } catch {
        reconnect();
        return;
      }
      socket.onclose = reconnect;
      socket.onerror = () => socket.close();
      socket.onmessage = (event) => {
        if (stopped) return;
        try {
          const parking = JSON.parse(event.data);
          if (parking.type !== "snapshot") return;
          setState(parking);
          setConnection("live");
        } catch {
          // Attendre le prochain message si le JSON est invalide.
        }
      };
    }

    connect();
    return () => {
      stopped = true;
      clearTimeout(retry);
      socket?.close();
    };
  }, [url]);

  // 2. Le bouton commande la barrière. L'état réel revient par WebSocket.
  async function sendBarrierCommand(action: "OPEN" | "CLOSE") {
    setBusy(true);
    setError("");
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 5000);
    try {
      const response = await fetch(url + "/api/barrier", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action }),
        signal: controller.signal,
      });
      if (!response.ok) {
        const data = await response.json();
        setError(data.error || "Commande refusée");
      }
    } catch {
      setError("Commande impossible. Vérifie la connexion au Fog.");
    } finally {
      clearTimeout(timer);
      setBusy(false);
    }
  }

  return { state, connection, error, busy: busy || !!state?.commandPending, sendBarrierCommand };
}
