/**
 * Scheduling helpers — capacity rules, Sunday block, Saturday cutoff.
 * Server-only: imported from server functions and API routes.
 */
import type { SupabaseClient } from "@supabase/supabase-js";

export type ProductionSettings = {
  morning_slots: string[];
  afternoon_slots: string[];
  morning_limit: number;
  afternoon_limit: number;
  per_slot_limit: number;
  sunday_production_blocked: boolean;
  sunday_cutoff_dow: number; // 0=Sun..6=Sat
  sunday_cutoff_time: string; // "HH:MM"
};

export const DEFAULT_SETTINGS: ProductionSettings = {
  morning_slots: ["09:00", "10:00", "11:00", "12:00"],
  afternoon_slots: ["14:00", "15:00", "16:00", "17:00", "18:00"],
  morning_limit: 15,
  afternoon_limit: 25,
  per_slot_limit: 4,
  sunday_production_blocked: true,
  sunday_cutoff_dow: 6,
  sunday_cutoff_time: "15:00",
};

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function loadSettings(supabase: SupabaseClient<any>): Promise<ProductionSettings> {
  const { data } = await supabase
    .from("production_settings")
    .select("*")
    .limit(1)
    .maybeSingle();
  if (!data) return DEFAULT_SETTINGS;
  return {
    morning_slots: data.morning_slots ?? DEFAULT_SETTINGS.morning_slots,
    afternoon_slots: data.afternoon_slots ?? DEFAULT_SETTINGS.afternoon_slots,
    morning_limit: data.morning_limit ?? DEFAULT_SETTINGS.morning_limit,
    afternoon_limit: data.afternoon_limit ?? DEFAULT_SETTINGS.afternoon_limit,
    per_slot_limit: data.per_slot_limit ?? DEFAULT_SETTINGS.per_slot_limit,
    sunday_production_blocked:
      data.sunday_production_blocked ?? DEFAULT_SETTINGS.sunday_production_blocked,
    sunday_cutoff_dow: data.sunday_cutoff_dow ?? DEFAULT_SETTINGS.sunday_cutoff_dow,
    sunday_cutoff_time: data.sunday_cutoff_time ?? DEFAULT_SETTINGS.sunday_cutoff_time,
  };
}

// Day-of-week for a YYYY-MM-DD date in local-civil terms (no timezone math).
export function dayOfWeek(dateStr: string): number {
  const [y, m, d] = dateStr.split("-").map(Number);
  return new Date(Date.UTC(y, (m ?? 1) - 1, d ?? 1)).getUTCDay();
}

// Current date/time in São Paulo (BRT, no DST).
export function nowInSaoPaulo(): { dow: number; hhmm: string; date: string } {
  const fmt = new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Sao_Paulo",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    weekday: "short",
    hour12: false,
  });
  const parts = Object.fromEntries(fmt.formatToParts(new Date()).map((p) => [p.type, p.value]));
  const date = `${parts.year}-${parts.month}-${parts.day}`;
  const hhmm = `${parts.hour}:${parts.minute}`;
  const dow = dayOfWeek(date);
  return { dow, hhmm, date };
}

/**
 * Checks whether an order for pickup_date can still be ACCEPTED right now.
 * - Sunday + production blocked: only allowed if "now" is before Saturday 15:00 (cutoff_dow + cutoff_time).
 * - Past dates not allowed.
 */
export function isPickupDateAcceptable(
  pickupDate: string,
  settings: ProductionSettings,
): { ok: boolean; reason?: string } {
  const now = nowInSaoPaulo();
  if (pickupDate < now.date) {
    return { ok: false, reason: "Não é possível agendar para uma data passada." };
  }
  const dow = dayOfWeek(pickupDate);
  if (dow === 0 && settings.sunday_production_blocked) {
    // Sunday pickup → must be ordered before cutoff (default Saturday 15:00, the day before).
    // Compute the cutoff datetime: the most recent occurrence of (cutoff_dow @ cutoff_time)
    // that is strictly before this Sunday.
    // Simpler check: if today is Sunday already, refuse. If today == cutoff_dow and time > cutoff_time, refuse.
    // If today is after cutoff_dow within the same week leading to this Sunday, refuse.
    // Days from cutoff_dow to Sunday (inclusive of Sunday) = (7 - cutoff_dow) % 7
    // We accept only if pickup is for the upcoming Sunday AND now <= cutoff datetime.
    // Find next Sunday from "now.date":
    const todayDow = now.dow;
    const daysToSun = (7 - todayDow) % 7; // 0 if today is Sunday
    const nextSunday = addDays(now.date, daysToSun);
    if (pickupDate === nextSunday) {
      // cutoff = cutoff_dow at cutoff_time, in the same week (just before this Sunday)
      const daysFromCutoffToSun = (7 - settings.sunday_cutoff_dow) % 7 || 7; // typically 1
      const cutoffDate = addDays(nextSunday, -daysFromCutoffToSun);
      if (now.date < cutoffDate) return { ok: true };
      if (now.date === cutoffDate && now.hhmm <= settings.sunday_cutoff_time) return { ok: true };
      return {
        ok: false,
        reason:
          "Infelizmente o prazo para encomendas com retirada no domingo já foi encerrado 😔 Posso verificar a próxima data disponível para você?",
      };
    }
    // Sunday further in the future is fine.
    return { ok: true };
  }
  return { ok: true };
}

function addDays(dateStr: string, days: number): string {
  const [y, m, d] = dateStr.split("-").map(Number);
  const dt = new Date(Date.UTC(y, (m ?? 1) - 1, d ?? 1));
  dt.setUTCDate(dt.getUTCDate() + days);
  return `${dt.getUTCFullYear()}-${String(dt.getUTCMonth() + 1).padStart(2, "0")}-${String(dt.getUTCDate()).padStart(2, "0")}`;
}

export type AgendaResult = {
  data: string;
  horarios_disponiveis: string[];
  manha_lotada: boolean;
  tarde_lotada: boolean;
  lotado: boolean;
  bloqueado?: string; // motivo de bloqueio total (ex: domingo após prazo)
};

export async function computeAgenda(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  supabase: SupabaseClient<any>,
  date: string,
  settings: ProductionSettings,
): Promise<AgendaResult> {
  const acceptable = isPickupDateAcceptable(date, settings);
  if (!acceptable.ok) {
    return {
      data: date,
      horarios_disponiveis: [],
      manha_lotada: false,
      tarde_lotada: false,
      lotado: true,
      bloqueado: acceptable.reason,
    };
  }

  const { data: ocupados } = await supabase
    .from("orders")
    .select("pickup_time")
    .eq("pickup_date", date)
    .not("status", "eq", "cancelado");

  const counts = new Map<string, number>();
  let manhaCount = 0;
  let tardeCount = 0;
  for (const o of ocupados ?? []) {
    const t = o.pickup_time ? String(o.pickup_time).slice(0, 5) : null;
    if (!t) continue;
    counts.set(t, (counts.get(t) ?? 0) + 1);
    if (settings.morning_slots.includes(t)) manhaCount++;
    else if (settings.afternoon_slots.includes(t)) tardeCount++;
  }

  const manhaLotada = manhaCount >= settings.morning_limit;
  const tardeLotada = tardeCount >= settings.afternoon_limit;

  const manhaSlots = manhaLotada
    ? []
    : settings.morning_slots.filter((s) => (counts.get(s) ?? 0) < settings.per_slot_limit);
  const tardeSlots = tardeLotada
    ? []
    : settings.afternoon_slots.filter((s) => (counts.get(s) ?? 0) < settings.per_slot_limit);

  const livres = [...manhaSlots, ...tardeSlots];
  return {
    data: date,
    horarios_disponiveis: livres,
    manha_lotada: manhaLotada,
    tarde_lotada: tardeLotada,
    lotado: livres.length === 0,
  };
}
