import { renderToStaticMarkup } from "react-dom/server";
import { expect, test } from "vitest";
import { App } from "../src/App";

test("muestra el nombre provisional y admite otro", () => {
  expect(renderToStaticMarkup(<App />)).toContain("<h1>FríoTrack</h1>");
  expect(renderToStaticMarkup(<App nombre="Otro" />)).toContain("<h1>Otro</h1>");
});
