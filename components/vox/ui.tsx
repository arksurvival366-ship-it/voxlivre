import React from "react";
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  Image,
  View,
  type StyleProp,
  type ViewStyle,
  type ColorValue,
  type TextProps,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import { LinearGradient } from "expo-linear-gradient";
import Svg, {
  Path,
  Line,
  Defs,
  LinearGradient as SvgGradient,
  Stop,
  Rect,
} from "react-native-svg";

export const C = {
  bg: "#100E18",
  panel: "#1B1727",
  raised: "#242031",
  border: "#30293E",
  text: "#F5F1FA",
  muted: "#9A91AA",
  dim: "#6F657F",
  purple: "#AB85F5",
  mauve: "#D3B4EA",
  accent: "#9060E8",
  green: "#A5CBB6",
  amber: "#D6BC8D",
};
export const F = {
  regular: "DMSans_400Regular",
  medium: "DMSans_500Medium",
  semi: "DMSans_600SemiBold",
  bold: "Manrope_700Bold",
  extra: "Manrope_800ExtraBold",
};
export type IconName = React.ComponentProps<typeof Ionicons>["name"];
export function Icon({
  name,
  size = 22,
  color = C.muted,
}: {
  name: IconName;
  size?: number;
  color?: ColorValue;
}) {
  return (
    <Ionicons
      name={name}
      size={size}
      color={typeof color === "number" ? C.muted : (color ?? C.muted)}
    />
  );
}
export function Txt({ children, style, ...props }: TextProps) {
  return (
    <Text {...props} style={[s.text, style]}>
      {children}
    </Text>
  );
}
export function Screen({ children }: { children: React.ReactNode }) {
  const insets = useSafeAreaInsets();
  return (
    <View style={{ flex: 1, backgroundColor: C.bg }}>
      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={{
          paddingHorizontal: 24,
          paddingTop: Math.max(insets.top, 20) + 8,
          paddingBottom: 32,
          width: "100%",
          maxWidth: 600,
          alignSelf: "center",
        }}
      >
        {children}
      </ScrollView>
    </View>
  );
}
export function BrandMark({ size = 36 }: { size?: number }) {
  return (
    <Image
      source={require("@/assets/images/icon.png")}
      accessibilityIgnoresInvertColors
      style={{
        width: size,
        height: size,
        borderRadius: size * 0.28,
        borderWidth: 1,
        borderColor: "#6B438850",
      }}
    />
  );
}
export function Header({
  title,
  subtitle,
  action,
}: {
  title: string;
  subtitle?: string;
  action?: React.ReactNode;
}) {
  return (
    <View style={{ marginBottom: 28 }}>
      <View style={s.row}>
        <View style={{ flex: 1 }}>
          <Txt style={{ fontFamily: F.bold, fontSize: 28, letterSpacing: -1 }}>
            {title}
          </Txt>
          {subtitle && (
            <Txt style={{ color: C.muted, fontSize: 13, marginTop: 6 }}>
              {subtitle}
            </Txt>
          )}
        </View>
        {action}
      </View>
    </View>
  );
}
export function Pill({
  label,
  color = C.muted,
  icon,
}: {
  label: string;
  color?: string;
  icon?: IconName;
}) {
  return (
    <View
      style={{
        flexDirection: "row",
        alignItems: "center",
        gap: 5,
        borderRadius: 20,
        paddingHorizontal: 9,
        paddingVertical: 5,
        backgroundColor: color + "12",
        borderWidth: 1,
        borderColor: color + "25",
      }}
    >
      {icon && <Icon name={icon} size={12} color={color} />}
      <Txt
        style={{ fontSize: 10, fontFamily: F.semi, color, letterSpacing: 0.3 }}
      >
        {label}
      </Txt>
    </View>
  );
}
export function Button({
  label,
  onPress,
  icon,
  secondary = false,
  disabled = false,
  busy = false,
}: {
  label: string;
  onPress: () => void;
  icon?: IconName;
  secondary?: boolean;
  disabled?: boolean;
  busy?: boolean;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      disabled={disabled || busy}
      onPress={onPress}
      style={({ pressed }) => [
        {
          minHeight: 52,
          borderRadius: 16,
          overflow: "hidden",
          opacity: disabled ? 0.45 : pressed ? 0.8 : 1,
          backgroundColor: secondary ? C.raised : C.accent,
          borderWidth: secondary ? 1 : 0,
          borderColor: C.border,
        },
      ]}
    >
      {!secondary && (
        <LinearGradient
          colors={["#AC83EF", "#8D5DE1"]}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 1 }}
          style={StyleSheet.absoluteFill}
        />
      )}
      <View
        style={{
          flexDirection: "row",
          gap: 10,
          alignItems: "center",
          justifyContent: "center",
          minHeight: 52,
          paddingHorizontal: 16,
        }}
      >
        {busy ? (
          <ActivityIndicator color={C.text} />
        ) : (
          icon && <Icon name={icon} color={C.text} size={20} />
        )}
        <Txt style={{ fontFamily: F.semi, fontSize: 14, color: C.text }}>
          {label}
        </Txt>
      </View>
    </Pressable>
  );
}
export function Card({
  children,
  style,
}: {
  children: React.ReactNode;
  style?: StyleProp<ViewStyle>;
}) {
  return (
    <View
      style={[
        {
          backgroundColor: C.panel,
          borderWidth: 1,
          borderColor: C.border,
          borderRadius: 20,
          padding: 18,
        },
        style,
      ]}
    >
      {children}
    </View>
  );
}
export function SectionLabel({
  children,
  right,
}: {
  children: React.ReactNode;
  right?: React.ReactNode;
}) {
  return (
    <View
      style={[
        s.row,
        { justifyContent: "space-between", marginBottom: 14, marginTop: 26 },
      ]}
    >
      <Txt style={{ fontFamily: F.semi, fontSize: 15 }}>{children}</Txt>
      {right}
    </View>
  );
}
export function Notice({
  text,
  icon = "information-circle-outline",
}: {
  text: string;
  icon?: IconName;
}) {
  return (
    <View
      style={{
        flexDirection: "row",
        gap: 9,
        marginTop: 14,
        alignItems: "flex-start",
      }}
    >
      <Icon name={icon} size={16} color={C.dim} />
      <Txt style={{ flex: 1, color: C.muted, fontSize: 11, lineHeight: 17 }}>
        {text}
      </Txt>
    </View>
  );
}
export function EmptyArt({
  small = false,
  size,
}: {
  small?: boolean;
  size?: number;
}) {
  const width = size ?? (small ? 110 : 168);
  return (
    <View
      style={{
        width,
        height: width,
        alignSelf: "center",
        alignItems: "center",
        justifyContent: "center",
      }}
    >
      <View
        style={{
          position: "absolute",
          width: width * 0.9,
          height: width * 0.9,
          borderRadius: width,
          borderWidth: 1,
          borderColor: "#A780EF14",
          backgroundColor: "#936AE708",
        }}
      />
      <View
        style={{
          position: "absolute",
          width: width * 0.65,
          height: width * 0.65,
          borderRadius: width,
          borderWidth: 1,
          borderColor: "#A780EF20",
          backgroundColor: "#936AE708",
        }}
      />
      <Svg width={width * 0.78} height={width * 0.78} viewBox="0 0 140 140">
        <Defs>
          <SvgGradient id="page" x1="0" y1="0" x2="1" y2="1">
            <Stop offset="0" stopColor="#D1B2EE" />
            <Stop offset="1" stopColor="#855CBA" />
          </SvgGradient>
        </Defs>
        <Path
          d="M68 46C48 29 23 33 16 40v62c18-8 37-6 52 5V46Z"
          fill="url(#page)"
        />
        <Path
          d="M72 46c20-17 45-13 52-6v62c-18-8-37-6-52 5V46Z"
          fill="#B692DB"
        />
        <Path
          d="M22 46c12-3 25 0 36 6M22 57c12-3 25 0 36 6M82 52c11-6 24-9 36-6M82 63c11-6 24-9 36-6"
          stroke="#E5D3F5"
          strokeWidth="2"
          opacity=".45"
        />
        <Rect x="40" y="69" width="5" height="13" rx="2.5" fill="#F4E4FF" />
        <Rect x="50" y="63" width="5" height="26" rx="2.5" fill="#F4E4FF" />
        <Rect x="60" y="57" width="5" height="38" rx="2.5" fill="#F4E4FF" />
        <Rect x="70" y="66" width="5" height="21" rx="2.5" fill="#F4E4FF" />
        <Rect x="80" y="60" width="5" height="33" rx="2.5" fill="#F4E4FF" />
        <Rect x="90" y="69" width="5" height="14" rx="2.5" fill="#F4E4FF" />
        <Path d="M68 107v-8M72 107v-8" stroke="#5E3885" strokeWidth="2" />
      </Svg>
      <View
        style={{
          position: "absolute",
          right: 6,
          top: 33,
          width: 28,
          height: 28,
          backgroundColor: "#2D203D",
          borderRadius: 10,
          borderWidth: 1,
          borderColor: "#9A71CA60",
          alignItems: "center",
          justifyContent: "center",
        }}
      >
        <Icon name="sparkles" size={14} color={C.mauve} />
      </View>
    </View>
  );
}
export function Waveform({ active = false }: { active?: boolean }) {
  const bars = [
    10, 16, 8, 24, 34, 16, 42, 28, 50, 34, 56, 20, 44, 60, 30, 46, 24, 54, 38,
    18, 44, 30, 52, 20, 38, 16, 28, 12, 20, 8,
  ];
  return (
    <View
      style={{
        flexDirection: "row",
        gap: 4,
        alignItems: "center",
        justifyContent: "center",
        height: 64,
      }}
    >
      {bars.map((h, i) => (
        <View
          key={i}
          style={{
            width: 4,
            height: h,
            borderRadius: 3,
            backgroundColor: active
              ? i % 3 === 0
                ? C.mauve
                : C.purple
              : "#4C385F",
          }}
        />
      ))}
    </View>
  );
}
export const s = StyleSheet.create({
  text: { color: C.text, fontFamily: F.regular, fontSize: 14 },
  row: { flexDirection: "row", alignItems: "center", gap: 12 },
  divider: { height: 1, backgroundColor: C.border, marginVertical: 18 },
  label: { fontFamily: F.semi, fontSize: 13, color: C.text },
  description: { fontSize: 12, lineHeight: 19, color: C.muted },
  iconButton: {
    width: 44,
    height: 44,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: C.border,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: C.panel,
  },
});
