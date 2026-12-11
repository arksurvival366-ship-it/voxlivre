import { Tabs } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Platform, View } from "react-native";
import { C, F, Icon, type IconName } from "@/components/vox/ui";
const tabs = [
  { name: "index", title: "Bibliothèque", icon: "library-outline" },
  { name: "studio", title: "Studio", icon: "mic-outline" },
  { name: "conversions", title: "Conversions", icon: "layers-outline" },
  { name: "listen", title: "Écoute", icon: "headset-outline" },
  { name: "exports", title: "Exports", icon: "download-outline" },
];
export default function TabLayout() {
  const insets = useSafeAreaInsets();
  const bottom = Platform.OS === "web" ? 12 : Math.max(insets.bottom, 10);
  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: C.mauve,
        tabBarInactiveTintColor: C.dim,
        sceneStyle: { backgroundColor: C.bg },
        tabBarStyle: {
          height: 66 + bottom,
          paddingTop: 8,
          paddingBottom: bottom,
          backgroundColor: "#17121F",
          borderTopColor: "#30253C",
          borderTopWidth: 1,
        },
        tabBarLabelStyle: { fontFamily: F.medium, fontSize: 9, marginTop: 2 },
      }}
    >
      {tabs.map((tab) => (
        <Tabs.Screen
          key={tab.name}
          name={tab.name}
          options={{
            title: tab.title,
            tabBarIcon: ({ color, focused }) => (
              <View
                style={{
                  width: 42,
                  height: 30,
                  borderRadius: 10,
                  backgroundColor: focused ? "#AA7FEE18" : "transparent",
                  alignItems: "center",
                  justifyContent: "center",
                }}
              >
                <Icon name={tab.icon as IconName} color={color} size={22} />
              </View>
            ),
          }}
        />
      ))}
    </Tabs>
  );
}
