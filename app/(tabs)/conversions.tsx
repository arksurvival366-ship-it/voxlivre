import { Pressable, View } from "react-native";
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
const labels = {
  blocked: "Moteur requis",
  queued: "En attente",
  running: "En cours",
  completed: "Terminée",
  failed: "Échec",
  cancelled: "Annulée",
};
export default function ConversionsScreen() {
  const app = useApp();
  const active = app.data.tasks.filter(
    (t) => !["completed", "cancelled"].includes(t.status),
  );
  const completed = app.data.tasks.filter((t) => t.status === "completed");
  return (
    <Screen>
      <Header
        title="Conversions"
        subtitle="De vos pages à vos fichiers audio."
        action={
          <View style={s.iconButton}>
            <Icon name="layers-outline" color={C.purple} />
          </View>
        }
      />
      <View style={{ flexDirection: "row", gap: 12 }}>
        {[
          {
            number: active.length,
            label: "À traiter",
            icon: "hourglass-outline",
          },
          {
            number: completed.length,
            label: "Terminées",
            icon: "checkmark-circle-outline",
          },
        ].map((stat) => (
          <Card key={stat.label} style={{ flex: 1, padding: 16 }}>
            <Icon name={stat.icon as any} size={19} color={C.purple} />
            <Txt style={{ fontFamily: F.bold, fontSize: 29, marginTop: 12 }}>
              {stat.number}
            </Txt>
            <Txt style={{ fontSize: 11, color: C.muted, marginTop: 3 }}>
              {stat.label}
            </Txt>
          </Card>
        ))}
      </View>
      <SectionLabel
        right={
          <Txt style={{ color: C.dim, fontSize: 11 }}>
            {app.data.tasks.length} tâche{app.data.tasks.length > 1 ? "s" : ""}
          </Txt>
        }
      >
        File de conversion
      </SectionLabel>
      {app.data.tasks.length ? (
        <View style={{ gap: 12 }}>
          {app.data.tasks.map((task) => (
            <Card key={task.id}>
              <View style={[s.row, { alignItems: "flex-start" }]}>
                <View
                  style={{
                    height: 39,
                    width: 39,
                    borderRadius: 12,
                    backgroundColor: C.raised,
                    alignItems: "center",
                    justifyContent: "center",
                  }}
                >
                  <Icon name="document-text-outline" color={C.mauve} />
                </View>
                <View style={{ flex: 1 }}>
                  <Txt style={{ fontFamily: F.semi, fontSize: 13 }}>
                    {task.bookTitle}
                  </Txt>
                  <View style={{ alignSelf: "flex-start", marginTop: 9 }}>
                    <Pill
                      label={labels[task.status]}
                      color={task.status === "blocked" ? C.amber : C.muted}
                    />
                  </View>
                </View>
              </View>
              <View
                style={[
                  s.row,
                  {
                    justifyContent: "space-between",
                    marginTop: 20,
                    marginBottom: 8,
                  },
                ]}
              >
                <Txt style={{ fontSize: 10, color: C.muted }}>
                  {task.status === "running" && task.progress === 0 ? "Analyse du livre" : "Progression de l’analyse / synthèse"}
                </Txt>
                <Txt style={{ fontSize: 11, color: C.mauve }}>
                  {task.progress} %
                </Txt>
              </View>
              <View
                style={{
                  height: 5,
                  backgroundColor: C.border,
                  borderRadius: 3,
                  overflow: "hidden",
                }}
              >
                <View
                  style={{
                    height: 5,
                    width: `${task.progress}%`,
                    backgroundColor: C.purple,
                  }}
                />
              </View>
              <Txt
                style={{
                  fontSize: 11,
                  lineHeight: 18,
                  color: C.muted,
                  marginTop: 13,
                }}
              >
                {task.message}
              </Txt>
              {(task.status === "running" || task.status === "queued") && (
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={"Annuler " + task.bookTitle}
                  onPress={() => app.cancelTask(task.id)}
                  style={{
                    paddingVertical: 12,
                    marginTop: 5,
                    alignSelf: "flex-start",
                  }}
                >
                  <Txt style={{ fontSize: 11, color: C.mauve }}>
                    Annuler la tâche
                  </Txt>
                </Pressable>
              )}
              {task.status === "blocked" && app.data.books.some((book) => book.id === task.bookId) && (
                <Pressable accessibilityRole="button" accessibilityLabel={`Réessayer ${task.bookTitle}`} onPress={() => { const book = app.data.books.find((item) => item.id === task.bookId); if (book) void app.prepare(book, task.settings); }} style={{ paddingVertical: 12, marginTop: 5, alignSelf: "flex-start" }}>
                  <Txt style={{ fontSize: 11, color: C.mauve }}>Réessayer avec une voix locale disponible</Txt>
                </Pressable>
              )}
            </Card>
          ))}
        </View>
      ) : (
        <Card style={{ paddingVertical: 36, alignItems: "center" }}>
          <View
            style={{
              height: 70,
              width: 70,
              borderRadius: 24,
              borderWidth: 1,
              borderColor: "#80609660",
              backgroundColor: "#33243F",
              alignItems: "center",
              justifyContent: "center",
              marginBottom: 22,
            }}
          >
            <Icon name="layers-outline" color={C.mauve} size={30} />
          </View>
          <Txt style={{ fontFamily: F.bold, fontSize: 18 }}>
            Tout commence au Studio.
          </Txt>
          <Txt
            style={{
              textAlign: "center",
              fontSize: 12,
              lineHeight: 21,
              color: C.muted,
              marginTop: 10,
              marginBottom: 24,
            }}
          >
            Vos tâches et leur progression{"\n"}apparaîtront ici, sans résultat
            simulé.
          </Txt>
          <View style={{ width: "100%" }}>
            <Button
              label="Ouvrir le Studio"
              secondary
              icon="mic-outline"
              onPress={() => router.push("/studio")}
            />
          </View>
        </Card>
      )}
      {app.data.books.length > 0 && <>
        <SectionLabel>Analyse des livres</SectionLabel>
        <View style={{ gap: 10 }}>{app.data.books.map((book) => {
          const processing = app.data.processing[book.id];
          return <Card key={book.id}>
            <View style={[s.row, { justifyContent: "space-between" }]}>
              <View style={{ flex: 1 }}><Txt style={{ fontFamily: F.semi, fontSize: 13 }}>{book.title}</Txt><Txt style={{ fontSize: 10, color: C.muted, marginTop: 4 }}>{processing ? `${processing.chapterCount} chapitre(s) · ${processing.method}` : "Pas encore analysé"}</Txt></View>
              <Pill label={processing?.status === "ready" ? "TEXTE PRÊT" : processing?.status === "failed" ? "ÉCHEC" : processing?.status === "extracting" ? "ANALYSE" : "À ANALYSER"} color={processing?.status === "ready" ? C.mauve : C.muted} />
            </View>
            {processing && <Txt style={{ fontSize: 11, lineHeight: 17, color: C.muted, marginTop: 10 }}>{processing.message}</Txt>}
            {processing?.status === "ready" && app.data.chapters.filter((chapter) => chapter.bookId === book.id).map((chapter) => <Txt key={chapter.id} style={{ fontSize: 10, color: C.dim, marginTop: 7 }}>{chapter.index + 1}. {chapter.title}</Txt>)}
            <View style={{ marginTop: 12 }}><Button label={processing?.status === "ready" ? "Relancer depuis le Studio" : "Analyser et préparer"} secondary icon="mic-outline" onPress={() => router.push({ pathname: "/studio", params: { bookId: book.id } })} /></View>
          </Card>;
        })}</View>
      </>}
      <SectionLabel>Moteurs de traitement</SectionLabel>
      <Card>
        <View style={[s.row, { justifyContent: "space-between" }]}>
          <View style={s.row}>
            <Icon name="hardware-chip-outline" color={C.purple} size={20} />
            <Txt style={{ fontSize: 12 }}>Synthèse vocale locale</Txt>
          </View>
          <Pill label="À intégrer" />
        </View>
        <View style={s.divider} />
        <View style={[s.row, { justifyContent: "space-between" }]}>
          <View style={s.row}>
            <Icon name="scan-outline" color={C.purple} size={20} />
            <Txt style={{ fontSize: 12 }}>OCR local</Txt>
          </View>
          <Pill label="À intégrer" />
        </View>
      </Card>
      <Notice text="Les connecteurs sont préparés dans l’architecture. Aucun moteur n’est installé ; aucune conversion audio ou reconnaissance de texte n’est exécutée." />
    </Screen>
  );
}
