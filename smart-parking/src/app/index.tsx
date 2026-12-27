import { useState } from "react";
import Icon from "@expo/vector-icons/MaterialCommunityIcons";
import {
  ActivityIndicator, Button, TextInput,
  Pressable,
  ScrollView,
  Text,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { type ParkingState, type Spot, useParking } from "../hooks/use-parking";

import { colors, s } from "../../components/parking-styles";
import AdminDashboard from "../components/AdminDashboard";

function parkingStatus(live: boolean, summary?: ParkingState["summary"]) {
  if (!live || !summary || summary.horsLigne > 0)
    return { label: "Indisponible", color: colors.muted };
  if (summary.full) return { label: "Complet", color: colors.red };
  return { label: "Places disponibles", color: colors.green };
}

function PlaceCard({ spot, number }: { spot?: Spot; number: number }) {
  let tone = colors.muted;
  if (spot?.etat === "LIBRE") tone = colors.green;
  if (spot?.etat === "OCCUPEE") tone = colors.red;
  return (
    <View style={s.placeCard}>
      <Text style={s.placeTitle}>Place {number}</Text>
      <Icon name="car-outline" size={36} color={tone} />
      <Text style={[s.placeState, { color: tone }]}>
        {spot?.state ?? "Hors ligne"}
      </Text>
      <Text style={s.placeId}>{spot?.id ?? `P${number}`}</Text>
    </View>
  );
}

export default function ParkingScreen() {
  const { state, connection, error, admin, events, send } = useParking();
  const [token, setToken] = useState("");
  const [filter, setFilter] = useState("");
  const [source, setSource] = useState("");
  const [showAudit, setShowAudit] = useState(false);
  const [showDashboard, setShowDashboard] = useState(false);
  function loadAudit(type: string, origin: string) {
    setFilter(type);
    setSource(origin);
    setShowAudit(true);
    send({ type: "audit", filter: type, source: origin });
  }
  const live = connection === "live" && !!state?.mqtt;
  const accessOnline = live && !!state?.access.online;

  let connectionLabel = "Déconnecté";
  if (connection === "connecting") connectionLabel = "Connexion au Fog…";
  if (live) {
    const mode = state?.mode === "simulation" ? "simulation" : "ESP32";
    connectionLabel = `Connecté (${mode})`;
  }

  const summary = state?.summary;
  const total = summary?.total ?? 2;
  const free = summary?.libres ?? 0;
  const occupied = summary?.occupees ?? 0;
  const status = parkingStatus(live, summary);
  const barrier = accessOnline && state ? state.access.barrier : "INCONNUE";
  const isOpen = barrier === "OPEN";
  const canControl = isOpen || barrier === "CLOSED";
  let buttonLabel = "Commande indisponible";
  if (barrier === "CLOSED") buttonLabel = "Ouvrir la barrière";
  if (isOpen) buttonLabel = "Fermer la barrière";

  function toggleBarrier() {
    if (isOpen) send({ action: "CLOSE" });
    if (barrier === "CLOSED") send({ action: "OPEN" });
  }

  const barrierLabels = { OPEN: "Ouverte", CLOSED: "Fermée", INCONNUE: "Inconnue" };
  if (showDashboard && admin) {
    return (
        <SafeAreaView style={{ flex: 1 }}>
            <AdminDashboard
                token={token}
                onBack={() => setShowDashboard(false)}
            />
        </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={s.safe}>
      <ScrollView contentContainerStyle={s.page} keyboardShouldPersistTaps="handled">
        <View style={s.header}>
          <Icon name="car-outline" size={28} color={colors.ink} />
          <View style={s.headerText}>
            <Text style={s.title}>Smart Parking</Text>
            <Text style={s.subtitle}>Tableau de bord</Text>
          </View>
        </View>

        <View style={s.connection}>
          <Text style={[s.connectionText, { color: live ? colors.green : colors.red }]}>
            {connectionLabel}
          </Text>
          {connection === "connecting" ? (
            <ActivityIndicator size="small" color={colors.green} />
          ) : (
            <Icon name={live ? "wifi" : "wifi-off"} size={17} color={live ? colors.green : colors.red} />
          )}
        </View>

        <View style={s.globalCard}>
          <Text style={s.cardEyebrow}>ÉTAT GLOBAL DU PARKING</Text>
          <Text style={[s.globalStatus, { color: status.color }]}>{status.label}</Text>
          <View style={s.countRow}>
            <Text style={s.countNumber}>{state ? free : "—"}</Text>
            <Text style={s.countDivider}> / </Text>
            <Text style={s.countTotal}>{total}</Text>
          </View>
          <Text style={s.countCaption}>Places libres</Text>
          <View style={s.progressTrack}>
            <View style={[s.progressFill, { width: `${state ? (free / total) * 100 : 0}%`, backgroundColor: status.color }]} />
          </View>
        </View>

        {!!error && (
          <View accessibilityRole="alert" style={s.errorBox}>
            <Text style={s.errorText}>{error}</Text>
          </View>
        )}

        <View style={s.placesRow}>
          <PlaceCard number={2} spot={state?.spots.find((item) => item.id === "P2")} />
          <PlaceCard number={1} spot={state?.spots.find((item) => item.id === "P1")} />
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
              <Text style={s.barrierState}>{barrierLabels[barrier]}</Text>
            </View>
            <Icon name={isOpen ? "gate-open" : "gate"} size={24} color={colors.ink} />
          </View>
          {admin && <Pressable
            accessibilityRole="button"
            accessibilityState={{ disabled: !canControl }}
            disabled={!canControl}
            onPress={toggleBarrier}
            style={({ pressed }) => [s.openButton, !canControl && s.buttonDisabled, pressed && s.buttonPressed]}
          >
            <Text style={s.openButtonText}>{buttonLabel}</Text>
            <Icon name={isOpen ? "lock-outline" : "lock-open-outline"} size={18} color="#FFFFFF" />
          </Pressable>}
          {admin && barrier === "CLOSED" && (
            <View style={s.statsRow}>
              {["SORTIE", "URGENCE"].map(reason => (
                <Button key={reason} title={"Ouvrir · " + reason}
                  onPress={() => send({ action: "OPEN", reason })} />
              ))}
            </View>
          )}
          {!accessOnline && <Text style={s.barrierHint}>Nœud d’accès hors ligne</Text>}
        </View>
        <View style={s.barrierCard}>
          <Text style={s.barrierTitle}>{admin ? "Administration" : "Vue client"}</Text>
          {!admin ? (
            <>
              <TextInput secureTextEntry value={token} onChangeText={setToken}
                autoCapitalize="none" autoCorrect={false} placeholder="Jeton administrateur"
                accessibilityLabel="Jeton administrateur" style={{padding: 12, borderWidth: 1, borderRadius: 10, borderColor: "#bccbd2"}} />
              <Button title="Accès admin" disabled={!token || connection !== "live"}
                onPress={() => { send({type: "auth", token}); /*setToken("");*/ setShowAudit(false); }} />
            </>
          ) : (
            <>
              <Button title="Ouvrir Dashboard Analytics" 
                      onPress={() => setShowDashboard(true)}/>
              <Button title="Revenir au mode client" 
              onPress={() => send({type: "logout"})} />
              <Button title={showAudit ? "Actualiser le journal" : "Journal global"}
                onPress={() => loadAudit(filter, source)} />
              {showAudit && <>
                <Text style={s.barrierTitle}>Type</Text>
                <View style={{flexDirection:"row",flexWrap:"wrap",gap:6}}>
                  {["", "CONNEXION", "COUPURE", "TENTATIVE", "ERREUR", "ETAT"].map(t =>
                    <Button key={t} title={t || "Tous"} color={filter === t ? colors.green : colors.muted}
                      onPress={() => loadAudit(t, source)} />)}
                </View>
                <Text style={s.barrierTitle}>Source</Text>
                <View style={{flexDirection:"row",flexWrap:"wrap",gap:6}}>
                  {["", "PC 1", "PC 2", "P1", "P2", "Acces", "Fog", "Broker", "Mobile", "Inconnu"].map(o =>
                    <Button key={o} title={o || "Toutes"} color={source === o ? colors.green : colors.muted}
                      onPress={() => loadAudit(filter, o)} />)}
                </View>
                {!events.length && <Text>Aucun événement</Text>}
                {events.map(e => <View key={e.id} style={{paddingVertical:8,borderTopWidth:1,borderColor:"#dce5ea"}}>
                  <Text style={s.barrierTitle}>{e.detail.source} · {e.type} · {e.detail.result}</Text>
                  <Text>{new Date(e.time).toLocaleString()} · {e.detail.object}</Text>
                  <Text>{e.message}</Text>
                </View>)}
              </>}
            </>
          )}
        </View>
      </ScrollView>

    </SafeAreaView>
  );
}
