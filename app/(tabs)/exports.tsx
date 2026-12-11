import { Pressable, View, Platform } from "react-native";
import { router } from "expo-router";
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
import { formatBytes } from "@/domain/library";
export default function ExportsScreen() {
  const app = useApp();
  return (
    <Screen>
      <Header
        title="Exports"
        subtitle="Vos histoires, prêtes à vous suivre."
        action={
          <View style={s.iconButton}>
            <Icon name="download-outline" color={C.purple} />
          </View>
        }
      />
      <Card style={{ backgroundColor: "#261B35", borderColor: "#513567" }}>
        <View style={s.row}>
          <View
            style={{
              width: 46,
              height: 46,
              borderRadius: 15,
              backgroundColor: "#49305F",
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            <Icon name="musical-notes-outline" color={C.mauve} size={23} />
          </View>
          <View style={{ flex: 1 }}>
            <Txt style={{ fontFamily: F.bold, fontSize: 24 }}>
              {app.data.audio.length}
            </Txt>
            <Txt style={{ fontSize: 11, color: C.muted, marginTop: 3 }}>
              fichier{app.data.audio.length > 1 ? "s" : ""} audio disponible
              {app.data.audio.length > 1 ? "s" : ""}
            </Txt>
          </View>
          <Pill label="SUR CET APPAREIL" color={C.mauve} />
        </View>
      </Card>
      <SectionLabel>Fichiers audio</SectionLabel>
      {app.data.audio.length ? (
        <View style={{ gap: 12 }}>
          {app.data.audio.map((audio) => (
            <Card key={audio.id}>
              <View style={s.row}>
                <View
                  style={{
                    width: 42,
                    height: 48,
                    borderRadius: 12,
                    backgroundColor: C.raised,
                    alignItems: "center",
                    justifyContent: "center",
                  }}
                >
                  <Icon name="document-outline" color={C.mauve} />
                </View>
                <View style={{ flex: 1 }}>
                  <Txt style={{ fontFamily: F.semi, fontSize: 13 }}>
                    {audio.title}
                  </Txt>
                  <Txt style={{ fontSize: 10, color: C.muted, marginTop: 6 }}>
                    {audio.fileName.split(".").pop()?.toUpperCase()} ·{" "}
                    {formatBytes(audio.size)}
                  </Txt>
                </View>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={"Écouter " + audio.title}
                  onPress={() => {
                    app.selectAudio(audio.id);
                    router.push("/listen");
                  }}
                  style={s.iconButton}
                >
                  <Icon name="play-outline" size={19} color={C.purple} />
                </Pressable>
              </View>
              <View style={{ marginTop: 15 }}>
                <Button
                  label={
                    Platform.OS === "web"
                      ? "Télécharger le fichier"
                      : "Partager le fichier"
                  }
                  secondary
                  icon={
                    Platform.OS === "web" ? "download-outline" : "share-outline"
                  }
                  onPress={() => app.share(audio)}
                />
                <View style={[s.row, { marginTop: 10 }]}>
                  <View style={{ flex: 1 }}><Button label="Créer WAV" secondary icon="musical-notes-outline" onPress={() => app.makeExport(audio, "wav")} /></View>
                  <View style={{ flex: 1 }}><Button label="Créer MP3" secondary icon="musical-notes-outline" onPress={() => app.makeExport(audio, "mp3")} /></View>
                </View>
              </View>
            </Card>
          ))}
        </View>
      ) : (
        <Card style={{ alignItems: "center", paddingVertical: 30 }}>
          <View
            style={{
              width: 56,
              height: 56,
              borderRadius: 18,
              backgroundColor: C.raised,
              alignItems: "center",
              justifyContent: "center",
              marginBottom: 16,
            }}
          >
            <Icon name="folder-open-outline" color={C.mauve} size={27} />
          </View>
          <Txt style={{ fontFamily: F.bold, fontSize: 17 }}>
            Pas encore de fichier audio.
          </Txt>
          <Txt
            style={{
              fontSize: 12,
              color: C.muted,
              textAlign: "center",
              lineHeight: 20,
              marginTop: 10,
              marginBottom: 20,
            }}
          >
            Importez un fichier dans Écoute.{"\n"}Vous pourrez le partager
            depuis cet écran.
          </Txt>
          <View style={{ width: "100%" }}>
            <Button
              label="Aller à Écoute"
              secondary
              icon="headset-outline"
              onPress={() => router.push("/listen")}
            />
          </View>
        </Card>
      )}
      <SectionLabel right={<Pill label="LOCAL" color={C.mauve} />}>
        Archives ZIP
      </SectionLabel>
      <Card>
        <View style={s.row}>
          <View
            style={{
              width: 42,
              height: 48,
              borderRadius: 12,
              backgroundColor: C.raised,
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            <Icon name="file-tray-full-outline" color={C.dim} />
          </View>
          <View style={{ flex: 1 }}>
            <Txt style={{ fontFamily: F.semi, fontSize: 13 }}>
              Toutes vos pistes, réunies.
            </Txt>
            <Txt
              style={{
                fontSize: 11,
                color: C.muted,
                lineHeight: 18,
                marginTop: 6,
              }}
            >
              {app.data.exports.length} export(s) enregistré(s)
            </Txt>
          </View>
          <Icon name="archive-outline" color={C.mauve} size={18} />
        </View>
        <View style={{ marginTop: 20 }}>
          <Button
            label="Créer une archive ZIP"
            secondary
            icon="archive-outline"
            disabled={!app.data.audio.length && !app.data.exports.length}
            onPress={() => app.makeZip()}
          />
        </View>
      </Card>
      {app.data.exports.length > 0 && <>
        <SectionLabel>Fichiers créés</SectionLabel>
        <View style={{ gap: 10 }}>{app.data.exports.map((artifact) => <Card key={artifact.id}>
          <View style={s.row}>
            <Icon name={artifact.format === "zip" ? "archive-outline" : "musical-notes-outline"} color={C.mauve} />
            <View style={{ flex: 1 }}><Txt style={{ fontFamily: F.semi, fontSize: 12 }}>{artifact.fileName}</Txt><Txt style={{ color: C.muted, fontSize: 10, marginTop: 4 }}>{artifact.format.toUpperCase()} · {formatBytes(artifact.size)}</Txt></View>
            <Pressable accessibilityRole="button" accessibilityLabel={`Télécharger ou partager ${artifact.fileName}`} onPress={() => app.shareExport(artifact)} style={s.iconButton}><Icon name="download-outline" color={C.purple} /></Pressable>
          </View>
        </Card>)}</View>
      </>}
      <Notice text="Les fichiers WAV/MP3 et archives ZIP sont créés localement à partir des fichiers audio importés ou déjà disponibles. La narration du livre reste séparée du réencodage." />
    </Screen>
  );
}
