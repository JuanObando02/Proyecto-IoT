import { VERSION_PROTOCOLO } from "@iot/compartido";
import { expect, test } from "vitest";

test("la versión del protocolo es 1", () => {
  expect(VERSION_PROTOCOLO).toBe(1);
});
