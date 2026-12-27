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
function defaultServerUrl() {
  if (Platform.OS === "web" && typeof window !== "undefined" &&
      ["localhost", "127.0.0.1"].includes(window.location.hostname) &&
      new URLSearchParams(window.location.search).get("mode") === "wokwi") {
    return "http://127.0.0.1:3001";
  }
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

export type AuditEvent = {
  id: number;
  time: string;
  type: string;
  message: string;
  detail: { source?: string; object?: string; result?: string };
};

export function useParking() {
  const url = defaultServerUrl();
  const [admin, setAdmin] = useState(false);
  const [events, setEvents] = useState<AuditEvent[] | null>(null);
  const [state, setState] = useState<ParkingState | null>(null);
  const [connection, setConnection] = useState<
    "connecting" | "live" | "offline"
  >("connecting");
  const [error, setError] = useState("");
  const socketRef = useRef<WebSocket | null>(null);

  // Le Fog envoie soit une erreur, soit tout le parking.
  function readMessage(text: string) {
    try {
      const message = JSON.parse(text);
      if (message.type === "error") {
        console.info("Fog", message.error);
        setError(message.error);
      }
      if (message.type === "admin") setAdmin(true);
      if (message.type === "audit") setEvents(message.events);
      if (message.type === "snapshot") {
        setState(message);
        setConnection("live");
      }
    } catch {
      setError("Message du Fog illisible");
    }
  }

  // Ouvrir le WebSocket et réessayer après une coupure.
  useEffect(() => {
    const address = url.replace(/^http/, "ws") + "/ws";
    let socket: WebSocket;
    let retry: ReturnType<typeof setTimeout>;
    let stopped = false;

    function reconnect() {
      if (stopped) return;
      console.info("Coupure WebSocket");
      setAdmin(false);
      setEvents([]);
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
      socket.onopen = () => console.info("Connexion WebSocket");
      socket.onclose = reconnect;
      socket.onerror = () => socket.close();
      socket.onmessage = (event) => {
        if (!stopped) readMessage(event.data);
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
  function send(data: Record<string, string>) {
    const socket = socketRef.current;
    if (socket?.readyState !== WebSocket.OPEN) {
      setError("Connexion au Fog indisponible");
      return;
    }
    setError("");
    if (data.type === "audit") setEvents(null);
    socket.send(JSON.stringify(data));
    if (data.type === "logout") {
      setAdmin(false);
      setEvents([]);
    }
  }

  return {
    state,
    connection,
    error,
    admin,
    events,
    send,
    clearError: () => setError(""),
  };
}
