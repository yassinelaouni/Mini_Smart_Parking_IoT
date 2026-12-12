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
import { defaultServerUrl, type Spot, useParking } from "../hooks/use-parking";

const colors = {
  ink: "#17212B",
  muted: "#64727F",
  line: "#E1E7E9",
  green: "#148653",
  greenSoft: "#EAF7EF",
  red: "#D4454C",
  redSoft: "#FDEFF0",
  surface: "#FFFFFF",
  background: "#F8FAF9",
};

function PlaceCard({ spot, number }: { spot?: Spot; number: number }) {
  const free = spot?.etat === "LIBRE";
  const occupied = spot?.etat === "OCCUPEE";
  const tone = free ? colors.green : occupied ? colors.red : colors.muted;
  return (
    <View style={s.placeCard}>
      <Text style={s.placeTitle}>Place {number}</Text>
      <View style={[s.carIcon, { backgroundColor: free ? colors.greenSoft : occupied ? colors.redSoft : colors.background }]}>
        <Text style={[s.carGlyph, { color: tone }]}>P</Text>
      </View>
      <Text style={[s.placeState, { color: tone }]}>
        {free ? "Libre" : occupied ? "Occupée" : "Hors ligne"}
      </Text>
      <Text style={s.placeId}>{spot?.id ?? `P17-${number}`}</Text>
    </View>
  );
}

export default function Dashboard() {
  const [url, setUrl] = useState(defaultServerUrl);
  const [apiKey, setApiKey] = useState("");
  const [draft, setDraft] = useState(url);
  const [draftKey, setDraftKey] = useState("");
  const [settings, setSettings] = useState(false);
  const [configError, setConfigError] = useState("");
  const { state, connection, error, busy, send } = useParking(url, apiKey);

  const live = connection === "live" && !!state?.mqtt;
  const accessOnline = live && !!state?.access.online;
  const canOpen = accessOnline && !busy;
  const total = state?.summary.total ?? 2;
  const free = state?.summary.libres ?? 0;
  const occupied = state?.summary.occupees ?? 0;
  const full = !!state?.summary.full;
  const unavailable = !live || !!state?.summary.horsLigne;
  const globalLabel = unavailable ? "Indisponible" : full ? "Complet" : "Places disponibles";
  const globalTone = unavailable ? colors.muted : full ? colors.red : colors.green;
  const barrier = state?.access.barrier === "OPEN"
    ? "Ouverte"
    : state?.access.barrier === "CLOSED"
      ? "Fermée"
      : "Inconnue";

  function openSettings() {
    setDraft(url);
    setDraftKey(apiKey);
    setConfigError("");
    setSettings(true);
  }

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
      ) throw new Error();
      setUrl(parsed.origin);
      setApiKey(draftKey.trim());
      setSettings(false);
      setConfigError("");
    } catch {
      setConfigError("Saisis une adresse comme http://192.168.21.20:3000");
    }
  }

  return (
    <SafeAreaView style={s.safe}>
      <ScrollView contentContainerStyle={s.page} keyboardShouldPersistTaps="handled">
        <View style={s.header}>
          <View style={s.logo}>
            <Text style={s.logoText}>P</Text>
          </View>
          <View style={s.headerText}>
            <Text style={s.title}>Smart Parking</Text>
            <Text style={s.subtitle}>Tableau de bord</Text>
          </View>
          <Pressable accessibilityRole="button" accessibilityLabel="Configurer le réseau" onPress={openSettings} style={s.networkButton}>
            <Text style={s.networkText}>Réseau</Text>
          </Pressable>
        </View>

        <View style={s.connection}>
          <View style={[s.connectionDot, { backgroundColor: live ? colors.green : colors.red }]} />
          <Text style={[s.connectionText, { color: live ? colors.green : colors.red }]}>
            {live
              ? `Connecté (${state?.mode === "simulation" ? "simulation" : "ESP32"})`
              : connection === "connecting"
                ? "Connexion au Fog…"
                : "Déconnecté"}
          </Text>
          {connection === "connecting" && <ActivityIndicator size="small" color={colors.green} />}
        </View>

        <View style={s.globalCard}>
          <Text style={s.cardEyebrow}>ÉTAT GLOBAL DU PARKING</Text>
          <Text style={[s.globalStatus, { color: globalTone }]}>{globalLabel}</Text>
          <View style={s.countRow}>
            <Text style={s.countNumber}>{state ? free : "—"}</Text>
            <Text style={s.countDivider}> / </Text>
            <Text style={s.countTotal}>{total}</Text>
          </View>
          <Text style={s.countCaption}>Places libres</Text>
          <View style={s.progressTrack}>
            <View style={[s.progressFill, { width: `${state ? (free / total) * 100 : 0}%`, backgroundColor: globalTone }]} />
          </View>
        </View>

        {!!error && (
          <View accessibilityRole="alert" style={s.errorBox}>
            <Text style={s.errorText}>{error}</Text>
          </View>
        )}

        <View style={s.placesRow}>
          <PlaceCard number={2} spot={state?.spots.find((item) => item.id === "P17-2")} />
          <PlaceCard number={1} spot={state?.spots.find((item) => item.id === "P17-1")} />
        </View>

        <Text style={s.sectionTitle}>Statistiques</Text>
        <View style={s.statsRow}>
          <View style={s.statCard}>
            <Text style={s.statLabel}>Places occupées</Text>
            <Text style={[s.statValue, { color: colors.red }]}>{state ? occupied : "—"}</Text>
          </View>
          <View style={s.statCard}>
            <Text style={s.statLabel}>Places libres</Text>
            <Text style={[s.statValue, { color: colors.green }]}>{state ? free : "—"}</Text>
          </View>
        </View>

        <View style={s.barrierCard}>
          <View style={s.barrierHeading}>
            <View>
              <Text style={s.barrierTitle}>Barrière</Text>
              <Text style={s.barrierState}>{barrier}</Text>
            </View>
            <Text style={s.barrierSymbol}>▣</Text>
          </View>
          <Pressable
            accessibilityRole="button"
            accessibilityState={{ disabled: !canOpen }}
            disabled={!canOpen}
            onPress={() => { void send("/api/barrier", { action: "OPEN" }); }}
            style={({ pressed }) => [s.openButton, !canOpen && s.buttonDisabled, pressed && s.buttonPressed]}
          >
            <Text style={s.openButtonText}>{busy ? "Commande en cours…" : "Ouvrir la barrière"}</Text>
            <Text style={s.openButtonIcon}>↗</Text>
          </Pressable>
          {!accessOnline && <Text style={s.barrierHint}>Nœud d’accès hors ligne</Text>}
        </View>
      </ScrollView>

      <Modal visible={settings} animationType="slide" onRequestClose={() => setSettings(false)}>
        <SafeAreaView style={s.safe}>
          <ScrollView contentContainerStyle={s.settingsPage} keyboardShouldPersistTaps="handled">
            <Text style={s.settingsTitle}>Connexion au Fog</Text>
            <Text style={s.settingsHelp}>Utilise l’adresse Wi-Fi du PC qui exécute le serveur Fog.</Text>
            <Text style={s.fieldLabel}>Adresse du serveur</Text>
            <TextInput
              accessibilityLabel="Adresse du serveur Fog"
              autoCapitalize="none"
              autoCorrect={false}
              keyboardType="url"
              value={draft}
              onChangeText={setDraft}
              style={s.input}
            />
            <Text style={s.fieldLabel}>Clé API (si configurée)</Text>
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
            <Pressable accessibilityRole="button" onPress={saveSettings} style={s.saveButton}>
              <Text style={s.saveButtonText}>Connecter</Text>
            </Pressable>
            <Pressable accessibilityRole="button" onPress={() => setSettings(false)} style={s.cancelButton}>
              <Text style={s.cancelButtonText}>Annuler</Text>
            </Pressable>
          </ScrollView>
        </SafeAreaView>
      </Modal>
    </SafeAreaView>
  );
}

const s = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.background },
  page: { width: "100%", maxWidth: 520, alignSelf: "center", paddingHorizontal: 18, paddingTop: 16, paddingBottom: 32, gap: 14 },
  header: { flexDirection: "row", alignItems: "center", gap: 10 },
  logo: { width: 38, height: 38, borderRadius: 12, backgroundColor: colors.greenSoft, alignItems: "center", justifyContent: "center", borderWidth: 1, borderColor: "#D4EBDE" },
  logoText: { color: colors.green, fontSize: 24, fontWeight: "800" },
  headerText: { flex: 1 },
  title: { color: colors.ink, fontSize: 19, fontWeight: "800" },
  subtitle: { color: colors.muted, fontSize: 12, marginTop: 2 },
  networkButton: { paddingHorizontal: 10, paddingVertical: 7, borderWidth: 1, borderColor: colors.line, borderRadius: 9, backgroundColor: colors.surface },
  networkText: { color: colors.ink, fontSize: 11, fontWeight: "700" },
  connection: { flexDirection: "row", alignItems: "center", justifyContent: "flex-end", gap: 6, minHeight: 18 },
  connectionDot: { width: 7, height: 7, borderRadius: 4 },
  connectionText: { fontSize: 12, fontWeight: "600" },
  globalCard: { backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.line, borderRadius: 18, padding: 19, alignItems: "center", gap: 7 },
  cardEyebrow: { color: colors.muted, fontSize: 11, fontWeight: "700", letterSpacing: 0.5 },
  globalStatus: { fontSize: 22, fontWeight: "800" },
  countRow: { flexDirection: "row", alignItems: "baseline", marginTop: 3 },
  countNumber: { color: colors.ink, fontSize: 39, fontWeight: "800" },
  countDivider: { color: colors.muted, fontSize: 23 },
  countTotal: { color: colors.muted, fontSize: 23, fontWeight: "700" },
  countCaption: { color: colors.ink, fontSize: 12 },
  progressTrack: { width: "100%", height: 7, borderRadius: 7, backgroundColor: "#E9EFF0", overflow: "hidden", marginTop: 5 },
  progressFill: { height: "100%", borderRadius: 7 },
  placesRow: { flexDirection: "row", gap: 10 },
  placeCard: { flex: 1, minWidth: 0, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.line, borderRadius: 14, minHeight: 138, alignItems: "center", justifyContent: "center", gap: 5, padding: 10 },
  placeTitle: { color: colors.ink, fontSize: 13, fontWeight: "700" },
  carIcon: { width: 42, height: 42, borderRadius: 12, alignItems: "center", justifyContent: "center" },
  carGlyph: { fontSize: 25, fontWeight: "800" },
  placeState: { fontSize: 13, fontWeight: "700" },
  placeId: { color: colors.muted, fontSize: 10 },
  sectionTitle: { color: colors.ink, textAlign: "right", fontSize: 15, fontWeight: "800", marginTop: 2 },
  statsRow: { flexDirection: "row", gap: 10 },
  statCard: { flex: 1, minWidth: 0, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.line, borderRadius: 13, padding: 13, minHeight: 82, justifyContent: "space-between" },
  statLabel: { color: colors.ink, fontSize: 12 },
  statValue: { alignSelf: "flex-end", fontSize: 25, fontWeight: "800" },
  barrierCard: { backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.line, borderRadius: 15, padding: 14, gap: 12 },
  barrierHeading: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  barrierTitle: { color: colors.ink, fontSize: 15, fontWeight: "800" },
  barrierState: { color: colors.muted, fontSize: 12, marginTop: 3 },
  barrierSymbol: { color: colors.green, fontSize: 24 },
  openButton: { minHeight: 43, backgroundColor: colors.green, borderRadius: 22, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8 },
  openButtonText: { color: "#FFFFFF", fontSize: 13, fontWeight: "800" },
  openButtonIcon: { color: "#FFFFFF", fontSize: 17, fontWeight: "700" },
  buttonDisabled: { opacity: 0.45 },
  buttonPressed: { opacity: 0.8 },
  barrierHint: { color: colors.muted, textAlign: "center", fontSize: 11 },
  errorBox: { backgroundColor: colors.redSoft, borderRadius: 10, padding: 10 },
  errorText: { color: colors.red, fontSize: 12 },
  settingsPage: { width: "100%", maxWidth: 520, alignSelf: "center", padding: 22, gap: 13 },
  settingsTitle: { color: colors.ink, fontSize: 23, fontWeight: "800" },
  settingsHelp: { color: colors.muted, fontSize: 13, lineHeight: 19 },
  fieldLabel: { color: colors.ink, fontSize: 13, fontWeight: "700" },
  input: { color: colors.ink, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.line, borderRadius: 10, padding: 12, fontSize: 14 },
  saveButton: { backgroundColor: colors.green, borderRadius: 10, alignItems: "center", padding: 14 },
  saveButtonText: { color: "#FFFFFF", fontSize: 14, fontWeight: "800" },
  cancelButton: { backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.line, borderRadius: 10, alignItems: "center", padding: 13 },
  cancelButtonText: { color: colors.ink, fontSize: 14, fontWeight: "700" },
});
