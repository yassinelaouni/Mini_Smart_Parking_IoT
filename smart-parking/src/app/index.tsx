import { Link } from "expo-router";
import { useState } from "react";
import {
    ActivityIndicator,
    Modal,
    Pressable,
    ScrollView,
    StyleSheet,
    Text,
    TextInput,
    View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { defaultServerUrl, useParking } from "../hooks/use-parking";

type ActionProps = {
  label: string;
  onPress: () => void;
  disabled?: boolean;
  secondary?: boolean;
};
function Action({ label, onPress, disabled, secondary }: ActionProps) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled: !!disabled }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [
        s.button,
        secondary && s.secondary,
        disabled && s.disabled,
        pressed && { opacity: 0.75 },
      ]}
    >
      <Text style={[s.buttonText, secondary && s.secondaryText]}>{label}</Text>
    </Pressable>
  );
}
export default function Dashboard() {
  const [url, setUrl] = useState(defaultServerUrl);
  const [apiKey, setApiKey] = useState("");
  const [draft, setDraft] = useState(url);
  const [draftKey, setDraftKey] = useState("");
  const [settings, setSettings] = useState(false);
  const [configError, setConfigError] = useState("");
  const [query, setQuery] = useState("");
  const { state, connection, error, busy, send } = useParking(url, apiKey);
  const connected = connection === "live";
  const ready = connected && !!state?.mqtt;
  const pending = busy || !!state?.pending?.length;
  const canOpen =
    ready && state?.access.online &&  !pending;
  const status = !connected
    ? "Connexion interrompue"
    : !state?.mqtt
      ? "Broker déconnecté"
      : state.summary.horsLigne
        ? "Capteur hors ligne"
        : state.summary.full
          ? "Parking complet"
          : "Places disponibles";
  function saveSettings() {
    try {
      const parsed = new URL(draft.trim());
      if (
        !["http:", "https:"].includes(parsed.protocol) ||
        parsed.username ||
        parsed.password ||
        parsed.search ||
        parsed.hash ||
        !["", "/"].includes(parsed.pathname)
      )
        throw new Error();
      setUrl(parsed.origin);
      setApiKey(draftKey.trim());
      setSettings(false);
      setConfigError("");
    } catch {
      setConfigError("Saisis une adresse comme http://192.168.1.10:3000");
    }
  }
  return (
    <SafeAreaView style={s.safe}>
      <ScrollView
        contentContainerStyle={s.page}
        keyboardShouldPersistTaps="handled"
      >
        <View style={s.header}>
          <View>
            <Text style={s.eyebrow}>GROUPE 17 · CAMPUS FSTE</Text>
            <Text style={s.title}>Mini-Smart Parking</Text>
          </View>
          <Pressable
            accessibilityRole="button"
            onPress={() => {
              setDraft(url);
              setDraftKey(apiKey);
              setSettings(true);
            }}
            style={s.settings}
          >
            <Text style={s.settingsText}>Réseau</Text>
          </Pressable>
        </View>
        <View style={s.connection}>
          <View
            style={[
              s.dot,
              { backgroundColor: connected ? "#168568" : "#D6841B" },
            ]}
          />
          <Text style={s.muted}>
            {connection === "live"
              ? "En direct · WebSocket"
              : connection === "connecting"
                ? "Connexion au Fog…"
                : "Hors connexion"}
          </Text>
          <Text style={s.mode}>
            {state?.mode === "simulation"
              ? "DÉMO MQTT"
              : state
                ? "ESP32"
                : "FOG LOCAL"}
          </Text>
        </View>
        <View style={s.hero}>
          <Text style={s.heroLabel}>ÉTAT DU PARKING</Text>
          <Text style={s.heroTitle}>{status}</Text>
          <Text style={s.heroSubtitle}>
            {state
              ? `${state.summary.libres} libre(s) · ${state.summary.occupees} occupée(s) · ${state.summary.horsLigne} hors ligne`
              : "Démarre le Fog puis configure son adresse réseau."}
          </Text>
          <View style={s.lcd}>
            <Text style={s.lcdText}>
              LCD 1602 ·{" "}
              {state?.summary.full
                ? "COMPLET"
                : state?.summary.available
                  ? `${state.summary.libres}/2 PLACES LIBRES`
                  : "INDISPONIBLE"}
            </Text>
          </View>
        </View>
        {!!error && (
          <View accessibilityRole="alert" style={s.error}>
            <Text style={s.errorText}>{error}</Text>
          </View>
        )}
        {!state && connection === "connecting" && (
          <ActivityIndicator color="#0066FF" />
        )}
        <View style={s.stats}>
          {[
            ["Total", state?.summary.total],
            ["Libres", state?.summary.libres],
            ["Occupées", state?.summary.occupees],
          ].map(([label, value]) => (
            <View style={s.stat} key={String(label)}>
              <Text style={s.statNumber}>{value ?? "—"}</Text>
              <Text style={s.muted}>{label}</Text>
            </View>
          ))}
        </View>
        <View style={s.sectionHead}>
          <Text style={s.sectionTitle}>Les deux emplacements</Text>
          <Text style={s.small}>DISTANCES EN CM</Text>
        </View>
        <TextInput
          accessibilityLabel="Rechercher une place"
          placeholder="Rechercher P17-1 ou P17-2"
          placeholderTextColor="#8391A4"
          value={query}
          onChangeText={setQuery}
          style={s.input}
          autoCapitalize="characters"
          autoCorrect={false}
        />
        {state?.spots
          .filter((spot) =>
            spot.id.toLowerCase().includes(query.trim().toLowerCase()),
          )
          .map((spot) => {
            const color =
              spot.etat === "LIBRE"
                ? "#168568"
                : spot.etat === "OCCUPEE"
                  ? "#BC4050"
                  : "#7A8698";
            return (
              <View
                key={spot.id}
                style={[s.card, !connected && { opacity: 0.5 }]}
              >
                <View style={s.spotLine}>
                  <View style={[s.parkingIcon, { borderColor: color }]}>
                    <Text style={[s.parkingLetter, { color }]}>P</Text>
                  </View>
                  <View style={s.grow}>
                    <Text style={s.spotName}>{spot.id}</Text>
                    <Text style={s.muted}>
                      {spot.distance === null
                        ? "Mesure indisponible"
                        : `Distance mesurée : ${spot.distance} cm`}
                    </Text>
                  </View>
                  <Text
                    style={[s.badge, { color, backgroundColor: color + "12" }]}
                  >
                    {spot.state}
                  </Text>
                </View>
                <Text style={s.small}>
                  LED{" "}
                  {spot.etat === "LIBRE"
                    ? "VERTE"
                    : spot.etat === "OCCUPEE"
                      ? "ROUGE"
                      : "ROUGE CLIGNOTANTE"}{" "}
                  ·{" "}
                  {spot.maj
                    ? `Dernière mesure ${new Date(spot.maj).toLocaleTimeString()}`
                    : "En attente du capteur"}
                </Text>
              </View>
            );
          })}
        {!!state &&
          !state.spots.some((spot) =>
            spot.id.toLowerCase().includes(query.trim().toLowerCase()),
          ) && (
            <Text style={s.muted}>
              Aucune place ne correspond à cette recherche.
            </Text>
          )}
        <View style={s.sectionHead}>
          <Text style={s.sectionTitle}>Contrôle d’accès</Text>
          <Text style={s.small}>SERVO · BARRIÈRE</Text>
        </View>
        <View style={s.card}>
          <View style={s.sectionHead}>
            <Text style={s.spotName}>
              Barrière{" "}
              {state?.access.barrier === "OPEN"
                ? "ouverte"
                : state?.access.barrier === "CLOSED"
                  ? "fermée"
                  : "inconnue"}
            </Text>
            <Text
              style={[
                s.small,
                { color: state?.access.online && ready ? "#168568" : "#BC4050" },
              ]}
            >
              {state?.access.online && ready ? "NŒUD EN LIGNE" : "HORS LIGNE"}
            </Text>
          </View>
          <Text style={s.muted}>
            {pending
              ? "Commande envoyée · attente de confirmation…"
              : "Commande manuelle de la barrière."}
          </Text>
          <View style={s.actionRow}>
            <Action
              label="Ouvrir la barrière"
              disabled={!canOpen}
              onPress={() => {
                void send("/api/barrier", { action: "OPEN" });
              }}
            />
            <Action
              label="Fermer"
              secondary
              disabled={!ready || !state?.access.online || pending}
              onPress={() => {
                void send("/api/barrier", { action: "CLOSE" });
              }}
            />
          </View>
        </View>
        <Link href="./tp0" style={s.oldLink}>
          Ouvrir le TP0 initial
        </Link>
      </ScrollView>
      <Modal
        visible={settings}
        animationType="slide"
        onRequestClose={() => setSettings(false)}
      >
        <SafeAreaView style={s.safe}>
          <ScrollView
            contentContainerStyle={s.page}
            keyboardShouldPersistTaps="handled"
          >
            <Text style={s.title}>Connexion au Fog</Text>
            <Text style={s.muted}>
              Sur téléphone, utilise l’adresse IP Wi-Fi du PC qui exécute le serveur. Le PC et le téléphone doivent être sur le même réseau.
            </Text>
            <Text style={s.spotName}>Adresse du serveur</Text>
            <TextInput
              accessibilityLabel="Adresse du serveur Fog"
              autoCapitalize="none"
              autoCorrect={false}
              keyboardType="url"
              value={draft}
              onChangeText={setDraft}
              style={s.input}
            />
            <Text style={s.spotName}>Clé API (si configurée)</Text>
            <TextInput
              accessibilityLabel="Clé API"
              secureTextEntry
              autoCapitalize="none"
              autoCorrect={false}
              value={draftKey}
              onChangeText={setDraftKey}
              style={s.input}
            />
            {!!configError && <Text style={s.errorText}>{configError}</Text>}
            <Action label="Connecter" onPress={saveSettings} />
            <Action
              label="Annuler"
              secondary
              onPress={() => setSettings(false)}
            />
          </ScrollView>
        </SafeAreaView>
      </Modal>
    </SafeAreaView>
  );
}
const s = StyleSheet.create({
  safe: { flex: 1, backgroundColor: "#F4F7FB" },
  page: {
    padding: 20,
    gap: 14,
    width: "100%",
    maxWidth: 760,
    alignSelf: "center",
    paddingBottom: 36,
  },
  header: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    gap: 8,
    flexWrap: "wrap",
  },
  eyebrow: {
    color: "#53748E",
    fontSize: 10,
    fontWeight: "700",
    letterSpacing: 1.7,
    marginBottom: 6,
  },
  title: { fontSize: 25, fontWeight: "800", color: "#102C44" },
  settings: {
    borderColor: "#D6DFE9",
    borderWidth: 1,
    borderRadius: 10,
    padding: 10,
  },
  settingsText: { color: "#275375", fontWeight: "600" },
  connection: {
    flexDirection: "row",
    gap: 7,
    alignItems: "center",
    flexWrap: "wrap",
  },
  dot: { height: 7, width: 7, borderRadius: 4 },
  muted: { color: "#6B7C8E", fontSize: 12, lineHeight: 19 },
  mode: {
    marginLeft: "auto",
    fontSize: 9,
    fontWeight: "800",
    color: "#286A95",
    backgroundColor: "#E5EFF8",
    padding: 6,
    borderRadius: 5,
  },
  hero: { backgroundColor: "#102C44", borderRadius: 20, padding: 22, gap: 10 },
  heroLabel: {
    color: "#8CB4D1",
    fontSize: 10,
    letterSpacing: 2,
    fontWeight: "700",
  },
  heroTitle: { color: "#FFFFFF", fontSize: 28, fontWeight: "700" },
  heroSubtitle: { color: "#B5CADA", fontSize: 13 },
  lcd: {
    backgroundColor: "#1B4056",
    borderRadius: 10,
    padding: 12,
    gap: 5,
    marginTop: 4,
  },
  lcdText: { color: "#B5F5C9", fontFamily: "monospace", fontSize: 13 },
  lcdHint: { color: "#93B5C9", fontSize: 10 },
  stats: { flexDirection: "row", gap: 10 },
  stat: {
    backgroundColor: "#FFFFFF",
    padding: 16,
    borderRadius: 14,
    flex: 1,
    borderWidth: 1,
    borderColor: "#E5EBF2",
    gap: 4,
  },
  statNumber: { fontSize: 26, fontWeight: "700", color: "#102C44" },
  sectionHead: {
    flexDirection: "row",
    justifyContent: "space-between",
    gap: 8,
    alignItems: "center",
    flexWrap: "wrap",
  },
  sectionTitle: {
    color: "#102C44",
    fontSize: 17,
    fontWeight: "700",
    marginTop: 6,
  },
  small: { color: "#8391A4", fontSize: 9, lineHeight: 15, letterSpacing: 0.3 },
  input: {
    backgroundColor: "#FFFFFF",
    padding: 13,
    borderWidth: 1,
    borderColor: "#DDE5EE",
    borderRadius: 10,
    color: "#102C44",
    fontSize: 14,
  },
  card: {
    padding: 16,
    backgroundColor: "#FFFFFF",
    borderRadius: 16,
    borderWidth: 1,
    borderColor: "#E5EBF2",
    gap: 12,
  },
  spotLine: {
    flexDirection: "row",
    gap: 12,
    alignItems: "center",
    flexWrap: "wrap",
  },
  parkingIcon: {
    width: 42,
    height: 46,
    borderRadius: 8,
    borderWidth: 2,
    alignItems: "center",
    justifyContent: "center",
  },
  parkingLetter: { fontSize: 24, fontWeight: "700" },
  grow: { flex: 1, minWidth: 110, gap: 3 },
  spotName: { fontWeight: "700", fontSize: 15, color: "#102C44" },
  badge: { fontSize: 11, fontWeight: "600", padding: 7, borderRadius: 6 },
  simActions: { flexDirection: "row", gap: 8, flexWrap: "wrap" },
  chip: {
    borderRadius: 7,
    padding: 9,
    backgroundColor: "#F4F7FB",
    borderWidth: 1,
    borderColor: "#E5EBF2",
  },
  chipActive: { borderColor: "#7A9CB6" },
  chipText: { color: "#48657D", fontSize: 11 },
  actionRow: { flexDirection: "row", gap: 10, flexWrap: "wrap" },
  button: {
    flexGrow: 1,
    minWidth: 110,
    backgroundColor: "#0066FF",
    borderRadius: 10,
    padding: 13,
    alignItems: "center",
  },
  buttonText: { color: "#FFFFFF", fontSize: 13, fontWeight: "700" },
  secondary: {
    backgroundColor: "#F6F9FD",
    borderColor: "#D6E3F0",
    borderWidth: 1,
  },
  secondaryText: { color: "#285D86" },
  disabled: { opacity: 0.35 },
  error: { backgroundColor: "#FCECEF", padding: 12, borderRadius: 10 },
  errorText: { color: "#A1283D", fontSize: 13, lineHeight: 20 },
  oldLink: { color: "#507590", textAlign: "center", fontSize: 12, padding: 8 },
});
