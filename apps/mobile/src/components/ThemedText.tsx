import { Text, type TextProps } from "react-native";
import { useTheme } from "../ThemeProvider";
export function ThemedText({ style, ...props }: TextProps) {
  const { C } = useTheme();
  return <Text {...props} style={[{ color: C.ink }, style]} />;
}
