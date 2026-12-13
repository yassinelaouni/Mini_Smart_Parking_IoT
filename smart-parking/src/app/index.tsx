import Icon from "@expo/vector-icons/MaterialCommunityIcons";
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  Text,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { defaultServerUrl, type ParkingState, type Spot, useParking } from "../hooks/use-parking";

import { colors, s } from "../../components/parking-styles";

function parkingStatus(live: boolean, summary?: ParkingState["summary"]) {
  if (!live || !summary || summary.horsLigne > 0)
    return { label: "Indisponible", color: colors.muted };
  if (summary.full) return { label: "Complet", color: colors.red };
  return { label: "Places disponibles", color: colors.green };
}

function PlaceCard({ spot, number }: { spot?: Spot; number: number }) {
  const free = spot?.etat === "LIBRE";
  const occupied = spot?.etat === "OCCUPEE";
  const tone = free ? colors.green : occupied ? colors.red : colors.muted;
  return (
    <View style={s.placeCard}>
      <Text style={s.placeTitle}>Place {number}</Text>
      <Icon name="car-outline" size={36} color={tone} />
      <Text style={[s.placeState, { color: tone }]}>
        {free ? "Libre" : occupied ? "Occupée" : "Hors ligne"}
      </Text>
      <Text style={s.placeId}>{spot?.id ?? `P${number}`}</Text>
    </View>
  );
}

export default function ParkingScreen() {
  const { state, connection, error, busy, sendBarrierCommand } = useParking(defaultServerUrl());
  const live = connection === "live" && !!state?.mqtt;
  const accessOnline = live && !!state?.access.online;

  const total = state?.summary.total ?? 2;
  const free = state?.summary.libres ?? 0;
  const occupied = state?.summary.occupees ?? 0;
  const status = parkingStatus(live, state?.summary);
  const barrier = accessOnline ? state?.access.barrier : "INCONNUE";
  const action = barrier === "OPEN" ? "CLOSE" : barrier === "CLOSED" ? "OPEN" : null;
  const canControl = action !== null && !busy;
  const buttonLabel = action === "CLOSE" ? "Fermer la barrière" : action === "OPEN" ? "Ouvrir la barrière" : "Commande indisponible";
  const barrierLabels = { OPEN: "Ouverte", CLOSED: "Fermée", INCONNUE: "Inconnue" };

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
            {live
              ? `Connecté (${state?.mode === "simulation" ? "simulation" : "ESP32"})`
              : connection === "connecting"
                ? "Connexion au Fog…"
                : "Déconnecté"}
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
              <Text style={s.barrierState}>{barrierLabels[barrier ?? "INCONNUE"]}</Text>
            </View>
            <Icon name={barrier === "OPEN" ? "gate-open" : "gate"} size={24} color={colors.ink} />
          </View>
          <Pressable
            accessibilityRole="button"
            accessibilityState={{ disabled: !canControl }}
            disabled={!canControl}
            onPress={() => { if (action) void sendBarrierCommand(action); }}
            style={({ pressed }) => [s.openButton, !canControl && s.buttonDisabled, pressed && s.buttonPressed]}
          >
            <Text style={s.openButtonText}>{busy ? "Commande en cours…" : buttonLabel}</Text>
            <Icon name={action === "CLOSE" ? "lock-outline" : "lock-open-outline"} size={18} color="#FFFFFF" />
          </Pressable>
          {!accessOnline && <Text style={s.barrierHint}>Nœud d’accès hors ligne</Text>}
        </View>
      </ScrollView>

    </SafeAreaView>
  );
}
