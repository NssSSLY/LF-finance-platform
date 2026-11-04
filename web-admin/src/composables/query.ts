import { ref } from "vue";
export type DateRange = [string, string] | null;
export function inDateRange(date: string | undefined, range: DateRange) {
  return (
    !range ||
    (!!date && date.slice(0, 10) >= range[0] && date.slice(0, 10) <= range[1])
  );
}
export function overlapsPeriod(from: string, to: string, range: DateRange) {
  return !range || (from <= range[1] && to >= range[0]);
}
export function validDay(value: string) {
  return (
    /^\d{4}-\d{2}-\d{2}$/.test(value) &&
    !Number.isNaN(Date.parse(value + "T00:00:00Z")) &&
    new Date(value + "T00:00:00Z").toISOString().slice(0, 10) === value
  );
}
export const copy = <T>(value: T): T => JSON.parse(JSON.stringify(value));
export function useQuery<T extends Record<string, unknown>>(defaults: T) {
  const draft = ref(copy(defaults));
  const applied = ref(copy(defaults));
  const run = () => {
    applied.value = copy(draft.value);
  };
  const reset = () => {
    draft.value = copy(defaults);
    run();
  };
  return { draft, applied, run, reset };
}
