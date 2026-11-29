import { expect, test } from "vitest";
import { mensajeArranque } from "../src/arranque.js";

test("anuncia la versión del protocolo", () => {
  expect(mensajeArranque()).toBe("backend: protocolo v1");
});
