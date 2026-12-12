import { useState } from "react";
import {
  Alert,
  FlatList,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { Link } from "expo-router";
import { PARKING_DATA } from "../../data/parking";
import { StatCard } from "../../components/StatCard";
import { ParkingSpotRow } from "../../components/ParkingSpotRow";

export default function Index() {
  const [spots, setSpots] = useState(PARKING_DATA);
  const [query, setQuery] = useState("");
  const free = spots.filter((spot) => spot.state === "Libre").length;
  const filtered = spots.filter((spot) =>
    spot.id.toLowerCase().includes(query.trim().toLowerCase()),
  );
  function showMap() {
    const message = "Ouverture de la carte… (simulation du TP0)";
    if (Platform.OS === "web") window.alert(message);
    else Alert.alert("Smart Parking", message);
  }
  return (
    <SafeAreaView style={styles.safeArea}>
      <View style={styles.container}>
        <View style={styles.header}>
          <Text style={styles.eyebrow}>PARKING CONNECTÉ</Text>
          <Text style={styles.title}>Smart Parking</Text>
          <Text style={styles.subtitle}>Campus FSTE · Trouvez votre place</Text>
          <Link href="/maquette" style={styles.link}>
            Voir la maquette Flexbox · Étape 1
          </Link>
        </View>
        <TextInput
          accessibilityLabel="Rechercher une place"
          style={styles.searchInput}
          placeholder="Rechercher une place (ex. P01)..."
          placeholderTextColor="#94A3B8"
          value={query}
          onChangeText={setQuery}
          autoCorrect={false}
          autoCapitalize="characters"
          returnKeyType="search"
        />
        <View style={styles.stats}>
          <StatCard
            label="Total"
            value={spots.length}
            color="#0066FF"
            background="#EBF3FF"
          />
          <StatCard
            label="Libres"
            value={free}
            color="#16704A"
            background="#E6F8F0"
          />
          <StatCard
            label="Occupées"
            value={spots.length - free}
            color="#B42332"
            background="#FEE2E2"
          />
        </View>
        <View style={styles.listZone}>
          <View style={styles.listHeader}>
            <Text style={styles.listTitle}>Places de parking</Text>
            <Text style={styles.subtitle}>
              {filtered.length} / {spots.length}
            </Text>
          </View>
          <FlatList
            style={styles.list}
            data={filtered}
            keyExtractor={(item) => item.id}
            renderItem={({ item }) => <ParkingSpotRow spot={item} />}
            keyboardShouldPersistTaps="handled"
            keyboardDismissMode="on-drag"
            ListEmptyComponent={
              <Text style={styles.empty}>
                Aucune place ne correspond à « {query.trim()} ».
              </Text>
            }
          />
        </View>
        <View style={styles.actions}>
          <Pressable
            accessibilityRole="button"
            onPress={showMap}
            style={({ pressed }) => [
              styles.primaryButton,
              pressed && styles.pressed,
            ]}
          >
            <Text style={styles.primaryText}>Voir sur la carte</Text>
          </Pressable>
          <Pressable
            accessibilityRole="button"
            onPress={() =>
              setSpots((previous) =>
                previous.map((spot) =>
                  spot.id === "P01"
                    ? {
                        ...spot,
                        state: spot.state === "Libre" ? "Occupée" : "Libre",
                      }
                    : spot,
                ),
              )
            }
            style={({ pressed }) => [
              styles.secondaryButton,
              pressed && styles.pressed,
            ]}
          >
            <Text style={styles.secondaryText}>
              Simuler changement statut P01
            </Text>
          </Pressable>
        </View>
      </View>
    </SafeAreaView>
  );
}
export const styles = StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: "#F8FBFF" },
  container: {
    flex: 1,
    padding: 16,
    gap: 16,
    width: "100%",
    maxWidth: 620,
    alignSelf: "center",
  },
  header: { gap: 6 },
  eyebrow: {
    fontSize: 10,
    fontWeight: "700",
    letterSpacing: 2,
    color: "#0066FF",
  },
  title: { fontSize: 24, fontWeight: "bold", color: "#032B59" },
  subtitle: { color: "#64748B", fontSize: 13 },
  link: { color: "#0066FF", fontSize: 12, paddingVertical: 4 },
  searchInput: {
    backgroundColor: "#FFFFFF",
    borderRadius: 12,
    borderWidth: 1,
    borderColor: "#E2E8F0",
    padding: 12,
    color: "#032B59",
    fontSize: 14,
  },
  stats: { flexDirection: "row", justifyContent: "space-between", gap: 10 },
  listZone: {
    flex: 1,
    minHeight: 0,
    backgroundColor: "#FFFFFF",
    borderRadius: 16,
    borderWidth: 1,
    borderColor: "#E2E8F0",
    padding: 16,
  },
  listHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: 6,
  },
  listTitle: { color: "#032B59", fontSize: 16, fontWeight: "700" },
  list: { flex: 1 },
  empty: { color: "#64748B", paddingVertical: 24, lineHeight: 22 },
  actions: { gap: 10 },
  primaryButton: {
    backgroundColor: "#0066FF",
    borderRadius: 12,
    padding: 14,
    alignItems: "center",
  },
  secondaryButton: {
    backgroundColor: "#FFFFFF",
    borderWidth: 1,
    borderColor: "#0066FF",
    borderRadius: 12,
    padding: 14,
    alignItems: "center",
  },
  primaryText: { color: "#FFFFFF", fontWeight: "600", textAlign: "center" },
  secondaryText: { color: "#0066FF", fontWeight: "600", textAlign: "center" },
  pressed: { opacity: 0.7 },
});
