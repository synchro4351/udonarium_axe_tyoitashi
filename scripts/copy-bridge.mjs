// Ship only the two bridge downloads built from this app's tool definitions.
import { copyFileSync, mkdirSync } from 'node:fs';
const directory = new URL('../dist/assets/axe-mcp/', import.meta.url);
mkdirSync(directory, { recursive: true });
for (const file of ['axe-mcp.mjs', 'axe-mcp.mcpb']) {
  copyFileSync(new URL('../tools/axe-mcp/dist/' + file, import.meta.url), new URL(file, directory));
}
