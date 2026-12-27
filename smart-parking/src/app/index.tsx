import { Action, Filter, Feed, nameOf } from "../components/ParkingControls";
import { useEffect, useState } from "react";
import Icon from "@expo/vector-icons/MaterialCommunityIcons";
import {
  useWindowDimensions,
  ActivityIndicator,
  TextInput,
  Pressable,
  ScrollView,
  Text,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { type Spot, useParking } from "../hooks/use-parking";

import { colors } from "../../components/parking-styles";
import { s } from "../../components/overview-styles";
import AdminDashboard from "../components/AdminDashboard";

function PlaceCard({ spot, number }: { spot?: Spot; number: number }) {
  const free = spot?.etat === "LIBRE";
  const taken = spot?.etat === "OCCUPEE";
  const tone = free ? colors.green : taken ? colors.red : colors.muted;
  const backgroundColor = free ? "#def8ed" : taken ? "#ffe9eb" : "#eef2f7";
  return (
    <View style={[s.card, { flex: 1 }]}>
      <View style={s.row}>
        <Text style={s.id}>P{number}</Text>
        <View style={[s.badge, { backgroundColor }]}>
          <Icon
            name={free ? "check-circle" : taken ? "car" : "wifi-off"}
            color={tone}
            size={16}
          />
          <Text style={[s.bold, { color: tone }]}>
            {spot?.state ?? "Hors ligne"}
          </Text>
        </View>
      </View>
      <View
        style={[
          s.bay,
          {
            backgroundColor,
            borderColor: free ? "#80d8b9" : taken ? "#f6abb3" : "#c2cedc",
          },
        ]}
      >
        <Icon
          name={taken ? "car-side" : free ? "parking" : "wifi-off"}
          size={44}
          color={tone}
        />
      </View>
      <View style={s.inline}>
        <Icon name="signal-distance-variant" size={18} color={colors.muted} />
        <Text style={s.note}>
          {spot?.distance == null
            ? "Sans mesure"
            : Math.round(spot.distance * 10) / 10 + " cm"}
        </Text>
      </View>
    </View>
  );
}

function Skyline() {
  return (
    <View accessible={false} pointerEvents="none" style={s.scene}>
      {[65, 101, 80, 130, 88, 155, 112, 72].map((height, i) => (
        <View
          key={i}
          style={{
            width: 36,
            height,
            backgroundColor: i % 2 ? "#254576" : "#2e5082",
            alignItems: "center",
            gap: 9,
            paddingTop: 10,
          }}
        >
          {[0, 1, 2].map((j) => (
            <View
              key={j}
              style={{ height: 5, width: 16, backgroundColor: "#42679a" }}
            />
          ))}
        </View>
      ))}
      <View style={s.pole} />
      <View style={s.sign}>
        <Text style={{ fontSize: 43, fontWeight: "900", color: "#132b50" }}>
          P
        </Text>
      </View>
      <View style={{ position: "absolute", bottom: -30, right: 32 }}>
        <Icon name="car-side" color="#ecf5ff" size={168} />
      </View>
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

  const barrierLabels = {
    OPEN: "Ouverte",
    CLOSED: "Fermée",
    INCONNUE: "Inconnue",
  };
  const [emergency, confirmEmergency] = useState(false);
  const [login, setLogin] = useState(false);
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);
  const width = useWindowDimensions().width;
  const small = mounted && width < 600;
  function authenticate() {
    if (token.trim() && connection === "live") {
      setToken(token.trim());
      send({ type: "auth", token: token.trim() });
      setShowAudit(false);
    }
  }
  if (!mounted) return <View style={[s.safe,{justifyContent:"center"}]}><ActivityIndicator /></View>;
  if (showDashboard && admin) {
    return (
      <SafeAreaView style={{ flex: 1 }}>
        <AdminDashboard token={token} onBack={() => setShowDashboard(false)} />
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={s.safe}>
      <ScrollView keyboardShouldPersistTaps="handled">
        <View
          style={{
            backgroundColor: "white",
            borderBottomWidth: 1,
            borderColor: "#dfe7f2",
          }}
        >
          <View style={[s.page, s.row, { paddingVertical: 16 }]}>
            <View style={s.inline}>
              <View style={s.logo}>
                <Icon name="parking" size={26} color="white" />
              </View>
              <Text style={[s.title, small && { fontSize: 18 }]}>
                Smart Parking
              </Text>
            </View>
            <Pressable
              accessibilityRole="button"
              onPress={() => {
                if (admin) {
                  send({ type: "logout" });
                  setToken("");
                  setShowAudit(false);
                  setLogin(false);
                  confirmEmergency(false);
                } else setLogin(!login);
              }}
              style={s.secondary}
            >
              <Icon
                name={admin ? "logout" : "shield-account-outline"}
                size={19}
                color={colors.ink}
              />
              <Text style={s.bold}>
                {admin ? "Déconnexion" : login ? "Fermer" : "Admin"}
              </Text>
            </Pressable>
          </View>
        </View>
        <View
          style={[
            s.page,
            { paddingVertical: small ? 18 : 30, gap: small ? 14 : 20 },
          ]}
        >
          {login && !admin && (
            <View style={s.card}>
              <Text style={s.barrierTitle}>Accès administrateur</Text>
              <TextInput
                secureTextEntry
                value={token}
                onChangeText={setToken}
                autoCapitalize="none"
                autoCorrect={false}
                placeholder="Jeton administrateur"
                accessibilityLabel="Jeton administrateur"
                onSubmitEditing={authenticate}
                style={s.input}
              />
              <Pressable
                accessibilityRole="button"
                disabled={!token.trim() || connection !== "live"}
                onPress={authenticate}
                style={[
                  s.openButton,
                  (!token.trim() || connection !== "live") && s.buttonDisabled,
                ]}
              >
                <Text style={s.openButtonText}>Se connecter</Text>
              </Pressable>
            </View>
          )}
          {!!error && (
            <View accessibilityRole="alert" style={s.errorBox}>
              <Text style={{ color: colors.red }}>{error}</Text>
            </View>
          )}
          <View style={s.row}>
            <Text style={[s.title, small && { fontSize: 19 }]}>
              Vue d’ensemble
            </Text>
            <View style={s.inline}>
              <View
                style={{
                  width: 9,
                  height: 9,
                  borderRadius: 5,
                  backgroundColor: live ? "#0ca978" : colors.red,
                }}
              />
              <Text style={[s.note, small && { fontSize: 12 }]}>
                {connectionLabel}
              </Text>
            </View>
          </View>
          <View style={[s.hero, small && { padding: 20 }]}>
            {!small && <Skyline />}
            <Text style={s.eyebrow}>PLACES LIBRES</Text>
            <View
              style={{ flexDirection: "row", alignItems: "baseline", gap: 10 }}
            >
              <Text style={s.count}>{live && summary ? free : "—"}</Text>
              <Text style={s.total}>/ {total}</Text>
            </View>
            <Text style={{ fontSize: 16, color: "#e5efff", fontWeight: "600" }}>
              {!live || !summary
                ? "En attente des capteurs"
                : summary.full
                  ? "Parking complet"
                  : occupied +
                    " occupée" +
                    (occupied <= 1 ? "" : "s") +
                    "   ·   " +
                    summary.horsLigne +
                    " hors ligne"}
            </Text>
          </View>
          <Text style={s.barrierTitle}>État des places</Text>
          <View style={{ flexDirection: "row", gap: small ? 10 : 20 }}>
            {[1, 2].map((n) => (
              <PlaceCard
                key={n}
                number={n}
                spot={
                  live ? state?.spots.find((p) => p.id === "P" + n) : undefined
                }
              />
            ))}
          </View>
          <View style={s.card}>
            <View style={s.row}>
              <View style={s.inline}>
                <Icon
                  name={isOpen ? "boom-gate-up-outline" : "boom-gate-outline"}
                  size={30}
                  color={colors.blue}
                />
                <Text style={[s.barrierTitle, small && { fontSize: 16 }]}>
                  Barrière d’accès
                </Text>
              </View>
              <View style={s.badge}>
                <Icon
                  name={isOpen ? "lock-open-outline" : "lock-outline"}
                  size={16}
                  color={colors.ink}
                />
                <Text style={s.bold}>{barrierLabels[barrier]}</Text>
              </View>
            </View>
            {admin && (
              <View style={s.statsRow}>
                <Action
                  active
                  icon={isOpen ? "lock-outline" : "lock-open-outline"}
                  label={buttonLabel}
                  disabled={!canControl}
                  onPress={toggleBarrier}
                />
                {barrier === "CLOSED" && (
                  <>
                    <Action
                      label="Ouvrir pour sortie"
                      icon="exit-run"
                      onPress={() => send({ action: "OPEN", reason: "SORTIE" })}
                    />
                    <Action
                      label="Urgence"
                      danger
                      icon="alert-outline"
                      onPress={() => confirmEmergency(true)}
                    />
                  </>
                )}
              </View>
            )}
            {admin && emergency && barrier === "CLOSED" && (
              <View style={[s.errorBox, { gap: 12 }]}>
                <Text style={s.bold}>
                  Confirmer l’ouverture d’urgence de la barrière ?
                </Text>
                <View style={s.statsRow}>
                  <Action
                    label="Annuler"
                    onPress={() => confirmEmergency(false)}
                  />
                  <Action
                    danger
                    label="Confirmer l’ouverture"
                    onPress={() => {
                      confirmEmergency(false);
                      send({ action: "OPEN", reason: "URGENCE" });
                    }}
                  />
                </View>
              </View>
            )}
            {!accessOnline && (
              <Text style={s.note}>Nœud d’accès hors ligne</Text>
            )}
          </View>
          {admin && (
            <View style={s.card}>
              <View style={s.row}>
                <Text style={s.barrierTitle}>Administration</Text>
                <Action
                  icon="chart-box-outline"
                  label="Statistiques et assistant"
                  active
                  onPress={() => setShowDashboard(true)}
                />
              </View>
              <View
                style={[
                  s.row,
                  { borderTopWidth: 1, borderColor: "#e3eaf3", paddingTop: 14 },
                ]}
              >
                <View style={s.inline}>
                  <Icon
                    name="clipboard-text-clock-outline"
                    color={colors.blue}
                    size={22}
                  />
                  <Text style={s.bold}>Journal local</Text>
                </View>
                <View style={s.inline}>
                  {showAudit && (
                    <Action
                      compact
                      label="Actualiser"
                      icon="refresh"
                      onPress={() => loadAudit(filter, source)}
                    />
                  )}
                  <Action
                    compact
                    label={showAudit ? "Masquer" : "Consulter"}
                    icon={showAudit ? "chevron-up" : "chevron-down"}
                    onPress={() =>
                      showAudit
                        ? setShowAudit(false)
                        : loadAudit(filter, source)
                    }
                  />
                </View>
              </View>
              {showAudit && (
                <>
                  <Filter
                    label="Type"
                    items={[
                      "",
                      "CONNEXION",
                      "COUPURE",
                      "TENTATIVE",
                      "ERREUR",
                      "ETAT",
                    ]}
                    value={filter}
                    change={(t) => loadAudit(t, source)}
                  />
                  <Filter
                    label="Source"
                    items={[
                      "",
                      "PC 1",
                      "PC 2",
                      "P1",
                      "P2",
                      "Acces",
                      "Fog",
                      "Broker",
                      "Mobile",
                      "Inconnu",
                    ]}
                    value={source}
                    change={(o) => loadAudit(filter, o)}
                  />
                  {events === null ? (
                    <ActivityIndicator />
                  ) : (
                    <Feed
                      key={filter + source}
                      entries={events.map((e) => ({
                        id: String(e.id),
                        heading: e.detail.source + " · " + nameOf(e.type),
                        status: e.detail.result || "",
                        date: e.time,
                        detail: e.detail.object,
                        message: e.message,
                      }))}
                    />
                  )}
                </>
              )}
            </View>
          )}
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}
