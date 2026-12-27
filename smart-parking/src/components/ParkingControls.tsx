import React, { useState } from "react";
import Icon from "@expo/vector-icons/MaterialCommunityIcons";
import { Pressable, Text, View } from "react-native";
import { s } from "../../components/overview-styles";
import { colors as c } from "../../components/parking-styles";
type Glyph = React.ComponentProps<typeof Icon>["name"];
export function Action({
  label,
  icon,
  onPress,
  active = false,
  danger = false,
  disabled = false,
  compact = false,
}: {
  label: string;
  icon?: Glyph;
  onPress: () => void;
  active?: boolean;
  danger?: boolean;
  disabled?: boolean;
  compact?: boolean;
}) {
  const color = active ? "white" : danger ? "#ad303c" : c.ink;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled, selected: active }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [
        s.inline,
        {
          justifyContent: "center",
          borderWidth: 1,
          borderColor: active ? c.blue : danger ? "#f6c4c8" : "#dce4f0",
          borderRadius: compact ? 18 : 11,
          paddingHorizontal: compact ? 12 : 15,
          minHeight: compact ? 36 : 44,
          backgroundColor: active ? c.blue : danger ? "#fff4f4" : "white",
          opacity: disabled ? 0.45 : pressed ? 0.68 : 1,
        },
      ]}
    >
      {icon && (
        <Icon
          name={icon}
          size={compact ? 16 : 19}
          color={active || danger ? color : c.blue}
        />
      )}
      <Text style={{ color, fontWeight: "600", fontSize: compact ? 13 : 14 }}>
        {label}
      </Text>
    </Pressable>
  );
}
const names: Record<string, string> = {
  ACCESS: "Barrière",
  CONNEXION: "Connexion",
  COUPURE: "Coupure",
  TENTATIVE: "Tentative",
  ERREUR: "Erreur",
  ETAT: "État",
  DENIED: "Refusé",
  ANOMALIE: "Anomalie",
  RATE_LIMITED: "Limité",
  Acces: "Accès",
  OK: "OK",
  LIBRE: "Libre",
  OCCUPEE: "Occupée",
  HORS_LIGNE: "Hors ligne",
  OPEN: "Ouverte",
  CLOSED: "Fermée",
  INCONNUE: "Inconnue",
  BARRIER: "Barrière",
};
export const nameOf = (v: string) => names[v] || v;
export function Filter({
  label,
  items,
  value,
  change,
}: {
  label: string;
  items: string[];
  value: string;
  change: (v: string) => void;
}) {
  return (
    <View style={[s.statsRow, { gap: 6 }]}>
      <Text style={[s.note, { minWidth: 68 }]}>{label}</Text>
      {items.map((v) => (
        <Action
          key={v}
          compact
          label={nameOf(v) || "Tout"}
          active={v === value}
          onPress={() => change(v)}
        />
      ))}
    </View>
  );
}
export type Entry = {
  id: string;
  heading: string;
  message: string;
  date: string;
  status: string;
  detail?: string;
};
export function Feed({
  entries,
  limit = 6,
}: {
  entries: Entry[];
  limit?: number;
}) {
  const [count, more] = useState(limit);
  return (
    <View>
      {!entries.length && (
        <Text style={[s.note, { paddingVertical: 18, textAlign: "center" }]}>
          Aucun résultat pour ces critères.
        </Text>
      )}
      {entries.slice(0, count).map((e) => {
        const good = ["OK", "LIBRE", "OPEN"].includes(e.status),
          bad = [
            "DENIED",
            "ERREUR",
            "ANOMALIE",
            "HORS_LIGNE",
            "OCCUPEE",
            "RATE_LIMITED",
          ].includes(e.status);
        return (
          <View
            key={e.id}
            style={{
              paddingVertical: 13,
              borderTopWidth: 1,
              borderColor: "#e6ecf4",
              gap: 5,
            }}
          >
            <View style={s.row}>
              <Text style={s.bold}>{e.heading}</Text>
              {!!e.status && (
                <Text
                  style={{
                    fontSize: 12,
                    fontWeight: "700",
                    borderRadius: 12,
                    paddingVertical: 4,
                    paddingHorizontal: 10,
                    color: good ? c.green : bad ? c.red : c.blue,
                    backgroundColor: good
                      ? "#def8ed"
                      : bad
                        ? "#ffedef"
                        : "#edf3ff",
                  }}
                >
                  {nameOf(e.status)}
                </Text>
              )}
            </View>
            {!!e.message && (
              <Text style={{ color: c.ink, lineHeight: 20 }}>{e.message}</Text>
            )}
            <Text style={{ fontSize: 12, color: c.muted }}>
              {e.date ? new Date(e.date).toLocaleString("fr-FR") : ""}
              {e.detail ? "   ·   " + e.detail : ""}
            </Text>
          </View>
        );
      })}
      {count < entries.length && (
        <Action
          onPress={() => more(count + 10)}
          label="Afficher la suite"
          icon="chevron-down"
        />
      )}
    </View>
  );
}
