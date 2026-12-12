import { StyleSheet, Text, View } from "react-native";
import { ParkingSpot } from "../data/parking";

export function ParkingSpotRow({ spot }: { spot: ParkingSpot }) {
  const free = spot.state === "Libre";
  return (
    <View
      style={styles.row}
      accessibilityLabel={`${spot.id}, ${spot.state}, à ${spot.distance}`}
    >
      <View style={styles.icon}>
        <Text style={styles.id}>{spot.id}</Text>
      </View>
      <View style={styles.details}>
        <Text style={styles.name}>Place {spot.id}</Text>
        <Text style={styles.distance}>À {spot.distance}</Text>
      </View>
      <View
        style={[
          styles.badge,
          { backgroundColor: free ? "#E6F8F0" : "#FEE2E2" },
        ]}
      >
        <Text
          style={{ color: free ? "#16704A" : "#B42332", fontWeight: "600" }}
        >
          {spot.state}
        </Text>
      </View>
    </View>
  );
}
const styles = StyleSheet.create({
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    paddingVertical: 15,
    borderBottomWidth: 1,
    borderBottomColor: "#F1F5F9",
  },
  icon: { backgroundColor: "#EBF3FF", borderRadius: 12, padding: 12 },
  id: { color: "#032B59", fontWeight: "bold" },
  details: { flex: 1, gap: 4 },
  name: { color: "#032B59", fontWeight: "600", fontSize: 15 },
  distance: { color: "#64748B", fontSize: 13 },
  badge: { padding: 8, borderRadius: 8 },
});
