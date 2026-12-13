import Constants from "expo-constants";
import { useEffect, useRef, useState } from "react";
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
      // Adresse locale par défaut.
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
  const socketRef = useRef<WebSocket | null>(null);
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
        socketRef.current = socket;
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
          if (parking.type === "error") {
            setError(parking.error);
            return;
          }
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

  // Le bouton envoie une action. Seul le retour MQTT actualise la position.
  function sendBarrierCommand(action: "OPEN" | "CLOSE") {
    const socket = socketRef.current;
    if (socket?.readyState !== WebSocket.OPEN) {
      setError("Connexion au Fog indisponible");
      return;
    }
    setError("");
    socket.send(JSON.stringify({ action }));
  }

  return { state, connection, error, sendBarrierCommand };
}
