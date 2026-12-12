import { useState } from "react";
import { Modal, Pressable, ScrollView, Text, TextInput } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { s } from "./parking-styles";

type Props = {
  url: string;
  apiKey: string;
  onSave: (url: string, key: string) => void;
  onClose: () => void;
};

export function NetworkSettings({ url, apiKey, onSave, onClose }: Props) {
  const [draft, setDraft] = useState(url);
  const [draftKey, setDraftKey] = useState(apiKey);
  const [configError, setConfigError] = useState("");

  function saveSettings() {
    try {
      const parsed = new URL(draft.trim());
      if (
        !["http:", "https:"].includes(parsed.protocol) ||
        parsed.username ||
        parsed.password ||
        parsed.search ||
        parsed.hash ||
        !["", "/"].includes(parsed.pathname)
      ) throw new Error();
      onSave(parsed.origin, draftKey.trim());
    } catch {
      setConfigError("Saisis une adresse comme http://192.168.21.20:3000");
    }
  }

  return (
    <Modal animationType="slide" onRequestClose={onClose}>
      <SafeAreaView style={s.safe}>
        <ScrollView contentContainerStyle={s.settingsPage} keyboardShouldPersistTaps="handled">
          <Text style={s.settingsTitle}>Connexion au Fog</Text>
          <Text style={s.settingsHelp}>Utilise l’adresse Wi-Fi du PC qui exécute le serveur Fog.</Text>
          <Text style={s.fieldLabel}>Adresse du serveur</Text>
          <TextInput
            accessibilityLabel="Adresse du serveur Fog"
            autoCapitalize="none"
            autoCorrect={false}
            keyboardType="url"
            value={draft}
            onChangeText={setDraft}
            style={s.input}
          />
          <Text style={s.fieldLabel}>Clé API (si configurée)</Text>
          <TextInput
            accessibilityLabel="Clé API"
            secureTextEntry
            autoCapitalize="none"
            autoCorrect={false}
            value={draftKey}
            onChangeText={setDraftKey}
            style={s.input}
          />
          {!!configError && <Text style={s.errorText}>{configError}</Text>}
          <Pressable accessibilityRole="button" onPress={saveSettings} style={s.saveButton}>
            <Text style={s.saveButtonText}>Connecter</Text>
          </Pressable>
          <Pressable accessibilityRole="button" onPress={onClose} style={s.cancelButton}>
            <Text style={s.cancelButtonText}>Annuler</Text>
          </Pressable>
        </ScrollView>
      </SafeAreaView>
    </Modal>
  );
}
