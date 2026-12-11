import { useState } from "react";
import { ActivityIndicator, Pressable, View } from "react-native";
import Slider from "@react-native-community/slider";
import {
  Button,
  C,
  Card,
  EmptyArt,
  F,
  Header,
  Icon,
  Notice,
  Pill,
  Screen,
  SectionLabel,
  Txt,
  Waveform,
  s,
} from "@/components/vox/ui";
import { useApp } from "@/state/app-context";
function time(n: number) {
  const value = Math.max(0, Math.floor(n || 0));
  return `${Math.floor(value / 60)}:${String(value % 60).padStart(2, "0")}`;
}
export default function ListenScreen() {
  const app = useApp();
  const [rate, setRate] = useState(1);
  const [seeking, setSeeking] = useState<number | null>(null);
  const duration = app.status.duration || 0;
  const current = seeking ?? app.status.currentTime ?? 0;
  function changeRate() {
    const next = rate >= 2 ? 0.75 : rate + 0.25;
    app.player.setPlaybackRate(next);
    setRate(next);
  }
  return (
    <Screen>
      <Header
        title="Écoute"
        subtitle="Un moment à vous. Une histoire à écouter."
        action={<Pill label="LECTEUR AUDIO" color={C.mauve} />}
      />
      {!app.selectedAudio ? (
        <>
          <View style={{ marginTop: 22, marginBottom: 20 }}>
            <EmptyArt />
          </View>
          <Txt
            style={{ textAlign: "center", fontSize: 23, fontFamily: F.bold }}
          >
            Place à l’écoute.
          </Txt>
          <Txt
            style={{
              textAlign: "center",
              color: C.muted,
              fontSize: 13,
              lineHeight: 22,
              marginTop: 12,
              marginBottom: 32,
            }}
          >
            Ajoutez un fichier audio pour profiter{"\n"}de votre premier moment
            d’écoute.
          </Txt>
          <Card>
            <Waveform />
            <View style={{ marginTop: 16, marginBottom: 18 }}>
              <Slider
                accessibilityLabel="Progression, aucun fichier audio chargé"
                disabled
                value={0}
                minimumValue={0}
                maximumValue={1}
                minimumTrackTintColor={C.purple}
                maximumTrackTintColor={C.border}
                thumbTintColor={C.dim}
              />
              <View style={[s.row, { justifyContent: "space-between" }]}>
                <Txt style={{ color: C.dim, fontSize: 10 }}>0:00</Txt>
                <Txt style={{ color: C.dim, fontSize: 10 }}>0:00</Txt>
              </View>
            </View>
            <View style={{ alignItems: "center" }}>
              <View
                style={{
                  width: 62,
                  height: 62,
                  borderRadius: 32,
                  backgroundColor: C.raised,
                  alignItems: "center",
                  justifyContent: "center",
                }}
              >
                <Icon name="play" size={25} color={C.dim} />
              </View>
            </View>
          </Card>
          <View style={{ marginTop: 22 }}>
            <Button
              label="Importer un fichier audio"
              icon="musical-notes-outline"
              busy={app.busy}
              disabled={!app.ready || app.loadFailed}
              onPress={() => app.importAudio()}
            />
          </View>
          <Notice text="MP3, M4A, WAV, OGG, AAC ou FLAC · jusqu’à 250 Mo. Compatibilité selon le lecteur de l’appareil. Aucune narration n’est encore générée par l’application." />
        </>
      ) : (
        <>
          <View style={{ alignItems: "center", marginVertical: 24 }}>
            <View
              style={{
                width: 210,
                height: 230,
                borderRadius: 26,
                backgroundColor: "#2B1E3B",
                borderWidth: 1,
                borderColor: "#5A3B75",
                justifyContent: "center",
                alignItems: "center",
                padding: 24,
              }}
            >
              <Icon name="book-outline" color={C.mauve} size={62} />
              <Txt
                style={{
                  fontFamily: F.bold,
                  fontSize: 17,
                  textAlign: "center",
                  marginTop: 20,
                }}
                numberOfLines={3}
              >
                {app.selectedAudio.title}
              </Txt>
              <Txt
                style={{
                  fontSize: 9,
                  letterSpacing: 2,
                  color: C.purple,
                  marginTop: 16,
                }}
              >
                VOXLIVRE AI
              </Txt>
            </View>
          </View>
          <Txt
            style={{ textAlign: "center", fontFamily: F.bold, fontSize: 21 }}
          >
            {app.selectedAudio.title}
          </Txt>
          <Txt
            style={{
              textAlign: "center",
              color: C.muted,
              fontSize: 11,
              marginTop: 9,
              marginBottom: 20,
            }}
          >
            Fichier importé ·{" "}
            {app.selectedAudio.fileName.split(".").pop()?.toUpperCase()}
          </Txt>
          <Waveform active={app.status.playing} />
          <Slider
            accessibilityLabel="Position de lecture"
            style={{ height: 44, width: "100%", marginTop: 12 }}
            minimumValue={0}
            maximumValue={duration || 1}
            value={current}
            disabled={!app.status.isLoaded || duration === 0}
            onValueChange={setSeeking}
            onSlidingComplete={(v) => {
              setSeeking(null);
              void app.seek(v);
            }}
            minimumTrackTintColor={C.purple}
            maximumTrackTintColor={C.border}
            thumbTintColor={C.mauve}
          />
          <View style={[s.row, { justifyContent: "space-between" }]}>
            <Txt style={{ color: C.muted, fontSize: 11 }}>{time(current)}</Txt>
            <Txt style={{ color: C.muted, fontSize: 11 }}>{time(duration)}</Txt>
          </View>
          <View
            style={{
              flexDirection: "row",
              gap: 26,
              justifyContent: "center",
              alignItems: "center",
              marginVertical: 26,
            }}
          >
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Reculer de 15 secondes"
              disabled={!app.status.isLoaded}
              onPress={() => app.seek((app.status.currentTime || 0) - 15)}
              style={{
                width: 46,
                height: 46,
                alignItems: "center",
                justifyContent: "center",
              }}
            >
              <Icon name="play-back-outline" size={25} color={C.mauve} />
              <Txt style={{ fontSize: 9, color: C.muted }}>15 s</Txt>
            </Pressable>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={
                app.status.playing ? "Pause" : "Lire le fichier audio"
              }
              disabled={!app.status.isLoaded}
              onPress={() => app.togglePlayback()}
              style={{
                width: 76,
                height: 76,
                borderRadius: 38,
                backgroundColor: C.accent,
                alignItems: "center",
                justifyContent: "center",
              }}
            >
              {app.status.error ? (
                <Icon name="alert-circle-outline" color={C.text} size={31} />
              ) : !app.status.isLoaded ? (
                <ActivityIndicator color={C.text} />
              ) : (
                <Icon
                  name={app.status.playing ? "pause" : "play"}
                  color={C.text}
                  size={31}
                />
              )}
            </Pressable>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Avancer de 15 secondes"
              disabled={!app.status.isLoaded}
              onPress={() => app.seek((app.status.currentTime || 0) + 15)}
              style={{
                width: 46,
                height: 46,
                alignItems: "center",
                justifyContent: "center",
              }}
            >
              <Icon name="play-forward-outline" size={25} color={C.mauve} />
              <Txt style={{ fontSize: 9, color: C.muted }}>15 s</Txt>
            </Pressable>
          </View>
          {app.status.error && (
            <Notice
              icon="alert-circle-outline"
              text="Ce fichier audio est illisible. Importez un autre fichier pour continuer."
            />
          )}
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Changer la vitesse de lecture"
            onPress={changeRate}
            style={{
              alignSelf: "center",
              paddingVertical: 12,
              paddingHorizontal: 20,
              borderWidth: 1,
              borderColor: C.border,
              borderRadius: 12,
            }}
          >
            <Txt style={{ color: C.mauve, fontSize: 12 }}>
              Vitesse · {rate.toFixed(2).replace(".", ",")}×
            </Txt>
          </Pressable>
          <View style={{ marginTop: 24 }}>
            <Button
              label="Ajouter un fichier audio"
              secondary
              icon="add-outline"
              busy={app.busy}
              onPress={() => app.importAudio()}
            />
          </View>
          <Notice text="La barre indique le temps réel du fichier. Le motif d’onde est décoratif, ce n’est pas une analyse du son." />
        </>
      )}
      {app.data.audio.length > 0 && (
        <>
          <SectionLabel>Vos fichiers audio</SectionLabel>
          <View style={{ gap: 10 }}>
            {app.data.audio.map((audio) => (
              <Pressable
                key={audio.id}
                accessibilityRole="button"
                accessibilityLabel={"Sélectionner " + audio.title}
                onPress={() => {
                  app.selectAudio(audio.id);
                  setRate(1);
                }}
              >
                <Card style={{ padding: 14 }}>
                  <View style={s.row}>
                    <Icon
                      name={
                        app.selectedAudio?.id === audio.id
                          ? "radio-outline"
                          : "musical-notes-outline"
                      }
                      color={C.purple}
                    />
                    <Txt style={{ flex: 1, fontSize: 12 }}>{audio.title}</Txt>
                    <Icon name="chevron-forward" size={16} />
                  </View>
                </Card>
              </Pressable>
            ))}
          </View>
        </>
      )}
    </Screen>
  );
}
