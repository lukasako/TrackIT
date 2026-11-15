import { ThemedText as Text } from "./ThemedText";
import { useCallback, useEffect, useRef, useState } from "react";
import { AppState, Pressable, TextInput, View } from "react-native";
import { useFocusEffect } from "expo-router";
import { Send } from "lucide-react-native";
import { useSession } from "../auth/SessionProvider";
import { usePage } from "../hooks/useResource";
import { ApiError, errorMessage } from "../api/client";
import { dateLabel } from "../api/presentation";
import { invalidateResource } from "../api/resourceEvents";
import type { RequestComment, RequestStatus } from "../api/contracts";
import { Pagination, RemoteState } from "./RemoteState";
import { useTheme } from "../ThemeProvider";

export function RequestConversation({
  path,
  status,
}: {
  path: string;
  status: RequestStatus;
}) {
  const { C, styles } = useTheme();
  const { client, user } = useSession();
  const comments = usePage<RequestComment>(`${path}/comments`);
  const [draft, setDraft] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [uncertain, setUncertain] = useState(false);
  const sending = useRef(false);
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  const reload = comments.reload;
  useFocusEffect(
    useCallback(() => {
      const timer = setInterval(() => {
        if (AppState.currentState === "active") void reload();
      }, 15000);
      return () => clearInterval(timer);
    }, [reload]),
  );
  const closed = ["CLOSED", "CANCELLED", "REJECTED"].includes(status);
  const send = async () => {
    if (sending.current || uncertain || closed || !draft.trim() || !client)
      return;
    sending.current = true;
    setBusy(true);
    setError("");
    try {
      await client.request<RequestComment>(`${path}/comments`, {
        method: "POST",
        body: JSON.stringify({ body: draft.trim() }),
      });
      if (!mounted.current) return;
      setDraft("");
      comments.goTo(Math.floor((comments.data?.totalElements ?? 0) / 20));
      void invalidateResource(path);
    } catch (failure) {
      if (!mounted.current) return;
      const unknown =
        !(failure instanceof ApiError) ||
        failure.status === 0 ||
        failure.status >= 500;
      setUncertain(unknown);
      setError(
        unknown
          ? "No pudimos confirmar el envío. Actualizá y revisá la conversación antes de escribir otro mensaje; no reenviamos automáticamente."
          : errorMessage(failure),
      );
    } finally {
      sending.current = false;
      if (mounted.current) setBusy(false);
    }
  };
  return (
    <View style={{ marginTop: 24, gap: 12 }}>
      <Text style={styles.sectionTitle}>Conversación con IT</Text>
      <Text style={{ color: C.secondary }}>
        Los mensajes se comparten con quienes atienden tu solicitud. Se
        actualiza cada 15 segundos mientras esta pantalla está activa.
      </Text>
      <RemoteState {...comments} empty={comments.data?.totalElements === 0} />
      {comments.data?.items.map((comment) => (
        <View
          key={comment.id}
          style={[
            styles.card,
            {
              padding: 14,
              gap: 8,
              alignSelf:
                comment.authorId === user?.id ? "flex-end" : "flex-start",
              width: "94%",
              backgroundColor:
                comment.authorId === user?.id ? C.primaryLight : C.surface,
            },
          ]}
        >
          <Text style={styles.listRowTitle}>
            {comment.authorId === user?.id ? "Vos" : comment.authorName}
          </Text>
          <Text style={{ color: C.ink, lineHeight: 21 }}>{comment.body}</Text>
          <Text style={styles.requestDate}>{dateLabel(comment.createdAt)}</Text>
        </View>
      ))}
      <Pagination {...comments} totalPages={comments.data?.totalPages ?? 0} />
      {closed ? (
        <Text style={{ color: C.secondary }}>
          Esta solicitud está cerrada. Podés consultar la conversación, pero no
          enviar mensajes.
        </Text>
      ) : (
        <>
          <TextInput
            accessibilityLabel="Mensaje para IT"
            placeholder="Escribí tu mensaje…"
            placeholderTextColor={C.muted}
            value={draft}
            onChangeText={setDraft}
            editable={!busy && !uncertain}
            multiline
            maxLength={1000}
            textAlignVertical="top"
            style={[
              styles.inputWrap,
              { color: C.ink, padding: 12, minHeight: 100, maxHeight: 180 },
            ]}
          />
          <Text style={styles.requestDate}>{draft.length}/1000</Text>
          {error ? (
            <Text accessibilityRole="alert" style={{ color: C.red }}>
              {error}
            </Text>
          ) : null}
          {uncertain ? (
            <Pressable
              accessibilityRole="button"
              style={{
                padding: 12,
                minHeight: 44,
                borderWidth: 1,
                borderColor: C.border,
                borderRadius: 12,
              }}
              onPress={() => {
                setDraft("");
                setUncertain(false);
                setError("");
              }}
            >
              <Text style={{ color: C.primary }}>
                Descartar borrador y escribir otro
              </Text>
            </Pressable>
          ) : (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Enviar mensaje"
              disabled={busy || !draft.trim()}
              onPress={() => void send()}
              style={[
                styles.loginButton,
                { opacity: busy || !draft.trim() ? 0.5 : 1, gap: 8 },
              ]}
            >
              <Send size={18} color="#FFFFFF" />
              <Text style={styles.loginButtonText}>
                {busy ? "Enviando…" : "Enviar mensaje"}
              </Text>
            </Pressable>
          )}
        </>
      )}
    </View>
  );
}
