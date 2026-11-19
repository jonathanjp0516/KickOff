import { build } from "esbuild";
await build({
  entryPoints: ["src/client/main.ts"],
  bundle: true,
  format: "esm",
  target: "es2020",
  minify: true,
  sourcemap: true,
  outfile: "public/app.js",
});
console.log("built public/app.js");
