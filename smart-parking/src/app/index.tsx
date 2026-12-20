import Icon from "@expo/vector-icons/MaterialCommunityIcons";
import { useState } from "react";
import {
  Pressable,
  ScrollView,
  Text,
  TextInput,
  View,
  KeyboardAvoidingView,
  Platform,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useParking, type Spot } from "../hooks/use-parking";
import { colors as c, s } from "../../components/parking-styles";
import { Journal } from "../../components/Journal";

function Place({ id, spot }: { id: string; spot?: Spot }) {
  const free = spot?.etat === "LIBRE";
  const occupied = spot?.etat === "OCCUPEE";
  const color = free ? c.green : occupied ? c.red : c.muted;
  return (
    <View style={[s.card, s.place]}>
      <View style={s.between}>
        <Text style={s.title}>{id}</Text>
        <Text style={s.small}>
          {spot?.distance != null ? Math.round(spot.distance) + " cm" : "—"}
        </Text>
      </View>
      <View
        style={[
          s.bay,
          {
            backgroundColor: free
              ? "#e5f8ef"
              : occupied
                ? "#ffedec"
                : "#eef2f7",
          },
        ]}
      >
        <Icon
          name={free ? "parking" : occupied ? "car" : "wifi-off"}
          size={34}
          color={color}
        />
      </View>
      <Text style={[s.bold, { color }]}>{spot?.state ?? "Hors ligne"}</Text>
    </View>
  );
}

export default function ParkingScreen() {
  const { state, connection, error, admin, events, send, clearError } =
    useParking();
  const [login, setLogin] = useState(false);
  const [token, setToken] = useState("");
  const [audit, setAudit] = useState(false);
  const [reason, setReason] = useState("");
  const live = connection === "live" && state?.mqtt;
  const summary = live ? state.summary : null;
  const online = live && state.access.online;
  const barrier = online ? state.access.barrier : "INCONNUE";
  const open = barrier === "OPEN";
  const status =
    connection === "connecting"
      ? "Connexion…"
      : !state
        ? "Fog hors ligne"
        : !live
          ? "MQTT hors ligne"
          : state.mode === "simulation"
            ? "Simulation"
            : "En direct";
  const canLogin = !!token.trim() && connection === "live";
  function authenticate() {
    if (!canLogin) return;
    send({ type: "auth", token: token.trim() });
    setToken("");
    setAudit(false);
    setReason("");
  }
  function resetLogin() {
    setToken("");
    setLogin(false);
    clearError();
  }
  if (admin && audit)
    return (
      <Journal
        events={events}
        send={send}
        error={error}
        back={() => {
          setAudit(false);
          clearError();
        }}
      />
    );
  return (
    <SafeAreaView style={s.safe}>
      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === "ios" ? "padding" : undefined}
      >
        <ScrollView
          contentContainerStyle={s.page}
          keyboardShouldPersistTaps="handled"
        >
          <View style={s.between}>
            <View style={s.row}>
              <View style={s.logo}>
                <Icon name="parking" size={29} color="white" />
              </View>
              <View>
                <Text style={s.title}>Smart Parking</Text>
                <Text style={s.small}>
                  {admin ? "Administrateur" : "Mode client"}
                </Text>
              </View>
            </View>
            <View style={[s.row, { gap: 5 }]}>
              <View
                style={[s.dot, { backgroundColor: live ? c.green : c.red }]}
              />
              <Text style={s.small}>{status}</Text>
            </View>
          </View>
          <View style={s.hero}>
            <View style={s.between}>
              <View>
                <Text style={s.heroLabel}>Places libres</Text>
                <Text style={s.count}>
                  {summary && !summary.horsLigne ? summary.libres : "—"}
                  <Text style={s.total}> / {summary?.total ?? 2}</Text>
                </Text>
              </View>
              <View style={s.gauge}>
                <Icon name="car-outline" color="white" size={45} />
              </View>
            </View>
            <View style={s.row}>
              {["P1", "P2"].map((id) => (
                <View
                  key={id}
                  style={[
                    s.segment,
                    {
                      backgroundColor:
                        live &&
                        state.spots.find((p) => p.id === id)?.etat === "LIBRE"
                          ? "#80f4cb"
                          : "#ffffff40",
                    },
                  ]}
                />
              ))}
            </View>
            <View style={s.between}>
              <Text style={s.heroLabel}>
                {!summary || summary.horsLigne
                  ? "Indisponible"
                  : summary.full
                    ? "Parking complet"
                    : "Places disponibles"}
              </Text>
              <Text style={s.light}>
                {summary
                  ? summary.occupees +
                    " occupée" +
                    (summary.occupees === 1 ? "" : "s")
                  : ""}
              </Text>
            </View>
          </View>
          <View style={s.row}>
            {["P1", "P2"].map((id) => (
              <Place
                key={id}
                id={id}
                spot={live ? state.spots.find((p) => p.id === id) : undefined}
              />
            ))}
          </View>
          <View style={s.card}>
            <View style={s.between}>
              <View style={s.row}>
                <Icon
                  name={open ? "boom-gate-up-outline" : "boom-gate-outline"}
                  size={27}
                  color={c.blue}
                />
                <Text style={s.bold}>Barrière</Text>
              </View>
              <Text style={[s.bold, { color: open ? c.green : c.muted }]}>
                {open ? "Ouverte" : online ? "Fermée" : "Hors ligne"}
              </Text>
            </View>
            {admin && (
              <>
                <Pressable
                  accessibilityRole="button"
                  disabled={!online}
                  style={({ pressed }) => [
                    s.primary,
                    (!online || pressed) && s.dim,
                  ]}
                  onPress={() => {
                    setReason("");
                    send({ action: open ? "CLOSE" : "OPEN" });
                  }}
                >
                  <Icon
                    name={open ? "lock-outline" : "lock-open-outline"}
                    size={19}
                    color="white"
                  />
                  <Text style={s.white}>
                    {open ? "Fermer" : "Ouvrir"} la barrière
                  </Text>
                </Pressable>
                {barrier === "CLOSED" && (
                  <View style={s.row}>
                    {["SORTIE", "URGENCE"].map((r) => (
                      <Pressable
                        key={r}
                        accessibilityRole="button"
                        style={[s.button, { flex: 1 }]}
                        onPress={() => setReason(r)}
                      >
                        <Icon
                          name={
                            r === "SORTIE" ? "exit-run" : "alarm-light-outline"
                          }
                          size={20}
                          color={r === "SORTIE" ? c.ink : c.red}
                        />
                        <Text
                          style={[s.bold, r === "URGENCE" && { color: c.red }]}
                        >
                          {r === "SORTIE" ? "Sortie" : "Urgence"}
                        </Text>
                      </Pressable>
                    ))}
                  </View>
                )}
                {reason && !open && online && (
                  <View style={{ gap: 10 }}>
                    <Text style={s.bold}>
                      Confirmer l’ouverture pour{" "}
                      {reason === "SORTIE" ? "une sortie" : "une urgence"} ?
                    </Text>
                    <View style={s.between}>
                      <Pressable style={s.link} onPress={() => setReason("")}>
                        <Text>Annuler</Text>
                      </Pressable>
                      <Pressable
                        style={s.primary}
                        onPress={() => {
                          send({ action: "OPEN", reason });
                          setReason("");
                        }}
                      >
                        <Text style={s.white}>Confirmer</Text>
                      </Pressable>
                    </View>
                  </View>
                )}
              </>
            )}
          </View>
          {!!error && (
            <Text accessibilityRole="alert" style={s.error}>
              {error}
            </Text>
          )}
          {admin ? (
            <>
              <Pressable
                style={s.button}
                onPress={() => {
                  send({ type: "audit" });
                  setAudit(true);
                  setReason("");
                }}
              >
                <Icon name="history" size={21} color={c.blue} />
                <Text style={s.bold}>Journal global</Text>
                <Icon name="chevron-right" color={c.muted} size={20} />
              </Pressable>
              <Pressable
                style={s.link}
                onPress={() => {
                  resetLogin();
                  send({ type: "logout" });
                }}
              >
                <Text style={s.small}>Revenir au mode client</Text>
              </Pressable>
            </>
          ) : login ? (
            <View style={s.card}>
              <View style={s.between}>
                <Text style={s.bold}>Connexion admin</Text>
                <Pressable
                  hitSlop={10}
                  accessibilityLabel="Annuler"
                  onPress={resetLogin}
                >
                  <Icon name="close" size={22} />
                </Pressable>
              </View>
              <TextInput
                autoFocus
                secureTextEntry
                placeholderTextColor={c.muted}
                style={s.input}
                value={token}
                onChangeText={setToken}
                autoCapitalize="none"
                autoCorrect={false}
                onSubmitEditing={authenticate}
                placeholder="Jeton administrateur"
                accessibilityLabel="Jeton administrateur"
              />
              <Pressable
                disabled={!canLogin}
                style={[s.primary, !canLogin && s.dim]}
                onPress={authenticate}
              >
                <Text style={s.white}>Se connecter</Text>
              </Pressable>
            </View>
          ) : (
            <Pressable
              style={s.button}
              onPress={() => {
                clearError();
                setLogin(true);
              }}
            >
              <Icon name="shield-account-outline" size={21} color={c.blue} />
              <Text style={[s.bold, { color: c.blue }]}>Connexion admin</Text>
            </Pressable>
          )}
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}
