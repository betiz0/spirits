import type { Component } from "@earendil-works/pi-tui";

export function reportDrawnLines(component: Component): string[] {
  return component.render(80).filter((line) => line.trim() !== "");
}
