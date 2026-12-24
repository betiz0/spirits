import { buildExtensionBundle } from "/home/betiz/projects/spirits/scripts/build-managed-pi-inputs.ts";

const built = await buildExtensionBundle({ version: "0.10.1-fdv", outDir: "/tmp/fdv-window/dist" });
console.log(built.bundlePath, built.bundleSha256.slice(0, 12));
