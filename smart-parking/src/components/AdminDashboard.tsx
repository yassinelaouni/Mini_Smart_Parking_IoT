
import React, { useEffect, useState } from "react";

import {
    ActivityIndicator,
    Button,
    ScrollView,
    Text,
    View,
    TextInput
} from "react-native";


type Props = {
    token: string;
    onBack: () => void;
};

const CLOUD_URL =
    process.env.EXPO_PUBLIC_CLOUD_URL ||
    "http://localhost:4000";

export default function AdminDashboard({
    token,
    onBack
}: Props) {

    const [summary, setSummary] = useState<any>(null);

    const [events, setEvents] = useState<any[]>([]);

    const [logs, setLogs] = useState<any[]>([]);

    const [loading, setLoading] = useState(true);

    const [error, setError] = useState("");

    const [timeline, setTimeline] = useState<any[]>([]);
    const [anomalies, setAnomalies] = useState<any[]>([]);
    const [question, setQuestion] = useState("");
    const [answer, setAnswer] = useState("");
    const [sources, setSources] = useState<any[]>([]);

    const [hours, setHours] = useState(24);
    const [place, setPlace] = useState("");
    const [category, setCategory] = useState("");
    const [status, setStatus] = useState("");

    async function loadData() {
     try {
        setLoading(true);
        setError("");

        const headers = {
            Authorization: `Bearer ${token}`
        };
        const from = new Date(Date.now() - hours * 3600000).toISOString();
        const eventQuery = new URLSearchParams({ from, ...(place && { placeId: place }) });
        const logQuery = new URLSearchParams({ from, ...(category && { category }), ...(status && { status }) });

        const an = await fetch(
       `${CLOUD_URL}/api/analytics/anomalies`,
       { headers }
       );

       if (!an.ok) throw new Error("Erreur Anomalies");

       const anomalyData = await an.json();

       setAnomalies(anomalyData.anomalies);

        const [s, e, a, t] = await Promise.all([
            fetch(`${CLOUD_URL}/api/analytics/summary`, {
                headers
            }),

            fetch(`${CLOUD_URL}/api/events?${eventQuery}`, {
                headers
            }),

            fetch(`${CLOUD_URL}/api/audit?${logQuery}`, {
                headers
            }),

            fetch(`${CLOUD_URL}/api/analytics/timeline?from=${from}`, {
                headers
            })
        ]);

        if (!s.ok || !e.ok || !a.ok || !t.ok) {
            throw new Error("Erreur de chargement Cloud");
        }

        setSummary(await s.json());
        setEvents(await e.json());
        setLogs(await a.json());
        setTimeline(await t.json());

     } catch (err: any) {
        setError(err.message);

     } finally {
        setLoading(false);
     }
    
    }

    useEffect(() => {

        loadData();

        const timer = setInterval(loadData, 10000);

        return () => clearInterval(timer);

    }, [hours, place, category, status]);

    async function askChatbot() {
    
        try {
    
            const response = await fetch(
                `${CLOUD_URL}/api/chatbot`,
                {
                    method: "POST",
    
                    headers: {
                        "Content-Type": "application/json",
                        Authorization: `Bearer ${token}`
                    },
    
                    body: JSON.stringify({
                        question
                    })
                }
            );
    
            const data = await response.json();
    
            if (!response.ok) {
                throw new Error(data.error || "Erreur Chatbot");
            }
    
            setAnswer(data.answer);
            setSources(data.sources || []);
    
        } catch (error: any) {
    
            setAnswer(error.message);
            setSources([]);
        }
    }

    if (loading && !summary) {

        return (
            <View style={{ padding: 30 }}>
                <ActivityIndicator />
                <Text>Chargement Dashboard...</Text>
            </View>
        );
    }

    return (

        <ScrollView
            style={{ padding: 16 }}
            contentContainerStyle={{ gap: 14 }}
        >

            <Text style={{ fontSize: 26, fontWeight: "bold" }}>
                Smart Parking Admin
            </Text>

            <Text>Cloud Analytics Dashboard</Text>

            <Button title="Retour au Parking" onPress={onBack} />

            <Button title="Actualiser" onPress={loadData} />

            {!!error && (
                <Text style={{ color: "red" }}>
                    {error}
                </Text>
            )}

            <View style={{
                padding: 16,
                backgroundColor: "#e7f3eb",
                borderRadius: 12
            }}>

                <Text>Nombre total des événements</Text>

                <Text style={{ fontSize: 28, fontWeight: "bold" }}>
                    {summary?.totalEvents ?? 0}
                </Text>

            </View>

            <View style={{
                padding: 16,
                backgroundColor: "#e8eff9",
                borderRadius: 12
            }}>

                <Text>Places occupées actuellement</Text>

                <Text style={{ fontSize: 28, fontWeight: "bold" }}>
                    {summary?.occupied ?? 0}
                </Text>

            </View>

            <View style={{
                padding: 16,
                backgroundColor: "#f5eeee",
                borderRadius: 12
            }}>

                <Text>Places libres actuellement</Text>

                <Text style={{ fontSize: 28, fontWeight: "bold" }}>
                    {summary?.free ?? 0}
                </Text>

            </View>
            <Text style={{ fontSize: 20, fontWeight: "bold" }}>Filtres</Text>
            <Choices value={hours} onChange={setHours} options={[[1, "1 h"], [24, "24 h"], [168, "7 j"]]} />
            <Choices value={place} onChange={setPlace} options={[["", "Tout"], ["P1", "P1"], ["P2", "P2"], ["ACCESS", "Barrière"]]} />
            <Choices value={category} onChange={setCategory} options={["", "CONNEXION", "COUPURE", "TENTATIVE", "ERREUR"].map(c => [c, c || "Catégories"])} />
            <Choices value={status} onChange={setStatus} options={["", "OK", "DENIED", "RATE_LIMITED", "ANOMALIE"].map(c => [c, c || "Statuts"])} />

            <StateStrips events={events} />
            <TimelineChart data={timeline} />

            <Text style={{ fontSize: 20, fontWeight: "bold" }}>
             Anomalies détectées
            </Text>

        {anomalies.map((item, index) => (

         <View
          key={index}
          style={{
            padding: 12,
            borderRadius: 10,
            backgroundColor: "#fff0e5"
        }}
    >

        <Text style={{ fontWeight: "bold" }}>
            {item.type} · {item.severity}
        </Text>

        <Text>{item.description}</Text>

    </View>

))}

{anomalies.length === 0 && (
    <Text>Aucune anomalie détectée</Text>
)}
            <Text style={{ fontSize: 20, fontWeight: "bold" }}>
    Smart Parking Chatbot
</Text>

<TextInput
    value={question}
    onChangeText={setQuestion}
    placeholder="Posez une question..."
    style={{
        borderWidth: 1,
        borderColor: "#ccc",
        borderRadius: 10,
        padding: 12
    }}
/>

<Button
    title="Envoyer"
    onPress={askChatbot}
/>

<Text>{answer}</Text>

{sources.map((source, index) => (

    <View key={index} style={{ padding: 8 }}>

        <Text>{source.source || source.placeId}</Text>

        <Text>{source.message || source.eventType}</Text>

        {source.timestamp && (
            <Text>
                {new Date(source.timestamp).toLocaleString()}
            </Text>
        )}

    </View>

))}

            <Text style={{ fontSize: 20, fontWeight: "bold" }}>
                Historique IoT
            </Text>

            {events.map((event) => (

                <View
                    key={event.eventId}
                    style={{
                        padding: 12,
                        borderWidth: 1,
                        borderColor: "#ddd",
                        borderRadius: 10
                    }}
                >

                    <Text style={{ fontWeight: "bold" }}>
                        {event.placeId} · {event.eventType}
                    </Text>

                    <Text>
                        {JSON.stringify(event.value)}
                    </Text>

                    <Text>
                        {new Date(event.timestamp).toLocaleString()}
                    </Text>

                </View>

            ))}

            <Text style={{ fontSize: 20, fontWeight: "bold" }}>
                Audit Logs
            </Text>

            {logs.map((log) => (

                <View
                    key={log.eventId}
                    style={{
                        padding: 12,
                        borderBottomWidth: 1,
                        borderColor: "#ddd"
                    }}
                >

                    <Text style={{ fontWeight: "bold" }}>
                        {log.category} · {log.status}
                    </Text>

                    <Text>{log.source}</Text>

                    <Text>{log.message}</Text>

                    <Text>
                        {new Date(log.timestamp).toLocaleString()}
                    </Text>

                </View>

            ))}

        </ScrollView>
    );
}

function TimelineChart({ data }: { data: any[] }) {

    const max = Math.max(
        1,
        ...data.map(item => item.changes)
    );

    return (
        <View style={{ padding: 15, gap: 10 }}>

            <Text style={{
                fontSize: 18,
                fontWeight: "bold"
            }}>
                Activité par heure
            </Text>

            {data.map((item, index) => (

                <View key={index}>

                    <Text>
                        {item._id} · {item.changes} changements
                    </Text>

                    <View style={{
                        height: 12,
                        backgroundColor: "#e4e8ec",
                        borderRadius: 8
                    }}>

                        <View style={{
                            height: 12,
                            width: `${item.changes / max * 100}%`,
                            backgroundColor: "#26966b",
                            borderRadius: 8
                        }}/>

                    </View>

                </View>

            ))}

        </View>
    );
}

function Choices({ value, options, onChange }: { value: any; options: any[][]; onChange: (v: any) => void }) {
    return (
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
            {options.map(([v, label]) => (
                <Button key={label} title={label} color={v === value ? "#26966b" : "#7b8790"} onPress={() => onChange(v)} />
            ))}
        </View>
    );
}

// Suite chronologique des états : un bloc par changement, de gauche à droite.
function StateStrips({ events }: { events: any[] }) {
    const colors: Record<string, string> = { LIBRE: "#26966b", OCCUPEE: "#c0453b", HORS_LIGNE: "#9aa3aa" };
    return (
        <View style={{ gap: 8 }}>
            <Text style={{ fontSize: 18, fontWeight: "bold" }}>États des places (vert libre, rouge occupée, gris hors ligne)</Text>
            {["P1", "P2"].map(id => (
                <View key={id} style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
                    <Text>{id}</Text>
                    <View style={{ flex: 1, flexDirection: "row", height: 16, gap: 1 }}>
                        {events.filter(e => e.placeId === id && e.eventType === "ETAT").reverse().map(e => (
                            <View key={e.eventId} style={{ flex: 1, backgroundColor: colors[e.value?.etat] }} />
                        ))}
                    </View>
                </View>
            ))}
        </View>
    );
}
