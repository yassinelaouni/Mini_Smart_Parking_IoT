import React, { useEffect, useState, useRef } from "react";
import {
  View,
  Text,
  ScrollView,
  TextInput,
  ActivityIndicator,
  useWindowDimensions,
} from "react-native";
import Icon from "@expo/vector-icons/MaterialCommunityIcons";
import { s } from "../../components/overview-styles";
import { colors as c } from "../../components/parking-styles";
import { Action, Filter, Feed, nameOf } from "./ParkingControls";
const base = process.env.EXPO_PUBLIC_CLOUD_URL || "http://localhost:4000";
const tabs = ["Synthèse", "Historique", "Audit", "Assistant"];
type EventRow = {
  eventId: string;
  timestamp: string;
  source: string;
  placeId: string;
  eventType: string;
  value: {
    etat?: string;
    barrier?: string;
    distance?: number;
    occupation?: number;
  };
};
type Log = {
  eventId: string;
  timestamp: string;
  category: string;
  status: string;
  source: string;
  message: string;
};
type Series = { _id: string; changes: number };
type Data = {
  summary: {
    free: number;
    occupied: number;
    totalEvents: number;
    offline: number;
  };
  events: EventRow[];
  logs: Log[];
  timeline: Series[];
  alerts: { description: string; severity: string; type: string }[];
  time: Date;
};
function Chart({
  series,
  hours,
  time,
}: {
  series: Series[];
  hours: number;
  time: Date;
}) {
  const step = hours === 168 ? 24 : 1;
  const start = new Date(time);
  start.setMinutes(0, 0, 0);
  if (step === 24) start.setHours(0);
  const bars = Array.from({ length: Math.ceil(hours / step) + 1 }, (_, i) => {
    const d = new Date(+start - (hours - i * step) * 3600000);
    return {
      label:
        step === 24
          ? d.toLocaleDateString("fr-FR", { day: "numeric", month: "short" })
          : d.getHours() + "h",
      count: 0,
    };
  });
  for (const row of series) {
    const date = Date.parse(row._id.replace(" ", "T") + ":00Z");
    const i = Math.floor(
      (date - Number(start) + hours * 3600000) / (step * 3600000),
    );
    if (bars[i]) bars[i].count += row.changes;
  }
  const max = Math.max(1, ...bars.map((b) => b.count));
  return (
    <View style={{ gap: 10 }}>
      <Text style={s.note}>Changements d’état · P1 et P2</Text>
      <View
        style={{
          height: 142,
          flexDirection: "row",
          alignItems: "flex-end",
          justifyContent: "space-around",
          gap: 3,
        }}
      >
        {[0, 1, 2, 3].map((k) => (
          <View
            key={k}
            style={{
              position: "absolute",
              left: 0,
              right: 0,
              bottom: k * 36,
              height: 1,
              backgroundColor: "#e6edf8",
            }}
          />
        ))}
        {bars.map((b, i) => (
          <View
            key={i}
            accessible
            accessibilityLabel={b.label + " · " + b.count}
            style={{ flex: 1, alignItems: "center", gap: 4, maxWidth: 68 }}
          >
            {b.count > 0 && (
              <Text
                numberOfLines={1}
                style={{
                  color: c.blue,
                  fontSize: 11,
                  fontWeight: "700",
                  minWidth: 24,
                  textAlign: "center",
                }}
              >
                {b.count}
              </Text>
            )}
            <View
              style={{
                height: b.count ? Math.max(6, (b.count / max) * 108) : 3,
                width: "88%",
                backgroundColor: b.count ? c.blue : "#cedbef",
                borderTopLeftRadius: 5,
                borderTopRightRadius: 5,
              }}
            />
          </View>
        ))}
      </View>
      <View style={s.row}>
        {bars
          .filter((_, i) =>
            hours === 24
              ? i % 6 === 0
              : hours === 168
                ? i % 2 === 0 || i === 7
                : true,
          )
          .map((b, i) => (
            <Text key={i} style={{ color: c.muted, fontSize: 12 }}>
              {b.label}
            </Text>
          ))}
      </View>
    </View>
  );
}
export default function AdminDashboard({
  token,
  onBack,
}: {
  token: string;
  onBack: () => void;
}) {
  const narrow = useWindowDimensions().width < 740;
  const [tab, select] = useState(0),
    [hours, range] = useState(24),
    [place, spot] = useState(""),
    [category, kind] = useState(""),
    [status, result] = useState("");
  const [data, set] = useState<Data>(),
    [error, fail] = useState(""),
    [refresh, reload] = useState(0),
    [busy, wait] = useState(false);
  const [q, type] = useState(""),
    [asking, askBusy] = useState(false),
    [answer, reply] = useState(""),
    [sources, cite] = useState<Log[]>([]);
  const scroll = useRef<React.ComponentRef<typeof ScrollView>>(null);
  function go(i: number) {
    select(i);
    scroll.current?.scrollTo({ y: 0, animated: false });
  }
  useEffect(() => {
    let alive = true,
      running = false;
    async function load() {
      if (running) return;
      running = true;
      wait(true);
      const time = new Date(),
        from = new Date(+time - hours * 3600000).toISOString();
      try {
        const [summary, events, logs, timeline, alerts] = await Promise.all(
          [
            "analytics/summary",
            "events?from=" + from + "&placeId=" + (tab === 1 ? place : ""),
            "audit?from=" +
              from +
              "&category=" +
              category +
              "&status=" +
              status,
            "analytics/timeline?from=" + from,
            "analytics/anomalies",
          ].map(async (path) => {
            const r = await fetch(base + "/api/" + path, {
              headers: { Authorization: "Bearer " + token },
            });
            if (!r.ok) throw Error();
            return r.json();
          }),
        );
        if (alive) {
          set({
            summary,
            events,
            logs,
            timeline,
            alerts: alerts.anomalies,
            time,
          });
          fail("");
        }
      } catch {
        if (alive)
          fail(
            "Chargement impossible. Vérifiez la connexion au Cloud et votre accès.",
          );
      } finally {
        running = false;
        if (alive) wait(false);
      }
    }
    load();
    const handle = setInterval(load, 10000);
    return () => {
      alive = false;
      clearInterval(handle);
    };
  }, [tab, token, refresh, hours, place, category, status]);
  async function ask(question: string) {
    if (asking || !question.trim()) return;
    type(question);
    askBusy(true);
    reply("");
    cite([]);
    try {
      const r = await fetch(base + "/api/chatbot", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: "Bearer " + token,
        },
        body: JSON.stringify({ question }),
      });
      const d = await r.json();
      reply(r.ok ? d.answer : d.error || "Question non reconnue.");
      cite(d.sources || []);
    } catch {
      reply("L’assistant est indisponible. Réessayez dans un instant.");
    } finally {
      askBusy(false);
    }
  }
  const m = data?.summary;
  const entries = (data?.events || []).map((e) => ({
    id: e.eventId,
    heading: e.placeId === "ACCESS" ? "Barrière" : e.placeId,
    status: e.value?.etat || e.value?.barrier || "",
    date: e.timestamp,
    detail: e.source,
    message: [
      e.value?.distance != null
        ? Number(e.value.distance.toFixed(1)) + " cm"
        : "",
      e.value?.occupation != null
        ? "Occupation : " + e.value.occupation + "/2"
        : "",
    ]
      .filter(Boolean)
      .join("  ·  "),
  }));
  const metrics = [
    ["Places libres", m?.free, "parking", c.green, "#def8ed"],
    ["Occupées", m?.occupied, "car", c.blue, "#eaf1ff"],
    ["Hors ligne", m?.offline, "wifi-off", "#9a590c", "#fff3dc"],
    ["Total événements", m?.totalEvents, "pulse", "#6a48b7", "#f1edff"],
  ] as const;
  return (
    <View style={s.safe}>
      <View style={{ backgroundColor: "#142e56" }}>
        <View style={[s.page, s.row, { paddingVertical: 16 }]}>
          <View style={s.inline}>
            <Icon name="parking" size={27} color="#76f1c4" />
            <Text style={{ color: "white", fontSize: 19, fontWeight: "800" }}>
              Smart Parking
            </Text>
          </View>
          <Action label="Retour" icon="arrow-left" onPress={onBack} />
        </View>
      </View>
      <ScrollView
        ref={scroll}
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={[s.page, { paddingVertical: 20, gap: 16 }]}
      >
        <View style={s.row}>
          <View style={{ gap: 4 }}>
            <Text style={s.title}>Administration</Text>
            <Text style={s.note}>
              {data
                ? "Mise à jour à " + data.time.toLocaleTimeString("fr-FR")
                : "Données Cloud"}
            </Text>
          </View>
          <Action
            compact
            icon="refresh"
            label="Actualiser"
            disabled={busy}
            onPress={() => reload(refresh + 1)}
          />
        </View>
        <View style={s.statsRow}>
          {tabs.map((t, i) => (
            <Action
              compact
              key={t}
              active={tab === i}
              label={t}
              onPress={() => go(i)}
            />
          ))}
        </View>
        {!!error && (
          <Text
            accessibilityRole="alert"
            style={[s.errorBox, { color: c.red }]}
          >
            {error}
          </Text>
        )}
        {!data && !error && <ActivityIndicator />}
        {tab === 0 && data && (
          <>
            <View style={{ flexDirection: "row", gap: 10, flexWrap: "wrap" }}>
              {metrics.map(([title, v, icon, color, bg]) => (
                <View
                  key={title}
                  style={[
                    s.card,
                    {
                      flexGrow: 1,
                      flexBasis: narrow ? "45%" : "22%",
                      padding: 14,
                      gap: 6,
                    },
                  ]}
                >
                  <View style={s.row}>
                    <Text style={[s.title, { fontSize: 30 }]}>{v ?? "—"}</Text>
                    <View
                      style={{
                        padding: 7,
                        borderRadius: 10,
                        backgroundColor: bg,
                      }}
                    >
                      <Icon name={icon} color={color} size={21} />
                    </View>
                  </View>
                  <Text style={s.note}>{title}</Text>
                </View>
              ))}
            </View>
          </>
        )}
        {tab !== 3 && (
          <View style={s.statsRow}>
            <Text style={s.note}>Période</Text>
            {[1, 24, 168].map((h) => (
              <Action
                key={h}
                compact
                label={h === 168 ? "7 jours" : h + " h"}
                active={hours === h}
                onPress={() => range(h)}
              />
            ))}
          </View>
        )}
        {tab === 0 && data && (
          <>
            <View style={{ flexDirection: narrow ? "column" : "row", gap: 14 }}>
              <View style={[s.card, !narrow && { flex: 1.6 }]}>
                <Text style={s.barrierTitle}>Activité du parking</Text>
                <Chart series={data.timeline} time={data.time} hours={hours} />
              </View>
              <View style={[s.card, !narrow && { flex: 1 }]}>
                <Text style={s.barrierTitle}>Anomalies · 1 h</Text>
                {!data.alerts.length && (
                  <View
                    style={{
                      alignItems: "center",
                      paddingVertical: 24,
                      gap: 10,
                    }}
                  >
                    <Icon
                      name="shield-check-outline"
                      size={42}
                      color={c.green}
                    />
                    <Text style={s.bold}>Aucune anomalie</Text>
                  </View>
                )}
                {Array.from(new Set(data.alerts.map(a=>a.type))).map(type=>{
                  const rows=data.alerts.filter(a=>a.type===type);
                  const cuts=type==="REPEATED_CUTS";
                  const color=cuts?c.red:"#915308";
                  return <View key={type} style={{gap:5,padding:12,borderRadius:12,backgroundColor:cuts?"#fff0f1":"#fff6df"}}>
                    <View style={s.inline}>
                      <Icon name={cuts?"wifi-off":"pulse"} size={18} color={color}/>
                      <Text style={{fontWeight:"700",color}}>{cuts?"Coupures répétées":type==="FLAPPING"?"Oscillations rapides":type}</Text>
                    </View>
                    <Text style={s.note}>{rows.map(a=>nameOf(a.description.split(":")[0].trim())).join(" · ")}</Text>
                  </View>
                })}
                <Action
                  label="Interroger l’assistant"
                  icon="message-outline"
                  onPress={() => go(3)}
                />
              </View>
            </View>
            <View style={s.card}>
              <View style={s.row}>
                <Text style={s.barrierTitle}>Derniers événements</Text>
                <Action compact label="Historique" onPress={() => go(1)} />
              </View>
              <Feed entries={entries.slice(0, 4)} />
            </View>
          </>
        )}
        {tab === 1 && (
          <View style={s.card}>
            <Text style={s.barrierTitle}>
              Historique des places et de la barrière
            </Text>
            <Filter
              label="Source"
              items={["", "P1", "P2", "ACCESS"]}
              value={place}
              change={spot}
            />
            {["P1", "P2"]
              .filter((id) => !place || place === id)
              .map((id) => {
                const rows = entries.filter((e) => e.heading === id).reverse();
                return (
                  rows.length > 0 && (
                    <View key={id} style={s.inline}>
                      <Text style={s.bold}>{id}</Text>
                      <View
                        style={{
                          flex: 1,
                          flexDirection: "row",
                          height: 14,
                          overflow: "hidden",
                          borderRadius: 5,
                        }}
                      >
                        {rows.map((r) => (
                          <View
                            key={r.id}
                            style={{
                              flex: 1,
                              backgroundColor:
                                r.status === "LIBRE"
                                  ? c.green
                                  : r.status === "OCCUPEE"
                                    ? c.red
                                    : "#a8b3c5",
                            }}
                          />
                        ))}
                      </View>
                    </View>
                  )
                );
              })}
            {place !== "ACCESS" && (
              <Text style={s.note}>
                Du plus ancien au plus récent · Vert libre, rouge occupée, gris
                hors ligne
              </Text>
            )}
            <Feed key={place + hours} entries={entries} />
          </View>
        )}
        {tab === 2 && (
          <View style={s.card}>
            <Text style={s.barrierTitle}>Journal du Cloud</Text>
            <Filter
              label="Type"
              items={["", "CONNEXION", "COUPURE", "TENTATIVE", "ERREUR"]}
              value={category}
              change={kind}
            />
            <Filter
              label="Statut"
              items={["", "OK", "DENIED", "RATE_LIMITED", "ANOMALIE"]}
              value={status}
              change={result}
            />
            <Feed
              key={category + status + hours}
              entries={(data?.logs || []).map((l) => ({
                id: l.eventId,
                heading: l.source + " · " + nameOf(l.category),
                date: l.timestamp,
                status: l.status,
                message: l.message,
              }))}
            />
          </View>
        )}
        {tab === 3 && (
          <View style={s.card}>
            <Text style={s.barrierTitle}>Assistant du parking</Text>
            <Text style={s.note}>
              Posez une question sur l’historique. Sans période précisée, la
              recherche couvre les dernières 24 heures.
            </Text>
            <View style={s.statsRow}>
              {[
                "Résume l’activité aujourd’hui",
                "Pourquoi les refus ?",
                "Coupures sur 7 jours",
                "Oscillations de P1",
              ].map((v) => (
                <Action
                  compact
                  key={v}
                  label={v}
                  disabled={asking}
                  onPress={() => ask(v)}
                />
              ))}
            </View>
            <TextInput
              style={s.input}
              value={q}
              onChangeText={type}
              placeholder="Votre question…"
              accessibilityLabel="Votre question"
              onSubmitEditing={() => ask(q)}
            />
            <Action
              icon="send"
              active
              label="Envoyer"
              disabled={!q.trim() || asking}
              onPress={() => ask(q)}
            />
            {asking && <ActivityIndicator />}
            {!!answer && (
              <Text
                style={{
                  backgroundColor: "#eef4ff",
                  borderRadius: 12,
                  padding: 16,
                  color: c.ink,
                  lineHeight: 23,
                }}
              >
                {answer}
              </Text>
            )}
            {sources.length > 0 && (
              <>
                <Text style={s.bold}>Sources</Text>
                <Feed
                  entries={sources.map((v, i) => ({
                    id: String(i),
                    heading: v.source || "Parking",
                    date: v.timestamp,
                    message: v.message,
                    status: "",
                  }))}
                />
              </>
            )}
          </View>
        )}
      </ScrollView>
    </View>
  );
}
