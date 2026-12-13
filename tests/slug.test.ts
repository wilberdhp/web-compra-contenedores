import { describe, expect, it } from "vitest";
import { slugify } from "@/lib/slug";

describe("slugify", () => {
  it("normaliza acentos, espacios y mayúsculas", () => {
    expect(slugify("Pava Eléctrica Acero Inox 1,7 L")).toBe("pava-electrica-acero-inox-1-7-l");
    expect(slugify("  Electrodomésticos & Hogar  ")).toBe("electrodomesticos-hogar");
  });

  it("queda estable para URLs", () => {
    expect(slugify("Batería de cocina 7 piezas (antiadherente)")).toBe("bateria-de-cocina-7-piezas-antiadherente");
  });
});
