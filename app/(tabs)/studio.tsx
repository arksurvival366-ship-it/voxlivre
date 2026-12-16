import { Platform, Pressable, View } from "react-native";
import { router, useLocalSearchParams } from "expo-router";
import Slider from "@react-native-community/slider";
import {
  Button,
  C,
  Card,
  F,
  Header,
  Icon,
  Notice,
  Pill,
  Screen,
  SectionLabel,
  Txt,
  s,
} from "@/components/vox/ui";
import { useApp } from "@/state/app-context";
import { VOICES } from "@/domain/library";
import type { NarrationSettings } from "@/domain/models";

function Setting({
  label,
  value,
  min,
  max,
  step,
  onChange,
  display,
  left,
  right,
  disabled = false,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  onChange: (n: number) => void;
  display: string;
  left: string;
  right: string;
  disabled?: boolean;
}) {
  return (
    <View style={{ marginBottom: 18 }}>
      <View
        style={[s.row, { justifyContent: "space-between", marginBottom: 5 }]}
      >
        <Txt style={s.label}>{label}</Txt>
        <Txt style={{ color: C.mauve, fontFamily: F.semi, fontSize: 12 }}>
          {display}
        </Txt>
      </View>
      <Slider
        accessibilityLabel={label}
        style={{ height: 34, width: "100%" }}
        minimumValue={min}
        maximumValue={max}
        step={step}
        value={value}
        onValueChange={onChange}
        disabled={disabled}
        minimumTrackTintColor={C.purple}
        maximumTrackTintColor={C.border}
        thumbTintColor={C.mauve}
      />
      <View style={[s.row, { justifyContent: "space-between" }]}>
        <Txt style={{ fontSize: 10, color: C.dim }}>{left}</Txt>
        <Txt style={{ fontSize: 10, color: C.dim }}>{right}</Txt>
      </View>
    </View>
  );
}
export default function StudioScreen() {
  const app = useApp();
  const params = useLocalSearchParams<{ bookId?: string }>();
  const draft = app.data.settings;
  const bookId =
    params.bookId ?? app.data.selectedBookId ?? app.data.books[0]?.id ?? "";
  const customVoiceChoices = app.nativeVoices.filter((voice) => voice.id.startsWith("qwen:"));
  const installedNarrators = app.nativeVoices.filter((voice) => !voice.id.startsWith("qwen:"));
  const voiceChoices: { id: string; name: string; language: string; description: string; tag: string }[] = installedNarrators.length
    ? installedNarrators.map((voice) => ({ ...voice, description: `${voice.id.startsWith("neural:") ? "Voix neuronale locale" : "Voix Android hors ligne"} · ${voice.language}`, tag: "Installée" }))
    : VOICES.map((voice) => ({ ...voice, language: "fr-FR" }));
  const qwenModelPercent = app.qwenModelProgress ?? (app.qwenModelStatus.totalBytes > 0
    ? Math.round(app.qwenModelStatus.downloadedBytes / app.qwenModelStatus.totalBytes * 100)
    : 0);
  const patch = (key: keyof NarrationSettings, value: string | number) => {
    const next = { ...app.data.settings, [key]: value } as NarrationSettings;
    app.saveSettings(next, false);
  };
  function prepare() {
    const book = app.data.books.find((b) => b.id === bookId);
    if (!book) {
      app.notify(
        "Un livre d’abord",
        "Importez un EPUB ou un PDF dans la bibliothèque pour préparer une conversion.",
      );
      return;
    }
    app.prepare(book, draft);
    router.push("/conversions");
  }
  return (
    <Screen>
      <Header
        title="Studio"
        subtitle="Donnez le ton à vos histoires."
        action={
          <View style={s.iconButton}>
            <Icon name="mic-outline" color={C.purple} />
          </View>
        }
      />
      <Txt
        style={{
          fontFamily: F.bold,
          fontSize: 26,
          lineHeight: 35,
          letterSpacing: -0.7,
        }}
      >
        Chaque histoire{"\n"}mérite{" "}
        <Txt style={{ fontFamily: F.bold, fontSize: 26, color: C.mauve }}>
          sa voix.
        </Txt>
      </Txt>
      <SectionLabel right={<Pill label="PRÉRÉGLAGES" color={C.mauve} />}>
        Voix de narration
      </SectionLabel>
      <View style={{ gap: 10 }}>
        {voiceChoices.map((voice, i) => (
          <Pressable
            accessibilityRole="radio"
            accessibilityLabel={voice.name + (app.nativeVoices.length ? ", voix locale installée" : ", profil futur indisponible")}
            accessibilityState={{ checked: draft.voiceId === voice.id }}
            onPress={() => patch("voiceId", voice.id)}
            key={voice.id}
            style={{
              padding: 14,
              borderRadius: 17,
              borderWidth: 1,
              borderColor: draft.voiceId === voice.id ? "#A77AED" : C.border,
              backgroundColor: draft.voiceId === voice.id ? "#271D38" : C.panel,
            }}
          >
            <View style={s.row}>
              <View
                style={{
                  width: 42,
                  height: 42,
                  borderRadius: 14,
                  backgroundColor: ["#493252", "#31344C", "#433044"][i % 3],
                  alignItems: "center",
                  justifyContent: "center",
                }}
              >
                <Icon
                  name="radio-outline"
                  color={["#D7B2E6", "#B9B8E1", "#DEB4CD"][i % 3]}
                  size={24}
                />
              </View>
              <View style={{ flex: 1 }}>
                <View style={[s.row, { gap: 8 }]}>
                  <Txt style={{ fontFamily: F.semi, fontSize: 14 }}>
                    {voice.name}
                  </Txt>
                  <Txt style={{ fontSize: 9, color: C.dim }}>{app.nativeVoices.length ? voice.language : "FR"}</Txt>
                </View>
                <Txt style={{ fontSize: 11, color: C.muted, marginTop: 4 }}>
                  {voice.description}
                </Txt>
              </View>
              <View
                style={{
                  width: 18,
                  height: 18,
                  borderRadius: 10,
                  borderWidth: 1.5,
                  borderColor: draft.voiceId === voice.id ? C.purple : C.dim,
                  alignItems: "center",
                  justifyContent: "center",
                }}
              >
                {draft.voiceId === voice.id && (
                  <View
                    style={{
                      width: 8,
                      height: 8,
                      borderRadius: 5,
                      backgroundColor: C.purple,
                    }}
                  />
                )}
              </View>
            </View>
          </Pressable>
        ))}
      </View>
      <SectionLabel right={<Pill label="PACKS TÉLÉCHARGEABLES" color={C.mauve} />}>
        Voix neuronales françaises
      </SectionLabel>
      {app.voicePacks.length ? (
        <View style={{ gap: 10 }}>
          {app.voicePacks.map((pack) => (
            <Card key={pack.id} style={{ padding: 14 }}>
              <View style={[s.row, { alignItems: "flex-start", marginBottom: 10 }]}>
                <View style={{ flex: 1 }}>
                  <Txt style={{ fontFamily: F.semi, fontSize: 14 }}>{pack.name}</Txt>
                  <Txt style={{ color: C.muted, fontSize: 11, lineHeight: 17, marginTop: 4 }}>{pack.description}</Txt>
                  <Txt style={{ color: C.dim, fontSize: 10, marginTop: 4 }}>{pack.voices.length} profil(s) féminin(s) dans ce pack</Txt>
                </View>
                <Pill label={pack.installed ? "Installé" : "À télécharger"} color={pack.installed ? C.green : C.amber} />
              </View>
              <Button
                label={pack.installed ? "Supprimer le pack" : "Télécharger la voix"}
                secondary={pack.installed}
                icon={pack.installed ? "trash-outline" : "cloud-download-outline"}
                busy={app.voicePackBusy === pack.id}
                disabled={!!app.voicePackBusy || Platform.OS !== "android" || app.data.tasks.some((task) => task.status === "running")}
                onPress={() => pack.installed ? void app.deleteVoicePack(pack.id) : void app.downloadVoicePack(pack.id)}
              />
            </Card>
          ))}
        </View>
      ) : (
        <Notice text={Platform.OS === "android" ? "Les packs neuronaux seront disponibles dans une build Android personnalisée, après installation du moteur sherpa-onnx." : "Les packs neuronaux sont téléchargeables uniquement depuis l'application Android installée."} />
      )}
      <Notice text={app.nativeVoices.length ? `${app.nativeVoices.length} voix française(s) locale(s) installée(s). Les voix neuronales gardent leur timbre propre et fonctionnent sans réseau après téléchargement.` : Platform.OS === "android" ? "Aucune voix française locale installée. Téléchargez un pack neuronal ou installez les données vocales françaises Android." : "La prévisualisation web ne peut pas télécharger ni utiliser les modèles vocaux Android."} />
      <SectionLabel right={<Pill label="CLONAGE LOCAL" color={C.mauve} />}>
        Modèle de voix personnelles
      </SectionLabel>
      <Card style={{ padding: 14 }}>
        <View style={[s.row, { alignItems: "flex-start", marginBottom: 10 }]}>
          <View style={{ flex: 1 }}>
            <Txt style={{ fontFamily: F.semi, fontSize: 14 }}>Qwen3-TTS · 0.6B Base</Txt>
            <Txt style={{ color: C.muted, fontSize: 11, lineHeight: 17, marginTop: 4 }}>
              Clonage vocal multilingue, dont le français. Téléchargement initial d'environ 884 Mo ; génération et profils ensuite conservés sur le téléphone.
            </Txt>
            <Txt style={{ color: C.dim, fontSize: 10, marginTop: 5 }}>
              {app.qwenModelStatus.installed ? "Modèle installé · utilisable hors connexion" : app.voicePackBusy === "qwen-model" ? `Téléchargement en cours · ${qwenModelPercent}%` : qwenModelPercent > 0 ? `Téléchargement partiel · ${qwenModelPercent}%` : "Modèle non installé"}
            </Txt>
          </View>
          <Pill label={app.qwenModelStatus.installed ? "Prêt" : "À installer"} color={app.qwenModelStatus.installed ? C.green : C.amber} />
        </View>
        {!app.qwenModelStatus.installed ? (
          <Button
            label="Télécharger le modèle · 884 Mo"
            icon="cloud-download-outline"
            busy={app.voicePackBusy === "qwen-model"}
            disabled={!!app.voicePackBusy || Platform.OS !== "android"}
            onPress={() => void app.downloadQwenModel()}
          />
        ) : (
          <Button
            label="Importer une voix MP3"
            icon="add-circle-outline"
            busy={app.voicePackBusy === "qwen-create"}
            disabled={!!app.voicePackBusy || Platform.OS !== "android"}
            onPress={() => void app.importCustomVoice()}
          />
        )}
      </Card>
      <SectionLabel right={<Pill label={String(customVoiceChoices.length)} color={C.mauve} />}>
        Mes voix personnelles
      </SectionLabel>
      {customVoiceChoices.length ? (
        <View style={{ gap: 9 }}>
          {customVoiceChoices.map((voice, index) => (
            <View
              key={voice.id}
              style={{
                padding: 13,
                borderRadius: 16,
                borderWidth: 1,
                borderColor: draft.voiceId === voice.id ? C.purple : C.border,
                backgroundColor: draft.voiceId === voice.id ? "#271D38" : C.panel,
              }}
            >
              <View style={s.row}>
                <Pressable
                  accessibilityRole="radio"
                  accessibilityLabel={voice.name + ", voix personnelle"}
                  accessibilityState={{ checked: draft.voiceId === voice.id }}
                  onPress={() => patch("voiceId", voice.id)}
                  style={[s.row, { flex: 1 }]}
                >
                  <View style={{
                    width: 40, height: 40, borderRadius: 13,
                    backgroundColor: ["#493252", "#31344C", "#433044"][index % 3],
                    alignItems: "center", justifyContent: "center",
                  }}>
                    <Icon name="person-circle-outline" color={C.mauve} size={23} />
                  </View>
                  <View style={{ flex: 1 }}>
                    <Txt style={{ fontFamily: F.semi, fontSize: 13 }}>{voice.name}</Txt>
                    <Txt style={{ color: C.muted, fontSize: 10, marginTop: 3 }}>Qwen3 · {voice.language} · hors connexion</Txt>
                  </View>
                  {draft.voiceId === voice.id && <Icon name="checkmark-circle" color={C.purple} size={20} />}
                </Pressable>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={"Supprimer " + voice.name}
                  onPress={() => void app.deleteCustomVoice(voice.id)}
                  disabled={!!app.voicePackBusy}
                  style={{ padding: 8, opacity: app.voicePackBusy ? 0.45 : 1 }}
                >
                  <Icon name="trash-outline" color={C.muted} size={19} />
                </Pressable>
              </View>
            </View>
          ))}
        </View>
      ) : (
        <Notice text={app.qwenModelStatus.installed ? "Aucune voix personnelle enregistrée. Importe un MP3 clair de 3 à 30 secondes contenant une seule voix." : "Installe d'abord le modèle Qwen3-TTS, puis importe un court échantillon MP3 pour créer ton premier profil vocal."} />
      )}
      <Notice text="Importe uniquement ta propre voix ou une voix pour laquelle tu as l'autorisation explicite. Pour un résultat propre, utilise un extrait sans musique, sans bruit et avec une seule personne qui parle." />
      <SectionLabel>Réglages de narration</SectionLabel>
      <Card style={{ paddingBottom: 0 }}>
        <Setting
          label="Vitesse de narration"
          value={draft.rate}
          min={0.5}
          max={2}
          step={0.05}
          onChange={(v) => patch("rate", v)}
          display={draft.rate.toFixed(2).replace(".", ",") + "×"}
          left="Posée"
          right="Rapide"
          disabled={draft.voiceId.startsWith("neural:") || draft.voiceId.startsWith("qwen:")}
        />
        <Setting
          label="Hauteur de voix"
          value={draft.pitch}
          min={0.5}
          max={1.5}
          step={0.05}
          onChange={(v) => patch("pitch", v)}
          display={draft.pitch.toFixed(2).replace(".", ",")}
          left="Grave"
          right="Aiguë"
          disabled={draft.voiceId.startsWith("neural:") || draft.voiceId.startsWith("qwen:")}
        />
        <Setting
          label="Pause entre les phrases"
          value={draft.pauseMs}
          min={0}
          max={2000}
          step={100}
          onChange={(v) => patch("pauseMs", v)}
          display={(draft.pauseMs / 1000).toFixed(1).replace(".", ",") + " s"}
          left="Fluide"
          right="Aérée"
        />
      </Card>
      <View style={{ marginTop: 16 }}>
        <Button
          label="Enregistrer les réglages"
          icon="checkmark-outline"
          disabled={!app.ready || app.loadFailed}
          onPress={() => app.saveSettings(draft)}
        />
      </View>
      <SectionLabel>Le livre à raconter</SectionLabel>
      {app.data.books.length ? (
        <View style={{ gap: 8 }}>
          {app.data.books.map((book) => (
            <Pressable
              key={book.id}
              accessibilityRole="radio"
              accessibilityState={{ checked: bookId === book.id }}
              onPress={() => { router.setParams({ bookId: book.id }); app.selectBook(book.id); }}
              style={{
                padding: 14,
                borderRadius: 13,
                borderWidth: 1,
                borderColor: bookId === book.id ? C.purple : C.border,
                backgroundColor: C.panel,
              }}
            >
              <View style={s.row}>
                <Icon name="book-outline" color={C.mauve} size={19} />
                <Txt style={{ flex: 1, fontSize: 12 }}>{book.title}</Txt>
                {bookId === book.id && (
                  <Icon name="checkmark" size={18} color={C.purple} />
                )}
              </View>
            </Pressable>
          ))}
        </View>
      ) : (
        <Pressable accessibilityRole="button" onPress={() => router.push("/")}>
          <Card>
            <View style={s.row}>
              <Icon name="add-circle-outline" color={C.purple} />
              <Txt style={{ fontSize: 12, color: C.muted }}>
                Importez un livre dans la bibliothèque
              </Txt>
              <Icon name="chevron-forward" size={16} />
            </View>
          </Card>
        </Pressable>
      )}
      <View style={{ marginTop: 16 }}>
        <Button
          label="Préparer une conversion"
          secondary
          icon="layers-outline"
          disabled={!app.ready || app.loadFailed}
          onPress={prepare}
        />
      </View>
      <Notice text={draft.voiceId.startsWith("qwen:") ? "Cette voix personnelle est générée localement par Qwen3. Le débit et la hauteur ne sont pas modifiables dans ce modèle ; les pauses entre phrases restent réglables." : draft.voiceId.startsWith("neural:") ? "Cette voix neuronale conserve son timbre d'origine : le réglage de hauteur est désactivé. La vitesse reste ajustable." : "Le texte EPUB/PDF est extrait localement. La génération audio nécessite une voix française hors connexion disponible dans la build Android."} />
    </Screen>
  );
}
