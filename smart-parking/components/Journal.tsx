import { useState } from "react";
import Icon from "@expo/vector-icons/MaterialCommunityIcons";
import {
  FlatList,
  Pressable,
  Text,
  View,
  ScrollView,
  ActivityIndicator,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import type { AuditEvent } from "../src/hooks/use-parking";
import { colors as c, s } from "./parking-styles";

const types = ["", "CONNEXION", "COUPURE", "TENTATIVE", "ERREUR", "ETAT"];
const sources = [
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
];
const labels: Record<string, string> = {
  CONNEXION: "Connexion",
  COUPURE: "Coupure",
  TENTATIVE: "Tentative",
  ERREUR: "Erreur",
  ETAT: "État",
  Acces: "Accès",
  DENIED: "Refusé",
  RATE_LIMITED: "Limité",
  ANOMALIE: "Anomalie",
};

function EventRow({ item }: { item: AuditEvent }) {
  const result = item.detail.result ?? "";
  const color =
    result === "OK"
      ? c.green
      : result === "DENIED"
        ? c.red
        : result
          ? "#995306"
          : c.muted;
  const source = item.detail.source ?? item.type;
  const date = new Date(item.time);
  return (
    <View style={s.event}>
      <Icon
        name={
          result === "OK"
            ? "check-circle-outline"
            : result === "DENIED"
              ? "shield-lock-outline"
              : result
                ? "alert-outline"
                : "history"
        }
        color={color}
        size={22}
      />
      <View style={{ flex: 1, gap: 5 }}>
        <Text style={s.bold}>{item.message}</Text>
        <Text style={s.small}>
          {labels[source] ?? source} · {labels[item.type] ?? item.type}
        </Text>
        <Text style={s.small}>
          {date.toLocaleDateString("fr-FR")} ·{" "}
          {date.toLocaleTimeString("fr-FR")}
        </Text>
      </View>
      {!!result && (
        <Text style={[s.badge, { color, backgroundColor: color + "10" }]}>
          {labels[result] ?? result}
        </Text>
      )}
    </View>
  );
}

type Props = {
  events: AuditEvent[] | null;
  send: (data: Record<string, string>) => void;
  back: () => void;
  error: string;
};
export function Journal({ events, send, back, error }: Props) {
  const [filter, setFilter] = useState("");
  const [source, setSource] = useState("");
  const [menu, setMenu] = useState("");
  function load(type: string, origin: string) {
    setFilter(type);
    setSource(origin);
    setMenu("");
    send({ type: "audit", filter: type, source: origin });
  }
  const byType = menu === "Type";
  return (
    <SafeAreaView style={s.safe}>
      <View style={[s.page, { flex: 1, paddingBottom: 0 }]}>
        <View style={s.between}>
          <Pressable style={s.link} accessibilityLabel="Retour" onPress={back}>
            <Icon name="arrow-left" size={24} color={c.ink} />
          </Pressable>
          <Text style={s.title}>Journal global</Text>
          <Pressable
            style={s.link}
            accessibilityLabel="Actualiser"
            onPress={() => load(filter, source)}
          >
            <Icon name="refresh" color={c.blue} size={24} />
          </Pressable>
        </View>
        <View style={s.row}>
          {["Type", "Source"].map((name) => {
            const value = name === "Type" ? filter : source;
            return (
              <View key={name} style={{ flex: 1, gap: 6 }}>
                <Text style={s.small}>{name}</Text>
                <Pressable
                  accessibilityRole="button"
                  accessibilityState={{ expanded: menu === name }}
                  style={[
                    s.button,
                    s.between,
                    menu === name && { borderColor: c.blue },
                  ]}
                  onPress={() => setMenu(menu === name ? "" : name)}
                >
                  <Text style={s.bold}>
                    {value
                      ? (labels[value] ?? value)
                      : name === "Type"
                        ? "Tous"
                        : "Toutes"}
                  </Text>
                  <Icon
                    name={menu === name ? "chevron-up" : "chevron-down"}
                    size={20}
                    color={c.muted}
                  />
                </Pressable>
              </View>
            );
          })}
        </View>
        {menu !== "" && (
          <ScrollView
            style={[s.card, { maxHeight: 220, flexGrow: 0, padding: 0 }]}
          >
            {(byType ? types : sources).map((value) => {
              const selected = value === (byType ? filter : source);
              return (
                <Pressable
                  key={value}
                  style={[
                    s.between,
                    {
                      paddingHorizontal: 16,
                      minHeight: 45,
                      backgroundColor: selected ? "#edf4ff" : "white",
                    },
                  ]}
                  onPress={() =>
                    byType ? load(value, source) : load(filter, value)
                  }
                >
                  <Text style={[s.bold, selected && { color: c.blue }]}>
                    {value
                      ? (labels[value] ?? value)
                      : byType
                        ? "Tous"
                        : "Toutes"}
                  </Text>
                  {selected && <Icon name="check" size={20} color={c.blue} />}
                </Pressable>
              );
            })}
          </ScrollView>
        )}
        <View style={s.between}>
          <Text style={s.small}>
            {events
              ? events.length + " événement" + (events.length === 1 ? "" : "s")
              : ""}
          </Text>
          {!!(filter || source) && (
            <Pressable hitSlop={8} onPress={() => load("", "")}>
              <Text style={{ color: c.blue }}>Réinitialiser</Text>
            </Pressable>
          )}
        </View>
        {error ? (
          <Text style={s.error}>{error}</Text>
        ) : !events ? (
          <ActivityIndicator color={c.blue} />
        ) : (
          <FlatList
            style={{ flex: 1 }}
            onScrollBeginDrag={() => setMenu("")}
            data={events}
            keyExtractor={(e) => String(e.id)}
            renderItem={({ item }) => <EventRow item={item} />}
            ListEmptyComponent={
              <Text style={s.small}>Aucun événement pour ces filtres.</Text>
            }
          />
        )}
      </View>
    </SafeAreaView>
  );
}

