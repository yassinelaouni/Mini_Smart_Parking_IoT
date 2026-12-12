import { Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { styles } from "../screens/tp0";

// Étape 1 : les cinq zones ne contiennent que View et Text.
// Le retour système ou le navigateur permet de revenir à l'étape 2.
export default function Maquette() {
  return (
    <SafeAreaView style={styles.safeArea}>
      <View style={styles.container}>
        <View style={styles.header}>
          <Text style={styles.title}>Smart Parking</Text>
          <Text style={styles.subtitle}>Campus FSTE · Maquette Flexbox</Text>
        </View>
        <View style={styles.searchInput}>
          <Text style={styles.subtitle}>[Zone 2 : Recherche]</Text>
        </View>
        <View style={styles.stats}>
          {[
            ["Total", "5", "#EBF3FF"],
            ["Libres", "3", "#E6F8F0"],
            ["Occupées", "2", "#FEE2E2"],
          ].map(([label, value, backgroundColor]) => (
            <View
              key={label}
              style={{
                flex: 1,
                padding: 14,
                borderRadius: 12,
                backgroundColor,
              }}
            >
              <Text style={styles.listTitle}>{value}</Text>
              <Text>{label}</Text>
            </View>
          ))}
        </View>
        <View style={styles.listZone}>
          <Text style={styles.listTitle}>[Zone 4 : Liste (flex: 1)]</Text>
        </View>
        <View style={styles.actions}>
          <View style={styles.primaryButton}>
            <Text style={styles.primaryText}>Voir sur la carte</Text>
          </View>
          <View style={styles.secondaryButton}>
            <Text style={styles.secondaryText}>
              Simuler changement statut P01
            </Text>
          </View>
        </View>
      </View>
    </SafeAreaView>
  );
}
