import { defineStore } from "pinia";
import { ref } from "vue";
export const useDisplayPreferences = defineStore("display-preferences", () => {
  const options = [
    { value: "compact", label: "紧凑" },
    { value: "standard", label: "标准" },
    { value: "comfortable", label: "宽松" },
  ];
  const density = ref("standard");
  try {
    const saved = localStorage.getItem("lingfei-table-density");
    if (options.some((o) => o.value === saved)) density.value = saved!;
  } catch {}
  function setDensity(value: string) {
    if (!options.some((o) => o.value === value)) return;
    density.value = value;
    try {
      localStorage.setItem("lingfei-table-density", value);
    } catch {}
  }
  return { density, options, setDensity };
});
