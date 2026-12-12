import { StyleSheet, Text, View } from "react-native";

export function StatCard({
  label,
  value,
  color,
  background,
}: {
  label: string;
  value: number;
  color: string;
  background: string;
}) {
  return (
    <View style={[styles.card, { backgroundColor: background }]}>
      <Text style={[styles.value, { color }]}>{value}</Text>
      <Text style={styles.label}>{label}</Text>
    </View>
  );
}
const styles = StyleSheet.create({
  card: { flex: 1, padding: 14, borderRadius: 12, gap: 4 },
  value: { fontSize: 28, fontWeight: "bold" },
  label: { fontSize: 13, color: "#475569" },
});
