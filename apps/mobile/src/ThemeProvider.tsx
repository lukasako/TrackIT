import {
  createContext,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type PropsWithChildren,
} from "react";
import { useColorScheme } from "react-native";
import * as SecureStore from "expo-secure-store";
import * as SystemUI from "expo-system-ui";
import { createTheme } from "./theme";
import {
  isDarkTheme,
  parseThemePreference,
  type ThemePreference,
} from "./palette";
const key = "trackit.mobile.appearance.v1";
const ThemeContext = createContext({
  ...createTheme(false),
  dark: false,
  preference: "system" as ThemePreference,
  ready: false,
  error: "",
  setPreference: (_value: ThemePreference) => {},
});
export function ThemeProvider({ children }: PropsWithChildren) {
  const system = useColorScheme();
  const [preference, setValue] = useState<ThemePreference>("system");
  const [ready, setReady] = useState(false);
  const [error, setError] = useState("");
  const pending = useRef(Promise.resolve());
  useEffect(() => {
    let active = true;
    void SecureStore.getItemAsync(key)
      .then((value) => {
        if (active) setValue(parseThemePreference(value));
      })
      .catch(() => {
        if (active)
          setError("No se pudo recuperar la preferencia de apariencia.");
      })
      .finally(() => {
        if (active) setReady(true);
      });
    return () => {
      active = false;
    };
  }, []);
  const dark = isDarkTheme(preference, system);
  const theme = useMemo(() => createTheme(dark), [dark]);
  useEffect(() => {
    void SystemUI.setBackgroundColorAsync(theme.C.background).catch(() => {});
  }, [theme.C.background]);
  const value = {
    ...theme,
    dark,
    preference,
    ready,
    error,
    setPreference: (next: ThemePreference) => {
      if (!ready) return;
      setValue(next);
      setError("");
      pending.current = pending.current
        .then(() => SecureStore.setItemAsync(key, next))
        .catch(() =>
          setError(
            "La apariencia cambió, pero no se pudo guardar en el dispositivo.",
          ),
        );
    },
  };
  return (
    <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>
  );
}
export const useTheme = () => useContext(ThemeContext);
