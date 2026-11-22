import { useEffect, useRef, useState } from "react";
import { Pressable, TextInput, View } from "react-native";
import { router } from "expo-router";
import { Plus, Send } from "lucide-react-native";
import { ThemedText as Text } from "../components/ThemedText";
import { Header } from "../components/Common";
import { Pagination, RemoteState } from "../components/RemoteState";
import { useTheme } from "../ThemeProvider";
import { useSession } from "../auth/SessionProvider";
import { usePage } from "../hooks/useResource";
import { ApiError, errorMessage } from "../api/client";
import { requestTypes } from "../api/presentation";
import { invalidateResource } from "../api/resourceEvents";
import {
  requestPayload,
  validateRequestDraft,
  type RequestDraft,
  type RequestedItemDraft,
} from "../api/requestDraft";
import type {
  PersonalAsset,
  PersonalRequest,
  RequestDetail,
} from "../api/contracts";

type Category = { id: string; name: string };
const priorities: Record<PersonalRequest["priority"], string> = {
  LOW: "Baja",
  MEDIUM: "Media",
  HIGH: "Alta",
  URGENT: "Urgente",
};
export function NewRequestScreen() {
  const { C, styles } = useTheme();
  const { client } = useSession();
  const [type, setType] = useState<PersonalRequest["type"]>("SUPPORT");
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [priority, setPriority] =
    useState<PersonalRequest["priority"]>("MEDIUM");
  const [selected, setSelected] = useState<PersonalAsset[]>([]);
  const [items, setItems] = useState<RequestedItemDraft[]>([]);
  const [category, setCategory] = useState<Category | null>(null);
  const [itemDescription, setItemDescription] = useState("");
  const [quantity, setQuantity] = useState("1");
  const [search, setSearch] = useState("");
  const assets = usePage<PersonalAsset>("/me/assets");
  const categories = usePage<Category>(
    `/me/requests/item-categories?q=${encodeURIComponent(search.trim())}`,
  );
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [itemError, setItemError] = useState("");
  const [uncertain, setUncertain] = useState(false);
  const pending = useRef(false);
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  const field = [
    styles.inputWrap,
    { color: C.ink, padding: 12, minHeight: 48 },
  ];
  const panel = [styles.card, { padding: 16, gap: 12, marginTop: 16 }];
  function changeType(value: PersonalRequest["type"]) {
    setType(value);
    setSelected([]);
    setItems([]);
    setCategory(null);
    setItemDescription("");
    setQuantity("1");
    setError("");
    setItemError("");
  }
  function addItem() {
    const count = Number(quantity);
    if (
      !category ||
      !itemDescription.trim() ||
      !/^\d{1,2}$/.test(quantity) ||
      count < 1 ||
      count > 20 ||
      items.length >= 50
    ) {
      setItemError(
        "Elegí una categoría, describí el artículo e indicá una cantidad entre 1 y 20.",
      );
      return;
    }
    setItems((current) => [
      ...current,
      {
        categoryId: category.id,
        category: category.name,
        description: itemDescription.trim(),
        quantity: count,
      },
    ]);
    setCategory(null);
    setItemDescription("");
    setQuantity("1");
    setItemError("");
  }
  async function submit() {
    if (pending.current || uncertain || !client) return;
    const draft: RequestDraft = {
      type,
      title,
      description,
      priority,
      assetIds: selected.map((item) => item.id),
      requestedItems: items,
    };
    if (
      type === "NEW_ASSET" &&
      (category || itemDescription.trim() || quantity !== "1")
    ) {
      setError(
        "Agregá el artículo que estás completando antes de enviar la solicitud.",
      );
      return;
    }
    const invalid = validateRequestDraft(draft);
    if (invalid) {
      setError(invalid);
      return;
    }
    pending.current = true;
    setBusy(true);
    setError("");
    try {
      const created = await client.request<RequestDetail>("/me/requests", {
        method: "POST",
        body: JSON.stringify(requestPayload(draft)),
      });
      void invalidateResource("/me/requests");
      if (mounted.current)
        router.replace({
          pathname: "/requests/[id]",
          params: { id: created.id },
        });
    } catch (failure) {
      if (!mounted.current) return;
      const unknown =
        !(failure instanceof ApiError) ||
        failure.status === 0 ||
        failure.status >= 500;
      setUncertain(unknown);
      setError(
        unknown
          ? "No pudimos confirmar el envío. Revisá Mis solicitudes antes de crear otra; no reenviamos automáticamente."
          : errorMessage(failure),
      );
    } finally {
      pending.current = false;
      if (mounted.current) setBusy(false);
    }
  }
  return (
    <>
      <Header
        title="Nueva solicitud"
        subtitle="Contanos qué necesitás."
        onBack={() => {
          if (!busy) router.replace("/requests");
        }}
      />
      <View style={panel}>
        <Text style={styles.sectionTitle}>Tipo de solicitud</Text>
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
          {Object.entries(requestTypes).map(([value, label]) => (
            <Pressable
              key={value}
              accessibilityRole="radio"
              accessibilityState={{
                checked: type === value,
                disabled: busy || uncertain,
              }}
              disabled={busy || uncertain}
              style={[
                styles.actionButton,
                type === value && {
                  backgroundColor: C.primaryLight,
                  borderColor: C.primary,
                },
              ]}
              onPress={() => changeType(value as PersonalRequest["type"])}
            >
              <Text style={{ color: type === value ? C.primary : C.ink }}>
                {label}
              </Text>
            </Pressable>
          ))}
        </View>
        {["NEW_ASSET", "ASSET_CHANGE"].includes(type) && (
          <Text style={{ color: C.amber }}>
            El Manager de tu cuenta deberá aprobar el pedido de equipamiento.
          </Text>
        )}
        <Text>Título</Text>
        <TextInput
          accessibilityLabel="Título de la solicitud"
          value={title}
          onChangeText={setTitle}
          editable={!busy && !uncertain}
          maxLength={160}
          placeholder="Ej. Mi computadora no enciende"
          placeholderTextColor={C.muted}
          style={field}
        />
        <Text>Descripción</Text>
        <TextInput
          accessibilityLabel="Descripción de la solicitud"
          value={description}
          onChangeText={setDescription}
          editable={!busy && !uncertain}
          multiline
          textAlignVertical="top"
          maxLength={5000}
          placeholder="Describí el problema o lo que necesitás…"
          placeholderTextColor={C.muted}
          style={[field, { minHeight: 140 }]}
        />
        <Text style={styles.requestDate}>{description.length}/5000</Text>
        <Text>Prioridad</Text>
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
          {Object.entries(priorities).map(([value, label]) => (
            <Pressable
              key={value}
              accessibilityRole="radio"
              accessibilityState={{
                checked: priority === value,
                disabled: busy || uncertain,
              }}
              disabled={busy || uncertain}
              onPress={() => setPriority(value as PersonalRequest["priority"])}
              style={[
                styles.actionButton,
                priority === value && {
                  backgroundColor: C.primaryLight,
                  borderColor: C.primary,
                },
              ]}
            >
              <Text style={{ color: priority === value ? C.primary : C.ink }}>
                {label}
              </Text>
            </Pressable>
          ))}
        </View>
      </View>
      {["SUPPORT", "ASSET_CHANGE"].includes(type) && (
        <View style={panel}>
          <Text style={styles.sectionTitle}>
            {type === "ASSET_CHANGE"
              ? "Equipos a cambiar"
              : "Equipos relacionados (opcional)"}
          </Text>
          {selected.map((item) => (
            <Pressable
              key={item.id}
              accessibilityRole="button"
              accessibilityLabel={`Quitar ${item.code}`}
              disabled={busy || uncertain}
              onPress={() =>
                setSelected((current) =>
                  current.filter((row) => row.id !== item.id),
                )
              }
              style={[styles.actionButton, { backgroundColor: C.primaryLight }]}
            >
              <Text>
                {item.code} · {item.name} · Quitar
              </Text>
            </Pressable>
          ))}
          <RemoteState {...assets} empty={assets.data?.totalElements === 0} />
          {assets.data?.items.map((item) => (
            <Pressable
              key={item.id}
              accessibilityRole="checkbox"
              accessibilityState={{
                checked: selected.some((row) => row.id === item.id),
                disabled: busy || uncertain,
              }}
              disabled={
                busy ||
                uncertain ||
                (selected.length >= 50 &&
                  !selected.some((row) => row.id === item.id))
              }
              onPress={() =>
                setSelected((current) =>
                  current.some((row) => row.id === item.id)
                    ? current.filter((row) => row.id !== item.id)
                    : [...current, item],
                )
              }
              style={styles.actionButton}
            >
              <Text>
                {selected.some((row) => row.id === item.id) ? "✓ " : ""}
                {item.code} · {item.name} · {item.model}
              </Text>
            </Pressable>
          ))}
          <Pagination {...assets} totalPages={assets.data?.totalPages ?? 0} />
        </View>
      )}
      {type === "NEW_ASSET" && (
        <View style={panel}>
          <Text style={styles.sectionTitle}>
            Equipamiento solicitado · {items.length}
          </Text>
          {items.map((item, index) => (
            <View
              key={index}
              style={{
                padding: 12,
                gap: 8,
                borderWidth: 1,
                borderColor: C.border,
                borderRadius: 12,
              }}
            >
              <Text>
                {item.quantity} × {item.category}
              </Text>
              <Text>{item.description}</Text>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={`Quitar artículo ${index + 1}`}
                disabled={busy || uncertain}
                style={styles.actionButton}
                onPress={() =>
                  setItems((current) =>
                    current.filter((_, position) => position !== index),
                  )
                }
              >
                <Text style={styles.textAction}>Quitar artículo</Text>
              </Pressable>
            </View>
          ))}
          <Text>Buscar categoría</Text>
          <TextInput
            accessibilityLabel="Buscar categoría"
            editable={!busy && !uncertain}
            value={search}
            maxLength={160}
            onChangeText={(value) => {
              setSearch(value);
              categories.goTo(0);
            }}
            placeholder="Ej. Notebook"
            placeholderTextColor={C.muted}
            style={field}
          />
          <RemoteState
            {...categories}
            empty={categories.data?.totalElements === 0}
          />
          {categories.data?.items.map((item) => (
            <Pressable
              key={item.id}
              accessibilityRole="radio"
              accessibilityState={{
                checked: category?.id === item.id,
                disabled: busy || uncertain || categories.loading,
              }}
              disabled={busy || uncertain || categories.loading}
              onPress={() => setCategory(item)}
              style={[
                styles.actionButton,
                category?.id === item.id && {
                  backgroundColor: C.primaryLight,
                  borderColor: C.primary,
                },
              ]}
            >
              <Text>{item.name}</Text>
            </Pressable>
          ))}
          <Pagination
            {...categories}
            totalPages={categories.data?.totalPages ?? 0}
          />
          {category && <Text>Categoría elegida: {category.name}</Text>}
          <Text>Descripción del artículo</Text>
          <TextInput
            accessibilityLabel="Descripción del artículo"
            editable={!busy && !uncertain}
            value={itemDescription}
            onChangeText={setItemDescription}
            multiline
            textAlignVertical="top"
            maxLength={1000}
            placeholder="Qué equipo necesitás y para qué"
            placeholderTextColor={C.muted}
            style={[field, { minHeight: 96 }]}
          />
          <Text>Cantidad</Text>
          <TextInput
            accessibilityLabel="Cantidad del artículo"
            editable={!busy && !uncertain}
            value={quantity}
            onChangeText={setQuantity}
            keyboardType="number-pad"
            maxLength={2}
            style={field}
          />
          {itemError && (
            <Text accessibilityRole="alert" style={{ color: C.red }}>
              {itemError}
            </Text>
          )}
          <Pressable
            accessibilityRole="button"
            disabled={busy || uncertain || items.length >= 50}
            onPress={addItem}
            style={styles.actionButton}
          >
            <Plus size={18} color={C.primary} />
            <Text style={styles.textAction}>Agregar artículo</Text>
          </Pressable>
        </View>
      )}
      <View style={{ gap: 12, marginTop: 24 }}>
        {error && (
          <Text accessibilityRole="alert" style={{ color: C.red }}>
            {error}
          </Text>
        )}
        {uncertain ? (
          <Pressable
            accessibilityRole="button"
            style={styles.actionButton}
            onPress={() => router.replace("/requests")}
          >
            <Text style={styles.textAction}>Revisar Mis solicitudes</Text>
          </Pressable>
        ) : (
          <Pressable
            accessibilityRole="button"
            disabled={busy}
            onPress={() => void submit()}
            style={[styles.loginButton, { gap: 8, opacity: busy ? 0.5 : 1 }]}
          >
            <Send size={18} color={C.onPrimary} />
            <Text style={styles.loginButtonText}>
              {busy ? "Enviando…" : "Enviar solicitud"}
            </Text>
          </Pressable>
        )}
      </View>
    </>
  );
}
