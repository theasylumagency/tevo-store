// Run from the project root after replacing a regional photograph. Commit the smaller WebPs alongside it.
import { mkdir, readdir } from "node:fs/promises";
import sharp from "sharp";

const dir = "public/agrotrade/regions";
await mkdir(dir + "/mobile", { recursive: true });
for (const name of await readdir(dir)) {
  if (!name.endsWith(".webp")) continue;
  await sharp(dir + "/" + name).resize({ width: 960, withoutEnlargement: true })
    .webp({ quality: 80, effort: 6 }).toFile(dir + "/mobile/" + name);
}
