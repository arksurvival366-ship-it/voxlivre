import { useState } from "react";
import { Pressable, View, Platform } from "react-native";
import { router } from "expo-router";
import { LinearGradient } from "expo-linear-gradient";
import {
  BrandMark,
  Button,
  C,
  Card,
  EmptyArt,
  F,
  Icon,
  Notice,
  Screen,
  SectionLabel,
  Txt,
  s,
} from "@/components/vox/ui";
import { useApp } from "@/state/app-context";
import { formatBytes } from "@/domain/library";

export default function LibraryScreen() {
  const app = useApp();
  const [filter, setFilter] = useState<"all" | "epub" | "pdf">("all");
  const books = app.data.books.filter(
    (b) => filter === "all" || b.format === filter,
  );
  return (
    <Screen>
      <View
        style={[s.row, { justifyContent: "space-between", marginBottom: 32 }]}
      >
        <View style={[s.row, { gap: 10 }]}>
          <BrandMark size={37} />
          <View>
            <Txt
              style={{ fontFamily: F.extra, fontSize: 16, letterSpacing: 0.5 }}
            >
              VOXLIVRE{" "}
              <Txt
                style={{ fontFamily: F.extra, color: C.purple, fontSize: 16 }}
              >
                AI
              </Txt>
            </Txt>
            <Txt
              style={{
                fontSize: 9,
                letterSpacing: 2,
                color: C.muted,
                marginTop: 2,
              }}
            >
              VOTRE VOIX, VOS LIVRES
            </Txt>
          </View>
        </View>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="À propos de VOXLIVRE AI"
          style={s.iconButton}
          onPress={() =>
            app.notify(
              "VOXLIVRE AI · version 1",
              "Import EPUB/PDF et extraction locale du texte, réglages sauvegardés, lecteur audio, encodage WAV/MP3 et ZIP. La génération vocale dépend d’une voix Android hors ligne réellement installée ; OCR et TTS exigent la build Android personnalisée.",
            )
          }
        >
          <Icon name="options-outline" size={20} />
        </Pressable>
      </View>
      <View
        style={{
          flexDirection: "row",
          gap: 6,
          alignItems: "center",
          marginBottom: 12,
        }}
      >
        <View
          style={{
            height: 5,
            width: 5,
            borderRadius: 5,
            backgroundColor: C.purple,
          }}
        />
        <Txt
          style={{
            fontSize: 10,
            color: C.mauve,
            letterSpacing: 1.7,
            fontFamily: F.semi,
          }}
        >
          LE PLAISIR DE LIRE, AUTREMENT
        </Txt>
      </View>
      <Txt
        style={{
          fontSize: 34,
          lineHeight: 43,
          letterSpacing: -1.4,
          fontFamily: F.extra,
        }}
      >
        Vos livres.{"\n"}
        <Txt
          style={{
            fontFamily: F.extra,
            fontSize: 34,
            lineHeight: 43,
            color: C.mauve,
          }}
        >
          Une nouvelle voix.
        </Txt>
      </Txt>
      <Txt
        style={{
          color: C.muted,
          fontSize: 13,
          lineHeight: 21,
          marginTop: 12,
          marginBottom: 28,
        }}
      >
        Votre espace pour transformer la lecture{"\n"}en moments d’écoute.
      </Txt>
      <View
        style={[s.row, { justifyContent: "space-between", marginBottom: 18 }]}
      >
        <Txt style={{ fontFamily: F.bold, fontSize: 17 }}>
          Ma bibliothèque{" "}
          <Txt style={{ fontSize: 13, color: C.dim }}>
            ({app.data.books.length})
          </Txt>
        </Txt>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Importer un livre"
          disabled={app.busy || !app.ready || app.loadFailed}
          style={{
            height: 44,
            width: 44,
            alignItems: "center",
            justifyContent: "center",
            backgroundColor: "#AB85F51A",
            borderRadius: 12,
          }}
          onPress={() => app.importBook()}
        >
          <Icon name="add" color={C.purple} size={22} />
        </Pressable>
      </View>
      <View style={[s.row, { gap: 8, marginBottom: 18 }]}>
        {(
          [
            { id: "all", label: "Tous les livres" },
            { id: "epub", label: "EPUB" },
            { id: "pdf", label: "PDF" },
          ] as const
        ).map((item) => (
          <Pressable
            accessibilityRole="button"
            accessibilityState={{ selected: filter === item.id }}
            key={item.id}
            onPress={() => setFilter(item.id)}
            style={{
              paddingHorizontal: 14,
              paddingVertical: 12,
              borderRadius: 11,
              borderWidth: 1,
              borderColor: filter === item.id ? "#AD85EF55" : C.border,
              backgroundColor: filter === item.id ? "#AB85F51C" : "transparent",
            }}
          >
            <Txt
              style={{
                fontSize: 11,
                fontFamily: F.medium,
                color: filter === item.id ? C.mauve : C.muted,
              }}
            >
              {item.label}
            </Txt>
          </Pressable>
        ))}
      </View>
      {books.length === 0 ? (
        <View
          style={{
            borderRadius: 24,
            overflow: "hidden",
            borderWidth: 1,
            borderColor: "#382A49",
            paddingHorizontal: 22,
            paddingTop: 16,
            paddingBottom: 24,
            backgroundColor: "#18131F",
          }}
        >
          <LinearGradient
            colors={["#37204B30", "#17121E00"]}
            style={{
              position: "absolute",
              top: 0,
              left: 0,
              right: 0,
              height: 200,
            }}
          />
          <EmptyArt size={140} />
          <Txt
            style={{ textAlign: "center", fontFamily: F.bold, fontSize: 19 }}
          >
            {filter === "all"
              ? "Votre prochaine histoire\ncommence ici."
              : "Aucun livre " + filter.toUpperCase()}
          </Txt>
          <Txt
            style={{
              textAlign: "center",
              fontSize: 12,
              color: C.muted,
              lineHeight: 20,
              marginTop: 10,
              marginBottom: 22,
            }}
          >
            Importez votre premier livre.{"\n"}Nous gardons sa place pour vous.
          </Txt>
          <Button
            label="Importer un livre"
            icon="add-circle-outline"
            busy={app.busy}
            disabled={!app.ready || app.loadFailed}
            onPress={() => app.importBook()}
          />
          <Txt
            style={{
              textAlign: "center",
              fontSize: 10,
              color: C.dim,
              marginTop: 12,
              letterSpacing: 0.4,
            }}
          >
            EPUB & PDF · jusqu’à 100 Mo
          </Txt>
        </View>
      ) : (
        <View style={{ gap: 12 }}>
          {books.map((book) => (
            <Pressable
              key={book.id}
              accessibilityRole="button"
              accessibilityLabel={`Ouvrir ${book.title} dans le Studio`}
              onPress={() =>
                router.push({
                  pathname: "/studio",
                  params: { bookId: book.id },
                })
              }
            >
              <Card style={{ padding: 16 }}>
                <View style={s.row}>
                  <View
                    style={{
                      width: 50,
                      height: 64,
                      borderRadius: 9,
                      backgroundColor:
                        book.format === "epub" ? "#39264F" : "#30243C",
                      borderLeftWidth: 4,
                      borderLeftColor: "#A47BCC",
                      alignItems: "center",
                      justifyContent: "center",
                    }}
                  >
                    <Icon name="book-outline" color={C.mauve} size={24} />
                  </View>
                  <View style={{ flex: 1 }}>
                    <Txt style={{ fontFamily: F.semi, fontSize: 14 }}>
                      {book.title}
                    </Txt>
                    <Txt style={{ color: C.muted, fontSize: 10, marginTop: 6 }}>
                      {book.format.toUpperCase()} · {formatBytes(book.size)}
                    </Txt>
                    <Txt style={{ color: app.data.processing[book.id]?.status === "ready" ? C.green : C.muted, fontSize: 10, marginTop: 6 }}>
                      {app.data.processing[book.id] ? `${app.data.processing[book.id].chapterCount} chapitre(s) · ${app.data.processing[book.id].message}` : "Importé · texte à analyser"}
                    </Txt>
                  </View>
                  <Icon name="chevron-forward" size={16} />
                </View>
              </Card>
            </Pressable>
          ))}
          <Button
            label="Importer un autre livre"
            icon="add-outline"
            secondary
            busy={app.busy}
            onPress={() => app.importBook()}
          />
        </View>
      )}
      <SectionLabel>De la page à la voix</SectionLabel>
      <View
        style={{
          flexDirection: "row",
          justifyContent: "space-between",
          gap: 4,
        }}
      >
        {[
          { icon: "document-text-outline", label: "Importez" },
          { icon: "mic-outline", label: "Personnalisez" },
          { icon: "headset-outline", label: "Écoutez" },
        ].map((step, i) => (
          <View
            key={step.label}
            style={{ alignItems: "center", flex: 1, gap: 10 }}
          >
            <View
              style={{
                height: 40,
                width: 40,
                borderRadius: 13,
                backgroundColor: C.panel,
                borderWidth: 1,
                borderColor: C.border,
                alignItems: "center",
                justifyContent: "center",
              }}
            >
              <Icon name={step.icon as any} size={19} color={C.mauve} />
            </View>
            <Txt style={{ color: C.muted, fontSize: 10 }}>
              <Txt style={{ color: C.dim, fontSize: 10 }}>{i + 1}. </Txt>
              {step.label}
            </Txt>
          </View>
        ))}
      </View>
      <Notice
        icon="lock-closed-outline"
        text={
          Platform.OS === "web"
            ? "Aperçu : les fichiers restent dans cette session. Les réglages sont sauvegardés. Sur Android, les fichiers sont conservés sur l’appareil."
            : "Vos livres restent sur cet appareil. Le texte EPUB/PDF s’extrait localement. La synthèse et l’OCR dépendent du module natif Android et des ressources disponibles sur l’appareil."
        }
      />
    </Screen>
  );
}
